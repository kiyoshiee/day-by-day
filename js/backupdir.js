// Folder na kopie zapasowe (Chrome/Edge na komputerze – File System Access API).
// Uchwyt folderu trzymamy w osobnej, małej bazie IndexedDB (nie w bazie danych aplikacji).
// Przeglądarka pamięta zgodę na zapis między wizytami tylko, jeśli użytkownik wybrał „Zezwalaj przy każdej wizycie”;
// w przeciwnym razie trzeba kliknąć „Zapisz kopię” (zgoda wymaga kliknięcia).

const DB = 'dpd-files', STORE = 'h', KEY = 'backupDir';

export const supported = () => typeof window.showDirectoryPicker === 'function';

function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const d = await idb();
  return new Promise((res, rej) => {
    const t = d.transaction(STORE, mode), st = t.objectStore(STORE);
    const r = fn(st);
    t.oncomplete = () => { d.close(); res(r?.result); };
    t.onerror = () => { d.close(); rej(t.error); };
  });
}

export async function getDir() {
  if (!supported()) return null;
  try { return (await tx('readonly', (s) => s.get(KEY))) || null; } catch { return null; }
}
export async function pickDir() {
  const h = await window.showDirectoryPicker({ id: 'dpd-backup', mode: 'readwrite' });
  await tx('readwrite', (s) => s.put(h, KEY));
  return h;
}
export async function forgetDir() {
  try { await tx('readwrite', (s) => s.delete(KEY)); } catch { /* brak */ }
}

// 'granted' | 'prompt' | 'denied'
export async function permission(h, ask = false) {
  const o = { mode: 'readwrite' };
  try {
    let p = await h.queryPermission(o);
    if (p !== 'granted' && ask) p = await h.requestPermission(o);
    return p;
  } catch { return 'denied'; }
}

export async function writeBackup(h, name, text) {
  const f = await h.getFileHandle(name, { create: true });
  const w = await f.createWritable();
  await w.write(new Blob([text], { type: 'application/json' }));
  await w.close();
}
