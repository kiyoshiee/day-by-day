// Widok "Geocaching": wyjścia (ile znalezionych / DNF, gdzie, zdjęcia), zapamiętane skrytki
// (ulubione z FP, linki do geocaching.com, D/T, zdjęcia), kamienie milowe, wykresy.
//
// Rekordy:  geo:<id>   -> { date, finds, dnf, place, km, note, photos[] }
//           cache:<id> -> { gc, name, type, d, t, date, fav, note, photos[] }
// Ustawienia: settings.geoCfg = { before: liczba znalezień sprzed zapisywania tutaj }

import * as db from '../db.js';
import * as M from '../model.js';
import { barChart, yearHeatmap } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills, compressImage, hydrateImages, emptyState } from '../ui.js';
import { today, addDays, fmtDate, esc, num, uid, sum, MONTHS_SHORT } from '../util.js';
import { L, plural } from '../i18n.js';

const TYPES = () => ({
  trad: [L('Tradycyjna', 'Traditional'), '#16a34a'], multi: ['Multi', '#d97706'], mystery: [L('Zagadka (Mystery)', 'Mystery'), '#2563eb'],
  letter: ['Letterbox', '#0891b2'], wherigo: ['Wherigo', '#4f46e5'], earth: ['EarthCache', '#92400e'], virtual: [L('Wirtualna', 'Virtual'), '#a855f7'],
  event: [L('Wydarzenie', 'Event'), '#e11d48'], lab: ['Adventure Lab', '#0ea5e9'], other: [L('Inna', 'Other'), '#64748b'],
});
const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
const cfg = () => ({ before: 0, ...(M.settings().geoCfg || {}) });
const gcUrl = (gc) => (/^GC[0-9A-Z]+$/i.test(gc || '') ? `https://coord.info/${gc.toUpperCase()}` : null);
const finds = (x) => Number(x.finds) || 0;

