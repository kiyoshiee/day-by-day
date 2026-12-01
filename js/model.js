// Logika nawyków: domyślna konfiguracja, liczenie "zrobione / nie", procenty.

import * as db from './db.js';
import { addDays, parseISO, dowMon, weekStart, today, sum } from './util.js';

export const PALETTE = ['#7c6cf2', '#4f8ff7', '#2ec4b6', '#22c55e', '#f5a524', '#fb7a3c', '#ef4444', '#ec4899', '#a855f7', '#14b8a6', '#38bdf8', '#e11d48'];

// type: check (ptaszek) | number (więcej = lepiej, cel) | limit (mniej = lepiej, limit) | auto (liczone z modułu)
// perWeek: puste = codziennie; liczba = cel X razy w tygodniu (nie obniża dziennego %)
// Moduły (zakładki), które można wyłączyć w ustawieniach.
export const MODULES = {
  bieganie: { label: 'Bieganie', desc: 'dziennik biegów, rekordy, import ze Stravy' },
  rower: { label: 'Rower', desc: 'dziennik jazd, prędkość, przewyższenia, import ze Stravy' },
  magia: { label: 'Magia karciana', desc: 'sesje ćwiczeń, biblioteka: tricks, sleights, flourishes' },
  kuchnia: { label: 'Kuchnia', desc: 'dania ze zdjęciami i ocenami, książka przepisów' },
  zadania: { label: 'Zadania', desc: 'lista zadań z terminami' },
  sekunda: { label: 'Sekunda dziennie', desc: 'klatki z rocznych filmów, „ten dzień w historii”' },
};
const SOURCE_MODULE = { run: 'bieganie', ride: 'rower', magic: 'magia', meal: 'kuchnia' };
export const habitModule = (h) => h.module || (h.type === 'auto' ? SOURCE_MODULE[h.source] : null);

export const DEFAULT_SETTINGS = {
  v: 2,
  theme: 'auto',
  modules: Object.fromEntries(Object.keys(MODULES).map((k) => [k, true])),
  habits: [
    { id: 'medytacja', name: 'Medytacja', type: 'number', unit: 'min', goal: 10, color: '#4f8ff7', active: true },
    { id: 'czytanie', name: 'Czytanie', type: 'number', unit: 'str.', goal: 10, color: '#7c6cf2', active: true },
    { id: 'witaminy', name: 'Witaminy', type: 'check', color: '#2ec4b6', active: true },
    { id: 'telefon', name: 'Czas ekranowy', type: 'limit', unit: 'min', goal: 150, color: '#ef4444', active: true },
    { id: 'bez-telefonu-w-lozku', name: 'Bez telefonu w łóżku', type: 'check', color: '#14b8a6', active: true },
    { id: 'sen', name: 'Sen', type: 'number', unit: 'h', goal: 7.5, color: '#a855f7', active: true },
    { id: 'rozciaganie', name: 'Rozciąganie', type: 'check', color: '#ec4899', active: true },
    { id: 'sekunda', name: 'Sekunda dnia nagrana', type: 'check', module: 'sekunda', color: '#e11d48', active: true },
    { id: 'bieganie', name: 'Bieganie', type: 'auto', source: 'run', unit: 'km', perWeek: 3, color: '#22c55e', active: true },
    { id: 'rower', name: 'Rower', type: 'auto', source: 'ride', unit: 'km', perWeek: 2, color: '#0ea5e9', active: true },
    { id: 'magia', name: 'Magia karciana', type: 'auto', source: 'magic', unit: 'min', color: '#f5a524', active: true },
    { id: 'gotowanie', name: 'Gotowanie', type: 'auto', source: 'meal', perWeek: 3, color: '#fb7a3c', active: true },
    { id: 'woda', name: 'Woda', type: 'check', color: '#38bdf8', active: false },
  ],
};

export const SOURCES = { run: 'Bieganie (z modułu)', ride: 'Rower (z modułu)', magic: 'Magia (z sesji)', meal: 'Gotowanie (z kuchni)' };
export const TYPES = { check: 'Ptaszek', number: 'Liczba z celem', limit: 'Limit (mniej = lepiej)', auto: 'Automatycznie z modułu' };

// Ustawienia + migracja starszych zapisów (np. nowy moduł Rower).
export function settings() {
  const s = db.getSettings(DEFAULT_SETTINGS);
  s.modules = { ...DEFAULT_SETTINGS.modules, ...(s.modules || {}) };
  const raw = db.get('settings')?.data;
  if (raw && (raw.v || 1) < 2) {
    let habits = s.habits.map((h) => (h.id === 'sekunda' && !h.module ? { ...h, module: 'sekunda' } : h));
    if (!habits.some((h) => h.source === 'ride')) {
      const rower = DEFAULT_SETTINGS.habits.find((h) => h.id === 'rower');
      const i = habits.findIndex((h) => h.source === 'run');
      habits = i >= 0 ? [...habits.slice(0, i + 1), rower, ...habits.slice(i + 1)] : [...habits, rower];
    }
    s.habits = habits; s.v = 2;
  }
  return s;
}
export const moduleOn = (key, s = settings()) => !key || s.modules[key] !== false;

