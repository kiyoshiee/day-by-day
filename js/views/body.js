// Podzakładka „Ciało” w Aktywnościach: waga, obwody, trend, BMI, zestawienie z ruchem, zdjęcia sylwetki (bodypics.js).
// Rekordy:     body:<data> -> { date, kg?, waist?, chest?, hips?, arm?, thigh?, calf?, note? }   (jeden pomiar na dzień – kolejny tego dnia nadpisuje)
// Ustawienia:  body = { height (cm), goal (kg) }
import * as db from '../db.js';
import * as M from '../model.js';
import { lineChart } from '../charts.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, addDays, fmtDate, esc, num, sum, fmtNum, weekStart, parseISO, MONTHS_SHORT } from '../util.js';
import { L, plural } from '../i18n.js';
import { stravaImportModal } from './sport.js';
import { picsCard, picsAction, bindPics } from './bodypics.js';

const ROUTE = 'cialo';
export const bodyCfg = () => M.settings().body || {};
export const entries = () => db.list('body').map((r) => ({ id: r.id, ...r.data, kg: Number(r.data.kg) || null, waist: Number(r.data.waist) || null }))
  .filter((x) => x.date && x.kg).sort((a, b) => a.date.localeCompare(b.date));
// Obwody w cm; klucz = pole rekordu
const GIRTHS = () => ({ waist: L('Pas', 'Waist'), chest: L('Klatka', 'Chest'), hips: L('Biodra', 'Hips'), arm: L('Ramię', 'Arm'), thigh: L('Udo', 'Thigh'), calf: L('Łydka', 'Calf') });
const girthsOf = (x) => Object.entries(GIRTHS()).filter(([k]) => Number(x[k])).map(([k, l]) => `${l.toLowerCase()} ${fmtNum(Number(x[k]), 1)} cm`);
// Wszystkie pomiary, także same obwody bez wagi
const measures = () => db.list('body').map((r) => ({ id: r.id, ...r.data, kg: Number(r.data.kg) || null })).filter((x) => x.date && (x.kg || girthsOf(x).length)).sort((a, b) => a.date.localeCompare(b.date));
const kg = (v, d = 1) => `${fmtNum(v, d)} kg`;
const signed = (v, unit = 'kg', d = 1) => (v === null || v === undefined ? '–' : Math.abs(v) < 0.5 * 10 ** -d ? `±0 ${unit}` : `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmtNum(Math.abs(v), d)} ${unit}`);
const daysBetween = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);

