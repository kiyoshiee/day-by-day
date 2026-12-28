// Most do wersji na Androida (WebView): powiadomienia, czas ekranowy, tekst z „Udostępnij”.
// Obiekt DbdNative istnieje tylko tam i tylko na naszej domenie; w przeglądarce wszystko tu jest puste.

import * as db from './db.js';
import * as M from './model.js';
import { undoneHabits } from './extras.js';
import { plan as yearPlan, longRun, strengthOn, toggleStrength } from './plan.js';
import { nextRuns, runName } from './runplan.js';
import { shopLists, splitItems, addItems } from './views/shopping.js';
import { noteList } from './views/notes.js';
import { upcoming, refreshGoogle } from './views/calendar.js';
import { today, addDays, weekStart, parseISO, iso, pad, fmtNum, dm } from './util.js';
import { toast } from './ui.js';
import { L } from './i18n.js';

const N = () => window.DbdNative;
const send = (m) => N()?.postMessage(JSON.stringify(m));
export const native = () => !!N();
export const askNotify = (open = false) => send({ t: 'notify', open }); // open: gdy zgoda już jest, otwórz ustawienia powiadomień (od 0.8)
export const openHealth = () => send({ t: 'health' });
export const updateApp = () => send({ t: 'update' });
export const askUsage = () => send({ t: 'usage' });
export const state = { notify: null, usage: null, health: null, healthOk: null, limits: null, version: null, versionName: '' }; // health: czy telefon ma Health Connect, healthOk: czy jest zgoda (od 0.8); null = jeszcze nie wiadomo

const SCREEN_KEY = 'dpd.native.screen'; // na tym telefonie, nie na koncie: drugi telefon ma własny czas
export const screenOn = () => localStorage.getItem(SCREEN_KEY) === '1';
const SCREEN_OFF = 'dpd.native.screenOff'; // wyłączone tutaj, a konto jeszcze o tym nie wie
export const setScreen = (on) => {
  localStorage.setItem(SCREEN_KEY, on ? '1' : '0');
  if (on) localStorage.removeItem(SCREEN_OFF); else localStorage.setItem(SCREEN_OFF, '1');
  if (on) send({ t: 'screen' });
  shareScreen();
};
// Stan przełącznika dla innych urządzeń. Ustawienia to jeden rekord, więc zapis dopiero na świeżych danych.
let sharing = false;
async function shareScreen() {
  const off = localStorage.getItem(SCREEN_OFF) === '1';
  if (sharing || !native() || !(off || screenOn()) || !fresh()) return;
  sharing = true;
  try {
    const s = M.settings(), want = !off;
    if (!!s.screenAuto !== want) await db.saveSettings({ ...s, screenAuto: want });
    localStorage.removeItem(SCREEN_OFF);
  } finally { sharing = false; }
}

// Ekran limitów w aplikacji ma ten sam przełącznik czasu ekranowego (od APK 0.9.8), więc telefon zna jego stan
const status = () => send({ t: 'status', habit: M.activeHabits().some((h) => h.id === 'telefon'), screen: screenOn() });
const ALL_HABITS = 18; // od tej wersji widżet zna nawyki z formularzem i czas ekranowy, który wpisuje się sam
const LIMITS_IN = 17; // od tej wersji limity otwierają się od razu, bez strony pośredniej

const at = (d, hhmm, minus = 0) => {
  const [h, m] = (/^\d{1,2}:\d{2}$/.test(hhmm || '') ? hhmm : '21:00').split(':').map(Number);
  const x = parseISO(d); x.setHours(h, m - minus, 0, 0); return x.getTime();
};
const tickable = (h) => h.type === 'check'; // liczby (sen, strony) trzeba wpisać w aplikacji
const names = (l) => l.slice(0, 5).join(', ') + (l.length > 5 ? '…' : '');

