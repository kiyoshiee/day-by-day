// Warstwa danych.
// Wszystko zapisuje się najpierw lokalnie (IndexedDB) - aplikacja działa offline.
// Jeśli podłączony jest Supabase i jesteś zalogowany, zmiany synchronizują się w tle
// między urządzeniami (telefon <-> komputer).

import { uid, debounce } from './util.js';
import { L } from './i18n.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

// Biblioteka Supabase leży w repozytorium (js/vendor), więc aplikacja nie zależy od zewnętrznego CDN.
// Wersja: @supabase/supabase-js 2.45.4 (plik UMD, ustawia window.supabase).
function loadSupabase() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  return new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = new URL('./vendor/supabase.js', import.meta.url).href;
    s.onload = () => (window.supabase?.createClient ? res(window.supabase) : rej(new Error('supabase')));
    s.onerror = rej;
    document.head.appendChild(s);
  });
}
const DB_NAME = 'dzien-po-dniu'; // wewnętrzna nazwa bazy w przeglądarce – NIE zmieniać (odcięłoby zapisane dane)
const BUCKET = 'media';

let idb = null;
const mem = new Map();           // id -> rekord (cała baza w pamięci, jest mała)
const listeners = new Set();
const blobUrls = new Map();      // ścieżka -> objectURL

export const sync = { mode: 'local', user: null, status: 'idle', lastSync: null, error: null, pending: 0 };
let sb = null;
let syncing = false;
let syncAgain = false;

// ---------- IndexedDB ----------
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const store = (name, mode = 'readonly') => idb.transaction(name, mode).objectStore(name);

// Połączenie z bazą może się zerwać, zwłaszcza w Safari po powrocie z tła („Connection to Indexed Database server lost”).
// Każda operacja idzie przez withDb: po zerwaniu otwiera bazę jeszcze raz i powtarza operację.
function openIdb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    let created = false;
    r.onupgradeneeded = () => {
      const db = r.result;
      created = true;
      // Baza powstaje od zera, także gdy przeglądarka skasowała uszkodzoną. Zapamiętane miejsce pobierania jest wtedy
      // nieaktualne: bez tego przyszłyby tylko nowe zmiany, a domyślne ustawienia mogłyby nadpisać te w chmurze.
      Object.keys(localStorage).filter((k) => k.startsWith('dpd.pull.')).forEach((k) => localStorage.removeItem(k));
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('blobs');
      db.createObjectStore('queue');
    };
    r.onsuccess = () => { const db = r.result; db.onclose = () => { if (idb === db) idb = null; }; res({ db, created }); };
    r.onerror = () => rej(r.error);
  });
}
let reopening = null, opened = false;
const reopen = () => (reopening ||= (async () => {
  try { idb?.close(); } catch { /* już zamknięta */ }
  idb = null;
  const pulls = Object.keys(localStorage).filter((k) => k.startsWith('dpd.pull.')).map((k) => [k, localStorage.getItem(k)]);
  const { db, created } = await Promise.race([openIdb(), new Promise((_, rej) => setTimeout(() => rej(new Error('IndexedDB: open timeout')), 5000))]);
  idb = db;
  if (created) { // baza zniknęła w trakcie pracy: wszystko jest jeszcze w pamięci, więc odkładamy to z powrotem
    pulls.forEach(([k, v]) => localStorage.setItem(k, v));
    await putTx([...mem.values()]);
  }
})().finally(() => { reopening = null; }));
const lostDb = (e) => ['InvalidStateError', 'UnknownError', 'AbortError'].includes(e?.name) || /connection|closing|internal error/i.test(e?.message || '');
async function withDb(fn) {
  if (!idb) await reopen();
  try { return await fn(); } catch (e) {
    if (!lostDb(e)) throw e;
    await reopen();
    return fn();
  }
}
const readDb = (name, fn) => withDb(() => req(fn(store(name))));
const writeDb = (name, fn) => withDb(() => req(fn(store(name, 'readwrite'))));
// Zapisuje najnowszą wersję z pamięci, więc powtórka nie cofnie zmiany zrobionej w międzyczasie
const putTx = (recs) => new Promise((res, rej) => {
  const tx = idb.transaction('records', 'readwrite'), st = tx.objectStore('records');
  for (const r of recs) st.put(mem.get(r.id) || r);
  tx.oncomplete = () => res();
  tx.onerror = tx.onabort = () => rej(tx.error || new DOMException('aborted', 'AbortError'));
});
// Wpisy, których nie udało się zapisać na urządzeniu: zostają w pamięci, idą do chmury i co chwilę próbujemy znowu
const failed = new Set();
let retryTimer = null;
const saveState = (ok, e) => document.dispatchEvent(new CustomEvent('dpd:save', { detail: { ok, full: e?.name === 'QuotaExceededError', cloud: !!(sb && sync.user && navigator.onLine) } }));
async function putAll(recs) {
  if (!recs.length) return;
  try { await withDb(() => putTx(recs)); } catch (e) {
    recs.forEach((r) => failed.add(r.id));
    saveState(false, e);
    clearTimeout(retryTimer); retryTimer = setTimeout(retryFailed, 10_000);
    throw e;
  }
  if (failed.size) { recs.forEach((r) => failed.delete(r.id)); if (!failed.size) saveState(true); }
}
const retryFailed = () => putAll([...failed].map((id) => mem.get(id)).filter(Boolean)).catch(() => {});

