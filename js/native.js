// Most do wersji na Androida (WebView): powiadomienia, czas ekranowy, tekst z „Udostępnij”.
// Obiekt DbdNative istnieje tylko tam i tylko na naszej domenie; w przeglądarce wszystko tu jest puste.

import * as db from './db.js';
import * as M from './model.js';
import { undoneHabits } from './extras.js';
import { today, addDays, parseISO } from './util.js';
import { L } from './i18n.js';

const N = () => window.DbdNative;
const send = (m) => N()?.postMessage(JSON.stringify(m));
export const native = () => !!N();
export const askNotify = () => send({ t: 'notify' });
export const askUsage = () => send({ t: 'usage' });
export const state = { notify: null, usage: null }; // null = jeszcze nie wiadomo

const SCREEN_KEY = 'dpd.native.screen'; // na tym telefonie, nie na koncie: drugi telefon ma własny czas
export const screenOn = () => localStorage.getItem(SCREEN_KEY) === '1';
export const setScreen = (on) => { localStorage.setItem(SCREEN_KEY, on ? '1' : '0'); if (on) send({ t: 'screen' }); };

const at = (d, hhmm, minus = 0) => {
  const [h, m] = (/^\d{1,2}:\d{2}$/.test(hhmm || '') ? hhmm : '21:00').split(':').map(Number);
  const x = parseISO(d); x.setHours(h, m - minus, 0, 0); return x.getTime();
};
const names = (l) => l.slice(0, 5).join(', ') + (l.length > 5 ? '…' : '');

// Przypomnienia na 7 dni. Telefon pokazuje je bez otwierania aplikacji, a każda zmiana danych liczy listę od nowa.
export function reminders(now = Date.now()) {
  const r = M.settings().reminder || {}, out = [], t0 = today();
  const tasks = r.tasks && M.moduleOn('zadania') ? db.list('task').filter((x) => !x.data.done && x.data.due) : [];
  const events = r.events && M.moduleOn('kalendarz') ? db.list('event').filter((x) => x.data.time) : [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(t0, i);
    if (r.on && !M.isOff(d)) {
      const left = (i ? M.activeHabits().filter((h) => !h.perWeek && h.type !== 'auto') : undoneHabits(d)).filter((h) => h.id !== 'telefon' || !screenOn()); // czas ekranowy wpisze się sam
      if (left.length) out.push({ id: `habits:${d}`, at: at(d, r.time), title: L('Jeszcze do odhaczenia', 'Still to tick off'), text: names(left.map((h) => h.name)), hash: '#/dzis' });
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
  for (const [d, min] of Object.entries(l)) if (d < today() && db.getDay(d).h?.telefon === undefined) await db.updateDay(d, { h: { telefon: min } });
}

export function startNative({ add, rerender }) {
  if (!native()) return;
  let timer = null;
  const plan = () => { clearTimeout(timer); timer = setTimeout(() => send({ t: 'remind', items: reminders() }), 1500); };
  const wake = () => { send({ t: 'status' }); if (screenOn()) send({ t: 'screen' }); plan(); };
  N().onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'add') add(m.text);
    if (m.t === 'screen') fillScreen(m.days);
    if (m.t === 'status') { const ch = state.notify !== m.notify || state.usage !== m.usage; Object.assign(state, m); if (ch && location.hash.startsWith('#/ustawienia')) rerender(); }
  };
  send({ t: 'hello' });
  db.onChange(() => { plan(); fillScreen(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
  wake();
}