// Średnia z pomiarów w oknie [d-6, d] – wygładza codzienne skoki (woda, sól, pora dnia)
function trendAt(list, d, win = 7) {
  const from = addDays(d, -(win - 1));
  const v = list.filter((x) => x.date >= from && x.date <= d).map((x) => x.kg);
  return v.length ? sum(v) / v.length : null;
}
// Zmiana trendu w ciągu n dni (od trendu n dni temu do trendu teraz)
function change(list, n) {
  if (!list.length) return null;
  const last = list[list.length - 1].date, then = addDays(last, -n);
  if (list[0].date > then) return null; // za krótka historia
  const a = trendAt(list, then, 10), b = trendAt(list, last);
  return a === null || b === null ? null : b - a;
}
// Tempo w kg/tydzień z ostatnich 4 tygodni (regresja liniowa)
function pace(list) {
  const last = list[list.length - 1]?.date; if (!last) return null;
  const pts = list.filter((x) => x.date > addDays(last, -28));
  if (pts.length < 4 || daysBetween(pts[0].date, last) < 10) return null;
  const xs = pts.map((p) => daysBetween(pts[0].date, p.date)), ys = pts.map((p) => p.kg);
  const mx = sum(xs) / xs.length, my = sum(ys) / ys.length;
  const den = sum(xs.map((x) => (x - mx) ** 2)); if (!den) return null;
  return (sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / den) * 7;
}
export function bmiInfo(w, h) {
  if (!w || !h) return null;
  const b = w / ((h / 100) ** 2);
  const [label, cls] = b < 18.5 ? [L('niedowaga', 'underweight'), 'warn'] : b < 25 ? [L('w normie', 'healthy'), 'ok'] : b < 30 ? [L('nadwaga', 'overweight'), 'warn'] : [L('otyłość', 'obesity'), 'bad'];
  const m2 = (h / 100) ** 2;
  return { b, label, cls, lo: 18.5 * m2, hi: 24.9 * m2 };
}
// Pasek BMI 15–35 ze strefami i znacznikiem + zakres wagi w normie dla Twojego wzrostu
export function bmiScale(x, now) {
  const MIN = 15, MAX = 35, pos = (v) => ((Math.min(MAX, Math.max(MIN, v)) - MIN) / (MAX - MIN)) * 100;
  const zones = [[MIN, 18.5, '#38bdf8'], [18.5, 25, '#22c55e'], [25, 30, '#f5a524'], [30, MAX, '#f97316']];
  const toRange = now > x.hi ? L(`do górnej granicy normy: −${fmtNum(now - x.hi, 1)} kg`, `to the top of the range: −${fmtNum(now - x.hi, 1)} kg`)
    : now < x.lo ? L(`do normy: +${fmtNum(x.lo - now, 1)} kg`, `to the range: +${fmtNum(x.lo - now, 1)} kg`) : '';
  return `<div class="bmi-scale"><div class="bmi-bar">${zones.map(([a, b, c]) => `<i style="left:${pos(a)}%;width:${pos(b) - pos(a)}%;background:${c}"></i>`).join('')}<b style="left:${pos(x.b)}%" title="BMI ${fmtNum(x.b, 1)}"></b></div>
    <div class="bmi-ticks">${[18.5, 25, 30].map((v) => `<span style="left:${pos(v)}%">${fmtNum(v, 1)}</span>`).join('')}</div>
    <small class="muted">${L('norma dla Twojego wzrostu', 'healthy range for your height')}: <b>${fmtNum(x.lo, 0)}–${fmtNum(x.hi, 0)} kg</b>${toRange ? ` · ${toRange}` : ''}</small></div>`;
}
// Minuty ruchu (bieg + rower + inne) w dniach [a, b]
const moveMin = (a, b) => sum(['run', 'ride', 'act'].flatMap((k) => db.list(k)).filter((r) => r.data.date >= a && r.data.date <= b).map((r) => (Number(r.data.sec) || 0) / 60));

