// Widok „Podróże”: miasta i kraje, w których się było – mapa świata, statystyki, ciekawostki.
//
// Dane: rekordy 'place' (miasto: nazwa, kraj, współrzędne, daty pobytów, notatka) i 'country'
// (kraj zaznaczony ręcznie, bez miasta). Kraje uzupełniają się też same z zaimportowanych skrytek
// geocachingowych (pole „country” w GPX). Mapa i dane krajów (js/data/world.js) wczytują się
// dopiero po wejściu w zakładkę.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, ico, openModal, closeModal, toast, savedToast, deletedToast, emptyState, formData, hydrateImages } from '../ui.js';
import { progressBar } from '../charts.js';
import { today, esc, fmtDate, fmtNum, fmtMinutes, parseISO } from '../util.js';
import { L, plural, locale, isPL, placeLang } from '../i18n.js';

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
// (gdy flagcdn.com nie odpowiada – zamiast obrazka kod kraju)
const flag = (cc) => (cc ? `<img class="tv-fl" src="https://flagcdn.com/${cc.toLowerCase()}.svg" alt="${cc}" loading="lazy" onerror="this.outerHTML='<span class=&quot;tv-flc&quot;>${cc}</span>'">` : '');
const cfg = () => M.settings().travel || {};
// Polskie województwa zawsze po polsku (starsze importy zapisały je po angielsku)
const PL_VOIV = { 'Lower Silesian': 'dolnośląskie', 'Kuyavian-Pomeranian': 'kujawsko-pomorskie', Lublin: 'lubelskie', Lubusz: 'lubuskie', 'Łódź': 'łódzkie', Lodz: 'łódzkie', 'Lesser Poland': 'małopolskie', Masovian: 'mazowieckie', Opole: 'opolskie', Subcarpathian: 'podkarpackie', Podlaskie: 'podlaskie', Pomeranian: 'pomorskie', Silesian: 'śląskie', 'Holy Cross': 'świętokrzyskie', 'Świętokrzyskie': 'świętokrzyskie', 'Warmian-Masurian': 'warmińsko-mazurskie', 'Greater Poland': 'wielkopolskie', 'West Pomeranian': 'zachodniopomorskie' };
const plRegion = (cc, r) => { if (cc === 'MT' && MT_REG[r]) return MT_REG[r][isPL() ? 0 : 1]; if (cc !== 'PL' || !r) return r; const m = String(r).match(/^(.+?) Voivodeship$/); return m && PL_VOIV[m[1]] ? `województwo ${PL_VOIV[m[1]]}` : r; };
// Malta: OpenStreetMap podaje regiony tylko po angielsku
const MT_REG = { 'Gozo Region': ['Gozo', 'Gozo'], 'Northern Region': ['Region Północny', 'Northern'], 'Eastern Region': ['Region Wschodni', 'Eastern'], 'Southern Region': ['Region Południowy', 'Southern'], 'Western Region': ['Region Zachodni', 'Western'], 'Port Region': ['Region Portowy', 'Port'] };
const places = () => db.list('place').map((r) => ({ id: r.id, ...r.data, region: plRegion(r.data.cc, r.data.region), visits: [...(r.data.visits || [])].sort() }));

// Dni miasta liczone jako pobyt. Dzień, który trafił tu tylko przez miejsce we Wspominkach (bez skrytki i bez ręcznego dodania), pokazuje się w mieście, ale się nie liczy
export function stayDays() {
  const finds = new Set(realFinds().map((f) => f.date));
  return (p) => (p.visits || []).filter((d) => finds.has(d) || p.own?.includes(d) || !inPlace(d, p.name));
}
const inPlace = (d, name) => String(db.getDay(d).place || '').split(',').some((x) => x.trim().toLowerCase() === name.toLowerCase());
const addOwn = (p, d) => [...new Set([...(p.own || []), d])].sort(); // własna data: dodana ręcznie w Podróżach

