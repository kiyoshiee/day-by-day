// Widok "Kuchnia": dziennik gotowania (zdjęcia, oceny co pół gwiazdki, werdykt)
// + książka przepisów z importem/eksportem w Markdown (np. z czatu).

import * as db from '../db.js';
import * as M from '../model.js';
import { pageTitle } from '../model.js';
import { addItems } from './shopping.js';
import { stars } from '../charts.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills, bindStars, compressImage, hydrateImages, emptyState, downloadText } from '../ui.js';
import { today, fmtDate, esc, itemTitle, num, uid, sum, groupBy, addDays, cap, MONTHS } from '../util.js';
import { parseRecipes, toMarkdown, allToMarkdown, linesToList, listToLines, chatPrompt, RECIPE_CATS } from '../recipes.js';
import { L, isPL, plural, locale } from '../i18n.js';

const VERDICT = {
  get again() { return L('Wracam do tego', 'Would make again'); },
  get maybe() { return L('Może kiedyś', 'Maybe someday'); },
  get never() { return L('Nigdy więcej', 'Never again'); },
};
const VERDICT_SHORT = {
  get again() { return L('wracam', 'again'); },
  get maybe() { return L('może', 'maybe'); },
  get never() { return L('nigdy', 'never'); },
};
const CATS = RECIPE_CATS;

const norm = (s) => (s || '').trim().toLowerCase();
const fmtR = (r) => (r ? (Math.round(r * 10) / 10).toFixed(1).replace('.', isPL() ? ',' : '.') : '–');
const slug = (s) => norm(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || L('przepis', 'recipe');
const enN = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Dania ugotowane z danego przepisu (powiązane albo o tej samej nazwie).
const mealsOf = (rec, meals = db.list('meal')) => meals.filter((m) => m.data.recipeId === rec.id || norm(m.data.name) === norm(rec.data.title))
  .sort((a, b) => b.data.date.localeCompare(a.data.date));
const avgRating = (ms) => { const r = ms.filter((m) => m.data.rating); return r.length ? sum(r.map((m) => m.data.rating)) / r.length : null; };

// Czas z przepisu („45 min”, „1 h 15 min”, „30–40 min”) w minutach; i Twój średni faktyczny czas z dziennika
const parseMin = (s) => { s = String(s || '').toLowerCase(); if (!s) return null; const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:h|godz)/); const m = s.match(/(\d+)\s*(?:min|m\b)/); const v = (h ? Number(h[1].replace(',', '.')) * 60 : 0) + (m ? Number(m[1]) : 0); return v || (/^\s*\d+\s*$/.test(s) ? Number(s) : null); };
const fmtMin = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const myMin = (ms) => { const v = ms.map((m) => Number(m.data.minutes)).filter((x) => x > 0); return v.length ? Math.round(sum(v) / v.length) : null; };
const recipeTime = (r) => parseMin(r.data.time);
// Dwa czasy bez opisów: książka = z przepisu, patelnia = ile średnio zajęło Tobie
const timeChips = (r, ms) => {
  const a = recipeTime(r), b = myMin(ms);
  return `${a ? `<span class="tm-chip" title="${L('Czas z przepisu', 'Recipe time')}">${icon('book', 13)} ${fmtMin(a)}</span>` : ''}${b ? `<span class="tm-chip mine" title="${L('Twój średni czas gotowania', 'Your average cooking time')}">${icon('cook', 13)} ${fmtMin(b)}</span>` : ''}`;
};
const TIMES = () => [['', L('Każdy czas', 'Any time')], ['30', '≤ 30 min'], ['60', '≤ 60 min'], ['61', '60+ min']];
const timeOk = (min, t) => !t || (min != null && (t === '61' ? min > 60 : min <= Number(t)));
const planOf = (r) => r.data.plan; // { date?: 'YYYY-MM-DD' } – przepis zaplanowany do ugotowania

