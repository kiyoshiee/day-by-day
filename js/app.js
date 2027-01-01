// Start aplikacji: routing (#/dzis, #/nawyki ...), nawigacja, przerysowywanie widoków.

import * as db from './db.js';
import { icon, closeModal, hydrateImages, toast } from './ui.js';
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
import * as wardrobe from './views/wardrobe.js';
import { STAGE } from './outfits.js';
import { isOwner, refreshOwner } from './owner.js';
import { newsBar } from './newsbar.js';
import { rollTasks } from './repeat.js';
import { openReports, loadReports } from './report.js';
import { weatherChip, weatherOn, syncWeather } from './weather.js';
import { navMode } from './start.js';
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
  ...(STAGE ? { szafa: { label: 'Szafa', icon: 'shirt', view: wardrobe } } : {}),
  muzyka: { label: 'Muzyka', icon: 'music', view: music },
  sekunda: { label: 'Wspominki', icon: 'film', view: second },
  rok: { label: 'Twój rok', icon: 'star', view: yearView }, // poza menu: z „Dziś”, Nawyki → Rok, Finanse → Rok
  ustawienia: { label: 'Ustawienia', icon: 'settings', view: settingsView },
  admin: { label: 'Admin', icon: 'shield', view: adminView },
};
export const routeIcon = (k) => ROUTES[k]?.icon || 'grid';
// Zakładki z wyłączonych modułów znikają z menu.
// Kolejność i nazwy zakładek ustawia się w Ustawieniach; Ustawienia zawsze na końcu, a za nimi Admin (tylko właściciel, nie da się go wyłączyć).
const enabledRoutes = () => {
  const s = settings();
  return [...groupedTabOrder(s), 'ustawienia', ...(isOwner() ? ['admin'] : [])].filter((k) => {
    if (k === 'bieganie' || k === 'rower' || k === 'cialo') return false; // są podzakładkami „Aktywności”
    if (k === 'aktywnosci') return enabledSports(s).length > 0;
    if (k === 'cele') return !!s.plan && s.modules.cele !== false;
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
  if (s.mode === 'local') return `<a href="#/ustawienia?s=konto" class="sync-badge local" title="${L('Dane tylko na tym urządzeniu', 'Data only on this device')}">● ${L('tylko lokalnie', 'local only')}</a>`;
  if (!s.user) return `<a href="#/ustawienia?s=konto&tryb=login" class="sync-badge warn">● ${L('zaloguj się', 'sign in')}</a>`;
  const map = { syncing: ['busy', L('synchronizacja…', 'syncing…')], ok: ['ok', L('zsynchronizowano', 'synced')], error: ['err', L('błąd synchronizacji', 'sync error')], offline: ['warn', L('brak internetu', 'offline')], idle: ['ok', L('połączono', 'connected')] };
  const [cls, txt] = map[s.status] || map.idle;
  return `<a href="#/ustawienia?s=konto" class="sync-badge ${cls}" title="${esc(s.error || '')}">● ${txt}${s.pending > 0 ? ` (${s.pending})` : ''}</a>`;
}

// Telefon: menu wysuwane z lewej (domyślnie) albo pasek na dole (wybór w Ustawieniach, zapamiętany na urządzeniu)
export { navMode };
// Otwarty panel ma własny wpis w historii, żeby „wstecz” na Androidzie go zamykało zamiast cofać stronę
const setDrawer = (open, back = true) => {
  const was = document.body.classList.contains('drawer-open');
  document.body.classList.toggle('drawer-open', open);
  document.getElementById('menu-btn')?.setAttribute('aria-expanded', String(open));
  if (open && !was) history.pushState({ drawer: 1 }, '');
  else if (!open && was && back && history.state?.drawer) history.back();
};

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
  const rep = isOwner() ? openReports() : 0;
  if (rep) out.admin = { n: rep, warn: true, tip: L(`Nowe zgłoszenia: ${rep}`, `New reports: ${rep}`) };
  return out;
}
// To samo menu dla ekranu limitów w wersji na Androida: wygląd jest tam, treść stąd
export function navList() {
  const c = navCounts(), groups = NAV_GROUPS();
  return { on: navMode() === 'drawer', items: enabledRoutes().map((k) => ({ g: k === 'ustawienia' || k === 'admin' ? '' : groups[navGroupOf(k)].label, label: label(k), href: navHref(k), icon: icon(ROUTES[k].icon).replace(/^<svg[^>]*>|<\/svg>$/g, ''), n: c[k]?.n || 0, warn: !!c[k]?.warn })) };
}
function updateNavCounts() {
  const c = navCounts();
  document.querySelectorAll('[data-count]').forEach((b) => {
    const x = c[b.dataset.count];
    b.textContent = x ? (x.n > 99 ? '99+' : String(x.n)) : '';
    b.hidden = !x; b.classList.toggle('warn', !!x?.warn); b.title = x?.tip || '';
  });
  // kropka na „Więcej”, gdy licznik siedzi w schowanej zakładce
  const dot = document.querySelector('#bottom-nav .nav-dot'), sheet = document.getElementById('more-sheet');
  if (dot && sheet) { const hid = [...sheet.querySelectorAll('.nav-count:not([hidden])')]; dot.hidden = !hid.length; dot.classList.toggle('warn', hid.some((b) => b.classList.contains('warn'))); }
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
  // Telefon: 4 stałe zakładki + „Więcej”, które otwiera arkusz z resztą w tych samych kategoriach co menu boczne
  const bottom = document.getElementById('bottom-nav');
  bottom.setAttribute('aria-label', L('Zakładki', 'Tabs'));
  const main = routes.filter((k) => k !== 'ustawienia' && k !== 'admin');
  const prim = [...PRIMARY_TABS.filter((k) => main.includes(k)), ...main.filter((k) => !PRIMARY_TABS.includes(k))].slice(0, 4);
  const rest = routes.filter((k) => !prim.includes(k));
  const moreOn = rest.some(navActive);
  bottom.innerHTML = prim.map((k) => `<a href="${navHref(k)}" class="tab${navActive(k) ? ' active' : ''}"${cur(k)}>${icon(ROUTES[k].icon, 22)}<span>${esc(label(k))}</span><b class="nav-count" data-count="${k}" hidden></b></a>`).join('')
    + (rest.length ? `<button type="button" class="tab tab-more${moreOn ? ' active' : ''}" aria-haspopup="dialog" aria-controls="more-sheet" aria-expanded="false">${icon('more', 22)}<span>${L('Więcej', 'More')}</span><b class="nav-dot" hidden></b></button>` : '');
  let sheet = document.getElementById('more-sheet');
  if (!sheet) {
    sheet = document.createElement('div');
    sheet.id = 'more-sheet'; sheet.className = 'more-sheet'; sheet.hidden = true;
    sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true');
    document.body.appendChild(sheet);
    sheet.addEventListener('click', (e) => { if (e.target === sheet || e.target.closest('a, [data-close]')) setMore(false); });
    bottom.addEventListener('click', (e) => { if (e.target.closest('.tab-more')) setMore(sheet.hidden); });
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && !sheet.hidden) setMore(false); });
  }
  sheet.setAttribute('aria-label', L('Pozostałe zakładki', 'Other tabs'));
  let lastS = -1;
  const items = rest.map((k) => {
    const sys = k === 'ustawienia' || k === 'admin', g = sys ? groups.length : navGroupOf(k);
    const head = g !== lastS ? `${lastS >= 0 ? '</div>' : ''}${sys ? '<div class="ms-sep" role="separator"></div>' : `<p class="ms-group">${esc(groups[g].label)}</p>`}<div class="ms-grid">` : '';
    lastS = g;
    return `${head}<a href="${navHref(k)}" class="ms-item${navActive(k) ? ' active' : ''}"${cur(k)}>${icon(ROUTES[k].icon, 22)}<span>${esc(label(k))}</span><b class="nav-count" data-count="${k}" hidden></b></a>`;
  }).join('');
  sheet.innerHTML = `<div class="ms-panel"><div class="ms-handle" data-close aria-hidden="true"></div>${items}${items ? '</div>' : ''}</div>`;
  document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge()));
  updateNavCounts();
}
// Zakładki zawsze widoczne na dolnym pasku telefonu (brakujące albo wyłączone uzupełniają kolejne z menu)
const PRIMARY_TABS = ['dzis', 'kalendarz', 'nawyki', 'finanse'];
function setMore(open) {
  const sheet = document.getElementById('more-sheet'), btn = document.querySelector('.tab-more');
  if (!sheet) return;
  sheet.hidden = !open;
  document.body.classList.toggle('more-open', open);
  btn?.setAttribute('aria-expanded', String(open));
  if (open) sheet.querySelector('.ms-item')?.focus(); else if (document.activeElement && sheet.contains(document.activeElement)) btn?.focus();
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

// Zapamiętane filtry i sortowanie (na tym urządzeniu). Zmiana w obrębie podzakładki zapisuje wybór, wejście z zewnątrz go przywraca.
// Link z własnym filtrem (np. z Celów do Magii) pokazuje swoje i niczego nie nadpisuje.
// Bez wyszukiwanego tekstu, Zadań i Notatek: tam zapomniany filtr ukrywałby zaległe rzeczy, a nowe notatki dostawałyby starą etykietę.
const FILTERS = { 'kuchnia:dziennik': ['f', 'tm'], 'kuchnia:przepisy': ['c', 'tm', 'st', 'so'], 'magia:triki': ['s', 'c'], 'geo:skrytki': ['f', 'fav'], 'finanse:lista': ['ty', 'c'], 'cialo:': ['r'] };
const placeOf = (cur) => { const st = SUBTAB[cur.route]; return `${cur.route}:${st ? cur.params[st[0]] || st[1] : ''}`; };
function rememberFilters(prev, cur, bare) {
  const place = placeOf(cur), keys = FILTERS[place];
  if (!keys) return;
  const st = SUBTAB[cur.route], key = `dpd.flt.${place}`;
  try {
    if (!bare && !prev.params.add && !cur.params.add && placeOf(prev) === place) {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(keys.filter((k) => cur.params[k]).map((k) => [k, cur.params[k]]))));
    } else if (Object.keys(cur.params).every((k) => k === st?.[0])) {
      const saved = JSON.parse(localStorage.getItem(key) || '{}'), add = keys.filter((k) => saved[k]);
      if (!add.length) return;
      cur.params = { ...(st ? { [st[0]]: st[1] } : {}), ...cur.params, ...Object.fromEntries(add.map((k) => [k, saved[k]])) };
      history.replaceState(history.state, '', `#/${URL_OF[cur.route] || cur.route}?${new URLSearchParams(cur.params)}`);
    }
  } catch { /* brak localStorage */ }
}

