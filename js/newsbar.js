// Pasek o nowościach nad stroną: najwyżej raz dziennie, wieczorem w dniu zmian (albo później, gdy ktoś wtedy nie zajrzał).
// Po zamknięciu nie wraca, także na innych urządzeniach tego konta. Właściciel może go wyłączyć danemu kontu w Adminie.
import * as db from './db.js';
import { NEWS } from './news.js';
import { settings } from './model.js';
import { icon } from './ui.js';
import { esc } from './util.js';
import { L } from './i18n.js';

const KEY = 'dpd.newsSeen', HOUR = 20;
const local = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
let asked = null; // { uid, off } – wyłącznik konta, sprawdzany raz na uruchomienie i tylko gdy jest co pokazać

function due() {
  const n = NEWS[0], seen = settings().newsSeen || '';
  if (!n?.t || n.d <= local() || n.d <= seen || Date.now() < new Date(`${n.d}T${HOUR}:00`).getTime()) return false;
  // nowa osoba zaczyna już z tymi zmianami: pasek jest dla tych, którzy mają starsze wpisy
  return db.allRecords().some((r) => r.date && r.date < n.d);
}
async function isOff() {
  const uid = db.sync.user?.id;
  if (!uid) return false;
  if (asked?.uid !== uid) asked = { uid, off: db.rpc('news_off').then((v) => v === true).catch(() => false) };
  return asked.off;
}
function markSeen() {
  const d = NEWS[0].d;
  try { localStorage.setItem(KEY, d); } catch { /* brak localStorage */ }
  if (db.get('settings')) db.saveSettings({ ...settings(), newsSeen: d });
  newsBar();
}

export async function newsBar() {
  const box = document.querySelector('.news-bar');
  if (!due() || await isOff() || !due()) { document.querySelector('.news-bar')?.remove(); return; }
  const html = `<span class="news-ic">${icon('gift', 18)}</span><p><b>${L('Co nowego:', 'What’s new:')}</b> ${esc(L(...NEWS[0].t))} <a href="#/ustawienia?s=o&nowe=1">${L('Zobacz więcej', 'See more')}</a></p>
    <button type="button" class="icon-btn" aria-label="${L('Zamknij', 'Close')}" title="${L('Zamknij', 'Close')}">${icon('close', 18)}</button>`;
  const el = document.querySelector('.news-bar') || box || document.createElement('aside');
  if (el.dataset.html === html) return;
  el.className = 'news-bar'; el.dataset.html = html; el.innerHTML = html;
  el.querySelector('a').onclick = markSeen;
  el.querySelector('button').onclick = markSeen;
  if (!el.isConnected) document.getElementById('view').before(el);
}
