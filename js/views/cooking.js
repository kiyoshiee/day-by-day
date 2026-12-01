// Widok "Kuchnia": dziennik gotowania (zdjęcia, oceny co pół gwiazdki, werdykt)
// + książka przepisów z importem/eksportem w Markdown (np. z czatu).

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { stars } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills, bindStars, compressImage, hydrateImages, emptyState, downloadText } from '../ui.js';
import { today, fmtDate, esc, num, uid, sum, groupBy } from '../util.js';
import { parseRecipes, toMarkdown, allToMarkdown, linesToList, listToLines, CHAT_PROMPT, RECIPE_CATS } from '../recipes.js';

const VERDICT = { again: 'Wracam do tego', maybe: 'Może kiedyś', never: 'Nigdy więcej' };
const VERDICT_SHORT = { again: 'wracam', maybe: 'może', never: 'nigdy' };
const CATS = RECIPE_CATS;

const norm = (s) => (s || '').trim().toLowerCase();
const fmtR = (r) => (r ? (Math.round(r * 10) / 10).toFixed(1).replace('.', ',') : '–');
const slug = (s) => norm(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'przepis';

// Dania ugotowane z danego przepisu (powiązane albo o tej samej nazwie).
const mealsOf = (rec, meals = db.list('meal')) => meals.filter((m) => m.data.recipeId === rec.id || norm(m.data.name) === norm(rec.data.title))
  .sort((a, b) => b.data.date.localeCompare(a.data.date));
const avgRating = (ms) => { const r = ms.filter((m) => m.data.rating); return r.length ? sum(r.map((m) => m.data.rating)) / r.length : null; };

export function render(p) {
  const tab = p.tab === 'przepisy' ? 'przepisy' : 'dziennik';
  const meals = db.list('meal').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const recipes = db.list('recipe').sort((a, b) => a.data.title.localeCompare(b.data.title, 'pl'));
  const t = today();
  const rated = meals.filter((m) => m.data.rating);
  const avg = rated.length ? sum(rated.map((m) => m.data.rating)) / rated.length : null;
  const byName = Object.values(groupBy(meals, (m) => norm(m.data.name))).map((g) => ({ name: g[0].data.name, n: g.length }))
    .sort((a, b) => b.n - a.n);
  const head = `<header class="page-head"><div><p class="eyebrow">Gotowanie</p><h1>${esc(pageTitle('kuchnia', 'Kuchnia'))}</h1></div>
    <div class="head-actions">${tab === 'przepisy'
      ? `<button class="btn ghost" data-action="import">${icon('upload', 18)} Import</button><button class="btn ghost" data-action="export-all" ${recipes.length ? '' : 'disabled'}>${icon('download', 18)} Eksport</button><button class="btn" data-action="new-recipe">${icon('plus', 18)} Przepis</button>`
      : `<button class="btn" data-action="add">${icon('camera', 18)} Ugotowałem</button>`}</div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>W tym miesiącu</small><strong>${meals.filter((m) => m.data.date.startsWith(t.slice(0, 7))).length}</strong><span class="muted small">dań</span></div>
    <div class="card kpi"><small>Wszystkich dań</small><strong>${meals.length}</strong><span class="muted small">${byName.length} różnych</span></div>
    <div class="card kpi"><small>Średnia ocena</small><strong>${avg ? fmtR(avg) : '–'}</strong>${avg ? stars(avg) : ''}</div>
    <div class="card kpi"><small>Przepisy</small><strong>${recipes.length}</strong><span class="muted small">${recipes.filter((r) => !mealsOf(r, meals).length).length} jeszcze nie gotowanych</span></div>
  </div>
  <div class="seg block"><a href="#/kuchnia" class="${tab === 'dziennik' ? 'on' : ''}">Dziennik</a><a href="#/kuchnia?tab=przepisy" class="${tab === 'przepisy' ? 'on' : ''}">Przepisy</a></div>`;
  return head + (tab === 'przepisy' ? recipesTab(p, recipes, meals) : journalTab(p, meals, byName));
}

function journalTab(p, meals, byName) {
  const f = p.f || 'all';
  const q = norm(p.q);
  const t = today();
  const filtered = meals.filter((m) => {
    if (f === 'top' && !(m.data.rating >= 4)) return false;
    if (VERDICT[f] && m.data.verdict !== f) return false;
    if (q && !norm(m.data.name).includes(q) && !norm(m.data.tags).includes(q)) return false;
    return true;
  });
  const favs = byName.filter((x) => x.n > 1).slice(0, 5);
  const chip = (k, l) => `<a class="chip${f === k ? ' on' : ''}" href="#/kuchnia?f=${k}">${l}</a>`;
  return `${favs.length ? `<div class="card"><h3>Najczęściej gotowane</h3><div class="fav-row">${favs.map((x) => `<a class="chip" href="#/kuchnia?q=${encodeURIComponent(x.name)}">${esc(x.name)} <b>${x.n}×</b></a>`).join('')}</div></div>` : ''}
  <div class="filter-bar">
    <div class="chips">${chip('all', 'Wszystkie')}${chip('top', '★ 4+')}${chip('again', 'Wracam')}${chip('maybe', 'Może')}${chip('never', 'Nigdy więcej')}</div>
    <input class="search" type="search" placeholder="Szukaj dania…" value="${esc(p.q || '')}" data-action="search">
  </div>
  ${filtered.length ? `<div class="meal-grid">${filtered.map((m) => `<button class="meal" data-action="open" data-id="${m.id}">
      <span class="meal-img">${m.data.photos?.length ? `<img data-blob="${esc(m.data.photos[0])}" alt="">` : `<span class="no-img">${icon('cook', 32)}</span>`}
        ${m.data.verdict ? `<span class="verdict v-${m.data.verdict}">${VERDICT_SHORT[m.data.verdict]}</span>` : ''}</span>
      <span class="meal-body"><b>${esc(m.data.name)}</b><span class="row-between">${stars(m.data.rating || 0)}<small class="muted">${fmtDate(m.data.date, !m.data.date.startsWith(t.slice(0, 4)))}</small></span></span>
    </button>`).join('')}</div>` : `<div class="card">${emptyState(meals.length ? 'Nic nie pasuje do filtra.' : 'Ugotuj coś, zrób zdjęcie i oceń. Za pół roku będziesz wiedział, do czego wracać.')}</div>`}`;
}

function recipesTab(p, recipes, meals) {
  const q = norm(p.q);
  const c = CATS[p.c] ? p.c : '';
  const list = recipes.filter((r) => (!c || r.data.cat === c) && (!q || norm(r.data.title).includes(q) || norm(r.data.tags).includes(q) || (r.data.ingredients || []).some((x) => norm(x).includes(q))));
  const usedCats = Object.keys(CATS).filter((k) => recipes.some((r) => r.data.cat === k));
  const href = (o) => '#/kuchnia?' + new URLSearchParams(Object.entries({ tab: 'przepisy', c, q: p.q, ...o }).filter(([, v]) => v)).toString();
  const cards = list.map((r) => {
    const ms = mealsOf(r, meals);
    const photo = ms.find((m) => m.data.photos?.length)?.data.photos[0];
    const a = avgRating(ms);
    return `<button class="meal recipe" data-action="recipe" data-id="${r.id}">
      <span class="meal-img">${photo ? `<img data-blob="${esc(photo)}" alt="">` : `<span class="no-img">${icon('book', 30)}</span>`}
        ${ms.length ? `<span class="verdict v-again">${ms.length}× ugotowane</span>` : '<span class="verdict v-new">nowy</span>'}</span>
      <span class="meal-body"><b>${esc(r.data.title)}</b>
        <small class="muted">${esc([r.data.time, r.data.servings ? r.data.servings + ' porcje' : '', CATS[r.data.cat]].filter(Boolean).join(' · '))}</small>
        ${a ? `<span class="row-between">${stars(a, { showNum: true })}</span>` : ''}
        ${r.data.tags ? `<span class="tag-row">${r.data.tags.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4).map((x) => `<span class="link-tag">${esc(x)}</span>`).join('')}</span>` : ''}</span>
    </button>`;
  }).join('');
  return `<div class="filter-bar">
    <div class="chips">${usedCats.length ? `<a class="chip${!c ? ' on' : ''}" href="${href({ c: '' })}">Wszystkie <b>${recipes.length}</b></a>${usedCats.map((k) => `<a class="chip${c === k ? ' on' : ''}" href="${href({ c: k })}">${CATS[k]}</a>`).join('')}` : ''}</div>
    <input class="search" type="search" placeholder="Szukaj przepisu lub składnika…" value="${esc(p.q || '')}" data-action="search">
  </div>
  ${list.length ? `<div class="meal-grid">${cards}</div>` : `<div class="card">${emptyState(recipes.length ? 'Nic nie pasuje do filtra.' : 'Nie masz jeszcze przepisów. Zaimportuj plik .md z czatu albo wpisz przepis ręcznie.', `<div class="form-actions"><button class="btn ghost" data-action="import">${icon('upload', 16)} Import</button><button class="btn" data-action="new-recipe">${icon('plus', 16)} Nowy przepis</button></div>`)}</div>`}`;
}