function addPageSub(el, k) {
  const txt = settings().pageSubs !== false && M.PAGE_SUBS[k];
  const h = txt && el.querySelector(':scope > .page-head h1');
  if (h && !h.parentElement.querySelector('.page-sub')) h.insertAdjacentHTML('afterend', `<p class="page-sub">${esc(txt)}</p>`);
}
function render() {
  const prev = current;
  current = parseHash();
  const bare = !Object.keys(current.params).length; // samo #/kuchnia, czyli wejście z menu
  rememberSubtab(current);
  rememberFilters(prev, current, bare);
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
      ? `<div class="card"><h2>${esc(label(current.route))}: ${L('moduł wyłączony', 'module turned off')}</h2><p class="muted">${L('Można go włączyć w ustawieniach.', 'You can turn it on in Settings.')}</p><a class="btn" href="#/ustawienia?s=zakladki">${L('Przejdź do ustawień', 'Go to Settings')}</a></div>`
      : view.render(current.params);
  } catch (e) { ok = false; failed(e); }
  old.replaceWith(el);
  addPageSub(el, SPORT_ROUTES.includes(current.route) && current.route !== 'cialo' ? 'aktywnosci' : current.route);
  // mount tylko po udanym render – inaczej szukałby elementów, których nie ma
  if (!off && ok) { try { view.mount?.(el, current.params, { rerender: render, go }); } catch (e) { failed(e); } }
  // wybrana zakładka widoczna, gdy pasek nie mieści się na telefonie
  el.querySelectorAll('.seg.block').forEach((sg) => { const on = sg.querySelector('a.on'); if (on && sg.scrollWidth > sg.clientWidth) sg.scrollLeft = on.offsetLeft - (sg.clientWidth - on.offsetWidth) / 2; });
  hydrateImages(el);
  addWeatherChip(el);
  newsBar();
}
export const rerender = render;