// Przypomnienia na 7 dni. Telefon pokazuje je bez otwierania aplikacji, a każda zmiana danych liczy listę od nowa.
export function reminders(now = Date.now()) {
  const r = M.settings().reminder || {}, out = [], t0 = today();
  const tasks = r.tasks && M.moduleOn('zadania') ? db.list('task').filter((x) => !x.data.done && x.data.due) : [];
  const events = r.events && M.moduleOn('kalendarz') ? db.list('event').filter((x) => x.data.time) : [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(t0, i);
    if (r.on && !M.isOff(d)) {
      const left = (i ? M.activeHabits().filter((h) => !h.perWeek && !M.isOff(d, h)) : undoneHabits(d)).filter((h) => h.id !== 'telefon' || !screenOn()); // czas ekranowy wpisze się sam
      if (left.length) out.push({ id: `habits:${d}`, at: at(d, r.time), title: L('Jeszcze do odhaczenia', 'Still to tick off'), text: names(left.map((h) => h.name)), left: left.map((h) => ({ id: h.id, name: h.name, tick: tickable(h) })), hash: '#/dzis' });
    }
    const ts = tasks.filter((x) => x.data.due <= d);
    if (ts.length) out.push({ id: `tasks:${d}`, at: at(d, '8:00'), title: L('Zadania na dziś', 'Tasks for today'), text: names(ts.map((x) => x.data.title)), hash: '#/zadania' });
    events.filter((x) => x.data.date === d).forEach((x) => out.push({ id: `event:${x.id}`, at: at(d, x.data.time, 30), title: x.data.title, text: [x.data.time, x.data.location].filter(Boolean).join(' · '), hash: '#/kalendarz' }));
    if (r.week && parseISO(d).getDay() === 0) out.push({ id: `week:${d}`, at: at(d, '19:00'), title: L('Koniec tygodnia', 'End of the week'), text: L('Uzupełnij brakujące dni i zobacz podsumowanie.', 'Fill in the missing days and see your summary.'), hash: '#/nawyki' });
  }
  return out.filter((x) => x.at > now);
}

// Zapis z telefonu dopiero na świeżych danych: dzień to jeden rekord, więc dopisek do starej lokalnej kopii
// nadpisałby to, co w międzyczasie uzupełniono na innym urządzeniu. Bez konta nie ma na co czekać.
export const fresh = () => (db.sync.user ? db.sync.status === 'ok' && Date.now() - db.sync.lastSync < 90_000 : !localStorage.getItem('dpd.localOwner'));

// Czas ekranowy z telefonu → nawyk „telefon”, tylko w dni bez wpisu
let days = null;
export async function fillScreen(d = days) {
  days = d;
  if (!days || !fresh()) return;
  const h = M.activeHabits().find((x) => x.id === 'telefon'), l = days; days = null;
  if (!h || !screenOn()) return;
  for (const [d, min] of Object.entries(l)) if (d < today() && db.getDay(d).h?.telefon == null) await db.updateDay(d, { h: { telefon: min } });
}

// Bieganie na ten i następny tydzień: długi bieg z planu roku, a bez planu same kilometry
function runState() {
  const t = today(), race = M.settings().run?.race?.date, p = yearPlan();
  const name = (km) => L(`Długi bieg: ${fmtNum(km, 1)} km`, `Long run: ${fmtNum(km, 1)} km`);
  const weeks = [0, 7].map((n) => {
    const from = addDays(weekStart(t), n), long = (p?.start && longRun(p, from))?.km || 0;
    const km = db.list('run').filter((r) => r.data.date >= from && r.data.date <= addDays(from, 6)).map((r) => Number(r.data.km) || 0);
    const best = Math.max(0, ...km), total = km.reduce((a, b) => a + b, 0);
    if (!long) return { from, title: L(`${fmtNum(total, 1)} km w tym tygodniu`, `${fmtNum(total, 1)} km this week`), sub: L(`biegi: ${km.length}`, `runs: ${km.length}`), n: km.length };
    return { from, title: best >= long ? L('Długi bieg zrobiony', 'Long run done') : name(long), sub: L(`biegi ${km.length} z 3`, `runs ${km.length} of 3`), n: km.length, of: 3 };
  });
  // biegi z planu (od APK 0.9.7); kilka tygodni naprzód, żeby widżet działał też bez otwierania aplikacji
  const longs = nextRuns(p, 4).map((x) => ({ date: x.date, title: x.kind === 'race' ? (M.settings().run.race.name || L('Start', 'Race')) : `${runName(x)}: ${fmtNum(x.km, 1)} km`, done: false }));
  // przy biegu z planu (od APK 0.9.7) liczba biegów z tego tygodnia myliła, bo bieg bywa już z następnego
  if (longs.length && state.version >= 16) weeks.forEach((w) => { w.sub = ''; });
  return { weeks, longs, race: race >= t ? race : '' };
}
function weekState(idx) {
  const t = today(), from = weekStart(t);
  return { from, pct: Math.round(M.weekScore(t, idx).pct * 100), days: [...Array(7)].map((_, i) => (addDays(from, i) > t ? 0 : Math.round(M.dayScore(addDays(from, i), idx).pct * 100))) };
}

