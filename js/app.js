// Start aplikacji: routing (#/dzis, #/nawyki ...), nawigacja, przerysowywanie widoków.

import * as db from './db.js';
import { icon, closeModal, hydrateImages } from './ui.js';
import { esc, today as todayISO } from './util.js';
import './datepicker.js';
import { L, setLang } from './i18n.js';
import { settings, MODULES, tabName, groupedTabOrder, navGroupOf, NAV_GROUPS } from './model.js';
import * as M from './model.js';
import * as today from './views/today.js';
import * as habits from './views/habits.js';
import * as sportHub from './views/sporthub.js';
import { SPORT_ROUTES, enabledSports, lastSport } from './views/sporthub.js';
import * as magic from './views/magic.js';
import * as cooking from './views/cooking.js';
import * as tasks from './views/tasks.js';
import * as language from './views/language.js';
import * as geo from './views/geo.js';
import * as travel from './views/travel.js';
import * as calendar from './views/calendar.js';
import * as shopping from './views/shopping.js';
import * as second from './views/second.js';
import * as music from './views/music.js';
import * as finance from './views/finance.js';
import * as yearView from './views/year.js';
import * as settingsView from './views/settings.js';
import * as adminView from './views/admin.js';
import * as goalsView from './views/goals.js';
import * as notesView from './views/notes.js';
import * as peopleView from './views/people.js';
import { isOwner, refreshOwner } from './owner.js';
// Link „zresetuj hasło” z e-maila wraca z #...type=recovery – po zalogowaniu pokażemy okno nowego hasła
let RECOVERY = /type=recovery/.test(location.hash);

const ROUTES = {
  dzis: { label: 'Dziś', icon: 'today', view: today },
  nawyki: { label: 'Nawyki', icon: 'grid', view: habits },
  cele: { label: 'Cele', icon: 'star', view: goalsView }, // tylko gdy jest plan roku (settings.plan)
  // Bieganie, Rower i Inne to podzakładki jednej zakładki „Aktywności” (w menu jedna pozycja)
  bieganie: { label: 'Bieganie', icon: 'run', view: sportHub },
  rower: { label: 'Rower', icon: 'bike', view: sportHub },
  aktywnosci: { label: 'Aktywności', icon: 'act', view: sportHub },
  cialo: { label: 'Ciało', icon: 'scale', view: sportHub },
  magia: { label: 'Magia', icon: 'magic', view: magic },
  kuchnia: { label: 'Kuchnia', icon: 'cook', view: cooking },
  zadania: { label: 'Zadania', icon: 'tasks', view: tasks },
  notatki: { label: 'Notatki', icon: 'note', view: notesView },
  kalendarz: { label: 'Kalendarz', icon: 'calendar', view: calendar },
  zakupy: { label: 'Zakupy', icon: 'cart', view: shopping },
  jezyk: { label: 'Język', icon: 'lang', view: language },
  geo: { label: 'Geocaching', icon: 'geo', view: geo },
  podroze: { label: 'Podróże', icon: 'globe', view: travel },
  finanse: { label: 'Finanse', icon: 'wallet', view: finance },
  ludzie: { label: 'Ludzie', icon: 'users', view: peopleView },
  muzyka: { label: 'Muzyka', icon: 'music', view: music },
  sekunda: { label: 'Wspominki', icon: 'film', view: second },
  rok: { label: 'Twój rok', icon: 'star', view: yearView }, // poza menu: z „Dziś”, Nawyki → Rok, Finanse → Rok
  ustawienia: { label: 'Ustawienia', icon: 'settings', view: settingsView },
  admin: { label: 'Admin', icon: 'shield', view: adminView },
};
// Zakładki z wyłączonych modułów znikają z menu.
// Kolejność i nazwy zakładek ustawia się w Ustawieniach; Ustawienia zawsze na końcu, a za nimi Admin (tylko właściciel, nie da się go wyłączyć).
const enabledRoutes = () => {
  const s = settings();
  return [...groupedTabOrder(s), 'ustawienia', ...(isOwner() ? ['admin'] : [])].filter((k) => {
    if (k === 'bieganie' || k === 'rower' || k === 'cialo') return false; // są podzakładkami „Aktywności”
    if (k === 'aktywnosci') return enabledSports(s).length > 0;
    if (k === 'cele') return !!s.plan;
    if (k === 'zadania') return s.modules.kalendarz === false && s.modules.zadania !== false; // zadania są widokiem w Kalendarzu
    return ROUTES[k] && (!MODULES[k] || s.modules[k] !== false);
  });
};
// Adres w pasku: moduł „sekunda” (stara nazwa) pokazujemy jako #/migawki; stare linki #/sekunda dalej działają
const URL_OF = { sekunda: 'migawki' }, ALIAS = { migawki: 'sekunda' };
const navHref = (k) => (k === 'aktywnosci' ? `#/${lastSport()}` : `#/${URL_OF[k] || k}`);
const navActive = (k) => current.route === k || (k === 'aktywnosci' && SPORT_ROUTES.includes(current.route));
const label = (k) => (k === 'ustawienia' ? L('Ustawienia', 'Settings') : k === 'admin' ? 'Admin' : k === 'cialo' ? L('Ciało', 'Body') : tabName(k));
// Na telefonie: 4 pierwsze zakładki na dole, reszta pod „Więcej” (Ustawienia zawsze w „Więcej”).

