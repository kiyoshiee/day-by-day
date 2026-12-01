// Widok „Podróże”: miasta i kraje, w których się było – mapa świata, statystyki, ciekawostki.
//
// Dane: rekordy 'place' (miasto: nazwa, kraj, współrzędne, daty pobytów, notatka) i 'country'
// (kraj zaznaczony ręcznie, bez miasta). Kraje uzupełniają się też same z zaimportowanych skrytek
// geocachingowych (pole „country” w GPX). Mapa i dane krajów (js/data/world.js) wczytują się
// dopiero po wejściu w zakładkę.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, toast, emptyState, formData } from '../ui.js';
import { progressBar } from '../charts.js';
import { today, esc, fmtDate, fmtNum } from '../util.js';
import { L, plural, locale, isPL } from '../i18n.js';

let WORLD = null;
const loadWorld = () => import('../data/world.js').then((m) => { WORLD = m.WORLD; });

// ---------- Odwzorowanie Equal Earth (to samo co przy generowaniu mapy) ----------
const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, MM = Math.sqrt(3) / 2, S = 1000 / (2 * 2.70646), YMAX = 1.31733;
function proj(lon, lat) {
  const l = (lon * Math.PI) / 180, t = Math.asin(MM * Math.sin((lat * Math.PI) / 180)), t2 = t * t, t6 = t2 * t2 * t2;
  const x = (l * Math.cos(t)) / (MM * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2)));
  const y = t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2));
  return [500 + x * S, (YMAX - y) * S];
}
const km = (a, b) => { // odległość po kuli ziemskiej
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};

// ---------- Kontynenty ----------
const CONT = {
  get Europe() { return L('Europa', 'Europe'); }, get Asia() { return L('Azja', 'Asia'); }, get Africa() { return L('Afryka', 'Africa'); },
  get 'North America'() { return L('Ameryka Płn.', 'North America'); }, get 'South America'() { return L('Ameryka Płd.', 'South America'); }, get Oceania() { return L('Oceania', 'Oceania'); },
};
const contOf = (c) => {
  if (c.cont && CONT[c.cont] !== undefined) return c.cont;
  if (c.region === 'Americas') return c.sub === 'South America' ? 'South America' : 'North America';
  return CONT[c.region] !== undefined ? c.region : null;
};

// ---------- Dane użytkownika ----------
const cName = (cc) => (WORLD?.countries[cc] ? (isPL() ? WORLD.countries[cc].pl : WORLD.countries[cc].en) : cc);
// Flagi jako obrazki (Windows nie pokazuje emoji flag, tylko litery)
const flag = (cc) => (cc ? `<img class="tv-fl" src="https://flagcdn.com/${cc.toLowerCase()}.svg" alt="" loading="lazy">` : '');
const cfg = () => M.settings().travel || {};
const places = () => db.list('place').map((r) => ({ id: r.id, ...r.data, visits: [...(r.data.visits || [])].sort() }));

// Kraj z GPX (np. „Latvia”, „United States”) → kod ISO
const ALIAS = { 'united states': 'US', usa: 'US', 'czech republic': 'CZ', czechia: 'CZ', 'united kingdom': 'GB', russia: 'RU', 'russian federation': 'RU', 'south korea': 'KR', 'north macedonia': 'MK', macedonia: 'MK', 'bosnia and herzegovina': 'BA', 'vatican city': 'VA', 'ivory coast': 'CI', 'the netherlands': 'NL', netherlands: 'NL', moldova: 'MD', turkey: 'TR', türkiye: 'TR' };
function ccFromName(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  if (ALIAS[n]) return ALIAS[n];
  for (const [cc, c] of Object.entries(WORLD.countries)) if (c.en.toLowerCase() === n || c.pl.toLowerCase() === n) return cc;
  return null;
}
function geoCountries() {
  const out = {};
  if (cfg().useGeo === false) return out;
  for (const r of db.list('find')) {
    const cc = ccFromName(r.data.country);
    if (!cc || !r.data.date) continue;
    const o = (out[cc] ||= { first: r.data.date, n: 0 });
    o.n++; if (r.data.date < o.first) o.first = r.data.date;
  }
  return out;
}
// Wszystkie odwiedzone kraje: z miast, zaznaczone ręcznie i z geocachingu
function visited() {
  const map = {};
  const add = (cc, date, src) => { if (!cc) return; const o = (map[cc] ||= { cc, first: null, cities: 0, visits: 0, src: new Set() }); o.src.add(src); if (date && (!o.first || date < o.first)) o.first = date; };
  for (const p of places()) { add(p.cc, p.visits[0], 'city'); map[p.cc].cities++; map[p.cc].visits += p.visits.length || 1; }
  for (const r of db.list('country')) add(r.data.cc, r.data.first || null, 'manual');
  for (const [cc, o] of Object.entries(geoCountries())) add(cc, o.first, 'geo');
  return map;
}