export function render(p) {
  const tab = ['przepisy', 'plan'].includes(p.tab) ? p.tab : 'dziennik';
  const meals = db.list('meal').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const recipes = db.list('recipe').sort((a, b) => (a.data.title || '').localeCompare(b.data.title || '', locale()));
  const t = today();
  const rated = meals.filter((m) => m.data.rating);
  const avg = rated.length ? sum(rated.map((m) => m.data.rating)) / rated.length : null;
  const byName = Object.values(groupBy(meals, (m) => norm(m.data.name))).map((g) => ({ name: g[0].data.name, n: g.length }))
    .sort((a, b) => b.n - a.n);
  const monthN = meals.filter((m) => m.data.date.startsWith(t.slice(0, 7))).length;
  const planned = recipes.filter(planOf);
  const seg = `<div class="seg block"><a href="#/kuchnia?tab=dziennik" class="${tab === 'dziennik' ? 'on' : ''}">${L('Dziennik', 'Journal')}</a><a href="#/kuchnia?tab=przepisy" class="${tab === 'przepisy' ? 'on' : ''}">${L('Przepisy', 'Recipes')}</a><a href="#/kuchnia?tab=plan" class="${tab === 'plan' ? 'on' : ''}">${L('Zaplanowane', 'Planned')}${planned.length ? ` <span class="seg-n">${planned.length}</span>` : ''}</a></div>`;
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Gotowanie', 'Cooking')}</p><h1>${esc(pageTitle('kuchnia', L('Kuchnia', 'Kitchen')))}</h1></div>
    <div class="head-actions">${tab === 'przepisy'
      ? `<button class="btn" data-action="new-recipe">${icon('plus', 18)} ${L('Dodaj przepis', 'Add recipe')}</button>`
      : `<button class="btn" data-action="add">${icon('camera', 18)} ${L('Dodaj danie', 'Add dish')}</button>`}</div></header>
  ${seg}
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('W tym miesiącu', 'This month')}</small><strong>${monthN}</strong><span class="muted small">${plural(monthN, 'danie', 'dania', 'dań', ['dish', 'dishes'])}</span></div>
    <div class="card kpi"><small>${L('Wszystkich dań', 'All dishes')}</small><strong>${meals.length}</strong><span class="muted small">${((n) => L(`${n} ${plural(n, 'potrawa', 'różne potrawy', 'różnych potraw')}`, enN(n, 'unique dish', 'different dishes')))(byName.length)}</span></div>
    <div class="card kpi"><small>${L('Średnia ocena', 'Average rating')}</small><strong>${avg ? fmtR(avg) : '–'}</strong>${avg ? stars(avg) : ''}</div>
    <div class="card kpi"><small>${L('Przepisy', 'Recipes')}</small><strong>${recipes.length}</strong><span class="muted small">${((n) => L(`${n} ${plural(n, 'jeszcze niegotowany', 'jeszcze niegotowane', 'jeszcze niegotowanych')}`, `${n} not cooked yet`))(recipes.filter((r) => !mealsOf(r, meals).length).length)}</span></div>
  </div>
  ${cookBanner()}`;
  const fab = tab !== 'przepisy' ? `<button class="fab" data-action="add" aria-label="${L('Dodaj danie', 'Add dish')}">${icon('camera', 22)}<span>${L('Dodaj danie', 'Add dish')}</span></button>` : `<button class="fab" data-action="new-recipe" aria-label="${L('Dodaj przepis', 'Add recipe')}">${icon('plus', 22)}<span>${L('Przepis', 'Recipe')}</span></button>`;
  return head + (tab === 'przepisy' ? recipesTab(p, recipes, meals) : tab === 'plan' ? planTab(planned, meals) : journalTab(p, meals, byName)) + fab;
}

function journalTab(p, meals, byName) {
  const f = p.f || 'all';
  const q = pnorm(p.q).trim();
  const tm = p.tm || '';
  const t = today();
  const filtered = meals.filter((m) => {
    if (f === 'top' && !(m.data.rating >= 4)) return false;
    if (VERDICT[f] && m.data.verdict !== f) return false;
    if (!timeOk(Number(m.data.minutes) || null, tm)) return false;
    if (q && !pnorm(m.data.name).includes(q) && !pnorm(m.data.tags).includes(q)) return false;
    return true;
  });
  const favs = byName.filter((x) => x.n > 1).slice(0, 5);
  const qs = (o) => '#/kuchnia?' + new URLSearchParams(Object.entries({ tab: 'dziennik', f: f === 'all' ? '' : f, tm, q: p.q, ...o }).filter(([, v]) => v)).toString();
  const chip = (k, l) => `<a class="chip${f === k ? ' on' : ''}" href="${qs({ f: k === 'all' ? '' : k })}">${l}</a>`;
  const tchip = ([k, l]) => `<a class="chip${tm === k ? ' on' : ''}" href="${qs({ tm: k })}">${k ? `${ico('clock')} ` : ''}${l}</a>`;
  // miesiące: najnowszy rozwinięty, starsze zwinięte (przy filtrowaniu – wszystkie rozwinięte)
  const groups = [];
  for (const m of filtered) { const k = m.data.date.slice(0, 7); const g = groups[groups.length - 1]; if (g && g.k === k) g.list.push(m); else groups.push({ k, list: [m] }); }
  const searching = !!(q || tm || f !== 'all');
  const card = (m) => `<button class="meal" data-action="open" data-id="${m.id}">
      <span class="meal-img">${m.data.photos?.length ? `<img data-blob="${esc(m.data.photos[0])}" alt=""><span class="meal-zoom" data-zoom="${m.id}" title="${L('Powiększ zdjęcie', 'Enlarge photo')}">${icon('expand', 15)}${m.data.photos.length > 1 ? `<small>${m.data.photos.length}</small>` : ''}</span>` : `<span class="no-img">${icon('cook', 32)}</span>`}
        ${m.data.verdict ? `<span class="verdict v-${m.data.verdict}">${VERDICT_SHORT[m.data.verdict]}</span>` : ''}</span>
      <span class="meal-body"><b>${esc(m.data.name)}</b><span class="row-between">${stars(m.data.rating || 0)}<small class="muted meal-meta">${m.data.minutes ? `<span>${icon('cook', 12)} ${fmtMin(Number(m.data.minutes))}</span>` : ''}<span>${fmtDate(m.data.date, !m.data.date.startsWith(t.slice(0, 4)))}</span></small></span></span>
    </button>`;
  return `${favs.length ? `<div class="card"><h3>${L('Najczęściej gotowane', 'Cooked most often')}</h3><div class="fav-row">${favs.map((x) => `<a class="chip" href="#/kuchnia?tab=dziennik&q=${encodeURIComponent(x.name)}">${esc(x.name)} <b>${x.n}×</b></a>`).join('')}</div></div>` : ''}
  <div class="filter-bar">
    <div class="chips one-row k-chips" data-live>${chip('all', L('Wszystkie', 'All'))}${chip('top', '★ 4+')}${chip('again', L('Wracam', 'Again'))}${chip('maybe', L('Może', 'Maybe'))}${chip('never', L('Nigdy', 'Never'))}</div>
    <input class="search" type="search" placeholder="${L('Szukaj dania…', 'Search dishes…')}" aria-label="${L('Szukaj dania', 'Search dishes')}" value="${esc(p.q || '')}" data-action="search">
  </div>
  <div class="chips one-row k-chips" data-live>${TIMES().map(tchip).join('')}</div>
  <div class="k-results" data-live>${groups.length ? groups.map((g, i) => `<details class="month-group"${i === 0 || searching ? ' open' : ''}><summary><b>${cap(MONTHS[Number(g.k.slice(5)) - 1])} ${g.k.slice(0, 4)}</b><span class="muted small">${g.list.length} ${plural(g.list.length, 'danie', 'dania', 'dań', ['dish', 'dishes'])}</span></summary>
      <div class="meal-grid">${g.list.map(card).join('')}</div></details>`).join('')
    : `<div class="card">${emptyState(meals.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Dziennik jest pusty.', 'The journal is empty.'), meals.length ? '' : `<button class="btn" data-action="add">${icon('camera', 18)} ${L('Dodaj danie', 'Add dish')}</button>`)}</div>`}</div>`;
}

function recipesTab(p, recipes, meals) {
  const q = pnorm(p.q).trim();
  const c = CATS[p.c] ? p.c : '';
  const tm = p.tm || '', st = p.st || '', so = p.so || 'az';
  const info = new Map(recipes.map((r) => { const ms = mealsOf(r, meals); return [r.id, { ms, a: avgRating(ms), last: ms[0]?.data.date || '', min: recipeTime(r) ?? myMin(ms) }]; }));
  const list = recipes.filter((r) => {
    const x = info.get(r.id);
    if (c && r.data.cat !== c) return false;
    if (!timeOk(x.min, tm)) return false;
    if (st === 'new' && x.ms.length) return false;
    if (st === 'fav' && !(x.a >= 4)) return false;
    if (st === 'plan' && !planOf(r)) return false;
    if (q && !pnorm(r.data.title).includes(q) && !pnorm(r.data.tags).includes(q) && !(r.data.ingredients || []).some((y) => pnorm(y).includes(q))) return false;
    return true;
  });
  const sorters = { az: () => 0, most: (a, b) => info.get(b.id).ms.length - info.get(a.id).ms.length, recent: (a, b) => info.get(b.id).last.localeCompare(info.get(a.id).last), rating: (a, b) => (info.get(b.id).a || 0) - (info.get(a.id).a || 0), fast: (a, b) => (info.get(a.id).min ?? 9999) - (info.get(b.id).min ?? 9999) };
  list.sort(sorters[so] || sorters.az);
  const usedCats = Object.keys(CATS).filter((k) => recipes.some((r) => r.data.cat === k));
  const href = (o) => '#/kuchnia?' + new URLSearchParams(Object.entries({ tab: 'przepisy', c, q: p.q, tm, st, so: so === 'az' ? '' : so, ...o }).filter(([, v]) => v)).toString();
  const cards = list.map((r) => {
    const { ms, a } = info.get(r.id);
    const photo = ms.find((m) => m.data.photos?.length)?.data.photos[0];
    return `<button class="meal recipe" data-action="recipe" data-id="${r.id}">
      <span class="meal-img">${photo ? `<img data-blob="${esc(photo)}" alt="">` : `<span class="no-img">${icon('book', 30)}</span>`}
        ${ms.length ? `<span class="verdict v-again">${L(`${ms.length}× ugotowane`, `cooked ${ms.length}×`)}</span>` : `<span class="verdict v-new">${L('nowy', 'new')}</span>`}${planOf(r) ? `<span class="plan-badge">${icon('calendar', 12)}</span>` : ''}</span>
      <span class="meal-body"><b>${esc(r.data.title)}</b>
        <span class="tm-row">${timeChips(r, ms)}<small class="muted">${esc([r.data.servings ? r.data.servings + ' ' + plural(Number(r.data.servings) || 2, 'porcja', 'porcje', 'porcji', ['serving', 'servings']) : '', CATS[r.data.cat]].filter(Boolean).join(' · '))}</small></span>
        ${a ? `<span class="row-between">${stars(a, { showNum: true })}</span>` : ''}
        ${r.data.tags ? `<span class="tag-row">${r.data.tags.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4).map((x) => `<span class="link-tag">${esc(x)}</span>`).join('')}</span>` : ''}</span>
    </button>`;
  }).join('');
  const stChip = (k, l) => `<a class="chip${st === k ? ' on' : ''}" href="${href({ st: k })}">${l}</a>`;
  return `<div class="filter-bar">
    <div class="chips one-row k-chips" data-live>${stChip('', L('Wszystkie', 'All'))}${stChip('fav', '★ 4+')}${stChip('new', L('Niegotowane', 'Not cooked'))}${stChip('plan', L('Zaplanowane', 'Planned'))}</div>
    <input class="search" type="search" placeholder="${L('Szukaj przepisu lub składnika…', 'Search recipes or ingredients…')}" aria-label="${L('Szukaj przepisu lub składnika', 'Search recipes or ingredients')}" value="${esc(p.q || '')}" data-action="search">
  </div>
  <div class="recipe-filters" data-live>
    <div class="chips one-row k-chips">${TIMES().map(([k, l]) => `<a class="chip${tm === k ? ' on' : ''}" href="${href({ tm: k })}">${k ? `${ico('clock')} ` : ''}${l}</a>`).join('')}</div>
    ${usedCats.length > 1 || c ? `<div class="chips k-chips"><a class="chip${!c ? ' on' : ''}" href="${href({ c: '' })}">${L('Każdy rodzaj', 'Any type')}</a>${usedCats.map((k) => `<a class="chip${c === k ? ' on' : ''}" href="${href({ c: k })}">${CATS[k]}</a>`).join('')}</div>` : ''}
    <label class="sort-sel">${L('Sortuj', 'Sort')}<select data-action="sort">${[['az', L('A–Z', 'A–Z')], ['most', L('Najczęściej gotowane', 'Most cooked')], ['recent', L('Ostatnio gotowane', 'Cooked recently')], ['rating', L('Najwyżej oceniane', 'Best rated')], ['fast', L('Najszybsze', 'Quickest')]].map(([k, l]) => `<option value="${k}"${so === k ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  </div>
  <div class="k-results" data-live>${list.length ? `<div class="meal-grid">${cards}</div>` : `<div class="card">${emptyState(recipes.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Nie masz jeszcze przepisów. Dodaj pierwszy albo wczytaj je z pliku .md.', 'No recipes yet. Add your first one or load them from an .md file.'), recipes.length ? '' : `<button class="btn ghost" data-action="import">${icon('upload', 18)} ${L('Import', 'Import')}</button><button class="btn" data-action="new-recipe">${icon('plus', 18)} ${L('Dodaj przepis', 'Add recipe')}</button>`)}</div>`}</div>`;
}

// Zaplanowane: przepisy do ugotowania (z datą albo „kiedyś”); „Ugotowane” zapisuje danie i zdejmuje z planu
function planTab(planned, meals) {
  const t = today();
  const when = (d) => (!d ? L('kiedyś', 'someday') : d === t ? L('dziś', 'today') : d === addDays(t, 1) ? L('jutro', 'tomorrow') : d < t ? `${fmtDate(d, false)} · ${L('zaległe', 'overdue')}` : fmtDate(d, false));
  const list = [...planned].sort((a, b) => (planOf(a).date || '9999').localeCompare(planOf(b).date || '9999'));
  if (!list.length) return `<div class="card">${emptyState(L('Nic nie planujesz. Kliknij „Zaplanuj” w przepisie, a pojawi się tutaj.', 'Nothing planned. Click “Plan” in a recipe and it will show up here.'))}</div>`;
  return `<div class="plan-list">${list.map((r) => { const d = planOf(r).date; const ms = mealsOf(r, meals); return `<div class="card plan-item${d && d < t ? ' late' : ''}">
      <button class="plan-main" data-action="recipe" data-id="${r.id}"><span class="plan-when">${icon('calendar', 14)} ${when(d)}</span><b>${esc(r.data.title)}</b><span class="tm-row">${timeChips(r, ms)}</span></button>
      <div class="plan-actions"><button class="btn ghost sm" data-action="unplan" data-id="${r.id}">${L('Usuń z planu', 'Remove from plan')}</button><button class="btn sm" data-action="cook-planned" data-id="${r.id}">${icon('check', 16)} ${L('Ugotowane', 'Cooked')}</button></div>
    </div>`; }).join('')}</div>`;
}
// Okno „Zaplanuj”: data (opcjonalnie); po zapisie wracasz do przepisu albo dania
function planModal(rec, ctx, back) {
  const cur = planOf(rec)?.date || '';
  openModal(`<h2>${L('Zaplanuj', 'Plan')}: ${itemTitle(rec.data.title, L('przepis', 'recipe'))}</h2><form class="form">
    <label>${L('Kiedy (opcjonalnie)', 'When (optional)')}<input type="date" name="date" value="${cur}"></label>
    <div class="due-chips">${[[today(), L('Dziś', 'Today')], [addDays(today(), 1), L('Jutro', 'Tomorrow')], ['', L('Kiedyś', 'Someday')]].map(([v, l]) => `<button type="button" class="chip sm" data-d="${v}">${l}</button>`).join('')}</div>
    <div class="form-actions">${planOf(rec) ? `<button type="button" class="btn ghost danger" data-un>${L('Usuń z planu', 'Remove from plan')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { m.querySelector('[name=date]').value = b.dataset.d; }));
      m.querySelector('[data-un]')?.addEventListener('click', async () => { const { plan, ...rest } = rec.data; await db.save('recipe', rest, rec.id); ctx.rerender(); back(); toast(L('Usunięto z planu', 'Removed from plan')); });
      m.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const d = e.target.elements.date.value; await db.save('recipe', { ...rec.data, plan: { date: d || null } }, rec.id); ctx.rerender(); back(); toast(L('Zaplanowano', 'Planned')); };
    },
  });
}