let current = { route: 'dzis', params: {} };
let pendingRerender = false;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [r0, qs] = h.split('?'); const route = ALIAS[r0] || r0;
  // stare linki do Zadań prowadzą do widoku „Zadania” w Kalendarzu
  if (r0 === 'zadania' && settings().modules.kalendarz !== false) { const ps = new URLSearchParams(qs || ''); ps.set('v', 'tasks'); history.replaceState(history.state, '', `#/kalendarz?${ps}`); return { route: 'kalendarz', params: Object.fromEntries(ps) }; }
  return { route: ROUTES[route] ? route : 'dzis', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export function go(route, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  const target = `#/${URL_OF[route] || route}${qs ? '?' + qs : ''}`;
  if (location.hash === target) render(); else location.hash = target;
}

function applyTheme() {
  const s = settings();
  setLang(s.lang);
  const t = s.theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
  // Kolor paska systemowego (zainstalowana aplikacja) zgodny z wybranym motywem, nie tylko z systemowym
  const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
  if (bg) document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', bg));
}

function syncBadge() {
  const s = db.sync;
  if (s.mode === 'local') return `<a href="#/ustawienia" class="sync-badge local" title="${L('Dane tylko na tym urządzeniu', 'Data only on this device')}">● ${L('tylko lokalnie', 'local only')}</a>`;
  if (!s.user) return `<a href="#/ustawienia" class="sync-badge warn">● ${L('zaloguj się', 'sign in')}</a>`;
  const map = { syncing: ['busy', L('synchronizacja…', 'syncing…')], ok: ['ok', L('zsynchronizowano', 'synced')], error: ['err', L('błąd synchronizacji', 'sync error')], offline: ['warn', L('brak internetu', 'offline')], idle: ['ok', L('połączono', 'connected')] };
  const [cls, txt] = map[s.status] || map.idle;
  return `<a href="#/ustawienia" class="sync-badge ${cls}" title="${esc(s.error || '')}">● ${txt}${s.pending > 0 ? ` (${s.pending})` : ''}</a>`;
}

// Telefon: menu jako pasek na dole albo wysuwane z lewej (wybór w Ustawieniach, zapamiętany na urządzeniu)
export const navMode = () => { try { return localStorage.getItem('dpd.nav') === 'drawer' ? 'drawer' : 'bottom'; } catch { return 'bottom'; } };
const setDrawer = (open) => document.body.classList.toggle('drawer-open', open);

// Liczniki przy pozycjach menu: Kalendarz – zadania na dziś i zaległe (czerwone, gdy są zaległe), Zakupy – rzeczy do kupienia
function navCounts() {
  const t = todayISO(), out = {};
  if (M.moduleOn('zadania')) {
    const open = db.list('task').filter((x) => !x.data.done && x.data.due && x.data.due <= t);
    const late = open.filter((x) => x.data.due < t).length;
    if (open.length) out[M.moduleOn('kalendarz') ? 'kalendarz' : 'zadania'] = { n: open.length, warn: late > 0, tip: L(`Zadania na dziś: ${open.length - late}, zaległe: ${late}`, `Tasks today: ${open.length - late}, overdue: ${late}`) };
  }
  const sc = shopping.shopCount(), shop = sc.n;
  if (shop) out.zakupy = { n: shop, tip: L(`${sc.name}: do kupienia ${shop}`, `${sc.name}: ${shop} to buy`) };
  return out;
}
function updateNavCounts() {
  const c = navCounts();
  document.querySelectorAll('[data-count]').forEach((b) => {
    const x = c[b.dataset.count];
    b.textContent = x ? (x.n > 99 ? '99+' : String(x.n)) : '';
    b.hidden = !x; b.classList.toggle('warn', !!x?.warn); b.title = x?.tip || '';
  });
}

function renderNav() {
  document.body.classList.toggle('nav-drawer', navMode() === 'drawer');
  const routes = enabledRoutes();
  const side = document.getElementById('side-nav');
  const cur = (k) => (navActive(k) ? ' aria-current="page"' : '');
  side.setAttribute('aria-label', L('Menu główne', 'Main menu'));
  // Menu w kategoriach: mały nagłówek przed pierwszą zakładką każdej kategorii; Ustawienia i Admin osobno na dole
  const groups = NAV_GROUPS(); let lastG = -1;
  side.innerHTML = routes.map((k) => {
    const sys = k === 'ustawienia' || k === 'admin', g = sys ? groups.length : navGroupOf(k);
    const head = g !== lastG ? (sys ? '<div class="nav-sep" role="separator"></div>' : `<div class="nav-group">${esc(groups[g].label)}</div>`) : '';
    lastG = g;
    return `${head}<a href="${navHref(k)}" class="nav-item${navActive(k) ? ' active' : ''}"${cur(k)}>${icon(ROUTES[k].icon, 18)}<span>${esc(label(k))}</span><b class="nav-count" data-count="${k}" hidden></b></a>`;
  }).join('');
  // Telefon: wszystkie zakładki w jednym pasku, przewijanym w bok (bez "Więcej").
  const bottom = document.getElementById('bottom-nav');
  bottom.setAttribute('aria-label', L('Zakładki', 'Tabs'));
  const keepScroll = bottom.scrollLeft;
  // Pasek na dole: ta sama kolejność co w menu, cienka kreska między kategoriami
  let lastB = -1;
  bottom.innerHTML = routes.map((k) => {
    const g = k === 'ustawienia' || k === 'admin' ? groups.length : navGroupOf(k);
    const sep = lastB >= 0 && g !== lastB ? '<span class="tab-sep" aria-hidden="true"></span>' : '';
    lastB = g;
    return `${sep}<a href="${navHref(k)}" class="tab${navActive(k) ? ' active' : ''}"${cur(k)}>${icon(ROUTES[k].icon, 22)}<span>${esc(label(k))}</span><b class="nav-count" data-count="${k}" hidden></b></a>`;
  }).join('');
  bottom.scrollLeft = keepScroll;
  // Wygaszona krawędź paska: znaczniki początku i końca przewijania
  const edges = () => { bottom.classList.toggle('at-start', bottom.scrollLeft < 4); bottom.classList.toggle('at-end', bottom.scrollLeft + bottom.clientWidth >= bottom.scrollWidth - 4); };
  if (!bottom.dataset.edges) { bottom.dataset.edges = '1'; bottom.addEventListener('scroll', edges, { passive: true }); addEventListener('resize', edges); }
  edges();
  // aktywna zakładka zawsze widoczna (np. po wejściu z innego miejsca)
  const act = bottom.querySelector('.tab.active');
  if (act && (act.offsetLeft < bottom.scrollLeft || act.offsetLeft + act.offsetWidth > bottom.scrollLeft + bottom.clientWidth)) {
    bottom.scrollTo({ left: act.offsetLeft - bottom.clientWidth / 2 + act.offsetWidth / 2, behavior: 'smooth' });
  }
  document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge()));
  updateNavCounts();
}

