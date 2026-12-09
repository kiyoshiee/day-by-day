// Import historii nawyków z CSV innej aplikacji (np. Loop Habit Tracker, HabitNow, Habitify, arkusz).
// Obsługuje dwa układy:
//  • szeroki: kolumna z datą + kolumna na każdy nawyk (Loop: Checkmarks.csv)
//  • długi:   wiersz = data + nazwa nawyku (+ wartość / status)
// Każdy nawyk z pliku przypisujesz do nawyku w aplikacji, tworzysz nowy albo pomijasz.
// Istniejące wpisy w aplikacji nie są nadpisywane.

import * as db from './db.js';
import * as M from './model.js';
import { openModal, closeModal, toast, icon, sortTh, sortableTable } from './ui.js';
import { parseCSV, esc, num } from './util.js';
import { L, plural } from './i18n.js';

const pad = (n) => String(n).padStart(2, '0');
// Daty: 2024-05-01, 2024-05-01T..., 01.05.2024, 1/5/2024 (dzień/miesiąc), 5/1/2024 gdy pierwszy człon > 12 też OK
export function parseDate(s) {
  s = String(s || '').trim();
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/))) {
    let [d, mo] = [Number(m[1]), Number(m[2])];
    if (mo > 12 && d <= 12) [d, mo] = [mo, d]; // format amerykański
    return `${m[3]}-${pad(mo)}-${pad(d)}`;
  }
  const t = Date.parse(s);
  if (!Number.isNaN(t)) { const x = new Date(t); return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`; }
  return null;
}
// Wartość komórki -> true/false/liczba/null
const YES = /^(y|yes|tak|t|true|x|✓|✔|done|completed|zrobione|ok)$/i;
const NO = /^(n|no|nie|false|-|skip|skipped|fail|failed|missed)$/i;
// Loop Habit Tracker: YES_MANUAL = zrobione; YES_AUTO (zaliczone przez częstotliwość), NO, SKIP, UNKNOWN = nie;
// nawyki liczbowe zapisuje jako wartość × 1000 (30000 = 30 minut).
function cell(v, loop) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (/^YES_MANUAL$/i.test(s)) return true;
  if (/^(YES_AUTO|NO|SKIP|UNKNOWN)$/i.test(s)) return null;
  if (loop) { const n = Number(s); if (loop === 'text') return n > 0 ? n / 1000 : null; return n === 2 ? true : n === 0 || n === 3 || n === -1 || n === 1 ? null : n >= 1000 ? n / 1000 : null; }
  if (YES.test(s)) return true;
  if (NO.test(s)) return false;
  const n = num(s);
  if (n === null) return null;
  return n;
}

export function analyse(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  if (rows.length < 2) throw new Error('empty');
  const head = rows[0].map((h) => h.trim());
  const low = head.map((h) => h.toLowerCase());
  const iDate = low.findIndex((h) => /^(date|data|day|dzień|dzien|datum)$/.test(h)) >= 0 ? low.findIndex((h) => /^(date|data|day|dzień|dzien|datum)$/.test(h)) : 0;
  const iHabit = low.findIndex((h) => /^(habit|habit name|nawyk|name|nazwa)$/.test(h));
  const iVal = low.findIndex((h) => /^(value|wartość|wartosc|status|amount|count|completed|done)$/.test(h));
  const data = rows.slice(1).filter((r) => parseDate(r[iDate]));
  const entries = []; // { habit, date, value }
  if (iHabit >= 0) { // układ długi
    for (const r of data) entries.push({ habit: r[iHabit].trim(), date: parseDate(r[iDate]), value: iVal >= 0 ? (YES.test(String(r[iVal] ?? '').trim()) ? true : cell(r[iVal]) ?? false) : true });
  } else { // układ szeroki
    const cols = head.map((h, i) => ({ h, i })).filter(({ i }) => i !== iDate && head[i]);
    const vals = data.flatMap((r) => cols.map(({ i }) => String(r[i] ?? '').trim())).filter(Boolean);
    // Loop Habit Tracker: starsze wersje liczbami (2 = zrobione), nowsze tekstem (YES_MANUAL…) – wtedy liczby to wartości ×1000
    const loopText = vals.some((v) => /^(YES_MANUAL|YES_AUTO|UNKNOWN)$/.test(v));
    const loop = loopText || (vals.length > 0 && vals.every((v) => /^-?\d+$/.test(v)) && vals.some((v) => v === '2'));
    for (const r of data) for (const { h, i } of cols) { const v = cell(r[i], loopText ? 'text' : loop); if (v !== null && v !== false) entries.push({ habit: h, date: parseDate(r[iDate]), value: v }); }
  }
  const habits = {};
  for (const e of entries) {
    if (e.value === false || e.value === null) continue;
    const h = (habits[e.habit] ||= { name: e.habit, n: 0, first: e.date, last: e.date, numeric: false });
    h.n++; if (e.date < h.first) h.first = e.date; if (e.date > h.last) h.last = e.date; if (typeof e.value === 'number' && e.value !== 1) h.numeric = true;
  }
  return { entries: entries.filter((e) => e.value !== false && e.value !== null), habits: Object.values(habits).sort((a, b) => b.n - a.n) };
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
// Dopasowanie po nazwie albo po identyfikatorze nawyku (np. "Witaminki" ~ witaminy, "Medytacja" ~ Meditation/medytacja)
function guess(name, habits) {
  const n = norm(name);
  if (!n) return '';
  const keys = (h) => [norm(h.name), norm(h.id).replace(/-[a-z0-9]{4}$/, '').replace(/-/g, ' ')];
  const pre = (a, b) => a.length >= 5 && b.length >= 5 && a.slice(0, 5) === b.slice(0, 5);
  return habits.find((h) => keys(h).includes(n))?.id
    || habits.find((h) => keys(h).some((k) => k.length >= 5 && n.length >= 5 && (k.includes(n) || n.includes(k) || pre(k, n))))?.id || '';
}
// Specjalne cele: dane z nawyku trafiają do modułu zamiast do siatki nawyków
const SPECIAL = () => [
  M.moduleOn('magia') && ['__magic', L('→ Magia: sesje (minuty)', '→ Magic: sessions (minutes)'), /magi/],
  M.moduleOn('jezyk') && ['__lang', L('→ Język: dni nauki', '→ Language: study days'), /espa|hiszp|spani|jezyk|język|angiel|english|french|franc|niem|german|anki|duolingo/],
].filter(Boolean);

export function habitImportModal(ctx) {
  let parsed = null;
  openModal(`<h2>${L('Import nawyków z CSV', 'Import habits from CSV')}</h2>
    <p class="muted small">${L('Plik z innej aplikacji do nawyków (np. Loop Habit Tracker, HabitNow) albo z arkusza. Każdy nawyk z pliku można przypisać do istniejącego, dodać jako nowy albo pominąć. Istniejące wpisy nie są nadpisywane.', 'A file from another habit app (e.g. Loop Habit Tracker, HabitNow) or a spreadsheet. Each habit from the file can be mapped to an existing one, added as new or skipped. Existing entries are not overwritten.')}</p>
    <label class="btn ghost">${icon('upload', 16)} ${L('Wybierz plik CSV albo ZIP', 'Choose a CSV or ZIP file')}<input type="file" accept=".csv,.zip,text/csv,application/zip" hidden data-file></label>
    <div data-map></div>`, {
    wide: true,
    onMount(m) {
      const box = m.querySelector('[data-map]');
      m.querySelector('[data-file]').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return; // wybór pliku anulowany
        try {
          let text;
          if (/\.zip$/i.test(file.name)) { // eksport Loop: zip z Checkmarks.csv w środku
            const { unzip } = await import('./gpx.js');
            // główny Checkmarks.csv (w podfolderach są pliki pojedynczych nawyków)
            const files = (await unzip(await file.arrayBuffer(), /(^|\/)checkmarks\.csv$/i)).sort((a, b) => a.name.length - b.name.length);
            if (!files.length) throw new Error('nocsv');
            text = files[0].text;
          } else text = await file.text();
          parsed = analyse(text);
        } catch { box.innerHTML = `<p class="late small">${L('Nie udało się odczytać pliku.', 'Could not read the file.')}</p>`; return; }
        if (!parsed.habits.length) { box.innerHTML = `<p class="late small">${L('W pliku nie ma dat z zaznaczonymi nawykami.', 'No dates with ticked habits found in the file.')}</p>`; return; }
        const mine = M.settings().habits.filter((h) => h.type !== 'auto');
        const first = parsed.habits.reduce((a, h) => (h.first < a ? h.first : a), '9999');
        box.innerHTML = `<div class="adm-table-wrap"><table class="map-table"><thead><tr>${sortTh('name', L('W pliku', 'In the file'))}${sortTh('days', L('Dni', 'Days'), 'num')}<th>${L('Do nawyku', 'Into habit')}</th></tr></thead><tbody>
          ${parsed.habits.map((h, i) => `<tr data-s-name="${esc(h.name)}" data-s-days="${h.n}"><td><b>${esc(h.name)}</b><small class="muted">${h.first} → ${h.last}</small></td><td>${h.n}</td>
            <td><select data-i="${i}" aria-label="${L('Do nawyku', 'Into habit')}: ${esc(h.name)}">${(() => { const sp = SPECIAL().find(([, , re]) => re.test(norm(h.name))); const g = sp ? sp[0] : guess(h.name, mine); return `<option value="">${L('— pomiń —', '— skip —')}</option><option value="__new">${L('+ nowy nawyk', '+ new habit')}</option>${SPECIAL().map(([v, l]) => `<option value="${v}"${g === v ? ' selected' : ''}>${l}</option>`).join('')}${mine.map((x) => `<option value="${x.id}"${g === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}`; })()}</select></td></tr>`).join('')}</tbody></table></div>
          <label class="inline small">${L('Importuj od dnia', 'Import from')} <input type="date" data-from value="${first}" class="date-sm"></label>
          <p class="muted small">${L('Dni przed tą datą zostaną pominięte.', 'Days before this date are skipped.')}</p>
          <div class="form-actions"><button class="btn" data-go>${L('Importuj', 'Import')}</button></div>`;
        sortableTable(box.querySelector('.map-table'), { store: 'dpd.sort.habitImport', key: 'days', dir: 'desc' });
        box.querySelector('[data-go]').onclick = async (ev) => {
          if (ev.currentTarget.disabled) return;
          ev.currentTarget.disabled = true; // bez podwójnego importu po dwukliku
          const from = box.querySelector('[data-from]').value || '0000';
          const s = M.settings();
          const habits = [...s.habits];
          const target = {};
          box.querySelectorAll('select[data-i]').forEach((sel) => {
            const h = parsed.habits[Number(sel.dataset.i)];
            if (sel.value === '__new') {
              const base = norm(h.name).replace(/ /g, '-').slice(0, 30) || 'habit';
              let id = base + '-' + Date.now().toString(36).slice(-4);
              while (habits.some((x) => x.id === id)) id = base + '-' + Math.random().toString(36).slice(2, 6).padEnd(4, '0'); // dwa podobne nawyki w jednej milisekundzie
              habits.push({ id, name: h.name, type: h.numeric ? 'number' : 'check', color: M.PALETTE[habits.length % M.PALETTE.length], active: true });
              target[h.name] = id;
            } else if (sel.value) target[h.name] = sel.value;
          });
          if (habits.length !== s.habits.length) await db.saveSettings({ ...s, habits });
          const byId = Object.fromEntries(habits.map((h) => [h.id, h]));
          // Łączymy wpisy w dni; istniejących wartości nie ruszamy
          const days = {}, magic = [], lang = [];
          for (const e of parsed.entries) {
            const id = target[e.habit];
            if (!id || e.date < from) continue;
            if (id === '__magic') { if (!db.list('magic').some((r) => r.data.date === e.date)) magic.push({ kind: 'magic', id: `magic:loop-${e.date}`, data: { date: e.date, minutes: typeof e.value === 'number' ? Math.round(e.value) : 15, tricks: [], learned: '', links: '', source: 'import' } }); continue; }
            if (id === '__lang') { if (!db.get(`lang:${e.date}`)) lang.push({ kind: 'lang', id: `lang:${e.date}`, data: { date: e.date, anki: false, minutes: typeof e.value === 'number' && e.value > 1 ? Math.round(e.value) : null, acts: ['import'], note: '' } }); continue; }
            const h = byId[id];
            const v = h.type === 'check' || typeof e.value !== 'number' ? true : e.value; // ptaszek bez liczby = zrobione, bez wymyślania wartości
            (days[e.date] ||= {})[id] = v;
          }
          const items = [];
          let n = 0;
          for (const [date, vals] of Object.entries(days)) {
            const cur = db.getDay(date);
            const h = { ...(cur.h || {}) };
            let changed = false;
            for (const [id, v] of Object.entries(vals)) if (h[id] === undefined || h[id] === null || h[id] === '' || h[id] === false) { h[id] = v; changed = true; n++; }
            if (changed) items.push({ kind: 'day', id: `day:${date}`, data: { ...cur, date, h } });
          }
          for (let i = 0; i < items.length; i += 500) await db.saveMany(items.slice(i, i + 500));
          if (magic.length) await db.saveMany(magic);
          if (lang.length) await db.saveMany(lang);
          n += magic.length + lang.length;
          closeModal(); ctx.rerender();
          toast(L(`Zaimportowano ${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}`, `Imported ${n} ${n === 1 ? 'entry' : 'entries'}`), 4000);
        };
      });
    },
  });
}