// Nawyki liczone z modułów: te bez formularza widżet zapisuje sam, resztę otwiera w aplikacji
const FORMS = { meal: 'kuchnia', act: 'aktywnosci', geo: 'geo' };
const selfScreen = (h) => h.id === 'telefon' && screenOn();
// Liczba przy nawyku na widżecie: minuty i strony jako liczba, formularze gotowym tekstem („2 dania”), odhaczane bez niczego
const shown = (h, v) => (v === true ? '' : h.type !== 'auto' ? String(v) : h.source === 'magic' ? String(Math.round(v)) : FORMS[h.source] ? M.displayValue(h, v).replace('✓', '') : '');
// Zapis takiego nawyku z widżetu, tak samo jak odhaczenie na „Dziś”. Powtórzony niczego nie dubluje.
async function saveAuto(h, d, v) {
  const on = db.list(h.source).filter((r) => r.data.date === d);
  if (h.source === 'magic' && typeof v === 'number') {
    // wpisana liczba to minuty z całego dnia: różnicę dostaje ostatnia sesja
    const last = on[on.length - 1], rest = on.slice(0, -1).reduce((s, r) => s + (Number(r.data.minutes) || 1), 0), min = Math.round(v) - rest;
    if (!last) { if (min > 0) await db.save('magic', { date: d, minutes: min, tricks: [], learned: '', links: '' }); } else if (min > 0) await db.save('magic', { ...last.data, minutes: min }, last.id);
  } else if (h.source === 'lang') {
    const id = `lang:${d}`, cur = db.get(id)?.data || { minutes: null, acts: [], note: '' };
    if (!cur.anki) await db.save('lang', { ...cur, date: d, anki: true }, id);
  } else if (h.source === 'gym') { if (!strengthOn(d)) await toggleStrength(d); }
  else if ((h.source === 'run' || h.source === 'ride') && !on.length) await db.save(h.source, { date: d, km: 0, sec: 0, quick: true });
}