// Tytuły kart to <h3> zaraz pod <h1> strony. Czytnik ekranu widzi wtedy dziurę w strukturze (h1 → h3),
// więc gdy widok nie ma żadnego <h2>, karty dostają poziom 2 (a ich podtytuły <h4> – poziom 3). Wygląd się nie zmienia.
let headingsQueued = false;
function fixHeadingLevels() {
  headingsQueued = false;
  const v = document.getElementById('view');
  if (!v || v.querySelector('h2:not(.modal h2)')) return;
  v.querySelectorAll('h3:not([aria-level])').forEach((h) => h.setAttribute('aria-level', '2'));
  v.querySelectorAll('h4:not([aria-level])').forEach((h) => h.setAttribute('aria-level', '3'));
}
new MutationObserver(() => { if (!headingsQueued) { headingsQueued = true; requestAnimationFrame(fixHeadingLevels); } })
  .observe(document.querySelector('.content') || document.body, { childList: true, subtree: true });

function rerenderSafely() {
  const a = document.activeElement;
  const typing = a && a.closest?.('#view') && (a.matches('input:not([type=checkbox]):not([type=range]), textarea, select'));
  if (typing || document.querySelector('.modal-wrap') || current.busy) { pendingRerender = true; return; }
  render();
}
// Odłożone przerysowanie (zmiany z innego urządzenia) – po wyjściu z pola, zamknięciu okna albo końcu pracy
const flushPending = () => setTimeout(() => { if (pendingRerender) { pendingRerender = false; rerenderSafely(); } }, 50);
// Dotknięcie pola, w którym coś już jest: kursor na koniec, żeby dało się to od razu skasować. Drugie dotknięcie stawia kursor tam, gdzie palec.
let freshField = null;
document.addEventListener('focusin', (e) => { freshField = e.target; });
document.addEventListener('click', (e) => {
  const t = e.target, fresh = t === freshField; freshField = null;
  if (!fresh || t.tagName !== 'INPUT' || !t.value || t.readOnly || !matchMedia('(pointer: coarse)').matches) return;
  if (t.type === 'number' || t.type === 'email') { const v = t.value; t.value = ''; t.value = v; } // te typy nie znają setSelectionRange
  else if (['text', 'search', 'tel', 'url', 'password'].includes(t.type)) t.setSelectionRange(t.value.length, t.value.length);
});
document.addEventListener('focusout', flushPending);
document.addEventListener('dpd:modalclose', flushPending);
export const setBusy = (b) => { current.busy = b; if (!b) flushPending(); };