// ---------- Dziennik: formularz dania ----------
function mealForm(m = {}, ctx) {
  let photos = [...(m.photos || [])];
  const newBlobs = new Map(); // ścieżka -> blob (jeszcze niezapisane)
  const removed = [];
  const history = m.name ? db.list('meal').filter((x) => norm(x.data.name) === norm(m.name) && x.id !== m.id).sort((a, b) => b.data.date.localeCompare(a.data.date)) : [];
  const names = [...new Set(db.list('meal').map((x) => x.data.name))];
  const recipes = db.list('recipe').sort((a, b) => a.data.title.localeCompare(b.data.title, 'pl'));
  const recipeId = m.recipeId || recipes.find((r) => m.name && norm(r.data.title) === norm(m.name))?.id || '';

  const photosHtml = () => photos.map((ph) => `<span class="ph"><img ${newBlobs.has(ph) ? `src="${URL.createObjectURL(newBlobs.get(ph))}"` : `data-blob="${esc(ph)}"`} alt=""><button type="button" class="ph-x" data-rm="${esc(ph)}" aria-label="Usuń zdjęcie">${icon('close', 14)}</button></span>`).join('')
    + `<label class="ph add">${icon('camera', 26)}<span>Dodaj zdjęcie</span><input type="file" accept="image/*" multiple hidden></label>`;

  openModal(`<h2>${m.id ? esc(m.name) : 'Co ugotowałeś?'}</h2><form class="form">
    <div class="photos">${photosHtml()}</div>
    <label>Danie<input name="name" value="${esc(m.name || '')}" required list="meal-names" placeholder="np. Ramen z boczkiem"><datalist id="meal-names">${[...new Set([...names, ...recipes.map((r) => r.data.title)])].map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <div class="row2"><label>Data<input type="date" name="date" value="${m.date || today()}" required></label>
    <label>Czas przygotowania (min)<input name="minutes" inputmode="numeric" value="${m.minutes || ''}"></label></div>
    <label>Ocena <small class="muted">(kliknij lewą połowę gwiazdki, żeby dać pół)</small></label><input type="hidden" name="rating" value="${m.rating || 0}">${stars(m.rating || 0, { interactive: true })}
    <label>Werdykt</label>${pills('verdict', VERDICT, m.verdict)}
    <label>Rodzaj</label>${pills('cat', CATS, m.cat)}
    ${recipes.length ? `<label>Przepis z książki<select name="recipeId"><option value="">— bez przepisu —</option>${recipes.map((r) => `<option value="${r.id}"${r.id === recipeId ? ' selected' : ''}>${esc(r.data.title)}</option>`).join('')}</select></label>` : ''}
    <label>Przepis (link)<input name="link" type="url" value="${esc(m.link || '')}" placeholder="https://…"></label>
    <label>Notatki: co zmienić następnym razem<textarea name="notes" rows="3" placeholder="np. mniej soli, dłużej dusić, dodać limonkę">${esc(m.notes || '')}</textarea></label>
    <label>Tagi<input name="tags" value="${esc(m.tags || '')}" placeholder="np. azjatyckie, szybkie, na imprezę"></label>
    ${m.link ? `<a class="link-tag" href="${esc(m.link)}" target="_blank" rel="noopener">${icon('link', 12)} otwórz przepis</a>` : ''}
    ${history.length ? `<div class="history"><h4>Gotowane wcześniej (${history.length})</h4>${history.slice(0, 6).map((h) => `<div class="hist-row"><span>${fmtDate(h.data.date)}</span>${stars(h.data.rating || 0)}<small class="muted">${esc((h.data.notes || '').slice(0, 80))}</small></div>`).join('')}</div>` : ''}
    <div class="form-actions">
      ${m.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)}</button><button type="button" class="btn ghost" data-again>${icon('repeat', 16)} Ugotowałem znowu</button>` : ''}
      <button class="btn">Zapisz</button></div>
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
        closeModal(); ctx.rerender(); toast('Zapisano');
      };
      mod.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm('Usunąć to danie razem ze zdjęciami?')) return;
        for (const path of m.photos || []) await db.deleteBlob(path);
        await db.remove(m.id); closeModal(); ctx.rerender();
      });
      mod.querySelector('[data-again]')?.addEventListener('click', () => mealForm({ name: m.name, link: m.link, cat: m.cat, tags: m.tags, recipeId: m.recipeId, notes: '' }, ctx));
    },
  });
}