// Stan dla widżetów: nawyki codzienne, zadania na najbliższy tydzień, nazwy list zakupów, notatki, wydarzenia, bieganie i tydzień
export function dayState() {
  const d = today(), idx = M.buildIndex(), until = addDays(d, 7);
  // wszystkie codzienne nawyki; te kilka razy w tygodniu zostają w aplikacji, bo zaległe byłyby na widżecie co dzień
  const mine = M.selfLast(M.activeHabits()).filter((h) => !h.perWeek && (state.version >= ALL_HABITS || !(FORMS[h.source] || selfScreen(h)))).map((h) => {
      if (selfScreen(h)) return { id: h.id, name: h.name, tick: false, auto: true, color: h.color, unit: h.unit || 'min', done: M.isDone(h, M.habitValue(h, d, idx)), goal: h.goal ? `limit: ${fmtNum(h.goal, 1)} ${h.unit || 'min'}` : '' };
      if (h.type === 'auto') { const num = h.source === 'magic', v = M.habitValue(h, d, idx); return { id: h.id, name: h.name, tick: !num && !FORMS[h.source], color: h.color, done: M.isDone(h, v), ...(num ? { num: 'number', unit: 'min', target: 0, val: `${Math.round(v || 0)} min`, zero: '0 min', goal: '' } : {}), ...(FORMS[h.source] ? { open: `#/${FORMS[h.source]}` } : {}) }; }
      const v = M.habitValue(h, d, idx), num = h.type === 'number' || h.type === 'limit', u = (n) => `${fmtNum(n, 1)} ${h.unit || ''}`.trim();
      return { id: h.id, name: h.name, tick: tickable(h), color: h.color, done: M.isDone(h, v), ...(num ? { num: h.type, unit: h.unit || '', target: Number(h.goal) || 0, val: u(Number(v) || 0), zero: u(0), goal: h.goal ? `${h.type === 'limit' ? L('limit', 'limit') : L('cel', 'goal')}: ${u(h.goal)}` : '' } : {}) };
    });
  // nawyki na urlopie znikają z dzisiejszej listy; defs = wszystkie, do przewijania poprzednich dni
  const resting = new Set(M.activeHabits().filter((h) => M.isOff(d, h)).map((h) => h.id)), now = mine.filter((h) => !resting.has(h.id));
  // ostatnie 7 dni do przewijania strzałkami (od APK 0.9.7): { id: [wpisana liczba, czy zrobione] }
  const days = Object.fromEntries([...Array(7)].map((_, i) => addDays(d, -i)).map((x) => [x, M.isOff(x) ? { off: true } : { h: Object.fromEntries(M.activeHabits().filter((h) => mine.some((m) => m.id === h.id)).map((h) => [h, M.habitValue(h, x, idx)]).filter(([, v]) => v !== null && v !== '' && v !== false).map(([h, v]) => [h.id, [shown(h, v), M.isDone(h, v)]])) }]));
  return {
    date: d,
    habits: now, ...(now.length < mine.length ? { defs: mine } : {}), days,
    tasks: M.moduleOn('zadania') ? db.list('task').filter((x) => !x.data.done && x.data.due && x.data.due <= until).sort((a, b) => a.data.due.localeCompare(b.data.due)).slice(0, 60).map((x) => ({ id: x.id, name: x.data.title, due: x.data.due })) : [],
    tasksDone: M.moduleOn('zadania') ? db.list('task').filter((x) => x.data.done && String(x.data.doneAt || '').slice(0, 10) === d).length : 0,
    lists: M.moduleOn('zakupy') ? shopLists().map((x) => ({ id: x.id, name: x.name })) : [],
    notes: M.moduleOn('notatki') ? noteList().slice(0, 300) : [],
    events: M.moduleOn('kalendarz') ? upcoming() : [],
    run: M.moduleOn('bieganie') ? runState() : null,
    week: weekState(idx),
  };
}

// Odhaczenia z widżetu i powiadomień: [{ k: 'h' | 't' | 's', id, d, v? }]; v to liczba wpisana na widżecie (sen, strony). Telefon trzyma je, dopóki nie potwierdzimy zapisu.
let ticks = [];
export async function applyTicks(l = ticks) {
  ticks = l;
  if (!ticks.length || !fresh()) return;
  const todo = ticks; ticks = [];
  for (const x of todo) {
    const auto = x.k === 'h' && M.settings().habits.find((h) => h.id === x.id && h.type === 'auto');
    if (auto) { await saveAuto(auto, x.d, x.v); continue; }
    if (x.k === 'h' && typeof x.v === 'number') { if (M.settings().habits.some((h) => h.id === x.id)) await db.updateDay(x.d, { h: { [x.id]: x.v } }); continue; }
    if (x.k === 'h') { if (M.settings().habits.some((h) => h.id === x.id) && !db.getDay(x.d).h?.[x.id]) await db.updateDay(x.d, { h: { [x.id]: true } }); continue; }
    const r = db.get(x.id);
    if (!r || r.data.done || r.kind !== (x.k === 't' ? 'task' : 'shop')) continue;
    await db.save(r.kind, { ...r.data, done: true, doneAt: x.k === 't' ? x.d : new Date().toISOString() }, r.id);
  }
  send({ t: 'ticked', items: todo });
  repaint();
}