// Kraj z GPX (np. „Latvia”, „United States”) → kod ISO
const ALIAS = { 'united states': 'US', usa: 'US', 'czech republic': 'CZ', czechia: 'CZ', 'united kingdom': 'GB', russia: 'RU', 'russian federation': 'RU', 'south korea': 'KR', 'north macedonia': 'MK', macedonia: 'MK', 'bosnia and herzegovina': 'BA', 'vatican city': 'VA', 'ivory coast': 'CI', 'the netherlands': 'NL', netherlands: 'NL', moldova: 'MD', turkey: 'TR', türkiye: 'TR' };
function ccFromName(name) {
  const n = String(name || '').trim().toLowerCase();
  if (!n) return null;
  if (ALIAS[n]) return ALIAS[n];
  for (const [cc, c] of Object.entries(WORLD.countries)) if (c.en.toLowerCase() === n || c.pl.toLowerCase() === n) return cc;
  return null;
}
// Skrytki, które nie dowodzą pobytu w danym miejscu: locationless (oraz inne
// nietypowe – „other”). Liczymy tylko te, przy których trzeba było fizycznie być.
const NOT_THERE = new Set(['other', 'locationless']);
const realFinds = () => db.list('find').map((r) => r.data).filter((f) => !NOT_THERE.has(f.type));
function geoCountries() {
  const out = {};
  if (cfg().useGeo === false) return out;
  for (const r of realFinds().map((data) => ({ data }))) {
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
  const st = stayDays();
  for (const p of places()) { add(p.cc, p.visits[0], 'city'); map[p.cc].cities++; map[p.cc].visits += p.visits.length ? st(p).length : 1; }
  for (const r of db.list('country')) add(r.data.cc, r.data.first || null, 'manual');
  const geo = geoCountries();
  for (const [cc, o] of Object.entries(geo)) add(cc, o.first, 'geo');
  // Kraj zamieszkania: jest się w nim „od zawsze”, więc bez daty pierwszego razu
  const home = homeCc(map, geo);
  if (home) { const o = (map[home] ||= { cc: home, first: null, cities: 0, visits: 0, src: new Set() }); o.first = null; o.home = true; }
  return map;
}
// Ustawiony w ustawieniach albo (domyślnie) kraj z największą liczbą skrytek/pobytów
function homeCc(map, geo) {
  const c = cfg();
  if (c.homeCc) return c.homeCc === 'none' ? null : c.homeCc;
  if (c.home?.cc) return c.home.cc;
  return autoHome(map, geo);
}
function autoHome(map, geo) {
  const score = {};
  for (const [cc, o] of Object.entries(geo || {})) score[cc] = (score[cc] || 0) + o.n;
  for (const v of Object.values(map || {})) score[v.cc] = (score[v.cc] || 0) + v.visits * 3;
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

// ---------- Mapa ----------
function mapSvg(vis, pl, view) {
  const hasShape = new Set(WORLD.shapes.map((s) => s.id));
  const paths = WORLD.shapes.map((s) => `<path d="${s.d}" class="tv-c${vis[s.id] ? ' on' : ''}" data-cc="${s.id}"><title>${esc(cName(s.id))}${vis[s.id] ? ' ✓' : ''}</title></path>`).join('');
  // małe państwa bez kształtu w tej skali (Malta, Singapur…) – kropka, jeśli odwiedzone
  const tiny = Object.keys(vis).filter((cc) => WORLD.countries[cc]?.ll && (!hasShape.has(cc) || (WORLD.countries[cc].area || 0) < 2500)).map((cc) => { const [x, y] = proj(WORLD.countries[cc].ll[1], WORLD.countries[cc].ll[0]); return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" class="tv-tiny${hasShape.has(cc) ? ' has-shape' : ''}" data-cc="${cc}"><title>${esc(cName(cc))}</title></circle>`; }).join('');
  // wielkość kropki rośnie lekko z liczbą pobytów, dom jest największy i ma swój kolor; ważniejsze są na wierzchu
  const st = stayDays(), home = homeCity(), isHome = (p) => !!home && home.name === p.name && home.cc === p.cc;
  const list = pl.map((p) => ({ p, h: isHome(p), n: st(p).length })).sort((a, b) => a.h - b.h || a.n - b.n);
  const dots = list.map(({ p, h, n }) => { const [x, y] = proj(p.lon, p.lat); return `<circle cx="${x.toFixed(4)}" cy="${y.toFixed(4)}" r="2.6" data-f="${h ? 1.7 : n > 3 ? 1.35 : n > 1 ? 1.1 : 0.85}" class="tv-dot${h ? ' home' : ''}" data-place="${p.id}"></circle>`; }).join('');
  const labels = list.reverse().map(({ p, h }) => `<text class="tv-label${h ? ' home' : ''}" data-for="${p.id}" display="none">${esc(p.name)}</text>`).join('');
  return `<div class="tv-mapbox"><svg class="tv-map" viewBox="${view}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${L('Mapa odwiedzonych krajów', 'Map of visited countries')}">${paths}${tiny}<g class="tv-dots">${dots}</g><g class="tv-labels">${labels}</g></svg>
    <div class="tv-zoom"><button type="button" data-zoom="in" aria-label="${L('Przybliż', 'Zoom in')}">+</button><button type="button" data-zoom="out" aria-label="${L('Oddal', 'Zoom out')}">−</button></div></div>`;
}

// ---------- Przesuwanie i przybliżanie mapy (mysz, kółko, palce) ----------
let savedView = null; // { z, vb } – widok zostaje po odświeżeniu strony modułu
const MIN_W = 1, MAX_W = 1100; // najmocniejsze przybliżenie ≈ 1000× (miasta na Malcie dzieli kilka km), najsłabsze – cały świat z marginesem
function setVB(svg, vb) {
  const w = Math.min(MAX_W, Math.max(MIN_W, vb[2])), h = (w * vb[3]) / vb[2];
  const x = Math.min(1000 - w * 0.3, Math.max(-w * 0.7, vb[0])), y = Math.min(440 - h * 0.3, Math.max(-h * 0.7, vb[1]));
  const v = [x, y, w, h];
  svg.setAttribute('viewBox', v.map((n) => n.toFixed(4)).join(' '));
  const k = w / 1000; // kropki mają stały rozmiar na ekranie (nie puchną przy przybliżaniu)
  // przy przybliżaniu kropki rosną na ekranie, ale wolniej niż mapa (łatwo w nie trafić, a nie zasłaniają)
  const rd = (2.6 * Math.pow(k, 0.7)).toFixed(5), rt = (3.4 * Math.pow(k, 0.7)).toFixed(5);
  svg.classList.toggle('zoomed', w < 160); // przybliżone: małe kraje widać już po kształcie, więc bez dodatkowej kropki
  svg.querySelectorAll('.tv-dot').forEach((c) => c.setAttribute('r', (rd * (c.dataset.f || 1)).toFixed(5)));
  svg.querySelectorAll('.tv-tiny').forEach((c) => c.setAttribute('r', rt));
  if (savedView) savedView.vb = v;
  cancelAnimationFrame(labelRaf); labelRaf = requestAnimationFrame(() => placeLabels(svg, w));
  return v;
}
// Nazwy miast: z daleka tylko dom, po przybliżeniu też inne (najpierw częściej odwiedzane), o ile nie zasłonią kropki ani innej nazwy
let labelRaf = 0;
function placeLabels(svg, w) {
  const m = svg.getScreenCTM(); if (!m || !svg.isConnected) return;
  const r = svg.getBoundingClientRect(), dots = new Map(), taken = [{ x0: r.width - 48, x1: r.width, y0: r.height - 92, y1: r.height }]; // róg z przyciskami + i −
  for (const c of svg.querySelectorAll('.tv-dot')) { const d = { x: c.cx.baseVal.value * m.a + m.e - r.left, y: c.cy.baseVal.value * m.d + m.f - r.top, r: c.r.baseVal.value * m.a }; if (d.x > 0 && d.y > 0 && d.x < r.width && d.y < r.height) dots.set(c.dataset.place, d); }
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const boxes = [...dots].map(([id, d]) => ({ id, x0: d.x - d.r, x1: d.x + d.r, y0: d.y - d.r, y1: d.y + d.r }));
  for (const t of svg.querySelectorAll('.tv-label')) { // w kolejności ważności, dom pierwszy
    const id = t.dataset.for, d = dots.get(id), home = t.classList.contains('home'); let ok = null;
    if (d && (home || w < 160)) {
      const H = 16, W = t.textContent.length * (home ? 8 : 7) + 4, g = d.r + 3;
      const at = [[d.x + g, d.y - H / 2], [d.x - g - W, d.y - H / 2], [d.x - W / 2, d.y - g - H], [d.x - W / 2, d.y + g]].map(([x, y]) => ({ x0: x, x1: x + W, y0: y, y1: y + H })).filter((b) => b.x0 > 0 && b.x1 < r.width && b.y0 > 0 && b.y1 < r.height);
      ok = at.find((b) => !taken.some((o) => hit(b, o)) && !boxes.some((o) => o.id !== id && hit(b, o))) || (home ? at[0] : null);
    }
    if (!ok) { t.setAttribute('display', 'none'); continue; }
    taken.push(ok); t.removeAttribute('display');
    t.setAttribute('x', ((ok.x0 + ok.x1) / 2 + r.left - m.e) / m.a); t.setAttribute('y', (ok.y0 + 12 + r.top - m.f) / m.d); t.setAttribute('font-size', (home ? 13 : 12) / m.a);
  }
}
function zoomAt(svg, factor, cx, cy) {
  const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number);
  const r = svg.getBoundingClientRect();
  // punkt pod kursorem/palcami zostaje w miejscu
  const scale = Math.max(vb[2] / r.width, vb[3] / r.height);
  const ox = (r.width - vb[2] / scale) / 2, oy = (r.height - vb[3] / scale) / 2;
  const px = vb[0] + ((cx ?? r.left + r.width / 2) - r.left - ox) * scale, py = vb[1] + ((cy ?? r.top + r.height / 2) - r.top - oy) * scale;
  // na granicy przybliżenia nie przesuwamy mapy: najpierw ustalamy, ile naprawdę da się jeszcze zbliżyć
  const f = vb[2] / Math.min(MAX_W, Math.max(MIN_W, vb[2] / factor));
  if (Math.abs(f - 1) < 1e-3) return;
  setVB(svg, [px - (px - vb[0]) / f, py - (py - vb[1]) / f, vb[2] / f, vb[3] / f]);
}
function bindMap(el) {
  const svg = el.querySelector('.tv-map');
  if (!svg) return;
  setVB(svg, svg.getAttribute('viewBox').split(/\s+/).map(Number));
  const pts = new Map();
  let start = null, moved = false, pinch = null;
  const scaleOf = () => { const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number), r = svg.getBoundingClientRect(); return Math.max(vb[2] / r.width, vb[3] / r.height); };
  svg.addEventListener('pointerdown', (e) => {
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 1) { start = { x: e.clientX, y: e.clientY, vb: svg.getAttribute('viewBox').split(/\s+/).map(Number), s: scaleOf() }; moved = false; }
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) }; }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (d > 0 && pinch.d > 0) { zoomAt(svg, d / pinch.d, (a.x + b.x) / 2, (a.y + b.y) / 2); pinch.d = d; moved = true; }
      return;
    }
    if (!start || pts.size !== 1) return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) { moved = true; try { svg.setPointerCapture(e.pointerId); } catch { /* brak */ } svg.classList.add('dragging'); }
    setVB(svg, [start.vb[0] - dx * start.s, start.vb[1] - dy * start.s, start.vb[2], start.vb[3]]);
  });
  const end = (e) => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; if (!pts.size) { start = null; svg.classList.remove('dragging'); } else if (pts.size === 1) { const [p] = [...pts.values()]; start = { x: p.x, y: p.y, vb: svg.getAttribute('viewBox').split(/\s+/).map(Number), s: scaleOf() }; } };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  // Miasta od najbliższego do punktu na ekranie, w promieniu max px. Liczymy odległość, zamiast ufać temu, co przeglądarka uznała za trafione (przy dużym zbliżeniu trafiała w kraj).
  const near = (x, y, max) => { const m = svg.getScreenCTM(); if (!m) return []; return [...svg.querySelectorAll('.tv-dot')].map((c) => { const px = c.cx.baseVal.value * m.a + m.e, py = c.cy.baseVal.value * m.d + m.f; return { c, px, py, d: Math.hypot(px - x, py - y) }; }).filter((o) => o.d <= max).sort((a, b) => a.d - b.d); };
  const gap = (a, b) => Math.hypot(a.px - b.px, a.py - b.py); // odstęp kropek na ekranie
  svg.addEventListener('click', (e) => {
    if (e.detail === -1) return; // nasze własne kliknięcie w wybrane miasto
    // po przeciągnięciu nie otwieramy kraju, w który akurat trafił palec
    if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; return; }
    const touch = e.pointerType ? e.pointerType !== 'mouse' : matchMedia('(pointer: coarse)').matches;
    const l = near(e.clientX, e.clientY, touch ? 26 : 12); if (!l.length) return;
    e.stopPropagation();
    const hm = l.find((o) => o.c.classList.contains('home') && o.d <= o.c.r.baseVal.value * svg.getScreenCTM().a); // trafienie w kropkę domu otwiera dom, bez pytania o sąsiadów
    if (hm) { hm.c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: -1 })); return; }
    // kilka miast pod palcem i żadne wyraźnie bliżej: krótka lista do wyboru, a przy większym skupisku mapa przybliża się dokładnie do niego
    if (l[1] && (l[1].d - l[0].d < (touch ? 8 : 3) || gap(l[0], l[1]) < (touch ? 14 : 5))) {
      const vb = svg.getAttribute('viewBox').split(/\s+/).map(Number), xs = l.map((o) => o.c.cx.baseVal.value), ys = l.map((o) => o.c.cy.baseVal.value);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys), W = Math.max(MIN_W, w * 1.5, (h * 1.5 * vb[2]) / vb[3]);
      if (l.length > 6 && W < vb[2] * 0.8) { const H = (W * vb[3]) / vb[2]; setVB(svg, [(Math.max(...xs) + Math.min(...xs)) / 2 - W / 2, (Math.max(...ys) + Math.min(...ys)) / 2 - H / 2, W, H]); return; }
      return pickCity(l.map((o) => o.c));
    }
    l[0].c.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: -1 }));
  }, true);
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(svg, e.deltaY < 0 ? 1.25 : 0.8, e.clientX, e.clientY); }, { passive: false });
  svg.addEventListener('dblclick', (e) => { e.preventDefault(); zoomAt(svg, 2, e.clientX, e.clientY); });
  el.querySelectorAll('[data-zoom]').forEach((b) => { b.onclick = () => zoomAt(svg, b.dataset.zoom === 'in' ? 1.6 : 1 / 1.6); });
  // Podpowiedź po najechaniu na kropkę miasta: nazwa, kraj, ostatnia wizyta, liczba pobytów
  const box = svg.closest('.tv-mapbox');
  const tip = document.createElement('div'); tip.className = 'tv-tip'; tip.hidden = true; box.appendChild(tip);
  const byId = new Map(places().map((p) => [p.id, p])), st = stayDays();
  const home = homeCity();
  const show = (e) => {
    const d = svg.classList.contains('dragging') ? null : near(e.clientX, e.clientY, 12)[0]?.c; svg.style.cursor = d ? 'pointer' : ''; if (!d || svg.classList.contains('dragging')) { tip.hidden = true; return; }
    const p = byId.get(d.dataset.place); if (!p) return;
    const isHome = home && home.name === p.name && home.cc === p.cc, n = st(p).length;
    tip.innerHTML = `<b>${flag(p.cc)} ${esc(p.name)}</b><span class="muted">${esc([p.region, cName(p.cc)].filter(Boolean).join(', '))}</span>
      <span>${isHome ? `${ico('home')} ${L('dom', 'home')}` : p.visits.length ? `${L('ostatnio', 'last visited')} <b>${fmtDate(p.visits.at(-1))}</b>${n > 1 ? ` · ${n} ${plural(n, 'pobyt', 'pobyty', 'pobytów', ['stay', 'stays'])}` : ''}` : L('bez daty', 'no date')}</span>`;
    const r = box.getBoundingClientRect();
    tip.hidden = false;
    const x = Math.min(r.width - tip.offsetWidth - 6, Math.max(6, e.clientX - r.left + 12)), y = Math.max(6, e.clientY - r.top - tip.offsetHeight - 10);
    tip.style.transform = `translate(${x}px, ${y}px)`;
  };
  svg.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') show(e); });
  svg.addEventListener('pointerleave', () => { tip.hidden = true; });
}
// Przybliż mapę do kraju (z okna kraju)
// Kilka miast w jednym miejscu mapy: wybór z listy
function pickCity(dots) {
  const all = places();
  const m = openModal(`<h2>${L('Które miasto?', 'Which city?')}</h2><div class="tv-pick">${dots.map((c, i) => { const p = all.find((x) => x.id === c.dataset.place); return p ? `<button type="button" data-i="${i}">${flag(p.cc)}<b>${esc(p.name)}</b><span class="muted small">${p.visits.length ? fmtDate(p.visits.at(-1)) : ''}</span></button>` : ''; }).join('')}</div>`);
  m.querySelector('.tv-pick').onclick = (e) => { const b = e.target.closest('[data-i]'); if (!b) return; closeModal(); dots[Number(b.dataset.i)].dispatchEvent(new MouseEvent('click', { bubbles: true, detail: -1 })); };
}
function zoomToCountry(cc) {
  const svg = document.querySelector('.tv-map');
  if (!svg) return;
  const el = svg.querySelector(`path[data-cc="${cc}"]`);
  let x, y, w, h;
  if (el) { const b = el.getBBox(); [x, y, w, h] = [b.x, b.y, b.width, b.height]; }
  else if (WORLD.countries[cc]?.ll) { const [px, py] = proj(WORLD.countries[cc].ll[1], WORLD.countries[cc].ll[0]); [x, y, w, h] = [px - 4, py - 3, 8, 6]; }
  else return;
  // przy dużych krajach z wyspami (np. Francja z Gujaną) bierzemy kraj „główny”: miasta z tego kraju, jeśli są
  const own = places().filter((p) => p.cc === cc).map((p) => proj(p.lon, p.lat));
  if (own.length && w > 120) { const xs = own.map((p) => p[0]), ys = own.map((p) => p[1]); x = Math.min(...xs); y = Math.min(...ys); w = Math.max(...xs) - x; h = Math.max(...ys) - y; }
  const r = svg.getBoundingClientRect(), ratio = r.height / r.width || 0.44;
  const W = Math.max(70, w * 2.4, (h * 2.4) / ratio), H = W * ratio; // kraj z sąsiadami wokół
  setVB(svg, [x + w / 2 - W / 2, y + h / 2 - H / 2, W, H]);
  svg.closest('.tv-wrap')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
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
  const home = homeCity();
  const hc = Object.values(vis).find((v) => v.home)?.cc || home?.cc || 'PL';
  const nb = (C(hc)?.borders || []).filter((cc) => WORLD.countries[cc]);
  if (nb.length) facts.push(L(`Sąsiedzi kraju ${flag(hc)} ${esc(cName(hc))}: odwiedzone <b>${nb.filter((cc) => vis[cc]).length} z ${nb.length}</b>${nb.some((cc) => !vis[cc]) ? ` – brakuje: ${nb.filter((cc) => !vis[cc]).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}` : ' – komplet!'}`, `Neighbours of ${flag(hc)} ${esc(cName(hc))}: <b>${nb.filter((cc) => vis[cc]).length} of ${nb.length}</b> visited${nb.some((cc) => !vis[cc]) ? ` – missing: ${nb.filter((cc) => !vis[cc]).map((cc) => `${flag(cc)} ${esc(cName(cc))}`).join(', ')}` : ' – all of them!'}`));
  if (pl.length > 1) {
    const north = [...pl].sort((a, b) => b.lat - a.lat)[0], south = [...pl].sort((a, b) => a.lat - b.lat)[0];
    facts.push(L(`Najdalej na północ: <b>${esc(north.name)}</b> (${fmtNum(north.lat, 1)}° N), na południe: <b>${esc(south.name)}</b> (${fmtNum(Math.abs(south.lat), 1)}° ${south.lat >= 0 ? 'N' : 'S'}).`, `Furthest north: <b>${esc(north.name)}</b> (${fmtNum(north.lat, 1)}° N), south: <b>${esc(south.name)}</b> (${fmtNum(Math.abs(south.lat), 1)}° ${south.lat >= 0 ? 'N' : 'S'}).`));
  }
  if (home && pl.length) {
    const far = pl.map((p) => ({ p, d: km(home, p) })).sort((a, b) => b.d - a.d)[0];
    if (far.d > 1) facts.push(L(`Najdalej od domu: <b>${esc(far.p.name)}</b> – ${fmtNum(far.d, 0)} km w linii prostej.`, `Furthest from home: <b>${esc(far.p.name)}</b> – ${fmtNum(far.d, 0)} km as the crow flies.`));
  }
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
  const hcc = Object.values(vis).find((v) => v.home)?.cc, hcity = homeCity();
  const homeCard = `<div class="card tv-home"><span>${ico('home')} <b>${L('Dom', 'Home')}:</b> ${hcity ? `${esc(hcity.name)}, ` : ''}${hcc ? `${flag(hcc)} ${esc(cName(hcc))}` : L('nie ustawiono', 'not set')}${hcity ? '' : ` <span class="muted small">· ${L('bez miasta domowego (odległości)', 'no home city (for distances)')}</span>`}</span><button class="btn ghost sm" data-action="settings">${L('Zmień', 'Change')}</button></div>`;
  return `${homeCard}<div class="grid-2">
    <div class="card"><h3>${L('Kontynenty', 'Continents')}</h3><div class="tv-conts">${conts.map((c) => `<div class="tv-cont"><span>${CONT[c.k]}</span>${progressBar(c.total ? c.n / c.total : 0, c.n ? 'var(--accent)' : 'var(--track)')}<b>${c.n}<small class="muted">/${c.total}</small></b></div>`).join('')}</div></div>
    ${factsHtml(vis, pl)}
  </div>
  ${firsts.length ? `<div class="card"><h3>${L('Pierwszy raz w…', 'First time in…')}</h3><div class="tv-timeline">${Object.entries(byYear).map(([y, list]) => `<div class="tv-year"><b>${y}</b><div class="tv-chips">${list.map((v) => `<button class="tv-chip" data-country="${v.cc}">${flag(v.cc)} ${esc(cName(v.cc))}</button>`).join('')}</div></div>`).join('')}</div></div>` : ''}`;
}