// Zapamiętana podzakładka: wejście z menu (sam #/kuchnia) otwiera tę, która była ostatnio (np. Przepisy, Biblioteka).
// [parametr, domyślna wartość] – linki do domyślnej podzakładki mają ją jawnie w adresie (?tab=...).
const SUBTAB = { magia: ['tab', 'sesje'], kuchnia: ['tab', 'dziennik'], geo: ['tab', 'wyjscia'], podroze: ['tab', 'staty'], nawyki: ['v', 'miesiac'], kalendarz: ['v', 'list'], sekunda: ['tab', 'dzien'], finanse: ['tab', 'przeglad'] };
function rememberSubtab(cur) {
  const st = SUBTAB[cur.route];
  if (!st) return;
  const key = `dpd.sub.${cur.route}`;
  try {
    if (!Object.keys(cur.params).length) {
      const v = localStorage.getItem(key);
      if (v && v !== st[1]) { cur.params = { [st[0]]: v }; history.replaceState(null, '', `#/${URL_OF[cur.route] || cur.route}?${st[0]}=${encodeURIComponent(v)}`); }
    } else localStorage.setItem(key, cur.params[st[0]] || st[1]);
  } catch { /* brak localStorage */ }
}

function addPageSub(el, k) {
  const txt = settings().pageSubs !== false && M.PAGE_SUBS[k];
  const h = txt && el.querySelector(':scope > .page-head h1');
  if (h && !h.parentElement.querySelector('.page-sub')) h.insertAdjacentHTML('afterend', `<p class="page-sub">${esc(txt)}</p>`);
}
function render() {
  current = parseHash();
  rememberSubtab(current);
  if (SPORT_ROUTES.includes(current.route)) { try { localStorage.setItem('dpd.sport', current.route); } catch { /* brak */ } }
  applyTheme();
  renderNav();
  const { view } = ROUTES[current.route];
  const old = document.getElementById('view');
  const el = document.createElement('main');
  el.id = 'view';
  el.className = `view view-${current.route}`;
  const off = MODULES[current.route] && settings().modules[current.route] === false;
  const failed = (e) => {
    console.error(e);
    el.innerHTML = `<div class="card"><h2>${L('Ups, coś poszło nie tak', 'Oops, something went wrong')}</h2><pre class="muted">${esc(e?.message || e)}</pre></div>`;
  };
  let ok = true;
  try {
    el.innerHTML = off
      ? `<div class="card"><h2>${esc(label(current.route))}: ${L('moduł wyłączony', 'module turned off')}</h2><p class="muted">${L('Można go włączyć w ustawieniach.', 'You can turn it on in Settings.')}</p><a class="btn" href="#/ustawienia">${L('Przejdź do ustawień', 'Go to Settings')}</a></div>`
      : view.render(current.params);
  } catch (e) { ok = false; failed(e); }
  old.replaceWith(el);
  addPageSub(el, SPORT_ROUTES.includes(current.route) ? 'aktywnosci' : current.route);
  // mount tylko po udanym render – inaczej szukałby elementów, których nie ma
  if (!off && ok) { try { view.mount?.(el, current.params, { rerender: render, go }); } catch (e) { failed(e); } }
  hydrateImages(el);
}
export const rerender = render;