export async function open() {
  idb = (await openIdb()).db;
  opened = true;
  const all = await readDb('records', (s) => s.getAll());
  all.forEach((r) => mem.set(r.id, r));
  await initRemote();
}

export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (source) => listeners.forEach((fn) => fn(source));

// ---------- Rekordy ----------
export const get = (id) => { const r = mem.get(id); return r && !r.deleted ? r : null; };
export const known = (id) => mem.has(id); // także usunięte
export const list = (kind) => [...mem.values()].filter((r) => r.kind === kind && !r.deleted);
export const allRecords = () => [...mem.values()].filter((r) => !r.deleted);

async function writeLocal(rec) {
  mem.set(rec.id, rec);
  try { await putAll([rec]); } catch { /* wpis jest w pamięci, a app.js pokazuje komunikat (dpd:save) */ }
}

export async function save(kind, data, id = null) {
  const rec = {
    id: id || `${kind}:${uid()}`,
    kind,
    date: data.date || null,
    data: stamped(kind, id, data),
    updated_at: Date.now(),
    deleted: false,
    dirty: 1,
  };
  await writeLocal(rec);
  emit('local');
  scheduleSync();
  return rec;
}

export async function remove(id) {
  const r = mem.get(id);
  if (!r) return;
  await writeLocal({ ...r, deleted: true, updated_at: Date.now(), dirty: 1 });
  emit('local');
  scheduleSync();
}

// Zapis wielu rekordów naraz (import), bez emitowania po każdym.
export async function saveMany(items) {
  const now = Date.now(), recs = [];
  for (const { kind, data, id } of items) {
    const rec = { id: id || `${kind}:${uid()}`, kind, date: data.date || null, data: stamped(kind, id, data), updated_at: now, deleted: false, dirty: 1 };
    mem.set(rec.id, rec);
    recs.push(rec);
  }
  await putAll(recs);
  emit('local');
  scheduleSync();
}

