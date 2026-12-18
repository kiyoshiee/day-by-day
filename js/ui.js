// Wspólne elementy interfejsu: ikony, okna (modal), komunikaty, zdjęcia.

import * as db from './db.js';
import { esc } from './util.js';
import { L, isPL } from './i18n.js';

const P = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  run: '<circle cx="14" cy="4.5" r="2"/><path d="M5 21l4-6 3 2 1-5 4 3h3M9 9l4-2 2 3"/>',
  bike: '<circle cx="5.5" cy="17" r="3.5"/><circle cx="18.5" cy="17" r="3.5"/><path d="M5.5 17l4-8h6l3 8M9.5 9L8 6H6M15.5 9l-3 8H5.5M14 5h2.5"/>',
  magic: '<rect x="4" y="3" width="11" height="15" rx="2" transform="rotate(-8 9.5 10.5)"/><path d="M15.5 5.5l3.3.9a2 2 0 0 1 1.4 2.4l-2.9 10.7a2 2 0 0 1-2.4 1.4l-4-1.1"/><path d="M9.6 8.2c-1.2 1.1-2.3 2-2 3.2.3 1 1.5 1 2.1.3l-.5 1.8h1.6l-.6-1.6c.8.4 1.9 0 1.9-1 0-1.2-1.3-1.8-2.5-2.7z"/>',
  cook: '<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6v-3zM2 11h20"/><path d="M9 7c0-1.5 1-1.5 1-3M14 7c0-1.5 1-1.5 1-3"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 12l3 3 5-6"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>',
  expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 18l6-6-6-6"/>',
  close: '<path d="M18 6L6 18M6 6l12 12"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  split: '<path d="M6 4v6a4 4 0 0 0 4 4h8M14 10l4 4-4 4M6 20v-2"/>',
  edit: '<path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
  camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4zM17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  sync: '<path d="M21 12a9 9 0 0 1-15.5 6.3L3 16M3 12a9 9 0 0 1 15.5-6.3L21 8M21 3v5h-5M3 21v-5h5"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  book: '<path d="M4 19.5V4.5A2.5 2.5 0 0 1 6.5 2H20v15H6.5A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/><path d="M8 7h8M8 11h6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2.5 4L17 12H5z" fill="currentColor"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.4 12h11.2L21 7H6.2"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  flame: '<path d="M12 3c.5 3 3 4.5 4.5 6.5A6.5 6.5 0 1 1 6 11c.6 1 1.5 1.5 2.5 1.5C8 9 10 6 12 3z"/>',
  act: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  lang: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  geo: '<path d="M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12z"/><rect x="9" y="7" width="6" height="5" rx="1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h12v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M16 13.5h2"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  scale: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M8.5 10a3.5 3.5 0 0 1 7 0z"/><path d="M12 10l1.2-1.6"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>',
  mountain: '<path d="M3 20l6.5-11 4 6.5L16 12l5 8z"/><path d="M9.5 9l1.8 3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  route: '<circle cx="6" cy="19" r="2"/><circle cx="18" cy="5" r="2"/><path d="M8 19h7.5a3.5 3.5 0 0 0 0-7h-7a3.5 3.5 0 0 1 0-7H16"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14a6.5 6.5 0 0 1 3.5 6"/>',
  bell: '<path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  map: '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  repeat: '<path d="M17 1l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 23l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  note: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>',
  pin: '<path d="M9 3h6l-1 6 3 3v2H7v-2l3-3zM12 14v7"/>',
};
export const icon = (name, size = 20) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
// Wyróżniony przycisk „Dziś” – skok do bieżącego dnia (Dziś, Muzyka, Migawki, Kalendarz)
// Przycisk zawsze zajmuje miejsce (gdy niepotrzebny – niewidoczny), żeby strzałki obok nie skakały
export const todayBtn = (href, hidden = false) => `<a class="btn sm today-jump${hidden ? ' is-hidden' : ''}" href="${href}" title="${L('Przejdź do dzisiaj', 'Go to today')}"${hidden ? ' aria-hidden="true" tabindex="-1"' : ''}><span>${L('Dziś', 'Today')}</span><span class="tj-arrow" aria-hidden="true">⇥</span></a>`;