function citiesHtml(pl) {
  if (!pl.length) return `<div class="card">${emptyState(L('Dodaj pierwsze miasto. Wystarczy nazwa, kraj i miejsce na mapie uzupełnią się same.', 'Add your first city. The name is enough, the country and map position fill in by themselves.'), `<button class="btn" data-action="add">${icon('plus', 18)} ${L('Dodaj miasto', 'Add city')}</button>${db.list('find').length ? ` <button class="btn" data-action="geo-cities">${icon('geo', 18)} ${L('Ze skrytek', 'From caches')}</button>` : ''}`)}</div>`;
  const years = [...new Set(pl.flatMap((p) => p.visits.map((v) => v.slice(0, 4))))].sort().reverse();
  return `<div class="card tv-filters" data-filters="cities">
      <input type="search" data-f="q" placeholder="${L('Szukaj miasta…', 'Search cities…')}" aria-label="${L('Szukaj miasta', 'Search cities')}" value="${esc(FL.cq)}">
      <select data-f="y" aria-label="${L('Rok', 'Year')}"><option value="">${L('Wszystkie lata', 'All years')}</option>${years.map((y) => `<option ${FL.cy === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <select data-f="s" aria-label="${L('Sortowanie', 'Sort')}"><option value="recent" ${FL.cs === 'recent' ? 'selected' : ''}>${L('Ostatnio odwiedzone', 'Recently visited')}</option><option value="az" ${FL.cs === 'az' ? 'selected' : ''}>${L('Alfabetycznie', 'A–Z')}</option><option value="most" ${FL.cs === 'most' ? 'selected' : ''}>${L('Najwięcej pobytów', 'Most stays')}</option></select>
      <select data-f="cont" aria-label="${L('Kontynent', 'Continent')}"><option value="">${L('Wszystkie kontynenty', 'All continents')}</option>${[...new Set(pl.map((p) => WORLD.countries[p.cc] && contOf(WORLD.countries[p.cc])).filter(Boolean))].map((k) => `<option value="${k}" ${FL.ccont === k ? 'selected' : ''}>${CONT[k]}</option>`).join('')}</select>
      <button type="button" class="btn ghost sm" data-toggle-all>${L('Rozwiń / zwiń', 'Expand / collapse')}</button>
    </div>
    <div data-list="cities">${cityGroups(pl)}</div>`;
}
// Miasta pogrupowane po krajach (zwijane), z filtrami: tekst, rok pobytu, sortowanie
const FL = { gsort: {}, cq: '', cy: '', cs: 'recent', csrc: '', ccont: '', kq: '', kc: '', ky: '', ks: 'az', open: new Set() };
const FL_KEEP = ['gsort', 'cy', 'cs', 'ccont', 'kc', 'ky', 'ks']; // zostają po zamknięciu aplikacji, wyszukiwany tekst nie
try { const s = JSON.parse(localStorage.getItem('dpd.flt.podroze') || '{}'); for (const k of FL_KEEP) if (s[k]) FL[k] = s[k]; } catch { /* brak */ }
const flSave = () => { try { localStorage.setItem('dpd.flt.podroze', JSON.stringify(Object.fromEntries(FL_KEEP.map((k) => [k, FL[k]])))); } catch { /* brak */ } };
function cityGroups(pl) {
  const home = homeCity();
  const isHome = (p) => home && home.cc === p.cc && home.name === p.name;
  const q = FL.cq.trim().toLowerCase();
  const rows = pl.filter((p) => (!q || p.name.toLowerCase().includes(q) || cName(p.cc).toLowerCase().includes(q) || (p.region || '').toLowerCase().includes(q)) && (!FL.cy || p.visits.some((v) => v.startsWith(FL.cy)))
    && (!FL.ccont || (WORLD.countries[p.cc] && contOf(WORLD.countries[p.cc]) === FL.ccont)));
  if (!rows.length) return `<div class="card">${emptyState(L('Nic nie pasuje do filtra.', 'Nothing matches this filter.'))}</div>`;
  const last = (p) => (FL.cy ? p.visits.filter((v) => v.startsWith(FL.cy)) : p.visits).at(-1) || '';
  const st = stayDays(), cmp = { recent: (a, b) => last(b).localeCompare(last(a)), az: (a, b) => a.name.localeCompare(b.name, locale()), most: (a, b) => st(b).length - st(a).length || a.name.localeCompare(b.name, locale()) }[FL.cs];
  const groups = {};
  for (const p of rows) (groups[p.cc] ||= []).push(p);
  const order = Object.keys(groups).sort((a, b) => (FL.cs === 'recent' ? Math.max(...groups[b].map(last).map((d) => +d.replace(/-/g, '') || 0)) - Math.max(...groups[a].map(last).map((d) => +d.replace(/-/g, '') || 0)) : FL.cs === 'most' ? groups[b].length - groups[a].length : 0) || cName(a).localeCompare(cName(b), locale()));
  const openAll = order.length <= 4 || !!q;
  return order.map((cc) => `<details class="card tv-group" data-gcc="${cc}" ${openAll || FL.open.has(cc) ? 'open' : ''}><summary><span class="tv-flag">${flag(cc)}</span><b>${esc(cName(cc))}</b><span class="muted small">${groups[cc].length} ${plural(groups[cc].length, 'miasto', 'miasta', 'miast', ['city', 'cities'])}</span></summary>
    <div class="tv-gbody">${groups[cc].length > 1 ? `<div class="seg sm tv-csort" data-gsort="${cc}">${[...(groups[cc].length > 3 && groups[cc].some((p) => p.region) ? [['region', L('Regiony', 'Regions')]] : []), ['most', L('Najczęściej', 'Most')], ['recent', L('Ostatnio', 'Recent')], ['az', 'A–Z']].map(([k, l]) => `<a href="#" data-s="${k}" class="${gSort(cc, groups[cc].length) === k ? 'on' : ''}">${l}</a>`).join('')}</div>` : ''}
      <div data-glist="${cc}">${groupList(groups[cc], gSort(cc, groups[cc].length), last)}</div></div></details>`).join('');
}

function countriesHtml(vis) {
  if (!Object.keys(vis).length) return `<div class="card">${emptyState(L('Jeszcze żadnego kraju. Dodaj miasto albo zaznacz kraj.', 'No countries yet. Add a city or mark a country.'))}</div>`;
  const years = [...new Set(Object.values(vis).map((v) => v.first?.slice(0, 4)).filter(Boolean))].sort().reverse();
  const conts = [...new Set(Object.keys(vis).map((cc) => WORLD.countries[cc] && contOf(WORLD.countries[cc])).filter(Boolean))];
  return `<div class="card tv-filters" data-filters="countries">
      <input type="search" data-f="q" placeholder="${L('Szukaj kraju…', 'Search countries…')}" aria-label="${L('Szukaj kraju', 'Search countries')}" value="${esc(FL.kq)}">
      <select data-f="c" aria-label="${L('Kontynent', 'Continent')}"><option value="">${L('Wszystkie kontynenty', 'All continents')}</option>${conts.map((k) => `<option value="${k}" ${FL.kc === k ? 'selected' : ''}>${CONT[k]}</option>`).join('')}</select>
      <select data-f="y" aria-label="${L('Rok pierwszej wizyty', 'Year of first visit')}"><option value="">${L('Pierwszy raz: kiedykolwiek', 'First visit: any time')}</option>${years.map((y) => `<option ${FL.ky === y ? 'selected' : ''}>${y}</option>`).join('')}</select>
      <select data-f="s" aria-label="${L('Sortowanie', 'Sort')}"><option value="az" ${FL.ks === 'az' ? 'selected' : ''}>${L('Alfabetycznie', 'A–Z')}</option><option value="first" ${FL.ks === 'first' ? 'selected' : ''}>${L('Najnowsze najpierw', 'Newest first')}</option><option value="cities" ${FL.ks === 'cities' ? 'selected' : ''}>${L('Najwięcej miast', 'Most cities')}</option></select>
    </div>
    <div data-list="countries">${countryRows(vis)}</div>`;
}
function countryRows(vis) {
  const q = FL.kq.trim().toLowerCase();
  const list = Object.values(vis).filter((v) => WORLD.countries[v.cc]
    && (!q || cName(v.cc).toLowerCase().includes(q) || WORLD.countries[v.cc].en.toLowerCase().includes(q))
    && (!FL.kc || contOf(WORLD.countries[v.cc]) === FL.kc) && (!FL.ky || v.first?.startsWith(FL.ky)));
  if (!list.length) return `<div class="card">${emptyState(L('Nic nie pasuje do filtra.', 'Nothing matches this filter.'))}</div>`;
  const cmp = { az: (a, b) => cName(a.cc).localeCompare(cName(b.cc), locale()), first: (a, b) => (b.first || '').localeCompare(a.first || ''), cities: (a, b) => b.cities - a.cities }[FL.ks];
  const src = (v) => [v.cities ? L(`${v.cities} ${plural(v.cities, 'miasto', 'miasta', 'miast')}`, `${v.cities} ${v.cities === 1 ? 'city' : 'cities'}`) : '', v.src.has('geo') ? L('geocaching', 'geocaching') : '', v.src.has('manual') && !v.cities ? L('zaznaczony', 'marked') : ''].filter(Boolean).join(' · ');
  return `<div class="card"><ul class="tv-list">${list.sort(cmp).map((v) => `<li><button data-country="${v.cc}"><span class="tv-flag">${flag(v.cc)}</span><span class="tv-main"><b>${esc(cName(v.cc))}</b><small class="muted">${src(v)}</small></span><span class="tv-side">${v.home ? `${ico('home')} ${L('dom', 'home')}` : v.first ? fmtDate(v.first) : ''}</span></button></li>`).join('')}</ul></div>`;
}
function bindFilters(el) {
  el.querySelectorAll('[data-filters]').forEach((box) => {
    const kind = box.dataset.filters;
    const redraw = () => {
      const target = el.querySelector(`[data-list="${kind}"]`);
      target.innerHTML = kind === 'cities' ? cityGroups(places()) : countryRows(visited());
    };
    box.addEventListener('input', (e) => {
      const f = e.target.dataset.f; if (!f) return;
      const key = (kind === 'cities' ? 'c' : 'k') + f;
      FL[key] = e.target.value; flSave();
      redraw();
    });
    // sortowanie w obrębie jednego kraju
    el.addEventListener('click', (e) => { const a = e.target.closest('[data-gsort] [data-s]'); if (!a || kind !== 'cities') return; e.preventDefault(); const cc = a.parentElement.dataset.gsort; FL.gsort[cc] = a.dataset.s; flSave(); a.parentElement.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x === a)); const pl = places().filter((p) => p.cc === cc); const vis = el.querySelector(`[data-glist="${cc}"]`); const shown = new Set([...vis.querySelectorAll('[data-place]')].map((b) => b.dataset.place)); vis.innerHTML = groupList(pl.filter((p) => shown.has(p.id)), a.dataset.s, (p) => (FL.cy ? p.visits.filter((v) => v.startsWith(FL.cy)) : p.visits).at(-1) || ''); });
    box.querySelector('[data-toggle-all]')?.addEventListener('click', () => {
      const ds = [...el.querySelectorAll('.tv-group')]; const open = !ds.every((d) => d.open);
      ds.forEach((d) => { d.open = open; if (open) FL.open.add(d.dataset.gcc); else FL.open.delete(d.dataset.gcc); });
    });
  });
  // zapamiętaj, które kraje na liście miast są rozwinięte
  el.addEventListener('toggle', (e) => { const d = e.target; if (d.classList?.contains('tv-group')) { if (d.open) FL.open.add(d.dataset.gcc); else FL.open.delete(d.dataset.gcc); } }, true);
}

// ---------- Widok ----------
export function render(p) {
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Świat', 'The world')}</p><h1>${esc(M.pageTitle('podroze', L('Podróże', 'Travel')))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="mark">${icon('flag', 18)} ${L('Zaznacz kraj', 'Mark a country')}</button><button class="btn" data-action="add">${icon('plus', 18)} ${L('Dodaj miasto', 'Add city')}</button></div></header>`;
  if (!WORLD) return `${head}<div class="card"><p class="muted center">${L('Wczytywanie mapy…', 'Loading the map…')}</p></div>`;
  const vis = visited();
  const pl = places();
  const ccs = Object.keys(vis);
  const unCount = Object.values(WORLD.countries).filter((c) => c.un).length;
  const unVisited = ccs.filter((cc) => WORLD.countries[cc]?.un).length;
  const conts = new Set(ccs.map((cc) => WORLD.countries[cc] && contOf(WORLD.countries[cc])).filter(Boolean));
  const y = today().slice(0, 4);
  const newYear = Object.values(vis).filter((v) => v.first?.startsWith(y));
  const zoom = p.z || (ccs.length ? 'fit' : 'world');
  let view = zoom === 'europe' ? VIEW_EUROPE : zoom === 'world' ? VIEW_WORLD : fitView(vis, pl);
  // przesunięty/przybliżony widok zostaje przy odświeżeniu (np. po dodaniu miasta)
  if (savedView?.z === zoom && savedView.vb) view = savedView.vb.map((n) => n.toFixed(4)).join(' ');
  else savedView = { z: zoom, vb: null };
  const tab = ['miasta', 'kraje'].includes(p.tab) ? p.tab : 'staty';
  const q = (o) => `#/podroze?${new URLSearchParams({ ...(p.tab ? { tab: p.tab } : {}), ...(p.z ? { z: p.z } : {}), ...o })}`;
  return `${head}
  <div class="grid-4 kpis tv-kpis">
    <div class="card kpi"><small>${L('Kraje', 'Countries')}</small><strong>${ccs.length}</strong><span class="muted small">${L(`${fmtNum((unVisited / unCount) * 100, 1)}% z ${unCount} państw ONZ`, `${fmtNum((unVisited / unCount) * 100, 1)}% of ${unCount} UN members`)}</span>${progressBar(unVisited / unCount)}</div>
    <div class="card kpi"><small>${L('Miasta', 'Cities')}</small><strong>${pl.length}</strong><span class="muted small">${((n) => `${n} ${plural(n, 'pobyt', 'pobyty', 'pobytów', ['stay', 'stays'])}`)(((st) => pl.reduce((s, x) => s + (x.visits.length ? st(x).length : 1), 0))(stayDays()))}</span></div>
    <div class="card kpi"><small>${L('Kontynenty', 'Continents')}</small><strong>${conts.size}<span class="unit-s">/6</span></strong><span class="muted small">${[...conts].map((k) => CONT[k]).join(', ') || '–'}</span></div>
    <div class="card kpi"><small>${L(`Nowe w ${y}`, `New in ${y}`)}</small><strong>${newYear.length}</strong><span class="muted small">${newYear.slice(0, 4).map((v) => flag(v.cc)).join(' ') || '–'}</span></div>
  </div>
  <section class="panel-dark tv-wrap">
    <div class="tv-bar"><div class="seg sm"><a href="${q({ z: 'fit' })}" class="${zoom === 'fit' ? 'on' : ''}">${L('Moje', 'Mine')}</a><a href="${q({ z: 'europe' })}" class="${zoom === 'europe' ? 'on' : ''}">${L('Europa', 'Europe')}</a><a href="${q({ z: 'world' })}" class="${zoom === 'world' ? 'on' : ''}">${L('Świat', 'World')}</a></div></div>
    ${mapSvg(vis, pl, view)}
  </section>
  ${realFinds().length && (!pl.some((x) => x.src === 'geo') || oldGeoImport()) ? (oldGeoImport()
    ? `<div class="card tv-cta"><div><b>${L('Popraw miasta ze skrytek', 'Improve cities from your caches')}</b>
      <p class="muted small">${L('Dokładniejsze miejscowości i nazwy. Trwa kilkanaście minut.', 'More accurate towns and names. Takes 10–20 minutes.')}</p></div>
      <button class="btn" data-action="geo-cities">${icon('geo', 16)} ${L('Popraw miasta', 'Improve cities')}</button></div>`
    : `<div class="card tv-cta"><div><b>${L('Dodaj miasta ze swoich skrytek', 'Add cities from your caches')}</b>
      <p class="muted small">${L(`Masz ${realFinds().length} ${plural(realFinds().length, 'znalezioną skrytkę', 'znalezione skrytki', 'znalezionych skrytek')} – zostaną dodane miejscowości, w których leżą, z datami. Trwa kilka minut.`, `You have ${realFinds().length} ${realFinds().length === 1 ? 'find' : 'finds'} – the towns they are in will be added with dates. Takes a few minutes.`)}</p></div>
      <button class="btn" data-action="geo-cities">${icon('geo', 16)} ${L('Dodaj miasta', 'Add cities')}</button></div>`) : ''}
  <div class="seg block tv-tabs"><a href="#/podroze?tab=staty${p.z ? `&z=${p.z}` : ''}" class="${tab === 'staty' ? 'on' : ''}">${L('Statystyki', 'Stats')}</a><a href="${q({ tab: 'kraje' })}" class="${tab === 'kraje' ? 'on' : ''}">${L('Kraje', 'Countries')} <small>${ccs.length}</small></a><a href="${q({ tab: 'miasta' })}" class="${tab === 'miasta' ? 'on' : ''}">${L('Miasta', 'Cities')} <small>${pl.length}</small></a></div>
  ${tab === 'miasta' ? citiesHtml(pl) : tab === 'kraje' ? countriesHtml(vis) : statsHtml(vis, pl)}
  <p class="muted small tv-note">${!M.moduleOn('geo') ? `<button class="link-btn" data-action="settings">${L('Ustawienia podróży', 'Travel settings')}</button>` : `${cfg().useGeo === false ? L('Kraje z geocachingu są wyłączone.', 'Countries from geocaching are off.') : L('Kraje uzupełniają się też ze znalezionych skrytek geocachingowych.', 'Countries also fill in from your geocaching finds.')} <button class="link-btn" data-action="settings">${L('ustawienia', 'settings')}</button>`}${M.moduleOn('geo') && db.list('find').length ? ` · <button class="link-btn" data-action="geo-cities">${L('dodaj miasta ze skrytek', 'add cities from caches')}</button>` : ''}</p>
  <button class="fab" data-action="add" aria-label="${L('Dodaj miasto', 'Add city')}">${icon('plus', 22)}<span>${L('Miasto', 'City')}</span></button>`;
}

// ---------- Okna ----------
// Zdjęcie [data-zoomimg] w oknie: kliknięcie pokazuje je duże nad oknem
export function bindZoomImg(m) {
  m.addEventListener('click', (e) => { const img = e.target.closest('[data-zoomimg]') || e.target.querySelector?.(':scope > [data-zoomimg]'); if (!img || !img.src) return; const o = document.createElement('div'); o.className = 'tv-zoomimg'; o.innerHTML = `<img src="${img.src}" alt="">`; const close = () => { o.remove(); document.removeEventListener('keydown', key, true); }; const key = (ev) => { if (ev.key === 'Escape') { ev.stopPropagation(); close(); } }; o.onclick = close; document.addEventListener('keydown', key, true); document.body.appendChild(o); });
}

export async function searchCities(q, near) {
  const u = new URLSearchParams({ q, format: 'jsonv2', addressdetails: '1', limit: '6', featureType: 'settlement', 'accept-language': [placeLang(), isPL() ? 'pl' : 'en', 'en'].join(',') });
  // near: szukamy tylko w okolicy (ok. 50 km) – przy przepinaniu pinezki
  if (near) { u.set('viewbox', [near.lon - 0.7, near.lat + 0.45, near.lon + 0.7, near.lat - 0.45].join(',')); u.set('bounded', '1'); }
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${u}`);
  if (!r.ok) throw new Error(String(r.status));
  return (await r.json()).map((x) => ({
    name: x.name || x.display_name.split(',')[0], lat: Number(x.lat), lon: Number(x.lon), cc: (x.address?.country_code || '').toUpperCase(),
    region: x.address?.state || x.address?.region || x.address?.county || '', country: x.address?.country || '', imp: x.importance || 0,
  })).filter((x) => x.cc);
}

// Miasta z Podróży, w których się było danego dnia (dla Wspominek)
export const citiesByDay = () => { const o = {}; for (const p of places()) for (const v of p.visits) (o[v] ||= []).push(p.name); return o; };

// Miejsce wpisane we Wspominkach a Podróże: miss = nazwy, których tego dnia nie ma w Podróżach, wrong = miasta z Podróży, których nie ma w miejscu
export function travelGap(d, place) {
  const names = String(place || '').split(',').map((x) => x.trim()).filter(Boolean), there = citiesByDay()[d] || [];
  const has = (l, x) => l.some((y) => y.toLowerCase() === x.toLowerCase());
  return { miss: names.filter((x) => !has(there, x)), wrong: there.filter((x) => !has(names, x)) };
}

// Dzień trafia do wskazanego miasta, a znika z miast „from”. Poprawkę pamiętamy (travel.dayFix), żeby ponowny import skrytek jej nie cofnął
async function moveDay(c, d, from) {
  const all = places(), old = all.filter((x) => from.includes(x.name) && x.visits.includes(d));
  const geo = old.filter((x) => x.src === 'geo');
  if (geo.length) {
    const fix = { ...cfg().dayFix, [d]: { ...cfg().dayFix?.[d], ...Object.fromEntries(geo.map((x) => [rnKey(x.name, x.cc), { n: c.name, cc: c.cc, r: c.region || '' }])) } };
    await db.saveSettings({ ...M.settings(), travel: { ...cfg(), dayFix: fix } });
  }
  for (const x of old) {
    const visits = x.visits.filter((v) => v !== d), own = x.own?.filter((v) => v !== d);
    if (!visits.length && x.src === 'geo' && !x.note) await db.remove(x.id);
    else await db.save('place', { ...db.get(x.id).data, visits, ...(own ? { own } : {}) }, x.id);
  }
  // tylko ta sama nazwa: sąsiednia wieś (bliżej niż 3 km) to tutaj inne miejsce
  const same = all.find((x) => x.cc === c.cc && x.name.toLowerCase() === c.name.toLowerCase() && km(x, c) < 30);
  const mine = old.some((x) => x.own?.includes(d)); // ręczna data zostaje ręczna także w nowym mieście
  if (same) await db.save('place', { ...db.get(same.id).data, visits: [...new Set([...same.visits, d])].sort(), ...(mine ? { own: addOwn(same, d) } : {}) }, same.id);
  else await db.save('place', { name: c.name, cc: c.cc, lat: c.lat, lon: c.lon, region: c.region || '', visits: [d], note: '', ...(mine ? { own: [d] } : {}), ...(geo.length ? { src: 'geo', v: RG_VER } : {}) });
}

// Miejsce dnia trafia do Podróży samo, gdy wiadomo, o które miasto chodzi: jest już w Podróżach albo na mapie wyraźnie wygrywa z imiennikami.
// Zwraca false, gdy trzeba zapytać (kilka podobnych miejscowości, brak wyników, brak internetu)
export async function addDayTo(d, place, still) {
  const added = []; let ok = true;
  for (const q of travelGap(d, place).miss) {
    const same = (x) => x.name.toLowerCase() === q.toLowerCase(), known = places().filter(same);
    let c = known.length === 1 ? known[0] : null;
    if (!known.length) {
      const l = (await searchCities(q).catch(() => [])).sort((a, b) => b.imp - a.imp);
      if (!still()) return true; // w trakcie szukania miejsce zmieniono
      if (l[0] && same(l[0]) && (l.length === 1 || (l[0].imp >= 0.5 && l[0].imp - l[1].imp >= 0.1))) c = l[0];
    }
    if (c) { await moveDay(c, d, []); added.push(c.name); } else ok = false;
  }
  if (added.length) toast(L(`Dopisano do Podróży: ${added.join(", ")}`, `Added to Travel: ${added.join(", ")}`), 3000);
  return ok;
}

// Panel pod zapisanym miejscem: wybór miejscowości z mapy i przeniesienie dnia w Podróżach. done() po wyborze albo rezygnacji
export async function travelPanel(host, d, place, done) {
  const { miss, wrong } = travelGap(d, place), q = miss[0];
  if (!q) { done(); return; }
  // szukamy w okolicy skrytek z tego dnia (albo miasta, które Podróże miały wtedy)
  const near = realFinds().find((f) => f.date === d && Number.isFinite(f.lat)) || places().find((x) => x.visits.includes(d));
  host.innerHTML = `<p class="muted small">${L('Wyszukiwanie…', 'Searching…')}</p>`;
  let list = places().filter((x) => x.name.toLowerCase() === q.toLowerCase() && (!near || km(x, near) < 50)).slice(0, 1);
  try { if (!list.length && near) list = await searchCities(q, near); if (!list.length) list = await searchCities(q); } catch { list = null; }
  if (!host.isConnected) return;
  const names = wrong.join(', ');
  host.innerHTML = `${list?.length ? `<p class="small">${L(`Która to miejscowość? Trafi do Podróży z datą ${fmtDate(d)}.`, `Which town is it? It goes to Travel with the date ${fmtDate(d)}.`)}</p>
    ${wrong.length ? `<label class="inline small"><input type="checkbox" data-wrong${wrong.length === 1 ? ' checked' : ''}> ${L(`Usuń ten dzień z: ${esc(names)}`, `Remove this day from: ${esc(names)}`)}</label>` : ''}
    <ul class="tv-list tv-results">${list.map((x, i) => `<li><button type="button" data-i="${i}"><span class="tv-flag">${flag(x.cc)}</span><span class="tv-main"><b>${esc(x.name)}</b><small class="muted">${esc([regionName(plRegion(x.cc, x.region)), near ? `${fmtNum(km(x, near), 0)} km ${near.gc ? L('od skrytki', 'from the cache') : L(`od: ${near.name}`, `from ${near.name}`)}` : ''].filter(Boolean).join(' · '))}</small></span></button></li>`).join('')}</ul>`
    : `<p class="small late">${list ? L(`Nie ma na mapie miejscowości „${esc(q)}”.`, `No town called “${esc(q)}” on the map.`) : L('Wyszukiwarka nie odpowiada (brak internetu?).', 'Search is not responding (offline?).')}</p>`}
    <button type="button" class="link-btn small" data-nope>${L('Nie zmieniaj Podróży', 'Leave Travel as it is')}</button>`;
  host.onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    e.stopPropagation(); host.onclick = null;
    if (b.dataset.i) {
      const c = list[Number(b.dataset.i)], from = host.querySelector('[data-wrong]')?.checked ? wrong : [];
      await moveDay(c, d, from);
      toast(from.length ? L(`W Podróżach: ${names} → ${c.name}`, `In Travel: ${names} → ${c.name}`) : L(`Dodano do Podróży: ${c.name}`, `Added to Travel: ${c.name}`));
    }
    done();
  };
}

// Pobyt w mieście. To samo miasto (nazwa + kraj, blisko siebie) dostaje kolejną datę zamiast duplikatu
async function addVisit(c, date, note = '') {
  const same = places().find((x) => x.cc === c.cc && (x.name.toLowerCase() === c.name.toLowerCase() || km(x, c) < 3));
  if (same) {
    const visits = [...new Set([...same.visits, ...(date ? [date] : [])])].sort();
    await db.save('place', { ...db.get(same.id).data, visits, ...(date ? { own: addOwn(same, date) } : {}), note: [same.note, note].filter(Boolean).join('\n') }, same.id);
    toast(L(`Dopisano pobyt: ${same.name}`, `Stay added: ${same.name}`));
  } else {
    await db.save('place', { name: c.name, cc: c.cc, lat: c.lat, lon: c.lon, region: c.region, visits: date ? [date] : [], ...(date ? { own: [date] } : {}), note });
    toast(L(`Dodano: ${c.name}`, `Added: ${c.name}`));
  }
}

function addCity(ctx) {
  const m = openModal(`<h2>${L('Dodaj miasto', 'Add city')}</h2>
    <form class="form" data-search><label>${L('Miasto', 'City')}<input name="q" placeholder="${L('np. Ryga', 'e.g. Riga')}" autocomplete="off" required></label>
      <div class="form-actions left"><button class="btn ghost sm">${icon('map', 16)} ${L('Szukaj', 'Search')}</button></div></form>
    <div data-results></div>
    <form class="form" data-save hidden>
      <div class="tv-picked" data-picked></div>
      <div class="row2"><label>${L('Kiedy', 'When')}<input type="date" name="date" value="${today()}"></label><label>${L('Notatka', 'Note')}<input name="note" placeholder="${L('np. z Kasią, festiwal', 'e.g. with Kate, festival')}"></label></div>
      <p class="muted small">${L('Data jest opcjonalna.', 'The date is optional.')}</p>
      <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>
    <p class="muted small">${L('Wyszukiwanie korzysta z OpenStreetMap (Nominatim).', 'Search uses OpenStreetMap (Nominatim).')}</p>`);
  let picked = null;
  const res = m.querySelector('[data-results]');
  m.querySelector('[data-search]').onsubmit = async (e) => {
    e.preventDefault();
    const q = e.target.q.value.trim(); if (!q) return;
    res.innerHTML = `<p class="muted small">${L('Wyszukiwanie…', 'Searching…')}</p>`;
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
    await addVisit(picked, d.date, d.note.trim());
    closeModal(); ctx.rerender();
  };
}

function placeModal(id, ctx) {
  const r = db.get(id); if (!r) return;
  const p = { ...r.data, region: plRegion(r.data.cc, r.data.region) };
  const visits = [...(p.visits || [])].sort();
  const home = homeCity(), isHome = home && home.name === p.name && home.cc === p.cc;
  // Skrytki w tym mieście (przypisane przy imporcie; przy mieście dodanym ręcznie – w promieniu 3 km)
  const caches = assignFinds().filter(({ f, a }) => (a && !a.none && a.cc === p.cc && a.n.toLowerCase() === p.name.toLowerCase()) || (p.src !== 'geo' && km(f, p) < 3)).map(({ f }) => f).sort((a, b) => b.date.localeCompare(a.date));
  const tag = (ic, txt, cls = '') => `<span class="tv-tag ${cls}">${ic} ${txt}</span>`;
  const stays = stayDays()({ ...p, visits });
  const tags = [
    isHome ? tag(ico('home'), L('dom', 'home'), 'home') : '',
    stays.length ? tag(ico('calendar'), `<b>${stays.length}</b> ${plural(stays.length, 'pobyt', 'pobyty', 'pobytów', ['stay', 'stays'])}`) : '',
    !isHome && visits[0] ? tag(ico('plane'), `${L('pierwszy raz', 'first time')} <b>${fmtDate(visits[0])}</b>`) : '',
    visits.length > 1 ? tag(ico('clock'), `${L('ostatnio', 'last')} <b>${fmtDate(visits.at(-1))}</b>`) : '',
    caches.length ? tag(ico('compass'), `<b>${caches.length}</b> ${plural(caches.length, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}`, 'geo') : '',
    home && !isHome ? tag(ico('ruler'), `<b>${fmtNum(km(home, p), 0)} km</b> ${L('od domu', 'from home')}`) : '',
  ].filter(Boolean).join('');
  const years = [...new Set(visits.map((v) => v.slice(0, 4)))].reverse(), inYear = (y) => visits.filter((v) => v.startsWith(y));
  const visitList = (l) => `<ul class="tv-visits">${l.map((v) => `<li><span>${fmtDate(v)}</span><button type="button" class="icon-btn sm" data-rm="${visits.indexOf(v)}" aria-label="${L('Usuń', 'Delete')}: ${fmtDate(v)}">${icon('close', 14)}</button></li>`).join('') || `<li class="muted small">${L('bez daty', 'no date')}</li>`}</ul>`;
  const m = openModal(`<h2 class="tv-ptitle">${flag(p.cc)} ${esc(p.name)}<button type="button" class="icon-btn sm" data-rename title="${L('Zmień miasto', 'Change city')}" aria-label="${L('Zmień miasto', 'Change city')}">${icon('edit', 16)}</button></h2>
    <p class="muted small tv-sub">${esc([regionName(p.region), cName(p.cc)].filter(Boolean).join(', '))}</p>
    <form class="form tv-rename" data-rnform hidden>
      <label>${L('Właściwe miasto', 'Correct city')}<input name="q" placeholder="${L('nazwa miejscowości w okolicy', 'name of a nearby town')}" autocomplete="off" required></label>
      <div class="form-actions left"><button class="btn ghost sm">${icon('map', 16)} ${L('Szukaj', 'Search')}</button></div>
      <div data-rnres></div></form>
    <div class="tv-tags">${tags}</div>
    ${p.note ? `<p class="tv-fun tv-pnote">${esc(p.note)}</p>` : ''}
    ${visits.length ? `<details class="tv-cities" open><summary>${L('Dni w tym mieście', 'Days in this city')} <span class="muted small">(${visits.length})</span></summary><div data-days></div>${stays.length < visits.length ? `<p class="muted small">${L('Dni z etykietą „Wspominki” mają tu zdjęcie, ale nie liczą się jako pobyt.', 'Days labelled “Memories” show their photo here but don’t count as a stay.')}</p>` : ''}</details>` : ''}
    ${caches.length ? `<details class="tv-cities"><summary>${L(`Skrytki (${caches.length})`, `Caches (${caches.length})`)}</summary><ul class="tv-list tv-finds">${caches.map((f) => `<li><span class="tv-main"><a href="https://coord.info/${esc(f.gc)}" target="_blank" rel="noopener"><b>${esc(f.name || f.gc)}</b></a><small class="muted">${fmtDate(f.date)} · ${esc(f.gc)}${f.d ? ` · D${f.d}/T${f.t}` : ''}</small></span></li>`).join('')}</ul></details>` : ''}
    <details class="tv-cities tv-edit"><summary>${L('Edytuj', 'Edit')}</summary>
    <form class="form">
      <label>${L('Pobyty', 'Stays')}</label>
      ${visits.length > 12 ? `<div>${years.map((y) => `<details class="tv-vyear"><summary>${y} <span class="muted small">(${inYear(y).length})</span></summary>${visitList(inYear(y))}</details>`).join('')}</div>` : visitList(visits)}
      <div class="row2"><label>${L('Dodaj pobyt', 'Add a stay')}<input type="date" name="date"></label><label>&nbsp;<button type="button" class="btn ghost" data-add>${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></label></div>
      <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('Co tam było fajnego?', 'What was great there?')}">${esc(p.note || '')}</textarea></label>
      <div class="form-actions">
        <button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>
        <button type="button" class="btn ghost" data-home>${icon('today', 16)} ${L('To mój dom', 'This is home')}</button>
        <button class="btn">${L('Zapisz', 'Save')}</button></div>
    </form></details>`);
  m.classList.add('tv-cmodal');
  // powiększenie klatki z Sekund (nakładka nad kartą miasta; klik albo Esc zamyka)
  bindZoomImg(m);
  // Dni: przy wielu latach wybór roku. Na start kilka ostatnich dni, cały rok po wybraniu
  const dbox = m.querySelector('[data-days]'), byYear = years.length > 1 && visits.length > 5;
  const drawDays = (y, all) => {
    const l = (byYear ? inYear(y) : visits).slice().reverse(), cut = !all && l.length > 4;
    dbox.innerHTML = `${byYear ? `<div class="tv-years" role="group" aria-label="${L('Rok', 'Year')}">${years.map((x) => `<button type="button" class="chip sm${x === y ? ' on' : ''}" data-y="${x}" aria-pressed="${x === y}">${x} <b>${inYear(x).length}</b></button>`).join('')}</div>` : ''}
      <div class="tv-days">${dayTimeline(cut ? l.slice(0, 3) : l, caches, stays)}</div>${cut ? `<button type="button" class="btn ghost sm" data-all>${byYear ? L(`Pokaż cały ${y} (${l.length})`, `Show all of ${y} (${l.length})`) : L(`Pokaż wszystkie dni (${l.length})`, `Show all days (${l.length})`)}</button>` : ''}`;
    hydrateImages(dbox);
  };
  if (dbox) {
    drawDays(years[0]);
    dbox.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.y) { drawDays(b.dataset.y, true); dbox.querySelector(`[data-y="${b.dataset.y}"]`).focus(); } else if ('all' in b.dataset) drawDays(dbox.querySelector('.chip.on')?.dataset.y, true); });
  }
  const save = async (patch) => { await db.save('place', { ...p, visits, ...patch }, id); };
  // Przepięcie pinezki na inne miasto (np. import skrytek przypisał złą miejscowość)
  const rnf = m.querySelector('[data-rnform]');
  m.querySelector('[data-rename]').onclick = () => { rnf.hidden = !rnf.hidden; if (!rnf.hidden) rnf.q.focus(); };
  rnf.onsubmit = async (e) => {
    e.preventDefault();
    const q = rnf.q.value.trim(), res = rnf.querySelector('[data-rnres]'); if (!q) return;
    res.innerHTML = `<p class="muted small">${L('Wyszukiwanie…', 'Searching…')}</p>`;
    let list;
    try { list = await searchCities(q, p); if (!list.length) list = await searchCities(q); }
    catch { res.innerHTML = `<p class="small late">${L('Wyszukiwarka nie odpowiada (brak internetu?).', 'Search is not responding (offline?).')}</p>`; return; }
    res.innerHTML = list.length ? `<ul class="tv-list tv-results">${list.map((x, i) => `<li><button type="button" data-i="${i}"><span class="tv-flag">${flag(x.cc)}</span><span class="tv-main"><b>${esc(x.name)}</b><small class="muted">${esc([x.region, x.country].filter(Boolean).join(', '))} · ${fmtNum(km(x, p), 0)} km</small></span></button></li>`).join('')}</ul>`
      : `<p class="muted small">${L('Nic nie znaleziono.', 'Nothing found.')}</p>`;
    res.onclick = async (ev) => {
      const b = ev.target.closest('[data-i]'); if (!b) return;
      const c = list[Number(b.dataset.i)];
      if (p.src === 'geo') { // zapamiętujemy poprawkę, żeby ponowny import skrytek jej nie cofnął
        const rn = { ...renames() }, to = { n: c.name, cc: c.cc, r: c.region };
        for (const k of Object.keys(rn)) if (rnKey(rn[k].n, rn[k].cc) === rnKey(p.name, p.cc)) rn[k] = to;
        rn[rnKey(p.name, p.cc)] = to;
        await db.saveSettings({ ...M.settings(), travel: { ...cfg(), rename: rn } });
      }
      const other = places().find((x) => x.id !== id && x.cc === c.cc && (x.name.toLowerCase() === c.name.toLowerCase() || km(x, c) < 3));
      if (other) { // to miasto już jest – łączymy pobyty i notatki
        await db.save('place', { ...db.get(other.id).data, visits: [...new Set([...other.visits, ...visits])].sort(), ...(other.own || p.own ? { own: [...new Set([...(other.own || []), ...(p.own || [])])].sort() } : {}), note: [other.note, p.note].filter(Boolean).join('\n') }, other.id);
        await db.remove(id);
      } else await save({ name: c.name, cc: c.cc, region: c.region, lat: c.lat, lon: c.lon });
      toast(L(`Przepięto na: ${c.name}`, `Moved to: ${c.name}`));
      closeModal(); ctx.rerender();
    };
  };
  m.querySelector('[data-add]').onclick = async () => { const v = m.querySelector('[name=date]').value; if (!v) return; await save({ visits: [...new Set([...visits, v])].sort(), own: addOwn(p, v) }); placeModal(id, ctx); ctx.rerender(); savedToast(L('Dodano pobyt', 'Stay added')); };
  m.querySelectorAll('[data-rm]').forEach((b) => { b.onclick = async () => { if (!confirm(L('Usunąć ten pobyt?', 'Delete this stay?'))) return; const gone = visits[Number(b.dataset.rm)]; await save({ visits: visits.filter((v) => v !== gone), ...(p.own ? { own: p.own.filter((v) => v !== gone) } : {}) }); placeModal(id, ctx); ctx.rerender(); deletedToast(); }; });
  m.querySelector('[data-del]').onclick = async () => { if (!confirm(L(`Usunąć „${p.name}”?`, `Delete “${p.name}”?`))) return; await db.remove(id); closeModal(); ctx.rerender(); deletedToast(); };
  m.querySelector('[data-home]').onclick = async () => { await db.saveSettings({ ...M.settings(), travel: { ...cfg(), home: { name: p.name, lat: p.lat, lon: p.lon, cc: p.cc } } }); toast(L(`Dom: ${p.name}`, `Home: ${p.name}`)); closeModal(); ctx.rerender(); };
  // data wpisana w „Dodaj pobyt” liczy się też bez kliknięcia „Dodaj”
  m.querySelector('.tv-edit form').onsubmit = async (e) => { e.preventDefault(); const v = e.target.date.value; await save({ note: e.target.note.value.trim(), ...(v ? { visits: [...new Set([...visits, v])].sort(), own: addOwn(p, v) } : {}) }); closeModal(); ctx.rerender(); savedToast(); };
}

function countryModal(cc, ctx) {
  const c = WORLD.countries[cc]; if (!c) return;
  const vis = visited()[cc];
  const pl = places().filter((p) => p.cc === cc);
  const manual = db.get(`country:${cc}`);
  const geo = geoCountries()[cc];
  const fact = (k, v, sub) => (v ? `<div><small class="muted">${k}</small><b>${v}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</div>` : '');
  // Miejsce na kontynencie (ludność, powierzchnia) – mówi więcej niż sama liczba
  const cont = contOf(c);
  const peers = Object.entries(WORLD.countries).filter(([, x]) => (x.un || x.ind) && contOf(x) === cont);
  const rank = (key) => { const s = [...peers].filter(([, x]) => x[key]).sort((a, b) => b[1][key] - a[1][key]); const i = s.findIndex(([k]) => k === cc); return i >= 0 ? i + 1 : null; };
  const inCont = { Europe: L('w Europie', 'in Europe'), Asia: L('w Azji', 'in Asia'), Africa: L('w Afryce', 'in Africa'), 'North America': L('w Ameryce Płn.', 'in North America'), 'South America': L('w Ameryce Płd.', 'in South America'), Oceania: L('w Oceanii', 'in Oceania') }[cont];
  const rk = (n) => (n && inCont ? L(`${n}. miejsce ${inCont} (z ${peers.length})`, `#${n} ${inCont} (of ${peers.length})`) : '');
  const home = homeCity();
  const dist = home && c.ll ? km(home, { lat: c.ll[0], lon: c.ll[1] }) : null;
  const nb = (c.borders || []).filter((x) => WORLD.countries[x]);
  const cur = (c.cur || []).map((n, i) => `${n}${c.sym?.[i] ? ` (${c.sym[i]})` : ''}`).join(', ');
  const m = openModal(`<h2>${flag(cc)} ${esc(cName(cc))}</h2>
    <p class="tv-fun" data-fun hidden></p>
    <div class="tv-facts-grid">
      ${fact(L('Stolica', 'Capital'), esc(c.cap || ''))}
      ${fact(L('Region', 'Region'), esc(c.sub || c.region || ''))}
      ${fact(L('Ludność', 'Population'), c.pop ? (c.pop >= 1e6 ? `${fmtNum(c.pop / 1e6, c.pop < 1e7 ? 1 : 0)} ${L('mln', 'M')}` : fmtNum(c.pop, 0)) : '', rk(rank('pop')))}
      ${fact(L('Powierzchnia', 'Area'), c.area ? `${fmtNum(c.area, 0)} km²` : '', rk(rank('area')))}
      ${fact(L('Gęstość zaludnienia', 'Population density'), c.pop && c.area ? `${fmtNum(c.pop / c.area, 0)} ${L('os./km²', 'per km²')}` : '')}
      ${fact(L('Języki urzędowe', 'Official languages'), esc((c.lang || []).join(', ')))}
      ${fact(L('Waluta', 'Currency'), esc(cur))}
      ${fact(L('Numer kierunkowy · domena', 'Calling code · domain'), esc([c.idd, c.tld].filter(Boolean).join(' · ')))}
      ${dist ? fact(L('Od domu', 'From home'), `${fmtNum(dist, 0)} km`, L('w linii prostej do środka kraju', 'as the crow flies to its centre')) : ''}
    </div>
    <div class="tv-nb"><small class="muted">${nb.length ? L(`Granice lądowe z ${nb.length} ${plural(nb.length, 'krajem', 'krajami', 'krajami')}`, `Land borders with ${nb.length} ${nb.length === 1 ? 'country' : 'countries'}`) : L('Brak granic lądowych z innymi krajami', 'No land borders with other countries')}</small>
      ${nb.length ? `<div class="tv-chips">${nb.map((x) => `<button class="tv-chip${visited()[x] ? ' on' : ''}" data-nb="${x}">${flag(x)} ${esc(cName(x))}</button>`).join('')}</div>` : ''}</div>
    ${vis ? (() => {
      const days = new Set(pl.flatMap((p) => p.visits));
      const lastDay = [...days].sort().at(-1);
      const tag = (ic, txt, cls = '') => `<span class="tv-tag ${cls}">${ic} ${txt}</span>`;
      const tags = [
        vis.home ? tag(ico('home'), L('kraj zamieszkania', 'home country'), 'home') : '',
        !vis.home && vis.first ? tag(ico('plane'), `${L('pierwszy raz', 'first time')} <b>${fmtDate(vis.first)}</b>`) : '',
        !vis.home && lastDay && lastDay !== vis.first ? tag(ico('clock'), `${L('ostatnio', 'last')} <b>${fmtDate(lastDay)}</b>`) : '',
        pl.length ? tag(ico('mapPin'), `<b>${pl.length}</b> ${plural(pl.length, 'miasto', 'miasta', 'miast', ['city', 'cities'])}`) : '',
        !vis.home && days.size ? tag(ico('calendar'), `<b>${days.size}</b> ${plural(days.size, 'dzień', 'dni', 'dni', ['day', 'days'])}`) : '',
        geo ? tag(ico('compass'), `<b>${geo.n}</b> ${plural(geo.n, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}`, 'geo') : '',
      ].filter(Boolean).join('');
      return `<div class="tv-yours"><h4>${L('Twoje', 'Yours')}</h4><div class="tv-tags">${tags}</div>
      ${pl.length ? `<details class="tv-cities" ${pl.length <= 6 ? 'open' : ''}><summary>${L(`Miasta (${pl.length})`, `Cities (${pl.length})`)}</summary>
        ${pl.length > 3 ? `<div class="seg sm tv-csort"><a href="#" data-csort="most" class="on">${L('Najczęściej', 'Most')}</a><a href="#" data-csort="recent">${L('Ostatnio', 'Recent')}</a><a href="#" data-csort="az">A–Z</a></div>` : ''}
        <ul class="tv-ctiles" data-clist>${cardCities(pl, 'most')}</ul></details>` : ''}
      ${geo && !vis.home ? (() => {
        // Skrytki w tym kraju i miejscowość, do której trafiły (żeby było widać, skąd biorą się miasta)
        const rows = assignFinds().filter(({ f }) => ccFromName(f.country) === cc).sort((a, b) => a.f.date.localeCompare(b.f.date));
        return `<details class="tv-cities"><summary>${L(`Skrytki (${rows.length})`, `Caches (${rows.length})`)}</summary><ul class="tv-list tv-finds">${rows.map(({ f, a }) => `<li><span class="tv-main"><a href="https://coord.info/${esc(f.gc)}" target="_blank" rel="noopener"><b>${esc(f.name || f.gc)}</b></a><small class="muted">${fmtDate(f.date)} · ${a && !a.none ? `${ico('mapPin')} ${esc(a.n)}` : a?.none ? L('brak miejscowości w tym punkcie (np. na wodzie)', 'no town at this point (e.g. on water)') : L('miejscowość jeszcze nieustalona', 'town not looked up yet')}</small></span></li>`).join('')}</ul></details>`;
      })() : ''}</div>`;
    })() : `<p class="muted">${L('Tego kraju nie ma jeszcze na Twojej liście.', 'This country isn’t on your list yet.')}</p>`}
    <div class="form-actions">
      ${manual ? `<button class="btn ghost danger" data-unmark>${L('Usuń zaznaczenie', 'Unmark')}</button>` : ''}
      ${!vis ? `<button class="btn" data-mark>${icon('flag', 16)} ${L('Zaznacz jako odwiedzony', 'Mark as visited')}</button>` : ''}
      <button class="btn ghost" data-zoomto>${icon('map', 16)} ${L('Przybliż na mapie', 'Zoom in on the map')}</button>
      <button class="btn ghost" data-addcity>${icon('plus', 16)} ${L('Dodaj miasto', 'Add city')}</button></div>`);
  m.classList.add('tv-cmodal'); // szersza karta – znaczniki mieszczą się w jednym rzędzie
  // Ciekawostka o kraju (js/data/facts.js) – wczytywana dopiero przy otwarciu karty
  import('../data/facts.js').then(({ FACTS }) => { const f = FACTS[cc]; const el = m.querySelector('[data-fun]'); if (f && el) { el.innerHTML = `<b>${ico('bulb')} ${L('Ciekawostka', 'Did you know?')}</b> ${esc(L(f[0], f[1]))}`; el.hidden = false; } }).catch(() => {});
  m.addEventListener('click', async (e) => {
    const pb = e.target.closest('[data-place]'); if (pb) { placeModal(pb.dataset.place, ctx); return; }
    if (e.target.closest('[data-mark]')) {
      const mm = openModal(`<h2>${flag(cc)} ${esc(cName(cc))}</h2><form class="form"><label>${L('Kiedy pierwszy raz? (opcjonalnie)', 'When was the first time? (optional)')}<input type="date" name="first"></label>
        <div class="form-actions"><button class="btn">${L('Zaznacz', 'Mark')}</button></div></form>`);
      mm.querySelector('form').onsubmit = async (ev) => { ev.preventDefault(); await db.save('country', { cc, first: ev.target.first.value || null }, `country:${cc}`); closeModal(); ctx.rerender(); savedToast(); };
    }
    if (e.target.closest('[data-unmark]')) { if (!confirm(L('Usunąć ten kraj z odwiedzonych?', 'Remove this country from visited?'))) return; await db.remove(`country:${cc}`); closeModal(); ctx.rerender(); deletedToast(); }
    const cs = e.target.closest('[data-csort]'); if (cs) { e.preventDefault(); cs.parentElement.querySelectorAll('a').forEach((a) => a.classList.toggle('on', a === cs)); m.querySelector('[data-clist]').innerHTML = cardCities(pl, cs.dataset.csort); return; }
    const nbb = e.target.closest('[data-nb]'); if (nbb) { countryModal(nbb.dataset.nb, ctx); return; }
    if (e.target.closest('[data-addcity]')) addCity(ctx);
    if (e.target.closest('[data-zoomto]')) { closeModal(); setTimeout(() => zoomToCountry(cc), 50); }
  });
}

function markCountry(ctx) {
  const all = Object.entries(WORLD.countries).filter(([, c]) => c.un || c.pop > 1e5).sort((a, b) => cName(a[0]).localeCompare(cName(b[0]), locale()));
  const vis = visited();
  const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  const m = openModal(`<h2>${L('Zaznacz kraj', 'Mark a country')}</h2>
    <div class="form"><label>${L('Kraj', 'Country')}<input data-q placeholder="${L('zacznij pisać, np. Łotwa', 'start typing, e.g. Latvia')}" autocomplete="off"></label></div>
    <ul class="tv-list tv-pick" data-list></ul>`);
  const list = m.querySelector('[data-list]'), inp = m.querySelector('[data-q]');
  const draw = () => {
    const q = norm(inp.value.trim());
    const hits = all.filter(([cc, c]) => !q || norm(cName(cc)).includes(q) || norm(c.en).includes(q) || norm(c.pl).includes(q)).sort((a, b) => (q ? norm(cName(b[0])).startsWith(q) - norm(cName(a[0])).startsWith(q) : 0));
    list.innerHTML = hits.slice(0, 60).map(([cc]) => `<li><button type="button" data-pick="${cc}"><span class="tv-flag">${flag(cc)}</span><span class="tv-main"><b>${esc(cName(cc))}</b></span>${vis[cc] ? `<span class="tv-side muted">✓</span>` : ''}</button></li>`).join('') || `<li class="muted small">${L('Nic nie pasuje', 'No match')}</li>`;
  };
  inp.addEventListener('input', draw);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { const b = list.querySelector('[data-pick]'); if (b) countryModal(b.dataset.pick, ctx); } });
  list.addEventListener('click', (e) => { const b = e.target.closest('[data-pick]'); if (b) countryModal(b.dataset.pick, ctx); });
  draw(); setTimeout(() => inp.focus(), 50);
}

function settingsModal(ctx) {
  const c = cfg();
  const pl = places();
  const m = openModal(`<h2>${L('Ustawienia podróży', 'Travel settings')}</h2><form class="form">
    <label class="inline"${M.moduleOn('geo') ? '' : ' hidden'}><input type="checkbox" name="useGeo" ${c.useGeo === false ? '' : 'checked'}> ${L('Dodawaj kraje ze znalezionych skrytek geocachingowych', 'Add countries from geocaching finds')}</label>
    <label>${L('Kraj zamieszkania (bez daty „pierwszego razu”)', 'Home country (no “first time” date)')}<select name="homeCc"><option value="">${L(`automatycznie${autoHome(visited(), geoCountries()) ? ` (${cName(autoHome(visited(), geoCountries()))})` : ''}`, `automatic${autoHome(visited(), geoCountries()) ? ` (${cName(autoHome(visited(), geoCountries()))})` : ''}`)}</option><option value="none" ${c.homeCc === 'none' ? 'selected' : ''}>${L('– żaden –', '– none –')}</option>${Object.entries(WORLD.countries).filter(([, x]) => x.un || x.ind).sort((a, b) => cName(a[0]).localeCompare(cName(b[0]), locale())).map(([cc]) => `<option value="${cc}" ${c.homeCc === cc ? 'selected' : ''}>${esc(cName(cc))}</option>`).join('')}</select></label>
    <label>${L('Miasto domowe (do odległości)', 'Home city (for distances)')}<select name="home"><option value="">${(() => { const a = c.home ? null : homeCity(); return L(`automatycznie${a ? ` (${esc(a.name)})` : ''}`, `automatic${a ? ` (${esc(a.name)})` : ''}`); })()}</option><option value="none" ${c.homeCity === 'none' ? 'selected' : ''}>${L('– żadne –', '– none –')}</option>${pl.map((p) => `<option value="${p.id}" ${c.home && c.home.name === p.name && c.home.cc === p.cc ? 'selected' : ''}>${esc(p.name)}, ${esc(cName(p.cc))}</option>`).join('')}</select></label>
    ${pl.length ? '' : `<p class="muted small">${L('Dom wybierzesz spośród dodanych miast.', 'Pick home from the cities you add.')}</p>`}
    <div class="form-actions">${pl.some((p) => p.src === 'geo') ? `<button type="button" class="btn ghost danger" data-rm-geo>${L(`Usuń miasta ze skrytek (${pl.filter((p) => p.src === 'geo').length})`, `Remove cities from caches (${pl.filter((p) => p.src === 'geo').length})`)}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`);
  m.querySelector('[data-rm-geo]')?.addEventListener('click', async () => {
    const list = pl.filter((p) => p.src === 'geo');
    if (!confirm(L(`Usunąć ${list.length} ${plural(list.length, 'miasto dodane', 'miasta dodane', 'miast dodanych')} ze skrytek? Miasta dodane ręcznie zostają.`, `Remove ${list.length} ${list.length === 1 ? 'city' : 'cities'} added from caches? Cities you added yourself stay.`))) return;
    for (const p of list) await db.remove(p.id);
    closeModal(); ctx.rerender(); deletedToast();
  });
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const hp = pl.find((p) => p.id === e.target.home.value);
    await db.saveSettings({ ...M.settings(), travel: { ...c, useGeo: e.target.useGeo.checked, homeCc: e.target.homeCc.value || null, homeCity: e.target.home.value === 'none' ? 'none' : null, home: hp ? { name: hp.name, lat: hp.lat, lon: hp.lon, cc: hp.cc } : null } });
    closeModal(); ctx.rerender(); savedToast();
  };
}

export function mount(el, p, ctx) {
  if (!WORLD) { loadWorld().then(() => ctx.rerender()).catch(() => toast(L('Nie udało się wczytać mapy', 'Could not load the map'))); return; }
  bindMap(el);
  bindFilters(el);
  fillRegions(ctx);
  el.addEventListener('click', (e) => {
    if (e.target.closest('.tv-bar a')) { savedView = null; return; } // „Moje / Europa / Świat” = świeży widok
    const a = e.target.closest('[data-action]')?.dataset.action;
    if (a === 'add') return addCity(ctx);
    if (a === 'mark') return markCountry(ctx);
    if (a === 'settings') return settingsModal(ctx);
    if (a === 'geo-cities') return geoCitiesModal(ctx);
    const pl = e.target.closest('[data-place]'); if (pl) return placeModal(pl.dataset.place, ctx);
    const cc = e.target.closest('[data-cc], [data-country]'); if (cc) return countryModal(cc.dataset.cc || cc.dataset.country, ctx);
  });
}

// ---------- Miasta ze skrytek geocachingowych ----------
// Dla skrytki pytamy OpenStreetMap, w jakiej miejscowości leży. Odpowiedź zawiera też obszar
// (prostokąt) tej miejscowości – każda kolejna skrytka, która w nim leży, dostaje tę samą
// miejscowość bez pytania. Pytamy więc tylko o skrytki spoza znanych obszarów, a każda skrytka
// trafia do miejscowości, w której naprawdę leży. Nazwy po polsku/angielsku/francusku (bez pisma
// arabskiego czy greckiego), poziom miejscowości zamiast gminy. Limit usługi: 1 zapytanie na sekundę.
// Znane obszary zapamiętujemy (dpd.revgeo3), więc przerwany import można dokończyć.
const RG_KEY = 'dpd.revgeo3';
const RG_VER = 3;
const rgList = () => { try { return JSON.parse(localStorage.getItem(RG_KEY)) || []; } catch { return []; } };
// „Gmina Bojanowo”, „Municipal Unit of X”, „Δημοτική Ενότητα X” → „Bojanowo”, „X”
const ADMIN_PREFIX = /^(gmina|miasto|powiat|municipality of|municipal unit of|municipality|δημοτική ενότητα|δήμος|dimotiki enotita|dimos|comune di|commune de|landkreis|kreis|okres|obec|mestská časť|městská část|rajon|raion|district of)\s+/i;
const cleanName = (s) => String(s || '').replace(ADMIN_PREFIX, '').replace(/\s+(municipality|municipal unit|district|county|gmina|commune)$/i, '').trim();
// Najpierw poziom miejscowości; gdy w tym punkcie żadnej nie ma (skrytka na molo, wyspie, nad wodą),
// pytamy o najbliższy obiekt (np. samo molo ma adres „Batumi”), a na końcu o szerszy obszar.
async function reverse(lat, lon) {
  let last = null;
  for (const zoom of ['13', '18', '10']) {
    last = await reverseAt(lat, lon, zoom);
    if (!last.none) return last;
    await new Promise((res) => setTimeout(res, 1150)); // limit usługi
  }
  return { ...last, z: 3 }; // sprawdzone wszystkimi sposobami
}
// Region kraju: województwo, stan itp.; małe kraje (Malta, Łotwa) mają tylko poziom gminy
const regionOf = (a, name) => { const r = String(a.state || a.region || a.county || a.state_district || (['MT', 'LV'].includes((a.country_code || '').toUpperCase()) && a.municipality) || ''); const t = MT_REG[r] ? r : cleanName(r); return t === name ? '' : t; };
// Miasta zapisane bez regionu (starsze importy) uzupełniamy po cichu, po jednym zapytaniu na sekundę; sprawdzone zapamiętujemy, więc każde miasto pytane jest raz
let filling = false;
async function fillRegions(ctx) {
  if (filling || !navigator.onLine) return;
  const KEY = 'dpd.noregion', seen = new Set((() => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } })());
  const todo = places().filter((p) => !p.region && p.cc && Number.isFinite(p.lat) && Number.isFinite(p.lon) && !seen.has(p.id));
  if (!todo.length) return;
  filling = true; let n = 0;
  try {
    for (const p of todo) {
      if (!location.hash.startsWith('#/podroze')) break; // dokończymy następnym razem
      const u = new URLSearchParams({ lat: p.lat, lon: p.lon, format: 'jsonv2', zoom: '13', addressdetails: '1', 'accept-language': isPL() ? 'pl,en' : 'en' });
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?${u}`); if (!r.ok) break;
      const a = (await r.json()).address || {}, reg = (a.country_code || '').toUpperCase() === p.cc ? regionOf(a, p.name) : '';
      const cur = db.get(p.id)?.data;
      if (reg && cur && !cur.region) { await db.saveMany([{ kind: 'place', id: p.id, data: { ...cur, region: reg } }]); n++; } else { seen.add(p.id); localStorage.setItem(KEY, JSON.stringify([...seen])); }
      await new Promise((res) => setTimeout(res, 1150));
    }
  } catch { /* bez sieci: następnym razem */ }
  filling = false;
  if (n && location.hash.startsWith('#/podroze') && !document.querySelector('.modal')) ctx.rerender();
}
async function reverseAt(lat, lon, zoom) {
  const u = new URLSearchParams({ lat, lon, format: 'jsonv2', zoom, addressdetails: '1', 'accept-language': [placeLang(), isPL() ? 'pl' : 'en', 'en', 'fr'].join(',') });
  for (let attempt = 0; attempt < 4; attempt++) {
    let r;
    try { r = await fetch(`https://nominatim.openstreetmap.org/reverse?${u}`); } catch { await new Promise((res) => setTimeout(res, 5000)); continue; }
    // za szybko albo chwilowa awaria – czekamy i próbujemy jeszcze raz
    if (r.status === 429 || r.status >= 500) { await new Promise((res) => setTimeout(res, 15000 * (attempt + 1))); continue; }
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    const a = j.address || {};
    const name = cleanName(a.city || a.town || a.village || a.hamlet || a.municipality || a.suburb || a.county || '');
    // obszar: z odpowiedzi (miejscowość/dzielnica), ale nie mniejszy niż ~1 km wokół skrytki
    let b = (j.boundingbox || []).map(Number);
    if (b.length !== 4 || b.some((x) => !Number.isFinite(x))) b = [lat - 0.005, lat + 0.005, lon - 0.007, lon + 0.007];
    b = [Math.min(b[0], lat - 0.004), Math.max(b[1], lat + 0.004), Math.min(b[2], lon - 0.006), Math.max(b[3], lon + 0.006)];
    return name ? { n: name, cc: (a.country_code || '').toUpperCase(), r: regionOf(a, name), b } : { none: true, b };
  }
  throw new Error('busy');
}
// Skrytka → znany obszar (najmniejszy, który ją zawiera)
function areaFor(list, lat, lon) {
  let best = null, bestA = Infinity;
  for (const x of list) {
    const [s, n, w, e] = x.b;
    if (lat >= s && lat <= n && lon >= w && lon <= e) { const a = (n - s) * (e - w); if (a < bestA) { best = x; bestA = a; } }
  }
  return best;
}
const geoPoints = () => realFinds().filter((f) => Number.isFinite(f.lat) && Number.isFinite(f.lon) && f.date);
// Przypisanie skrytek do miejscowości (też do podglądu w karcie kraju)
function assignFinds(list = rgList()) {
  const named = list.filter((x) => !x.none && x.cc);
  return geoPoints().map((f) => {
    let a = areaFor(list, f.lat, f.lon);
    // brak miejscowości w tym punkcie (np. woda) → najbliższa znana miejscowość w tym kraju, do 20 km
    if (a?.none) {
      const cc = ccFromName(f.country);
      const near = named.filter((x) => !cc || x.cc === cc).map((x) => ({ x, d: km({ lat: (x.b[0] + x.b[1]) / 2, lon: (x.b[2] + x.b[3]) / 2 }, f) })).sort((p, q) => p.d - q.d)[0];
      if (near && near.d < 20) a = near.x;
    }
    // ręczna poprawka miasta (ołówek w karcie miasta) – działa też po ponownym imporcie
    const fx = a && !a.none && a.n && renames()[rnKey(a.n, a.cc)];
    if (fx) a = { ...a, n: fx.n, cc: fx.cc, r: fx.r };
    // miejsce dnia poprawione we Wspominkach
    const df = a && !a.none && a.n && cfg().dayFix?.[f.date]?.[rnKey(a.n, a.cc)];
    if (df) a = { ...a, n: df.n, cc: df.cc, r: df.r };
    return { f, a };
  });
}
const rnKey = (n, cc) => `${String(n).toLowerCase()}|${cc}`;
const renames = () => cfg().rename || {};
async function applyGeoCities() {
  const byCity = {};
  for (const { f, a } of assignFinds()) {
    if (!a || a.none || !a.cc) continue;
    const k = `${a.n.toLowerCase()}|${a.cc}`;
    const o = (byCity[k] ||= { name: a.n, cc: a.cc, region: a.r, lat: 0, lon: 0, k: 0, visits: new Set() });
    o.lat += f.lat; o.lon += f.lon; o.k++; o.visits.add(f.date);
  }
  // co nie pochodzi ze skrytek, przechodzi do nowej listy: daty dodane ręcznie, miejsca dnia z Wspominek, dni bez żadnej skrytki i notatka
  const findDays = new Set(geoPoints().map((f) => f.date));
  for (const p of places().filter((x) => x.src === 'geo')) {
    const keep = p.visits.filter((d) => !findDays.has(d) || p.own?.includes(d) || inPlace(d, p.name)); if (!keep.length && !p.note) continue;
    const o = (byCity[`${p.name.toLowerCase()}|${p.cc}`] ||= { name: p.name, cc: p.cc, region: p.region, lat: p.lat, lon: p.lon, k: 1, visits: new Set() });
    keep.forEach((d) => o.visits.add(d)); o.own = [...new Set([...(o.own || []), ...(p.own || [])])]; o.note = [o.note, p.note].filter(Boolean).join('\n');
  }
  // poprzednie miasta ze skrytek zastępujemy nowymi (ręcznie dodane zostają i dostają tylko nowe daty)
  const oldReg = {}; for (const p of db.list('place')) if (p.data.region) oldReg[p.id] = p.data.region; // region uzupełniony później nie ginie przy ponownym imporcie
  for (const p of places().filter((x) => x.src === 'geo')) await db.remove(p.id);
  const manual = places();
  const items = [];
  let added = 0, updated = 0;
  for (const c of Object.values(byCity)) {
    const city = { ...c, lat: c.lat / c.k, lon: c.lon / c.k }; // punkt na mapie: średnia położenia Twoich skrytek
    const same = manual.find((p) => p.cc === city.cc && (p.name.toLowerCase() === city.name.toLowerCase() || km(p, city) < 3));
    if (same) {
      const visits = [...new Set([...same.visits, ...city.visits])].sort();
      const own = [...new Set([...(same.own || []), ...(city.own || [])])].sort(), note = [same.note, city.note].filter(Boolean).join('\n');
      if (visits.length !== same.visits.length || city.note) { items.push({ kind: 'place', id: same.id, data: { ...db.get(same.id).data, visits, note, ...(own.length ? { own } : {}) } }); updated++; }
    } else {
      items.push({ kind: 'place', id: `place:g-${city.cc}-${city.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`, data: { name: city.name, cc: city.cc, lat: city.lat, lon: city.lon, region: city.region || oldReg[`place:g-${city.cc}-${city.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`] || '', visits: [...city.visits].sort(), note: city.note || '', ...(city.own?.length ? { own: city.own.sort() } : {}), src: 'geo', v: RG_VER } });
      added++;
    }
  }
  for (let i = 0; i < items.length; i += 300) await db.saveMany(items.slice(i, i + 300));
  return { added, updated };
}
// Czy są miasta ze starszej wersji importu – wtedy proponujemy poprawkę
const oldGeoImport = () => places().some((p) => p.src === 'geo' && p.v !== RG_VER)
  || (places().some((p) => p.src === 'geo') && rgList().some((x) => x.none && x.z !== 3)); // skrytki „na wodzie” do ponownego sprawdzenia
