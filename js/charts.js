// Wykresy w czystym SVG – bez bibliotek, skalują się do szerokości kontenera.

import { esc, addDays, parseISO, dowMon, MONTHS_SHORT, DOW_SHORT, iso, fmtDate } from './util.js';

const W = 640;

export function donut(pct, { size = 120, stroke = 12, color = 'var(--accent)', label = '', sub = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, Number(pct) || 0));
  return `<svg class="donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="${Math.round(p * 100)}%">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--track)" stroke-width="${stroke}"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${(c * p).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="${sub ? '47%' : '53%'}" text-anchor="middle" dominant-baseline="middle" class="donut-num">${esc(label || Math.round(p * 100) + '%')}</text>
    ${sub ? `<text x="50%" y="66%" text-anchor="middle" class="donut-sub">${esc(sub)}</text>` : ''}
  </svg>`;
}

// series: [{values:[number|null], color, area?:bool, label}], labels: [string]
// tips: [tekst podpowiedzi dla punktu i] – po najechaniu na punkt (globalny tooltip z ui.js, atrybut data-tip)
// Brak wartości (null, puste, NaN) = przerwa w linii, nigdy „NaN” w rysunku
const has = (v) => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
// yStep: linie siatki co yStep (podpis co yLabelEvery-tą); bez niego 3 linie: dół, środek, góra
export function lineChart({ series, labels = [], height = 160, yMin = 0, yMax = null, yFmt = (v) => v, showDots = false, labelEvery = 5, tips = null, yStep = null, yLabelEvery = 1 }) {
  const all = series.flatMap((s) => s.values).filter(has).map(Number);
  const max = yMax ?? niceMax(Math.max(1, ...all));
  const pad = { l: 8, r: 8, t: 18, b: 22 };
  const n = Math.max(1, ...series.map((s) => s.values.length));
  const iw = W - pad.l - pad.r, ih = height - pad.t - pad.b;
  const x = (i) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v) => pad.t + ih - ((v - yMin) / (max - yMin || 1)) * ih;
  let html = '';
  let out = `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="height:${height}px">`;
  const nT = yStep ? Math.round((max - yMin) / yStep) : 2;
  for (let k = 0; k <= nT; k++) {
    const v = yStep ? yMin + k * yStep : yMin + ((max - yMin) * k) / 2;
    out += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" class="grid"/>`;
    if (k % yLabelEvery === 0) html += lbl(0, y(v) - 8, yFmt(v), 'start');
  }
  const last = labels.length - 1;
  labels.forEach((l, i) => { if (l && (i === last || (i % labelEvery === 0 && last - i >= labelEvery / 2))) html += lbl(x(i), height - 9, l, 'middle'); });
  for (const s of series) {
    const segs = []; let cur = [];
    s.values.forEach((v, i) => { if (!has(v)) { if (cur.length) segs.push(cur); cur = []; } else cur.push([x(i), y(Number(v))]); });
    if (cur.length) segs.push(cur);
    for (const seg of segs) {
      const d = seg.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join('');
      if (s.area && seg.length > 1) out += `<path d="${d}L${seg[seg.length - 1][0]},${y(yMin)}L${seg[0][0]},${y(yMin)}Z" fill="${s.color}" opacity=".14"/>`;
      if (!s.dotsOnly) out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.dash ? 1.5 : 2.5}" ${s.dash ? 'stroke-dasharray="5 5"' : ''} stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`;
      if (!s.dash && (s.dotsOnly || (showDots && s.dots !== false) || seg.length === 1)) seg.forEach((p) => { out += `<path d="M${p[0]},${p[1]}h0" stroke="${s.color}" stroke-width="7" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`; });
    }
  }
  // Niewidoczne, większe pola pod punktami – łatwiej najechać myszką / palcem
  if (tips) series[0].values.forEach((v, i) => { if (has(v) && tips[i]) out += `<path class="hit" d="M${x(i)},${y(v)}h0" stroke="rgba(0,0,0,0)" stroke-width="18" stroke-linecap="round" vector-effect="non-scaling-stroke" data-tip="${esc(tips[i])}"/>`; });
  return `<div class="chart-wrap" style="height:${height}px">${out}</svg>${html}</div>`;
}

const niceMax = (v) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= v) || v; };

// Napisy jako HTML nad SVG – nie rozciągają się razem z wykresem.
const lbl = (x, y, text, anchor = 'middle', cls = '') =>
  `<span class="clbl ${anchor} ${cls}" style="left:${((x / W) * 100).toFixed(2)}%;top:${y.toFixed(1)}px">${esc(text)}</span>`;

// tips: [tekst podpowiedzi dla słupka i] (domyślnie etykieta + wartość)
export function barChart({ values, labels = [], height = 150, color = 'var(--accent)', fmt = (v) => (document.documentElement.lang === 'pl' ? String(v).replace('.', ',') : v), highlightLast = false, labelEvery = 1, tips = null, denseVals = false }) { // denseVals: na telefonie wartości tylko po dotknięciu słupka
  const max = Math.max(1, ...values.map((v) => v || 0));
  const pad = { l: 6, r: 6, t: 18, b: 22 };
  const n = values.length, iw = W - pad.l - pad.r, ih = height - pad.t - pad.b;
  const bw = iw / n;
  let html = '';
  let out = `<svg class="chart" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" style="height:${height}px">`;
  values.forEach((v, i) => {
    const h = ((v || 0) / max) * ih;
    const x = pad.l + i * bw + bw * 0.15;
    const op = highlightLast && i !== n - 1 ? 0.55 : 1;
    out += `<rect x="${x}" y="${pad.t + ih - h}" width="${bw * 0.7}" height="${Math.max(h, v ? 2 : 0)}" rx="3" fill="${typeof color === 'function' ? color(v, i) : color}" opacity="${op}"/>`; // color może być funkcją (v, i) – np. skala gorzej→lepiej
    // cała kolumna reaguje na najechanie (też gdy słupek jest pusty)
    out += `<rect class="hit" x="${pad.l + i * bw}" y="${pad.t}" width="${bw}" height="${ih}" fill="rgba(0,0,0,0)" data-tip="${esc(tips?.[i] ?? `${labels[i] || ''}: ${fmt(v || 0)}`)}"/>`;
    if (v && n <= 16) html += lbl(x + bw * 0.35, pad.t + ih - h - 9, fmt(v), 'middle', denseVals ? 'val dense' : 'val');
    if (labels[i] && i % labelEvery === 0) html += lbl(x + bw * 0.35, height - 9, labels[i], 'middle');
  });
  return `<div class="chart-wrap" style="height:${height}px">${out}</svg>${html}</div>`;
}