// Wpis nie zapisał się na urządzeniu (js/db.js): mówimy o tym od razu, a po udanej powtórce odwołujemy
let saveBad = false;
document.addEventListener('dpd:save', (e) => {
  const { ok, full, cloud } = e.detail;
  if (ok) { if (saveBad) toast(L('Już zapisane.', 'Saved now.')); saveBad = false; return; }
  if (saveBad && !full) return;
  saveBad = true;
  toast(full ? L('Brak miejsca na urządzeniu, więc to się nie zapisało. Zwolnij trochę miejsca.', 'Your device is out of space, so this wasn’t saved. Free up some space.')
    : cloud ? L('Urządzenie nie zapisało wpisu, ale idzie on na Twoje konto. Nie zamykaj jeszcze aplikacji.', 'Your device didn’t save the entry, but it’s going to your account. Don’t close the app yet.')
      : L('Wpis się nie zapisał. Próbuję jeszcze raz, więc nie zamykaj aplikacji.', 'The entry wasn’t saved. Trying again, so don’t close the app.'), 8000);
});

async function start() {
  document.getElementById('view').innerHTML = '<p class="muted pad">…</p>';
  await db.open();
  // Na górę przewijamy tylko przy zmianie zakładki; zmiana filtra / podzakładki zostawia stronę w miejscu.
  document.getElementById('menu-btn')?.addEventListener('click', () => setDrawer(!document.body.classList.contains('drawer-open')));
  document.getElementById('drawer-bg')?.addEventListener('click', () => setDrawer(false));
  document.getElementById('drawer-handle')?.addEventListener('click', () => setDrawer(true));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) { setDrawer(false); document.getElementById('menu-btn')?.focus(); } });
  addEventListener('popstate', (e) => { if (!e.state?.drawer) setDrawer(false); });
  // wybór z panelu zastępuje jego wpis w historii, inaczej „wstecz” trzeba by nacisnąć dwa razy
  document.querySelector('.sidebar').addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || !history.state?.drawer) return;
    e.preventDefault();
    if (a.getAttribute('href') === location.hash) setDrawer(false);
    else {
      // nie location.replace: Safari zostawia po nim stary history.state ({ drawer }), więc zamknięcie menu cofało na poprzednią zakładkę
      setDrawer(false, false);
      history.replaceState(null, '', a.getAttribute('href'));
      dispatchEvent(new HashChangeEvent('hashchange'));
    }
  });
  setupDrawerSwipe();
  setupTabSwipe();
  setupPullRefresh();
  window.addEventListener('hashchange', () => {
    setDrawer(false, false); // jesteśmy już na nowej zakładce, więc nic nie cofamy
    const prev = current.route, prevS = current.params.s, y = window.scrollY;
    closeModal(); render();
    // działy Ustawień to osobne strony, więc też zaczynają się od góry
    window.scrollTo(0, current.route === prev && !((prev === 'ustawienia' || prev === 'admin') && prevS !== current.params.s) ? y : 0);
  });
  db.onChange((src) => {
    rollTasks(); // odhaczone zadania „co miesiąc” dostają następne, skądkolwiek przyszło odhaczenie
    if (src === 'remote') rerenderSafely();
    else if (src === 'auth') { render(); refreshOwner().then((ch) => ch && render()); db.setUserLang(document.documentElement.lang); if (db.sync.recovery || RECOVERY) { RECOVERY = false; db.sync.recovery = false; settingsView.newPassModal(); } }
    else { document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge())); updateNavCounts(); }
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  setTimeout(() => db.setUserLang(document.documentElement.lang), 4000); // język konta dla maili (po wczytaniu ustawień)
  render();
  // Wejście z linku „zresetuj hasło”: sesja mogła się ustawić, zanim podpięliśmy nasłuch zdarzeń logowania
  if (RECOVERY && db.sync.user) { RECOVERY = false; db.sync.recovery = false; settingsView.newPassModal(); }
  refreshOwner().then((ch) => { if (ch) render(); if (isOwner()) loadReports().then(updateNavCounts); }); // zakładka Admin pojawia się tylko u właściciela
  if (window.DbdNative) import('./native.js').then(async (n) => { const x = await import('./extras.js'); (await import('./update.js')).startUpdate(rerenderSafely); n.startNative({ nav: navList, rerender: render, refresh: rerenderSafely, add: (text) => x.quickAddModal({ rerender: render }, text) }); }); // wersja na Androida
  setTimeout(() => import('./extras.js').then((x) => x.autoBackupCheck()), 4000); // cotygodniowa kopia (jeśli włączona)
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Przy otwarciu aplikacji kod i tak przychodzi świeży z sieci (sw.js: „najpierw sieć”), więc wersja znaleziona
    // na starcie nie wymaga przeładowania. Potrzebuje go tylko aplikacja otwarta od dawna: szukamy nowej wersji
    // po powrocie i co pół godziny, a przeładowujemy dopiero, gdy zejdzie z ekranu – nigdy w trakcie używania.
    const sw = navigator.serviceWorker;
    let boot = null, stale = false;
    const reloadIfHidden = () => {
      if (!stale || document.visibilityState !== 'hidden' || current.busy || document.querySelector('.modal-wrap')) return;
      if (unsavedText()) return;
      stale = false; location.reload();
    };
    sw.addEventListener('controllerchange', () => { if (boot && sw.controller !== boot) { stale = true; reloadIfHidden(); } });
    const check = () => { sw.getRegistration().then((r) => r?.update()).catch(() => {}); };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); else reloadIfHidden(); });
    setInterval(check, 30 * 60_000);
    sw.register('sw.js', { updateViaCache: 'none' }).then(async (r) => {
      try { await r.update(); } catch { /* offline */ }
      boot = r.installing || r.waiting || r.active;
    }).catch(() => {});
  }
}