function geoCitiesModal(ctx) {
  const pts = geoPoints();
  const uncovered = () => { const list = rgList().filter((x) => !x.none || x.z === 3); return pts.filter((f) => !areaFor(list, f.lat, f.lon)); };
  const left0 = uncovered().length;
  const m = openModal(`<h2>${L('Miasta ze skrytek', 'Cities from caches')}</h2>
    <p class="muted small">${L(`Dla <b>${pts.length}</b> skrytek (bez locationless) zostaną ustalone miejscowości i dodane z datami znalezień (OpenStreetMap, 1 zapytanie/s).`, `For <b>${pts.length}</b> caches (without locationless) the towns are looked up and added with your find dates (OpenStreetMap, 1 request/s).`)}
      ${left0 ? L(` Nie zamykaj okna; przerwany import wznowi się.`, ` Keep this window open; a stopped import resumes next time.`) : L(' Wszystko już sprawdzone – zapis zajmie chwilę.', ' Everything is looked up already – saving takes a moment.')}</p>
    <div class="tv-progress" hidden>${progressBar(0)}<span class="muted small" data-st></span></div>
    <p class="muted small">${L('Do OpenStreetMap trafiają tylko współrzędne skrytek. Miasta dodane wcześniej ze skrytek zostaną zastąpione nowymi; dodane ręcznie zostają.', 'Only cache coordinates are sent to OpenStreetMap. Cities added from caches before are replaced; ones you added yourself stay.')}</p>
    <div class="form-actions"><button class="btn" data-go>${L('Zacznij', 'Start')}</button></div>`);
  m.querySelector('[data-go]').onclick = async (e) => {
    e.target.disabled = true;
    const prog = m.querySelector('.tv-progress'), st = m.querySelector('[data-st]'), bar = prog.querySelector('.pbar span');
    prog.hidden = false;
    // „nic tu nie ma” ze starszej wersji (sprawdzone tylko jednym sposobem) – sprawdzamy jeszcze raz
    const list = rgList().filter((x) => !x.none || x.z === 3);
    let asked = 0, failed = 0;
    const skip = new Set(); // skrytki, przy których zapytanie się nie udało (w tej sesji)
    // po kolei: skrytka spoza znanych obszarów → zapytanie → jej obszar obejmuje kolejne skrytki
    for (;;) {
      if (!document.body.contains(m)) return; // zamknięte – dokończymy następnym razem
      const next = pts.find((f) => !areaFor(list, f.lat, f.lon) && !skip.has(f.gc));
      if (!next) break;
      try { list.push(await reverse(next.lat, next.lon)); } catch { failed++; skip.add(next.gc); if (failed >= 10) break; }
      asked++;
      try { localStorage.setItem(RG_KEY, JSON.stringify(list)); } catch { /* brak miejsca */ }
      const left = pts.filter((f) => !areaFor(list, f.lat, f.lon)).length;
      st.textContent = `${L('zapytań', 'requests')}: ${asked} · ${L('zostało skrytek', 'caches left')}: ${left}${list.at(-1)?.n ? ` · ${list.at(-1).n}` : ''}${failed ? L(` · nieudane: ${failed}`, ` · failed: ${failed}`) : ''}`;
      if (bar) bar.style.width = `${Math.round(((left0 - left) / Math.max(1, left0)) * 100)}%`;
      await new Promise((r) => setTimeout(r, 1150));
    }
    const { added, updated } = await applyGeoCities();
    const left = uncovered().length;
    closeModal(); ctx.rerender();
    toast(left ? L(`Dodano ${added} ${plural(added, 'miasto', 'miasta', 'miast')}. ${left} ${plural(left, 'skrytki', 'skrytek', 'skrytek')} nie udało się sprawdzić – uruchom import jeszcze raz za kilka minut.`, `Added ${added} ${added === 1 ? 'city' : 'cities'}. ${left} ${left === 1 ? 'cache' : 'caches'} couldn’t be looked up – run the import again in a few minutes.`)
      : L(`Dodano ${added} ${plural(added, 'miasto', 'miasta', 'miast')}${updated ? `, zaktualizowano ${updated}` : ''}`, `Added ${added} ${added === 1 ? 'city' : 'cities'}${updated ? `, updated ${updated}` : ''}`), 8000);
  };
}

