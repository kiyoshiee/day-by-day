// Ludzie: urodziny (z odliczaniem i wiekiem), ostatni kontakt („17 dni temu”, z celem „co ile dni”), pomysły na prezent.
// Rekordy: person:<id> -> { name, bday: 'RRRR-MM-DD' | '--MM-DD' (bez roku), every (dni, opcjonalnie), last (data), gifts: [{ t, done }], note }
import * as db from '../db.js';
import * as M from '../model.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, parseISO, esc, num, fmtDate } from '../util.js';
import { L, plural } from '../i18n.js';

const people = () => db.list('person').map((r) => ({ id: r.id, ...r.data })).filter((x) => x.name);
const md = (b) => (b ? b.slice(-5) : null); // MM-DD
const hasYear = (b) => /^\d{4}-/.test(b || '');
const diff = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
// najbliższe urodziny od dnia t (29.02 w zwykłym roku = 28.02)
export function nextBday(b, t = today()) {
  if (!b) return null;
  const [mm, dd] = md(b).split('-').map(Number);
  for (const y of [Number(t.slice(0, 4)), Number(t.slice(0, 4)) + 1]) {
    const last = new Date(y, mm, 0).getDate();
    const d = `${y}-${String(mm).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
    if (d >= t) return d;
  }
  return null;
}
const ageOn = (b, d) => (hasYear(b) ? Number(d.slice(0, 4)) - Number(b.slice(0, 4)) : null);
const daysTxt = (n) => (n === 0 ? L('dziś', 'today') : n === 1 ? L('jutro', 'tomorrow') : L(`za ${n} ${plural(n, 'dzień', 'dni', 'dni')}`, `in ${n} days`));
const agoTxt = (n) => (n === 0 ? L('dziś', 'today') : n === 1 ? L('wczoraj', 'yesterday') : L(`${n} ${plural(n, 'dzień', 'dni', 'dni')} temu`, `${n} days ago`));
const initials = (n) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
const COLORS = ['#f472b6', '#60a5fa', '#34d399', '#fbbf24', '#a78bfa', '#f87171', '#22d3ee', '#fb923c'];
const colorOf = (s) => COLORS[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % COLORS.length];

function info(x, t = today()) {
  const nb = nextBday(x.bday, t), inD = nb ? diff(t, nb) : null;
  const since = x.last ? diff(x.last, t) : null;
  const due = x.every && (since === null || since >= Number(x.every));
  return { nb, inD, since, due, age: nb ? ageOn(x.bday, nb) : null };
}

// Dziś: urodziny w ciągu 3 dni
export function birthdaysHtml(d = today()) {
  if (d !== today() || !M.moduleOn('ludzie')) return '';
  const soon = people().map((x) => ({ x, ...info(x, d) })).filter((p) => p.inD !== null && p.inD <= 3).sort((a, b) => a.inD - b.inD);
  if (!soon.length) return '';
  return `<a class="subs-due bday-due" href="#/ludzie">${ico('cake')}<span>${soon.map((p) => `<b>${esc(p.x.name)}</b>${p.age ? ` (${p.age})` : ''} · ${daysTxt(p.inD)}`).join('<span class="sep">·</span>')}</span></a>`;
}

export function render(p) {
  const t = today(), list = people().map((x) => ({ x, ...info(x, t) }));
  const q = (p.q || '').toLowerCase();
  const shown = q ? list.filter((r) => r.x.name.toLowerCase().includes(q)) : list;
  const upcoming = list.filter((r) => r.inD !== null && r.inD <= 60).sort((a, b) => a.inD - b.inD);
  const gifted = list.filter((r) => (r.x.gifts || []).some((g) => !g.done)).sort((a, b) => (a.inD ?? 999) - (b.inD ?? 999));
  const sorted = [...shown].sort((a, b) => a.x.name.localeCompare(b.x.name, 'pl'));
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Bliscy', 'Close ones')}</p><h1>${esc(M.pageTitle('ludzie', L('Ludzie', 'People')))}</h1></div>
    <div class="head-actions"><button class="btn" data-action="new">${icon('plus', 18)} ${L('Dodaj osobę', 'Add person')}</button></div></header>`;
  if (!list.length) return `${head}<div class="card">${emptyState(L('Dodaj bliskich, a zobaczysz, kto ma niedługo urodziny. Zapiszesz też pomysły na prezent.', 'Add the people close to you and see whose birthday is coming up. You can save gift ideas too.'))}</div>`;
  const row = (r) => `<li class="pp-row${r.due ? ' due' : ''}"><button class="pp-main" data-action="edit" data-id="${r.x.id}">
      <span class="pp-av" style="--c:${colorOf(r.x.name)}">${esc(initials(r.x.name))}</span>
      <span class="pp-txt"><b>${esc(r.x.name)}</b><small>${[
        r.nb ? `${ico('cake')} ${fmtDate(r.nb, false)}${r.inD <= 60 ? ` · ${daysTxt(r.inD)}` : ''}${r.age ? ` · ${L(`kończy ${r.age}`, `turns ${r.age}`)}` : ''}` : '',
        (r.x.gifts || []).filter((g) => !g.done).length ? `${ico('gift')} ${(r.x.gifts || []).filter((g) => !g.done).length}` : '',
      ].filter(Boolean).join(' · ')}</small></span></button></li>`;
  return `${head}
  <div class="grid-2 pp-top">
    <section class="card"><h3>${ico('cake')} ${L('Najbliższe urodziny', 'Upcoming birthdays')}</h3>
      ${upcoming.length ? `<ul class="pp-list">${upcoming.slice(0, 6).map(row).join('')}</ul>` : `<p class="muted small">${L('Nikt w ciągu 60 dni.', 'Nobody in the next 60 days.')}</p>`}</section>
    <section class="card"><h3>${ico('gift')} ${L('Pomysły na prezent', 'Gift ideas')}</h3>
      ${gifted.length ? `<ul class="pp-gifts">${gifted.map((r) => `<li><button data-action="edit" data-id="${r.x.id}"><b>${esc(r.x.name)}</b><span>${r.x.gifts.filter((g) => !g.done).map((g) => esc(g.t)).join(' · ')}</span></button></li>`).join('')}</ul>` : `<p class="muted small">${L('Wpisz pomysł przy osobie – przyda się przed urodzinami.', 'Add an idea to a person – handy before birthdays.')}</p>`}</section>
  </div>
  <section class="card"><div class="row-between"><h3>${L('Wszyscy', 'Everyone')} <span class="muted">${list.length}</span></h3>
    ${list.length > 8 ? `<input class="pp-search" type="search" data-q value="${esc(p.q || '')}" placeholder="${L('Szukaj…', 'Search…')}">` : ''}</div>
    <ul class="pp-list">${sorted.map(row).join('')}</ul></section>`;
}

function form(x = {}, ctx) {
  const by = x.bday || '', y = hasYear(by) ? by.slice(0, 4) : '';
  const gifts = x.gifts || [];
  openModal(`<h2>${x.id ? esc(x.name) : L('Nowa osoba', 'New person')}</h2><form class="form">
    <label>${L('Imię / nazwa', 'Name')}<input name="name" required value="${esc(x.name || '')}" placeholder="${L('np. Mama, Zbyszko', 'e.g. Mum, Uncle Bob')}"></label>
    <div class="row2"><label>${L('Urodziny (dzień i miesiąc)', 'Birthday (day and month)')}<input type="date" name="bd" value="${by ? `${y || '2000'}-${by.slice(-5)}` : ''}"></label>
      <label>${L('Rok urodzenia (opcjonalnie)', 'Birth year (optional)')}<input name="by" inputmode="numeric" value="${esc(y)}" placeholder="${L('np. 1965', 'e.g. 1965')}"></label></div>
    <label>${L('Pomysły na prezent (jeden w linii)', 'Gift ideas (one per line)')}<textarea name="gifts" rows="3" placeholder="${L('np. książka o gotowaniu', 'e.g. a cookbook')}">${esc(gifts.filter((g) => !g.done).map((g) => g.t).join('\n'))}</textarea></label>
    ${gifts.some((g) => g.done) ? `<p class="muted small">${L('Już dane', 'Already given')}: ${esc(gifts.filter((g) => g.done).map((g) => g.t).join(', '))}</p>` : ''}
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. rozmiar, ulubione rzeczy', 'e.g. size, favourite things')}"></label>
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f), yr = /^\d{4}$/.test(d.by.trim()) ? d.by.trim() : '';
        const bday = d.bd ? (yr ? `${yr}-${d.bd.slice(5)}` : `--${d.bd.slice(5)}`) : '';
        const lines = d.gifts.split('\n').map((s) => s.trim()).filter(Boolean);
        const giftsNew = [...lines.map((t) => ({ t, done: false })), ...gifts.filter((g) => g.done)];
        await db.save('person', { ...(x.id ? db.get(x.id)?.data : {}), name: d.name.trim(), bday, gifts: giftsNew, note: d.note.trim() }, x.id || null);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć tę osobę?', 'Delete this person?'))) { await db.remove(x.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

export function mount(el, p, ctx) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action]'); if (!b) return;
    const a = b.dataset.action;
    if (a === 'new') form({}, ctx);
    else if (a === 'edit') { const r = db.get(b.dataset.id); if (r) form({ id: r.id, ...r.data }, ctx); }
    else if (a === 'touch') { const r = db.get(b.dataset.id); if (!r) return; await db.save('person', { ...r.data, last: today() }, r.id); toast(L(`Kontakt z ${r.data.name} zapisany`, `Contact with ${r.data.name} logged`)); ctx.rerender(); }
  });
  el.querySelector('[data-q]')?.addEventListener('input', (e) => { const v = e.target.value; history.replaceState(null, '', `#/ludzie${v ? `?q=${encodeURIComponent(v)}` : ''}`); ctx.rerender(); const i = document.querySelector('#view [data-q]'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } });
}
