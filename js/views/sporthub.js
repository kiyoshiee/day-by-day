// Jedna zakładka „Aktywności” z podzakładkami Bieganie / Rower / Inne.
// Podzakładki to dotychczasowe widoki (sport.js, activities.js) pod tymi samymi adresami (#/bieganie, #/rower, #/aktywnosci),
// więc stare linki (z „Dziś”, nawyków, szybkiego dodawania) dalej działają. Nagłówek i import ze Stravy są wspólne.
import * as M from '../model.js';
import * as db from '../db.js';
import { icon } from '../ui.js';
import { esc } from '../util.js';
import { L } from '../i18n.js';
import { makeSport, SPORTS } from './sport.js';
import * as other from './activities.js';
import * as body from './body.js';
import { stravaBadge } from '../imports.js';

export const SPORT_ROUTES = ['bieganie', 'rower', 'aktywnosci', 'cialo'];
const VIEWS = { bieganie: makeSport(SPORTS.run), rower: makeSport(SPORTS.ride), aktywnosci: other, cialo: body };
const subLabel = (k) => (k === 'aktywnosci' ? L('Inne', 'Other') : k === 'cialo' ? L('Ciało', 'Body') : M.tabName(k));
const addLabel = (k) => (k === 'bieganie' ? L('Dodaj bieg', 'Add run') : k === 'rower' ? L('Dodaj jazdę', 'Add ride') : k === 'cialo' ? L('Dodaj pomiar', 'Add weigh-in') : L('Dodaj aktywność', 'Add activity'));
export const enabledSports = (s = M.settings()) => SPORT_ROUTES.filter((k) => M.moduleOn(k, s));
// Podzakładki z danymi (bez danych o rowerze nie ma zakładki Rower); gdy nie ma żadnych danych – wszystkie włączone
const KIND = { bieganie: 'run', rower: 'ride', aktywnosci: 'act', cialo: 'body' };
export const visibleSports = (cur) => { const on = enabledSports(), withData = on.filter((k) => db.list(KIND[k]).length); return withData.some((k) => k !== 'cialo') ? on.filter((k) => withData.includes(k) || k === cur || k === 'cialo') : on; }; // „Ciało” zawsze widoczne
const routeNow = () => (location.hash.replace(/^#\/?/, '').split('?')[0]) || 'aktywnosci';
// Ostatnio otwarta podzakładka – na nią prowadzi pozycja w menu
export const lastSport = () => { let v = null; try { v = localStorage.getItem('dpd.sport'); } catch { /* brak */ } const on = visibleSports(); return on.includes(v) ? v : on[0] || 'aktywnosci'; };

export function render(p) {
  const k = SPORT_ROUTES.includes(routeNow()) ? routeNow() : 'aktywnosci';
  try { localStorage.setItem('dpd.sport', k); } catch { /* brak */ }
  const subs = visibleSports(k);
  // treść podzakładki bez jej własnego nagłówka
  const body = VIEWS[k].render(p).replace(/^\s*<header class="page-head">[\s\S]*?<\/header>/, '');
  return `<header class="page-head"><div><p class="eyebrow">${L('Ruch', 'Movement')}</p><h1>${esc(M.pageTitle('aktywnosci', L('Aktywności', 'Activities')))}</h1></div>
    <div class="head-actions">${k === "cialo" ? "" : `${stravaBadge()}<button class="btn ghost" data-action="import" title="${L('Import z pliku activities.csv: biegi, jazdy i pozostałe naraz', 'Import from activities.csv: runs, rides and the rest at once')}">${icon('upload', 18)} ${L("Import ze Stravy", "Import from Strava")}</button>`}<button class="btn" data-action="add">${icon('plus', 18)} ${addLabel(k)}</button></div></header>
  ${subs.length > 1 ? `<div class="seg block sport-tabs">${subs.map((s) => `<a href="#/${s}" class="${s === k ? 'on' : ''}">${icon(s === 'bieganie' ? 'run' : s === 'rower' ? 'bike' : s === 'cialo' ? 'scale' : 'act', 16)} ${esc(subLabel(s))}</a>`).join('')}</div>` : ''}
  ${body}
  <button class="fab" data-action="add" aria-label="${addLabel(k)}">${icon('plus', 22)}<span>${addLabel(k)}</span></button>`;
}

export function mount(el, p, ctx) {
  const k = SPORT_ROUTES.includes(routeNow()) ? routeNow() : 'aktywnosci';
  VIEWS[k].mount?.(el, p, ctx);
}
