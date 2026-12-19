// Własny kalendarzyk zamiast systemowego dla każdego <input type="date"> w aplikacji (w stylu wyboru godziny).
// Pole zostaje zwykłym input[type=date] (wartość RRRR-MM-DD, min/max, zdarzenia input/change), podmieniamy tylko okienko.
// Wyłączenie dla pojedynczego pola: atrybut data-native.
import { MONTHS, DOW_SHORT, today, addDays } from './util.js';
import { L } from './i18n.js';

let pop = null, target = null, openedAt = 0;
const pad = (n) => String(n).padStart(2, '0');
const isoOf = (y, m, d) => `${y}-${pad(m + 1)}-${pad(d)}`;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

function close() { pop?.remove(); pop = null; target = null; }

function set(input, v) {
  input.value = v;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

function draw(y, m) {
  const input = target, v = input.value, t = today(), min = input.min || '', max = input.max || '';
  const first = new Date(y, m, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m + 1, 0).getDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push('<span></span>');
  for (let d = 1; d <= days; d++) {
    const iso = isoOf(y, m, d), off = (min && iso < min) || (max && iso > max);
    cells.push(`<button type="button" data-d="${iso}" class="${iso === v ? 'on' : ''}${iso === t ? ' today' : ''}"${off ? ' disabled' : ''}>${d}</button>`);
  }
  const prevOk = !min || isoOf(y, m, 1) > min, nextOk = !max || isoOf(y, m, days) < max;
  const tOk = (!min || t >= min) && (!max || t <= max);
  pop.innerHTML = `<div class="dp-head"><button type="button" class="dp-nav" data-m="-1"${prevOk ? '' : ' disabled'} aria-label="${L('Poprzedni miesiąc', 'Previous month')}">‹</button>
    <b>${cap(MONTHS[m])} ${y}</b><button type="button" class="dp-nav" data-m="1"${nextOk ? '' : ' disabled'} aria-label="${L('Następny miesiąc', 'Next month')}">›</button></div>
    <div class="dp-dow">${DOW_SHORT.map((x) => `<span>${x}</span>`).join('')}</div>
    <div class="dp-grid">${cells.join('')}</div>
    <div class="tp-foot">${input.required ? '<span></span>' : `<button type="button" class="link-btn small" data-clear>${L('Wyczyść', 'Clear')}</button>`}
      <span class="dp-quick">${tOk ? `<button type="button" class="link-btn small" data-d="${t}">${L('Dziś', 'Today')}</button>` : ''}${(!max || addDays(t, 1) <= max) && (!min || addDays(t, 1) >= min) ? `<button type="button" class="link-btn small" data-d="${addDays(t, 1)}">${L('Jutro', 'Tomorrow')}</button>` : ''}</span></div>`;
  pop.dataset.y = y; pop.dataset.m = m;
}

function place(anchor) {
  const r = anchor.getBoundingClientRect(), w = pop.offsetWidth, h = pop.offsetHeight;
  let left = Math.min(Math.max(8, r.left), innerWidth - w - 8), top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  pop.style.left = `${left}px`; pop.style.top = `${top}px`;
}

function open(input) {
  close();
  target = input; openedAt = Date.now();
  pop = document.createElement('div'); pop.className = 'tp-pop dp-pop';
  const base = input.value || (input.max && input.max < today() ? input.max : input.min && input.min > today() ? input.min : today());
  document.body.appendChild(pop);
  draw(Number(base.slice(0, 4)), Number(base.slice(5, 7)) - 1);
  // pole bywa schowane (np. ikonka kalendarza na „Dziś”) – wtedy kotwiczymy przy rodzicu
  const r = input.getBoundingClientRect();
  place(r.width > 8 && r.height > 8 ? input : input.parentElement || input);
  pop.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.m) { let y = Number(pop.dataset.y), m = Number(pop.dataset.m) + Number(b.dataset.m); if (m < 0) { m = 11; y--; } if (m > 11) { m = 0; y++; } draw(y, m); return; }
    const inp = target;
    if ('clear' in b.dataset) { close(); set(inp, ''); return; }
    if (b.dataset.d) { close(); set(inp, b.dataset.d); }
  });
}

const isDate = (el) => el instanceof HTMLInputElement && el.type === 'date' && !el.disabled && !el.readOnly && !('native' in el.dataset);

// Puste pole daty jest wyciszone w CSS. Znacznik ustawiamy przy każdej zmianie wartości – także z kodu (input.value = …),
// bo atrybut value zmieniłby wartość domyślną formularza.
const mark = (el) => { const v = !!el.value; el.toggleAttribute('data-filled', v); el.toggleAttribute('data-empty', !v); };
if (!window.__dp) {
  window.__dp = true;
  const vd = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(HTMLInputElement.prototype, 'value', { ...vd, set(x) { vd.set.call(this, x); if (this.type === 'date') mark(this); } });
  // kliknięcie w pole (albo w jego etykietę) – zamiast systemowego okienka nasze
  document.addEventListener('click', (e) => {
    const el = e.target;
    if (isDate(el)) { e.preventDefault(); if (target === el && pop?.isConnected) { if (Date.now() - openedAt > 400) close(); } else open(el); return; } // fokus z dotyku mógł już otworzyć
    if (pop && !pop.contains(el)) close();
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && pop) { e.stopPropagation(); close(); }
    else if (isDate(e.target) && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(e.target); }
  }, true);
  // wpisywanie daty z klawiatury: atrybut value nadąża za wartością
  document.addEventListener('input', (e) => { if (isDate(e.target)) mark(e.target); }, true);
  addEventListener('hashchange', close);
  let lastW = innerWidth; // na telefonie pasek adresu zmienia tylko wysokość – wtedy nie zamykamy
  addEventListener('resize', () => { if (innerWidth !== lastW) { lastW = innerWidth; close(); } });
  // dotyk (iOS otwiera systemowy wybór już przy fokusie): bez fokusu na polu, a gdyby jednak – zdejmujemy go
  document.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse' && isDate(e.target)) e.preventDefault(); }, true);
  document.addEventListener('focusin', (e) => { if (isDate(e.target) && matchMedia('(pointer: coarse)').matches) { e.target.blur(); if (!pop) open(e.target); } }, true);
  // kod, który sam woła showPicker(), też dostaje nasz kalendarzyk
  const native = HTMLInputElement.prototype.showPicker;
  if (native) HTMLInputElement.prototype.showPicker = function () { return isDate(this) ? open(this) : native.call(this); };
}