// ---------- Przepisy ----------
function recipeView(rec, ctx) {
  const r = rec.data;
  const ms = mealsOf(rec);
  const a = avgRating(ms);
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
  openModal(`<div class="recipe-view">
    <p class="eyebrow">${esc(CATS[r.cat] || 'Przepis')}</p><h2 class="recipe-title">${esc(r.title)}</h2>
    <div class="recipe-meta">${r.time ? `<span class="link-tag">⏱ ${esc(r.time)}</span>` : ''}${r.servings ? `<span class="link-tag">🍽 ${esc(r.servings)} porcje</span>` : ''}
      ${(r.tags || '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => `<span class="link-tag">${esc(x)}</span>`).join('')}
      ${r.source ? (isUrl ? `<a class="link-tag" href="${esc(r.source)}" target="_blank" rel="noopener">${icon('link', 12)} źródło</a>` : `<span class="link-tag">źródło: ${esc(r.source)}</span>`) : ''}
      ${ms.length ? `<span class="link-tag">ugotowane ${ms.length}×${a ? ` · ★ ${fmtR(a)}` : ''}</span>` : ''}</div>
    ${r.intro ? `<p class="muted">${esc(r.intro)}</p>` : ''}
    <div class="recipe-cols">
      <section><h3>Składniki</h3>${r.ingredients?.length ? group(r.ingredients, false) : '<p class="muted">brak</p>'}</section>
      <section><h3>Przygotowanie</h3>${r.steps?.length ? group(r.steps, true) : '<p class="muted">brak</p>'}<p class="muted small">Kliknij krok, żeby go odhaczyć.</p></section>
    </div>
    ${r.notes ? `<section class="recipe-notes"><h3>Notatki</h3><p>${esc(r.notes).replace(/\n/g, '<br>')}</p></section>` : ''}
    ${ms.length ? `<div class="history"><h4>Gotowane (${ms.length})</h4>${ms.slice(0, 8).map((h) => `<div class="hist-row"><span>${fmtDate(h.data.date)}</span>${stars(h.data.rating || 0)}<small class="muted">${esc((h.data.notes || '').slice(0, 80))}</small></div>`).join('')}</div>` : ''}
    <div class="form-actions">
      <button type="button" class="btn ghost danger" data-del>${icon('trash', 16)}</button>
      <button type="button" class="btn ghost" data-copy>${icon('copy', 16)} Kopiuj</button>
      <button type="button" class="btn ghost" data-md>${icon('download', 16)} .md</button>
      <button type="button" class="btn ghost" data-edit>${icon('edit', 16)} Edytuj</button>
      <button type="button" class="btn" data-cooked>${icon('camera', 16)} Ugotowałem</button>
    </div></div>`, {
    wide: true,
    onMount(m) {
      m.addEventListener('click', (e) => { const li = e.target.closest('[data-step]'); if (li) li.classList.toggle('done'); });
      m.addEventListener('change', (e) => { if (e.target.type === 'checkbox') e.target.closest('li').classList.toggle('done', e.target.checked); });
      m.querySelector('[data-edit]').onclick = () => recipeForm(rec, ctx);
      m.querySelector('[data-cooked]').onclick = () => mealForm({ name: r.title, recipeId: rec.id, cat: r.cat, tags: r.tags, link: /^https?:/.test(r.source || '') ? r.source : '' }, ctx);
      m.querySelector('[data-md]').onclick = () => downloadText(`${slug(r.title)}.md`, toMarkdown(r));
      m.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(toMarkdown(r)); toast('Skopiowano przepis'); } catch { toast('Nie udało się skopiować'); } };
      m.querySelector('[data-del]').onclick = async () => {
        if (!confirm(`Usunąć przepis „${r.title}”? Ugotowane dania w dzienniku zostaną.`)) return;
        await db.remove(rec.id); closeModal(); ctx.rerender(); toast('Usunięto przepis');
      };
    },
  });
}