// Dopisane z widżetów: [{ id, k: 'shop' | 'note', list, text, at }]. Ślad po id chroni przed podwójnym dodaniem,
// gdyby telefon nie dostał potwierdzenia.
const ADDED_KEY = 'dpd.native.added';
let adds = [], adding = false, repaint = () => {}; // odświeża otwarty widok, ale nie w trakcie pisania
export async function applyAdds(l = adds) {
  adds = l;
  if (!adds.length || adding || !fresh()) return;
  adding = true;
  const todo = adds; adds = [];
  const seen = () => JSON.parse(localStorage.getItem(ADDED_KEY) || '[]');
  const ok = [];
  for (const x of todo) {
    if (!seen().includes(x.id)) {
      localStorage.setItem(ADDED_KEY, JSON.stringify([...seen(), x.id].slice(-100)));
      try {
        if (x.k === 'shop') { const list = shopLists().some((s) => s.id === x.list) ? x.list : 'main'; await addItems(splitItems(x.text, list), '', list); }
        else { const now = new Date(x.at || Date.now()).toISOString(); await db.save('note', { title: '', body: x.text, pinned: false, created: now, updated: now }); }
      } catch { localStorage.setItem(ADDED_KEY, JSON.stringify(seen().filter((i) => i !== x.id))); continue; }
    }
    ok.push(x.id);
  }
  adding = false;
  send({ t: 'added', ids: ok });
  repaint();
  if (adds.length) applyAdds(); // przyszły w trakcie zapisu
}

// Treningi z Health Connect (Strava, Garmin…): [{ id, kind: 'run' | 'ride', at, sec, km }]. Bez duplikatów z importem i wpisami ręcznymi.
const RUNS_KEY = 'dpd.native.runs';
export const runsOn = () => localStorage.getItem(RUNS_KEY) === '1';
export const setRuns = (on) => { localStorage.setItem(RUNS_KEY, on ? '1' : '0'); if (on) send({ t: 'runs', ask: true }); };
// Co telefon ostatnio przysłał z Health Connect: { n, last, at, skipped, error } albo null, gdy jeszcze nie pytaliśmy
const RUNS_INFO = 'dpd.native.runsInfo';
export const runsInfo = () => { try { return JSON.parse(localStorage.getItem(RUNS_INFO)); } catch { return null; } };
const noteRuns = ({ items: l, skipped = [], error = '' }) => localStorage.setItem(RUNS_INFO, JSON.stringify({ at: Date.now(), error, skipped: skipped.sort((a, b) => b.at - a.at).slice(0, 5), n: l.length, last: l.length ? iso(new Date(Math.max(...l.map((x) => x.at)))) : null }));
// „Sprawdź” na karcie Health Connect: zawsze mówi, co wyszło. Starsze APK (do 0.9.6) przy błędzie nie odpowiada wcale.
let checking = 0;
export const checkRuns = () => {
  clearTimeout(checking); setRuns(true); toast(L('Sprawdzam treningi w telefonie…', 'Checking workouts on the phone…'));
  checking = setTimeout(() => { checking = 0; toast(L('Telefon nie odpowiedział. Zamknij Day by day, otwórz ponownie i spróbuj jeszcze raz.', 'The phone didn’t respond. Close Day by day, open it again and retry.')); }, 10000);
};
function checked(m, added) {
  if (!checking) return;
  clearTimeout(checking); checking = 0;
  if (added) return; // o dodanych mówi już addRuns
  const i = runsInfo();
  toast(m.error ? L('Telefon nie oddał treningów. Spróbuj jeszcze raz.', 'The phone didn’t share the workouts. Try again.')
    : i.n ? L(`Nic nowego. Ostatni trening w telefonie: ${dm(i.last)}.`, `Nothing new. Latest workout on the phone: ${dm(i.last)}.`)
      : L('W Health Connect nie ma biegu ani jazdy z dystansem.', 'Health Connect has no run or ride with a distance.'));
}
let runs = null;
export async function addRuns(l = runs) {
  runs = l;
  if (!runs || !fresh() || !runsOn()) return 0;
  const todo = runs; runs = null; let n = 0;
  for (const x of todo) {
    const id = `${x.kind}:hc-${x.id}`, dt = new Date(x.at), date = iso(dt), km = Math.round(x.km * 100) / 100;
    if (!['run', 'ride'].includes(x.kind) || !(km > 0.1) || db.known(id)) continue; // usunięty ręcznie nie wraca
    const day = db.list(x.kind).filter((r) => r.data.date === date);
    if (day.some((r) => !r.data.quick && M.sameRun(r.data, { km }))) continue;
    for (const q of day.filter((r) => r.data.quick)) await db.remove(q.id);
    await db.save(x.kind, { date, time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, km, sec: Math.round(x.sec), elev: null, name: '', note: '', link: '', source: 'hc' }, id);
    n++;
  }
  if (n) repaint();
  if (n) toast(L(`Dodane treningi z telefonu: ${n}`, `Workouts added from the phone: ${n}`));
  return n;
}