start().catch((e) => {
  document.getElementById('view').innerHTML = `<div class="card pad"><h2>${L('Nie udało się uruchomić', 'Could not start')}</h2><p>${esc(e.message)}</p></div>`;
});

const unsavedText = () => [...document.querySelectorAll('#view input:not([type=checkbox]):not([type=radio]), #view textarea')].some((i) => i.value !== i.defaultValue);

// Pociągnięcie w dół na samej górze strony wczytuje aplikację od nowa: świeże dane i ewentualna nowa wersja.
// Tylko tam, gdzie nie robi tego przeglądarka: aplikacja na Androida i ikona z ekranu początkowego iPhone'a.
function setupPullRefresh() {
  const NEED = 80, el = document.createElement('div');
  el.className = 'pull-refresh'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = icon('sync', 20);
  let x0 = null, y0 = 0, d = 0, vert = null;
  const show = (px) => { if (!el.isConnected) document.body.append(el); el.style.transform = `translate(-50%, ${px}px) rotate(${px * 3}deg)`; el.style.opacity = Math.min(1, px / NEED); el.classList.toggle('ready', px >= NEED); };
  const blocked = (e) => {
    if (e.touches.length !== 1 || window.scrollY > 0 || current.busy || unsavedText()) return true;
    if (document.body.classList.contains('drawer-open') || document.querySelector('.modal-wrap, .story')) return true;
    // mapy, przeciąganie i listy z własnym przewijaniem mają pierwszeństwo
    for (let n = e.target; n && n !== document.body; n = n.parentElement) {
      if (n.matches('input, textarea, select, .leaflet-container, [draggable=true]') || n.scrollTop > 0 || getComputedStyle(n).touchAction === 'none') return true;
    }
    return false;
  };
  const end = (go) => {
    if (x0 === null) return;
    x0 = null;
    if (go && vert && d >= NEED) { el.classList.add('spin'); location.reload(); return; }
    el.remove();
  };
  document.addEventListener('touchstart', (e) => {
    if (!(window.DbdNative || navigator.standalone) || blocked(e)) { end(false); return; }
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; d = 0; vert = null;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    const dx = e.touches[0].clientX - x0, dy = e.touches[0].clientY - y0;
    if (vert === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) vert = dy > 0 && dy > Math.abs(dx);
    if (vert === false || window.scrollY > 0) { end(false); return; }
    if (vert) { d = Math.min(110, dy * 0.5); show(Math.max(0, d)); }
  }, { passive: true });
  document.addEventListener('touchend', () => end(true));
  document.addEventListener('touchcancel', () => end(false));
}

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
  document.addEventListener('touchcancel', () => { if (x0 !== null) { side.classList.remove('dragging'); side.style.transform = ''; x0 = null; } });
}

