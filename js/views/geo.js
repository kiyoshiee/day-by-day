// Widok "Geocaching": wyjścia (ile znalezionych / DNF, gdzie, zdjęcia), zapamiętane skrytki
// (ulubione z FP, linki do geocaching.com, D/T, zdjęcia), import całej historii z GPX (Pocket Query
// "My Finds"), statystyki (typy, D/T, regiony, kamienie milowe) i mapa znalezionych.
//
// Rekordy:  geo:<id>     -> { date, finds, dnf, place, km, note, photos[] }      (ręczne wyjścia)
//           cache:<id>   -> { gc, name, type, d, t, date, fav, note, photos[] }  (skrytki do zapamiętania)
//           find:GCxxxx  -> { gc, name, type, d, t, size, date, lat, lon, country, state, owner, fav } (import)
// Ustawienia: settings.geoCfg = { before: liczba znalezień sprzed zapisywania tutaj }

import * as db from '../db.js';
import * as M from '../model.js';
import { barChart, lineChart, yearHeatmap } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills, compressImage, hydrateImages, emptyState } from '../ui.js';
import { today, fmtNum, addDays, fmtDate, esc, num, uid, sum, MONTHS_SHORT, DOW_SHORT, parseISO } from '../util.js';
import { L, plural, locale } from '../i18n.js';
import { readGpxFiles, parseFinds, parseCaches } from '../gpx.js';
import { markImported, importBadge } from '../imports.js';
// Kraj z GPX jest po angielsku („Poland”) – w polskiej wersji pokazujemy polską nazwę
let lands = null;
function landName(en) {
  if (locale().slice(0, 2) !== 'pl' || !en) return en;
  if (!lands) {
    lands = {};
    try {
      const a = new Intl.DisplayNames('en', { type: 'region', fallback: 'none' }), b = new Intl.DisplayNames('pl', { type: 'region' }), abc = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
      for (const x of abc) for (const y of abc) { const n = a.of(x + y); if (n && !lands[n]) lands[n] = b.of(x + y); }
    } catch { /* stara przeglądarka: zostaje nazwa angielska */ }
  }
  return lands[en] || en;
}

const TYPES = () => ({
  trad: [L('Tradycyjna', 'Traditional'), '#16a34a'], multi: ['Multi', '#d97706'], mystery: [L('Zagadka (Mystery)', 'Mystery'), '#2563eb'],
  letter: ['Letterbox', '#0891b2'], wherigo: ['Wherigo', '#4f46e5'], earth: ['EarthCache', '#92400e'], virtual: [L('Wirtualna', 'Virtual'), '#a855f7'],
  event: [L('Wydarzenie', 'Event'), '#e11d48'], lab: ['Adventure Lab', '#0ea5e9'], locationless: ['Locationless', '#94a3b8'], other: [L('Inna', 'Other'), '#64748b'],
});
// Własne ikonki typów skrytek: kolor jak na geocaching.com, prosty znak (nie kopie grafik Groundspeak)
const T_GLYPH = {
  trad: '<rect x="6" y="9" width="12" height="9" rx="1"/><path d="M6 12h12M11 12v2h2v-2"/>',
  multi: '<rect x="4" y="11" width="9" height="8" rx="1"/><rect x="11" y="5" width="9" height="8" rx="1"/>',
  mystery: '<path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7v.5"/><path d="M12 17.5v.01"/>',
  letter: '<rect x="5" y="7" width="14" height="10" rx="1"/><path d="m5 8 7 5 7-5"/>',
  wherigo: '<rect x="8" y="4" width="8" height="16" rx="2"/><path d="M11 17h2"/>',
  earth: '<path d="M4 9c3-2 5 2 8 0s5-2 8 0M4 13c3-2 5 2 8 0s5-2 8 0M4 17c3-2 5 2 8 0s5-2 8 0"/>',
  virtual: '<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z"/><circle cx="12" cy="12" r="2.5"/>',
  event: '<circle cx="9" cy="9" r="2.5"/><circle cx="15.5" cy="9.5" r="2"/><path d="M4.5 18a4.5 4.5 0 0 1 9 0M13 18a3.5 3.5 0 0 1 7 0"/>',
  lab: '<path d="M10 4v5l-5 9a1 1 0 0 0 1 1.5h12a1 1 0 0 0 1-1.5l-5-9V4M9 4h6"/>',
  locationless: '<circle cx="12" cy="12" r="7"/><path d="M5 12h14M12 5c2 2 2 12 0 14M12 5c-2 2-2 12 0 14"/>',
  other: '<circle cx="12" cy="12" r="2.5"/>',
};
const tIco = (k, s = 18) => { const c = (TYPES()[k] || TYPES().other)[1]; return `<svg class="gc-ico" width="${s}" height="${s}" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="${c}"/><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${T_GLYPH[k] || T_GLYPH.other}</g></svg>`; };
const MILESTONES = [10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 600, 750, 1000, 1250, 1500, 2000, 2500, 3000, 4000, 5000, 7500, 10000];
const cfg = () => ({ before: 0, ...(M.settings().geoCfg || {}) });
const gcUrl = (gc) => (/^GC[0-9A-Z]+$/i.test(gc || '') ? `https://coord.info/${gc.toUpperCase()}` : null);
// Link do skrytki albo sam tekst, gdy kod nie wygląda na GC… (bez href="null")
const gcLink = (gc, inner) => { const u = gcUrl(gc); return u ? `<a href="${u}" target="_blank" rel="noopener">${inner}</a>` : inner; };
const finds = (x) => Number(x.finds) || 0;
const TABS = ['wyjscia', 'skrytki', 'statystyki', 'mapa', 'moje'];