// Miasto domowe: ustawione w ustawieniach albo (domyślnie) najczęściej odwiedzane miasto w kraju zamieszkania
function homeCity() {
  const c = cfg();
  if (c.home) return c.home;
  if (c.homeCity === 'none') return null;
  const cc = Object.values(visited()).find((v) => v.home)?.cc;
  if (!cc) return null;
  const best = places().filter((p) => p.cc === cc).sort((a, b) => b.visits.length - a.visits.length)[0];
  return best && best.visits.length >= 5 ? { name: best.name, lat: best.lat, lon: best.lon, cc: best.cc, auto: true } : null;
}

// Lista miast w karcie kraju – z własnym sortowaniem (najczęściej / ostatnio / A–Z)
// Kafelki miast (karta kraju i grupy na liście miast): nazwa, region, ostatnia wizyta, liczba pobytów, dom
function cardCities(pl, sort, lastFn) {
  const last = lastFn || ((p) => p.visits.at(-1) || '');
  const home = homeCity();
  const isHome = (p) => home && home.cc === p.cc && home.name === p.name;
  const st = stayDays(), cmp = { most: (a, b) => st(b).length - st(a).length || a.name.localeCompare(b.name, locale()), recent: (a, b) => last(b).localeCompare(last(a)), az: (a, b) => a.name.localeCompare(b.name, locale()) }[sort] || (() => 0);
  return [...pl].sort(cmp).map((p) => `<li><button class="tv-ctile${isHome(p) ? ' home' : ''}" data-place="${p.id}"><b>${isHome(p) ? `${ico('home')} ` : ''}${esc(p.name)}</b>${p.region ? `<small class="muted">${esc(regionName(p.region))}</small>` : ''}
    <span class="tv-cmeta"><span>${isHome(p) ? L('dom', 'home') : p.visits.length ? fmtDate(last(p) || p.visits.at(-1)) : L('bez daty', 'no date')}</span>${!isHome(p) && st(p).length > 1 ? `<span class="tv-badge" title="${L('pobyty', 'stays')}">${st(p).length}×</span>` : ''}</span></button></li>`).join('');
}