// Szacunki z wieku i płci (wzory populacyjne – orientacyjnie, nie pomiar):
// przemiana spoczynkowa (Mifflin–St Jeor), dzienne zapotrzebowanie z ruchu z ostatnich 4 tygodni, % tkanki tłuszczowej z BMI (Deurenberg)
function estimates(now, c) {
  const bmi0 = bmiInfo(now, c.height), head = `<div class="card-head"><h3>${L('Wskaźniki', 'Indicators')}</h3><button class="link-btn small" data-action="body-cfg">${L('wzrost i cel', 'height and goal')}</button></div>`;
  if (!bmi0) return `<section class="card bd-ind">${head}<p class="muted small">${L('Podaj wzrost, a zobaczysz BMI i zakres wagi w normie.', 'Add your height to see your BMI and healthy weight range.')}</p></section>`;
  const bmiHtml = `<div class="bd-bmi"><div class="be-item"><small>BMI</small><b>${fmtNum(bmi0.b, 1)}</b><span class="small bmi-${bmi0.cls}">${bmi0.label}</span></div>${bmiScale(bmi0, now)}</div>`;
  const age = c.born ? Number(today().slice(0, 4)) - Number(c.born) : null;
  if (!age || !c.sex) return `<section class="card bd-ind">${head}${bmiHtml}<p class="muted small">${L('Rok urodzenia i płeć pozwolą policzyć przemianę materii, zapotrzebowanie i % tkanki tłuszczowej.', 'Add your birth year and sex to also see metabolic rate, daily energy needs and estimated body fat.')} <button class="link-btn small" data-action="body-cfg">${L('Uzupełnij', 'Fill in')}</button></p></section>`;
  const male = c.sex === 'm';
  const bmr = 10 * now + 6.25 * c.height - 5 * age + (male ? 5 : -161);
  const wk = moveMin(addDays(today(), -27), today()) / 4;
  const [fac, lvl] = wk < 60 ? [1.2, L('mało ruchu', 'little exercise')] : wk < 150 ? [1.375, L('lekki ruch', 'light exercise')] : wk < 300 ? [1.55, L('umiarkowany ruch', 'moderate exercise')] : [1.725, L('dużo ruchu', 'a lot of exercise')];
  const bmi = now / ((c.height / 100) ** 2);
  const fat = 1.2 * bmi + 0.23 * age - 10.8 * (male ? 1 : 0) - 5.4;
  const [fLo, fHi] = male ? (age < 40 ? [8, 19] : age < 60 ? [11, 21] : [13, 24]) : (age < 40 ? [21, 32] : age < 60 ? [23, 33] : [24, 35]);
  const kcal = (v) => `${fmtNum(Math.round(v / 10) * 10, 0)} kcal`;
  return `<section class="card bd-ind">${head}${bmiHtml}<div class="body-est"><div class="be-item"><small>${L('Przemiana spoczynkowa', 'Resting metabolism')}</small><b>${kcal(bmr)}</b><span class="muted small">${L('tyle spala ciało w spoczynku', 'burned at rest')}</span></div>
    <div class="be-item"><small>${L('Dzienne zapotrzebowanie', 'Daily energy needs')}</small><b>${kcal(bmr * fac)}</b><span class="muted small">${lvl} · ${fmtNum(wk / 60, 1)} h ${L('tygodniowo', 'a week')}</span></div>
    <div class="be-item"><small>${L('Tkanka tłuszczowa (szac.)', 'Body fat (est.)')}</small><b>~${fmtNum(fat, 0)}%</b><span class="muted small">${L('typowo', 'typical')} ${fLo}–${fHi}% · ${L('z BMI, wieku i płci', 'from BMI, age and sex')}</span></div>
    <p class="muted small be-note">${L(`Wiek ${age} ${plural(age, 'rok', 'lata', 'lat')}, ${male ? 'mężczyzna' : 'kobieta'}. Wartości są szacunkowe, policzone ze wzorów dla całej populacji.`, `Age ${age}, ${male ? 'male' : 'female'}. These are estimates from population formulas.`)}</p></div></section>`;
}

// Obwody: ostatnia wartość i zmiana od pierwszego pomiaru
function girthsCard() {
  const short = (d) => `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}${d.slice(0, 4) !== today().slice(0, 4) ? ` ${d.slice(0, 4)}` : ''}`;
  const all = measures(), rows = Object.entries(GIRTHS()).map(([k, l]) => { const v = all.filter((x) => Number(x[k])); return v.length ? { l, first: v[0], last: v.at(-1), d: Number(v.at(-1)[k]) - Number(v[0][k]), now: Number(v.at(-1)[k]), n: v.length } : null; }).filter(Boolean);
  const add = `<button class="btn ghost sm" data-action="add-girth">${icon('plus', 16)} ${L('Dodaj obwody', 'Add measurements')}</button>`;
  if (!rows.length) return `<section class="card bd-girths"><h3>${L('Obwody', 'Measurements')}</h3><p class="muted small">${L('Zmierz się miarką raz w miesiącu. Obwody pokażą zmianę także wtedy, gdy waga stoi w miejscu.', 'Use a tape measure once a month. Measurements can show change even when your weight stays the same.')}</p><div class="bd-acts">${add}</div></section>`;
  return `<section class="card bd-girths"><div class="row-between"><h3>${L('Obwody', 'Measurements')}</h3>${add}</div>
    <ul class="bd-rows">${rows.map((r) => `<li><span>${r.l}<small class="muted">${short(r.last.date)}</small></span><b>${fmtNum(r.now, 1)} cm</b><span class="bd-d muted small">${r.n > 1 ? `<b>${signed(r.d, 'cm')}</b><small>${L('od', 'since')} ${short(r.first.date)}</small>` : L('pierwszy pomiar', 'first measurement')}</span></li>`).join('')}</ul></section>`;
}

