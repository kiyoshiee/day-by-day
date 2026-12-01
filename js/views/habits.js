// Widok "Nawyki": siatka miesiąca, wykresy, mapa roku.

import * as db from '../db.js';
import * as M from '../model.js';
import { lineChart, barChart, yearHeatmap, progressBar } from '../charts.js';
import { icon } from '../ui.js';
import { today, iso, addDays, daysInMonth, parseISO, dowMon, MONTHS, MONTHS_SHORT, DOW_SHORT, esc, cap, fmtNum, sum, fmtMinutes } from '../util.js';
import { L, plural } from '../i18n.js';

const tabs = (view, m, y) => `<div class="seg">
  <a href="#/nawyki?v=miesiac&m=${m}" class="${view === 'miesiac' ? 'on' : ''}">${L('Miesiąc', 'Month')}</a>
  <a href="#/nawyki?v=rok&y=${y}" class="${view === 'rok' ? 'on' : ''}">${L('Rok', 'Year')}</a></div>`;

const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return iso(d).slice(0, 7); };

function totalFor(h, dates, idx) {
  const vals = dates.map((d) => M.habitValue(h, d, idx)).filter((v) => v !== null && v !== '' && typeof v !== 'boolean'); // ptaszek bez liczby nie wchodzi do sum
  if (h.type === 'check' || !vals.some((v) => Number(v) >= 0.001)) return null; // brak prawdziwych liczb = bez sumy
  if (h.type === 'auto' && h.source === 'meal') return `${sum(vals)} ${plural(sum(vals), 'danie', 'dania', 'dań', ['meal', 'meals'])}`;
  if (h.type === 'auto' && h.source === 'run') return `${fmtNum(sum(vals))} km`;
  if (h.unit === 'min') return fmtMinutes(h.type === 'limit' ? sum(vals) / (vals.length || 1) : sum(vals)) + (h.type === 'limit' ? L(' / dzień', ' / day') : '');
  if (h.unit === 'h') return `${fmtNum(sum(vals) / (vals.length || 1))} ${L('h / noc', 'h / night')}`;
  return `${fmtNum(sum(vals), 0)} ${h.unit || ''}`;
}

function habitRate(h, all, idx) {
  const dates = all.filter((d) => M.started(h, d, idx)); // tylko dni od pierwszego wpisu nawyku
  const done = dates.filter((d) => M.isDone(h, M.habitValue(h, d, idx))).length;
  if (!h.perWeek) return { done, rate: dates.length ? done / dates.length : 0 };
  const weeks = Math.max(1, dates.length / 7);
  return { done, rate: Math.min(1, done / (h.perWeek * weeks)) };
}

