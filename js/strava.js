// Połączenie ze Stravą (przez funkcję Supabase "strava").
// Po połączeniu nowe biegi i jazdy zaciągają się same przy otwieraniu aplikacji (max raz na godzinę).

import * as db from './db.js';
import { STRAVA_CLIENT_ID } from './config.js';

const LS = { status: 'dpd.strava.status', auto: 'dpd.strava.lastAuto', state: 'dpd.strava.state' };
const AUTO_EVERY = 60 * 60 * 1000;

export const configured = () => !!STRAVA_CLIENT_ID && db.hasRemoteConfig();
export const cachedStatus = () => { try { return JSON.parse(localStorage.getItem(LS.status)) || null; } catch { return null; } };
const setStatus = (s) => localStorage.setItem(LS.status, JSON.stringify(s));

export async function refreshStatus() {
  const s = await db.invoke('strava', { action: 'status' });
  setStatus(s);
  return s;
}

export function connect() {
  const state = Math.random().toString(36).slice(2);
  localStorage.setItem(LS.state, state);
  const redirect = location.origin + location.pathname;
  const url = new URL('https://www.strava.com/oauth/authorize');
  url.search = new URLSearchParams({ client_id: STRAVA_CLIENT_ID, response_type: 'code', redirect_uri: redirect, approval_prompt: 'auto', scope: 'read,activity:read_all', state }).toString();
  location.href = url.toString();
}

export async function sync({ full = false } = {}) {
  const res = await db.invoke('strava', { action: 'sync', full });
  localStorage.setItem(LS.auto, String(Date.now()));
  await db.syncNow(); // ściągnij zapisane przez funkcję treningi
  refreshStatus().catch(() => {});
  return res;
}

export async function disconnect() {
  await db.invoke('strava', { action: 'disconnect' });
  setStatus({ connected: false });
}

// Wywoływane przy starcie aplikacji: obsługa powrotu ze Stravy + automatyczna synchronizacja.
export async function onStart(toast, rerender = () => {}) {
  if (!configured() || !db.sync.user) return;
  const q = new URLSearchParams(location.search);
  const back = q.get('state') && q.get('state') === localStorage.getItem(LS.state);
  if (back || q.get('error') === 'access_denied') {
    history.replaceState(null, '', location.pathname + (location.hash || '#/ustawienia'));
    localStorage.removeItem(LS.state);
    if (!back || !q.get('code')) { toast('Anulowano łączenie ze Stravą'); return; }
    try {
      toast('Łączę ze Stravą…', 4000);
      await db.invoke('strava', { action: 'exchange', code: q.get('code'), scope: q.get('scope') || '' });
      await refreshStatus();
      toast('Połączono! Pobieram całą historię treningów…', 6000);
      const r = await sync({ full: true });
      toast(`Strava: ${r.added} nowych, ${r.updated} zaktualizowanych treningów`, 6000);
    } catch (e) { toast(e.message, 7000); }
    rerender();
    return;
  }
  const st = cachedStatus();
  const last = Number(localStorage.getItem(LS.auto) || 0);
  if (st?.connected && Date.now() - last > AUTO_EVERY) {
    try { const r = await sync(); if (r.added) toast(`Strava: ${r.added} nowych treningów`); } catch { /* po cichu, spróbujemy później */ }
  } else if (!st) {
    refreshStatus().then(rerender).catch(() => {});
  }
}