export function render(p) {
  const tab = TABS.includes(p.tab) ? p.tab : 'wyjscia';
  const t = today();
  const outs = db.list('geo').filter((r) => r.data.date).sort((a, b) => b.data.date.localeCompare(a.data.date));
  const caches = db.list('cache').sort((a, b) => (b.data.date || '').localeCompare(a.data.date || ''));
  const imported = db.list('find').map((r) => r.data).filter((x) => x.date).sort((a, b) => a.date.localeCompare(b.date));
  const byDate = M.geoByDate();
  const dayN = (d) => Math.round(byDate[d] || 0);
  const labs = cfg().labs || 0;
  const total = cfg().before + labs + sum(Object.keys(byDate).map(dayN));
  const heatYears = [...new Set([...Object.keys(byDate).map((d) => Number(d.slice(0, 4))), Number(t.slice(0, 4))])].sort();
  const hy = heatYears.includes(Number(p.y)) ? Number(p.y) : Number((Object.keys(byDate).sort().pop() || t).slice(0, 4)); // ostatni rok ze skrytkami
  const yr = t.slice(0, 4);
  const yearDays = Object.keys(byDate).filter((d) => d.startsWith(yr));
  const yearFinds = sum(yearDays.map(dayN));
  // Ulubione: zapamiętane skrytki z FP + zaimportowane oznaczone jako ulubione (bez duplikatów)
  const favGc = new Set([...caches.filter((c) => c.data.fav).map((c) => (c.data.gc || c.id).toUpperCase()), ...imported.filter((x) => x.fav).map((x) => x.gc)]);
  const next = MILESTONES.find((m) => m > total) || Math.ceil((total + 1) / 1000) * 1000;
  const prev = [...MILESTONES].reverse().find((m) => m <= total) || 0;
  const months = [...Array(12)].map((_, i) => { const d = new Date(Number(yr), Number(t.slice(5, 7)) - 1 - (11 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; });
  const perMonth = months.map((m) => sum(Object.keys(byDate).filter((d) => d.startsWith(m)).map(dayN)));
  const bestDay = Object.keys(byDate).sort((a, b) => dayN(b) - dayN(a) || a.localeCompare(b))[0];
  const types = TYPES();
  const f = p.f || '';

  const outsHtml = outs.length ? `<ul class="session-list">${outs.slice(0, 100).map((o) => `<li><button data-action="out" data-id="${o.id}">
      <span class="run-date">${Number(o.data.date.slice(8))}<small>${MONTHS_SHORT[Number(o.data.date.slice(5, 7)) - 1]}</small></span>
      <span class="run-main"><span><b>${finds(o.data)}</b> ${plural(finds(o.data), 'znaleziona', 'znalezione', 'znalezionych', ['find', 'finds'])}${o.data.dnf ? ` · ${o.data.dnf} DNF` : ''}${o.data.place ? ` · ${esc(o.data.place)}` : ''}${o.data.km ? ` · ${fmtNum(Number(o.data.km), 1)} km` : ''}</span>
      <small class="muted">${esc((o.data.note || '').slice(0, 140))}</small></span>
      ${o.data.photos?.length ? `<span class="out-thumb"><img data-blob="${esc(o.data.photos[0])}" alt=""></span>` : ''}</button></li>`).join('')}</ul>`
    : emptyState(imported.length
      ? L(`Historia z importu (${imported.length} ${plural(imported.length, 'skrytka', 'skrytki', 'skrytek')}) jest w statystykach i na mapie. Tu zapisuj nowe wyjścia: ile, gdzie, zdjęcia.`, `Your imported history (${imported.length} ${imported.length === 1 ? 'cache' : 'caches'}) is in Stats and on the Map. Log new outings here: how many, where, photos.`)
      : L('Zapisz pierwsze wyjście: gdzie, ile skrytek, parę zdjęć. Możesz też wczytać całą historię z geocaching.com (przycisk Import).', 'Log your first outing: where, how many caches, a few photos. You can also load your whole history from geocaching.com (Import button).'));

  // Skrytki: zapamiętane + zaimportowane ulubione, których jeszcze nie zapamiętałeś
  const cacheGc = new Set(caches.map((c) => (c.data.gc || '').toUpperCase()).filter(Boolean));
  const items = [...caches.map((c) => ({ id: c.id, ...c.data })), ...imported.filter((x) => x.fav && !cacheGc.has(x.gc)).map((x) => ({ ...x, imp: true }))]
    ;
  // Sortowanie (zapamiętane): kliknięcie w nagłówek kolumny zmienia pole, ponowne – kierunek
  let sort = 'date-desc';
  try { sort = localStorage.getItem('dpd.geoSort') || 'date-desc'; } catch { /* brak */ }
  const [sKey, sDir] = sort.split('-');
  const cmp = { date: (a, b) => (a.date || '').localeCompare(b.date || ''), name: (a, b) => (a.name || a.gc || '').localeCompare(b.name || b.gc || '', locale()),
    type: (a, b) => (types[a.type] || types.other)[0].localeCompare((types[b.type] || types.other)[0], locale()), dt: (a, b) => ((a.d || 0) + (a.t || 0)) - ((b.d || 0) + (b.t || 0)) }[sKey] || ((a, b) => 0);
  items.sort((a, b) => (sDir === 'asc' ? 1 : -1) * cmp(a, b));
  const sortBtn = (k, l) => `<button class="sort-h${sKey === k ? ' on' : ''}" data-action="sort" data-k="${k}">${l}${sKey === k ? (sDir === 'asc' ? ' ↑' : ' ↓') : ''}</button>`;
  const sortBar = `<div class="sort-bar"><span class="sb-name">${sortBtn('name', L('Nazwa', 'Name'))}</span>${sortBtn('type', L('Typ', 'Type'))}${sortBtn('dt', 'D/T')}<span class="sb-date">${sortBtn('date', L('Data', 'Date'))}</span></div>`;
  // Filtry: kilka typów naraz (f=trad,multi) + osobno tylko ulubione (fav=1)
  const selTypes = new Set((p.f || '').split(',').filter((k) => types[k]));
  const onlyFav = p.fav === '1' || p.f === 'fav';
  const shown = items.filter((c) => (!selTypes.size || selTypes.has(c.type)) && (!onlyFav || c.fav));
  const usedTypes = Object.keys(types).filter((k) => items.some((c) => c.type === k));
  const fHref = (types2, fav2) => `#/geo?${new URLSearchParams(Object.entries({ tab: 'skrytki', f: [...types2].join(','), fav: fav2 ? '1' : '' }).filter(([, v]) => v))}`;
  const toggle = (k) => { const s = new Set(selTypes); s.has(k) ? s.delete(k) : s.add(k); return s; };
  let view = 'list';
  try { view = localStorage.getItem('dpd.geoView') || 'list'; } catch { /* brak */ }
  const open = (c) => (c.imp ? `data-action="remember" data-gc="${esc(c.gc)}"` : `data-action="cache" data-id="${c.id}"`);
  const meta = (c, ty) => `${esc(ty[0])}${c.gc ? ` · ${esc(c.gc.toUpperCase())}` : ''}${c.d ? ` · D${c.d}/T${c.t || '?'}` : ''}`;
  const grid = `<div class="meal-grid">${shown.map((c) => { const ty = types[c.type] || types.other; return `<button class="meal cache" ${open(c)} style="--c:${ty[1]}">
      <span class="meal-img">${c.photos?.length ? `<img data-blob="${esc(c.photos[0])}" alt="">` : `<span class="no-img cache-ph">${icon('geo', 34)}</span>`}
        ${c.fav ? '<span class="verdict v-fav">★ FP</span>' : ''}${c.dnf ? '<span class="verdict v-never">DNF</span>' : ''}</span>
      <span class="meal-body"><b>${esc(c.name || c.gc || '?')}</b>
        <small class="muted">${tIco(c.type, 14)} ${meta(c, ty)}</small>
        <small class="muted">${c.date ? fmtDate(c.date) : ''}</small></span></button>`; }).join('')}</div>`;
  const list = `<section class="card">${sortBar}<ul class="cache-list">${shown.map((c) => { const ty = types[c.type] || types.other; return `<li style="--c:${ty[1]}"><button ${open(c)}>
      ${tIco(c.type)}<span class="cl-main"><b>${esc(c.name || c.gc || '?')}</b><small class="muted">${meta(c, ty)}</small></span>
      ${c.fav ? '<span class="cl-fav">★</span>' : ''}${c.dnf ? '<span class="cl-dnf">DNF</span>' : ''}<small class="muted cl-date">${c.date ? fmtDate(c.date) : ''}</small></button></li>`; }).join('')}</ul></section>`;
  const cachesHtml = `<div class="row-between cache-tools"><button class="btn ghost sm" data-action="fav-paste">★ ${L('Oznacz FP z listy kodów lub linków', 'Mark FPs from a list of codes or links')}</button>
      <div class="seg"><a href="#" data-action="view" data-v="list" class="${view === 'list' ? 'on' : ''}">${L('Lista', 'List')}</a><a href="#" data-action="view" data-v="grid" class="${view === 'grid' ? 'on' : ''}">${L('Kafelki', 'Tiles')}</a></div></div>
    <div class="chips"><a class="chip${!selTypes.size && !onlyFav ? ' on' : ''}" href="${fHref([], false)}">${L('Wszystkie', 'All')} <b>${items.length}</b></a>
      <a class="chip${onlyFav ? ' on' : ''}" href="${fHref(selTypes, !onlyFav)}">★ FP <b>${items.filter((c) => c.fav).length}</b></a>
      ${usedTypes.map((k) => `<a class="chip${selTypes.has(k) ? ' on' : ''}" style="--c:${types[k][1]}" href="${fHref(toggle(k), onlyFav)}">${tIco(k, 16)}${types[k][0]} <b>${items.filter((c) => c.type === k).length}</b></a>`).join('')}</div>
    ${shown.length ? (view === 'grid' ? `<div class="card sort-card">${sortBar}</div>${grid}` : list)
      : `<div class="card">${emptyState(items.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Tu trzymaj skrytki, które chcesz zapamiętać: ulubione (FP), w ładnych miejscach albo ze sprytnym pojemnikiem.', 'Keep the caches you want to remember here: favourites (FP), lovely spots or clever containers.'))}</div>`}`;

  const tabLink = (k, l) => `<a href="#/geo?tab=${k}" class="${tab === k ? 'on' : ''}">${l}</a>`;
  let body;
  if (tab === 'wyjscia') body = `<section class="card">${outsHtml}</section>`;
  else if (tab === 'skrytki') body = cachesHtml;
  else if (tab === 'statystyki') body = statsHtml(imported, byDate);
  else if (tab === 'moje') body = ownedHtml();
  else body = imported.length ? `<div class="card map-card"><div id="geo-map"></div><p class="muted small">${L('Kolor = typ skrytki.', 'Colour = cache type.')}</p></div>`
    : `<div class="card">${emptyState(L('Mapa pokazuje skrytki z importu. Zaimportuj historię z geocaching.com.', 'The map shows imported caches. Import your history from geocaching.com.'), `<button class="btn" data-action="import">${icon('upload', 18)} Import</button>`)}</div>`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Skarby w terenie', 'Treasure in the wild')}</p><h1>${esc(M.pageTitle('geo', 'Geocaching'))}</h1></div>
    <div class="head-actions">${importBadge('geo', db.list('find').length > 0)}<button class="btn ghost" data-action="import">${icon('upload', 18)} Import</button><button class="btn ghost" data-action="new-cache">${icon('star', 18)} ${L('Zapamiętaj skrytkę', 'Remember a cache')}</button><button class="btn" data-action="new-out">${icon('plus', 18)} ${L('Dodaj wyjście', 'Add outing')}</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Wszystkie znalezione', 'Total finds')}</small><strong>${total}</strong><span class="muted small"><a href="#" data-action="cfg" class="link-btn">${cfg().before ? L(`w tym ${cfg().before} sprzed aplikacji`, `incl. ${cfg().before} before the app`) : imported.length ? L(`${imported.length} z importu${labs ? ` + ${labs} Labów` : ''}`, `${imported.length} imported${labs ? ` + ${labs} Labs` : ''}`) : L('ustaw stan początkowy', 'set starting count')}</a></span></div>
    <div class="card kpi"><small>${L('W tym roku', 'This year')}</small><strong>${yearFinds}</strong><span class="muted small">${yearDays.length} ${plural(yearDays.length, 'dzień', 'dni', 'dni', ['day', 'days'])} ${L('w terenie', 'out caching')}</span></div>
    <div class="card kpi"><small>${L('Ulubione (FP)', 'Favourites (FP)')}</small><strong>${favGc.size}</strong><span class="muted small"><a href="#" data-action="fav-paste" class="link-btn">★ ${L('oznacz ulubione', 'mark favourites')}</a></span></div>
    <div class="card kpi"><small>${L('Następny próg:', 'Next milestone:')} ${next}</small><strong>${next - total}</strong><span class="pbar"><span style="width:${Math.round(((total - prev) / Math.max(1, next - prev)) * 100)}%;background:#84cc16"></span></span><span class="muted small">${L('zostało', 'to go')}</span></div>
  </div>
  <div class="stack">
    <div class="card"><h3>${L('Znalezione miesięcznie', 'Finds per month')}</h3>${barChart({ values: perMonth, labels: months.map((m) => MONTHS_SHORT[Number(m.slice(5)) - 1]), color: '#84cc16', height: 150, highlightLast: true })}</div>
    <div class="panel-dark"><div class="heat-head"><h3>${L('Dni w terenie', 'Caching days')} ${hy}</h3>${heatYears.length > 1 ? `<div class="year-chips">${heatYears.map((y) => `<a class="${y === hy ? 'on' : ''}" href="#/geo?${new URLSearchParams({ ...(tab !== 'wyjscia' ? { tab } : {}), y })}">${y}</a>`).join('')}</div>` : ''}</div>
      <div class="heat-wrap">${yearHeatmap(hy, (d) => { const n = byDate[d]; return n ? Math.min(1, 0.35 + n / 10) : null; }, { color: '#84cc16', onClickAttr: 'geo-day', titleFn: (d, v) => `${fmtDate(d)} · ${v ? `${dayN(d)} ${plural(dayN(d), 'znaleziona', 'znalezione', 'znalezionych', ['find', 'finds'])}` : L('bez skrytek', 'no finds')}` })}</div>
      <p class="heat-legend" style="--hc:#84cc16">${L('mniej', 'less')} <i style="opacity:.45"></i><i style="opacity:.7"></i><i></i> ${L('więcej znalezisk · dni w terenie:', 'more finds · days out:')} <b>${heatYears.length ? Object.keys(byDate).filter((d) => d.startsWith(String(hy))).length : 0}</b></p></div>
  </div>
  <div class="seg block">${tabLink('wyjscia', L('Wyjścia', 'Outings'))}${tabLink('skrytki', L('Skrytki', 'Caches'))}${tabLink('statystyki', L('Statystyki', 'Stats'))}${tabLink('mapa', L('Mapa', 'Map'))}${tabLink('moje', L('Moje skrytki', 'My caches'))}</div>
  ${body}
  <button class="fab" data-action="new-out" aria-label="${L('Dodaj wyjście', 'Add outing')}">${icon('plus', 22)}<span>${L('Wyjście', 'Outing')}</span></button>`;
}

// ---------- Statystyki ----------
function statsHtml(imported, byDate) {
  const types = TYPES();
  const days = Object.keys(byDate).sort();
  if (!imported.length && !days.length) return `<div class="card">${emptyState(L('Statystyki pojawią się po imporcie historii albo kilku wyjściach.', 'Stats appear after importing your history or logging a few outings.'), `<button class="btn" data-action="import">${icon('upload', 18)} Import</button>`)}</div>`;
  const dayN = (d) => Math.round(byDate[d] || 0);
  const years = days.length ? [...Array(Number(today().slice(0, 4)) - Number(days[0].slice(0, 4)) + 1)].map((_, i) => String(Number(days[0].slice(0, 4)) + i)) : [];
  const perYear = years.map((y) => sum(days.filter((d) => d.startsWith(y)).map(dayN)));
  // seria dni z rzędu
  let best = 0, cur = 0, prevD = null;
  for (const d of days) { if (!dayN(d)) continue; cur = prevD && addDays(prevD, 1) === d ? cur + 1 : 1; best = Math.max(best, cur); prevD = d; }
  const totalDays = days.filter(dayN).length;
  const totalFinds = sum(days.map(dayN));
  const bestDay = days.slice().sort((a, b) => dayN(b) - dayN(a))[0];
  const byType = Object.entries(imported.reduce((m, x) => { m[x.type] = (m[x.type] || 0) + 1; return m; }, cfg().labs ? { lab: cfg().labs } : {})).sort((a, b) => b[1] - a[1]);
  const count = (fn) => Object.entries(imported.reduce((m, x) => { const k = fn(x); if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const hb = (rows, color) => `<ul class="hbars">${rows.map(([k, n]) => `<li><span>${esc(k)}</span><span class="hbar"><span style="width:${Math.max(2, (n / rows[0][1]) * 100)}%;background:${color}"></span></span><b>${n}</b></li>`).join('')}</ul>`;
  // Dni tygodnia i miesiące (sezonowość)
  const byDow = [0, 0, 0, 0, 0, 0, 0], byMonth = Array(12).fill(0);
  for (const d of days) { const n = dayN(d); if (!n) continue; byDow[(parseISO(d).getDay() + 6) % 7] += n; byMonth[Number(d.slice(5, 7)) - 1] += n; }
  // Kalendarz: w które dni roku (MM-DD) już coś znalazłeś (wyzwanie "366 dni")
  const cal = new Set(days.filter(dayN).map((d) => d.slice(5)));
  // Jasmer: miesiące założenia skrytek (od V 2000)
  const jas = new Set(imported.map((x) => x.placed?.slice(0, 7)).filter(Boolean));
  const jasYears = [...Array(Number(today().slice(0, 4)) - 2000 + 1)].map((_, i) => 2000 + i);
  const jasTotal = (Number(today().slice(0, 4)) - 2000) * 12 + Number(today().slice(5, 7)) - 4;
  const avg = (k) => { const v = imported.filter((x) => x[k]); return v.length ? fmtNum(sum(v.map((x) => x[k])) / v.length, 2) : '–'; };
  const byRegion = Object.entries(imported.reduce((m, x) => { const k = [x.state, landName(x.country)].filter((s) => s && s !== 'None').join(', ') || '?'; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const countries = new Set(imported.map((x) => x.country).filter(Boolean)).size;
  const dt = {};
  for (const x of imported) if (x.d && x.t) dt[`${x.d}|${x.t}`] = (dt[`${x.d}|${x.t}`] || 0) + 1;
  const steps = [1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5];
  const dtDone = Object.keys(dt).length;
  const maxDt = Math.max(1, ...Object.values(dt));
  const ms = cfg().before ? [] : [1, ...MILESTONES.filter((m) => m <= imported.length)].map((n) => ({ n, x: imported[n - 1] })).filter((m) => m.x);
  const maxType = byType[0]?.[1] || 1;

  return `<div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Dni w terenie', 'Caching days')}</small><strong>${totalDays}</strong><span class="muted small">${L('średnio', 'avg')} ${fmtNum(totalFinds / Math.max(1, totalDays), 1)} / ${L('dzień', 'day')}</span></div>
    <div class="card kpi"><small>${L('Najlepszy dzień', 'Best day')}</small><strong>${bestDay ? dayN(bestDay) : '–'}</strong><span class="muted small">${bestDay ? fmtDate(bestDay) : ''}</span></div>
    <div class="card kpi"><small>${L('Najdłuższa seria', 'Longest streak')}</small><strong>${best}</strong><span class="muted small">${plural(best, 'dzień z rzędu', 'dni z rzędu', 'dni z rzędu', ['day in a row', 'days in a row'])}</span></div>
    <div class="card kpi"><small>${L('Siatka D/T', 'D/T grid')}</small><strong>${dtDone}<small class="muted">/81</small></strong><span class="muted small">${countries ? `${countries} ${plural(countries, 'kraj', 'kraje', 'krajów', ['country', 'countries'])}` : ''}</span></div>
  </div>
  ${years.length > 1 ? `<div class="card"><h3>${L('Znalezione rocznie', 'Finds per year')}</h3>${barChart({ values: perYear, labels: years, color: '#84cc16', height: 160, highlightLast: true })}</div>` : ''}
  <div class="grid-2">
    ${byType.length ? `<div class="card"><h3>${L('Typy skrytek', 'Cache types')}</h3><ul class="hbars">${byType.map(([k, n]) => `<li><span>${tIco(k)} ${esc((types[k] || types.other)[0])}</span><span class="hbar"><span style="width:${Math.max(2, (n / maxType) * 100)}%;background:${(types[k] || types.other)[1]}"></span></span><b>${n}</b></li>`).join('')}</ul></div>` : ''}
    ${byRegion.length ? `<div class="card"><h3>${L('Regiony', 'Regions')}</h3><ul class="hbars">${byRegion.map(([k, n]) => `<li><span>${esc(k)}</span><span class="hbar"><span style="width:${Math.max(2, (n / byRegion[0][1]) * 100)}%;background:#84cc16"></span></span><b>${n}</b></li>`).join('')}</ul></div>` : ''}
  </div>
  ${imported.length ? `<div class="grid-2">
    <div class="card"><h3>${L('Siatka trudność / teren', 'Difficulty / terrain grid')}</h3>
      <div class="dt-grid"><span></span>${steps.map((s) => `<span class="dt-h">T${s}</span>`).join('')}
      ${steps.map((d) => `<span class="dt-h">D${d}</span>${steps.map((t) => { const n = dt[`${d}|${t}`] || 0; return `<span class="dt-c${n ? ' on' : ''}${n && 0.3 + 0.7 * (n / maxDt) < 0.5 ? ' lo' : ''}" style="${n ? `--o:${(0.3 + 0.7 * (n / maxDt)).toFixed(2)}` : ''}" title="D${d} T${t}: ${n}">${n || ''}</span>`; }).join('')}`).join('')}</div></div>
    ${ms.length ? `<div class="card ms-card"><h3>${L('Kamienie milowe', 'Milestones')}</h3><ul class="ms-list">${ms.map((m) => `<li><b>#${m.n}</b>${gcLink(m.x.gc, esc(m.x.name))}<small class="muted">${fmtDate(m.x.date)}</small></li>`).join('')}</ul></div>` : ''}
  </div>` : ''}
  <div class="grid-2">
    <div class="card"><h3>${L('Dni tygodnia', 'Days of the week')}</h3>${barChart({ values: byDow, labels: [0, 1, 2, 3, 4, 5, 6].map((i) => DOW_SHORT[i]), color: '#84cc16', height: 150 })}</div>
    <div class="card"><h3>${L('Sezonowość (wszystkie lata)', 'Seasons (all years)')}</h3>${barChart({ values: byMonth, labels: MONTHS_SHORT.slice(), color: '#84cc16', height: 150 })}</div>
  </div>
  <div class="card"><div class="card-head"><h3>${L('Kalendarz: dni roku ze znaleziskiem', 'Calendar: days of the year with a find')}</h3><b class="big-num">${cal.size}<small class="muted">/366</small></b></div>
    <div class="cal-grid">${MONTHS_SHORT.map((mn, mi) => `<span class="cal-m">${mn}</span>${[...Array(31)].map((_, di) => { const k = `${String(mi + 1).padStart(2, '0')}-${String(di + 1).padStart(2, '0')}`; const valid = di < [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][mi]; return `<span class="cal-c${!valid ? ' x' : cal.has(k) ? ' on' : ''}"${valid ? ` data-tip="${di + 1} ${esc(MONTHS_SHORT[mi])}${cal.has(k) ? ' ✓' : ''}"` : ''}></span>`; }).join('')}`).join('')}</div></div>
  ${imported.length ? `<div class="grid-2 stats-pair">
    ${jas.size ? `<div class="card"><div class="card-head"><h3>${L('Jasmer: miesiące założenia', 'Jasmer: months placed')}</h3><b class="big-num">${jas.size}<small class="muted">/${jasTotal}</small></b></div>
      <div class="jas-grid" style="grid-template-columns: 30px repeat(${jasYears.length}, minmax(0, 1fr))"><span></span>${jasYears.map((y) => `<span class="cal-y">${y % 5 === 0 ? `’${String(y).slice(2)}` : ''}</span>`).join('')}${MONTHS_SHORT.map((mn, mi) => `<span class="cal-m">${mn}</span>${jasYears.map((y) => { const k = `${y}-${String(mi + 1).padStart(2, '0')}`; const valid = k >= '2000-05' && k <= today().slice(0, 7); return `<span class="cal-c${!valid ? ' x' : jas.has(k) ? ' on' : ''}"${valid ? ` data-tip="${esc(mn)} ${y}${jas.has(k) ? ' ✓' : ''}"` : ''}></span>`; }).join('')}`).join('')}</div>
      <p class="muted small">${L('Kolumny to lata (2000 → dziś), wiersze to miesiące. Najedź na kratkę po szczegóły.', 'Columns are years (2000 → today), rows are months. Hover a square for details.')}</p></div>`
      : `<div class="card"><p class="muted small">${L('Siatka Jasmer pojawi się po ponownym imporcie tego samego pliku.', 'The Jasmer grid appears after re-importing the same file.')}</p></div>`}
    <div class="stack">
      <div class="card"><h3>${L('Rozmiary', 'Sizes')}</h3>${hb(count((x) => x.size), '#84cc16')}
        <p class="muted small">${L('Średnia trudność', 'Average difficulty')} <b>${avg('d')}</b> · ${L('teren', 'terrain')} <b>${avg('t')}</b></p></div>
      <div class="card"><h3>${L('Najczęściej znajdowani autorzy', 'Owners you found most')}</h3>${hb(count((x) => x.owner).slice(0, 8), '#2563eb')}</div>
    </div>
  </div>
  <div class="card"><h3>${L('Ciekawostki', 'Fun facts')}</h3><ul class="facts">${funFacts(imported, days, dayN).map(([l, main, sub, gc]) => `<li><span class="muted">${l}</span>${gcUrl(gc) ? gcLink(gc, esc(main)) : `<b>${esc(main)}</b>`}<small class="muted">${esc(sub || '')}</small></li>`).join('')}</ul></div>` : ''}`;
}

// Odległość w km (wzór haversine)
const km = (a, b) => { const R = 6371, r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r; const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
const fmtKm = (n) => `${Math.round(n).toLocaleString(locale())} km`;

// Ciekawostki: [etykieta, tekst/nazwa, dopisek, kod GC (jeśli link)]
function funFacts(imported, days, dayN) {
  const out = [];
  const where = (x) => [x.state, landName(x.country)].filter((s) => s && s !== 'None').join(', ');
  const ext = imported.filter((x) => x.lat || x.lon);
  const pick = (fn) => ext.reduce((b, x) => (!b || fn(x, b) ? x : b), null);
  if (ext.length) {
    const n = pick((x, b) => x.lat > b.lat), s = pick((x, b) => x.lat < b.lat), e = pick((x, b) => x.lon > b.lon), w = pick((x, b) => x.lon < b.lon);
    out.push([L('Najdalej na północ', 'Northernmost'), n.name, where(n), n.gc], [L('Najdalej na południe', 'Southernmost'), s.name, where(s), s.gc],
      [L('Najdalej na wschód', 'Easternmost'), e.name, where(e), e.gc], [L('Najdalej na zachód', 'Westernmost'), w.name, where(w), w.gc]);
    out.push([L('Rozpiętość północ–południe', 'North–south span'), fmtKm(km(n, s)), L('między skrajnymi skrytkami', 'between the extreme caches')]);
  }
  const oldest = imported.filter((x) => x.placed).sort((a, b) => a.placed.localeCompare(b.placed))[0];
  if (oldest) out.push([L('Najstarsza skrytka', 'Oldest cache'), oldest.name, `${L('założona', 'placed')} ${fmtDate(oldest.placed)}`, oldest.gc]);
  // Najlepszy miesiąc w historii
  const ym = {};
  for (const d of days) ym[d.slice(0, 7)] = (ym[d.slice(0, 7)] || 0) + dayN(d);
  const bestYm = Object.entries(ym).sort((a, b) => b[1] - a[1])[0];
  if (bestYm) out.push([L('Najlepszy miesiąc', 'Best month ever'), `${bestYm[1]} ${plural(bestYm[1], 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}`, `${MONTHS_SHORT[Number(bestYm[0].slice(5)) - 1]} ${bestYm[0].slice(0, 4)}`]);
  const fd = days.filter(dayN);
  const since = fd.length ? Math.round((parseISO(today()) - parseISO(fd[fd.length - 1])) / 864e5) : null;
  if (since !== null) out.push([L('Od ostatniego znaleziska', 'Since your last find'), `${since} ${plural(since, 'dzień', 'dni', 'dni', ['day', 'days'])}`, fmtDate(fd[fd.length - 1])]);
  // Weekend
  const we = sum(fd.filter((d) => [0, 6].includes(parseISO(d).getDay())).map(dayN)), all = sum(fd.map(dayN));
  if (all) out.push([L('W weekendy', 'On weekends'), `${Math.round((we / all) * 100)}%`, L(`${we} z ${all} skrytek`, `${we} of ${all} caches`)]);
  const hard = imported.filter((x) => x.d >= 4.5 || x.t >= 4.5).length;
  out.push([L('Hardcore (D lub T ≥ 4,5)', 'Hardcore (D or T ≥ 4.5)'), `${hard}`, imported.filter((x) => x.d === 5 && x.t === 5).length ? L(`w tym ${imported.filter((x) => x.d === 5 && x.t === 5).length}× 5/5`, `incl. ${imported.filter((x) => x.d === 5 && x.t === 5).length}× 5/5`) : '']);
  // Najczęstsze słowo w nazwach skrytek
  const stop = new Set(['the', 'and', 'of', 'in', 'na', 'w', 'z', 'i', 'do', 'od', 'po', 'pod', 'nad', 'za', 'ze', 'we', 'a', 'o', 'u', 'de', 'la', 'il', 'di', 'le', 'des', 'du', 'cache', 'gc', 'skrytka', 'geocache']);
  const words = {};
  for (const x of imported) for (const w of (x.name || '').toLowerCase().split(/[^\p{L}\p{N}]+/u)) if (w.length > 2 && !stop.has(w) && !/^\d+$/.test(w)) words[w] = (words[w] || 0) + 1;
  const topW = Object.entries(words).sort((a, b) => b[1] - a[1]).slice(0, 3);
  if (topW.length) out.push([L('Najczęstsze słowa w nazwach', 'Most common words in names'), topW.map(([w]) => w).join(', '), topW.map(([, n]) => `${n}×`).join(', ')]);
  out.push([L('Pierwsza znaleziona', 'First find'), imported[0].name, fmtDate(imported[0].date), imported[0].gc]);
  out.push([L('Ostatnia znaleziona', 'Latest find'), imported[imported.length - 1].name, fmtDate(imported[imported.length - 1].date), imported[imported.length - 1].gc]);
  return out;
}
// ---------- Mapa (Leaflet ładowany dopiero przy otwarciu zakładki) ----------
let leafletP = null;
function loadLeaflet() {
  if (window.L?.map) return Promise.resolve(window.L);
  if (!leafletP) {
    leafletP = new Promise((res, rej) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css'; document.head.appendChild(css);
      const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'; s.onload = () => res(window.L); s.onerror = rej; document.head.appendChild(s);
    });
  }
  return leafletP;
}
async function drawMap(el) {
  const box = el.querySelector('#geo-map');
  if (!box) return;
  let Lf;
  try { Lf = await loadLeaflet(); } catch { box.innerHTML = `<p class="muted pad">${L('Nie udało się wczytać mapy (brak internetu?).', 'Could not load the map (offline?).')}</p>`; return; }
  if (!box.isConnected) return;
  const types = TYPES();
  const pts = db.list('find').map((r) => r.data).filter((x) => Number.isFinite(x.lat) && Number.isFinite(x.lon) && (x.lat || x.lon));
  const map = Lf.map(box, { preferCanvas: true });
  Lf.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap' }).addTo(map);
  const layer = Lf.featureGroup();
  for (const x of pts) {
    const c = (types[x.type] || types.other)[1];
    Lf.circleMarker([x.lat, x.lon], { radius: 5, color: '#fff', weight: 1, fillColor: c, fillOpacity: 0.9 })
      .bindPopup(`<b>${esc(x.name)}</b><br>${esc((types[x.type] || types.other)[0])} · D${x.d || '?'}/T${x.t || '?'}<br>${x.date ? fmtDate(x.date) : ''}<br>${gcLink(x.gc, esc(x.gc))}`)
      .addTo(layer);
  }
  layer.addTo(map);
  if (pts.length) map.fitBounds(layer.getBounds(), { padding: [20, 20] }); else map.setView([52, 19], 6);
}

// ---------- Import historii ----------
function importModal(ctx) {
  let parsed = null;
  openModal(`<h2>${L('Import historii z geocaching.com', 'Import history from geocaching.com')}</h2>
  <p class="small"><button type="button" class="link-btn" data-fav-paste>★ ${L('Tylko ulubione (FP): wklej kody lub linki', 'Favourites (FP) only: paste codes or links')}</button></p>
  <div class="form">
    <ol class="steps-list small">
      <li>${L('Wejdź na', 'Go to')} <a href="https://www.geocaching.com/pocket/default.aspx" target="_blank" rel="noopener">geocaching.com → Pocket Queries</a> (Premium).</li>
      <li>${L('W sekcji <b>My Finds</b> kliknij <b>Add to Queue</b> (można raz na 3 dni).', 'In the <b>My Finds</b> section click <b>Add to Queue</b> (once every 3 days).')}</li>
      <li>${L('Po kilku–kilkunastu minutach w zakładce <b>Pocket Queries Ready for Download</b> pobierz plik <b>.zip</b>.', 'After a few minutes, download the <b>.zip</b> from <b>Pocket Queries Ready for Download</b>.')}</li>
      <li>${L('Wybierz ten plik tutaj (nie trzeba rozpakowywać).', 'Choose that file here (no need to unzip).')}</li>
    </ol>
    <label class="btn ghost">${icon('upload', 16)} ${L('Wybierz plik .zip / .gpx', 'Choose .zip / .gpx file')}<input type="file" accept=".zip,.gpx,application/zip,application/gpx+xml" multiple hidden data-file></label>
    <div data-preview></div>
    <label class="inline"><input type="checkbox" data-reset ${cfg().before ? 'checked' : ''}> ${L('To cała moja historia: wyzeruj stan początkowy', 'This is my whole history: reset the starting count')}</label>
    <label class="inline"><input type="checkbox" data-fav> ${L('To lista moich ulubionych (oznacz wszystkie jako FP)', 'This is a list of my favourites (mark all as FP)')}</label>
    <p class="muted small">${L('Ponowny import tego samego pliku niczego nie dubluje, tylko aktualizuje. Dni, które masz też jako ręczne wyjście, liczą się raz (większa liczba).', 'Re-importing the same file never duplicates, it only updates. Days you also logged as an outing count once (the higher number).')}</p>
    <div class="form-actions"><button type="button" class="btn" data-go disabled>${L('Importuj', 'Import')}</button></div>
  </div>`, {
    wide: true,
    onMount(m) {
      const prev = m.querySelector('[data-preview]');
      m.querySelector('[data-fav-paste]').onclick = () => favPasteModal(ctx);
      m.querySelector('[data-file]').addEventListener('change', async (e) => {
        prev.innerHTML = `<p class="muted small">${L('Odczytywanie pliku…', 'Reading file…')}</p>`;
        try {
          parsed = parseFinds(await readGpxFiles(e.target.files));
        } catch (err) {
          parsed = null;
          prev.innerHTML = `<p class="small late">${L('Nie udało się odczytać pliku. Upewnij się, że to plik .zip lub .gpx z Pocket Query.', 'Could not read the file. Make sure it is a .zip or .gpx from a Pocket Query.')}</p>`;
          return;
        }
        const { finds: fs, me, noDate } = parsed;
        const have = new Set(db.list('find').map((r) => r.data.gc));
        const fresh = fs.filter((x) => !have.has(x.gc)).length;
        prev.innerHTML = fs.length ? `<div class="import-sum"><b>${fs.length}</b> ${plural(fs.length, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}${fs.length ? ` · ${fmtDate(fs[0].date)} – ${fmtDate(fs[fs.length - 1].date)}` : ''}${me ? ` · ${L('logi', 'logs by')} <b>${esc(me)}</b>` : ''}
          <br><span class="muted small">${L(`nowych: ${fresh}, do aktualizacji: ${fs.length - fresh}`, `new: ${fresh}, to update: ${fs.length - fresh}`)}${noDate ? L(` · pominięte bez daty znalezienia: ${noDate}`, ` · skipped without a find date: ${noDate}`) : ''}</span></div>`
          : `<p class="small late">${L('Nie znaleziono skrytek z wpisem „Found it”.', 'No caches with a “Found it” log found.')}</p>`;
        m.querySelector('[data-go]').disabled = !fs.length;
      });
      m.querySelector('[data-go]').onclick = async () => {
        if (!parsed?.finds.length) return;
        const fav = m.querySelector('[data-fav]').checked;
        const btn = m.querySelector('[data-go]'); btn.disabled = true; btn.textContent = L('Importowanie…', 'Importing…');
        const items = parsed.finds.map((x) => { const old = db.get(`find:${x.gc}`)?.data; return { kind: 'find', id: `find:${x.gc}`, data: { ...(old || {}), ...x, fav: fav || !!old?.fav } }; });
        for (let i = 0; i < items.length; i += 500) await db.saveMany(items.slice(i, i + 500));
        await markImported('geo');
        if (m.querySelector('[data-reset]').checked) await db.saveSettings({ ...M.settings(), geoCfg: { ...cfg(), before: 0 } });
        closeModal(); ctx.go('geo', { tab: 'statystyki' });
        toast(L(`Zaimportowano ${items.length} ${plural(items.length, 'skrytkę', 'skrytki', 'skrytek')}`, `Imported ${items.length} ${items.length === 1 ? 'cache' : 'caches'}`), 3500);
      };
    },
  });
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
    <label>${L('Dystans pieszo (km)', 'Walked (km)')}<input name="km" inputmode="decimal" value="${o.km || ''}" placeholder="${L('np. 6,5', 'e.g. 6.5')}"></label></div>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('z kim, pogoda, co było fajne', 'who with, weather, highlights')}">${esc(o.note || '')}</textarea></label>
    <div class="form-actions">${o.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button type="button" class="btn ghost" data-add-cache>${icon('star', 16)} ${L('Zapamiętaj skrytkę', 'Remember a cache')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div>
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
        await db.remove(o.id); closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

function cacheForm(c = {}, ctx) {
  const pb = photoBox(c.photos);
  const types = TYPES();
  const url = gcUrl(c.gc);
  const dt = { 1: '1', 1.5: '1.5', 2: '2', 2.5: '2.5', 3: '3', 3.5: '3.5', 4: '4', 4.5: '4.5', 5: '5' };
  openModal(`<h2>${c.id ? esc(c.name || c.gc) : L('Nowa skrytka', 'New cache')}</h2><form class="form">
    ${pb.html()}
    <div class="row2"><label>${L('Kod GC', 'GC code')}<input name="gc" value="${esc(c.gc || '')}" placeholder="GC12AB3" autocapitalize="characters"></label>
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(c.name || '')}" placeholder="${L('Nazwa skrytki', 'Cache name')}" required></label></div>
    <label>${L('Typ', 'Type')}</label>${pills('type', Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v[0]])), c.type || 'trad', { toggleable: false })}
    <div class="row3"><label>${L('Data', 'Date')}<input type="date" name="date" value="${c.date || today()}"></label>
    <label>${L('Trudność (D)', 'Difficulty (D)')}<select name="d"><option value="">–</option>${Object.keys(dt).map((v) => `<option${String(c.d) === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
    <label>${L('Teren (T)', 'Terrain (T)')}<select name="t"><option value="">–</option>${Object.keys(dt).map((v) => `<option${String(c.t) === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label></div>
    <label class="inline"><input type="checkbox" name="fav" ${c.fav ? 'checked' : ''}> ★ ${L('Punkt ulubionych przyznany (FP)', 'Favourite point given (FP)')}</label>
    <label class="inline"><input type="checkbox" name="dnf" ${c.dnf ? 'checked' : ''}> ${L('Nieznaleziona (DNF), wrócić tu', 'Not found (DNF), come back')}</label>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('co było wyjątkowe: miejsce, pojemnik, zagadka', 'what made it special: place, container, puzzle')}">${esc(c.note || '')}</textarea></label>
    ${url ? `<a class="link-tag" href="${url}" target="_blank" rel="noopener">${icon('link', 12)} ${L('otwórz na geocaching.com', 'open on geocaching.com')}</a>` : ''}
    <div class="form-actions">${c.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      bindPills(m); pb.bind(m);
      const f = m.querySelector('form');
      // Wklejony link (coord.info/GC…, geocaching.com/geocache/GC…) -> sam kod; dane z importu, jeśli są
      f.gc.addEventListener('change', () => {
        const code = (f.gc.value.match(/GC[0-9A-Z]{2,7}/i) || [''])[0].toUpperCase();
        if (!code) return;
        f.gc.value = code;
        const x = db.get(`find:${code}`)?.data;
        if (x) {
          if (!f.elements.namedItem('name').value) f.elements.namedItem('name').value = x.name;
          if (x.date) f.date.value = x.date;
          if (x.d) f.d.value = String(x.d); if (x.t) f.t.value = String(x.t);
          f.elements.namedItem('type').value = x.type; m.querySelectorAll('[data-pill="type"]').forEach((b) => b.classList.toggle('on', b.dataset.value === x.type));
        }
      });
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
        await db.remove(c.id); closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

function cfgModal(ctx) {
  const imp = db.list('find').length;
  openModal(`<h2>${L('Licznik znalezień', 'Find count')}</h2><form class="form">
    <label>${L('Adventure Laby', 'Adventure Labs')}<input name="labs" inputmode="numeric" value="${cfg().labs || ''}" placeholder="0"></label>
    <p class="muted small">${L(`Laby nie trafiają do plików GPX z Pocket Query – wpisz ich liczbę ręcznie (suma z profilu minus ${imp} z importu).`, `Labs aren’t in Pocket Query GPX files – enter their count by hand (profile total minus the ${imp} imported).`)}</p>
    <label>${L('Znalezione przed aplikacją (bez importu)', 'Found before the app (without import)')}<input name="before" inputmode="numeric" value="${cfg().before || ''}" placeholder="0"></label>
    <p class="muted small">${L('Tylko jeśli nie importujesz historii z GPX. Po imporcie zostaw 0.', 'Only if you don’t import your GPX history. Leave 0 after an import.')}</p>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        await db.saveSettings({ ...M.settings(), geoCfg: { ...cfg(), before: num(d.before) || 0, labs: num(d.labs) || 0 } });
        closeModal(); ctx.rerender(); savedToast();
      };
    },
  });
}

// Oznaczanie FP: wklej kody GC albo linki (np. skopiowaną stronę ulubionych z geocaching.com)
function favPasteModal(ctx) {
  openModal(`<h2>${L('Oznacz ulubione (FP)', 'Mark favourites (FP)')}</h2><div class="form">
    <p class="muted small">${L('Wklej kody GC albo linki do skrytek, w dowolnej formie: po przecinku, w kolumnie, razem z innym tekstem. Możesz też zaznaczyć i skopiować całą listę z geocaching.com: kody zostaną wyłowione automatycznie.', 'Paste GC codes or cache links in any form: comma-separated, one per line, mixed with other text. You can also select and copy a whole list page from geocaching.com: codes are picked out automatically.')}</p>
    <textarea rows="8" data-text placeholder="GC12AB3, https://coord.info/GC4XYZ1 …"></textarea>
    <div data-preview class="small"></div>
    <label class="inline"><input type="checkbox" data-replace> ${L('To pełna lista: zdejmij FP ze skrytek spoza niej', 'This is the full list: remove FP from caches not in it')}</label>
    <div class="form-actions"><button class="btn" data-go disabled>${L('Oznacz', 'Mark')}</button></div></div>`, {
    onMount(m) {
      const ta = m.querySelector('[data-text]');
      let codes = [];
      ta.addEventListener('input', () => {
        codes = [...new Set((ta.value.toUpperCase().match(/GC[0-9A-Z]{2,7}/g) || []))];
        const known = codes.filter((c) => db.get(`find:${c}`)).length;
        m.querySelector('[data-preview]').innerHTML = codes.length ? L(`Kodów: <b>${codes.length}</b>, w Twoich znaleziskach: <b>${known}</b>${codes.length - known ? `, nieznanych: ${codes.length - known} (zostaną dodane jako zapamiętane skrytki)` : ''}`, `Codes: <b>${codes.length}</b>, in your finds: <b>${known}</b>${codes.length - known ? `, unknown: ${codes.length - known} (added as remembered caches)` : ''}`) : '';
        m.querySelector('[data-go]').disabled = !codes.length;
      });
      m.querySelector('[data-go]').onclick = async () => {
        const set = new Set(codes);
        const items = [];
        for (const r of db.list('find')) {
          const fav = set.has(r.data.gc) || (!m.querySelector('[data-replace]').checked && !!r.data.fav);
          if (fav !== !!r.data.fav) items.push({ kind: 'find', id: r.id, data: { ...r.data, fav } });
        }
        const remembered = new Set(db.list('cache').map((r) => (r.data.gc || '').toUpperCase()));
        for (const c of codes) if (!db.get(`find:${c}`) && !remembered.has(c)) items.push({ kind: 'cache', id: null, data: { gc: c, name: c, type: 'other', fav: true, date: null, photos: [] } });
        if (items.length) await db.saveMany(items);
        closeModal(); ctx.go('geo', { tab: 'skrytki', f: 'fav' }); toast(L(`Zaktualizowano ${items.length} ${plural(items.length, 'skrytkę', 'skrytki', 'skrytek')}`, `Updated ${items.length} ${items.length === 1 ? 'cache' : 'caches'}`));
      };
    },
  });
}

// ---------- Moje skrytki (jako właściciel) ----------
// owned:<id> -> { gc, name, type, d, t, size, placed, place, lat, lon, status, finds, fps, dnfs, lastFound, lastMaint, note, logs, photos[], hist: [{date, finds, fps}] }
const STATUS = () => ({ active: [L('Aktywna', 'Active'), '#16a34a'], disabled: [L('Wyłączona', 'Disabled'), '#d97706'], archived: [L('Zarchiwizowana', 'Archived'), '#64748b'] });
const daysSince = (d) => (d ? Math.round((parseISO(today()) - parseISO(d)) / 864e5) : null);
function ageText(from) {
  const a = parseISO(from), b = parseISO(today());
  let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
  if (b.getDate() < a.getDate()) m--;
  const y = Math.floor(m / 12), mm = m % 12;
  if (m < 1) return `${daysSince(from)} ${plural(daysSince(from), 'dzień', 'dni', 'dni', ['day', 'days'])}`;
  return [y ? `${y} ${plural(y, 'rok', 'lata', 'lat', ['year', 'years'])}` : '', mm ? `${mm} ${plural(mm, 'miesiąc', 'miesiące', 'miesięcy', ['month', 'months'])}` : ''].filter(Boolean).join(' ');
}

function ownedHtml() {
  const own = db.list('owned').sort((a, b) => (a.data.placed || '').localeCompare(b.data.placed || ''));
  const types = TYPES(), st = STATUS();
  const add = `<div class="form-actions left"><button class="btn" data-action="own-new">${icon('plus', 16)} ${L('Dodaj moją skrytkę', 'Add my cache')}</button></div>`;
  if (!own.length) return `<div class="card">${emptyState(L('Tu będą skrytki założone przez Ciebie: wiek, znalezienia, FP, ostatni serwis, wykres z czasem.', 'Caches you own go here: age, finds, FPs, last maintenance, a chart over time.'), add)}</div>`;
  const tf = sum(own.map((o) => Number(o.data.finds) || 0)), tfp = sum(own.map((o) => Number(o.data.fps) || 0));
  const cards = own.map((r) => {
    const o = r.data, ty = types[o.type] || types.other, s = st[o.status || 'active'];
    const age = o.placed ? daysSince(o.placed) : null;
    const months = age ? Math.max(1, age / 30.44) : null;
    const perMonth = months && o.finds ? o.finds / months : null;
    const fpPct = o.finds ? Math.round(((o.fps || 0) / o.finds) * 100) : null;
    const lf = daysSince(o.lastFound), lm = daysSince(o.lastMaint);
    const nextMs = [10, 25, 50, 100, 150, 200, 250, 300, 500, 750, 1000].find((m) => m > (o.finds || 0));
    const eta = perMonth && nextMs ? addDays(today(), Math.round(((nextMs - o.finds) / perMonth) * 30.44)) : null;
    const hist = (o.hist || []).slice().sort((a, b) => a.date.localeCompare(b.date));
    const stat = (label, value, sub = '', warn = false) => `<div class="own-stat${warn ? ' warn' : ''}"><small>${label}</small><b>${value}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</div>`;
    return `<section class="card own-card" style="--c:${ty[1]}">
      <div class="own-top">
        <div class="own-img">${o.photos?.length ? `<img data-blob="${esc(o.photos[0])}" alt="">` : `<span class="no-img cache-ph">${icon('geo', 40)}</span>`}</div>
        <div class="own-main">
          <p class="eyebrow" style="color:${s[1]}">● ${s[0]}</p>
          <h2>${esc(o.name || o.gc)}</h2>
          <p class="muted small">${tIco(o.type, 16)} ${esc(ty[0])}${o.gc ? ` · ${gcLink(o.gc, esc(o.gc))}` : ''}${o.d ? ` · D${o.d}/T${o.t || '?'}` : ''}${o.size ? ` · ${esc(o.size)}` : ''}${o.place ? ` · ${esc(o.place.split(', ').map(landName).join(', '))}` : ''}</p>
          ${o.placed ? `<p class="small">${L('Założona', 'Placed')} ${fmtDate(o.placed)} · <b>${ageText(o.placed)}</b> ${L('temu', 'ago')}</p>` : ''}
          <div class="form-actions left"><button class="btn sm" data-action="own-update" data-id="${r.id}">${icon('sync', 14)} ${L('Aktualizuj liczby', 'Update numbers')}</button><button class="btn ghost sm" data-action="own-maint" data-id="${r.id}">${icon('check', 14)} ${L('Zapisz serwis', 'Log maintenance')}</button><button class="btn ghost sm" data-action="own-edit" data-id="${r.id}">${icon('edit', 14)} ${L('Edytuj', 'Edit')}</button></div>
        </div>
      </div>
      <div class="own-stats">
        ${stat(L('Znalezienia', 'Finds'), o.finds ?? '–', perMonth ? `${fmtNum(perMonth, 1)} / ${L('mies.', 'mo')}` : '')}
        ${stat(L('Punkty FP', 'Favourite points'), o.fps ?? '–', fpPct !== null ? `${fpPct}% ${L('znalazców', 'of finders')}` : '')}
        ${stat(L('Ostatnie znalezienie', 'Last found'), lf !== null ? (lf === 0 ? L('dziś', 'today') : `${lf} ${plural(lf, 'dzień', 'dni', 'dni', ['day', 'days'])}`) : '–', o.lastFound ? fmtDate(o.lastFound) : '', lf !== null && lf > 180)}
        ${stat(L('Ostatni serwis', 'Last maintenance'), lm !== null ? `${lm} ${plural(lm, 'dzień', 'dni', 'dni', ['day', 'days'])}` : '–', lm !== null && lm > 365 ? L('ponad rok temu', 'over a year ago') : o.lastMaint ? fmtDate(o.lastMaint) : '', lm !== null && lm > 365)}
        ${o.dnfs ? stat('DNF', o.dnfs, o.finds ? `${Math.round((o.dnfs / (o.finds + o.dnfs)) * 100)}% ${L('prób', 'of attempts')}` : '') : ''}
        ${eta ? stat(L(`${nextMs}. znalezienie`, `Find #${nextMs}`), L('ok. ', '~') + fmtDate(eta, true), L('przy obecnym tempie', 'at the current pace')) : ''}
      </div>
      ${hist.length >= 2 ? `<h3>${L('Znalezienia w czasie', 'Finds over time')}</h3>${lineChart({ series: [{ values: hist.map((h) => h.finds), color: ty[1], area: true }, { values: hist.map((h) => h.fps || 0), color: '#f5a524' }], labels: hist.map((h) => `${Number(h.date.slice(8))}.${h.date.slice(5, 7)}.${h.date.slice(2, 4)}`), height: 150, showDots: true, labelEvery: Math.max(1, Math.ceil(hist.length / 6)), tips: hist.map((h) => `${fmtDate(h.date)}: ${h.finds} · FP ${h.fps || 0}`) })}<p class="muted small"><span style="color:${ty[1]}">●</span> ${L('znalezienia', 'finds')} · <span style="color:#f5a524">●</span> FP</p>` : `<p class="muted small">${L('Wykres znalezień w czasie pojawi się po co najmniej dwóch aktualizacjach liczb.', 'The finds-over-time chart appears after at least two number updates.')}</p>`}
      ${o.logs ? `<div class="recipe-notes"><h3>${L('Najfajniejsze wpisy', 'Favourite logs')}</h3><p>${esc(o.logs).replace(/\n/g, '<br>')}</p></div>` : ''}
    </section>`;
  }).join('');
  return `${own.length > 1 ? `<div class="grid-4 kpis"><div class="card kpi"><small>${L('Moje skrytki', 'My caches')}</small><strong>${own.length}</strong></div><div class="card kpi"><small>${L('Znalezienia łącznie', 'Total finds')}</small><strong>${tf}</strong></div><div class="card kpi"><small>FP</small><strong>${tfp}</strong></div><div class="card kpi"><small>FP %</small><strong>${tf ? Math.round((tfp / tf) * 100) : 0}%</strong></div></div>` : ''}
    ${cards}${add}`;
}

function ownedForm(o = {}, ctx) {
  const pb = photoBox(o.photos);
  const types = TYPES();
  openModal(`<h2>${o.id ? esc(o.name || o.gc) : L('Nowa własna skrytka', 'New owned cache')}</h2><form class="form">
    ${pb.html()}
    <label class="btn ghost sm fill-gpx">${icon('upload', 14)} ${L('Wypełnij z pliku GPX/ZIP (Pocket Query „I own”)', 'Fill from a GPX/ZIP (Pocket Query “I own”)')}<input type="file" accept=".zip,.gpx" hidden data-gpx></label>
    <div class="row2"><label>${L('Kod GC', 'GC code')}<input name="gc" value="${esc(o.gc || '')}" placeholder="GC12AB3"></label>
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(o.name || '')}" placeholder="${L('Nazwa skrytki', 'Cache name')}" required></label></div>
    <label>${L('Typ', 'Type')}</label>${pills('type', Object.fromEntries(Object.entries(types).map(([k, v]) => [k, v[0]])), o.type || 'trad', { toggleable: false })}
    <label>Status</label>${pills('status', Object.fromEntries(Object.entries(STATUS()).map(([k, v]) => [k, v[0]])), o.status || 'active', { toggleable: false })}
    <div class="row3"><label>${L('Założona', 'Placed')}<input type="date" name="placed" value="${o.placed || ''}"></label>
    <label>D<input name="d" inputmode="decimal" value="${o.d || ''}" placeholder="1–5"></label><label>T<input name="t" inputmode="decimal" value="${o.t || ''}" placeholder="1–5"></label></div>
    <div class="row2"><label>${L('Rozmiar', 'Size')}<input name="size" value="${esc(o.size || '')}" placeholder="Micro, Small…"></label><label>${L('Gdzie', 'Where')}<input name="place" value="${esc(o.place || '')}" placeholder="${L('np. Kraków, park', 'e.g. Kraków, park')}"></label></div>
    <div class="row3"><label>${L('Znalezienia', 'Finds')}<input name="finds" inputmode="numeric" value="${o.finds ?? ''}" placeholder="0"></label><label>FP<input name="fps" inputmode="numeric" value="${o.fps ?? ''}" placeholder="0"></label><label>DNF<input name="dnfs" inputmode="numeric" value="${o.dnfs ?? ''}" placeholder="0"></label></div>
    <div class="row2"><label>${L('Ostatnie znalezienie', 'Last found')}<input type="date" name="lastFound" value="${o.lastFound || ''}"></label><label>${L('Ostatni serwis', 'Last maintenance')}<input type="date" name="lastMaint" value="${o.lastMaint || ''}"></label></div>
    <label>${L('Najfajniejsze wpisy z logbooka', 'Favourite logbook entries')}<textarea name="logs" rows="3" placeholder="${L('cytaty z logów, które Cię ucieszyły', 'quotes from logs that made your day')}">${esc(o.logs || '')}</textarea></label>
    <label>${L('Notatka (pojemnik, gdzie dokładnie, co wymienić)', 'Note (container, exact spot, what to replace)')}<textarea name="note" rows="2" placeholder="${L('np. pod kamieniem, wymienić logbook', 'e.g. under a rock, replace the logbook')}">${esc(o.note || '')}</textarea></label>
    <p class="muted small">${L('Liczby znalezień i FP przepisz ze strony skrytki: geocaching.com nie udostępnia ich w plikach GPX.', 'Copy find and FP counts from the cache page: geocaching.com doesn’t include them in GPX files.')}</p>
    <div class="form-actions">${o.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    wide: true,
    onMount(m) {
      bindPills(m); pb.bind(m);
      const f = m.querySelector('form');
      const set = (n, v) => { if (v !== null && v !== undefined && v !== '') f.elements.namedItem(n).value = v; };
      m.querySelector('[data-gpx]').addEventListener('change', async (e) => {
        try {
          const cs = parseCaches(await readGpxFiles(e.target.files));
          const c = cs.find((x) => !f.gc.value || x.gc === f.gc.value.trim().toUpperCase()) || cs[0];
          if (!c) { toast(L('Brak skrytek w pliku', 'No caches in the file')); return; }
          ['gc', 'name', 'placed', 'd', 't', 'size', 'place', 'lastFound', 'lastMaint'].forEach((k) => set(k, c[k]));
          m.querySelectorAll('[data-pill="type"]').forEach((b) => b.classList.toggle('on', b.dataset.value === c.type)); f.elements.namedItem('type').value = c.type;
          m.querySelectorAll('[data-pill="status"]').forEach((b) => b.classList.toggle('on', b.dataset.value === c.status)); f.elements.namedItem('status').value = c.status;
          toast(L('Wypełniono z pliku', 'Filled from file'));
        } catch { toast(L('Nie udało się odczytać pliku', 'Could not read the file')); }
      });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const photos = await pb.commit();
        const prev = o.id ? db.get(o.id).data : {};
        const data = { ...prev, gc: d.gc.trim().toUpperCase(), name: d.name.trim(), type: d.type, status: d.status, placed: d.placed || null, d: num(d.d), t: num(d.t), size: d.size.trim(), place: d.place.trim(),
          finds: num(d.finds), fps: num(d.fps), dnfs: num(d.dnfs), lastFound: d.lastFound || null, lastMaint: d.lastMaint || null, logs: d.logs.trim(), note: d.note.trim(), photos };
        // zapis punktu na wykres, jeśli liczby się zmieniły
        const hist = [...(prev.hist || [])].filter((h) => h.date !== today());
        if (data.finds !== null && (data.finds !== prev.finds || data.fps !== prev.fps || !prev.hist?.length)) hist.push({ date: today(), finds: data.finds, fps: data.fps || 0 });
        await db.save('owned', { ...data, hist: hist.length ? hist : prev.hist || [] }, o.id || null);
        closeModal(); ctx.go('geo', { tab: 'moje' }); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć tę skrytkę z aplikacji?', 'Delete this cache from the app?'))) return;
        for (const path of o.photos || []) await db.deleteBlob(path);
        await db.remove(o.id); closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

// Serwis: wybór daty (domyślnie dziś) + krótka notatka, co zrobione
function maintModal(r, ctx) {
  const o = r.data;
  openModal(`<h2>${L('Serwis skrytki', 'Cache maintenance')}</h2><form class="form">
    <label>${L('Kiedy', 'When')}<input type="date" name="date" value="${today()}" max="${today()}" required></label>
    <label>${L('Co zrobione', 'What was done')}<input name="what" placeholder="${L('np. nowy logbook, wymiana pojemnika', 'e.g. new logbook, replaced container')}"></label>
    ${o.maints?.length ? `<div class="history"><h4>${L('Poprzednie serwisy', 'Previous maintenance')}</h4>${o.maints.slice().reverse().map((x) => `<div class="hist-row"><span>${fmtDate(x.date)}</span><span></span><small class="muted">${esc(x.what || '')}</small></div>`).join('')}</div>` : ''}
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const maints = [...(o.maints || []), { date: d.date, what: d.what.trim() }].sort((a, b) => a.date.localeCompare(b.date));
        await db.save('owned', { ...o, maints, lastMaint: maints[maints.length - 1].date }, r.id);
        closeModal(); ctx.rerender(); toast(L('Zapisano serwis', 'Maintenance logged'));
      };
    },
  });
}

// Szybka aktualizacja: nowe liczby + punkt na wykresie
function ownedUpdate(r, ctx) {
  const o = r.data;
  openModal(`<h2>${esc(o.name || o.gc || '')}</h2><form class="form">
    <p class="muted small">${L('Przepisz aktualne liczby ze strony skrytki.', 'Copy the current numbers from the cache page.')} ${gcUrl(o.gc) ? gcLink(o.gc, `${L('Otwórz', 'Open')} ${esc(o.gc)}`) : ''}</p>
    <div class="row3"><label>${L('Znalezienia', 'Finds')}<input name="finds" inputmode="numeric" value="${o.finds ?? ''}" placeholder="0" required></label><label>FP<input name="fps" inputmode="numeric" value="${o.fps ?? ''}" placeholder="0"></label><label>DNF<input name="dnfs" inputmode="numeric" value="${o.dnfs ?? ''}" placeholder="0"></label></div>
    <label>${L('Ostatnie znalezienie', 'Last found')}<input type="date" name="lastFound" value="${o.lastFound || ''}" max="${today()}"></label>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const finds = num(d.finds), fps = num(d.fps) || 0;
        const hist = [...(o.hist || [])].filter((h) => h.date !== today());
        hist.push({ date: today(), finds, fps });
        await db.save('owned', { ...o, finds, fps, dnfs: num(d.dnfs), lastFound: d.lastFound || o.lastFound, hist }, r.id);
        closeModal(); ctx.rerender(); toast(L('Zaktualizowano', 'Updated'));
      };
    },
  });
}

// Szczegóły dnia z mapy: skrytki z importu + ręczne wyjścia
function dayModal(date, ctx) {
  const types = TYPES();
  const fs = db.list('find').map((r) => r.data).filter((x) => x.date === date).sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), locale()));
  const outs = db.list('geo').filter((r) => r.data.date === date);
  if (!fs.length && !outs.length) { outForm({ date }, ctx); return; }
  openModal(`<h2>${fmtDate(date)}</h2>
    ${fs.length ? `<p class="muted small">${fs.length} ${plural(fs.length, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}${[...new Set(fs.map((x) => (x.state && x.state !== 'None' ? x.state : landName(x.country))).filter(Boolean))].length ? ' · ' + esc([...new Set(fs.map((x) => (x.state && x.state !== 'None' ? x.state : landName(x.country))).filter(Boolean))].join(', ')) : ''}</p>
    <ul class="day-finds">${fs.map((x) => { const ty = types[x.type] || types.other; return `<li style="--c:${ty[1]}">${tIco(x.type, 16)} ${gcLink(x.gc, `<b>${esc(x.name || x.gc)}</b>`)}<small class="muted">${esc(ty[0])} · D${x.d || '?'}/T${x.t || '?'}${x.size ? ' · ' + esc(x.size) : ''}${x.fav ? ' · ★' : ''}</small></li>`; }).join('')}</ul>` : ''}
    ${outs.map((o) => `<button class="btn ghost sm" data-out="${o.id}">${icon('edit', 14)} ${L('Wyjście', 'Outing')}: ${finds(o.data)}${o.data.place ? ' · ' + esc(o.data.place) : ''}</button>`).join(' ')}
    <div class="form-actions">${!outs.length ? `<button class="btn ghost" data-new-out>${icon('plus', 16)} ${L('Dodaj notatkę / zdjęcia z tego dnia', 'Add note / photos for this day')}</button>` : ''}</div>`, {
    wide: true,
    onMount(m) {
      m.querySelectorAll('[data-out]').forEach((b) => (b.onclick = () => { const r = db.get(b.dataset.out); outForm({ id: r.id, ...r.data }, ctx); }));
      m.querySelector('[data-new-out]')?.addEventListener('click', () => outForm({ date, finds: fs.length }, ctx));
    },
  });
}

export function mount(el, p, ctx) {
  if (p.tab === 'mapa') drawMap(el);
  if (p.add) { history.replaceState(null, '', '#/geo'); outForm({ date: p.d || today() }, ctx); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    e.preventDefault();
    const a = t.dataset.action;
    if (a === 'new-out') outForm({}, ctx);
    else if (a === 'new-cache') cacheForm({}, ctx);
    else if (a === 'out') { const r = db.get(t.dataset.id); if (r) outForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'cache') { const r = db.get(t.dataset.id); if (r) cacheForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'cfg') cfgModal(ctx);
    else if (a === 'geo-day') { if (t.dataset.date <= today()) dayModal(t.dataset.date, ctx); }
    else if (a === 'import') importModal(ctx);
    else if (a === 'own-new') ownedForm({}, ctx);
    else if (a === 'fav-paste') favPasteModal(ctx);
    else if (a === 'own-edit') { const r = db.get(t.dataset.id); if (r) ownedForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'own-update') { const r = db.get(t.dataset.id); if (r) ownedUpdate(r, ctx); }
    else if (a === 'own-maint') { const r = db.get(t.dataset.id); if (r) maintModal(r, ctx); }
    else if (a === 'sort') { let s = 'date-desc'; try { s = localStorage.getItem('dpd.geoSort') || s; } catch { /* brak */ } const [k, d] = s.split('-'); const ns = k === t.dataset.k ? `${k}-${d === 'asc' ? 'desc' : 'asc'}` : `${t.dataset.k}-${t.dataset.k === 'date' ? 'desc' : 'asc'}`; try { localStorage.setItem('dpd.geoSort', ns); } catch { /* brak */ } ctx.rerender(); }
    else if (a === 'view') { try { localStorage.setItem('dpd.geoView', t.dataset.v); } catch { /* brak */ } ctx.rerender(); }
    else if (a === 'remember') { const x = db.get(`find:${t.dataset.gc}`)?.data; if (x) cacheForm({ gc: x.gc, name: x.name, type: x.type, d: x.d, t: x.t, date: x.date, fav: !!x.fav }, ctx); }
  });
}
