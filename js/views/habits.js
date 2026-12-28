// Widok "Nawyki": siatka miesiąca, wykresy, mapa roku.

import * as db from '../db.js';
import * as M from '../model.js';
import { lineChart, barChart, yearHeatmap, progressBar } from '../charts.js';
import { icon, ico, emptyState, toast, todayBtn } from '../ui.js';
import { today, iso, addDays, daysInMonth, daysInYear,parseISO, dowMon, MONTHS, MONTHS_SHORT, DOW_SHORT, esc, cap, fmtNum, sum, fmtMinutes, fmtDate, dm } from '../util.js';
import { L, plural } from '../i18n.js';
import { GOALS } from '../extras.js';
import { stravaPending, stravaUntil, shortDay } from '../imports.js';
import { insightsView, bindInsights } from './insights.js';

const tabs = (view, m, y) => `<div class="seg block">
  <a href="#/nawyki?v=miesiac&m=${m}" class="${view === 'miesiac' ? 'on' : ''}">${L('Miesiąc', 'Month')}</a>
  <a href="#/nawyki?v=rok&y=${y}" class="${view === 'rok' ? 'on' : ''}">${L('Rok', 'Year')}</a>
  <a href="#/nawyki?v=historia" class="${view === 'historia' ? 'on' : ''}">${L('Historia', 'History')}</a>
  <a href="#/nawyki?v=wnioski" class="${view === 'wnioski' ? 'on' : ''}">${L('Wnioski', 'Insights')}</a></div>`;

const noHabits = () => `<div class="card">${emptyState(L('Brak aktywnych nawyków.', 'No active habits.'), `<a class="btn" href="#/ustawienia?s=nawyki">${L('Dodaj w Ustawieniach', 'Add in Settings')}</a>`)}</div>`;
const shiftMonth =(m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return iso(d).slice(0, 7); };

function totalFor(h, dates, idx) {
  const vals = dates.map((d) => M.habitValue(h, d, idx)).filter((v) => v !== null && v !== '' && typeof v !== 'boolean'); // ptaszek bez liczby nie wchodzi do sum
  if (h.type === 'check' || !vals.some((v) => Number(v) >= 0.001)) return null; // brak prawdziwych liczb = bez sumy
  if (h.type === 'auto' && h.source === 'meal') return `${sum(vals)} ${plural(sum(vals), 'danie', 'dania', 'dań', ['dish', 'dishes'])}`;
  if (h.type === 'auto' && h.source === 'run') return `${fmtNum(sum(vals))} km`;
  if (h.unit === 'min') return fmtMinutes(h.type === 'limit' ? sum(vals) / (vals.length || 1) : sum(vals)) + (h.type === 'limit' ? L(' / dzień', ' / day') : '');
  if (h.unit === 'h') return `${fmtNum(sum(vals) / (vals.length || 1))} ${L('h / noc', 'h / night')}`;
  return `${fmtNum(sum(vals), 0)} ${h.unit || ''}`;
}

function habitRate(h, all, idx) {
  const dates = all.filter((d) => M.counts(h, d, idx)); // mianownik: dni od pierwszego wpisu nawyku, bez urlopu
  // licznik: także zrobione w czasie urlopu (bonus), ale wynik najwyżej 100%
  const done = all.filter((d) => M.started(h, d, idx) && M.isDone(h, M.habitValue(h, d, idx))).length;
  if (!h.perWeek) return { done, rate: dates.length ? Math.min(1, done / dates.length) : 0 };
  // mianownik: cel obowiązujący w danym tygodniu (zmiana celu nie psuje starszych tygodni), proporcjonalnie do dni w okresie
  const wk = {}; for (const d of dates) { const w = addDays(d, -dowMon(parseISO(d))); wk[w] = (wk[w] || 0) + 1; }
  const target = Object.entries(wk).reduce((s, [w, n]) => s + (M.perWeekAt(h, w) * n) / 7, 0) || h.perWeek;
  return { done, rate: Math.min(1, done / target) };
}