// ---------- Komunikaty ----------
// Kilka komunikatów naraz układa się jeden nad drugim (najnowszy na dole), zamiast nachodzić na siebie;
// ten sam tekst nie dubluje się.
const toasts = [];
function layoutToasts() {
  let off = 0;
  for (let i = toasts.length - 1; i >= 0; i--) {
    const t = toasts[i];
    t.style.setProperty('--ty', `${-off}px`);
    off += t.offsetHeight + 8;
  }
}
function dropToast(el) {
  const i = toasts.indexOf(el);
  if (i >= 0) toasts.splice(i, 1);
  el.classList.remove('show');
  setTimeout(() => el.remove(), 300);
  layoutToasts();
}
export function toast(msg, ms = 2200) {
  toasts.filter((t) => t.textContent === String(msg)).forEach(dropToast);
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = msg;
  document.body.appendChild(el);
  toasts.push(el);
  layoutToasts();
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => dropToast(el), ms);
  // usunięcie z zewnątrz (np. komunikat postępu) też porządkuje stos
  const remove = el.remove.bind(el);
  el.remove = () => { const i = toasts.indexOf(el); if (i >= 0) { toasts.splice(i, 1); layoutToasts(); } remove(); };
  return el;
}
// Jednolite potwierdzenia po zapisie/usunięciu (z własnym tekstem albo domyślnym)
export const savedToast = (what) => toast(what || L('Zapisano', 'Saved'));
export const deletedToast = (what) => toast(what || L('Usunięto', 'Deleted'));