// ---------- Mapa ----------
function mapSvg(vis, pl, view) {
  const hasShape = new Set(WORLD.shapes.map((s) => s.id));
  const paths = WORLD.shapes.map((s) => `<path d="${s.d}" class="tv-c${vis[s.id] ? ' on' : ''}" data-cc="${s.id}"><title>${esc(cName(s.id))}${vis[s.id] ? ' ✓' : ''}</title></path>`).join('');
  // małe państwa bez kształtu w tej skali (Malta, Singapur…) – kropka, jeśli odwiedzone
  const tiny = Object.keys(vis).filter((cc) => !hasShape.has(cc) && WORLD.countries[cc]?.ll).map((cc) => { const [x, y] = proj(WORLD.countries[cc].ll[1], WORLD.countries[cc].ll[0]); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" class="tv-tiny" data-cc="${cc}"><title>${esc(cName(cc))}</title></circle>`; }).join('');
  const dots = pl.map((p) => { const [x, y] = proj(p.lon, p.lat); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="tv-dot" data-place="${p.id}"><title>${esc(p.name)}</title></circle>`; }).join('');
  return `<svg class="tv-map" viewBox="${view}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${L('Mapa odwiedzonych krajów', 'Map of visited countries')}">${paths}${tiny}<g class="tv-dots">${dots}</g></svg>`;
}
const VIEW_WORLD = '0 0 1000 440';
const VIEW_EUROPE = (() => { const a = proj(-12, 71), b = proj(42, 34); return `${a[0].toFixed(0)} ${a[1].toFixed(0)} ${(b[0] - a[0]).toFixed(0)} ${(b[1] - a[1]).toFixed(0)}`; })();
function fitView(vis, pl) {
  const pts = [...pl.map((p) => proj(p.lon, p.lat)), ...Object.keys(vis).map((cc) => WORLD.countries[cc]?.ll).filter(Boolean).map((ll) => proj(ll[1], ll[0]))];
  if (!pts.length) return VIEW_WORLD;
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  const w = Math.max(120, (x1 - x0) * 1.35), h = Math.max(70, (y1 - y0) * 1.5, w * 0.45);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return `${(cx - w / 2).toFixed(0)} ${(cy - h / 2).toFixed(0)} ${w.toFixed(0)} ${h.toFixed(0)}`;
}

// ---------- Statystyki i ciekawostki ----------
function factsHtml(vis, pl) {
  const ccs = Object.keys(vis).filter((cc) => WORLD.countries[cc]);
  if (!ccs.length) return '';
  const C = (cc) => WORLD.countries[cc];
  const pop = ccs.reduce((s, cc) => s + (C(cc).pop || 0), 0);
  const area = ccs.reduce((s, cc) => s + (C(cc).area || 0), 0);
  const WORLD_POP = 8.1e9, PL_AREA = 312679;
  const bySize = [...ccs].sort((a, b) => (C(b).area || 0) - (C(a).area || 0));
  const langs = new Set(ccs.flatMap((cc) => C(cc).lang || [])), curs = new Set(ccs.flatMap((cc) => C(cc).cur || []));
  const land = ccs.filter((cc) => C(cc).land);
  const facts = [];
  facts.push(L(`Odwiedzone kraje to razem <b>${fmtNum(pop / 1e6, 0)} mln</b> ludzi – <b>${fmtNum((pop / WORLD_POP) * 100, 1)}%</b> ludzkości.`, `Your countries are home to <b>${fmtNum(pop / 1e6, 0)} million</b> people – <b>${fmtNum((pop / WORLD_POP) * 100, 1)}%</b> of humanity.`));
  facts.push(L(`Ich łączna powierzchnia to <b>${fmtNum(area / 1e6, 2)} mln km²</b>, czyli <b>${fmtNum(area / PL_AREA, 1)}×</b> Polska.`, `Their total area is <b>${fmtNum(area / 1e6, 2)} million km²</b> – <b>${fmtNum(area / PL_AREA, 1)}×</b> Poland.`));
  if (bySize.length > 1) facts.push(L(`Największy: ${flag(bySize[0])} <b>${esc(cName(bySize[0]))}</b>, najmniejszy: ${flag(bySize.at(-1))} <b>${esc(cName(bySize.at(-1)))}</b> (${fmtNum(C(bySize.at(-1)).area, 0)} km²).`, `Largest: ${flag(bySize[0])} <b>${esc(cName(bySize[0]))}</b>, smallest: ${flag(bySize.at(-1))} <b>${esc(cName(bySize.at(-1)))}</b> (${fmtNum(C(bySize.at(-1)).area, 0)} km²).`));
  facts.push(L(`Te kraje mają razem <b>${langs.size}</b> ${plural(langs.size, 'język urzędowy', 'języki urzędowe', 'języków urzędowych')} i <b>${curs.size}</b> ${plural(curs.size, 'walutę', 'waluty', 'walut')}.`, `Those countries have <b>${langs.size}</b> official ${langs.size === 1 ? 'language' : 'languages'} and <b>${curs.size}</b> ${curs.size === 1 ? 'currency' : 'currencies'}.`));
  if (land.length) facts.push(L(`${land.length} ${plural(land.length, 'kraj nie ma', 'kraje nie mają', 'krajów nie ma')} dostępu do morza: ${land.slice(0, 5).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}${land.length > 5 ? '…' : ''}`, `${land.length} landlocked: ${land.slice(0, 5).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}${land.length > 5 ? '…' : ''}`));
  const home = cfg().home;
  const homeCc = home?.cc || 'PL';
  const nb = (C(homeCc)?.borders || []).filter((cc) => WORLD.countries[cc]);
  if (nb.length) facts.push(L(`Sąsiedzi kraju ${flag(homeCc)} ${esc(cName(homeCc))}: odwiedzone <b>${nb.filter((cc) => vis[cc]).length} z ${nb.length}</b>${nb.some((cc) => !vis[cc]) ? ` – brakuje: ${nb.filter((cc) => !vis[cc]).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}` : ' – komplet!'}`, `Neighbours of ${flag(homeCc)} ${esc(cName(homeCc))}: <b>${nb.filter((cc) => vis[cc]).length} of ${nb.length}</b> visited${nb.some((cc) => !vis[cc]) ? ` – missing: ${nb.filter((cc) => !vis[cc]).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}` : ' – all of them!'}`));
  if (pl.length > 1) {
    const north = [...pl].sort((a, b) => b.lat - a.lat)[0], south = [...pl].sort((a, b) => a.lat - b.lat)[0];
    facts.push(L(`Najdalej na północ: <b>${esc(north.name)}</b> (${fmtNum(north.lat, 1)}° N), na południe: <b>${esc(south.name)}</b> (${fmtNum(Math.abs(south.lat), 1)}° ${south.lat >= 0 ? 'N' : 'S'}).`, `Furthest north: <b>${esc(north.name)}</b> (${fmtNum(north.lat, 1)}° N), south: <b>${esc(south.name)}</b> (${fmtNum(Math.abs(south.lat), 1)}° ${south.lat >= 0 ? 'N' : 'S'}).`));
  }
  if (home && pl.length) {
    const far = pl.map((p) => ({ p, d: km(home, p) })).sort((a, b) => b.d - a.d)[0];
    if (far.d > 1) facts.push(L(`Najdalej od domu: <b>${esc(far.p.name)}</b> – ${fmtNum(far.d, 0)} km w linii prostej.`, `Furthest from home: <b>${esc(far.p.name)}</b> – ${fmtNum(far.d, 0)} km as the crow flies.`));
  }
  const most = Object.values(vis).filter((v) => v.visits).sort((a, b) => b.visits - a.visits)[0];
  if (most && most.visits > 1) facts.push(L(`Najczęściej wracasz do: ${flag(most.cc)} <b>${esc(cName(most.cc))}</b> (${most.visits} ${plural(most.visits, 'pobyt', 'pobyty', 'pobytów')}).`, `You keep coming back to ${flag(most.cc)} <b>${esc(cName(most.cc))}</b> (${most.visits} stays).`));
  return `<div class="card"><h3>${L('Ciekawostki', 'Fun facts')}</h3><ul class="tv-facts">${facts.map((f) => `<li>${f}</li>`).join('')}</ul></div>`;
}

function statsHtml(vis, pl) {
  const un = Object.entries(WORLD.countries).filter(([, c]) => c.un);
  const conts = Object.keys(CONT).map((k) => {
    const all = un.filter(([, c]) => contOf(c) === k);
    const v = Object.keys(vis).filter((cc) => WORLD.countries[cc] && contOf(WORLD.countries[cc]) === k);
    return { k, n: v.length, total: all.length };
  });
  const firsts = Object.values(vis).filter((v) => v.first).sort((a, b) => b.first.localeCompare(a.first));
  const byYear = {};
  for (const v of firsts) (byYear[v.first.slice(0, 4)] ||= []).push(v);
  return `<div class="grid-2">
    <div class="card"><h3>${L('Kontynenty', 'Continents')}</h3><div class="rate-list">${conts.map((c) => `<div class="rate"><span>${CONT[c.k]}</span>${progressBar(c.total ? c.n / c.total : 0, c.n ? 'var(--accent)' : 'var(--track)')}<b>${c.n}/${c.total}</b></div>`).join('')}</div></div>
    ${factsHtml(vis, pl)}
  </div>
  ${firsts.length ? `<div class="card"><h3>${L('Pierwszy raz w…', 'First time in…')}</h3><div class="tv-timeline">${Object.entries(byYear).map(([y, list]) => `<div class="tv-year"><b>${y}</b><div class="tv-chips">${list.map((v) => `<button class="tv-chip" data-country="${v.cc}">${flag(v.cc)} ${esc(cName(v.cc))}</button>`).join('')}</div></div>`).join('')}</div></div>` : ''}`;
}

function citiesHtml(pl) {
  if (!pl.length) return `<div class="card">${emptyState(L('Dodaj pierwsze miasto – wpisz nazwę, a współrzędne i kraj uzupełnią się same.', 'Add your first city – type its name and the coordinates and country fill in by themselves.'), `<button class="btn" data-action="add">${icon('plus', 16)} ${L('Dodaj miasto', 'Add city')}</button>`)}</div>`;
  const rows = [...pl].sort((a, b) => (b.visits.at(-1) || '').localeCompare(a.visits.at(-1) || '') || a.name.localeCompare(b.name, locale()));
  return `<div class="card"><ul class="tv-list">${rows.map((p) => `<li><button data-place="${p.id}"><span class="tv-flag">${flag(p.cc)}</span><span class="tv-main"><b>${esc(p.name)}</b><small class="muted">${esc(cName(p.cc))}${p.region ? ` · ${esc(p.region)}` : ''}</small></span><span class="tv-side">${p.visits.length ? `${fmtDate(p.visits.at(-1))}${p.visits.length > 1 ? `<small class="muted">${p.visits.length}×</small>` : ''}` : ''}</span></button></li>`).join('')}</ul></div>`;
}

function countriesHtml(vis) {
  const list = Object.values(vis).sort((a, b) => cName(a.cc).localeCompare(cName(b.cc), locale()));
  if (!list.length) return `<div class="card">${emptyState(L('Jeszcze żadnego kraju. Dodaj miasto albo zaznacz kraj.', 'No countries yet. Add a city or mark a country.'))}</div>`;
  const src = (v) => [v.src.has('city') ? L(`${v.cities} ${plural(v.cities, 'miasto', 'miasta', 'miast')}`, `${v.cities} ${v.cities === 1 ? 'city' : 'cities'}`) : '', v.src.has('geo') ? L('geocaching', 'geocaching') : '', v.src.has('manual') && !v.src.has('city') ? L('zaznaczony', 'marked') : ''].filter(Boolean).join(' · ');
  return `<div class="card"><ul class="tv-list">${list.map((v) => `<li><button data-country="${v.cc}"><span class="tv-flag">${flag(v.cc)}</span><span class="tv-main"><b>${esc(cName(v.cc))}</b><small class="muted">${src(v)}</small></span><span class="tv-side">${v.first ? fmtDate(v.first) : ''}</span></button></li>`).join('')}</ul></div>`;
}

// ---------- Widok ----------
export function render(p) {
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Świat', 'The world')}</p><h1>${esc(M.pageTitle('podroze', L('Podróże', 'Travel')))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="mark">${icon('flag', 18)} ${L('Zaznacz kraj', 'Mark a country')}</button><button class="btn" data-action="add">${icon('plus', 18)} ${L('Dodaj miasto', 'Add city')}</button></div></header>`;
  if (!WORLD) return `${head}<div class="card"><p class="muted center">${L('Wczytuję mapę…', 'Loading the map…')}</p></div>`;
  const vis = visited();
  const pl = places();
  const ccs = Object.keys(vis);
  const unCount = Object.values(WORLD.countries).filter((c) => c.un).length;
  const unVisited = ccs.filter((cc) => WORLD.countries[cc]?.un).length;
  const conts = new Set(ccs.map((cc) => WORLD.countries[cc] && contOf(WORLD.countries[cc])).filter(Boolean));
  const y = today().slice(0, 4);
  const newYear = Object.values(vis).filter((v) => v.first?.startsWith(y));
  const zoom = p.z || (ccs.length ? 'fit' : 'world');
  const view = zoom === 'europe' ? VIEW_EUROPE : zoom === 'world' ? VIEW_WORLD : fitView(vis, pl);
  const tab = ['miasta', 'kraje'].includes(p.tab) ? p.tab : 'staty';
  const q = (o) => `#/podroze?${new URLSearchParams({ ...(p.tab ? { tab: p.tab } : {}), ...(p.z ? { z: p.z } : {}), ...o })}`;
  return `${head}
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Kraje', 'Countries')}</small><strong>${ccs.length}</strong><span class="muted small">${L(`${fmtNum((unVisited / unCount) * 100, 1)}% z ${unCount} państw ONZ`, `${fmtNum((unVisited / unCount) * 100, 1)}% of ${unCount} UN members`)}</span>${progressBar(unVisited / unCount)}</div>
    <div class="card kpi"><small>${L('Miasta', 'Cities')}</small><strong>${pl.length}</strong><span class="muted small">${pl.reduce((s, x) => s + (x.visits.length || 1), 0)} ${L('pobytów', 'stays')}</span></div>
    <div class="card kpi"><small>${L('Kontynenty', 'Continents')}</small><strong>${conts.size}<span class="unit-s">/6</span></strong><span class="muted small">${[...conts].map((k) => CONT[k]).join(', ') || '–'}</span></div>
    <div class="card kpi"><small>${L(`Nowe w ${y}`, `New in ${y}`)}</small><strong>${newYear.length}</strong><span class="muted small">${newYear.slice(0, 4).map((v) => flag(v.cc)).join(' ') || '–'}</span></div>
  </div>
  <section class="panel-dark tv-wrap">
    <div class="tv-bar"><div class="seg sm"><a href="${q({ z: 'fit' })}" class="${zoom === 'fit' ? 'on' : ''}">${L('Moje', 'Mine')}</a><a href="${q({ z: 'europe' })}" class="${zoom === 'europe' ? 'on' : ''}">${L('Europa', 'Europe')}</a><a href="${q({ z: 'world' })}" class="${zoom === 'world' ? 'on' : ''}">${L('Świat', 'World')}</a></div>
      <span class="muted small">${L('Kliknij kraj, żeby zobaczyć szczegóły', 'Tap a country for details')}</span></div>
    ${mapSvg(vis, pl, view)}
  </section>
  <div class="seg tv-tabs"><a href="#/podroze${p.z ? `?z=${p.z}` : ''}" class="${tab === 'staty' ? 'on' : ''}">${L('Statystyki', 'Stats')}</a><a href="${q({ tab: 'miasta' })}" class="${tab === 'miasta' ? 'on' : ''}">${L('Miasta', 'Cities')} <small>${pl.length}</small></a><a href="${q({ tab: 'kraje' })}" class="${tab === 'kraje' ? 'on' : ''}">${L('Kraje', 'Countries')} <small>${ccs.length}</small></a></div>
  ${tab === 'miasta' ? citiesHtml(pl) : tab === 'kraje' ? countriesHtml(vis) : statsHtml(vis, pl)}
  <p class="muted small tv-note">${cfg().useGeo === false ? L('Kraje z geocachingu są wyłączone.', 'Countries from geocaching are off.') : L('Kraje uzupełniają się też ze znalezionych skrytek geocachingowych.', 'Countries also fill in from your geocaching finds.')} <button class="link-btn" data-action="settings">${L('ustawienia', 'settings')}</button></p>`;
}

// ---------- Okna ----------
async function searchCities(q) {
  const u = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '6', featureType: 'settlement', 'accept-language': isPL() ? 'pl' : 'en' });
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${u}`);
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()).map((x) => ({
    name: x.name || x.display_name.split(',')[0], lat: Number(x.lat), lon: Number(x.lon), cc: (x.address?.country_code || '').toUpperCase(),
    region: x.address?.state || x.address?.region || x.address?.county || '', country: x.address?.country || '',
  })).filter((x) => x.cc);
}

function addCity(ctx) {
  const m = openModal(`<h2>${L('Dodaj miasto', 'Add city')}</h2>
    <form class="form" data-search><label>${L('Miasto', 'City')}<input name="q" placeholder="${L('np. Ryga', 'e.g. Riga')}" autocomplete="off" required></label>
      <div class="form-actions left"><button class="btn ghost sm">${icon('map', 16)} ${L('Szukaj', 'Search')}</button></div></form>
    <div data-results></div>
    <form class="form" data-save hidden>
      <div class="tv-picked" data-picked></div>
      <div class="row2"><label>${L('Kiedy', 'When')}<input type="date" name="date" value="${today()}"></label><label>${L('Notatka', 'Note')}<input name="note" placeholder="${L('np. z Kasią, festiwal', 'e.g. with Kate, festival')}"></label></div>
      <p class="muted small">${L('Datę możesz zostawić pustą, jeśli nie pamiętasz.', 'Leave the date empty if you don’t remember.')}</p>
      <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>
    <p class="muted small">${L('Wyszukiwanie korzysta z OpenStreetMap (Nominatim).', 'Search uses OpenStreetMap (Nominatim).')}</p>`);
  let picked = null;
  const res = m.querySelector('[data-results]');
  m.querySelector('[data-search]').onsubmit = async (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim(); if (!q) return;
    res.innerHTML = `<p class="muted small">${L('Szukam…', 'Searching…')}</p>`;
    try {
      const list = await searchCities(q);
      res.innerHTML = list.length ? `<ul class="tv-list tv-results">${list.map((x, i) => `<li><button type="button" data-i="${i}"><span class="tv-flag">${flag(x.cc)}</span><span class="tv-main"><b>${esc(x.name)}</b><small class="muted">${esc([x.region, x.country].filter(Boolean).join(', '))}</small></span></button></li>`).join('')}</ul>`
        : `<p class="muted small">${L('Nic nie znaleziono. Spróbuj inaczej, np. po angielsku.', 'Nothing found. Try another spelling.')}</p>`;
      res.onclick = (ev) => {
        const b = ev.target.closest('[data-i]'); if (!b) return;
        picked = list[Number(b.dataset.i)];
        m.querySelector('[data-picked]').innerHTML = `<span class="tv-flag">${flag(picked.cc)}</span> <b>${esc(picked.name)}</b> <span class="muted">${esc([picked.region, cName(picked.cc)].filter(Boolean).join(', '))}</span>`;
        res.innerHTML = ''; m.querySelector('[data-search]').hidden = true; m.querySelector('[data-save]').hidden = false;
      };
    } catch { res.innerHTML = `<p class="small late">${L('Wyszukiwarka nie odpowiada (brak internetu?).', 'Search is not responding (offline?).')}</p>`; }
  };
  m.querySelector('[data-save]').onsubmit = async (e) => {
    e.preventDefault(); if (!picked) return;
    const d = formData(e.target);
    // to samo miasto (nazwa + kraj, blisko siebie) – dopisujemy pobyt zamiast duplikatu
    const same = places().find((x) => x.cc === picked.cc && (x.name.toLowerCase() === picked.name.toLowerCase() || km(x, picked) < 3));
    if (same) {
      const visits = [...new Set([...same.visits, ...(d.date ? [d.date] : [])])].sort();
      await db.save('place', { ...db.get(same.id).data, visits, note: [same.note, d.note.trim()].filter(Boolean).join('\n') }, same.id);
      toast(L(`Dopisano pobyt: ${same.name}`, `Stay added: ${same.name}`));
    } else {
      await db.save('place', { name: picked.name, cc: picked.cc, lat: picked.lat, lon: picked.lon, region: picked.region, visits: d.date ? [d.date] : [], note: d.note.trim() });
      toast(L(`Dodano: ${picked.name}`, `Added: ${picked.name}`));
    }
    closeModal(); ctx.rerender();
  };
}

function placeModal(id, ctx) {
  const r = db.get(id); if (!r) return;
  const p = r.data;
  const visits = [...(p.visits || [])].sort();
  const m = openModal(`<h2>${flag(p.cc)} ${esc(p.name)}</h2>
    <p class="muted small">${esc([p.region, cName(p.cc)].filter(Boolean).join(', '))}${cfg().home ? ` · ${fmtNum(km(cfg().home, p), 0)} km ${L('od domu', 'from home')}` : ''}</p>
    <form class="form">
      <label>${L('Pobyty', 'Stays')}</label>
      <ul class="tv-visits">${visits.map((v, i) => `<li><span>${fmtDate(v)}</span><button type="button" class="icon-btn sm" data-rm="${i}" aria-label="${L('Usuń', 'Delete')}">${icon('close', 14)}</button></li>`).join('') || `<li class="muted small">${L('bez daty', 'no date')}</li>`}</ul>
      <div class="row2"><label>${L('Dodaj pobyt', 'Add a stay')}<input type="date" name="date"></label><label>&nbsp;<button type="button" class="btn ghost" data-add>${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></label></div>
      <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('Co tam było fajnego?', 'What was great there?')}">${esc(p.note || '')}</textarea></label>
      <div class="form-actions">
        <button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>
        <button type="button" class="btn ghost" data-home>${icon('today', 16)} ${L('To mój dom', 'This is home')}</button>
        <button class="btn">${L('Zapisz', 'Save')}</button></div>
    </form>`);
  const save = async (patch) => { await db.save('place', { ...p, visits, ...patch }, id); };
  m.querySelector('[data-add]').onclick = async () => { const v = m.querySelector('[name=date]').value; if (!v) return; await save({ visits: [...new Set([...visits, v])].sort() }); placeModal(id, ctx); ctx.rerender(); };
  m.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => { await save({ visits: visits.filter((_, i) => i !== Number(b.dataset.rm)) }); placeModal(id, ctx); ctx.rerender(); }; });
  m.querySelector('[data-del]').onclick = async () => { if (!confirm(L(`Usunąć „${p.name}”?`, `Delete “${p.name}”?`))) return; await db.remove(id); closeModal(); ctx.rerender(); };
  m.querySelector('[data-home]').onclick = async () => { await db.saveSettings({ ...M.settings(), travel: { ...cfg(), home: { name: p.name, lat: p.lat, lon: p.lon, cc: p.cc } } }); toast(L(`Dom: ${p.name}`, `Home: ${p.name}`)); closeModal(); ctx.rerender(); };
  m.querySelector('form').onsubmit = async (e) => { e.preventDefault(); await save({ note: e.target.note.value.trim() }); closeModal(); ctx.rerender(); toast(L('Zapisano', 'Saved')); };
}

function countryModal(cc, ctx) {
  const c = WORLD.countries[cc]; if (!c) return;
  const vis = visited()[cc];
  const pl = places().filter((p) => p.cc === cc);
  const manual = db.get(`country:${cc}`);
  const geo = geoCountries()[cc];
  const fact = (k, v) => (v ? `<div><small class="muted">${k}</small><b>${v}</b></div>` : '');
  const m = openModal(`<h2>${flag(cc)} ${esc(cName(cc))}</h2>
    <div class="tv-facts-grid">
      ${fact(L('Stolica', 'Capital'), esc(c.cap || ''))}
      ${fact(L('Ludność', 'Population'), c.pop ? `${fmtNum(c.pop / 1e6, c.pop < 1e7 ? 1 : 0)} mln` : '')}
      ${fact(L('Powierzchnia', 'Area'), c.area ? `${fmtNum(c.area, 0)} km²` : '')}
      ${fact(L('Gęstość', 'Density'), c.pop && c.area ? `${fmtNum(c.pop / c.area, 0)} / km²` : '')}
      ${fact(L('Języki', 'Languages'), esc((c.lang || []).join(', ')))}
      ${fact(L('Waluta', 'Currency'), esc((c.cur || []).join(', ')))}
      ${fact(L('Region', 'Region'), esc(c.sub || c.region || ''))}
      ${fact(L('Dostęp do morza', 'Coastline'), c.land ? L('nie', 'no') : L('tak', 'yes'))}
      ${c.area ? fact(L('W porównaniu z Polską', 'Compared to Poland'), c.area >= 312679 ? `${fmtNum(c.area / 312679, 1)}× ${L('większy', 'bigger')}` : `${fmtNum(312679 / c.area, 1)}× ${L('mniejszy', 'smaller')}`) : ''}
    </div>
    ${vis ? `<div class="tv-yours"><b>${L('Twoje', 'Yours')}</b>${vis.first ? ` · ${L('pierwszy raz', 'first time')} ${fmtDate(vis.first)}` : ''}${geo ? ` · ${geo.n} ${plural(geo.n, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}` : ''}
      ${pl.length ? `<ul class="tv-list">${pl.map((p) => `<li><button data-place="${p.id}"><span class="tv-main"><b>${esc(p.name)}</b><small class="muted">${p.visits.map((v) => fmtDate(v)).join(', ') || L('bez daty', 'no date')}</small></span></button></li>`).join('')}</ul>` : ''}</div>` : `<p class="muted">${L('Tego kraju nie ma jeszcze na Twojej liście.', 'This country isn’t on your list yet.')}</p>`}
    <div class="form-actions">
      ${manual ? `<button class="btn ghost danger" data-unmark>${L('Usuń zaznaczenie', 'Unmark')}</button>` : ''}
      ${!vis ? `<button class="btn" data-mark>${icon('flag', 16)} ${L('Zaznacz jako odwiedzony', 'Mark as visited')}</button>` : ''}
      <button class="btn ghost" data-addcity>${icon('plus', 16)} ${L('Dodaj miasto', 'Add city')}</button></div>`);
  m.addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-place]'); if (pb) { placeModal(pb.dataset.place, ctx); return; }
    if (e.target.closest('[data-mark]')) {
      const mm = openModal(`<h2>${flag(cc)} ${esc(cName(cc))}</h2><form class="form"><label>${L('Kiedy pierwszy raz? (opcjonalnie)', 'When was the first time? (optional)')}<input type="date" name="first"></label>
        <div class="form-actions"><button class="btn">${L('Zaznacz', 'Mark')}</button></div></form>`);
      mm.querySelector('form').onsubmit = async (ev) => { ev.preventDefault(); await db.save('country', { cc, first: ev.target.first.value || null }, `country:${cc}`); closeModal(); ctx.rerender(); };
    }
    if (e.target.closest('[data-unmark]')) { await db.remove(`country:${cc}`); closeModal(); ctx.rerender(); }
    if (e.target.closest('[data-addcity]')) addCity(ctx);
  });
}

function markCountry(ctx) {
  const all = Object.entries(WORLD.countries).filter(([, c]) => c.un || c.pop > 1e5).sort((a, b) => cName(a[0]).localeCompare(cName(b[0]), locale()));
  const m = openModal(`<h2>${L('Zaznacz kraj', 'Mark a country')}</h2>
    <form class="form"><label>${L('Kraj', 'Country')}<input name="q" list="tv-cc" placeholder="${L('zacznij pisać…', 'start typing…')}" autocomplete="off" required></label>
    <datalist id="tv-cc">${all.map(([cc]) => `<option value="${esc(cName(cc))}">`).join('')}</datalist>
    <div class="form-actions"><button class="btn">${L('Dalej', 'Next')}</button></div></form>`);
  m.querySelector('form').onsubmit = (e) => {
    e.preventDefault();
    const v = e.target.q.value.trim().toLowerCase();
    const hit = all.find(([cc]) => cName(cc).toLowerCase() === v) || all.find(([cc]) => cName(cc).toLowerCase().startsWith(v));
    if (!hit) { toast(L('Nie znam takiego kraju', 'Unknown country')); return; }
    countryModal(hit[0], ctx);
  };
}

function settingsModal(ctx) {
  const c = cfg();
  const pl = places();
  const m = openModal(`<h2>${L('Ustawienia podróży', 'Travel settings')}</h2><form class="form">
    <label class="inline"><input type="checkbox" name="useGeo" ${c.useGeo === false ? '' : 'checked'}> ${L('Dodawaj kraje ze znalezionych skrytek geocachingowych', 'Add countries from geocaching finds')}</label>
    <label>${L('Dom (do odległości i sąsiadów)', 'Home (for distances and neighbours)')}<select name="home"><option value="">${L('– nie ustawiono –', '– not set –')}</option>${pl.map((p) => `<option value="${p.id}" ${c.home && c.home.name === p.name && c.home.cc === p.cc ? 'selected' : ''}>${esc(p.name)}, ${esc(cName(p.cc))}</option>`).join('')}</select></label>
    ${pl.length ? '' : `<p class="muted small">${L('Dom wybierzesz spośród dodanych miast.', 'Pick home from the cities you add.')}</p>`}
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`);
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const hp = pl.find((p) => p.id === e.target.home.value);
    await db.saveSettings({ ...M.settings(), travel: { ...c, useGeo: e.target.useGeo.checked, home: hp ? { name: hp.name, lat: hp.lat, lon: hp.lon, cc: hp.cc } : null } });
    closeModal(); ctx.rerender();
  };
}

export function mount(el, p, ctx) {
  if (!WORLD) { loadWorld().then(() => ctx.rerender()).catch(() => toast(L('Nie udało się wczytać mapy', 'Could not load the map'))); return; }
  el.addEventListener('click', (e) => {
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'add') return addCity(ctx);
    if (a === 'mark') return markCountry(ctx);
    if (a === 'settings') return settingsModal(ctx);
    const pl = e.target.closest('[data-place]'); if (pl) return placeModal(pl.dataset.place, ctx);
    const cc = e.target.closest('[data-cc], [data-country]'); if (cc) return countryModal(cc.dataset.cc || cc.dataset.country, ctx);
  });
}
