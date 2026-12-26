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

export async function open() {
  idb = await new Promise((res, rej) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      // Baza powstaje od zera, także gdy przeglądarka skasowała uszkodzoną. Zapamiętane miejsce pobierania jest wtedy
      // nieaktualne: bez tego przyszłyby tylko nowe zmiany, a domyślne ustawienia mogłyby nadpisać te w chmurze.
      Object.keys(localStorage).filter((k) => k.startsWith('dpd.pull.')).forEach((k) => localStorage.removeItem(k));
      db.createObjectStore('records', { keyPath: 'id' });
      db.createObjectStore('blobs');
      db.createObjectStore('queue');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const all = await req(store('records').getAll());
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
  await req(store('records', 'readwrite').put(rec));
}

export async function save(kind, data, id = null) {
  const rec = {
    id: id || `${kind}:${uid()}`,
    kind,
    date: data.date || null,
    data,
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
  const tx = idb.transaction('records', 'readwrite');
  const st = tx.objectStore('records');
  const now = Date.now();
  for (const { kind, data, id } of items) {
    const rec = { id: id || `${kind}:${uid()}`, kind, date: data.date || null, data, updated_at: now, deleted: false, dirty: 1 };
    mem.set(rec.id, rec);
    st.put(rec);
  }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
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
  await req(store('blobs', 'readwrite').put(blob, path));
  await req(store('queue', 'readwrite').put('up', path));
  const old = blobUrls.get(path);
  if (old) { URL.revokeObjectURL(old); blobUrls.delete(path); }
  scheduleSync();
}

export async function deleteBlob(path) {
  await req(store('blobs', 'readwrite').delete(path));
  await req(store('queue', 'readwrite').put('del', path));
  const old = blobUrls.get(path);
  if (old) { URL.revokeObjectURL(old); blobUrls.delete(path); }
  scheduleSync();
}

export async function hasLocalBlob(path) {
  return !!(await req(store('blobs').getKey(path)));
}

const downloading = new Map();
export async function getBlobUrl(path) {
  if (blobUrls.has(path)) return blobUrls.get(path);
  let blob = await req(store('blobs').get(path));
  if (!blob && sb && sync.user) {
    if (!downloading.has(path)) {
      downloading.set(path, (async () => {
        const { data, error } = await sb.storage.from(BUCKET).download(`${sync.user.id}/${path}`);
        if (error || !data) return null;
        await req(store('blobs', 'readwrite').put(data, path));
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
  for (const name of ['records', 'blobs', 'queue']) await req(store(name, 'readwrite').clear());
  mem.clear();
  blobUrls.forEach((u) => URL.revokeObjectURL(u)); blobUrls.clear();
  Object.keys(localStorage).filter((k) => k.startsWith('dpd.pull.') || k.startsWith('dpd.gcal') || k === 'dpd.gtoken' || k === OWNER_KEY).forEach((k) => localStorage.removeItem(k));
  emit('local');
}

// ---------- Ustawienia startowe dla nowych osób ----------
// Właściciel publikuje swój układ (nawyki, moduły, kolejność zakładek) w tabeli app_defaults.
// Każdy, kto nie ma jeszcze własnych ustawień, startuje od tego układu.
const TPL_KEY = 'dpd.template';
export const TEMPLATE_KEYS = ['modules', 'habits', 'names', 'order', 'v']; // bez motywu i języka: nowa osoba dostaje systemowy motyw i język przeglądarki
// Wersja szablonu: starsze zapisy w app_defaults (z testowymi nawykami, sprzed v201) są pomijane w settings()
export const TEMPLATE_V = 1;
export function template() { try { return JSON.parse(localStorage.getItem(TPL_KEY)) || null; } catch { return null; } }
async function loadTemplate() {
  try {
    const { data, error } = await sb.from('app_defaults').select('data').eq('id', 'settings').maybeSingle();
    if (error || !data?.data) return;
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
    const tx = idb.transaction('records', 'readwrite');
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
        mem.set(rec.id, rec); tx.objectStore('records').put(rec);
        continue;
      }
      const newer = !local || !local.dirty || firstSync || Number(row.updated_at) > local.updated_at;
      if (newer) {
        const rec = { id: row.id, kind: row.kind, date: row.date, data: row.data, updated_at: Number(row.updated_at), deleted: row.deleted, dirty: 0 };
        if (!local || local.updated_at !== rec.updated_at) pulled++;
        mem.set(rec.id, rec);
        tx.objectStore('records').put(rec);
      }
    }
    await new Promise((res) => { tx.oncomplete = res; tx.onerror = res; });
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
      const tx = idb.transaction('records', 'readwrite');
      for (const r of chunk) {
        const cur = mem.get(r.id);
        if (cur && cur.updated_at === r.updated_at) { cur.dirty = 0; tx.objectStore('records').put(cur); }
      }
      await new Promise((res) => { tx.oncomplete = res; tx.onerror = res; });
    }

    // 2. Pliki w kolejce
    const keys = await req(store('queue').getAllKeys());
    sync.pending = keys.length;
    for (const path of keys) {
      const op = await req(store('queue').get(path));
      const remotePath = `${userId}/${path}`;
      if (op === 'up') {
        const blob = await req(store('blobs').get(path));
        if (blob) {
          const { error } = await sb.storage.from(BUCKET).upload(remotePath, blob, { upsert: true, contentType: blob.type || 'image/jpeg' });
          if (error) throw error;
        }
      } else if (op === 'del') {
        await sb.storage.from(BUCKET).remove([remotePath]);
      }
      // usuń z kolejki tylko jeśli w międzyczasie nic się nie zmieniło
      if ((await req(store('queue').get(path))) === op) await req(store('queue', 'readwrite').delete(path));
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
  if (!idb) return;
  const all = await req(store('records').getAll());
  let changed = 0;
  for (const r of all) {
    const cur = mem.get(r.id);
    // własny, jeszcze niezapisany w bazie nowszy zapis (writeLocal w toku) – nie cofamy go do starszej wersji
    if (cur && cur.dirty && cur.updated_at > r.updated_at) continue;
    if (!cur || cur.updated_at !== r.updated_at || cur.dirty !== r.dirty) { mem.set(r.id, r); changed++; }
  }
  if (changed) emit('remote');
}
if (channel) channel.onmessage = () => reloadLocal();
listeners.add((src) => { if (src === 'local') notifyTabs(); });

window.addEventListener('online', () => syncNow());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reloadLocal().then(() => syncNow()); });
setInterval(() => syncNow(), 60_000);

// ---------- Kopia zapasowa ----------
export function exportJSON() {
  return JSON.stringify({ app: 'dzien-po-dniu', version: 1, exported: new Date().toISOString(), records: allRecords().map(({ dirty, ...r }) => r) }, null, 1);
}

export async function importJSON(text) {
  const parsed = JSON.parse(text);
  if (!Array.isArray(parsed.records)) throw new Error(L('To nie jest plik kopii z tej aplikacji', 'This is not a backup file from this app'));
  const tx = idb.transaction('records', 'readwrite');
  let n = 0;
  for (const r of parsed.records) {
    if (!r || typeof r.id !== 'string' || !r.kind || !r.data) continue; // uszkodzony wpis w pliku
    const local = mem.get(r.id);
    if (!local || r.updated_at > local.updated_at) {
      const rec = { ...r, updated_at: Number(r.updated_at) || Date.now(), deleted: !!r.deleted, dirty: 1 };
      mem.set(rec.id, rec);
      tx.objectStore('records').put(rec);
      n++;
    }
  }
  await new Promise((res, rej) => { tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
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