// ---------- Ustawienia (też synchronizowane) ----------
export const getSettings = (defaults) => {
  const r = get('settings');
  return r ? { ...defaults, ...r.data } : structuredClone(defaults);
};
// Przed zapisem zachowujemy poprzednią wersję ustawień (jedna kopia na dzień, synchronizowana),
// żeby dało się je przywrócić w Ustawieniach → Kopia zapasowa.
// _ts: { klucz: czas zmiany } – przy synchronizacji ustawienia łączą się klucz po kluczu (mergeSettings),
// więc urządzenie ze starą kopią, które zapisze np. tylko muzykę, nie cofa reszty zmian z innych urządzeń.
// Klucz nieobecny w zapisanych danych (np. dopisany z domyślnych) nie dostaje czasu – nie wygra z chmurą.
export async function saveSettings(data) {
  const prev = get('settings');
  if (prev) {
    const id = `settingsbak:${new Date(prev.updated_at).toISOString().slice(0, 10)}`;
    if (!get(id)) await save('settingsbak', { ...prev.data, savedAt: prev.updated_at }, id);
  }
  const old = prev?.data || {}, ts = { ...(old._ts || {}) }, now = Date.now();
  for (const k of Object.keys(data)) if (k !== '_ts' && k in old && JSON.stringify(data[k]) !== JSON.stringify(old[k])) ts[k] = now;
  return save('settings', { ...data, _ts: ts }, 'settings');
}
// Zwraca { data, changed }: changed = któryś lokalny klucz jest nowszy i inny niż w chmurze
export function mergeSettings(local, remote) {
  const lt = local._ts || {}, rt = remote._ts || {}, out = {}, ts = {};
  let changed = false;
  for (const k of new Set([...Object.keys(remote), ...Object.keys(local)])) {
    if (k === '_ts') continue;
    const useLocal = !(k in remote) || (lt[k] || 0) > (rt[k] || 0);
    out[k] = useLocal ? local[k] : remote[k];
    if (useLocal && JSON.stringify(local[k]) !== JSON.stringify(remote[k])) changed = true;
    const t = Math.max(lt[k] || 0, rt[k] || 0); if (t) ts[k] = t;
  }
  return { data: { ...out, _ts: ts }, changed };
}
// Dzień muzyki zapisuje też samo pobieranie odsłuchów, więc urządzenie ze starą kopią mogło skasować świeżą ocenę.
// Ocena (z ocenianą piosenką) i ręczny wybór idą z tej wersji, w której zmieniono je później, niezależnie od reszty dnia.
// base = nowsza wersja dnia. Zwraca { data, changed }: changed = coś przeszło ze starszej
export function mergeMusic(base, other) {
  const out = { ...base }, later = (at, k) => ((other[at] || 0) === (base[at] || 0) ? !base[k] && !!other[k] : (other[at] || 0) > (base[at] || 0));
  const rate = later('ratedAt', 'rating'), pick = later('pickedAt', 'pick');
  if (rate) { out.rating = other.rating; out.ratedAt = other.ratedAt; if (other.rnd && other.rnd.t !== base.rnd?.t) out.rnd = other.rnd; }
  if (pick) { out.pick = other.pick; out.pickedAt = other.pickedAt; }
  return { data: out, changed: rate || pick };
}
// Dzień: nawyki, nastrój, notatka i miejsce łączą się pole po polu, więc odhaczenie na urządzeniu ze starą kopią nie kasuje
// wpisów z drugiego. _ts: { pole: czas zmiany }, nawyki jako „h.<id>”; czas dopisuje stampDay przy każdym zapisie dnia.
const dayFields = (d) => { const o = {}; for (const [k, v] of Object.entries(d)) if (k === 'h') for (const [i, x] of Object.entries(v || {})) o[`h.${i}`] = x; else if (k !== 'date' && k !== '_ts') o[k] = v; return o; };
function stampDay(prev, data) {
  const a = dayFields(prev || {}), b = dayFields(data), ts = { ...(prev?._ts || {}) }, now = Date.now();
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) ts[k] = now;
  return { ...data, _ts: ts };
}
// base = nowsza wersja dnia; zwraca { data, changed } jak mergeMusic
export function mergeDay(base, other) {
  const a = dayFields(base), b = dayFields(other), at = base._ts || {}, bt = other._ts || {}, out = { ...base, h: { ...(base.h || {}) } }, ts = { ...at };
  let changed = false;
  for (const k of new Set([...Object.keys(b), ...Object.keys(bt)])) {
    const ta = at[k] || 0, tb = bt[k] || 0;
    if (!(tb > ta || (!ta && !tb && !(k in a) && k in b))) continue;
    if (tb) ts[k] = tb;
    if (JSON.stringify(a[k]) === JSON.stringify(b[k])) continue;
    const [o, key] = k.startsWith('h.') ? [out.h, k.slice(2)] : [out, k];
    if (k in b) o[key] = b[k]; else delete o[key];
    changed = true;
  }
  return { data: { ...out, _ts: ts }, changed };
}
const MERGE = { music: mergeMusic, day: mergeDay };
const stamped = (kind, id, data) => (kind === 'day' ? stampDay(get(id)?.data, data) : data);
export const settingsHistory = () => list('settingsbak').sort((a, b) => b.id.localeCompare(a.id));

