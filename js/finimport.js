// Importy do Finansów: wyciąg z banku (CSV, rozpoznaje PKO BP, mBank, ING, Santander, Pekao, Revolut – albo kolumny wskazane ręcznie)
// i zdjęcie paragonu (OCR w przeglądarce przez Tesseract.js – bez modelu językowego, zdjęcie nigdzie nie jest wysyłane).
// Wszystko trafia najpierw do „Oczekujących” (rekordy txp:<hash>), gdzie zatwierdzasz kategorie.
// Plik z banku jest czytany tylko w przeglądarce; zapisujemy datę, kwotę i opis – bez numerów rachunków.
import * as db from './db.js';
import * as M from './model.js';
import { L } from './i18n.js';
import { suggestCat, ruleKey } from './fincats.js';
import { today } from './util.js';

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
export const rules = () => M.settings().finCfg?.rules || {};
// prosty, stały skrót (do wykrywania duplikatów między importami)
const hash = (s) => { let h = 5381; for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0; return h.toString(36); };
// numery rachunków / kart / długie ciągi cyfr nie są potrzebne – usuwamy z opisu
// (też IBAN-y zagraniczne i zamaskowane numery kart w grupach: „4246 41XX XXXX 1234”, „************1234”)
export const scrub = (s) => String(s || '').replace(/\b[A-Z]{2}\d{2}(?: ?[A-Z\d]{4}){3,7}(?: ?[A-Z\d]{1,3})?\b/g, '')
  .replace(/\b(?:PL)?\d[\d ]{18,}\d\b/g, '').replace(/\d{2,6} ?[*xX]{3,}[\d *xX]*\d{2,4}/g, '').replace(/\b\d{2}(?:[ -]?\d{4}){6}\b/g, '').replace(/\b\d{4}(?:[ -]?\d{4}){3,6}\b/g, '').replace(/\b\d{12,}\b/g, '')
  .replace(/(^|[^\w*])(?=[\d*xX -]{12,}\d)[\d*xX]{4}(?:[ -]?[\d*xX]{4}){2,4}(?![\w*])/g, '$1').replace(/(^|[^\w*])[*xX]{4,}[ -]?\d{4}\b/g, '$1')
  .replace(/\s{2,}/g, ' ').trim();
// poprzednia wersja (tylko do rozpoznawania duplikatów z importów sprzed zmiany – nic nie zapisuje)
const scrubV1 = (s) => String(s || '').replace(/\b(?:PL)?\d[\d ]{18,}\d\b/g, '').replace(/\d{2,6} ?[*xX]{3,}[\d *xX]*\d{2,4}/g, '').replace(/\b\d{2}(?:[ -]?\d{4}){6}\b/g, '').replace(/\b\d{4}(?:[ -]?\d{4}){3,6}\b/g, '').replace(/\b\d{12,}\b/g, '').replace(/\s{2,}/g, ' ').trim();