export function render(p) {
  const list = entries(), c = bodyCfg(), t = today();
  if (!list.length) {
    return `<section class="card body-empty">${emptyState(L('Zważ się kilka razy w tygodniu, a zobaczysz, w którą stronę idzie waga i jak ma się do ruchu.', 'Weigh yourself a few times a week to see where your weight is heading and how it relates to exercise.'),
      `<div class="form-actions center"><button class="btn" data-action="add">${icon('plus', 18)} ${L('Pierwszy pomiar', 'First weigh-in')}</button><button class="btn ghost" data-action="body-cfg">${L('Wzrost i cel', 'Height and goal')}</button></div>`)}</section>
    <div class="grid-2">${girthsCard()}${picsCard()}</div>`;
  }
  const last = list[list.length - 1], now = trendAt(list, last.date);
  const ch30 = change(list, 30), ch90 = change(list, 90), pc = pace(list);
  // zakresy tylko wtedy, gdy historia jest na tyle długa, że coś zmieniają; wykres zaczyna się najwcześniej od pierwszego pomiaru
  const hist = daysBetween(list[0].date, t), ranges = [['3m', L('3 mies.', '3 mo')], ['1y', L('Rok', 'Year')], ['all', L('Wszystko', 'All')]].filter(([k]) => hist > (k === '1y' ? 365 : 90));
  const range = ranges.some(([k]) => k === p.r) ? p.r : '3m';
  const start = range === 'all' ? list[0].date : addDays(t, range === '1y' ? -364 : -90), from = [start, [list[0].date, addDays(t, -13)].sort()[0]].sort()[1];
  const span = daysBetween(from, t);
  // punkty: dziennie do ~200 dni, dalej tygodniowo (czytelniej i szybciej)
  const weekly = span > 200;
  const keys = []; for (let d = weekly ? weekStart(from) : from; d <= t; d = addDays(d, weekly ? 7 : 1)) keys.push(d);
  const raw = keys.map((d) => { const v = list.filter((x) => (weekly ? x.date >= d && x.date <= addDays(d, 6) : x.date === d)).map((x) => x.kg); return v.length ? sum(v) / v.length : null; });
  const trend = keys.map((d) => (d < list[0].date ? null : trendAt(list, weekly ? addDays(d, 6) : d, weekly ? 28 : 7)));
  const shown = [...raw, ...trend].filter((v) => v !== null);
  const goal = Number(c.goal) || null;
  let lo = Math.floor(Math.min(...shown, goal ?? Infinity) - 0.3), hi = Math.ceil(Math.max(...shown, goal ?? -Infinity) + 0.3);
  // linie co 1 kg (przy dużym zakresie co 2 albo 5); przy małym zakresie podpis przy każdej, dalej przy co drugiej
  const step = hi - lo <= 12 ? 1 : hi - lo <= 24 ? 2 : 5, every = hi - lo <= 4 ? 1 : 2;
  lo = Math.floor(lo / step) * step; hi = lo + Math.ceil((hi - lo) / (every * step)) * every * step;
  const series = [{ values: raw, color: 'rgba(20,184,166,.55)', dotsOnly: !weekly }, { values: trend, color: '#14b8a6', dots: false }];
  if (goal) series.push({ values: keys.map(() => goal), color: '#f5a524', dash: true });
  const labels = keys.map((d) => `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}`);
  const tips = keys.map((d, i) => (raw[i] !== null ? `${fmtDate(d, false)}${weekly ? ' (' + L('tydzień', 'week') + ')' : ''}: ${kg(raw[i])} · ${L('trend', 'trend')} ${kg(trend[i])}` : ''));
  const chart = shown.length ? lineChart({ series, labels, height: 240, yMin: lo, yMax: hi, yStep: step, yLabelEvery: every, yFmt: (v) => fmtNum(v, 0), labelEvery: Math.max(1, Math.round(keys.length / 6)), tips }) : emptyState(L("Brak pomiarów w tym okresie – wybierz dłuższy zakres.", "No weigh-ins in this period – pick a longer range."));

  // Tygodnie: średnia waga, zmiana, ruch
  const ws0 = weekStart(t);
  // ostatnie 26 tygodni (od najnowszego): średnia waga, zmiana do poprzedniego tygodnia z pomiarem, minuty ruchu
  const weeks = [...Array(26)].map((_, i) => addDays(ws0, -7 * i)).map((ws) => {
    const v = list.filter((x) => x.date >= ws && x.date <= addDays(ws, 6)).map((x) => x.kg);
    return { ws, avg: v.length ? sum(v) / v.length : null, n: v.length, mv: moveMin(ws, addDays(ws, 6)) };
  });
  weeks.forEach((w, i) => { const prev = weeks.slice(i + 1).find((x) => x.avg !== null); w.d = w.avg !== null && prev ? w.avg - prev.avg : null; });
  const wk = weeks.filter((w) => w.avg !== null).slice(0, 8);
  const maxMv = Math.max(60, ...wk.map((w) => w.mv));
  // Ruch a waga: tygodnie z ruchem ≥ mediany vs reszta (gdy jest z czego liczyć)
  const SHOWN = window.innerWidth > 720 ? Math.max(3, wk.length) : 5; // na komputerze tyle pomiarów, ile tygodni obok; resztę odsłania „Pokaż wszystkie”
  const pairs = weeks.filter((w) => w.d !== null);
  let insight = '';
  if (pairs.length >= 6) {
    const med = [...pairs.map((w) => w.mv)].sort((a, b) => a - b)[Math.floor(pairs.length / 2)];
    const hiW = pairs.filter((w) => w.mv >= med && w.mv > 0), loW = pairs.filter((w) => w.mv < med || w.mv === 0);
    if (hiW.length >= 2 && loW.length >= 2) {
      const a = sum(hiW.map((w) => w.d)) / hiW.length, b = sum(loW.map((w) => w.d)) / loW.length;
      insight = `<p class="body-insight">${icon('bolt', 16)} <span>${L(`W tygodniach z co najmniej <b>${fmtNum(med / 60, 1)} h</b> ruchu waga zmieniała się średnio o <b>${signed(a, 'kg', 2)}</b>, w pozostałych o <b>${signed(b, 'kg', 2)}</b>.`, `In weeks with at least <b>${fmtNum(med / 60, 1)} h</b> of exercise your weight changed by <b>${signed(a, 'kg', 2)}</b> on average, in the others by <b>${signed(b, 'kg', 2)}</b>.`)}</span></p>`;
    }
  }
  const goalLeft = goal ? now - goal : null;
  let eta = goal && pc && Math.sign(pc) === -Math.sign(goalLeft) && Math.abs(goalLeft) > 0.2 ? Math.ceil(Math.abs(goalLeft / pc)) : null;
  if (eta > 104) eta = null; // powyżej 2 lat to już nie prognoza

  // zmiana w stronę celu jest na zielono; bez celu kolor nic by nie mówił
  const tone = (d) => (!goal || Math.abs(d) < 0.05 || Math.abs(goalLeft) <= 0.2 ? '' : Math.sign(d) === -Math.sign(goalLeft) ? 'pos' : 'neg');
  const row = (l, v, cls = '') => `<li><span class="muted">${l}</span><b class="${cls}">${v}</b></li>`;
  const facts = [
    goal ? row(`${L('Do celu', 'To goal')} (${kg(goal)})`, Math.abs(goalLeft) <= 0.2 ? L('osiągnięty', 'reached') : `${signed(-goalLeft)}${eta ? `, ${L('ok.', 'about')} ${eta} ${plural(eta, 'tydzień', 'tygodnie', 'tygodni', ['week', 'weeks'])}` : ''}`) : '',
    ch30 !== null ? row(L('Ostatnie 30 dni', 'Last 30 days'), signed(ch30), tone(ch30)) : '',
    ch90 !== null && hist > 120 ? row(L('Ostatnie 90 dni', 'Last 90 days'), signed(ch90), tone(ch90)) : '',
    list.length > 1 ? row(`${L('Od', 'Since')} ${fmtDate(list[0].date, list[0].date.slice(0, 4) !== t.slice(0, 4))}`, signed(now - list[0].kg), tone(now - list[0].kg)) : '',
    pc !== null ? row(L('Tempo z 4 tygodni', '4-week pace'), signed(pc, L('kg/tydz.', 'kg/wk'), 2), tone(pc)) : '',
  ].join('');
  const all = measures();

  return `<section class="card bd-hero">
    <div class="bd-now"><small>${L('Waga', 'Weight')}</small><strong>${fmtNum(now, 1)} <span>kg</span></strong><p class="muted small">${L('Średnia z 7 dni. Ostatni pomiar', '7-day average. Last weigh-in')}: ${kg(last.kg)}, ${fmtDate(last.date, false)}</p>
      ${facts ? `<ul class="bd-facts-list">${facts}</ul>` : ''}</div>
    <div class="bd-plot">${ranges.length ? `<div class="seg sm">${ranges.map(([k, l]) => `<a href="#/${ROUTE}?r=${k}" class="${range === k ? 'on' : ''}">${l}</a>`).join('')}</div>` : ''}
    ${chart}
    <p class="chart-legend small muted"><span><i style="background:var(--mc, #14b8a6)"></i>${weekly ? L('trend (średnia 4 tygodni)', 'trend (4-week average)') : L('trend (średnia 7 dni)', 'trend (7-day average)')}</span><span><i class="dot" style="background:color-mix(in srgb, var(--mc, #14b8a6) 45%, transparent)"></i>${weekly ? L('średnia tygodnia', 'weekly average') : L('pomiar', 'weigh-in')}</span>${goal ? `<span><i class="dash"></i>${L('cel', 'goal')}</span>` : ''}</p></div></section>
  <div class="grid-2">${girthsCard()}${picsCard()}</div>
  <div class="grid-2">
    <section class="card"><h3>${L('Tygodnie: waga i ruch', 'Weeks: weight and exercise')}</h3>
      <ul class="body-weeks">${wk.map((w) => `<li><span class="bw-date">${Number(w.ws.slice(8))} ${MONTHS_SHORT[Number(w.ws.slice(5, 7)) - 1]}</span><b>${kg(w.avg)}</b><small class="${w.d === null ? 'muted' : { pos: 'bw-down', neg: 'bw-up' }[tone(w.d)] || 'muted'}">${w.d === null ? '' : signed(w.d)}</small>
        <span class="bw-move" title="${L('ruch w tym tygodniu', 'exercise this week')}"><span class="hbar"><span style="width:${Math.max(2, (w.mv / maxMv) * 100)}%"></span></span><small>${w.mv ? `${fmtNum(w.mv / 60, 1)} h` : '–'}</small></span></li>`).join('')}</ul>
      <p class="muted small">${L('Pasek pokazuje godziny ruchu: bieganie, rower i inne aktywności.', 'The bar shows hours of exercise: runs, rides and other activities.')}</p>${insight}</section>
    <section class="card"><h3>${L('Pomiary', 'Weigh-ins')} <span class="muted small">${all.length}</span></h3>
      <ul class="session-list body-list">${all.slice().reverse().slice(0, 60).map((x, i) => { const g = girthsOf(x).join(' · '); return `<li${i >= SHOWN ? ' hidden' : ''}><button data-action="open" data-id="${x.id}"><span class="run-date">${Number(x.date.slice(8))}<small>${MONTHS_SHORT[Number(x.date.slice(5, 7)) - 1]}${x.date.slice(0, 4) !== t.slice(0, 4) ? ` ’${x.date.slice(2, 4)}` : ''}</small></span>
        <span class="run-main"><b>${x.kg ? kg(x.kg) : L('Same obwody', 'Measurements only')}</b>${g ? `<small class="muted">${g}</small>` : ''}${x.note ? `<small class="muted">${esc(x.note)}</small>` : ''}</span></button></li>`; }).join('')}</ul>${all.length > SHOWN ? `<button type="button" class="btn ghost sm" data-body-all>${L('Pokaż wszystkie', 'Show all')}</button>` : ''}</section>
  </div>
  ${estimates(now, c)}`;
}