// ---------- Modal ----------
let modalCleanup = null;
// Gest/przycisk „wstecz” zamyka okno zamiast cofać stronę: przy otwarciu dokładamy wpis w historii
// (ten sam adres), a „wstecz” tylko go zdejmuje. Okno zamknięte krzyżykiem zdejmuje wpis samo.
window.addEventListener('popstate', (e) => { if (modalCleanup && !e.state?.modal) { modalCleanup(); modalCleanup = null; } });
let modalOpener = null; // element, który miał fokus przed otwarciem okna – po zamknięciu wraca na niego
export function openModal(html, { onMount, wide = false } = {}) {
  if (modalCleanup) { modalCleanup(true); modalCleanup = null; } // okno zamiast okna: wpis w historii zostaje
  else {
    modalOpener = document.activeElement;
    if (!history.state?.modal) history.pushState({ ...(history.state || {}), modal: true }, '');
  }
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">
    <button type="button" class="icon-btn modal-x" data-close aria-label="${L('Zamknij', 'Close')}" title="${L('Zamknij', 'Close')}">${icon('close')}</button>${html}</div>`;
  document.body.appendChild(wrap);
  document.body.classList.add('no-scroll');
  const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) closeModal(); };
  // Zamknięcie kliknięciem w tło tylko, gdy i naciśnięcie, i puszczenie było na tle
  // (zaznaczanie tekstu w polu z puszczeniem myszy poza oknem nie zamyka formularza).
  let downOnBg = false;
  wrap.addEventListener('pointerdown', (e) => { downOnBg = e.target === wrap; });
  wrap.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]') || (e.target === wrap && downOnBg)) closeModal();
    downOnBg = false;
  });
  document.addEventListener('keydown', onKey);
  modalCleanup = (replacing = false) => {
    document.removeEventListener('keydown', onKey); wrap.remove(); document.querySelectorAll('.tp-pop').forEach((n) => n.remove()); document.body.classList.remove('no-scroll');
    if (!replacing) {
      const o = modalOpener; modalOpener = null;
      // (bez pól tekstowych – na telefonie fokus w polu wysunąłby klawiaturę)
      if (o && o.isConnected && typeof o.focus === 'function' && o !== document.body && !o.matches?.('input, textarea, select')) { try { o.focus({ preventScroll: true }); } catch { /* brak */ } }
      document.dispatchEvent(new Event('dpd:modalclose'));
    }
  };
  requestAnimationFrame(() => wrap.classList.add('show'));
  const modal = wrap.querySelector('.modal');
  const h = modal.querySelector('h2, h3');
  if (h) { h.id ||= `mh-${Date.now().toString(36)}`; modal.setAttribute('aria-labelledby', h.id); }
  hydrateImages(modal);
  onMount?.(modal);
  const first = modal.querySelector('input:not([type=hidden]):not([type=file]), textarea, select');
  if (first && window.matchMedia('(min-width: 820px)').matches) first.focus();
  else if (!modal.contains(document.activeElement)) { try { modal.focus({ preventScroll: true }); } catch { /* brak */ } }
  return modal;
}
export function closeModal() {
  if (!modalCleanup) return;
  modalCleanup(); modalCleanup = null;
  // Zdejmij wpis okna z historii – ale dopiero po chwili i tylko gdy nie otwarto kolejnego okna
  // ani nie przechodzimy na inną stronę (inaczej „wstecz” cofnęłoby tę zmianę).
  const href = location.href;
  setTimeout(() => { if (!modalCleanup && history.state?.modal && location.href === href) history.back(); }, 0);
}

export function confirmBox(text) { return window.confirm(text); }

// Gwiazdki w formularzach
export function bindStars(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action="set-stars"]');
    if (!b) return;
    const name = b.dataset.name;
    const r = b.getBoundingClientRect();
    const leftHalf = e.clientX && e.clientX - r.left < r.width / 2;
    const v = Number(b.dataset.value) - (leftHalf ? 0.5 : 0);
    const input = root.querySelector(`input[name="${name}"]`);
    const nv = Number(input.value) === v ? 0 : v;
    input.value = nv;
    root.querySelectorAll(`[data-action="set-stars"][data-name="${name}"]`).forEach((s) => {
      const i = Number(s.dataset.value);
      s.classList.toggle('on', nv >= i);
      s.classList.toggle('half', nv < i && nv >= i - 0.5);
    });
    const numEl = root.querySelector(`[data-stars-num="${name}"]`);
    if (numEl) numEl.textContent = nv ? (isPL() ? String(nv).replace('.', ',') : String(nv)) : '';
  });
}

// Wybór "pigułek" (radio jako przyciski)
export function bindPills(root) {
  root.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pill]');
    if (!b) return;
    const name = b.dataset.pill;
    const input = root.querySelector(`input[name="${name}"]`);
    const same = input.value === b.dataset.value;
    input.value = same && b.closest('[data-toggleable]') ? '' : b.dataset.value;
    root.querySelectorAll(`[data-pill="${name}"]`).forEach((p) => p.classList.toggle('on', p.dataset.value === input.value));
  });
}
export const pills = (name, options, value, { toggleable = true } = {}) =>
  `<div class="pills"${toggleable ? ' data-toggleable' : ''}><input type="hidden" name="${name}" value="${esc(value ?? '')}">${Object.entries(options)
    .map(([v, l]) => `<button type="button" class="pill${String(value) === v ? ' on' : ''}" data-pill="${name}" data-value="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

export const formData = (form) => Object.fromEntries(new FormData(form).entries());

// ---------- Zdjęcia ----------
// <img data-blob="ścieżka"> -> ładuje z lokalnej bazy / Supabase, leniwie.
const io = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
  for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); loadImg(en.target); }
}, { rootMargin: '300px' }) : null;

async function loadImg(img) {
  let url = null;
  try { url = await db.getBlobUrl(img.dataset.blob); } catch { /* brak sieci / błąd bazy – pokażemy brak zdjęcia */ }
  if (url) { img.src = url; img.classList.add('loaded'); }
  else img.classList.add('missing');
}
export function hydrateImages(root) {
  root.querySelectorAll('img[data-blob]:not([src])').forEach((img) => (io ? io.observe(img) : loadImg(img)));
}

// Zmniejsza zdjęcie (max bok, JPEG) – oszczędza miejsce w chmurze.
export async function compressImage(file, maxSide = 1600, quality = 0.82) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { bmp = await new Promise((res, rej) => { const i = new Image(), u = URL.createObjectURL(file); i.onload = () => { URL.revokeObjectURL(u); res(i); }; i.onerror = () => { URL.revokeObjectURL(u); rej(new Error(L('Nie da się odczytać zdjęcia (format HEIC?)', 'Cannot read this photo (HEIC format?)'))); }; i.src = u; }); }
  const w = bmp.width, h = bmp.height, s = Math.min(1, maxSide / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * s); c.height = Math.round(h * s);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  // limit pliku to 1 MB – przy bardzo szczegółowych zdjęciach obniżamy jakość, aż się zmieści
  let q = quality, blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q));
  while (blob && blob.size > 900 * 1024 && q > 0.45) { q -= 0.1; blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', q)); }
  return blob;
}

export function downloadText(filename, text, type = 'text/markdown') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// Szybka podpowiedź dla elementów z atrybutem data-tip (np. kratki mapy roku).
const tip = document.createElement('div');
tip.className = 'tip';
document.addEventListener('mouseover', (e) => {
  const t = e.target.closest?.('[data-tip]');
  if (!t) { tip.remove(); return; }
  tip.textContent = t.dataset.tip;
  if (!tip.isConnected) document.body.appendChild(tip);
  const r = t.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - tip.offsetWidth - 8, Math.max(8, r.left + r.width / 2 - tip.offsetWidth / 2))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 6}px`;
});
document.addEventListener('scroll', () => tip.remove(), true);

// Wybór roku: "Wszystkie" + lata z danymi (najnowsze pierwsze). sel: 'all' albo 'RRRR'.
export function pickYear(p, dates) {
  const cur = new Date().getFullYear().toString();
  const years = [...new Set([cur, ...dates.map((d) => d.slice(0, 4))])].sort().reverse();
  const sel = p.y === 'all' ? 'all' : years.includes(p.y) ? p.y : cur;
  return { years, sel, inSel: (d) => sel === 'all' || (d || '').startsWith(sel) };
}
export const yearChips = (route, years, sel, extra = {}) => {
  const href = (y) => `#/${route}?${new URLSearchParams(Object.entries({ ...extra, y }).filter(([, v]) => v))}`;
  return `<div class="chips year-sel"><a class="chip${sel === 'all' ? ' on' : ''}" href="${href('all')}">${L('Wszystkie lata', 'All years')}</a>${years.map((y) => `<a class="chip${sel === y ? ' on' : ''}" href="${href(y)}">${y}</a>`).join('')}</div>`;
};

export const emptyState = (text, action = '') => `<div class="empty"><p>${text}</p>${action}</div>`;

// ---------- Sortowanie tabel po kliknięciu w nagłówek ----------
// Nagłówek: <th data-sort="klucz" data-type="num|text">, wiersz: data-s-klucz="wartość".
// Klik w tę samą kolumnę odwraca kierunek; wybór zapamiętujemy (localStorage). Przy stronicowaniu
// (wiersze z atrybutem hidden) liczba widocznych wierszy zostaje ta sama.
export const sortTh = (key, label, type = 'text', cls = '') => `<th data-sort="${key}" data-type="${type}"${cls ? ` class="${cls}"` : ''} tabindex="0" aria-sort="none"><span class="th-sort">${label}<i aria-hidden="true"></i></span></th>`;
export function sortableTable(table, { store, key = null, dir = 'desc' } = {}) {
  if (!table) return;
  let st = { key, dir };
  try { st = { ...st, ...JSON.parse(localStorage.getItem(store) || '{}') }; } catch { /* brak */ }
  const ths = [...table.querySelectorAll('th[data-sort]')];
  if (!ths.some((th) => th.dataset.sort === st.key)) st.key = key;
  const apply = () => {
    const th = ths.find((x) => x.dataset.sort === st.key); if (!th) return;
    const tb = table.tBodies[0], rows = [...tb.rows], shown = rows.filter((r) => !r.hidden).length;
    const num = th.dataset.type === 'num', k = `s${st.key[0].toUpperCase()}${st.key.slice(1)}`;
    const val = (r) => (num ? Number(r.dataset[k]) || 0 : String(r.dataset[k] || ''));
    rows.sort((a, b) => { const x = val(a), y = val(b); const c = num ? x - y : x.localeCompare(y, undefined, { sensitivity: 'base' }); return st.dir === 'asc' ? c : -c; });
    rows.forEach((r, i) => { tb.appendChild(r); if (shown < rows.length) r.hidden = i >= shown; });
    ths.forEach((x) => { const on = x === th; x.classList.toggle('sorted', on); x.setAttribute('aria-sort', on ? (st.dir === 'asc' ? 'ascending' : 'descending') : 'none'); x.querySelector('i').textContent = on ? (st.dir === 'asc' ? '↑' : '↓') : ''; });
  };
  const click = (th) => {
    if (st.key === th.dataset.sort) st.dir = st.dir === 'asc' ? 'desc' : 'asc';
    else { st.key = th.dataset.sort; st.dir = th.dataset.type === 'text' ? 'asc' : 'desc'; }
    try { localStorage.setItem(store, JSON.stringify(st)); } catch { /* brak */ }
    apply();
  };
  ths.forEach((th) => {
    th.addEventListener('click', () => click(th));
    th.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); click(th); } });
  });
  apply();
}