// ---------- CSV ----------
function decode(buf) {
  const u8 = new TextDecoder('utf-8').decode(buf);
  // polskie banki często dają Windows-1250: wtedy w UTF-8 pojawiają się znaki zastępcze
  return (u8.match(/�/g) || []).length > 3 ? new TextDecoder('windows-1250').decode(buf) : u8.replace(/^﻿/, '');
}
function parseCSV(text, sep) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; continue; }
    if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some(Boolean));
}
export function parseAmount(s) {
  s = String(s || '').replace(/\s|PLN|EUR|USD|zł/gi, '').replace(/[−–]/g, '-');
  if (!s) return null;
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); else s = s.replace(/,/g, '');
  const n = Number(s); return Number.isFinite(n) ? n : null;
}
export function parseDate(s) {
  s = String(s || '').trim();
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/); if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}
// Czyta plik i zgaduje kolumny. Zwraca { rows (dane), head (nazwy kolumn), map: { date, amount, desc: [..] }, bank }
export async function readBankFile(file) {
  const text = decode(await file.arrayBuffer());
  const first = text.split(/\r?\n/).slice(0, 30).join('\n');
  const sep = [';', ',', '\t'].map((c) => [c, (first.match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const all = parseCSV(text, sep);
  const hi = all.findIndex((r) => r.some((c) => /data|date/i.test(c)) && r.some((c) => /kwota|amount/i.test(c)));
  if (hi < 0) return { rows: all, head: all[0]?.map((_, i) => `${L('Kolumna', 'Column')} ${i + 1}`) || [], map: { date: -1, amount: -1, desc: [] }, bank: null };
  const head = all[hi].map((c) => c.replace(/^#/, ''));
  const find = (re, not) => head.findIndex((c) => re.test(c) && !(not && not.test(c)));
  const date = [find(/data (operacji|transakcji)|started date|data ksi/i), find(/data|date/i, /waluty|valuta/i)].find((x) => x >= 0) ?? -1;
  const amount = [find(/kwota transakcji|kwota operacji/i), find(/^kwota$|amount/i, /saldo|balance|fee/i), find(/kwota/i, /saldo|blokad/i)].find((x) => x >= 0) ?? -1;
  // kolumny z numerem rachunku / karty (np. „Rachunek odbiorcy”, „Nr konta”) nie wchodzą do opisu
  const ACCT = /rachun|konto|konta|account|iban|nr karty|numer karty|card/i;
  const desc = head.map((c, i) => (/opis|tytu|kontrahent|odbiorc|nadawc|description|szczeg|nazwa|typ transakcji/i.test(c) && !ACCT.test(c) ? i : -1)).filter((i) => i >= 0);
  // PKO: opis rozbity na kilka bezimiennych kolumn za „Opis transakcji”
  const opis = find(/opis transakcji/i);
  if (opis >= 0) for (let i = opis + 1; i < head.length; i++) if (!head[i]) desc.push(i);
  const bank = /opis transakcji/i.test(head.join('|')) ? 'PKO BP' : /#?data operacji.*opis operacji/i.test(all[hi].join('|')) ? 'mBank' : /dane kontrahenta/i.test(head.join('|')) ? 'ING' : /started date/i.test(head.join('|')) ? 'Revolut' : null;
  return { rows: all.slice(hi + 1), head: head.map((h, i) => h || `${L('Kolumna', 'Column')} ${i + 1}`), map: { date, amount, desc }, bank };
}
// Opis z PKO zawiera etykiety („Tytuł: …”, „Lokalizacja: Adres: …”, „Nazwa odbiorcy: …”) – zostawiamy treść, bez szumu
// (daty, oryginalne kwoty, numery kart/rachunków, same cyfry); typ operacji („Płatność kartą”) idzie na koniec.
const NOISE = /^(data wykonania|data transakcji|oryginalna kwota|kwota operacji|numer karty|numer rachunku|rachunek (nadawcy|odbiorcy)|numer telefonu|referencje|numer referencyjny|'?operacja|adres (nadawcy|odbiorcy)|id transakcji)\b/i;
export const cleanDesc = (parts, sc = scrub) => {
  const segs = parts.map((p) => String(p || '').trim()).filter(Boolean)
    .filter((p) => !NOISE.test(p))
    .map((p) => sc(p.replace(/^(tytu[lł]|lokalizacja|adres|nazwa odbiorcy|nazwa nadawcy|odbiorca|nadawca|operacja)\s*:\s*/gi, '').replace(/\b(adres|miasto|kraj)\s*:\s*/gi, ' ').replace(/\b(polska|poland)\b/gi, '')))
    .map((p) => p.replace(/\s{2,}/g, ' ').trim()).filter((p) => p && !/^[\d\s/.-]+$/.test(p));
  if (segs.length > 1 && /^(p[lł]atno[sś][cć]|zakup|przelew|wyp[lł]ata|blik|op[lł]ata)/i.test(segs[0])) segs.push(segs.shift());
  return segs.join(' · ').slice(0, 160);
};

// Z wierszy CSV robi propozycje do „Oczekujących” (bez duplikatów z wcześniejszych importów)
export async function bankToPending(parsed, map) {
  const r = rules();
  const seen = new Set([...db.list('txp'), ...db.list('tx')].flatMap((x) => [x.data.h, x.data.orig]).filter(Boolean).concat(M.settings().finCfg?.rejected || []));
  const receipts = db.list('tx').filter((x) => x.data.rcpt).map((x) => x.data.rcpt).concat(db.list('txp').filter((x) => x.data.rcpt).map((x) => x.data.rcpt));
  const items = []; let skipped = 0, dup = 0;
  const occ = new Map(); // dwie identyczne operacje tego samego dnia to dwie różne transakcje
  for (const row of parsed.rows) {
    const date = parseDate(row[map.date]), amt = parseAmount(row[map.amount]);
    if (!date || amt === null || amt === 0) { skipped++; continue; }
    const desc = cleanDesc(map.desc.map((i) => row[i]));
    const base = hash(`${date}|${amt}|${fold(desc)}`), k = (occ.get(base) || 0) + 1; occ.set(base, k);
    const h = k > 1 ? `${base}#${k}` : base;
    const d1 = cleanDesc(map.desc.map((i) => row[i]), scrubV1), b1 = d1 === desc ? base : hash(`${date}|${amt}|${fold(d1)}`);
    if (seen.has(h) || seen.has(k > 1 ? `${b1}#${k}` : b1)) { dup++; continue; }
    const type = amt < 0 ? 'out' : 'in';
    const sug = suggestCat(desc, { type, rules: r });
    // ten sam zakup jest już rozpisany z paragonu (ta sama kwota, ±1 dzień) – proponujemy odrzucić
    const covered = type === 'out' && receipts.some((x) => Math.abs(x.total - Math.abs(amt)) < 0.01 && Math.abs(new Date(x.date) - new Date(date)) <= 864e5);
    items.push({ kind: 'txp', id: `txp:${h}`, data: { date, amount: Math.abs(amt), type, desc, cat: sug?.cat || '', by: sug?.by || '', src: 'bank', h, covered: covered || undefined } });
  }
  for (let i = 0; i < items.length; i += 400) await db.saveMany(items.slice(i, i + 400));
  return { added: items.length, skipped, dup };
}

// ---------- Paragon (OCR) ----------
let tessP = null;
const loadTesseract = () => (tessP ||= new Promise((res, rej) => {
  if (window.Tesseract) return res(window.Tesseract);
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'; s.crossOrigin = 'anonymous';
  s.onload = () => res(window.Tesseract); s.onerror = () => { tessP = null; rej(new Error(L('Nie udało się wczytać modułu OCR (brak internetu?)', 'Couldn’t load the OCR module (offline?)'))); };
  document.head.appendChild(s);
}));
// zdjęcie → szarość, większy kontrast, rozsądny rozmiar (lepszy odczyt)
async function prepImage(file) {
  const img = await createImageBitmap(file);
  const sc = Math.min(1, 2200 / Math.max(img.width, img.height)), w = Math.round(img.width * sc), h = Math.round(img.height * sc);
  const cv = Object.assign(document.createElement('canvas'), { width: w, height: h }), cx = cv.getContext('2d');
  cx.filter = 'grayscale(1) contrast(1.4)'; cx.drawImage(img, 0, 0, w, h);
  return cv;
}
export async function ocrReceipt(file, onProgress) {
  const T = await loadTesseract();
  const worker = await T.createWorker('pol', 1, { logger: (m) => m.status === 'recognizing text' && onProgress?.(m.progress) });
  try { const { data } = await worker.recognize(await prepImage(file)); return data.text || ''; } finally { worker.terminate(); }
}
const AMT = String.raw`(-?\d{1,4}[.,]\d{2})`;
// Odczyt pozycji z polskiego paragonu: „MLEKO 2% 1L  1 x3,49  3,49A”, „CHLEB 1*4,99 4,99C”, „RABAT -1,00”, „SUMA PLN 23,45”
export function parseReceipt(text) {
  const lines = text.split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const CHAINS = { 'jeronimo martins': 'Biedronka', 'biedronka': 'Biedronka', 'lidl': 'Lidl', 'kaufland': 'Kaufland', 'auchan': 'Auchan', 'carrefour': 'Carrefour', 'dino': 'Dino', 'zabka': 'Żabka', 'netto': 'Netto', 'rossmann': 'Rossmann', 'hebe': 'Hebe', 'stokrotka': 'Stokrotka', 'lewiatan': 'Lewiatan', 'aldi': 'Aldi', 'spolem': 'Społem', 'orlen': 'Orlen', 'pepco': 'Pepco' };
  const ft = ` ${fold(text).replace(/[^a-z0-9]+/g, ' ')} `;
  const chain = Object.entries(CHAINS).find(([k]) => ft.includes(` ${k} `));
  const shop = chain?.[1] || lines.find((l) => /[a-ząćęłńóśźż]{3,}/i.test(l) && !/paragon|fiskal|nip|ul\.|sp\.? ?z|s\.a\./i.test(l)) || '';
  let date = null; for (const l of lines) { const d = parseDate((l.match(/(\d{4}[-.]\d{2}[-.]\d{2}|\d{2}[-.]\d{2}[-.]\d{4})/) || [])[1]); if (d) { date = d; break; } }
  let total = null; for (const l of lines) { const m = fold(l).match(new RegExp(`suma(?: pln)?:? ?${AMT}`)); if (m) total = parseAmount(m[1]); }
  const items = [];
  let inItems = false;
  for (const l of lines) {
    const f = fold(l);
    if (/paragon fiskalny/.test(f)) { inItems = true; continue; }
    if (/^suma|sprzedaz opodatk|ptu |razem|^kwota|karta|gotowka|reszta/.test(f) && items.length) break;
    let m = l.match(new RegExp(String.raw`^(.+?)\s+(\d+(?:[.,]\d+)?)\s*(?:szt\.?|kg)?\s*[x*×]\s*${AMT}\s+${AMT}\s*[A-G]?$`, 'i'));
    if (m) { items.push({ name: m[1].replace(/\s+[A-G]$/, ''), amount: parseAmount(m[4]) }); inItems = true; continue; }
    m = l.match(new RegExp(String.raw`^(rabat|upust|promocja|obnizka)\b.*?${AMT}\s*[A-G]?$`, 'i'));
    if (m && items.length) { items[items.length - 1].amount = Math.round((items[items.length - 1].amount - Math.abs(parseAmount(m[2]))) * 100) / 100; continue; }
    if (inItems) { m = l.match(new RegExp(String.raw`^([A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż].{2,}?)\s+${AMT}\s*[A-G]$`)); if (m) items.push({ name: m[1], amount: parseAmount(m[2]) }); }
  }
  return { shop: scrub(shop).slice(0, 60), date, total, items: items.filter((x) => x.amount > 0) };
}
export async function receiptToPending(rc) {
  const r = rules(), date = rc.date || today();
  const total = rc.total || Math.round(rc.items.reduce((s, x) => s + x.amount, 0) * 100) / 100;
  const base = hash(`${date}|${total}|${fold(rc.shop)}`);
  const list = rc.items.length ? rc.items : [{ name: rc.shop || L('Paragon', 'Receipt'), amount: total }];
  const items = list.map((x, i) => {
    const sug = suggestCat(x.name, { rules: r, product: true }) || suggestCat(rc.shop, { rules: r });
    return { kind: 'txp', id: `txp:${base}-${i}`, data: { date, amount: x.amount, type: 'out', desc: `${x.name}${rc.shop ? ` · ${rc.shop}` : ''}`, cat: sug?.cat || '', by: sug?.by || '', src: 'receipt', h: `${base}-${i}`, rcpt: i === 0 ? { date, total } : undefined } };
  });
  // ten sam paragon zatwierdzony albo odrzucony wcześniej – nie wraca do „Oczekujących”
  const rejected = new Set(M.settings().finCfg?.rejected || []);
  const fresh = items.filter((x) => !db.get(`tx:${x.data.h}`) && !rejected.has(x.data.h));
  if (fresh.length) await db.saveMany(fresh);
  return fresh.length;
}

// Zatwierdzone pozycje → wydatki/przychody; uczymy się reguły „kontrahent → kategoria”
export async function approve(ids, catFor) {
  const recs = ids.map((id) => db.get(id)).filter(Boolean);
  const newRules = { ...rules() };
  const out = [];
  for (const p of recs) {
    const cat = catFor?.(p) || p.data.cat; if (!cat) continue;
    const { desc, by, src, covered, ...rest } = p.data;
    out.push({ kind: 'tx', id: `tx:${p.data.h}`, data: { ...rest, cat, note: desc, src, created: Date.now() } });
    if (p.data.split) continue;
    const k = src === 'receipt' ? ruleKey(String(desc || '').split(' · ')[0]) : ruleKey(desc);
    if (k && k.length >= 4) newRules[k] = cat;
  }
  if (out.length) await db.saveMany(out);
  for (const p of recs) if (out.some((o) => o.data.h === p.data.h)) await db.remove(p.id);
  await db.saveSettings({ ...M.settings(), finCfg: { ...(M.settings().finCfg || {}), rules: newRules } });
  return out.length;
}
// Odrzucone nie wracają przy kolejnym imporcie (pamiętamy ich skróty, najwyżej 3000 ostatnich)
export async function reject(ids) {
  const hs = ids.flatMap((id) => { const d = db.get(id)?.data || {}; return [d.h, d.orig]; }).filter(Boolean);
  for (const id of ids) await db.remove(id);
  const c = M.settings().finCfg || {};
  await db.saveSettings({ ...M.settings(), finCfg: { ...c, rejected: [...(c.rejected || []), ...hs].slice(-3000) } });
  return ids.length;
}