function monthView(m) {
  const [y, mo] = m.split('-').map(Number);
  const n = daysInMonth(y, mo - 1);
  const t = today();
  const days = [...Array(n)].map((_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const past = days.filter((d) => d <= t);
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  if (!habits.length) return noHabits();

  // Tydzień zaczyna się w poniedziałek: przed każdym poniedziałkiem (poza 1. kolumną) jest odstęp.
  const wk = (d, i) => (i > 0 && dowMon(parseISO(d)) === 0 ? ' wk' : '');
  const head = days.map((d, i) => { const dw = dowMon(parseISO(d)); return `<th class="dc${dw >= 5 ? ' we' : ''}${d === t ? ' today' : ''}${M.isOff(d) ? ' off' : ''}${wk(d, i)}" title="${M.isOff(d) ? L('urlop', 'break') : ''}">${Number(d.slice(8))}<small>${DOW_SHORT[dw]}</small></th>`; }).join('');
  const rows = habits.map((h) => {
    const cells = days.map((d, i) => {
      if (d > t) return `<td class="${wk(d, i)}"><span class="cell future"></span></td>`;
      const v = M.habitValue(h, d, idx);
      const lv = M.level(h, v);
      const title = `${h.name} · ${d}${v !== null && v !== '' ? ' · ' + M.displayValue(h, v) : ''}${M.isOff(d, h) ? ` · ${L('urlop', 'break')}` : ''}`;
      return `<td class="${wk(d, i)}"><button class="cell${lv ? ' on' : ''}${d === t ? ' today' : ''}${!lv && h.type === 'auto' && stravaPending(h.source, d) ? ' pend' : ''}${!lv && M.isOff(d, h) ? ' off' : ''}" style="--o:${lv}" data-action="cell" data-h="${h.id}" data-d="${d}" title="${esc(title)}"></button></td>`;
    }).join('');
    const r = habitRate(h, past, idx);
    return `<tr style="--c:${h.color}"><th class="hn"><a href="#/nawyki?v=historia&h=${h.id}" title="${L('Historia nawyku', 'Habit history')}"><span class="dot"></span>${esc(h.name)}</a></th>${cells}<td class="pc">${!M.hasEntries(h, idx) ? '–' : h.perWeek ? `${r.done}×` : Math.round(r.rate * 100) + '%'}</td></tr>`;
  }).join('');
  // null = przyszłość albo dzień bez nawyków do liczenia (np. urlop) – nie wchodzi do średnich
  const dsc = (d) => { const s = M.dayScore(d, idx, habits); return s.total ? s.pct : null; };
  const dayPcts = days.map((d) => (d > t ? null : dsc(d)));
  const sumRow = `<tr class="sumrow"><th class="hn">${L('Dzień', 'Day')}</th>${dayPcts.map((p, i) => `<td class="${wk(days[i], i)}">${p === null ? (days[i] <= t && M.isOff(days[i]) ? ico('umbrella') : "") : Math.round(p * 100)}</td>`).join('')}<td></td></tr>`;

  // dzisiejszy dzień jeszcze trwa, więc nie zaniża średniej (tak samo liczą Wnioski)
  const over = (d) => d !== t || past.length === 1;
  const counted = dayPcts.filter((p, i) => p !== null && over(days[i]));
  const avg = counted.length ? sum(counted) / counted.length : 0;
  const rates = habits.map((h) => ({ h, ...habitRate(h, past, idx) })).sort((a, b) => b.rate - a.rate);
  // „najmocniejszy” tylko spośród codziennych (tygodniowe mają inny mianownik) i tylko, gdy coś jest zrobione
  const daily = rates.filter((x) => !x.h.perWeek), top = daily[0]?.rate > 0 ? daily[0] : null;
  const streakTop = habits.filter((h) => !h.perWeek).map((h) => ({ h, ...M.streaks(h, idx, days[0], past[past.length - 1] || days[0]) })).sort((a, b) => b.best - a.best)[0];

  const moods = days.map((d) => (d > t ? null : db.getDay(d).mood ?? null));
  const energy = days.map((d) => (d > t ? null : db.getDay(d).energy ?? null));
  const labels = days.map((d) => String(Number(d.slice(8))));

  // tygodnie miesiąca
  const weeks = [];
  for (const d of past) { const k = iso(parseISO(addDays(d, -dowMon(parseISO(d))))); (weeks.find((w) => w.k === k) || weeks[weeks.push({ k, days: [] }) - 1]).days.push(d); }
  const weekChips = weeks.map((w, i) => { const ps = w.days.filter((d) => d !== t || w.days.length === 1).map(dsc).filter((x) => x !== null), p = ps.length ? sum(ps) / ps.length : 0; return `<div class="wchip"><small>${L(`Tydz. ${i + 1}`, `Wk ${i + 1}`)}</small><strong>${Math.round(p * 100)}%</strong>${progressBar(p, `hsl(${Math.round(p * 140)} 68% 50%)`)}</div>`; }).join('');

  const trendHabits = habits.filter((h) => h.type === 'number' || h.type === 'limit');
  const trends = trendHabits.map((h) => {
    const vals = days.map((d) => { if (d > t) return null; const v = M.habitValue(h, d, idx); return v === null || v === '' || typeof v === 'boolean' ? null : Number(v); });
    if (!vals.some((v) => v !== null)) return '';
    return `<div class="card"><div class="row-between"><h3><span class="dot" style="--c:${h.color}"></span>${esc(h.name)}</h3><span class="muted small">${esc(totalFor(h, past, idx) || '')}</span></div>
      ${lineChart({ series: [{ values: vals, color: h.color, area: true }, ...(h.goal ? [{ values: days.map(() => Number(h.goal)), color: 'var(--muted)', dash: true }] : [])], labels, height: 120, showDots: true, labelEvery: 7, yFmt: (v) => fmtNum(v, 0), tips: vals.map((v, i) => (v === null ? '' : `${dm(days[i])}: ${fmtNum(v, 1)} ${h.unit || ''}`.trim())) })}</div>`;
  }).join('');

  return `
  <div class="toolbar">
    <a class="icon-btn" href="#/nawyki?v=miesiac&m=${shiftMonth(m, -1)}" aria-label="${L('Poprzedni miesiąc', 'Previous month')}">${icon('left')}</a>
    <h2 class="month-title">${cap(MONTHS[mo - 1])} <span class="muted">${y}</span></h2>
    <a class="icon-btn" href="#/nawyki?v=miesiac&m=${shiftMonth(m, 1)}" aria-label="${L('Następny miesiąc', 'Next month')}">${icon('right')}</a>
    ${todayBtn('#/nawyki?v=miesiac', m === today().slice(0, 7))}
  </div>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Średnio dziennie', 'Daily average')}</small><strong>${Math.round(avg * 100)}%</strong>${progressBar(avg, avg >= 0.8 ? 'var(--green)' : avg >= 0.5 ? 'var(--amber)' : 'var(--red)')}</div>
    <div class="card kpi"><small>${L('Najmocniejszy nawyk', 'Strongest habit')}</small><strong class="kpi-txt">${top ? esc(top.h.name) : '–'}</strong><span class="muted small">${top ? `${Math.round(top.rate * 100)}% · ${L('z codziennych', 'of the daily ones')}` : ''}</span></div>
    <div class="card kpi"><small>${L('Najdłuższa seria', 'Longest streak')}</small><strong>${streakTop?.best || 0} <span class="unit-s">${plural(streakTop?.best || 0, 'dzień', 'dni', 'dni', ['day', 'days'])}</span></strong><span class="muted small">${streakTop?.best ? esc(streakTop.h.name) : ''}</span></div>
    <div class="card kpi"><small>${L('Pełne dni (100%)', 'Full days (100%)')}</small><strong>${dayPcts.filter((p) => p === 1).length}</strong><span class="muted small">${L(`z ${past.length}`, `of ${past.length}`)}</span></div>
  </div>
  ${habitAddForm()}
  <section class="panel-dark">
    <div class="mgrid-wrap"><table class="mgrid"><thead><tr><th class="hn"></th>${head}<th class="pc">%</th></tr></thead><tbody>${rows}${sumRow}</tbody></table></div>
    <div class="dark-chart">${lineChart({ series: [{ values: dayPcts.map((p, i) => (p === null || (days[i] === t && !p) ? null : Math.round(p * 100))), color: '#7c6cf2', area: true }], labels, height: 130, yMax: 100, yFmt: (v) => v + '%', labelEvery: 7, tips: dayPcts.map((p, i) => (p === null ? '' : `${dm(days[i])}: ${Math.round(p * 100)}%`)) })}</div>
  </section>
  <div class="weeks">${weekChips}</div>
  <div class="grid-2">
    <div class="card"><div class="row-between"><h3>${L('Nastrój i energia', 'Mood and energy')}</h3><span class="legend"><i style="--c:#ec4899"></i>${L('nastrój', 'mood')} <i style="--c:#f5a524"></i>${L('energia', 'energy')}</span></div>
      ${moods.some((v) => v) || energy.some((v) => v) ? lineChart({ series: [{ values: moods, color: '#ec4899' }, { values: energy, color: '#f5a524' }], labels, height: Math.min(320, Math.max(130, habits.length * 32 - 20)), yMin: 1, yMax: 5, showDots: true, labelEvery: 7, tips: days.map((d, i) => [moods[i] ? `${L('nastrój', 'mood')} ${moods[i]}` : '', energy[i] ? `${L('energia', 'energy')} ${energy[i]}` : ''].filter(Boolean).join(' · ').replace(/^(?=.)/, `${dm(d)}: `)) }) : emptyState(L('Brak wpisów w tym miesiącu.', 'No entries this month.'))}
    </div>
    <div class="card"><h3>${L('Nawyki w tym miesiącu', 'Habits this month')}</h3><div class="rate-list">${rates.map((r) => `<div class="rate"><span class="dot" style="--c:${r.h.color}"></span><a class="rate-link" href="#/nawyki?v=historia&h=${r.h.id}">${esc(r.h.name)}</a>${progressBar(r.rate, r.h.color)}<b>${M.hasEntries(r.h, idx) ? Math.round(r.rate * 100) + '%' : '–'}</b></div>`).join('')}</div></div>
  </div>
  ${trends ? `<h2 class="section-title">${L('Trendy', 'Trends')}</h2><div class="grid-2 trends">${trends}</div>` : ''}`;
}

// Kolor mówi, jak poszło: od 80% zielony, od 50% bursztynowy, niżej czerwony
const goodness = (v) => (v >= 80 ? 'var(--green)' : v >= 50 ? 'var(--amber)' : 'var(--red)');
function yearView(y, sel) {
  const t = today();
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  if (!habits.length) return noHabits();
  const h = habits.find((x) => x.id === sel);
  const start = `${y}-01-01`, end = `${y}-12-31` < t ? `${y}-12-31` : t;
  const dates = []; for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
  const valueFn = h ? (d) => M.level(h, M.habitValue(h, d, idx)) : (d) => M.dayScore(d, idx, habits).pct;
  const months = [...Array(12)].map((_, i) => {
    const md = dates.filter((d) => Number(d.slice(5, 7)) === i + 1);
    if (!md.length) return 0;
    const ps = h ? null : (md.length > 1 ? md.filter((d) => d !== t) : md).map((d) => M.dayScore(d, idx, habits)).filter((s) => s.total).map((s) => s.pct);
    return Math.round((h ? habitRate(h, md, idx).rate : ps.length ? sum(ps) / ps.length : 0) * 100);
  });
  const per = habits.map((x) => ({ h: x, ...habitRate(x, dates, idx), total: totalFor(x, dates, idx), st: x.perWeek ? null : M.streaks(x, idx, start, end) }));
  const activeDays = dates.filter((d) => M.dayScore(d, idx, habits).done > 0).length;
  return `
  <div class="toolbar">
    <a class="icon-btn" href="#/nawyki?v=rok&y=${y - 1}${h ? '&h=' + encodeURIComponent(h.id) : ''}" aria-label="${L('Poprzedni rok', 'Previous year')}">${icon('left')}</a>
    <h2 class="month-title">${y}</h2>
    <a class="icon-btn" href="#/nawyki?v=rok&y=${y + 1}${h ? '&h=' + encodeURIComponent(h.id) : ''}" aria-label="${L('Następny rok', 'Next year')}">${icon('right')}</a>
    ${todayBtn(`#/nawyki?v=rok${h ? '&h=' + encodeURIComponent(h.id) : ''}`, y === new Date().getFullYear())}
    <a class="btn ghost sm yr-link" href="#/migawki?tab=podsumowanie&y=${y}">${L(`Twój ${y}`, `Your ${y}`)}</a>
  </div>
  <div class="chips">
    <a class="chip${!h ? ' on' : ''}" href="#/nawyki?v=rok&y=${y}">${L('Wszystkie', 'All')}</a>
    ${habits.map((x) => `<a class="chip${x.id === sel ? ' on' : ''}" style="--c:${x.color}" href="#/nawyki?v=rok&y=${y}&h=${x.id}"><span class="dot"></span>${esc(x.name)}</a>`).join('')}
  </div>
  <section class="panel-dark"><div class="heat-wrap">${yearHeatmap(y, valueFn, { color: h ? h.color : '#7c6cf2', onClickAttr: 'goto-day' })}</div>
    <p class="heat-legend" style="--hc:${h ? h.color : '#7c6cf2'}">${L('mniej', 'less')} <i style="opacity:.3"></i><i style="opacity:.55"></i><i style="opacity:.8"></i><i></i> ${L('więcej · dni z czymkolwiek odhaczonym:', 'more · days with anything ticked:')} <b>${activeDays}</b></p>
  </section>
  <div class="grid-2">
    <div class="card"><h3>${L('Miesiąc po miesiącu', 'Month by month')}${h ? ' · ' + esc(h.name) : ''}</h3>${barChart({ values: months, labels: MONTHS_SHORT, color: goodness, fmt: (v) => v + '%', height: Math.min(560, Math.max(170, habits.length * 50 - 60)) })}<p class="muted small">${h ? L('realizacja tego nawyku w miesiącu', 'how often this habit was done that month') : L('średni odsetek odhaczonych nawyków dziennie (w Twoim roku „pełność” liczy też trening, kuchnię i resztę)', 'average share of habits ticked per day (not the same as day fullness in Your year)')}</p></div>
    <div class="card"><h3>${L('Podsumowanie roku', 'Year in review')}</h3><div class="rate-list">${per.map((p) => `<div class="rate"><span class="dot" style="--c:${p.h.color}"></span><span><a class="rate-link" href="#/nawyki?v=historia&h=${p.h.id}">${esc(p.h.name)}</a><small class="muted">${esc([p.total, p.st?.best ? L(`seria: ${p.st.best} ${plural(p.st.best, 'dzień', 'dni', 'dni')}`, `${p.st.best}-day streak`) : ''].filter(Boolean).join(' · '))}</small></span>${progressBar(p.rate, p.h.color)}<b>${M.hasEntries(p.h, idx) ? Math.round(p.rate * 100) + '%' : '–'}</b></div>`).join('')}</div></div>
  </div>`;
}


// Rok w historii nawyku: ile w tym roku, tempo na koniec roku i – dla nawyków z modułów – postęp celu rocznego z Ustawień.
const GOAL_OF = { run: 'run_km', ride: 'ride_km', act: 'act_h', geo: 'geo_finds', lang: 'lang_days', magic: 'magic_h', meal: 'meals' };
function yearCard(h, idx, t, start) {
  const y = t.slice(0, 4), from = start > `${y}-01-01` ? start : `${y}-01-01`;
  const days = []; for (let d = from; d <= t; d = addDays(d, 1)) days.push(d);
  if (!days.length) return '';
  const done = days.filter((d) => M.isDone(h, M.habitValue(h, d, idx))).length;
  const yearLen = daysInYear(Number(y)) -Math.round((new Date(from) - new Date(`${y}-01-01`)) / 86400000);
  const proj = Math.round((done / days.length) * yearLen);
  const gk = h.type === 'auto' ? GOAL_OF[h.source] : null, goal = gk ? Number(M.settings().goals?.[gk]) || 0 : 0;
  let goalHtml = '';
  if (goal) {
    const g = GOALS()[gk], val = g.val(String(y)), pct = Math.min(1, val / goal);
    const yd = daysInYear(Number(y)), doy = Math.round((new Date(t) - new Date(`${y}-01-01`)) / 86400000) + 1;
    const expected = goal * (doy / yd); // plan liczony od 1 stycznia
    goalHtml = `<div class="hist-goal"><div class="row-between"><span>${esc(g.label)}</span><b>${fmtNum(val, 0)} / ${fmtNum(goal, 0)}</b></div>${progressBar(pct, h.color)}
      <span class="muted small">${val >= goal ? L('Cel osiągnięty', 'Goal reached') : val >= expected ? L('Zgodnie z planem lub szybciej', 'On track or ahead') : L(`Za planem o ok. ${fmtNum(expected - val, 0)}`, `About ${fmtNum(expected - val, 0)} behind plan`)}</span></div>`;
  }
  return `<section class="card hist-yearcard" style="--c:${h.color}"><h3>${L(`Rok ${y}`, `Year ${y}`)}</h3>
    <div class="hist-ystats"><div><small>${L('Zrobione w tym roku', 'Done this year')}</small><b>${done} ${plural(done, 'dzień', 'dni', 'dni', ['day', 'days'])}</b></div>
    <div><small>${L('Tempo na koniec roku', 'Projected for the year')}</small><b>≈ ${proj} ${plural(proj, 'dzień', 'dni', 'dni', ['day', 'days'])}</b></div></div>
    ${goalHtml || (gk ? `<p class="muted small">${L('Cel roczny: Ustawienia → Nawyki i cele.', 'Yearly goal: Settings → Habits and goals.')}</p>` : '')}</section>`;
}
// Eksport historii nawyku do CSV (data, wartość, zrobione)
function exportCsv(h) {
  const idx = M.buildIndex(), t = today(), start = M.habitStart(h, idx) || t;
  const rows = [['date', 'value', 'done']];
  for (let d = start; d <= t; d = addDays(d, 1)) { const v = M.habitValue(h, d, idx); rows.push([d, v === null || v === undefined ? '' : String(v), M.isDone(h, v) ? 1 : 0]); }
  const csv = rows.map((r) => r.map((c) => (/[",;\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  a.download = `${h.name.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}-${t}.csv`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

// Historia jednego nawyku: od pierwszego wpisu do dziś – skuteczność, serie, mapy lat, miesiące, trend i ostatnie wpisy.
function historyView(sel) {
  const t = today();
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  try { if (sel) localStorage.setItem('dpd.histHabit', sel); else sel = localStorage.getItem('dpd.histHabit'); } catch { /* brak */ }
  const h = habits.find((x) => x.id === sel) || habits[0];
  if (!h) return noHabits();
  const picker = `<div class="chips hist-pick">${habits.map((x) => `<a class="chip${x.id === h.id ? ' on' : ''}" style="--c:${x.color}" href="#/nawyki?v=historia&h=${x.id}"><span class="dot"></span>${esc(x.name)}</a>`).join('')}</div>`;
  if (!M.hasEntries(h, idx)) return `${picker}<div class="card">${emptyState(L('Ten nawyk nie ma jeszcze wpisów.', 'This habit has no entries yet.'))}</div>`;
  const start = M.habitStart(h, idx) || t;
  const dates = []; for (let d = start; d <= t; d = addDays(d, 1)) dates.push(d);
  const val = (d) => M.habitValue(h, d, idx);
  const doneDays = dates.filter((d) => M.isDone(h, val(d)));
  const r = habitRate(h, dates, idx);
  const fmtD = (d) => fmtDate(d, true);

  // serie: dzienne nawyki – dni z rzędu; tygodniowe – tygodnie z rzędu z wykonanym celem
  // Serie: dzienne nawyki – dni z rzędu; tygodniowe – tygodnie z rzędu z wykonanym celem.
  // runs = wszystkie serie { from, to, n }; bieżący dzień/tydzień jeszcze trwa, więc jego brak nie przerywa serii.
  let unit;
  const runs = [];
  const push = (from, to, n) => { if (n > 0) runs.push({ from, to, n }); };
  if (h.perWeek) {
    unit = (n) => plural(n, 'tydzień', 'tygodnie', 'tygodni', ['week', 'weeks']);
    const weeks = {};
    for (const d of dates) { const w = addDays(d, -dowMon(parseISO(d))); weeks[w] = (weeks[w] || 0) + (M.isDone(h, val(d)) ? 1 : 0); }
    const ws = Object.keys(weeks).sort(), thisWeek = addDays(t, -dowMon(parseISO(t)));
    let from = null, n = 0, last = null;
    for (const w of ws) {
      const tg = M.weekTarget(h, w); if (tg === null) continue; // cały tydzień urlopu – ani nie liczy się, ani nie przerywa
      if (weeks[w] >= tg) { if (!n) from = w; n++; last = w; }
      else if (w !== thisWeek) { if (n) push(from, addDays(last, 6), n); n = 0; }
    }
    push(from, last ? addDays(last, 6) : null, n);
  } else {
    unit = (n) => plural(n, 'dzień', 'dni', 'dni', ['day', 'days']);
    let from = null, n = 0, last = null;
    for (const d of dates) {
      if (M.isDone(h, val(d))) { if (!n) from = d; n++; last = d; }
      else if (d !== t && !M.isOff(d, h)) { push(from, last, n); n = 0; }
    }
    push(from, last, n);
  }
  const lastRun = runs[runs.length - 1];
  // przerwa wypełniona samym urlopem nie kończy obecnej serii
  const onlyOff = (a, b) => { for (let d = a; d <= b; d = addDays(d, 1)) if (!M.isOff(d, h)) return false; return true; };
  const ongoing = lastRun && (h.perWeek ? lastRun.to >= addDays(t, -dowMon(parseISO(t)) - 1) || onlyOff(addDays(lastRun.to, 1), addDays(t, -dowMon(parseISO(t)) - 1)) : lastRun.to >= addDays(t, -1) || onlyOff(addDays(lastRun.to, 1), addDays(t, -1)));
  const cur = ongoing ? lastRun.n : 0;
  const best = Math.max(0, ...runs.map((x) => x.n));
  const topRuns = [...runs].sort((a, b) => b.n - a.n || b.to.localeCompare(a.to)).slice(0, 5);
  const runsHtml = topRuns.length ? `<section class="card"><h3>${L('Najlepsze serie', 'Best streaks')}</h3>
    <ol class="hist-runs" style="--c:${h.color}">${topRuns.map((x, i) => `<li>
      <span class="hr-rank">${i + 1}</span>
      <span class="hr-main"><b>${x.n} ${unit(x.n)}</b>${i === 0 ? `<span class="hr-tag">${L('rekord', 'record')}</span>` : ''}${ongoing && x === lastRun ? `<span class="hr-tag live">${L('trwa', 'ongoing')}</span>` : ''}
        <small class="muted">${fmtD(x.from)} – ${ongoing && x === lastRun ? L('dziś', 'today') : fmtD(x.to > t ? t : x.to)}</small></span>
      <span class="hr-bar"><span style="width:${Math.max(4, Math.round((x.n / best) * 100))}%"></span></span>
    </li>`).join('')}</ol></section>` : '';
  const total = totalFor(h, dates, idx);
  const kind = h.type === 'auto' ? L('automatyczny', 'automatic') : h.type === 'limit' ? `limit: ${fmtNum(Number(h.goal))} ${esc(h.unit || '')}`.trim() : h.type === 'number' ? (h.goal ? `${L('cel', 'goal')}: ${fmtNum(Number(h.goal))} ${esc(h.unit || '')}`.trim() : L('liczbowy', 'number')) : L('odhaczany', 'checkbox');
  const freq = h.perWeek ? L(`${h.perWeek}× w tygodniu`, `${h.perWeek}× a week`) : L('codziennie', 'every day');

  // ostatnie 24 miesiące: skuteczność
  const months = [];
  for (let i = 23; i >= 0; i--) {
    const [yy, mm] = t.slice(0, 7).split('-').map(Number);
    const dt = new Date(yy, mm - 1 - i, 1), key = iso(dt).slice(0, 7);
    const md = dates.filter((d) => d.startsWith(key));
    if (key < start.slice(0, 7)) continue;
    months.push({ key, rate: md.length ? habitRate(h, md, idx).rate : 0 });
  }
  // liczby: średnia tygodniowa z ostatnich 26 tygodni
  let trend = '';
  if (h.type !== 'check') {
    const wk = [];
    for (let i = 25; i >= 0; i--) {
      const ws = addDays(addDays(t, -dowMon(parseISO(t))), -7 * i);
      if (addDays(ws, 6) < start) continue;
      const vs = [...Array(7)].map((_, j) => addDays(ws, j)).filter((d) => d <= t).map(val).filter((v) => v !== null && v !== '' && typeof v !== 'boolean').map(Number);
      wk.push({ ws, v: vs.length ? (h.type === 'limit' || h.unit === 'h' ? sum(vs) / vs.length : sum(vs)) : null });
    }
    if (wk.some((w) => w.v)) trend = `<div class="card"><h3>${h.type === 'limit' || h.unit === 'h' ? L('Średnia dzienna w tygodniu', 'Daily average per week') : L('Suma w tygodniu', 'Weekly total')}${h.unit ? ` <span class="muted">(${esc(h.unit)})</span>` : ''}</h3>
      ${lineChart({ series: [{ values: wk.map((w) => (w.v === null ? null : Math.round(w.v * 10) / 10)), color: h.color, area: true }, ...(h.goal && h.type === 'limit' ? [{ values: wk.map(() => Number(h.goal)), color: 'var(--muted)', dash: true }] : [])], labels: wk.map((w) => dm(w.ws)), height: 150, showDots: true, labelEvery: 4, yFmt: (v) => fmtNum(v, 0), tips: wk.map((w) => (w.v === null ? '' : `${dm(w.ws)}–${dm(addDays(w.ws, 6))}: ${fmtNum(w.v, 1)} ${h.unit || ''}`.trim())) })}</div>`;
  }
  // ostatnie wpisy
  const recent = [...dates].reverse().filter((d) => { const v = val(d); return v !== null && v !== '' && v !== false; }).slice(0, 40);
  const years = []; for (let y = Number(t.slice(0, 4)); y >= Number(start.slice(0, 4)); y--) years.push(y);

  return `${picker}
  <section class="card hist-hero" style="--c:${h.color}">
    <div class="hist-title"><span class="hist-dot"></span><div><h2>${esc(h.name)}</h2><p class="muted small">${freq} · ${kind} · ${L('od', 'since')} ${fmtD(start)}</p><button class="btn ghost sm hist-csv" data-action="hist-csv" data-h="${h.id}">${icon('download', 15)} CSV</button></div></div>
    <div class="hist-ring" style="--p:${Math.round(r.rate * 100)}"><b>${Math.round(r.rate * 100)}%</b><small>${L('skuteczność', 'success rate')}</small></div>
  </section>
  <div class="grid-4 kpis hist-kpis" style="--c:${h.color}">
    <div class="card kpi"><small>${L('Obecna seria', 'Current streak')}</small><strong>${cur} <span class="unit-s">${unit(cur)}</span></strong><span class="muted small">${cur && cur >= best ? L('rekord', 'record') : '&nbsp;'}</span></div>
    <div class="card kpi"><small>${L('Najdłuższa seria', 'Longest streak')}</small><strong>${best} <span class="unit-s">${unit(best)}</span></strong><span class="muted small">&nbsp;</span></div>
    <div class="card kpi"><small>${L('Dni zrobione', 'Days done')}</small><strong>${doneDays.length}</strong><span class="muted small">${L(`z ${dates.length} od początku`, `of ${dates.length} since the start`)}</span></div>
    <div class="card kpi"><small>${total ? L('Łącznie', 'In total') : L('Ostatnio', 'Last done')}</small><strong class="kpi-txt">${total ? esc(total) : doneDays.length ? fmtD(doneDays[doneDays.length - 1]) : '–'}</strong><span class="muted small">${total && doneDays.length ? `${L('ostatnio', 'last')}: ${fmtD(doneDays[doneDays.length - 1])}` : '&nbsp;'}</span></div>
  </div>
  ${yearCard(h, idx, t, start)}
  ${runsHtml}
  <section class="panel-dark hist-years">${years.map((y) => `<div class="hist-year"><h3>${y}</h3><div class="heat-wrap">${yearHeatmap(y, (d) => (d < start || d > t ? 0 : M.level(h, val(d))), { color: h.color, onClickAttr: 'goto-day' })}</div></div>`).join('')}</section>
  <div class="grid-2">
    <div class="card"><h3>${L('Skuteczność miesiąc po miesiącu', 'Success month by month')}</h3>${barChart({ values: months.map((m) => Math.round(m.rate * 100)), labels: months.map((m) => MONTHS_SHORT[Number(m.key.slice(5)) - 1]), color: h.color, fmt: (v) => v + '%', height: 170, highlightLast: true, labelEvery: months.length > 12 ? 2 : 1, tips: months.map((m) => `${MONTHS[Number(m.key.slice(5)) - 1]} ${m.key.slice(0, 4)}: ${Math.round(m.rate * 100)}%`) })}</div>
    ${trend || `<div class="card"><h3>${L('Dni tygodnia', 'Days of the week')}</h3>${(() => { const dw = [0, 0, 0, 0, 0, 0, 0], all = [0, 0, 0, 0, 0, 0, 0]; for (const d of dates) { const i = dowMon(parseISO(d)); all[i]++; if (M.isDone(h, val(d))) dw[i]++; } return barChart({ values: dw.map((v, i) => (all[i] ? Math.round((v / all[i]) * 100) : 0)), labels: DOW_SHORT, color: h.color, fmt: (v) => v + '%', height: 170 }); })()}</div>`}
  </div>
  <section class="card"><h3>${L('Ostatnie wpisy', 'Recent entries')}</h3>
    <ul class="hist-list">${recent.map((d) => { const v = val(d), ok = M.isDone(h, v); return `<li><button data-action="goto-day" data-date="${d}"><span class="hist-mark${ok ? ' ok' : ''}" style="--c:${h.color}">${ok ? icon('check', 14) : ''}</span><span>${fmtD(d)}</span><b>${h.type === 'check' ? `<span class="muted">${DOW_SHORT[dowMon(parseISO(d))]}</span>` : esc(M.displayValue(h, v) || '')}</b></button></li>`; }).join('')}</ul>
  </section>`;
}

// Dodawanie w miejscu: nazwa + Enter = codzienny nawyk do odhaczania (więcej opcji w Ustawieniach → Nawyki)
const habitAddForm = () => `<form class="habit-add" data-habit-add><input name="name" autocomplete="off" enterkeyhint="done" placeholder="${L('Nowy nawyk… (Enter)', 'New habit… (Enter)')}" aria-label="${L('Nowy nawyk', 'New habit')}"><button class="btn sm">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button><small class="muted">${L('codzienny, do odhaczania · typ, cel i kolor zmienisz w <a href="#/ustawienia?s=nawyki">Ustawieniach</a>', 'daily, tick-off · type, goal and colour in <a href="#/ustawienia?s=nawyki">Settings</a>')}</small></form>`;
async function addHabit(name, ctx) {
  const s = M.settings();
  if (s.habits.some((h) => h.active && h.name.toLowerCase() === name.toLowerCase())) { toast(L('Taki nawyk już jest', 'That habit already exists')); return; }
  const id = name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
  await db.saveSettings({ ...s, habits: [...s.habits, { id, name, type: 'check', color: M.PALETTE[s.habits.length % M.PALETTE.length], active: true, created: today() }] });
  toast(L(`Dodano: ${name}`, `Added: ${name}`)); ctx.rerender();
  document.querySelector('#view [data-habit-add] input')?.focus();
}

export function render(p) {
  const view = ['rok', 'historia', 'wnioski'].includes(p.v) ? p.v : 'miesiac';
  const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(p.m || '') ? p.m : today().slice(0, 7);
  const y = /^\d{4}$/.test(p.y || '') ? Number(p.y) : Number(m.slice(0, 4));
  return `<header class="page-head"><div><p class="eyebrow">${L('Postęp', 'Progress')}</p><h1>${esc(M.pageTitle('nawyki', L('Nawyki', 'Habits')))}</h1></div><div class="head-actions"><button class="btn ghost" data-action="vacation" title="${L("Urlop od nawyków – dni nie przerywają serii", "Habit break – days don’t break streaks")}">${icon('calendar', 18)} ${L("Urlop", "Break")}</button><button class="btn ghost" data-action="export-all" title="${L('Wszystkie nawyki w formacie CSV z Loop Habit Tracker (ZIP)', 'All habits as Loop Habit Tracker CSV (ZIP)')}">${icon('download', 18)} ${L('Eksport CSV', 'Export CSV')}</button></div></header>
    ${tabs(view, m, y)}
    ${view === 'rok' ? yearView(y, p.h) : view === 'historia' ? historyView(p.h) : view === 'wnioski' ? insightsView() : monthView(m)}`;
}

const scrollMem = {};
export function mount(el, p, ctx) {
  if (p.v === "wnioski") bindInsights(el, ctx);
  el.querySelector("[data-habit-add]")?.addEventListener("submit", (e) => { e.preventDefault(); const v = e.target.name.value.trim(); if (v) addHabit(v, ctx); });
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
      if (!h) return;
      if (h.type === 'check') {
        const cur = !!db.getDay(t.dataset.d).h?.[h.id];
        await db.updateDay(t.dataset.d, { h: { [h.id]: !cur } });
        ctx.rerender();
      } else ctx.go('dzis', { d: t.dataset.d });
    } else if (t.dataset.action === 'goto-day') ctx.go('dzis', { d: t.dataset.date });
    else if (t.dataset.action === 'vacation') import('../vacation.js').then((x) => x.vacationModal(ctx));
    else if (t.dataset.action === 'export-all') { if (!M.activeHabits().length) { toast(L('Brak nawyków do eksportu', 'No habits to export')); return; } import('../habitexport.js').then((x) => x.exportAllHabits()); }
    else if (t.dataset.action === 'hist-csv') { const h = M.activeHabits().find((x) => x.id === t.dataset.h); if (h) exportCsv(h); }
  });
}
