// Import historii nawyków z CSV innej aplikacji (np. Loop Habit Tracker, HabitNow, Habitify, arkusz).
// Obsługuje dwa układy:
//  • szeroki: kolumna z datą + kolumna na każdy nawyk (Loop: Checkmarks.csv)
//  • długi:   wiersz = data + nazwa nawyku (+ wartość / status)
// Każdy nawyk z pliku przypisujesz do nawyku w aplikacji, tworzysz nowy albo pomijasz.
// Istniejące wpisy w aplikacji nie są nadpisywane.

import * as db from './db.js';
import * as M from './model.js';
import { openModal, closeModal, toast, icon } from './ui.js';
import { parseCSV, esc, num } from './util.js';
import { L } from './i18n.js';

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
function cell(v, loop) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (loop) { const n = Number(s); return n === 2 ? true : n === 0 || n === 3 || n === -1 || n === 1 ? null : n >= 1000 ? n / 1000 : null; }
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
    for (const r of data) entries.push({ habit: r[iHabit].trim(), date: parseDate(r[iDate]), value: iVal >= 0 ? cell(r[iVal]) ?? true : true });
  } else { // układ szeroki
    const cols = head.map((h, i) => ({ h, i })).filter(({ i }) => i !== iDate && head[i]);
    const vals = data.flatMap((r) => cols.map(({ i }) => String(r[i] ?? '').trim())).filter(Boolean);
    const loop = vals.length > 0 && vals.every((v) => /^-?\d+$/.test(v)) && vals.some((v) => v === '2'); // Loop Habit Tracker: 2 = zrobione
    for (const r of data) for (const { h, i } of cols) { const v = cell(r[i], loop); if (v !== null && v !== false) entries.push({ habit: h, date: parseDate(r[iDate]), value: v }); }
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
function guess(name, habits) {
  const n = norm(name);
  return habits.find((h) => norm(h.name) === n)?.id || habits.find((h) => n && (norm(h.name).includes(n) || n.includes(norm(h.name))))?.id || '';
}

export function habitImportModal(ctx) {
  let parsed = null;
  openModal(`<h2>${L('Import nawyków z CSV', 'Import habits from CSV')}</h2>
    <p class="muted small">${L('Plik z innej aplikacji do nawyków (np. Loop Habit Tracker, HabitNow) albo arkusza. Każdy nawyk z pliku przypiszesz do nawyku tutaj, utworzysz nowy albo pominiesz. To, co już masz wpisane, nie zostanie nadpisane.', 'A file from another habit app (e.g. Loop Habit Tracker, HabitNow) or a spreadsheet. Map each habit from the file to one here, create a new one or skip it. Anything you already entered stays untouched.')}</p>
    <label class="btn ghost">${icon('upload', 16)} ${L('Wybierz plik CSV', 'Choose a CSV file')}<input type="file" accept=".csv,text/csv" hidden data-file></label>
    <div data-map></div>`, {
    wide: true,
    onMount(m) {
      const box = m.querySelector('[data-map]');
      m.querySelector('[data-file]').addEventListener('change', async (e) => {
        try { parsed = analyse(await e.target.files[0].text()); } catch { box.innerHTML = `<p class="late small">${L('Nie udało się odczytać pliku.', 'Could not read the file.')}</p>`; return; }
        if (!parsed.habits.length) { box.innerHTML = `<p class="late small">${L('Nie znalazłem w pliku dat z zaznaczonymi nawykami.', 'No dates with ticked habits found in the file.')}</p>`; return; }
        const mine = M.settings().habits.filter((h) => h.type !== 'auto');
        const first = parsed.habits.reduce((a, h) => (h.first < a ? h.first : a), '9999');
        box.innerHTML = `<table class="map-table"><thead><tr><th>${L('W pliku', 'In the file')}</th><th>${L('Dni', 'Days')}</th><th>${L('Do nawyku', 'Into habit')}</th></tr></thead><tbody>
          ${parsed.habits.map((h, i) => `<tr><td><b>${esc(h.name)}</b><small class="muted">${h.first} → ${h.last}</small></td><td>${h.n}</td>
            <td><select data-i="${i}"><option value="">${L('— pomiń —', '— skip —')}</option><option value="__new">${L('+ nowy nawyk', '+ new habit')}</option>${mine.map((x) => `<option value="${x.id}"${guess(h.name, mine) === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>
          <label class="inline small">${L('Importuj od dnia', 'Import from')} <input type="date" data-from value="${first}" class="date-sm"></label>
          <p class="muted small">${L('Długa historia z importu liczy się w statystykach jak każda inna. Jeśli wolisz zacząć „na świeżo”, ustaw późniejszą datę.', 'Long imported history counts in stats like any other. Prefer a fresh start? Pick a later date.')}</p>
          <div class="form-actions"><button class="btn" data-go>${L('Importuj', 'Import')}</button></div>`;
        box.querySelector('[data-go]').onclick = async () => {
          const from = box.querySelector('[data-from]').value || '0000';
          const s = M.settings();
          const habits = [...s.habits];
          const target = {};
          box.querySelectorAll('select[data-i]').forEach((sel) => {
            const h = parsed.habits[Number(sel.dataset.i)];
            if (sel.value === '__new') {
              const id = norm(h.name).replace(/ /g, '-').slice(0, 30) + '-' + Date.now().toString(36).slice(-4);
              habits.push({ id, name: h.name, type: h.numeric ? 'number' : 'check', color: M.PALETTE[habits.length % M.PALETTE.length], active: true });
              target[h.name] = id;
            } else if (sel.value) target[h.name] = sel.value;
          });
          if (habits.length !== s.habits.length) await db.saveSettings({ ...s, habits });
          const byId = Object.fromEntries(habits.map((h) => [h.id, h]));
          // Łączymy wpisy w dni; istniejących wartości nie ruszamy
          const days = {};
          for (const e of parsed.entries) {
            const id = target[e.habit];
            if (!id || e.date < from) continue;
            const h = byId[id];
            const v = h.type === 'check' ? true : typeof e.value === 'number' ? e.value : (h.goal || 1);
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
          closeModal(); ctx.rerender();
          toast(L(`Zaimportowano ${n} wpisów z ${items.length} dni`, `Imported ${n} entries over ${items.length} days`), 4000);
        };
      });
    },
  });
}