function rerenderSafely() {
  const a = document.activeElement;
  const typing = a && a.closest?.('#view') && (a.matches('input:not([type=checkbox]):not([type=range]), textarea, select'));
  if (typing || document.querySelector('.modal-wrap') || current.busy) { pendingRerender = true; return; }
  render();
}
// Odłożone przerysowanie (zmiany z innego urządzenia) – po wyjściu z pola, zamknięciu okna albo końcu pracy
const flushPending = () => setTimeout(() => { if (pendingRerender) { pendingRerender = false; rerenderSafely(); } }, 50);
document.addEventListener('focusout', flushPending);
document.addEventListener('dpd:modalclose', flushPending);
export const setBusy = (b) => { current.busy = b; if (!b) flushPending(); };

async function start() {
  document.getElementById('view').innerHTML = '<p class="muted pad">…</p>';
  await db.open();
  // Na górę przewijamy tylko przy zmianie zakładki; zmiana filtra / podzakładki zostawia stronę w miejscu.
  document.getElementById('menu-btn')?.addEventListener('click', () => setDrawer(!document.body.classList.contains('drawer-open')));
  document.getElementById('drawer-bg')?.addEventListener('click', () => setDrawer(false));
  document.getElementById('drawer-handle')?.addEventListener('click', () => setDrawer(true));
  setupDrawerSwipe();
  window.addEventListener('hashchange', () => {
    setDrawer(false);
    const prev = current.route, y = window.scrollY;
    closeModal(); render();
    window.scrollTo(0, current.route === prev ? y : 0);
  });
  db.onChange((src) => {
    if (src === 'remote') rerenderSafely();
    else if (src === 'auth') { render(); refreshOwner().then((ch) => ch && render()); db.setUserLang(document.documentElement.lang); if (db.sync.recovery || RECOVERY) { RECOVERY = false; db.sync.recovery = false; settingsView.newPassModal(); } }
    else { document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge())); updateNavCounts(); }
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  setTimeout(() => db.setUserLang(document.documentElement.lang), 4000); // język konta dla maili (po wczytaniu ustawień)
  render();
  // Wejście z linku „zresetuj hasło”: sesja mogła się ustawić, zanim podpięliśmy nasłuch zdarzeń logowania
  if (RECOVERY && db.sync.user) { RECOVERY = false; db.sync.recovery = false; settingsView.newPassModal(); }
  refreshOwner().then((ch) => ch && render()); // zakładka Admin pojawia się tylko u właściciela
  setTimeout(() => import('./extras.js').then((x) => x.autoBackupCheck()), 4000); // cotygodniowa kopia (jeśli włączona)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Gdy nowa wersja service workera przejmie stronę, przeładuj raz, żeby od razu załadować nowy kod.
    const hadController = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && !document.querySelector('.modal-wrap')) { reloaded = true; location.reload(); } });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
}