export function startNative({ add, rerender, refresh, nav }) {
  if (!native()) return;
  repaint = refresh;
  let timer = null, loadingEvents = false, waits = 0;
  const menu = () => send({ t: 'nav', ...nav() }); // ekran limitów ma to samo menu (od APK 0.9.10)
  const plan = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (state.version === null && waits++ < 3) return plan(); // format danych zależy od wersji APK, więc najpierw czekamy na jej odpowiedź
      menu(); send({ t: 'day', day: dayState() }); send({ t: 'remind', items: reminders() });
      if (fresh() && !ticks.length && !adds.length && !adding && !loadingEvents && (!db.sync.user || !db.unsyncedCount())) send({ t: 'idle' }); // synchronizacja w tle może się zakończyć
    }, 1500);
  };
  const wake = () => { status(); if (screenOn()) send({ t: 'screen' }); shareScreen(); if (runsOn()) send({ t: 'runs' }); events(); plan(); };
  // wydarzenia z Google odświeża zwykle zakładka Kalendarz; dla widżetu robimy to też bez niej
  const events = async () => { if (loadingEvents || !M.moduleOn('kalendarz')) return; loadingEvents = true; try { await refreshGoogle(); } finally { loadingEvents = false; plan(); } };
  N().onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'add') add(m.text);
    if (m.t === 'screen') fillScreen(m.days);
    if (m.t === 'screenSet') { setScreen(m.on); status(); if (location.hash.startsWith('#/ustawienia')) rerender(); }
    if (m.t === 'ticks') applyTicks(m.items);
    if (m.t === 'adds') applyAdds(m.items);
    if (m.t === 'runs') { noteRuns(m); addRuns(m.items).then((n) => checked(m, n)); if (location.hash.startsWith('#/ustawienia?s=polaczenia')) rerender(); }
    if (m.t === 'status') { const ch = state.notify !== m.notify || state.usage !== m.usage || state.health !== m.health || state.healthOk !== (m.healthOk ?? null) || state.limits !== (m.limits ?? null) || state.version !== (m.version ?? null), first = state.version === null; Object.assign(state, m); if (first) plan(); document.dispatchEvent(new Event('dbd-status')); if (ch && location.hash.startsWith('#/ustawienia')) rerender(); }
    if (m.t === 'update') document.dispatchEvent(new CustomEvent('dbd-update', { detail: m }));
  };
  send({ t: 'hello', v: 2 }); // 2: przyjmujemy liczby z widżetu
  db.onChange(() => { plan(); shareScreen(); fillScreen(); applyTicks(); applyAdds(); addRuns(); });
  document.addEventListener('click', (e) => {
    if (!(state.version >= LIMITS_IN) || !e.target.closest?.('a[href="#/ustawienia?s=limity"]')) return;
    e.preventDefault(); status(); menu(); location.href = 'daybyday://limits';
  }, true);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  wake();
}