// ---------- Dzień ----------
export const dayId = (date) => `day:${date}`;
export const getDay = (date) => get(dayId(date))?.data || { date, h: {} };
export async function updateDay(date, patch) {
  const cur = getDay(date);
  const next = { ...cur, ...patch, date, h: { ...(cur.h || {}), ...(patch.h || {}) } };
  return save('day', next, dayId(date));
}

// ---------- Pliki (zdjęcia, klatki) ----------
// Twardy limit pliku (zdjęcia są wcześniej zmniejszane do kilkuset KB, więc to tylko zabezpieczenie).
// Ten sam limit (1 MB) i tylko obrazki ustawia też Supabase dla kubełka „media” (supabase/schema.sql, sekcja 6).
export const MAX_FILE = 1024 * 1024;
export async function putBlob(path, blob) {
  if (blob?.size > MAX_FILE) throw new Error(document.documentElement.lang === 'pl' ? 'Plik jest za duży (limit 1 MB).' : 'The file is too big (1 MB limit).');
  try {
    await writeDb('blobs', (s) => s.put(blob, path));
    await writeDb('queue', (s) => s.put('up', path));
  } catch (e) { saveState(false, e); throw e; }
  const old = blobUrls.get(path);
  if (old) { URL.revokeObjectURL(old); blobUrls.delete(path); }
  scheduleSync();
}

export async function deleteBlob(path) {
  await writeDb('blobs', (s) => s.delete(path));
  await writeDb('queue', (s) => s.put('del', path));
  const old = blobUrls.get(path);
  if (old) { URL.revokeObjectURL(old); blobUrls.delete(path); }
  scheduleSync();
}

export async function hasLocalBlob(path) {
  return !!(await readDb('blobs', (s) => s.getKey(path)));
}

const downloading = new Map();
export async function getBlobUrl(path) {
  if (blobUrls.has(path)) return blobUrls.get(path);
  let blob = await readDb('blobs', (s) => s.get(path));
  if (!blob && sb && sync.user) {
    if (!downloading.has(path)) {
      downloading.set(path, (async () => {
        const { data, error } = await sb.storage.from(BUCKET).download(`${sync.user.id}/${path}`);
        if (error || !data) return null;
        await writeDb('blobs', (s) => s.put(data, path)).catch(() => {}); // zdjęcie i tak pokażemy z pobranych danych
        return data;
      })().finally(() => downloading.delete(path)));
    }
    blob = await downloading.get(path);
  }
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  blobUrls.set(path, url);
  return url;
}

// ---------- Supabase ----------
function remoteConfig() {
  const url = localStorage.getItem('dpd.sbUrl') || SUPABASE_URL;
  const key = localStorage.getItem('dpd.sbKey') || SUPABASE_ANON_KEY;
  return url && key ? { url, key } : null;
}
export const hasRemoteConfig = () => !!remoteConfig();