start().catch((e) => {
  document.getElementById('view').innerHTML = `<div class="card pad"><h2>${L('Nie udało się uruchomić', 'Could not start')}</h2><p>${esc(e.message)}</p></div>`;
});

// Menu boczne: przeciągnięcie od lewej krawędzi otwiera, przeciągnięcie w lewo zamyka.
function setupDrawerSwipe() {
  const side = document.querySelector('.sidebar');
  let x0 = null, y0 = 0, open0 = false, dx = 0, horiz = null;
  const w = () => side.getBoundingClientRect().width || 280;
  document.addEventListener('touchstart', (e) => {
    if (!document.body.classList.contains('nav-drawer') || window.innerWidth > 820) return;
    const t = e.touches[0];
    open0 = document.body.classList.contains('drawer-open');
    // zamknięte: start w pasie 0–90 px od lewej (nie od samej krawędzi – tam Android ma gest „wstecz”),
    // ale nie na elementach przewijanych w poziomie i polach tekstowych
    if (!open0 && (t.clientX > 90 || e.target.closest('.mgrid-wrap, .chips, .year-chips, .heat-wrap, .nav-scroll, input, textarea, select, [data-hscroll]'))) return;
    x0 = t.clientX; y0 = t.clientY; dx = 0; horiz = null;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    const t = e.touches[0];
    dx = t.clientX - x0;
    if (horiz === null && (Math.abs(dx) > 8 || Math.abs(t.clientY - y0) > 8)) horiz = Math.abs(dx) > Math.abs(t.clientY - y0);
    if (!horiz) return;
    const pos = open0 ? Math.min(0, dx) : Math.min(0, -w() + Math.max(0, dx));
    side.classList.add('dragging');
    side.style.transform = `translateX(${pos}px)`;
  }, { passive: true });
  document.addEventListener('touchend', () => {
    if (x0 === null) return;
    side.classList.remove('dragging');
    side.style.transform = '';
    if (horiz) setDrawer(open0 ? dx > -60 : dx > 60);
    x0 = null;
  });
}