// Duży przycisk z ikoną nad podpisem (góra okna dania i przepisu)
const actBtn = (attr, ic, label, on) => `<button type="button" class="act-btn${on ? ' on' : ''}" ${attr}>${icon(ic, 20)}<span>${label}</span></button>`;

// ---------- Dziennik: formularz dania ----------
export function mealForm(m = {}, ctx) {
  let photos = [...(m.photos || [])];
  const newBlobs = new Map(); // ścieżka -> blob (jeszcze niezapisane)
  const removed = [];
  const history = m.name ? db.list('meal').filter((x) => norm(x.data.name) === norm(m.name) && x.id !== m.id).sort((a, b) => b.data.date.localeCompare(a.data.date)) : [];
  const names = [...new Set(db.list('meal').map((x) => x.data.name))];
  const recipes = db.list('recipe').sort((a, b) => a.data.title.localeCompare(b.data.title, locale()));
  const recipeId = m.recipeId || recipes.find((r) => m.name && norm(r.data.title) === norm(m.name))?.id || '';

  const photosHtml = () => photos.map((ph) => `<span class="ph"><img ${newBlobs.has(ph) ? `src="${URL.createObjectURL(newBlobs.get(ph))}"` : `data-blob="${esc(ph)}"`} alt=""><button type="button" class="ph-x" data-rm="${esc(ph)}" aria-label="${L('Usuń zdjęcie', 'Remove photo')}">${icon('close', 14)}</button></span>`).join('')
    + `<label class="ph add">${icon('camera', 26)}<span>${L('Dodaj zdjęcie', 'Add photo')}</span><input type="file" accept="image/*" multiple hidden></label>`;

  openModal(`<h2>${m.id ? itemTitle(m.name, L('Edytuj danie', 'Edit dish')) : L('Nowe danie', 'New dish')}</h2>${m.id ? `<div class="act-row">
      ${recipeId ? `${actBtn('data-recipe', 'book', L('Przepis', 'Recipe'))}${actBtn('data-plan', 'calendar', planOf(db.get(recipeId)) ? L('W planie', 'Planned') : L('Zaplanuj', 'Plan'), !!planOf(db.get(recipeId)))}` : ''}
      ${actBtn('data-again', 'repeat', L('Dodaj znowu', 'Log again'))}</div>` : ''}<form class="form">
    <div class="photos">${photosHtml()}</div>
    <label>${L('Danie', 'Dish')}<input name="name" value="${esc(m.name || '')}" required list="meal-names" placeholder="${L('np. Ramen z boczkiem', 'e.g. Pork belly ramen')}"><datalist id="meal-names">${[...new Set([...names, ...recipes.map((r) => r.data.title)])].map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${m.date || today()}" required></label>
    <label>${L('Czas gotowania (min)', 'Cooking time (min)')}<input name="minutes" inputmode="numeric" value="${m.minutes || ''}" placeholder="${L('np. 40', 'e.g. 40')}"></label></div>
    <label>${L('Ocena', 'Rating')}</label><input type="hidden" name="rating" value="${m.rating || 0}">${stars(m.rating || 0, { interactive: true })}
    <label>${L('Werdykt', 'Verdict')}</label>${pills('verdict', VERDICT, m.verdict)}
    <label>${L('Rodzaj', 'Type')}</label>${pills('cat', CATS, m.cat)}
    ${recipes.length ? `<label>${L('Przepis z książki', 'Recipe from your book')}<select name="recipeId"><option value="">${L('— bez przepisu —', '— no recipe —')}</option>${recipes.map((r) => `<option value="${r.id}"${r.id === recipeId ? ' selected' : ''}>${esc(r.data.title)}</option>`).join('')}</select></label>` : ''}
    <label>${L('Przepis (link)', 'Recipe (link)')}<input name="link" type="url" value="${esc(m.link || '')}" placeholder="https://…"></label>
    <label>${L('Na następny raz', 'Next time')}<textarea name="notes" rows="3" placeholder="${L('np. mniej soli, dłużej dusić, dodać limonkę', 'e.g. less salt, simmer longer, add lime')}">${esc(m.notes || '')}</textarea></label>
    <label>${L('Tagi', 'Tags')}<input name="tags" value="${esc(m.tags || '')}" placeholder="${L('np. azjatyckie, szybkie, na imprezę', 'e.g. asian, quick, party')}"></label>
    ${m.link ? `<a class="link-tag" href="${esc(m.link)}" target="_blank" rel="noopener">${icon('link', 12)} ${L('otwórz przepis', 'open recipe')}</a>` : ''}
    ${history.length ? `<div class="history"><h4>${L('Gotowane wcześniej', 'Cooked before')} (${history.length})</h4>${history.slice(0, 6).map((h) => `<div class="hist-row"><span>${fmtDate(h.data.date)}</span>${stars(h.data.rating || 0)}<small class="muted">${esc(h.data.notes || '')}</small></div>`).join('')}</div>` : ''}
    <div class="form-actions">
      ${m.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}
      <button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(mod) {
      bindPills(mod); bindStars(mod);
      const box = mod.querySelector('.photos');
      const redraw = () => { box.innerHTML = photosHtml(); hydrateImages(box); };
      box.addEventListener('change', async (e) => {
        if (e.target.type !== 'file') return;
        for (const file of e.target.files) {
          try {
            const blob = await compressImage(file);
            const path = `meals/${uid()}.jpg`;
            newBlobs.set(path, blob); photos.push(path);
          } catch (err) { toast(err.message); }
        }
        redraw();
      });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rm]'); if (!b) return;
        const path = b.dataset.rm;
        photos = photos.filter((x) => x !== path);
        if (newBlobs.has(path)) newBlobs.delete(path); else removed.push(path);
        redraw();
      });
      const f = mod.querySelector('form');
      // Wybór przepisu podpowiada nazwę dania
      f.recipeId?.addEventListener('change', () => { const r = db.get(f.recipeId.value); if (r && !f.elements.namedItem('name').value.trim()) f.elements.namedItem('name').value = r.data.title; });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        for (const [path, blob] of newBlobs) await db.putBlob(path, blob);
        for (const path of removed) await db.deleteBlob(path);
        await db.save('meal', { date: d.date, name: d.name.trim(), minutes: num(d.minutes), rating: Number(d.rating) || 0, verdict: d.verdict || null, cat: d.cat || null, recipeId: d.recipeId || null, link: d.link.trim(), notes: d.notes.trim(), tags: d.tags.trim(), photos }, m.id || null);
        if (m.stopTimer) cookSet(null); // minutnik kasujemy dopiero po zapisaniu dania
        if (m.unplan) { const rr = db.get(m.unplan); if (rr?.data.plan) { const { plan, ...rest } = rr.data; await db.save('recipe', rest, rr.id); } }
        closeModal(); ctx.rerender(); savedToast();
      };
      mod.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć to danie razem ze zdjęciami?', 'Delete this dish along with its photos?'))) return;
        for (const path of m.photos || []) await db.deleteBlob(path);
        await db.remove(m.id); closeModal(); ctx.rerender(); deletedToast();
      });
      // Przyciski u góry otwierają inne okno, więc przy niezapisanych zmianach najpierw pytamy
      const snap = () => JSON.stringify([[...new FormData(f)].filter(([, v]) => typeof v === 'string'), photos]), before = snap();
      const leave = (fn) => () => { if (snap() === before || confirm(L('Masz niezapisane zmiany. Wyjść bez zapisywania?', 'You have unsaved changes. Leave without saving?'))) fn(); };
      mod.querySelector('[data-recipe]')?.addEventListener('click', leave(() => recipeView(db.get(recipeId), ctx)));
      mod.querySelector('[data-plan]')?.addEventListener('click', leave(() => planModal(db.get(recipeId), ctx, () => mealForm(m, ctx))));
      mod.querySelector('[data-again]')?.addEventListener('click', leave(() => mealForm({ name: m.name, link: m.link, cat: m.cat, tags: m.tags, recipeId: m.recipeId, notes: '' }, ctx)));
    },
  });
}

// ---------- Przepisy ----------
// ---------- Minutnik gotowania: „Zaczynam gotować” na przepisie → pauza/wznów → „Gotowe” zapisuje danie z czasem ----------
// Stan na tym urządzeniu: dpd.cook = { id, title, start, pausedAt?, pausedMs } – przetrwa przeładowanie strony.
const cookGet = () => { try { return JSON.parse(localStorage.getItem('dpd.cook') || 'null'); } catch { return null; } };
const cookSet = (v) => { try { v ? localStorage.setItem('dpd.cook', JSON.stringify(v)) : localStorage.removeItem('dpd.cook'); } catch { /* brak */ } };
const cookMs = (c) => (c ? (c.pausedAt || Date.now()) - c.start - (c.pausedMs || 0) : 0);
const hms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ':' : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(s % 60).padStart(2, '0')}`; };
function cookBar(rec) {
  const c = cookGet();
  if (c?.id === rec.id) {
    const paused = !!c.pausedAt;
    return `<div class="cook-bar on${paused ? ' paused' : ''}" data-cookbar><span class="cook-dot"></span><span>${paused ? L('Pauza', 'Paused') : L('Gotujesz', 'Cooking')} <b data-cooktime>${hms(cookMs(c))}</b></span>
    <span class="cook-btns"><button type="button" class="btn ghost sm" data-cook="cancel">${L('Anuluj', 'Cancel')}</button><button type="button" class="btn ghost sm" data-cook="pause">${paused ? `▶ ${L('Wznów', 'Resume')}` : `❚❚ ${L('Pauza', 'Pause')}`}</button><button type="button" class="btn sm" data-cook="stop">${icon('check', 16)} ${L('Gotowe', 'Done')}</button></span></div>`;
  }
  return `<div class="cook-bar" data-cookbar>${c ? `<span class="muted small">${L(`Trwa gotowanie: ${esc(c.title)}`, `Already cooking: ${esc(c.title)}`)}</span>` : ''}
    <button type="button" class="btn cook-go" data-cook="start">▶ ${L('Zaczynam gotować', 'Start cooking')}</button>
    <button type="button" class="btn ghost cook-ok" data-cook="done">${icon('check', 16)} ${L('Ugotowane', 'Cooked')}</button></div>`;
}
// Baner w zakładce Kuchnia, gdy coś się gotuje
function cookBanner() {
  const c = cookGet(); if (!c) return '';
  return `<button class="cook-banner${c.pausedAt ? ' paused' : ''}" data-action="recipe" data-id="${esc(c.id)}"><span class="cook-dot"></span><span>${c.pausedAt ? L('Pauza', 'Paused') : L('Gotujesz', 'Cooking')}: <b>${esc(c.title)}</b></span><b data-cooktime>${hms(cookMs(c))}</b></button>`;
}
let cookTick = null;
function startCookTick() {
  clearInterval(cookTick);
  cookTick = setInterval(() => {
    const els = document.querySelectorAll('[data-cooktime]'); const c = cookGet();
    if (!els.length || !c) { clearInterval(cookTick); cookTick = null; return; }
    els.forEach((e) => { e.textContent = hms(cookMs(c)); });
  }, 1000);
}
function bindCook(m, rec, ctx) {
  const r = rec.data;
  const redraw = () => { const bar = m.querySelector('[data-cookbar]'); if (bar) bar.outerHTML = cookBar(rec); startCookTick(); };
  m.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cook]'); if (!b) return;
    const c = cookGet();
    if (b.dataset.cook === 'start') {
      if (c && c.id !== rec.id && !confirm(L(`Trwa gotowanie „${c.title}”. Zacząć to zamiast niego?`, `“${c.title}” is already cooking. Start this one instead?`))) return;
      cookSet({ id: rec.id, title: r.title, start: Date.now(), pausedMs: 0 }); redraw(); ctx.rerender?.();
    } else if (b.dataset.cook === 'pause' && c) {
      if (c.pausedAt) cookSet({ ...c, pausedMs: (c.pausedMs || 0) + (Date.now() - c.pausedAt), pausedAt: null });
      else cookSet({ ...c, pausedAt: Date.now() });
      redraw();
    } else if (b.dataset.cook === 'cancel') {
      if (!confirm(L('Anulować minutnik? Nic nie zostanie zapisane.', 'Cancel the timer? Nothing will be saved.'))) return;
      cookSet(null); redraw();
    } else if (b.dataset.cook === 'done') {
      mealForm({ unplan: rec.id, name: r.title, recipeId: rec.id, cat: r.cat, tags: r.tags, link: /^https?:/.test(r.source || '') ? r.source : '' }, ctx);
    } else if (b.dataset.cook === 'stop' && c) {
      const minutes = Math.max(1, Math.round(cookMs(c) / 60000));
      mealForm({ stopTimer: true, unplan: rec.id, name: r.title, recipeId: rec.id, cat: r.cat, tags: r.tags, link: /^https?:/.test(r.source || '') ? r.source : '', minutes, date: today() }, ctx);
    }
  });
  startCookTick();
}