function monthView(m) {
  const [y, mo] = m.split('-').map(Number);
  const n = daysInMonth(y, mo - 1);
  const t = today();
  const days = [...Array(n)].map((_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const past = days.filter((d) => d <= t);
  const idx = M.buildIndex();
  const habits = M.activeHabits();

  // Tydzień zaczyna się w poniedziałek: przed każdym poniedziałkiem (poza 1. kolumną) jest odstęp.
  const wk = (d, i) => (i > 0 && dowMon(parseISO(d)) === 0 ? ' wk' : '');
  const head = days.map((d, i) => { const dw = dowMon(parseISO(d)); return `<th class="dc${dw >= 5 ? ' we' : ''}${d === t ? ' today' : ''}${wk(d, i)}">${Number(d.slice(8))}<small>${DOW_SHORT[dw]}</small></th>`; }).join('');
  const rows = habits.map((h) => {
    const cells = days.map((d, i) => {
      if (d > t) return `<td class="${wk(d, i)}"><span class="cell future"></span></td>`;
      const v = M.habitValue(h, d, idx);
      const lv = M.level(h, v);
      const title = `${h.name} · ${d}${v !== null && v !== '' ? ' · ' + M.displayValue(h, v) : ''}`;
      return `<td class="${wk(d, i)}"><button class="cell${lv ? ' on' : ''}${d === t ? ' today' : ''}" style="--o:${lv}" data-action="cell" data-h="${h.id}" data-d="${d}" title="${esc(title)}"></button></td>`;
    }).join('');
    const r = habitRate(h, past, idx);
    return `<tr style="--c:${h.color}"><th class="hn"><span class="dot"></span>${esc(h.name)}</th>${cells}<td class="pc">${!M.hasEntries(h, idx) ? '–' : h.perWeek ? `${r.done}×` : Math.round(r.rate * 100) + '%'}</td></tr>`;
  }).join('');
  const dayPcts = days.map((d) => (d > t ? null : M.dayScore(d, idx, habits).pct));
  const sumRow = `<tr class="sumrow"><th class="hn">${L('Dzień', 'Day')}</th>${dayPcts.map((p, i) => `<td class="${wk(days[i], i)}">${p === null ? '' : Math.round(p * 100)}</td>`).join('')}<td></td></tr>`;

  const avg = past.length ? sum(dayPcts.filter((p) => p !== null)) / past.length : 0;
  const rates = habits.map((h) => ({ h, ...habitRate(h, past, idx) })).sort((a, b) => b.rate - a.rate);
  const top = rates[0]?.rate > 0 ? rates[0] : null; // „najmocniejszy” tylko, gdy coś jest zrobione
  const streakTop = habits.filter((h) => !h.perWeek).map((h) => ({ h, ...M.streaks(h, idx, days[0], past[past.length - 1] || days[0]) })).sort((a, b) => b.best - a.best)[0];

  const moods = days.map((d) => (d > t ? null : db.getDay(d).mood ?? null));
  const energy = days.map((d) => (d > t ? null : db.getDay(d).energy ?? null));
  const labels = days.map((d) => String(Number(d.slice(8))));

  // tygodnie miesiąca
  const weeks = [];
  for (const d of past) { const k = iso(parseISO(addDays(d, -dowMon(parseISO(d))))); (weeks.find((w) => w.k === k) || weeks[weeks.push({ k, days: [] }) - 1]).days.push(d); }
  const weekChips = weeks.map((w, i) => { const p = sum(w.days.map((d) => M.dayScore(d, idx, habits).pct)) / w.days.length; return `<div class="wchip"><small>${L(`Tydz. ${i + 1}`, `Wk ${i + 1}`)}</small><strong>${Math.round(p * 100)}%</strong>${progressBar(p)}</div>`; }).join('');

  const trendHabits = habits.filter((h) => h.type === 'number' || h.type === 'limit');
  const trends = trendHabits.map((h) => {
    const vals = days.map((d) => { if (d > t) return null; const v = M.habitValue(h, d, idx); return v === null || v === '' || typeof v === 'boolean' ? null : Number(v); });
    if (!vals.some((v) => v !== null)) return '';
    return `<div class="card"><div class="row-between"><h3><span class="dot" style="--c:${h.color}"></span>${esc(h.name)}</h3><span class="muted small">${esc(totalFor(h, past, idx) || '')}</span></div>
      ${lineChart({ series: [{ values: vals, color: h.color, area: true }, ...(h.goal ? [{ values: days.map(() => Number(h.goal)), color: 'var(--muted)', dash: true }] : [])], labels, height: 120, showDots: true, labelEvery: 7, yFmt: (v) => fmtNum(v, 0) })}</div>`;
  }).join('');

  return `
  <div class="toolbar">
    <a class="icon-btn" href="#/nawyki?v=miesiac&m=${shiftMonth(m, -1)}">${icon('left')}</a>
    <h2 class="month-title">${cap(MONTHS[mo - 1])} <span class="muted">${y}</span></h2>
    <a class="icon-btn" href="#/nawyki?v=miesiac&m=${shiftMonth(m, 1)}">${icon('right')}</a>
  </div>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Średnio dziennie', 'Daily average')}</small><strong>${Math.round(avg * 100)}%</strong>${progressBar(avg)}</div>
    <div class="card kpi"><small>${L('Najmocniejszy nawyk', 'Strongest habit')}</small><strong class="kpi-txt">${top ? esc(top.h.name) : '–'}</strong><span class="muted small">${top ? Math.round(top.rate * 100) + '%' : ''}</span></div>
    <div class="card kpi"><small>${L('Najdłuższa seria', 'Longest streak')}</small><strong>${streakTop?.best || 0} <span class="unit-s">${plural(streakTop?.best || 0, 'dzień', 'dni', 'dni', ['day', 'days'])}</span></strong><span class="muted small">${streakTop?.best ? esc(streakTop.h.name) : ''}</span></div>
    <div class="card kpi"><small>${L('Pełne dni (100%)', 'Full days (100%)')}</small><strong>${dayPcts.filter((p) => p === 1).length}</strong><span class="muted small">${L(`z ${past.length}`, `of ${past.length}`)}</span></div>
  </div>
  <section class="panel-dark">
    <div class="mgrid-wrap"><table class="mgrid"><thead><tr><th class="hn"></th>${head}<th class="pc">%</th></tr></thead><tbody>${rows}${sumRow}</tbody></table></div>
    <div class="dark-chart">${lineChart({ series: [{ values: dayPcts.map((p) => (p === null ? null : Math.round(p * 100))), color: '#7c6cf2', area: true }], labels, height: 130, yMax: 100, yFmt: (v) => v + '%', labelEvery: 7 })}</div>
  </section>
  <div class="weeks">${weekChips}</div>
  <div class="grid-2">
    <div class="card"><div class="row-between"><h3>${L('Nastrój i energia', 'Mood and energy')}</h3><span class="legend"><i style="--c:#ec4899"></i>${L('nastrój', 'mood')} <i style="--c:#f5a524"></i>${L('energia', 'energy')}</span></div>
      ${moods.some((v) => v) || energy.some((v) => v) ? lineChart({ series: [{ values: moods, color: '#ec4899' }, { values: energy, color: '#f5a524' }], labels, height: 130, yMin: 1, yMax: 5, showDots: true, labelEvery: 7 }) : `<p class="muted">${L('Zaznaczaj nastrój w widoku „Dziś”, a tu zobaczysz, czemu niektóre tygodnie są trudniejsze.', 'Log your mood in “Today” and you’ll see here why some weeks feel harder.')}</p>`}
    </div>
    <div class="card"><h3>${L('Nawyki w tym miesiącu', 'Habits this month')}</h3><div class="rate-list">${rates.map((r) => `<div class="rate"><span class="dot" style="--c:${r.h.color}"></span><span>${esc(r.h.name)}</span>${progressBar(r.rate, r.h.color)}<b>${M.hasEntries(r.h, idx) ? Math.round(r.rate * 100) + '%' : '–'}</b></div>`).join('')}</div></div>
  </div>
  ${trends ? `<h2 class="section-title">${L('Trendy', 'Trends')}</h2><div class="grid-2">${trends}</div>` : ''}`;
}

function yearView(y, sel) {
  const t = today();
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  const h = habits.find((x) => x.id === sel);
  const start = `${y}-01-01`, end = `${y}-12-31` < t ? `${y}-12-31` : t;
  const dates = []; for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  const valueFn = h ? (d) => M.level(h, M.habitValue(h, d, idx)) : (d) => M.dayScore(d, idx, habits).pct;
  const months = [...Array(12)].map((_, i) => {
    const md = dates.filter((d) => Number(d.slice(5, 7)) === i + 1);
    if (!md.length) return 0;
    return Math.round((h ? habitRate(h, md, idx).rate : sum(md.map((d) => M.dayScore(d, idx, habits).pct)) / md.length) * 100);
  });
  const per = habits.map((x) => ({ h: x, ...habitRate(x, dates, idx), total: totalFor(x, dates, idx), st: x.perWeek ? null : M.streaks(x, idx, start, end) }));
  const activeDays = dates.filter((d) => M.dayScore(d, idx, habits).done > 0).length;
  return `
  <div class="toolbar">
    <a class="icon-btn" href="#/nawyki?v=rok&y=${y - 1}${sel ? '&h=' + sel : ''}">${icon('left')}</a>
    <h2 class="month-title">${y}</h2>
    <a class="icon-btn" href="#/nawyki?v=rok&y=${y + 1}${sel ? '&h=' + sel : ''}">${icon('right')}</a>
  </div>
  <div class="chips">
    <a class="chip${!h ? ' on' : ''}" href="#/nawyki?v=rok&y=${y}">${L('Wszystkie', 'All')}</a>
    ${habits.map((x) => `<a class="chip${x.id === sel ? ' on' : ''}" style="--c:${x.color}" href="#/nawyki?v=rok&y=${y}&h=${x.id}"><span class="dot"></span>${esc(x.name)}</a>`).join('')}
  </div>
  <section class="panel-dark heat-wrap">${yearHeatmap(y, valueFn, { color: h ? h.color : '#7c6cf2', onClickAttr: 'goto-day' })}
    <p class="heat-legend" style="--hc:${h ? h.color : '#7c6cf2'}">${L('mniej', 'less')} <i style="opacity:.3"></i><i style="opacity:.55"></i><i style="opacity:.8"></i><i></i> ${L('więcej · dni z czymkolwiek odhaczonym:', 'more · days with anything ticked:')} <b>${activeDays}</b></p>
  </section>
  <div class="grid-2">
    <div class="card"><h3>${L('Miesiąc po miesiącu', 'Month by month')}${h ? ' · ' + esc(h.name) : ''}</h3>${barChart({ values: months, labels: MONTHS_SHORT, color: h ? h.color : 'var(--accent)', fmt: (v) => v + '%', height: 170 })}</div>
    <div class="card"><h3>${L('Podsumowanie roku', 'Year in review')}</h3><div class="rate-list">${per.map((p) => `<div class="rate"><span class="dot" style="--c:${p.h.color}"></span><span>${esc(p.h.name)}<small class="muted">${[p.total, p.st?.best ? L(`seria ${p.st.best} ${plural(p.st.best, 'dzień', 'dni', 'dni')}`, `${p.st.best}-day streak`) : ''].filter(Boolean).join(' · ')}</small></span>${progressBar(p.rate, p.h.color)}<b>${M.hasEntries(p.h, idx) ? Math.round(p.rate * 100) + '%' : '–'}</b></div>`).join('')}</div></div>
  </div>`;
}

export function render(p) {
  const view = p.v === 'rok' ? 'rok' : 'miesiac';
  const m = /^\d{4}-\d{2}$/.test(p.m || '') ? p.m : today().slice(0, 7);
  const y = Number(p.y) || Number(m.slice(0, 4));
  return `<header class="page-head"><div><p class="eyebrow">${L('Postęp', 'Progress')}</p><h1>${esc(M.pageTitle('nawyki', L('Nawyki', 'Habits')))}</h1></div>${tabs(view, m, y)}</header>
    ${view === 'rok' ? yearView(y, p.h) : monthView(m)}`;
}

const scrollMem = {};
export function mount(el, p, ctx) {
  const wrap = el.querySelector('.mgrid-wrap');
  if (wrap) {
    const key = p.m || 'now';
    if (scrollMem[key] != null) wrap.scrollLeft = scrollMem[key];
    else { const td = wrap.querySelector('th.today'); if (td) wrap.scrollLeft = Math.max(0, td.offsetLeft - wrap.clientWidth + 90); }
    wrap.addEventListener('scroll', () => { scrollMem[key] = wrap.scrollLeft; }, { passive: true });
  }
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    if (t.dataset.action === 'cell') {
      const h = M.activeHabits().find((x) => x.id === t.dataset.h);
      if (h.type === 'check') {
        const cur = !!db.getDay(t.dataset.d).h?.[h.id];
        await db.updateDay(t.dataset.d, { h: { [h.id]: !cur } });
        ctx.rerender();
      } else ctx.go('dzis', { d: t.dataset.d });
    } else if (t.dataset.action === 'goto-day') ctx.go('dzis', { d: t.dataset.date });
  });
}