// Zakładki: domyślne nazwy (można je zmienić w ustawieniach) i kolejność.
export const TABS = { dzis: 'Dziś', nawyki: 'Nawyki', bieganie: 'Bieganie', rower: 'Rower', magia: 'Magia', kuchnia: 'Kuchnia', zadania: 'Zadania', sekunda: 'Sekunda' };
export const tabName = (k, s = settings()) => (s.names?.[k] || '').trim() || TABS[k] || k;
// Tytuł strony: własna nazwa, jeśli ustawiona, inaczej domyślny (dłuższy) tytuł widoku.
export const pageTitle = (k, fallback, s = settings()) => (s.names?.[k] || '').trim() || fallback;
export const tabOrder = (s = settings()) => {
  const o = (s.order || []).filter((k) => TABS[k]);
  return [...o, ...Object.keys(TABS).filter((k) => !o.includes(k))];
};
export const activeHabits = () => { const s = settings(); return s.habits.filter((h) => h.active && moduleOn(habitModule(h), s)); };

// Indeksy modułów po dacie (budowane raz na render).
export function buildIndex() {
  const byDate = (kind, valFn) => {
    const m = {};
    for (const r of db.list(kind)) { const d = r.data.date; if (d) m[d] = (m[d] || 0) + valFn(r.data); }
    return m;
  };
  return {
    run: byDate('run', (d) => Number(d.km) || 0.0001),
    ride: byDate('ride', (d) => Number(d.km) || 0.0001),
    magic: byDate('magic', (d) => Number(d.minutes) || 1),
    meal: byDate('meal', () => 1),
  };
}

// Pół-gwiazdki: 3.5 -> "3,5"
export const fmtRating = (r) => (r ? String(r).replace('.', ',') : '');

export function habitValue(habit, date, idx) {
  if (habit.type === 'auto') return idx[habit.source]?.[date] ?? null;
  const v = db.getDay(date).h?.[habit.id];
  return v === undefined ? null : v;
}

export function isDone(habit, v) {
  if (v === null || v === undefined || v === '' || v === false) return false;
  switch (habit.type) {
    case 'check': return !!v;
    case 'number': return habit.goal ? Number(v) >= Number(habit.goal) : Number(v) > 0;
    case 'limit': return Number(v) <= Number(habit.goal);
    case 'auto': return Number(v) > 0;
    default: return !!v;
  }
}

// 0..1 – częściowe wykonanie (do cieniowania kratek)
export function level(habit, v) {
  if (isDone(habit, v)) return 1;
  if (v === null || v === undefined || v === '' || v === false) return 0;
  if (habit.type === 'number' && habit.goal) return Math.min(0.66, Math.max(0.25, Number(v) / Number(habit.goal)));
  if (habit.type === 'limit') return 0.15; // wpisane, ale ponad limit
  return 0;
}

const isDaily = (h) => !h.perWeek;

// Dzienny wynik: tylko nawyki codzienne.
export function dayScore(date, idx, habits = activeHabits()) {
  const daily = habits.filter(isDaily);
  const done = daily.filter((h) => isDone(h, habitValue(h, date, idx))).length;
  return { done, total: daily.length, pct: daily.length ? done / daily.length : 0, any: done > 0 };
}

// Tydzień (pon–nd) zawierający datę; liczy tylko dni do "dziś".
export function weekScore(date, idx, habits = activeHabits()) {
  const start = weekStart(date);
  const t = today();
  const days = [...Array(7)].map((_, i) => addDays(start, i)).filter((d) => d <= t);
  if (!days.length) return { pct: 0, perHabit: [] };
  const perHabit = habits.map((h) => {
    const done = days.filter((d) => isDone(h, habitValue(h, d, idx))).length;
    const target = h.perWeek ? Math.min(h.perWeek, 7) : days.length;
    return { habit: h, done, target, pct: Math.min(1, done / target) };
  });
  return { pct: perHabit.length ? sum(perHabit.map((p) => p.pct)) / perHabit.length : 0, perHabit, days };
}

// Najdłuższa i obecna seria (dni z rzędu) dla nawyku codziennego.
export function streaks(habit, idx, fromDate, toDate) {
  let best = 0, cur = 0;
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    if (isDone(habit, habitValue(habit, d, idx))) { cur++; best = Math.max(best, cur); } else cur = 0;
  }
  return { best, current: cur };
}

export function displayValue(habit, v) {
  if (v === null || v === undefined || v === '') return '';
  if (habit.type === 'check') return v ? '✓' : '';
  if (habit.type === 'auto') {
    if (habit.source === 'run' || habit.source === 'ride') return `${Number(v).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} km`;
    if (habit.source === 'magic') return `${Math.round(v)} min`;
    if (habit.source === 'meal') return v > 1 ? `${v} dania` : '1 danie';
  }
  return `${String(v).replace('.', ',')} ${habit.unit || ''}`.trim();
}

export const firstDataDate = () => {
  let min = today();
  for (const r of db.allRecords()) if (r.date && r.date < min && r.kind !== 'frame') min = r.date;
  return min;
};

export { parseISO, dowMon };