// Wywołanie funkcji serwerowej Supabase (np. google-token). Zwraca { data, status }.
export async function callFunction(name, body) {
  if (!sb || !sync.user) return { data: null, status: 0 };
  const { data: s } = await sb.auth.getSession();
  const cfg = remoteConfig();
  const r = await fetch(`${cfg.url}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cfg.key, Authorization: `Bearer ${s.session?.access_token}` }, body: JSON.stringify(body) });
  let data = null; try { data = await r.json(); } catch { /* brak treści */ }
  return { data, status: r.status };
}

export async function initRemote() {
  const cfg = remoteConfig();
  if (!cfg) { sync.mode = 'local'; return; }
  try {
    const { createClient } = await loadSupabase();
    sb = createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true } });
    sync.mode = 'remote';
    const { data } = await sb.auth.getSession();
    sync.user = data.session?.user || null;
    if (sync.user) await claimLocal(sync.user.id);
    sb.auth.onAuthStateChange(async (ev, session) => {
      if (ev === 'PASSWORD_RECOVERY') sync.recovery = true; // wejście z linku „zresetuj hasło” z e-maila
      const was = sync.user?.id;
      sync.user = session?.user || null;
      const changed = (sync.user?.id || null) !== (was || null);
      if (sync.user && changed) { await claimLocal(sync.user.id); syncNow(); }
      // Odświeżenie tokenu, powrót do karty (SIGNED_IN tego samego konta) czy zmiana danych konta
      // nie przerysowują całej strony (gubiło to wpisywany tekst) – wystarczy odświeżyć znacznik.
      emit(changed || ev === 'PASSWORD_RECOVERY' || ev === 'INITIAL_SESSION' ? 'auth' : 'sync');
    });
    if (sync.user) syncNow();
    const tpl = loadTemplate();
    // Pierwsze wejście nowej osoby: czekamy chwilę na szablon, żeby ekran nie przeskoczył z domyślnych z kodu na szablon
    if (!template() && !get('settings')) await Promise.race([tpl, new Promise((r) => setTimeout(r, 1200))]);
  } catch (e) {
    sync.mode = 'local';
    sync.status = 'error';
    sync.error = (document.documentElement.lang === 'pl' ? 'Nie udało się załadować Supabase (brak internetu?)' : 'Could not load Supabase (offline?)');
  }
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
}
// Reset hasła: e-mail z linkiem wraca do aplikacji (Supabase → Auth → URL Configuration musi znać ten adres)
export async function resetPassword(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
  if (error) throw error;
}
export async function updatePassword(password) {
  const { error } = await sb.auth.updateUser({ password });
  if (error) throw error;
  sync.recovery = false;
}
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin + location.pathname, data: { lang: document.documentElement.lang === 'pl' ? 'pl' : 'en' } } });
  if (error) throw error;
  return data;
}
// Wylogowanie: najpierw wysyłamy niezapisane zmiany, potem czyścimy dane z tego urządzenia
// (są w chmurze), żeby kolejna osoba na tym samym urządzeniu zaczynała od zera.
export const unsyncedCount = () => [...mem.values()].filter((r) => r.dirty).length;
export async function signOut(force = false) {
  // trwająca synchronizacja mogła nie objąć ostatnich zmian – czekamy na nią i wysyłamy jeszcze raz
  for (let i = 0; syncing && i < 100; i++) await new Promise((r) => setTimeout(r, 200));
  try { await syncNow(); } catch { /* sprawdzane niżej */ }
  if (!force && unsyncedCount()) throw new Error('unsynced');
  await sb.auth.signOut();
  sync.user = null;
  await wipeLocal();
  emit('auth');
}

// ---------- Kilka kont na jednym urządzeniu ----------
// Dane lokalne należą do jednego konta (dpd.localOwner). Dane gościa (bez konta) przejmuje
// pierwsze konto, które się zaloguje; dane innego konta są czyszczone przed synchronizacją.
const OWNER_KEY = 'dpd.localOwner';
async function claimLocal(userId) {
  const owner = localStorage.getItem(OWNER_KEY);
  if (owner && owner !== userId) await wipeLocal();
  localStorage.setItem(OWNER_KEY, userId);
}
async function wipeLocal() {
  for (const name of ['records', 'blobs', 'queue']) await writeDb(name, (s) => s.clear());
  mem.clear(); failed.clear();
  blobUrls.forEach((u) => URL.revokeObjectURL(u)); blobUrls.clear();
  Object.keys(localStorage).filter((k) => k.startsWith('dpd.pull.') || k.startsWith('dpd.gcal') || k === 'dpd.gtoken' || k === OWNER_KEY).forEach((k) => localStorage.removeItem(k));
  emit('local');
}

// ---------- Ustawienia startowe dla nowych osób ----------
// Właściciel publikuje swój układ (nawyki, moduły, kolejność zakładek) w tabeli app_defaults.
// Każdy, kto nie ma jeszcze własnych ustawień, startuje od tego układu.
const TPL_KEY = 'dpd.template';
export const TEMPLATE_KEYS = ['modules', 'habits', 'names', 'order', 'v']; // bez motywu i języka: nowa osoba dostaje systemowy motyw i język przeglądarki
// Wersja szablonu: starsze zapisy w app_defaults (z testowymi nawykami, sprzed v201) są pomijane, jakby układu nie było
export const TEMPLATE_V = 1;
export function template() { try { const t = JSON.parse(localStorage.getItem(TPL_KEY)); return t?.tv >= TEMPLATE_V ? t : null; } catch { return null; } }
async function loadTemplate() {
  try {
    const { data, error } = await sb.from('app_defaults').select('data').eq('id', 'settings').maybeSingle();
    if (error) return;
    if (!data?.data) { localStorage.removeItem(TPL_KEY); return; }
    const before = localStorage.getItem(TPL_KEY);
    const now = JSON.stringify(data.data);
    if (before !== now) { localStorage.setItem(TPL_KEY, now); if (!get('settings')) emit('local'); }
  } catch { /* offline: zostaje zapamiętany szablon */ }
}
export async function publishTemplate(settings) {
  const data = Object.fromEntries(TEMPLATE_KEYS.filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]]));
  data.habits = (data.habits || []).map(({ created, ...h }) => h);
  data.tv = TEMPLATE_V;
  const { error } = await sb.from('app_defaults').upsert({ id: 'settings', data, updated_at: new Date().toISOString() });
  if (error) throw error;
  localStorage.setItem(TPL_KEY, JSON.stringify(data));
}

const scheduleSync = debounce(() => syncNow(), 1500);

async function pull(userId) {
  let pulled = 0;
  const pullKey = `dpd.pull.${userId}`;
  const firstSync = !localStorage.getItem(pullKey);
  let since = localStorage.getItem(pullKey) || '1970-01-01T00:00:00Z';
  for (;;) {
    const { data, error } = await sb.from('records').select('id,kind,date,data,updated_at,deleted,server_ts')
      .gt('server_ts', since).order('server_ts', { ascending: true }).limit(1000);
    if (error) throw error;
    if (!data.length) break;
    const recs = [];
    for (const row of data) {
      const local = mem.get(row.id);
      // Serwer jest źródłem prawdy (kolejność wg server_ts). Lokalną wersję chronimy tylko,
      // gdy ma niewysłane zmiany i jest nowsza.
      // Pierwsza synchronizacja konta na tym urządzeniu: wygrywa chmura. Inaczej np. domyślne
      // ustawienia kliknięte na nowym telefonie przed zalogowaniem nadpisałyby prawdziwe dane.
      // Ustawienia: łączenie klucz po kluczu; gdy lokalnie są nowsze klucze, wynik wraca do chmury
      if (row.id === 'settings' && local && !firstSync && !row.deleted) {
        const m = mergeSettings(local.data, row.data);
        const rec = m.changed
          ? { ...local, data: m.data, updated_at: Math.max(Date.now(), Number(row.updated_at) + 1), dirty: 1 }
          : { id: row.id, kind: row.kind, date: row.date, data: row.data, updated_at: Number(row.updated_at), deleted: false, dirty: 0 };
        if (local.updated_at !== rec.updated_at) pulled++;
        mem.set(rec.id, rec); recs.push(rec);
        continue;
      }
      const newer = !local || !local.dirty || firstSync || Number(row.updated_at) > local.updated_at;
      if (MERGE[row.kind] && local && !firstSync && !row.deleted && !local.deleted) {
        const m = newer ? MERGE[row.kind](row.data, local.data) : MERGE[row.kind](local.data, row.data);
        if (m.changed) {
          const rec = { ...local, data: m.data, updated_at: Math.max(Date.now(), Number(row.updated_at) + 1, local.updated_at + 1), dirty: 1 };
          pulled++; mem.set(rec.id, rec); recs.push(rec);
          continue;
        }
      }
      if (newer) {
        const rec = { id: row.id, kind: row.kind, date: row.date, data: row.data, updated_at: Number(row.updated_at), deleted: row.deleted, dirty: 0 };
        if (!local || local.updated_at !== rec.updated_at) pulled++;
        mem.set(rec.id, rec);
        recs.push(rec);
      }
    }
    await putAll(recs); // nieudany zapis przerywa, więc miejsce pobierania nie przesunie się za wpisy, których tu nie ma
    since = data[data.length - 1].server_ts;
    localStorage.setItem(pullKey, since);
    if (data.length < 1000) break;
  }
  return pulled;
}

export async function syncNow() {
  if (!sb || !sync.user) return;
  if (syncing) { syncAgain = true; return; }
  if (!navigator.onLine) { sync.status = 'offline'; emit('sync'); return; }
  syncing = true; sync.status = 'syncing'; sync.error = null; emit('sync');
  const userId = sync.user.id;
  let pulled = 0;
  try {
    // 0. Najpierw pobranie: nowsza wersja z serwera wygrywa ze starszą niewysłaną lokalną
    pulled += await pull(userId);
    // 1. Wysyłka zmienionych rekordów
    const dirty = [...mem.values()].filter((r) => r.dirty);
    for (let i = 0; i < dirty.length; i += 300) {
      const chunk = dirty.slice(i, i + 300);
      const rows = chunk.map((r) => ({ user_id: userId, id: r.id, kind: r.kind, date: r.date, data: r.data, updated_at: r.updated_at, deleted: !!r.deleted }));
      const { error } = await sb.from('records').upsert(rows, { onConflict: 'user_id,id' });
      if (error) throw error;
      const sent = [];
      for (const r of chunk) {
        const cur = mem.get(r.id);
        if (cur && cur.updated_at === r.updated_at) { cur.dirty = 0; sent.push(cur); }
      }
      await putAll(sent);
    }

    // 2. Pliki w kolejce
    const keys = await readDb('queue', (s) => s.getAllKeys());
    sync.pending = keys.length;
    for (const path of keys) {
      const op = await readDb('queue', (s) => s.get(path));
      const remotePath = `${userId}/${path}`;
      if (op === 'up') {
        const blob = await readDb('blobs', (s) => s.get(path));
        if (blob) {
          const { error } = await sb.storage.from(BUCKET).upload(remotePath, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
          if (error) throw error;
        }
      } else if (op === 'del') {
        const { error } = await sb.storage.from(BUCKET).remove([remotePath]);
        if (error) throw error; // zostaje w kolejce, spróbujemy przy następnej synchronizacji
      }
      // usuń z kolejki tylko jeśli w międzyczasie nic się nie zmieniło
      if ((await readDb('queue', (s) => s.get(path))) === op) await writeDb('queue', (s) => s.delete(path));
      sync.pending--;
      if (sync.pending % 10 === 0) emit('sync');
    }

    // 3. Jeszcze raz pobranie (rekordy wysłane przed chwilą przez inne urządzenia)
    pulled += await pull(userId);
    sync.status = 'ok';
    sync.lastSync = Date.now();
  } catch (e) {
    sync.status = 'error';
    sync.error = e.message || String(e);
  } finally {
    syncing = false;
    emit(pulled ? 'remote' : 'sync');
    if (pulled) notifyTabs();
    if (syncAgain) { syncAgain = false; scheduleSync(); }
  }
}

// Kilka kart tej samej przeglądarki dzieli bazę IndexedDB, ale każda ma własną kopię w pamięci.
// Po zapisie powiadamiamy inne karty, a one wczytują zmienione rekordy.
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('dpd-db') : null;
const notifyTabs = debounce(() => channel?.postMessage('changed'), 300);
async function reloadLocal() {
  if (!opened) return;
  const all = await readDb('records', (s) => s.getAll());
  let changed = 0;
  for (const r of all) {
    const cur = mem.get(r.id);
    // własny, jeszcze niezapisany w bazie nowszy zapis (writeLocal w toku) – nie cofamy go do starszej wersji
    if (cur && cur.dirty && cur.updated_at > r.updated_at) continue;
    if (!cur || cur.updated_at !== r.updated_at || cur.dirty !== r.dirty) { mem.set(r.id, r); changed++; }
  }
  if (changed) emit('remote');
}
if (channel) channel.onmessage = () => reloadLocal().catch(() => {});
listeners.add((src) => { if (src === 'local') notifyTabs(); });

window.addEventListener('online', () => syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { if (failed.size) retryFailed(); reloadLocal().catch(() => {}).then(() => syncNow()); } });
setInterval(() => syncNow(), 60_000);

// ---------- Kopia zapasowa ----------
export function exportJSON() {
  return JSON.stringify({ app: 'dzien-po-dniu', version: 1, exported: new Date().toISOString(), records: allRecords().map(({ dirty, ...r }) => r) }, null, 1);
}

export async function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed.records)) throw new Error(L('To nie jest plik kopii z tej aplikacji', 'This is not a backup file from this app'));
  const recs = [];
  let n = 0;
  for (const r of parsed.records) {
    if (!r || typeof r.id !== 'string' || !r.kind || !r.data) continue; // uszkodzony wpis w pliku
    const local = mem.get(r.id);
    if (!local || r.updated_at > local.updated_at) {
      const rec = { ...r, updated_at: Number(r.updated_at) || Date.now(), deleted: !!r.deleted, dirty: 1 };
      mem.set(rec.id, rec);
      recs.push(rec);
      n++;
    }
  }
  await putAll(recs);
  emit('remote');
  scheduleSync();
  return n;
}

// Ile miejsca zajmuje konto w chmurze: pliki w kubełku „media” (folder użytkownika) i wpisy w bazie.
export async function storageUsage() {
  if (!sb || !sync.user) return null;
  let bytes = 0, files = 0;
  const walk = async (prefix) => {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await sb.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
      if (error) throw error;
      for (const it of data || []) {
        if (it.id === null) await walk(`${prefix}/${it.name}`); // folder
        else { bytes += Number(it.metadata?.size) || 0; files++; }
      }
      if (!data || data.length < 1000) break;
    }
  };
  await walk(sync.user.id);
  const recordsBytes = new Blob([JSON.stringify([...mem.values()].map((r) => r.data))]).size;
  return { bytes, files, records: mem.size, recordsBytes };
}

// Język konta (user_metadata.lang) – z niego szablony maili Supabase wybierają polską albo angielską wersję
export async function setUserLang(lang) {
  if (!sb || !sync.user || !['pl', 'en'].includes(lang) || sync.user.user_metadata?.lang === lang) return;
  try { const { data } = await sb.auth.updateUser({ data: { lang } }); if (data?.user) sync.user = data.user; } catch { /* spróbujemy przy następnym logowaniu */ }
}

// Wywołanie funkcji w bazie (np. panel administratora)
export async function rpc(name, args = {}) {
  if (!sb) throw new Error('offline');
  const { data, error } = await sb.rpc(name, args);
  if (error) throw error;
  return data;
}