// Mapa roku jak na GitHubie: kolumny = tygodnie, wiersze = pn..nd.
// valueFn(date) -> null (brak) | 0..1 ; colorFn(v) -> kolor
// titleFn(date, v) -> tekst podpowiedzi po najechaniu (domyślnie data i %)
// colorFn(v): własny kolor komórki (pełne krycie) zamiast jednego koloru z przezroczystością
export function yearHeatmap(year, valueFn, { color = 'var(--accent)', onClickAttr = null, titleFn = null, colorFn = null } = {}) {
  const first = iso(new Date(year, 0, 1));
  const start = addDays(first, -dowMon(parseISO(first)));
  const cell = 12, gap = 3, step = cell + gap, top = 22, left = 22;
  const t = iso(new Date());
  // Cały rok (komputer) + dwie połówki (telefon, CSS pokazuje jedną z wersji) – bez przewijania w bok
  const svg = (w0, w1, cls) => {
  const weeks = w1 - w0;
  let out = `<svg class="heat ${cls}" viewBox="0 0 ${left + weeks * step} ${top + 7 * step}" role="img" aria-label="${year}">`;
  [DOW_SHORT[0], '', DOW_SHORT[2], '', DOW_SHORT[4], '', DOW_SHORT[6]].forEach((l, i) => { if (l) out += `<text x="0" y="${top + i * step + 10}" class="axis">${l}</text>`; });
  let lastMonth = -1;
  for (let ww = w0; ww < w1; ww++) {
    const w = ww - w0;
    // w drugiej połówce pierwszy tydzień nie dostaje etykiety miesiąca, jeśli zaraz zaczyna się następny
    if (ww === w0 && w0 > 0 && parseISO(addDays(start, (ww + 1) * 7)).getMonth() !== parseISO(addDays(start, ww * 7)).getMonth()) lastMonth = parseISO(addDays(start, ww * 7)).getMonth();
    for (let d = 0; d < 7; d++) {
      const date = addDays(start, ww * 7 + d);
      const dt = parseISO(date);
      if (dt.getFullYear() !== year) continue;
      if (dt.getMonth() !== lastMonth && d === 0 || (dt.getDate() === 1 && dt.getMonth() !== lastMonth)) {
        if (dt.getMonth() !== lastMonth) { out += `<text x="${left + w * step}" y="13" class="axis">${MONTHS_SHORT[dt.getMonth()]}</text>`; lastMonth = dt.getMonth(); }
      }
      const v = date > t ? null : valueFn(date);
      const fill = v === null || v === undefined || v === 0 ? '' : colorFn ? `style="fill:${colorFn(v)}"` : `style="fill:${color};fill-opacity:${(0.3 + 0.7 * v).toFixed(2)}"`;
      const cls = `hc${date > t ? ' future' : ''}${date === t ? ' today' : ''}${fill ? ' on' : ''}`;
      out += `<rect x="${left + w * step}" y="${top + d * step}" width="${cell}" height="${cell}" rx="3" class="${cls}" ${fill} ${onClickAttr ? `data-action="${onClickAttr}" data-date="${date}"` : ''} data-tip="${esc(titleFn ? titleFn(date, v) : fmtDate(date) + (v !== null && v !== undefined ? ' · ' + Math.round(v * 100) + '%' : ''))}"></rect>`;
    }
  }
  return out + '</svg>';
  };
  return svg(0, 54, 'heat-full') + svg(0, 27, 'heat-half') + svg(27, 54, 'heat-half');
}

// Ocena 0–5 co pół gwiazdki. W trybie interaktywnym kliknięcie w lewą połowę gwiazdki daje .5
export const starCls = (i, n) => (n >= i ? ' on' : n >= i - 0.5 ? ' half' : '');
export function stars(n, { interactive = false, name = 'rating', showNum = false } = {}) {
  n = Math.round((Number(n) || 0) * 2) / 2;
  let s = `<span class="stars${interactive ? ' interactive' : ''}"${!interactive && n ? ` title="${(document.documentElement.lang === 'pl' ? String(n).replace('.', ',') : String(n))} / 5"` : ''}>`;
  for (let i = 1; i <= 5; i++) {
    s += interactive
      ? `<button type="button" class="star${starCls(i, n)}" data-action="set-stars" data-name="${name}" data-value="${i}" aria-label="${i} / 5">★</button>`
      : `<span class="star${starCls(i, n)}">★</span>`;
  }
  if (interactive || showNum) s += `<span class="stars-num" data-stars-num="${name}">${n ? (document.documentElement.lang === 'pl' ? String(n).replace('.', ',') : String(n)) : ''}</span>`;
  return s + '</span>';
}

export function progressBar(p, color = 'var(--accent)') {
  return `<span class="pbar"><span style="width:${Math.round(Math.max(0, Math.min(1, Number(p) || 0)) * 100)}%;background:${color}"></span></span>`;
}
