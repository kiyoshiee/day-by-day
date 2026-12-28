// Kiedy ostatnio był import (Strava, geocaching) – zapisane w ustawieniach (synchronizowane między urządzeniami).
// Przy przycisku „Import” pokazujemy znacznik z datą; po REMIND_DAYS robi się kolorowy i przypomina o nowym imporcie.
import * as db from './db.js';
import { settings } from './model.js';
import { today, addDays, iso } from './util.js';
import { L, getLang, plural } from './i18n.js';

const REMIND_DAYS = 30;

export async function markImported(key) {
  const s = settings();
  await db.saveSettings({ ...s, imports: { ...(s.imports || {}), [key]: new Date().toISOString() } });
}

// hasData: czy są już jakieś dane z tego importu (wtedy brak daty = „nie wiadomo kiedy”)
export function importBadge(key, hasData = true) {
  const raw = settings().imports?.[key];
  const at = raw && !Number.isNaN(new Date(raw).getTime()) ? raw : null; // uszkodzona data = jak brak daty (bez „NaN dni”)
  if (!at) return hasData ? `<span class="imp-badge old" title="${L('Zaimportuj jeszcze raz, żeby zacząć zapisywać datę', 'Import again to start tracking the date')}">${L('Ostatni import: nie wiadomo kiedy', 'Last import: unknown')}</span>` : '';
  const days = Math.max(0, Math.floor((Date.now() - new Date(at)) / 86400000)); // zegar innego urządzenia mógł się spieszyć
  const date = new Date(at).toLocaleDateString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', ...(days > 300 ? { year: 'numeric' } : {}) });
  const ago = days === 0 ? L('dziś', 'today') : days === 1 ? L('wczoraj', 'yesterday') : L(`${days} ${plural(days, 'dzień', 'dni', 'dni')} temu`, `${days} days ago`);
  const old = days >= REMIND_DAYS;
  return `<span class="imp-badge${old ? ' old' : ''}" title="${date}">${L('Ostatni import', 'Last import')}: ${ago}${old ? ` · ${L('pora na nowy', 'time for a new one')}` : ''}</span>`;
}

export const hasStrava = () => db.allRecords().some((r) => r.id.includes(':strava-'));

// Najnowszy dzień z danymi danego importu – zapasowa data, gdy import nie zapisał swojej (starsze importy, inne urządzenie)
export function lastDataDate(key) {
  let v = null;
  const take = (d) => { if (d && (!v || d > v)) v = d; };
  if (key === 'strava') for (const r of db.allRecords()) { if (r.id.includes(':strava-')) take(r.data?.date); }
  else if (key === 'bank') for (const r of [...db.list('tx'), ...db.list('txp')]) { if (r.data?.src === 'bank') take(r.data.date); }
  else if (key === 'geo') for (const r of db.list('find')) take(r.data?.date || r.date);
  return v;
}

// Bez zapisanej daty importu: „Dane do 12 gru” z najnowszego treningu zamiast „nie wiadomo kiedy”
export function stravaBadge() {
  if (phoneFresh()) return `<span class="imp-badge" title="${L('Treningi przychodzą same przez Health Connect', 'Workouts arrive on their own through Health Connect')}">${L('Ostatni trening z telefonu', 'Last workout from your phone')}: ${shortDay(lastPhone())}</span>`;
  if (settings().imports?.strava) return importBadge('strava', true);
  const last = lastDataDate('strava');
  if (!last) return '';
  const days = Math.max(0, Math.floor((Date.now() - new Date(`${last}T12:00`)) / 86400000));
  return `<span class="imp-badge${days >= REMIND_DAYS ? ' old' : ''}">${L('Dane ze Stravy do', 'Strava data until')} ${shortDay(last)}</span>`;
}

// Najnowszy bieg albo jazda, które telefon przysłał sam przez Health Connect
const lastPhone = () => { let v = null; for (const k of ['run', 'ride']) for (const r of db.list(k)) if (r.id.includes(':hc-') && (!v || r.data.date > v)) v = r.data.date; return v; };
// Treningi przychodzą same z telefonu (ostatni najwyżej 14 dni temu): dzień bez treningu to naprawdę dzień bez treningu
const phoneFresh = () => { const v = lastPhone(); return !!v && v >= addDays(today(), -14); };

// Do którego dnia treningi są kompletne: dziś, gdy przychodzą z telefonu, a bez tego najpóźniejsze z: ostatni import ze Stravy, ostatni zapisany bieg, ostatnia jazda.
// Późniejsze dni mogą mieć treningi, których jeszcze nie ma (Strava pozwala pobrać archiwum rzadko) – oznaczamy je, zamiast pokazywać „0”.
let untilCache = { t: 0, v: null };
export function stravaUntil() {
  if (Date.now() - untilCache.t < 3000) return untilCache.v;
  const at = settings().imports?.strava, t = today();
  let v = at && !Number.isNaN(new Date(at).getTime()) ? iso(new Date(at)) : lastDataDate('strava');
  if (v) { // kto nigdy nie importował ze Stravy, nie widzi znaczników
    if (phoneFresh()) v = t;
    else for (const k of ['run', 'ride']) for (const r of db.list(k)) if (!r.data.quick && r.data.date > v && r.data.date <= t) v = r.data.date; // quick = samo odhaczenie, szczegóły dopiero przyjdą
  }
  untilCache = { t: Date.now(), v };
  return v;
}
// Kiedy ostatnio przyszły treningi: import ze Stravy albo telefon (co później)
export const stravaFresh = () => { const at = settings().imports?.strava || lastDataDate('strava'), ph = lastPhone(); return ph && (!at || ph > String(at).slice(0, 10)) ? ph : at; };
export const STRAVA_SRC = ['run', 'ride', 'act'];
export const stravaPending = (src, d) => { const u = STRAVA_SRC.includes(src) && stravaUntil(); return !!u && d > u; };
export const shortDay = (d) => new Date(`${d}T12:00`).toLocaleDateString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short' });