// Domyślny układ miast w kraju: przy wielu miastach – według regionów (województw itp.)
const gSort = (cc, n) => FL.gsort[cc] || (n > 8 ? 'region' : FL.cs);
const regionName = (s) => { const t = String(s || '').replace(/^(województwo|region|gubernatorstwo|prowincja|province of|state of|autonomous republic of|republic of)\s+/i, '').trim(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const OTHER = () => L('Pozostałe', 'Other');
function groupList(pl, sort, last) {
  if (sort !== 'region' || !pl.some((p) => p.region)) return `<ul class="tv-ctiles">${cardCities(pl, sort, last)}</ul>`;
  const by = {};
  for (const p of pl) (by[regionName(p.region) || OTHER()] ||= []).push(p);
  const home = homeCity();
  const homeReg = home ? regionName(places().find((p) => p.name === home.name && p.cc === home.cc)?.region) : '';
  const order = Object.keys(by).sort((a, b) => (b === homeReg) - (a === homeReg) || (a === OTHER()) - (b === OTHER()) || by[b].length - by[a].length || a.localeCompare(b, locale()));
  return order.map((r) => `<section class="tv-region"><h5>${esc(r)}<span>${by[r].length}</span></h5><ul class="tv-ctiles">${cardCities(by[r], 'most', last)}</ul></section>`).join('');
}

const monthTitle = (ym, withYear) => { const s = parseISO(`${ym}-01`).toLocaleDateString(locale(), { month: 'long' }); return `${s[0].toUpperCase()}${s.slice(1)}${withYear ? ` ${ym.slice(0, 4)}` : ''}`; };
// Oś dni pobytu w mieście: co aplikacja wie o każdym dniu (skrytki w tym mieście, sport, dania,
// zdanie dnia, klatka z Sekund). Wpisy poza skrytkami nie mają miejsca – to „ten dzień”.
function dayTimeline(days, caches, stays) {
  const by = (kind) => { const m = {}; for (const r of db.list(kind)) (m[r.data.date] ||= []).push(r.data); return m; };
  const runs = by('run'), rides = by('ride'), acts = by('act'), meals = by('meal'), magic = by('magic');
  const cacheBy = {}; for (const c of caches) (cacheBy[c.date] ||= []).push(c);
  const months = days.length > 6; let mon = ''; // przy dłuższej liście nagłówki miesięcy
  return days.map((d) => {
    const head = months && d.slice(0, 7) !== mon ? `<h5 class="tv-month">${monthTitle(mon = d.slice(0, 7), days[0].slice(0, 4) !== days.at(-1).slice(0, 4))}</h5>` : '';
    const day = db.getDay(d);
    const chips = [
      cacheBy[d] ? `<span class="tv-dchip geo">${ico('compass')} ${cacheBy[d].length} ${plural(cacheBy[d].length, 'skrytka', 'skrytki', 'skrytek', ['cache', 'caches'])}</span>` : '',
      ...(runs[d] || []).map((x) => `<span class="tv-dchip">${ico('run')} ${fmtNum(Number(x.km) || 0, 1)} km</span>`),
      ...(rides[d] || []).map((x) => `<span class="tv-dchip">${ico('bike')} ${fmtNum(Number(x.km) || 0, 1)} km</span>`),
      ...(acts[d] || []).map((x) => `<span class="tv-dchip">${ico('act')} ${esc(x.name || x.sport || L('aktywność', 'activity'))}${x.sec ? ` · ${fmtMinutes(Math.round(x.sec / 60))}` : ''}</span>`),
      ...(meals[d] || []).map((x) => `<span class="tv-dchip">${ico('cook')} ${esc(x.name || '')}</span>`),
      (magic[d] || []).length ? `<span class="tv-dchip">${ico('magic')} ${fmtMinutes((magic[d] || []).reduce((s, x) => s + (Number(x.minutes) || 0), 0))}</span>` : '',
    ].filter(Boolean).join('');
    const note = day.note ? `<p class="tv-dnote">${L('„', '“')}${esc(day.note)}”</p>` : '';
    const frame = db.get(`frame:${d}`)?.data;
    return `${head}<div class="tv-day">${frame?.path ? `<img class="tv-dframe" data-blob="${esc(frame.path)}" data-zoomimg alt="" title="${L('Powiększ', 'Enlarge')}">` : ''}<div class="tv-dbody"><b>${fmtDate(d)}${stays.includes(d) ? '' : ` <span class="tv-dchip">${L('Wspominki', 'Memories')}</span>`}</b>${chips ? `<div class="tv-dchips">${chips}</div>` : ''}${note}${!chips && !note ? `<span class="muted small">${L('brak innych wpisów z tego dnia', 'no other entries that day')}</span>` : ''}</div></div>`;
  }).join('');
}