export function render(p) {
  const tab = p.tab === 'skrytki' ? 'skrytki' : 'wyjscia';
  const t = today();
  const outs = db.list('geo').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const caches = db.list('cache').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const total = cfg().before + sum(outs.map((o) => finds(o.data)));
  const yr = t.slice(0, 4);
  const yearOuts = outs.filter((o) => o.data.date.startsWith(yr));
  const yearFinds = sum(yearOuts.map((o) => finds(o.data)));
  const favs = caches.filter((c) => c.data.fav);
  const next = MILESTONES.find((m) => m > total) || Math.ceil((total + 1) / 1000) * 1000;
  const prev = [...MILESTONES].reverse().find((m) => m <= total) || 0;
  const months = [...Array(12)].map((_, i) => { const d = new Date(Number(yr), Number(t.slice(5, 7)) - 1 - (11 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const perMonth = months.map((m) => sum(outs.filter((o) => o.data.date.startsWith(m)).map((o) => finds(o.data))));
  const best = outs.reduce((b, o) => (finds(o.data) > (b ? finds(b.data) : 0) ? o : b), null);
  const types = TYPES();
  const f = p.f || '';

  const outsHtml = outs.length ? `<ul class="session-list">${outs.slice(0, 100).map((o) => `<li><button data-action="out" data-id="${o.id}">
      <span class="run-date">${Number(o.data.date.slice(8))}<small>${MONTHS_SHORT[Number(o.data.date.slice(5, 7)) - 1]}</small></span>
      <span class="run-main"><span><b>${finds(o.data)}</b> ${plural(finds(o.data), 'znaleziona', 'znalezione', 'znalezionych', ['find', 'finds'])}${o.data.dnf ? ` · ${o.data.dnf} DNF` : ''}${o.data.place ? ` · ${esc(o.data.place)}` : ''}${o.data.km ? ` · ${o.data.km} km` : ''}</span>
      <small class="muted">${esc((o.data.note || '').slice(0, 140))}</small></span>
      ${o.data.photos?.length ? `<span class="out-thumb"><img data-blob="${esc(o.data.photos[0])}" alt=""></span>` : ''}</button></li>`).join('')}</ul>`
    : emptyState(L('Zapisz pierwsze wyjście: ile skrytek, gdzie, kilka zdjęć.', 'Log your first outing: how many caches, where, a few photos.'));

  const shown = caches.filter((c) => !f || (f === 'fav' ? c.data.fav : c.data.type === f));
  const usedTypes = Object.keys(types).filter((k) => caches.some((c) => c.data.type === k));
  const cachesHtml = `<div class="chips"><a class="chip${!f ? ' on' : ''}" href="#/geo?tab=skrytki">${L('Wszystkie', 'All')} <b>${caches.length}</b></a>
      <a class="chip${f === 'fav' ? ' on' : ''}" href="#/geo?tab=skrytki&f=fav">★ FP <b>${favs.length}</b></a>
      ${usedTypes.map((k) => `<a class="chip${f === k ? ' on' : ''}" style="--c:${types[k][1]}" href="#/geo?tab=skrytki&f=${k}"><span class="dot"></span>${types[k][0]}</a>`).join('')}</div>
    ${shown.length ? `<div class="meal-grid">${shown.map((c) => { const ty = types[c.data.type] || types.other; return `<button class="meal cache" data-action="cache" data-id="${c.id}" style="--c:${ty[1]}">
      <span class="meal-img">${c.data.photos?.length ? `<img data-blob="${esc(c.data.photos[0])}" alt="">` : `<span class="no-img cache-ph">${icon('geo', 34)}</span>`}
        ${c.data.fav ? '<span class="verdict v-fav">★ FP</span>' : ''}${c.data.dnf ? '<span class="verdict v-never">DNF</span>' : ''}</span>
      <span class="meal-body"><b>${esc(c.data.name || c.data.gc || '?')}</b>
        <small class="muted"><span class="type-dot"></span>${esc(ty[0])}${c.data.gc ? ` · ${esc(c.data.gc.toUpperCase())}` : ''}${c.data.d ? ` · D${c.data.d}/T${c.data.t || '?'}` : ''}</small>
        <small class="muted">${c.data.date ? fmtDate(c.data.date) : ''}</small></span></button>`; }).join('')}</div>`
      : `<div class="card">${emptyState(caches.length ? L('Nic nie pasuje do filtra.', 'Nothing matches the filter.') : L('Tu zapisuj skrytki, które warto zapamiętać: ulubione (FP), najładniejsze miejsca, sprytne pojemniki. Ze zdjęciem i linkiem.', 'Save the caches worth remembering here: favourites (FP), beautiful spots, clever containers. With a photo and a link.'))}</div>`}`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Skarby w terenie', 'Treasure in the wild')}</p><h1>${esc(M.pageTitle('geo', 'Geocaching'))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="new-cache">${icon('star', 18)} ${L('Skrytka', 'Cache')}</button><button class="btn" data-action="new-out">${icon('plus', 18)} ${L('Wyjście', 'Outing')}</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Wszystkie znalezione', 'Total finds')}</small><strong>${total}</strong><span class="muted small"><a href="#" data-action="cfg" class="link-btn">${cfg().before ? L(`w tym ${cfg().before} sprzed aplikacji`, `incl. ${cfg().before} before the app`) : L('ustaw stan początkowy', 'set starting count')}</a></span></div>
    <div class="card kpi"><small>${L('W tym roku', 'This year')}</small><strong>${yearFinds}</strong><span class="muted small">${yearOuts.length} ${plural(yearOuts.length, 'wyjście', 'wyjścia', 'wyjść', ['outing', 'outings'])}</span></div>
    <div class="card kpi"><small>${L('Ulubione (FP)', 'Favourites (FP)')}</small><strong>${favs.length}</strong>${best ? `<span class="muted small">${L('rekord dnia', 'best day')}: ${finds(best.data)}</span>` : ''}</div>
    <div class="card kpi"><small>${L('Do', 'Next:')} ${next}</small><strong>${next - total}</strong><span class="pbar"><span style="width:${Math.round(((total - prev) / Math.max(1, next - prev)) * 100)}%;background:#84cc16"></span></span><span class="muted small">${L('zostało', 'to go')}</span></div>
  </div>
  <div class="stack">
    <div class="card"><h3>${L('Znalezione miesięcznie', 'Finds per month')}</h3>${barChart({ values: perMonth, labels: months.map((m) => MONTHS_SHORT[Number(m.slice(5)) - 1]), color: '#84cc16', height: 150, highlightLast: true })}</div>
    <div class="panel-dark"><h3>${L('Dni z geocachingiem', 'Caching days')} ${yr}</h3><div class="heat-wrap">${yearHeatmap(Number(yr), (d) => { const n = sum(outs.filter((o) => o.data.date === d).map((o) => finds(o.data) || 0.5)); return n ? Math.min(1, 0.35 + n / 10) : null; }, { color: '#84cc16' })}</div></div>
  </div>
  <div class="seg block"><a href="#/geo" class="${tab === 'wyjscia' ? 'on' : ''}">${L('Wyjścia', 'Outings')}</a><a href="#/geo?tab=skrytki" class="${tab === 'skrytki' ? 'on' : ''}">${L('Skrytki', 'Caches')}</a></div>
  ${tab === 'wyjscia' ? `<section class="card">${outsHtml}</section>` : cachesHtml}`;
}

// Wspólny wybór zdjęć (jak w kuchni): nowe trzymamy w pamięci do zapisu.
function photoBox(initial) {
  let photos = [...(initial || [])];
  const fresh = new Map(), removed = [];
  const html = () => photos.map((ph) => `<span class="ph"><img ${fresh.has(ph) ? `src="${URL.createObjectURL(fresh.get(ph))}"` : `data-blob="${esc(ph)}"`} alt=""><button type="button" class="ph-x" data-rm="${esc(ph)}" aria-label="${L('Usuń zdjęcie', 'Remove photo')}">${icon('close', 14)}</button></span>`).join('')
    + `<label class="ph add">${icon('camera', 26)}<span>${L('Dodaj zdjęcie', 'Add photo')}</span><input type="file" accept="image/*" multiple hidden></label>`;
  return {
    html: () => `<div class="photos">${html()}</div>`,
    bind(root) {
      const box = root.querySelector('.photos');
      const redraw = () => { box.innerHTML = html(); hydrateImages(box); };
      box.addEventListener('change', async (e) => {
        if (e.target.type !== 'file') return;
        for (const file of e.target.files) {
          try { const blob = await compressImage(file); const path = `geo/${uid()}.jpg`; fresh.set(path, blob); photos.push(path); } catch (err) { toast(err.message); }
        }
        redraw();
      });
      box.addEventListener('click', (e) => {
        const b = e.target.closest('[data-rm]'); if (!b) return;
        photos = photos.filter((x) => x !== b.dataset.rm);
        if (fresh.has(b.dataset.rm)) fresh.delete(b.dataset.rm); else removed.push(b.dataset.rm);
        redraw();
      });
    },
    async commit() { for (const [path, blob] of fresh) await db.putBlob(path, blob); for (const path of removed) await db.deleteBlob(path); return photos; },
    all: () => photos,
  };
}

function outForm(o = {}, ctx) {
  const pb = photoBox(o.photos);
  const places = [...new Set(db.list('geo').map((x) => x.data.place).filter(Boolean))];
  openModal(`<h2>${o.id ? fmtDate(o.date) : L('Nowe wyjście', 'New outing')}</h2><form class="form">
    ${pb.html()}
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${o.date || today()}" required></label>
    <label>${L('Gdzie', 'Where')}<input name="place" value="${esc(o.place || '')}" list="geo-places" placeholder="${L('np. Las Wolski', 'e.g. city park')}"><datalist id="geo-places">${places.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label></div>
    <div class="row3"><label>${L('Znalezione', 'Found')}<input name="finds" inputmode="numeric" value="${o.finds ?? ''}" required placeholder="3"></label>
    <label>DNF<input name="dnf" inputmode="numeric" value="${o.dnf || ''}" placeholder="0"></label>
    <label>${L('Przejście (km)', 'Walked (km)')}<input name="km" inputmode="decimal" value="${o.km || ''}"></label></div>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('z kim, pogoda, co było fajne', 'who with, weather, highlights')}">${esc(o.note || '')}</textarea></label>
    <div class="form-actions">${o.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)}</button>` : ''}<button type="button" class="btn ghost" data-add-cache>${icon('star', 16)} ${L('Zapamiętaj skrytkę', 'Remember a cache')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      pb.bind(m);
      const f = m.querySelector('form');
      const saveOut = async () => {
        const d = formData(f);
        const photos = await pb.commit();
        return db.save('geo', { date: d.date, place: d.place.trim(), finds: num(d.finds) || 0, dnf: num(d.dnf) || 0, km: num(d.km), note: d.note.trim(), photos }, o.id || null);
      };
      f.onsubmit = async (e) => { e.preventDefault(); await saveOut(); closeModal(); ctx.rerender(); toast(L('Zapisano wyjście', 'Outing saved')); };
      m.querySelector('[data-add-cache]').onclick = async () => {
        if (!f.reportValidity()) return;
        const r = await saveOut(); ctx.rerender();
        cacheForm({ date: r.data.date }, ctx);
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć to wyjście razem ze zdjęciami?', 'Delete this outing and its photos?'))) return;
        for (const path of o.photos || []) await db.deleteBlob(path);
        await db.remove(o.id); closeModal(); ctx.rerender();
      });
    },
  });
}

function cacheForm(c = {}, ctx) {
  const pb = photoBox(c.photos);
  const types = TYPES();
  const url = gcUrl(c.gc);
  const dt = { 1: '1', 1.5: '1.5', 2: '2', 2.5: '2.5', 3: '3', 3.5: '3.5', 4: '4', 4.5: '4.5', 5: '5' };
  openModal(`<h2>${c.id ? esc(c.name || c.gc) : L('Skrytka do zapamiętania', 'A cache to remember')}</h2><form class="form">
    ${pb.html()}
    <div class="row2"><label>${L('Kod GC', 'GC code')}<input name="gc" value="${esc(c.gc || '')}" placeholder="GC12AB3" autocapitalize="characters"></label>
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(c.name || '')}" required></label></div>
    <label>${L('Typ', 'Type')}</label>${pills('type', Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v[0]])), c.type || 'trad', { toggleable: false })}
    <div class="row3"><label>${L('Data', 'Date')}<input type="date" name="date" value="${c.date || today()}"></label>
    <label>${L('Trudność (D)', 'Difficulty (D)')}<select name="d"><option value="">–</option>${Object.keys(dt).map((v) => `<option${String(c.d) === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>${L('Teren (T)', 'Terrain (T)')}<select name="t"><option value="">–</option>${Object.keys(dt).map((v) => `<option${String(c.t) === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <label class="inline"><input type="checkbox" name="fav" ${c.fav ? 'checked' : ''}> ★ ${L('Dałem punkt ulubionych (FP)', 'I gave it a favourite point (FP)')}</label>
    <label class="inline"><input type="checkbox" name="dnf" ${c.dnf ? 'checked' : ''}> ${L('Nie znalazłem (DNF), wrócić tu', 'Did not find (DNF), come back')}</label>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('co było wyjątkowe: miejsce, pojemnik, zagadka', 'what made it special: place, container, puzzle')}">${esc(c.note || '')}</textarea></label>
    ${url ? `<a class="link-tag" href="${url}" target="_blank" rel="noopener">${icon('link', 12)} ${L('otwórz na geocaching.com', 'open on geocaching.com')}</a>` : ''}
    <div class="form-actions">${c.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      bindPills(m); pb.bind(m);
      const f = m.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const photos = await pb.commit();
        await db.save('cache', { gc: d.gc.trim().toUpperCase(), name: d.name.trim(), type: d.type, date: d.date || null, d: num(d.d), t: num(d.t), fav: !!d.fav, dnf: !!d.dnf, note: d.note.trim(), photos }, c.id || null);
        closeModal(); ctx.go('geo', { tab: 'skrytki' }); toast(L('Zapisano skrytkę', 'Cache saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć tę skrytkę?', 'Delete this cache?'))) return;
        for (const path of c.photos || []) await db.deleteBlob(path);
        await db.remove(c.id); closeModal(); ctx.rerender();
      });
    },
  });
}

function cfgModal(ctx) {
  openModal(`<h2>${L('Stan początkowy', 'Starting count')}</h2><form class="form">
    <p class="muted">${L('Ile skrytek znalazłeś, zanim zacząłeś zapisywać tutaj? Sprawdzisz to w profilu na geocaching.com. Dzięki temu suma i kamienie milowe będą się zgadzać.', 'How many caches had you found before logging here? Check your geocaching.com profile. This keeps the total and milestones right.')}</p>
    <label>${L('Znalezione wcześniej', 'Found before')}<input name="before" inputmode="numeric" value="${cfg().before || ''}"></label>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        await db.saveSettings({ ...M.settings(), geoCfg: { ...cfg(), before: num(formData(e.target).before) || 0 } });
        closeModal(); ctx.rerender();
      };
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { outForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/geo'); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    e.preventDefault();
    const a = t.dataset.action;
    if (a === 'new-out') outForm({}, ctx);
    else if (a === 'new-cache') cacheForm({}, ctx);
    else if (a === 'out') { const r = db.get(t.dataset.id); outForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'cache') { const r = db.get(t.dataset.id); cacheForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'cfg') cfgModal(ctx);
  });
}