function recipeForm(rec, ctx) {
  const r = rec?.data || { title: '', ingredients: [], steps: [] };
  openModal(`<h2>${rec ? 'Edytuj przepis' : 'Nowy przepis'}</h2><form class="form">
    <label>Nazwa<input name="title" value="${esc(r.title)}" required placeholder="np. Shakshuka"></label>
    <div class="row2"><label>Czas<input name="time" value="${esc(r.time || '')}" placeholder="np. 30 min"></label>
    <label>Porcje<input name="servings" value="${esc(r.servings || '')}" placeholder="np. 2"></label></div>
    <label>Rodzaj</label>${pills('cat', CATS, r.cat)}
    <div class="row2"><label>Tagi<input name="tags" value="${esc(r.tags || '')}" placeholder="np. wege, szybkie"></label>
    <label>Źródło<input name="source" value="${esc(r.source || '')}" placeholder="czat, książka albo https://…"></label></div>
    <label>Opis (opcjonalnie)<textarea name="intro" rows="2">${esc(r.intro || '')}</textarea></label>
    <div class="row2 top">
      <label>Składniki: jeden na linię<textarea name="ingredients" rows="10" placeholder="200 g makaronu&#10;2 jajka&#10;# Sos&#10;3 łyżki sosu sojowego">${esc(listToLines(r.ingredients))}</textarea></label>
      <label>Kroki: jeden na linię<textarea name="steps" rows="10" placeholder="Zagotuj wodę.&#10;Ugotuj makaron al dente.">${esc(listToLines(r.steps))}</textarea></label>
    </div>
    <p class="muted small">Linia zaczynająca się od <code>#</code> to nagłówek grupy (np. <code># Sos</code>).</p>
    <label>Notatki<textarea name="notes" rows="3">${esc(r.notes || '')}</textarea></label>
    <div class="form-actions"><button class="btn">Zapisz</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      bindPills(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const data = { ...r, title: d.title.trim(), time: d.time.trim(), servings: d.servings.trim(), cat: d.cat || null, tags: d.tags.trim(), source: d.source.trim(),
          intro: d.intro.trim(), ingredients: linesToList(d.ingredients), steps: linesToList(d.steps), notes: d.notes.trim(), added: r.added || today() };
        const saved = await db.save('recipe', data, rec?.id || null);
        ctx.rerender(); recipeView(saved, ctx); toast('Zapisano przepis');
      };
    },
  });
}

function importModal(ctx) {
  let parsed = [];
  openModal(`<h2>Import przepisów</h2>
  <div class="form">
    <p class="muted">Wklej tekst albo wybierz plik <b>.md</b>, <b>.txt</b> lub <b>.json</b>. Najprościej: poproś czat o eksport w formacie poniżej (przycisk „Kopiuj polecenie”), zapisz odpowiedź jako plik albo wklej ją tutaj.</p>
    <details class="prompt-box"><summary>Polecenie dla czatu i format pliku</summary><pre>${esc(CHAT_PROMPT)}</pre></details>
    <div class="form-actions left"><button type="button" class="btn ghost sm" data-copy-prompt>${icon('copy', 14)} Kopiuj polecenie</button>
      <label class="btn ghost sm">${icon('upload', 14)} Wybierz plik(i)<input type="file" accept=".md,.markdown,.txt,.json,text/*,application/json" multiple hidden data-file></label></div>
    <label>Tekst przepisu(ów)<textarea rows="9" data-text placeholder="# Nazwa przepisu&#10;Porcje: 2&#10;&#10;## Składniki&#10;- …&#10;&#10;## Przygotowanie&#10;1. …"></textarea></label>
    <div class="import-preview" data-preview></div>
    <label class="inline"><input type="checkbox" data-overwrite> Nadpisz istniejące przepisy o tej samej nazwie</label>
    <div class="form-actions"><button type="button" class="btn" data-go disabled>Importuj</button></div>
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
          ? (parsed.length ? `<p class="small"><b>Znaleziono ${parsed.length}</b>:</p><ul class="small">${parsed.map((r) => `<li><b>${esc(r.title)}</b> <span class="muted">· ${r.ingredients.filter((x) => !x.startsWith('# ')).length} składników, ${r.steps.filter((x) => !x.startsWith('# ')).length} kroków${ex.has(norm(r.title)) ? ' · <i>już jest w książce</i>' : ''}</span></li>`).join('')}</ul>`
            : '<p class="small late">Nie rozpoznałem przepisu. Każdy powinien zaczynać się od „# Nazwa” i mieć sekcję „## Składniki” lub „## Przygotowanie”.</p>')
          : '';
      };
      ta.addEventListener('input', preview);
      m.querySelector('[data-file]').addEventListener('change', async (e) => {
        const texts = [];
        for (const file of e.target.files) texts.push(await file.text());
        ta.value = texts.join('\n\n'); preview();
      });
      m.querySelector('[data-copy-prompt]').onclick = async () => { try { await navigator.clipboard.writeText(CHAT_PROMPT); toast('Skopiowano polecenie, wklej je w czacie'); } catch { m.querySelector('.prompt-box').open = true; toast('Zaznacz i skopiuj ręcznie'); } };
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
        toast(`Zaimportowano ${items.length}${skipped ? `, pominięto ${skipped} (już są)` : ''}`, 3500);
      };
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { mealForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/kuchnia'); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') mealForm({}, ctx);
    else if (a === 'open') { const r = db.get(t.dataset.id); mealForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'recipe') recipeView(db.get(t.dataset.id), ctx);
    else if (a === 'new-recipe') recipeForm(null, ctx);
    else if (a === 'import') importModal(ctx);
    else if (a === 'export-all') {
      const list = db.list('recipe').sort((x, y) => x.data.title.localeCompare(y.data.title, 'pl')).map((r) => r.data);
      downloadText(`przepisy-${today()}.md`, allToMarkdown(list));
    }
  });
  const s = el.querySelector('[data-action="search"]');
  const go = () => ctx.go('kuchnia', p.tab === 'przepisy' ? { tab: 'przepisy', c: p.c, q: s.value.trim() } : { f: p.f, q: s.value.trim() });
  s.addEventListener('change', go);
  s.addEventListener('search', go);
}
