// Widok "Kuchnia": dziennik gotowania ze zdjęciami, ocenami i werdyktem "wracam / nigdy więcej".

import * as db from '../db.js';
import { stars } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills, bindStars, compressImage, hydrateImages, emptyState } from '../ui.js';
import { today, fmtDate, esc, num, uid, sum, groupBy } from '../util.js';

const VERDICT = { again: 'Wracam do tego', maybe: 'Może kiedyś', never: 'Nigdy więcej' };
const VERDICT_SHORT = { again: 'wracam', maybe: 'może', never: 'nigdy' };
const CATS = { breakfast: 'Śniadanie', lunch: 'Obiad', dinner: 'Kolacja', dessert: 'Deser', snack: 'Przekąska', other: 'Inne' };

const norm = (s) => (s || '').trim().toLowerCase();

export function render(p) {
  const meals = db.list('meal').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const f = p.f || 'all';
  const q = norm(p.q);
  const filtered = meals.filter((m) => {
    if (f === 'top' && !(m.data.rating >= 4)) return false;
    if (VERDICT[f] && m.data.verdict !== f) return false;
    if (q && !norm(m.data.name).includes(q) && !norm(m.data.tags).includes(q)) return false;
    return true;
  });
  const t = today();
  const thisMonth = meals.filter((m) => m.data.date.startsWith(t.slice(0, 7)));
  const rated = meals.filter((m) => m.data.rating);
  const avg = rated.length ? sum(rated.map((m) => m.data.rating)) / rated.length : null;
  const byName = Object.values(groupBy(meals, (m) => norm(m.data.name))).map((g) => ({ name: g[0].data.name, n: g.length, avg: sum(g.map((m) => m.data.rating || 0)) / (g.filter((m) => m.data.rating).length || 1) }))
    .sort((a, b) => b.n - a.n || b.avg - a.avg);
  const favs = byName.filter((x) => x.n > 1).slice(0, 5);
  const chip = (k, l) => `<a class="chip${f === k ? ' on' : ''}" href="#/kuchnia?f=${k}">${l}</a>`;

  return `<header class="page-head"><div><p class="eyebrow">Gotowanie</p><h1>Kuchnia</h1></div>
    <div class="head-actions"><button class="btn" data-action="add">${icon('camera', 18)} Ugotowałem</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>W tym miesiącu</small><strong>${thisMonth.length}</strong><span class="muted small">dań</span></div>
    <div class="card kpi"><small>Wszystkich dań</small><strong>${meals.length}</strong><span class="muted small">${byName.length} różnych</span></div>
    <div class="card kpi"><small>Średnia ocena</small><strong>${avg ? avg.toFixed(1).replace('.', ',') : '–'}</strong>${avg ? stars(Math.round(avg)) : ''}</div>
    <div class="card kpi"><small>Do powtórki</small><strong>${meals.filter((m) => m.data.verdict === 'again').length}</strong><span class="muted small">oznaczonych „wracam”</span></div>
  </div>
  ${favs.length ? `<div class="card"><h3>Najczęściej gotowane</h3><div class="fav-row">${favs.map((x) => `<a class="chip" href="#/kuchnia?q=${encodeURIComponent(x.name)}">${esc(x.name)} <b>${x.n}×</b></a>`).join('')}</div></div>` : ''}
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

function mealForm(m = {}, ctx) {
  let photos = [...(m.photos || [])];
  const newBlobs = new Map(); // ścieżka -> blob (jeszcze niezapisane)
  const removed = [];
  const history = m.name ? db.list('meal').filter((x) => norm(x.data.name) === norm(m.name) && x.id !== m.id).sort((a, b) => b.data.date.localeCompare(a.data.date)) : [];
  const names = [...new Set(db.list('meal').map((x) => x.data.name))];

  const photosHtml = () => photos.map((ph) => `<span class="ph"><img ${newBlobs.has(ph) ? `src="${URL.createObjectURL(newBlobs.get(ph))}"` : `data-blob="${esc(ph)}"`} alt=""><button type="button" class="ph-x" data-rm="${esc(ph)}" aria-label="Usuń zdjęcie">${icon('close', 14)}</button></span>`).join('')
    + `<label class="ph add">${icon('camera', 26)}<span>Dodaj zdjęcie</span><input type="file" accept="image/*" multiple hidden></label>`;

  openModal(`<h2>${m.id ? esc(m.name) : 'Co ugotowałeś?'}</h2><form class="form">
    <div class="photos">${photosHtml()}</div>
    <label>Danie<input name="name" value="${esc(m.name || '')}" required list="meal-names" placeholder="np. Ramen z boczkiem"><datalist id="meal-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <div class="row2"><label>Data<input type="date" name="date" value="${m.date || today()}" required></label>
    <label>Czas przygotowania (min)<input name="minutes" inputmode="numeric" value="${m.minutes || ''}"></label></div>
    <label>Ocena</label><input type="hidden" name="rating" value="${m.rating || 0}">${stars(m.rating || 0, { interactive: true })}
    <label>Werdykt</label>${pills('verdict', VERDICT, m.verdict)}
    <label>Rodzaj</label>${pills('cat', CATS, m.cat)}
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
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        for (const [path, blob] of newBlobs) await db.putBlob(path, blob);
        for (const path of removed) await db.deleteBlob(path);
        await db.save('meal', { date: d.date, name: d.name.trim(), minutes: num(d.minutes), rating: Number(d.rating) || 0, verdict: d.verdict || null, cat: d.cat || null, link: d.link.trim(), notes: d.notes.trim(), tags: d.tags.trim(), photos }, m.id || null);
        closeModal(); ctx.rerender(); toast('Zapisano');
      };
      mod.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm('Usunąć to danie razem ze zdjęciami?')) return;
        for (const path of m.photos || []) await db.deleteBlob(path);
        await db.remove(m.id); closeModal(); ctx.rerender();
      });
      mod.querySelector('[data-again]')?.addEventListener('click', () => mealForm({ name: m.name, link: m.link, cat: m.cat, tags: m.tags, notes: '' }, ctx));
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { mealForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/kuchnia'); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    if (t.dataset.action === 'add') mealForm({}, ctx);
    else if (t.dataset.action === 'open') { const r = db.get(t.dataset.id); mealForm({ id: r.id, ...r.data }, ctx); }
  });
  const s = el.querySelector('[data-action="search"]');
  s.addEventListener('change', () => ctx.go('kuchnia', { f: p.f, q: s.value.trim() }));
  s.addEventListener('search', () => ctx.go('kuchnia', { f: p.f, q: s.value.trim() }));
}