// Podzakładki: przesunięcie palcem w bok po treści otwiera następną albo poprzednią. Działa wszędzie, gdzie jest pasek .seg.block z linkami.
function setupTabSwipe() {
  const view = () => document.getElementById('view'); // render() podmienia ten element, więc za każdym razem szukamy go od nowa
  const EDGE = 24, DRAWER = 90, NEED = 70; // px: gest „wstecz” systemu, pas menu bocznego, ruch potrzebny do zmiany
  let s = null;
  const bar = () => { const b = view().querySelector('.seg.block:not(.acc-seg)'); return b && (b.closest('.shop-tabrow') || b); };
  // treść pod paskiem (bez pływającego przycisku), czyli to, co jedzie za palcem
  const body = (b) => { const o = []; for (let n = b?.nextElementSibling; n; n = n.nextElementSibling) if (!n.matches('.fab')) o.push(n); return o; };
  const move = (els, x, op) => els.forEach((n) => { n.style.transform = x ? `translateX(${x}px)` : ''; n.style.opacity = op; });
  const slide = (els, from) => els.forEach((n) => n.animate([{ transform: `translateX(${from}px)`, opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180, easing: 'ease-out' }));
  // (dotyk w puste miejsce pod krótką treścią trafia w element nad #view i też się liczy)
  // mapy, suwaki, pole w trakcie pisania, przeciąganie i wszystko, co samo przewija się w bok, ma pierwszeństwo
  const owned = (t) => {
    for (let n = t; n && n.id !== 'view'; n = n.parentElement) {
      if (n.matches('input[type=range], input:focus, textarea:focus, select:focus, [contenteditable=true], [draggable=true], .leaflet-container, [data-hscroll]')) return true;
      const c = getComputedStyle(n);
      if (c.touchAction === 'none' || (/auto|scroll/.test(c.overflowX) && n.scrollWidth > n.clientWidth + 1)) return true;
    }
    return false;
  };
  // wpisany, a niezapisany tekst przepadłby przy zmianie zakładki (szukanie jest w adresie, więc nie)
  const typed = () => [...view().querySelectorAll('input[type=text], input:not([type]), textarea')].some((i) => i.value !== i.defaultValue);
  const stop = () => { if (s?.on) { move(s.els, 0, ''); slide(s.els, s.x); } s = null; };
  document.addEventListener('touchstart', (e) => {
    stop();
    const t = e.touches[0], b = bar();
    if (e.touches.length !== 1 || !b || !(view().contains(e.target) || e.target.contains(view())) || t.clientX < EDGE || t.clientX > innerWidth - EDGE) return;
    if (current.busy || document.body.classList.contains('drawer-open') || document.querySelector('.modal-wrap, .story') || owned(e.target) || typed()) return;
    const links = [...b.querySelectorAll('.seg.block > a, :scope > a')], i = links.findIndex((a) => a.classList.contains('on'));
    if (i < 0) return;
    const menu = t.clientX <= DRAWER && document.body.classList.contains('nav-drawer') && innerWidth <= 820;
    s = { x0: t.clientX, y0: t.clientY, t0: e.timeStamp, prev: menu ? null : links[i - 1], next: links[i + 1], b, els: null, on: false, x: 0, dx: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!s) return;
    if (e.touches.length !== 1) { stop(); return; }
    s.dx = e.touches[0].clientX - s.x0;
    if (!s.on) {
      const ax = Math.abs(s.dx), ay = Math.abs(e.touches[0].clientY - s.y0);
      if (ax < 10 && ay < 10) return;
      if (ax < ay * 1.5 || !(s.dx < 0 ? s.next : s.prev)) { s = null; return; } // przewijanie w pionie albo skrajna zakładka
      s.on = true; s.els = body(s.b);
    }
    const to = s.dx < 0 ? s.next : s.prev;
    s.x = to ? Math.max(-90, Math.min(90, s.dx * 0.5)) : 0;
    move(s.els, s.x, 1 - Math.abs(s.x) / 180);
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!s?.on) { s = null; return; }
    const { dx, t0 } = s, to = dx < 0 ? s.next : s.prev;
    if (!to?.isConnected || Math.abs(dx) < (e.timeStamp - t0 < 250 ? NEED / 2 : NEED)) { stop(); return; }
    s = null;
    addEventListener('hashchange', () => {
      const b = bar(); if (!b) return;
      // z głębi długiej listy wracamy na początek nowej zakładki
      if (b.getBoundingClientRect().top < 0) { b.style.scrollMarginTop = '80px'; b.scrollIntoView({ block: 'start', behavior: 'instant' }); }
      const seg = b.matches('.seg') ? b : b.querySelector('.seg'), on = seg.querySelector('a.on');
      if (on) seg.scrollLeft = on.offsetLeft - (seg.clientWidth - on.offsetWidth) / 2;
      slide(body(b), dx < 0 ? 60 : -60);
    }, { once: true });
    to.click();
  });
  document.addEventListener('touchcancel', stop);
}

// Pogoda na dziś w małym nagłówku nad tytułem każdej zakładki (Dziś ma własną, dla oglądanego dnia)
function addWeatherChip(el) {
  if (current.route === 'dzis' || !weatherOn()) return;
  const put = () => { const eb = el.querySelector('.page-head .eyebrow'); if (!eb || eb.querySelector('.wx-chip')) return; const h = weatherChip(todayISO()); if (h) eb.insertAdjacentHTML('beforeend', h); };
  put();
  if (!el.querySelector('.wx-chip')) syncWeather().then(() => { if (el.isConnected) put(); }).catch(() => {});
}

// Telefon: pływający przycisk po przewinięciu strony zwija się do ikony, żeby nie zasłaniać treści
window.addEventListener('scroll', () => document.body.classList.toggle('fab-mini', window.scrollY > 40), { passive: true });