function recipeView(rec, ctx) {
  const r = rec.data;
  const ms = mealsOf(rec);
  const group = (list, ordered) => {
    let html = '', open = false, n = 0;
    const tag = ordered ? 'ol' : 'ul';
    for (const x of list) {
      if (x.startsWith('# ')) { if (open) html += `</${tag}>`; html += `<h4>${esc(x.slice(2))}</h4><${tag} class="${ordered ? 'steps' : 'ingr'}" start="${n + 1}">`; open = true; continue; }
      if (!open) { html += `<${tag} class="${ordered ? 'steps' : 'ingr'}" start="${n + 1}">`; open = true; }
      n++;
      html += ordered ? `<li data-step data-n="${n}">${esc(x)}</li>` : `<li><label><input type="checkbox"><span>${esc(x)}</span></label></li>`;
    }
    return html + (open ? `</${tag}>` : '');
  };
  const isUrl = /^https?:\/\//.test(r.source || '');
  // jedna linia zamiast tagów: czas z przepisu, Twój średni czas, porcje
  const mine = myMin(ms), rt = recipeTime(rec);
  const facts = [rt ? fmtMin(rt) : esc(r.time || ''), mine ? L(`u Ciebie ${fmtMin(mine)}`, `yours ${fmtMin(mine)}`) : '', r.servings ? `${esc(r.servings)} ${plural(Number(r.servings) || 2, 'porcja', 'porcje', 'porcji', ['serving', 'servings'])}` : ''].filter(Boolean).join(' · ');
  openModal(`<div class="recipe-view">
    <header class="rv-head">
      <h2 class="recipe-title">${esc(r.title)}</h2>
      ${r.intro ? `<p class="rv-intro">${esc(r.intro)}</p>` : ''}
      ${facts ? `<p class="rv-facts">${facts}</p>` : ''}
    </header>
    <div class="rv-acts">${cookBar(rec)}
      <div class="act-row">${actBtn('data-plan', 'calendar', planOf(rec) ? L('W planie', 'Planned') : L('Zaplanuj', 'Plan'), !!planOf(rec))}
        ${M.moduleOn('zakupy') && r.ingredients?.length ? actBtn('data-shop', 'cart', L('Na zakupy', 'Shopping')) : ''}
        ${actBtn('data-edit', 'edit', L('Edytuj', 'Edit'))}${actBtn('data-more aria-expanded="false"', 'more', L('Więcej', 'More'))}</div>
      <div class="rv-more" hidden>
        <button type="button" class="btn ghost sm" data-copy>${icon('copy', 16)} ${L('Kopiuj', 'Copy')}</button>
        <button type="button" class="btn ghost sm" data-md>${icon('download', 16)} .md</button>
        <button type="button" class="btn ghost sm" data-pdf>${icon('download', 16)} PDF</button>
        <button type="button" class="btn ghost sm danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button></div>
    </div>
    <details class="rv-sec" open><summary><h3>${L('Składniki', 'Ingredients')}</h3>${r.ingredients?.length ? `<span class="rv-count">${r.ingredients.filter((x) => !x.startsWith('# ')).length}</span>` : ''}</summary>
      <div class="rv-body rv-ingr">${r.ingredients?.length ? group(r.ingredients, false) : `<p class="muted">${L('brak', 'none')}</p>`}</div></details>
    <details class="rv-sec" open><summary><h3>${L('Przygotowanie', 'Method')}</h3></summary>
      <div class="rv-body">${r.steps?.length ? stepsHtml(r.steps) : `<p class="muted">${L('brak', 'none')}</p>`}</div></details>
    ${r.notes ? `<details class="rv-sec" open><summary><h3>${L('Notatki', 'Notes')}</h3></summary><div class="rv-body recipe-notes">${notesHtml(r.notes)}</div></details>` : ''}
    ${ms.length ? `<div class="history"><h4>${L('Gotowane', 'Cooked')} (${ms.length})</h4>${ms.slice(0, 8).map((h) => `<div class="hist-row"><span>${fmtDate(h.data.date)}</span>${stars(h.data.rating || 0)}<small class="muted">${esc(h.data.notes || '')}</small></div>`).join('')}</div>` : ''}
    ${isUrl ? `<p class="rv-src"><a class="link-tag" href="${esc(r.source)}" target="_blank" rel="noopener">${icon('link', 12)} ${L('Źródło przepisu', 'Recipe source')}</a></p>` : ''}
    </div>`, {
    wide: true,
    onMount(m) {
      m.classList.add('xwide');
      m.addEventListener('click', (e) => { const li = e.target.closest('[data-step]'); if (li) li.classList.toggle('done'); });
      m.addEventListener('change', (e) => { if (e.target.type === 'checkbox') e.target.closest('li').classList.toggle('done', e.target.checked); });
      m.querySelector('[data-edit]').onclick = () => recipeForm(rec, ctx);
      bindCook(m, rec, ctx);
      m.querySelector('[data-plan]').onclick = () => planModal(rec, ctx, () => recipeView(db.get(rec.id), ctx));
      m.querySelector('[data-more]').onclick = (e) => { const x = m.querySelector('.rv-more'); x.hidden = !x.hidden; e.currentTarget.setAttribute('aria-expanded', String(!x.hidden)); };
      m.querySelector('[data-shop]')?.addEventListener('click', () => shopModal(r, rec, ctx));
      m.querySelector('[data-md]').onclick = () => downloadText(`${slug(r.title)}.md`, toMarkdown(r));
      m.querySelector('[data-pdf]').onclick = () => printRecipe(r);
      m.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(toMarkdown(r)); toast(L('Skopiowano przepis', 'Recipe copied')); } catch { toast(L('Nie udało się skopiować', 'Couldn’t copy')); } };
      m.querySelector('[data-del]').onclick = async () => {
        if (!confirm(L(`Usunąć przepis „${r.title}”? Ugotowane dania w dzienniku zostaną.`, `Delete the recipe “${r.title}”? Dishes in your journal will stay.`))) return;
        if (cookGet()?.id === rec.id) cookSet(null); await db.remove(rec.id); closeModal(); ctx.rerender(); deletedToast(L('Usunięto przepis', 'Recipe deleted'));
      };
    },
  });
}