export function weighForm(x = {}, ctx, girths = false) {
  const prev = entries().slice(-1)[0];
  const G = GIRTHS(), open = girths || Object.keys(G).some((k) => x[k]);
  openModal(`<h2>${x.id ? `${L('Pomiar', 'Weigh-in')} · ${fmtDate(x.date, false)}` : L('Nowy pomiar', 'New weigh-in')}</h2><form class="form">
    <div class="row2"><label>${L('Waga (kg)', 'Weight (kg)')}<input name="kg" inputmode="decimal" enterkeyhint="done" value="${x.kg ? fmtNum(x.kg, 1) : ''}" placeholder="${prev ? fmtNum(prev.kg, 1) : L('np. 78,4', 'e.g. 78.4')}"${girths ? '' : ' autofocus'}></label>
      <label>${L('Data', 'Date')}<input type="date" name="date" value="${x.date || today()}" max="${today()}" required></label></div>
    <details class="bd-more"${open ? ' open' : ''}><summary>${L('Obwody w cm (opcjonalnie)', 'Measurements in cm (optional)')}</summary><div class="bd-gf">${Object.entries(G).map(([k, l], i) => `<label>${l}<input name="${k}" inputmode="decimal" value="${x[k] ? fmtNum(Number(x[k]), 1) : ''}"${girths && !i ? ' autofocus' : ''}></label>`).join('')}</div></details>
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. po urlopie, wieczorem', 'e.g. after holidays, evening')}"></label>    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f), w = num(d.kg);
        const g = Object.fromEntries(Object.keys(G).map((k) => [k, num(d[k]) || null])), filled = Object.keys(G).filter((k) => g[k]);
        if (d.kg.trim() ? !w || w < 20 || w > 400 : !filled.length) { toast(filled.length || d.kg.trim() ? L('Podaj wagę w kilogramach, np. 78,4', 'Enter the weight in kilograms, e.g. 78.4') : L('Wpisz wagę albo chociaż jeden obwód', 'Enter your weight or at least one measurement')); return; }
        const wrong = filled.find((k) => g[k] < 10 || g[k] > 300);
        if (wrong) { toast(L(`Sprawdź pole „${G[wrong]}”: obwód podaj w centymetrach`, `Check “${G[wrong]}”: enter it in centimetres`)); return; }
        // drugi wpis tego samego dnia uzupełnia pierwszy; pytamy tylko, gdy zmieniłby już wpisaną wagę
        const clash = db.get(`body:${d.date}`), other = clash && clash.id !== x.id ? clash.data : null, wasKg = Number(other?.kg) || null, kgNew = w ? Math.round(w * 10) / 10 : null;
        if (wasKg && kgNew && wasKg !== kgNew && !confirm(L(`Na ${fmtDate(d.date, false)} jest już pomiar (${fmtNum(wasKg, 1)} kg). Zastąpić go?`, `There is already a weigh-in on ${fmtDate(d.date, false)} (${fmtNum(wasKg, 1)} kg). Replace it?`))) return;
        if (x.id && x.date !== d.date) await db.remove(x.id); // zmiana daty = przeniesienie pomiaru
        await db.save('body', { ...(other || {}), date: d.date, kg: kgNew ?? wasKg, ...Object.fromEntries(Object.keys(G).map((k) => [k, g[k] ?? (Number(other?.[k]) || null)])), note: d.note.trim() || other?.note || '' }, `body:${d.date}`);
        closeModal(); ctx.rerender(); savedToast(L('Zapisano pomiar', 'Weigh-in saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć ten pomiar?', 'Delete this weigh-in?'))) { await db.remove(x.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

function cfgForm(ctx) {
  const c = bodyCfg();
  openModal(`<h2>${L('Twoje dane', 'Your details')}</h2><form class="form">
    <div class="row2"><label>${L('Wzrost (cm)', 'Height (cm)')}<input name="height" inputmode="numeric" value="${c.height || ''}" placeholder="${L('np. 180', 'e.g. 180')}"></label>
      <label>${L('Waga docelowa (kg, opcjonalnie)', 'Goal weight (kg, optional)')}<input name="goal" inputmode="decimal" value="${c.goal ? fmtNum(c.goal, 1) : ''}"></label></div>
    <div class="row2"><label>${L('Rok urodzenia (opcjonalnie)', 'Birth year (optional)')}<input name="born" inputmode="numeric" value="${c.born || ''}" placeholder="${L('np. 1992', 'e.g. 1992')}"></label>
      <label>${L('Płeć (opcjonalnie)', 'Sex (optional)')}<select name="sex"><option value="">–</option><option value="m"${c.sex === 'm' ? ' selected' : ''}>${L('mężczyzna', 'male')}</option><option value="f"${c.sex === 'f' ? ' selected' : ''}>${L('kobieta', 'female')}</option></select></label></div>
    <p class="muted small">${L('Wzrost – do BMI; wiek i płeć – do przemiany materii i % tkanki tłuszczowej. Cel – przerywana linia na wykresie.', 'Height: BMI; age and sex: metabolism and body fat. Goal: dashed line on the chart.')}</p>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target), h = num(d.height), g = num(d.goal), by = Math.round(num(d.born) || 0), ty = Number(today().slice(0, 4));
        await db.saveSettings({ ...M.settings(), body: { ...c, height: h && h > 80 && h < 250 ? h : null, goal: g && g > 20 && g < 400 ? g : null, born: by > ty - 110 && by <= ty - 12 ? by : null, sex: ['m', 'f'].includes(d.sex) ? d.sex : null } });
        closeModal(); ctx.rerender(); savedToast();
      };
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { history.replaceState(null, '', `#/${ROUTE}`); weighForm({}, ctx); }
  bindPics(el, ctx);
  el.querySelector('[data-body-all]')?.addEventListener('click', (e) => { el.querySelectorAll('.body-list li[hidden]').forEach((li) => { li.hidden = false; }); e.target.remove(); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (picsAction(t, ctx)) return;
    if (a === 'add') weighForm({}, ctx);
    else if (a === 'add-girth') weighForm({}, ctx, true);
    else if (a === 'import') stravaImportModal(ctx);
    else if (a === 'body-cfg') cfgForm(ctx);
    else if (a === 'open') { const r = db.get(t.dataset.id); if (r) weighForm({ id: r.id, ...r.data }, ctx); }
  });
}

// Do „Tygodnia w skrócie”: średnia waga w tygodniu
export function weekAvg(ws) {
  const v = entries().filter((x) => x.date >= ws && x.date <= addDays(ws, 6)).map((x) => x.kg);
  return v.length ? sum(v) / v.length : null;
}
