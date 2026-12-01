// Start aplikacji: routing (#/dzis, #/nawyki ...), nawigacja, przerysowywanie widoków.

import * as db from './db.js';
import { icon, openModal, closeModal } from './ui.js';
import { esc } from './util.js';
import { settings, MODULES, tabName, tabOrder } from './model.js';
import * as today from './views/today.js';
import * as habits from './views/habits.js';
import { makeSport, SPORTS } from './views/sport.js';
import * as magic from './views/magic.js';
import * as cooking from './views/cooking.js';
import * as tasks from './views/tasks.js';
import * as second from './views/second.js';
import * as settingsView from './views/settings.js';

const ROUTES = {
  dzis: { label: 'Dziś', icon: 'today', view: today },
  nawyki: { label: 'Nawyki', icon: 'grid', view: habits },
  bieganie: { label: 'Bieganie', icon: 'run', view: makeSport(SPORTS.run) },
  rower: { label: 'Rower', icon: 'bike', view: makeSport(SPORTS.ride) },
  magia: { label: 'Magia', icon: 'magic', view: magic },
  kuchnia: { label: 'Kuchnia', icon: 'cook', view: cooking },
  zadania: { label: 'Zadania', icon: 'tasks', view: tasks },
  sekunda: { label: 'Sekunda', icon: 'film', view: second },
  ustawienia: { label: 'Ustawienia', icon: 'settings', view: settingsView },
};
// Zakładki z wyłączonych modułów znikają z menu.
// Kolejność i nazwy zakładek ustawia się w Ustawieniach; Ustawienia zawsze na końcu.
const enabledRoutes = () => { const s = settings(); return [...tabOrder(s), 'ustawienia'].filter((k) => ROUTES[k] && (!MODULES[k] || s.modules[k] !== false)); };
const label = (k) => (k === 'ustawienia' ? ROUTES[k].label : tabName(k));
// Na telefonie: 4 pierwsze zakładki na dole, reszta pod „Więcej” (Ustawienia zawsze w „Więcej”).
const mobileMain = () => enabledRoutes().filter((k) => k !== 'ustawienia').slice(0, 4);

let current = { route: 'dzis', params: {} };
let pendingRerender = false;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [route, qs] = h.split('?');
  return { route: ROUTES[route] ? route : 'dzis', params: Object.fromEntries(new URLSearchParams(qs || '')) };
}

export function go(route, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  const target = `#/${route}${qs ? '?' + qs : ''}`;
  if (location.hash === target) render(); else location.hash = target;
}

function applyTheme() {
  const t = settings().theme;
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  else delete document.documentElement.dataset.theme;
}

function syncBadge() {
  const s = db.sync;
  if (s.mode === 'local') return `<a href="#/ustawienia" class="sync-badge local" title="Dane tylko na tym urządzeniu">● tylko lokalnie</a>`;
  if (!s.user) return `<a href="#/ustawienia" class="sync-badge warn">● zaloguj się</a>`;
  const map = { syncing: ['busy', 'synchronizuję…'], ok: ['ok', 'zsynchronizowano'], error: ['err', 'błąd synchronizacji'], offline: ['warn', 'offline'], idle: ['ok', 'połączono'] };
  const [cls, txt] = map[s.status] || map.idle;
  return `<a href="#/ustawienia" class="sync-badge ${cls}" title="${s.error || ''}">● ${txt}${s.pending > 0 ? ` (${s.pending})` : ''}</a>`;
}

function renderNav() {
  const routes = enabledRoutes();
  const main = mobileMain();
  const side = document.getElementById('side-nav');
  side.innerHTML = routes.map((k) =>
    `<a href="#/${k}" class="nav-item${current.route === k ? ' active' : ''}">${icon(ROUTES[k].icon)}<span>${esc(label(k))}</span></a>`).join('');
  const bottom = document.getElementById('bottom-nav');
  const inMore = !main.includes(current.route);
  bottom.innerHTML = main.map((k) =>
    `<a href="#/${k}" class="tab${current.route === k ? ' active' : ''}">${icon(ROUTES[k].icon, 22)}<span>${esc(label(k))}</span></a>`).join('') +
    `<button class="tab${inMore ? ' active' : ''}" id="more-btn">${icon(inMore ? ROUTES[current.route].icon : 'more', 22)}<span>${inMore ? esc(label(current.route)) : 'Więcej'}</span></button>`;
  document.getElementById('more-btn').onclick = () => {
    openModal(`<h2>Więcej</h2><div class="more-grid">${routes.filter((k) => !main.includes(k))
      .map((k) => `<a href="#/${k}" class="more-item" data-close>${icon(ROUTES[k].icon, 26)}<span>${esc(label(k))}</span></a>`).join('')}</div>`);
  };
  document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge()));
}

function render() {
  current = parseHash();
  applyTheme();
  renderNav();
  const { view } = ROUTES[current.route];
  const old = document.getElementById('view');
  const el = document.createElement('main');
  el.id = 'view';
  el.className = `view view-${current.route}`;
  const off = MODULES[current.route] && settings().modules[current.route] === false;
  try {
    el.innerHTML = off
      ? `<div class="card"><h2>${esc(label(current.route))}: moduł wyłączony</h2><p class="muted">Możesz go włączyć w ustawieniach.</p><a class="btn" href="#/ustawienia">Przejdź do ustawień</a></div>`
      : view.render(current.params);
  } catch (e) {
    console.error(e);
    el.innerHTML = `<div class="card"><h2>Ups, coś poszło nie tak</h2><pre class="muted">${e.message}</pre></div>`;
  }
  old.replaceWith(el);
  if (!off) view.mount?.(el, current.params, { rerender: render, go });
  import('./ui.js').then((ui) => ui.hydrateImages(el));
}
export const rerender = render;

function rerenderSafely() {
  const a = document.activeElement;
  const typing = a && a.closest?.('#view') && (a.matches('input:not([type=checkbox]):not([type=range]), textarea, select'));
  if (typing || document.querySelector('.modal-wrap') || current.busy) { pendingRerender = true; return; }
  render();
}
document.addEventListener('focusout', () => setTimeout(() => { if (pendingRerender) { pendingRerender = false; rerenderSafely(); } }, 50));
export const setBusy = (b) => { current.busy = b; };

async function start() {
  document.getElementById('view').innerHTML = '<p class="muted pad">Ładuję…</p>';
  await db.open();
  window.addEventListener('hashchange', () => { closeModal(); render(); window.scrollTo(0, 0); });
  db.onChange((src) => {
    if (src === 'remote') rerenderSafely();
    else if (src === 'auth') render();
    else document.querySelectorAll('.sync-slot').forEach((el) => (el.innerHTML = syncBadge()));
  });
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);
  render();
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
}

start().catch((e) => {
  document.getElementById('view').innerHTML = `<div class="card pad"><h2>Nie udało się uruchomić</h2><p>${e.message}</p></div>`;
});