// „+ Przepis”: najpierw import (tak trafia tu większość przepisów), potem pusty formularz; pod spodem eksport
function addRecipe(ctx) {
  const n = db.list('recipe').length;
  openModal(`<h2>${L('Dodaj przepis', 'Add recipe')}</h2>
    <div class="act-row act-wide">${actBtn('data-imp', 'upload', L('Importuj z czatu lub pliku', 'Import from chat or file'))}${actBtn('data-new', 'edit', L('Wpisz ręcznie', 'Type it in'))}</div>
    ${n ? `<button type="button" class="btn ghost sm" data-exp>${icon('download', 16)} ${L(`Eksportuj wszystkie przepisy (${n})`, `Export all recipes (${n})`)}</button>` : ''}`, {
    onMount(m) {
      m.querySelector('[data-imp]').onclick = () => importModal(ctx);
      m.querySelector('[data-new]').onclick = () => recipeForm(null, ctx);
      m.querySelector('[data-exp]')?.addEventListener('click', () => {
        const list = db.list('recipe').sort((x, y) => x.data.title.localeCompare(y.data.title, locale())).map((r) => r.data);
        downloadText(L(`przepisy-${today()}.md`, `recipes-${today()}.md`), allToMarkdown(list));
      });
    },
  });
}

function recipeForm(rec, ctx) {
  const r = rec?.data || { title: '', ingredients: [], steps: [] };
  openModal(`<h2>${rec ? itemTitle(r.title, L('Edytuj przepis', 'Edit recipe')) : L('Nowy przepis', 'New recipe')}</h2><form class="form">
    <label>${L('Nazwa', 'Title')}<input name="title" value="${esc(r.title)}" required placeholder="${L('np. Shakshuka', 'e.g. Shakshuka')}"></label>
    <div class="row2"><label>${L('Czas', 'Time')}<input name="time" value="${esc(r.time || '')}" placeholder="${L('np. 30 min', 'e.g. 30 min')}"></label>
    <label>${L('Porcje', 'Servings')}<input name="servings" value="${esc(r.servings || '')}" placeholder="${L('np. 2', 'e.g. 2')}"></label></div>
    <label>${L('Rodzaj', 'Type')}</label>${pills('cat', CATS, r.cat)}
    <div class="row2"><label>${L('Tagi', 'Tags')}<input name="tags" value="${esc(r.tags || '')}" placeholder="${L('np. wege, szybkie', 'e.g. veggie, quick')}"></label>
    <label>${L('Źródło', 'Source')}<input name="source" value="${esc(r.source || '')}" placeholder="${L('czat, książka albo https://…', 'chat, book or https://…')}"></label></div>
    <label>${L('Opis', 'Description')}<textarea name="intro" rows="2" placeholder="${L('Jedno-dwa zdania o daniu', 'A sentence or two about the dish')}">${esc(r.intro || '')}</textarea></label>
    <div class="row2 top">
      <label>${L('Składniki: jeden na linię', 'Ingredients: one per line')}<textarea name="ingredients" rows="10" placeholder="${L('200 g makaronu&#10;2 jajka&#10;# Sos&#10;3 łyżki sosu sojowego', '200 g pasta&#10;2 eggs&#10;# Sauce&#10;3 tbsp soy sauce')}">${esc(listToLines(r.ingredients))}</textarea></label>
      <label>${L('Kroki: jeden na linię', 'Steps: one per line')}<textarea name="steps" rows="10" placeholder="${L('Zagotuj wodę.&#10;Ugotuj makaron al dente.', 'Boil the water.&#10;Cook the pasta al dente.')}">${esc(listToLines(r.steps))}</textarea></label>
    </div>
    <p class="muted small">${L('Linia zaczynająca się od <code>#</code> to nagłówek grupy (np. <code># Sos</code>).', 'A line starting with <code>#</code> is a group heading (e.g. <code># Sauce</code>).')}</p>
    <label>${L('Lista zakupów: co kupić w sklepie, jedno na linię (puste = składniki)', 'Shopping list: what to buy, one per line (empty = ingredients)')}<textarea name="shop" rows="4" placeholder="${L('karkówka wieprzowa – ok. 600 g&#10;cebula – 2 szt.&#10;olej rzepakowy', 'pork neck – about 600 g&#10;onions – 2&#10;rapeseed oil')}">${esc(listToLines(r.shop))}</textarea></label>
    <label>${L('Notatki', 'Notes')}<textarea name="notes" rows="3" placeholder="${L('Wskazówki, zamienniki, na co uważać', 'Tips, swaps, what to watch out for')}">${esc(r.notes || '')}</textarea></label>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      bindPills(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const data = { ...r, title: d.title.trim(), time: d.time.trim(), servings: d.servings.trim(), cat: d.cat || null, tags: d.tags.trim(), source: d.source.trim(),
          intro: d.intro.trim(), ingredients: linesToList(d.ingredients), steps: linesToList(d.steps), shop: linesToList(d.shop).filter((x) => !x.startsWith('# ')), notes: d.notes.trim(), added: r.added || today() };
        const saved = await db.save('recipe', data, rec?.id || null);
        ctx.rerender(); recipeView(saved, ctx); toast(L('Zapisano przepis', 'Recipe saved'));
      };
    },
  });
}

// "12 składników, 5 kroków" w podglądzie importu
const countsLabel = (r) => {
  const ni = r.ingredients.filter((x) => !x.startsWith('# ')).length, ns = r.steps.filter((x) => !x.startsWith('# ')).length;
  return L(`${ni} ${plural(ni, 'składnik', 'składniki', 'składników')}, ${ns} ${plural(ns, 'krok', 'kroki', 'kroków')}`, `${enN(ni, 'ingredient', 'ingredients')}, ${enN(ns, 'step', 'steps')}`);
};

function importModal(ctx) {
  let parsed = [];
  openModal(`<h2>${L('Import przepisów', 'Import recipes')}</h2>
  <div class="form">
    <p class="muted">${L('Tekst albo plik <b>.md</b>, <b>.txt</b> lub <b>.json</b>. Format pliku i gotowe polecenie dla czatu – poniżej.', 'Text or a <b>.md</b>, <b>.txt</b> or <b>.json</b> file. The file format and a ready-made chat prompt are below.')}</p>
    <details class="prompt-box"><summary>${L('Polecenie dla czatu i format pliku', 'Chat prompt and file format')}</summary><pre>${esc(chatPrompt())}</pre></details>
    <div class="form-actions left"><button type="button" class="btn ghost sm" data-copy-prompt>${icon('copy', 14)} ${L('Kopiuj polecenie', 'Copy prompt')}</button>
      <label class="btn ghost sm">${icon('upload', 14)} ${L('Wybierz plik(i)', 'Choose file(s)')}<input type="file" accept=".md,.markdown,.txt,.json,text/*,application/json" multiple hidden data-file></label></div>
    <label>${L('Tekst przepisu(ów)', 'Recipe text')}<textarea rows="9" data-text placeholder="${L('# Nazwa przepisu&#10;Porcje: 2&#10;&#10;## Składniki&#10;- …&#10;&#10;## Przygotowanie&#10;1. …', '# Recipe title&#10;Servings: 2&#10;&#10;## Ingredients&#10;- …&#10;&#10;## Method&#10;1. …')}"></textarea></label>
    <div class="import-preview" data-preview></div>
    <label class="inline"><input type="checkbox" data-overwrite> ${L('Nadpisz istniejące przepisy o tej samej nazwie', 'Overwrite existing recipes with the same title')}</label>
    <div class="form-actions"><button type="button" class="btn" data-go disabled>${L('Importuj', 'Import')}</button></div>
  </div>`, {
    wide: true,
    onMount(m) {
      const ta = m.querySelector('[data-text]');
      const existing = () => new Map(db.list('recipe').map((r) => [norm(r.data.title), r]));
      const preview = () => {
        parsed = parseRecipes(ta.value);
        const ex = existing();
        m.querySelector('[data-go]').disabled = !parsed.length;
        m.querySelector('[data-preview]').innerHTML = ta.value.trim()
          ? (parsed.length ? `<p class="small"><b>${L(`Znaleziono ${parsed.length}`, `Found ${parsed.length}`)}</b>:</p><ul class="small">${parsed.map((r) => `<li><b>${esc(r.title)}</b> <span class="muted">· ${countsLabel(r)}${ex.has(norm(r.title)) ? ` · <i>${L('już jest w książce', 'already in your book')}</i>` : ''}</span></li>`).join('')}</ul>`
            : `<p class="small late">${L('Nie rozpoznano przepisu. Każdy powinien zaczynać się od „# Nazwa” i mieć sekcję „## Składniki” lub „## Przygotowanie”.', 'Couldn’t find a recipe. Each one should start with “# Title” and have an “## Ingredients” or “## Method” section.')}</p>`)
          : '';
      };
      ta.addEventListener('input', preview);
      m.querySelector('[data-file]').addEventListener('change', async (e) => {
        const texts = [];
        for (const file of e.target.files) texts.push(await file.text());
        ta.value = texts.join('\n\n'); preview();
      });
      m.querySelector('[data-copy-prompt]').onclick = async () => { try { await navigator.clipboard.writeText(chatPrompt()); toast(L('Skopiowano polecenie, wklej je w czacie', 'Prompt copied, paste it into the chat')); } catch { m.querySelector('.prompt-box').open = true; toast(L('Zaznacz i skopiuj ręcznie', 'Select and copy it manually')); } };
      m.querySelector('[data-go]').onclick = async () => {
        const ex = existing();
        const over = m.querySelector('[data-overwrite]').checked;
        const items = []; let skipped = 0;
        for (const r of parsed) {
          const old = ex.get(norm(r.title));
          if (old && !over) { skipped++; continue; }
          items.push({ kind: 'recipe', id: old?.id, data: { ...(old?.data || {}), ...r, added: old?.data.added || today() } });
        }
        if (items.length) await db.saveMany(items);
        closeModal(); ctx.go('kuchnia', { tab: 'przepisy' });
        toast(L(`Zaimportowano ${items.length}${skipped ? `, pominięto ${skipped} (już są)` : ''}`, `Imported ${items.length}${skipped ? `, skipped ${skipped} (already there)` : ''}`), 3500);
      };
    },
  });
}

// Powiększone zdjęcie dania (jak podgląd klatki w Migawkach); strzałki przy kilku zdjęciach
function photoViewer(r, ctx) {
  const ph = r.data.photos;
  const show = (i) => {
    const m = openModal(`<div class="lightbox"><img data-blob="${esc(ph[i])}" alt="${esc(r.data.name)}">
      <div class="row-between">${ph.length > 1 ? `<button class="icon-btn" data-nav="${i - 1}" ${i > 0 ? '' : 'disabled'} aria-label="${L('Poprzednie zdjęcie', 'Previous photo')}">${icon('left')}</button>` : '<span></span>'}
      <div class="center"><b>${esc(r.data.name)}</b><small class="muted">${fmtDate(r.data.date, true)}${ph.length > 1 ? ` · ${i + 1}/${ph.length}` : ''}</small></div>
      ${ph.length > 1 ? `<button class="icon-btn" data-nav="${i + 1}" ${i < ph.length - 1 ? '' : 'disabled'} aria-label="${L('Następne zdjęcie', 'Next photo')}">${icon('right')}</button>` : '<span></span>'}</div>
      <div class="center"><button class="btn ghost sm" data-details>${L('Szczegóły dania', 'Dish details')}</button></div></div>`, { wide: true });
    hydrateImages(m);
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-nav]'); if (b && !b.disabled) show(Number(b.dataset.nav));
      if (e.target.closest('[data-details]')) { closeModal(); mealForm({ id: r.id, ...r.data }, ctx); }
    });
    const key = (e) => {
      if (!document.body.contains(m)) return document.removeEventListener('keydown', key);
      if (e.key === 'ArrowLeft' && i > 0) { document.removeEventListener('keydown', key); show(i - 1); }
      if (e.key === 'ArrowRight' && i < ph.length - 1) { document.removeEventListener('keydown', key); show(i + 1); }
    };
    document.addEventListener('keydown', key);
  };
  show(0);
}

export function mount(el, p, ctx) {
  startCookTick(); // żywy licznik na banerze „Gotujesz”
  if (p.add) { history.replaceState(null, '', '#/kuchnia?tab=dziennik'); mealForm({ date: p.d || today() }, ctx); }
  el.addEventListener('click', (e) => {
    // ikona w rogu zdjęcia → powiększone zdjęcie; klik gdziekolwiek indziej → danie
    const z = e.target.closest('[data-zoom]');
    if (z) { e.preventDefault(); const r = db.get(z.dataset.zoom); if (r?.data.photos?.length) photoViewer(r, ctx); return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') mealForm({}, ctx);
    else if (a === 'open') { const r = db.get(t.dataset.id); if (r) mealForm({ id: r.id, ...r.data }, ctx); else ctx.rerender(); }
    else if (a === 'recipe') { const r = db.get(t.dataset.id); if (r) recipeView(r, ctx); else { cookSet(null); ctx.rerender(); } }
    else if (a === 'unplan') { const r = db.get(t.dataset.id); if (!r) return ctx.rerender(); const { plan, ...rest } = r.data; db.save('recipe', rest, r.id).then(() => { ctx.rerender(); toast(L('Usunięto z planu', 'Removed from plan')); }); }
    else if (a === 'cook-planned') {
      const r = db.get(t.dataset.id);
      if (!r) return ctx.rerender();
      mealForm({ unplan: r.id, name: r.data.title, recipeId: r.id, cat: r.data.cat, tags: r.data.tags, link: /^https?:/.test(r.data.source || '') ? r.data.source : '', date: today() }, ctx);
    }
    else if (a === 'new-recipe') addRecipe(ctx);
    else if (a === 'import') importModal(ctx);
  });
  // Szukanie na bieżąco: podmieniamy tylko listę i filtry, a pole zostaje (kursor i klawiatura też)
  el.querySelector('[data-action="search"]')?.addEventListener('input', (e) => {
    p.q = e.target.value;
    const { add, d, ...rest } = p;
    history.replaceState(history.state, '', '#/kuchnia?' + new URLSearchParams(Object.entries({ tab: 'dziennik', ...rest }).filter(([, v]) => v)));
    const next = document.createElement('div');
    next.innerHTML = render(p);
    const live = [...next.querySelectorAll('[data-live]')];
    // karty, które już są, przenosimy ze zdjęciem, żeby nie mrugały
    live.at(-1).querySelectorAll('.meal[data-id]').forEach((n) => { const o = seen.get(n.dataset.id); if (o) n.replaceWith(o); else seen.set(n.dataset.id, n); });
    el.querySelectorAll('[data-live]').forEach((o, i) => o.replaceWith(live[i]));
    hydrateImages(el);
  });
  const seen = new Map([...el.querySelectorAll('.meal[data-id]')].map((n) => [n.dataset.id, n]));
  el.addEventListener('change', (e) => { if (e.target.dataset.action === 'sort') ctx.go('kuchnia', { ...p, tab: 'przepisy', so: e.target.value === 'az' ? '' : e.target.value }); });
}

// Składniki przepisu -> lista zakupów. Rzeczy, które zwykle masz (sól, pieprz…), są odznaczone
// i aplikacja zapamiętuje Twój wybór na następne razy (settings.pantry).
const PANTRY_DEFAULT = ['sól', 'pieprz', 'woda', 'cukier', 'olej', 'oliwa', 'salt', 'pepper', 'water', 'sugar', 'oil'];
const pnorm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');
// „karkówka – ok. 600 g” / „2 łyżki oliwy” → „karkówka” / „oliwy”
const shopKey = (x) => pnorm(x).replace(/^[\d\s,./]+(kg|g|gram\w*|ml|l|szt\w*|lyzeczk\w*|lyzk\w*|szklank\w*|opak\w*|peczek|zab\w*|tbsp|tsp|cups?|pinch)?\b\.?\s*/i, '') /* \b: „2 limonki” nie traci „l” */.split(/[,(]|\s[–—-]\s/)[0].trim();
// Linie składników przepisu pasujące do pozycji zakupów („Ryż – 1 opakowanie” → „200 g ryżu basmati”).
// Słowa-opakowania (puszka, słoik…) się nie liczą; zostają linie z największą liczbą trafień.
const SHOP_STOP = /^(pusz|opak|sloi|sztu|szt|garsc|pecz|swie|mroz|susz|duz|mal|sredn|lub|oraz|ok|okol|the|and|with|can|pack|fresh)/;
function recipeLines(item, ingr) {
  const stems = shopKey(item).split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !SHOP_STOP.test(w)).map((w) => w.slice(0, Math.min(w.length, 5) - (w.length > 4 ? 1 : 0)));
  if (!stems.length) return [];
  const scored = ingr.filter((l) => !l.startsWith('# ')).map((l) => { const ws = pnorm(l).split(/[^a-z0-9]+/); return [l, stems.filter((s) => ws.some((w) => w.startsWith(s))).length]; }).filter(([, n]) => n > 0);
  const best = Math.max(0, ...scored.map(([, n]) => n));
  return scored.filter(([, n]) => n === best).map(([l]) => l).slice(0, 3);
}
function shopModal(r, rec, ctx) {
  const s = M.settings();
  const pantry = (s.pantry || PANTRY_DEFAULT).map(pnorm);
  // osobna lista zakupów z przepisu (bez wody, ilości „do kupienia”); starsze przepisy – składniki
  const fromShop = !!r.shop?.length, ingr = r.ingredients || [];
  const items = fromShop ? [...r.shop] : ingr.filter((x) => !x.startsWith('# ') && !/^[\d\s,./½¼¾–-]*(ml|l|szklank\w*|cups?)?\s*(wod[ayęe]|wrzątk\w*|water)\b/i.test(x.trim()));
  // całe słowo (żeby "sól" nie łapało "fasoli")
  const isPantry = (x) => { const words = pnorm(x).split(/[^a-z0-9]+/); return pantry.some((p) => p && (p.includes(' ') ? pnorm(x).includes(p) : words.includes(p))); };
  const back = () => { const fresh = rec && db.get(rec.id); if (fresh && ctx) recipeView(fresh, ctx); else closeModal(); };
  openModal(`<h2>${ico('cart')} ${esc(r.title)}</h2>
    <p class="muted small">${L('Odznacz to, co masz w domu.', 'Untick what you already have.')}${fromShop ? ` ${L('Szarym drukiem – ile jest w przepisie.', 'In grey – how much the recipe uses.')}` : ''}</p>
    <ul class="shop-pick">${items.map((x, i) => { const hint = fromShop ? recipeLines(x, ingr) : []; return `<li><label><input type="checkbox" data-i="${i}" ${isPantry(x) ? '' : 'checked'}><span>${esc(x)}${hint.length ? `<small class="sp-recipe">${L('w przepisie', 'in recipe')}: ${hint.map(esc).join(' · ')}</small>` : ''}</span></label></li>`; }).join('')}</ul>
    <div class="form-actions">${rec && ctx ? `<button type="button" class="btn ghost" data-back>${icon('left', 16)} ${L('Wróć do przepisu', 'Back to recipe')}</button>` : ''}<button class="btn" data-go>${L('Dodaj zaznaczone', 'Add selected')}</button></div>`, {
    onMount(m) {
      m.querySelector('[data-back]')?.addEventListener('click', back);
      m.querySelector('[data-go]').onclick = async () => {
        const boxes = [...m.querySelectorAll('[data-i]')];
        const chosen = boxes.filter((b) => b.checked).map((b) => items[Number(b.dataset.i)]);
        // Zapamiętaj: odznaczone -> "mam w domu", zaznaczone -> usuń z tej listy
        let p = new Set((M.settings().pantry || PANTRY_DEFAULT).map(pnorm));
        boxes.forEach((b) => { const k = shopKey(items[Number(b.dataset.i)]); if (!k) return; if (b.checked) [...p].forEach((x) => { if (k.includes(x) || x.includes(k)) p.delete(x); }); else p.add(k); });
        await db.saveSettings({ ...M.settings(), pantry: [...p] });
        if (!chosen.length) { toast(L('Nic nie zaznaczono', 'Nothing selected')); return; }
        const { added, dup } = await addItems(chosen, r.title);
        back(); // zostajesz w przepisie
        toast(L(`Na liście zakupów: +${added}${dup ? ` (zwiększono ilość: ${dup})` : ''}`, `On the shopping list: +${added}${dup ? ` (quantity increased: ${dup})` : ''}`), 3000);
      };
    },
  });
}

// Notatki przepisu: każda linia to osobny punkt; „Temat: treść” – temat pogrubiony.
// Linia kończąca się dwukropkiem (bez treści) to nagłówek grupy.
function notesHtml(text) {
  const lines = String(text || '').split('\n').map((s) => s.trim().replace(/^(?:[-*•–]|\d+[.)])\s+/, '').replace(/\*\*(.+?)\*\*/g, '$1')).filter(Boolean);
  if (lines.length < 2 && !/^[^:]{2,30}:\s/.test(lines[0] || '')) return `<p>${esc(lines[0] || '')}</p>`;
  return `<ul class="note-list">${lines.map((l) => {
    if (/^[^:]{2,40}:$/.test(l)) return `<li class="note-head">${esc(l.slice(0, -1))}</li>`;
    const m = l.match(/^([^:]{2,30}):\s+(.+)$/);
    return `<li>${m ? `<b>${esc(m[1])}:</b> ${esc(m[2])}` : esc(l)}</li>`;
  }).join('')}</ul>`;
}

// Kroki przepisu. Z etapami („# Przygotowanie składników (10–15 min)”) każdy etap to osobny blok
// z numerem, czasem i własną listą podkroków; bez etapów – zwykła numerowana lista.
// „Cebula: obierz…” – to, czego dotyczy krok, jest pogrubione.
function stepsHtml(list) {
  const label = (s) => { const m = s.match(/^([^:]{2,28}):\s+(.+)$/); return m ? `<b>${esc(m[1])}:</b> ${esc(m[2])}` : esc(s); };
  const stages = [];
  for (const x of list) {
    if (x.startsWith('# ')) { stages.push({ title: x.slice(2), steps: [] }); continue; }
    if (!stages.length) stages.push({ title: null, steps: [] });
    stages[stages.length - 1].steps.push(x);
  }
  let n = 0;
  const li = (s) => `<li data-step data-n="${++n}">${label(s)}</li>`;
  if (stages.length === 1 && !stages[0].title) return `<ol class="steps">${stages[0].steps.map(li).join('')}</ol>`;
  let k = 0;
  return `<div class="stages">${stages.map((st) => {
    // czas w nawiasie albo po myślniku na końcu nazwy etapu: „Duszenie (40 min)”, „Duszenie – 40 min”
    const t = st.title?.match(/\s*(?:\(([^)]*\d[^)]*)\)|[–—-]\s*(\d[^–—-]*(?:min|h|godz)[^–—-]*))\s*$/i);
    const name = (t ? st.title.slice(0, t.index) : st.title || '').replace(/^\d+[.)]\s*/, '');
    n = 0;
    return `<section class="stage">${st.title ? `<h4 class="stage-h"><span class="stage-n">${++k}</span><span>${esc(name)}</span>${t ? `<span class="stage-t">${ico('clock')} ${esc((t[1] || t[2]).trim())}</span>` : ''}</h4>` : ''}
      <ol class="steps">${st.steps.map(li).join('')}</ol></section>`;
  }).join('')}</div>`;
}

// PDF przepisu: czysta strona do druku w nowej karcie; w oknie drukowania „Zapisz jako PDF”.
// Przez druk przeglądarki polskie znaki zawsze są poprawne i nie trzeba żadnej biblioteki.
function printRecipe(r) {
  const meta = [r.time && `${L('Czas', 'Time')}: ${r.time}`, r.servings && `${r.servings} ${plural(Number(r.servings) || 2, 'porcja', 'porcje', 'porcji', ['serving', 'servings'])}`, CATS[r.cat]].filter(Boolean).map(esc).join(' · ');
  const ingr = (r.ingredients || []).map((x) => (x.startsWith('# ') ? `</ul><h4>${esc(x.slice(2))}</h4><ul class="ingr">` : `<li>${esc(x)}</li>`)).join('');
  const html = `<!doctype html><html lang="${L('pl', 'en')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(r.title)}</title><style>
  @page { margin: 16mm 15mm; }
  body { font: 11.5pt/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1f1d1a; max-width: 720px; margin: 24px auto; padding: 0 16px; }
  h1 { font-size: 22pt; line-height: 1.15; margin: 0 0 6px; } .meta { color: #6b665e; margin: 0 0 4px; } .tags { color: #6b665e; font-size: 10pt; margin: 0 0 12px; }
  .intro { margin: 10px 0 0; } h2 { font-size: 14pt; margin: 22px 0 8px; padding-bottom: 4px; border-bottom: 1.5px solid #e11d48; }
  h4 { margin: 10px 0 2px; font-size: 9.5pt; text-transform: uppercase; letter-spacing: .05em; color: #6b665e; }
  ul.ingr { columns: 2; column-gap: 28px; margin: 0; padding-left: 18px; } ul.ingr li { break-inside: avoid; margin: 2px 0; }
  .stage { break-inside: avoid; margin: 0 0 12px; } .stage h3 { font-size: 12pt; margin: 0 0 4px; display: flex; gap: 10px; } .stage h3 .t { margin-left: auto; color: #6b665e; font-weight: 600; }
  ol { margin: 0; padding-left: 22px; } ol li { margin: 3px 0; } .notes li { margin: 3px 0; }
  .hint { color: #6b665e; font-size: 10pt; margin-top: 28px; } @media print { .hint { display: none; } body { margin: 0; } }
</style></head><body>
<h1>${esc(r.title)}</h1>${meta ? `<p class="meta">${meta}</p>` : ''}${r.tags ? `<p class="tags">${esc(r.tags)}</p>` : ''}${r.intro ? `<p class="intro">${esc(r.intro)}</p>` : ''}
${r.ingredients?.length ? `<h2>${L('Składniki', 'Ingredients')}</h2><div class="ingr-wrap"><ul class="ingr">${ingr}</ul></div>` : ''}
${r.steps?.length ? `<h2>${L('Przygotowanie', 'Method')}</h2>${stepsHtml(r.steps)}` : ''}
${r.notes ? `<h2>${L('Notatki', 'Notes')}</h2><div class="notes">${notesHtml(r.notes)}</div>` : ''}
${r.source ? `<p class="meta" style="margin-top:20px">${L('Źródło', 'Source')}: ${esc(r.source)}</p>` : ''}
<p class="hint">${L('Jeśli okno drukowania się nie otworzyło: menu przeglądarki → Drukuj → Zapisz jako PDF.', 'If the print dialog didn’t open: browser menu → Print → Save as PDF.')}</p>
<script>window.onload = () => setTimeout(() => window.print(), 300);<\/script></body></html>`
    // etapy w wersji do druku: bez kółek i klikania
    .replace(/<section class="stage">/g, '<div class="stage">').replace(/<\/section>/g, '</div>')
    .replace(/<h4 class="stage-h"><span class="stage-n">(\d+)<\/span><span>(.*?)<\/span>(?:<span class="stage-t"><svg.*?<\/svg> (.*?)<\/span>)?<\/h4>/g, (_, n, name, t) => `<h3>${n}. ${name}${t ? `<span class="t">${t}</span>` : ''}</h3>`)
    .replace(/ data-step data-n="\d+"/g, '');
  const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = window.open(url, '_blank');
  if (!w) toast(L('Przeglądarka zablokowała nową kartę – zezwól na wyskakujące okna dla tej strony.', 'The browser blocked the new tab – allow pop-ups for this site.'), 6000);
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
