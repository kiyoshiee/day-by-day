// Podzakładka „Ciało” w Aktywnościach: waga (i opcjonalnie obwód pasa), trend, BMI, zestawienie z ruchem.
// Rekordy:     body:<data> -> { date, kg, waist?, note? }   (jeden pomiar na dzień – kolejny tego dnia nadpisuje)
// Ustawienia:  body = { height (cm), goal (kg) }
import * as db from '../db.js';
import * as M from '../model.js';
import { lineChart } from '../charts.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, addDays, fmtDate, esc, num, sum, fmtNum, weekStart, parseISO, MONTHS_SHORT } from '../util.js';
import { L, plural } from '../i18n.js';
import { stravaImportModal } from './sport.js';

const ROUTE = 'cialo';
export const bodyCfg = () => M.settings().body || {};
export const entries = () => db.list('body').map((r) => ({ id: r.id, ...r.data, kg: Number(r.data.kg) || null, waist: Number(r.data.waist) || null }))
  .filter((x) => x.date && x.kg).sort((a, b) => a.date.localeCompare(b.date));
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
  if (!c.height) return '';
  const age = c.born ? Number(today().slice(0, 4)) - Number(c.born) : null;
  if (!age || !c.sex) return `<p class="muted small body-est-hint">${L('Rok urodzenia i płeć pozwolą policzyć przemianę materii, zapotrzebowanie i % tkanki tłuszczowej.', 'Add your birth year and sex to also see metabolic rate, daily energy needs and estimated body fat.')} <button class="link-btn small" data-action="body-cfg">${L('Uzupełnij', 'Fill in')}</button></p>`;
  const male = c.sex === 'm';
  const bmr = 10 * now + 6.25 * c.height - 5 * age + (male ? 5 : -161);
  const wk = moveMin(addDays(today(), -27), today()) / 4;
  const [fac, lvl] = wk < 60 ? [1.2, L('mało ruchu', 'little exercise')] : wk < 150 ? [1.375, L('lekki ruch', 'light exercise')] : wk < 300 ? [1.55, L('umiarkowany ruch', 'moderate exercise')] : [1.725, L('dużo ruchu', 'a lot of exercise')];
  const bmi = now / ((c.height / 100) ** 2);
  const fat = 1.2 * bmi + 0.23 * age - 10.8 * (male ? 1 : 0) - 5.4;
  const [fLo, fHi] = male ? (age < 40 ? [8, 19] : age < 60 ? [11, 21] : [13, 24]) : (age < 40 ? [21, 32] : age < 60 ? [23, 33] : [24, 35]);
  const kcal = (v) => `${fmtNum(Math.round(v / 10) * 10, 0)} kcal`;
  return `<details class="card mu-played body-more"><summary><h3>${L('Kalorie i tkanka tłuszczowa', 'Calories and body fat')}</h3></summary><div class="body-est"><div class="be-item"><small>${L('Przemiana spoczynkowa', 'Resting metabolism')}</small><b>${kcal(bmr)}</b><span class="muted small">${L('tyle spala ciało w spoczynku', 'burned at rest')}</span></div>
    <div class="be-item"><small>${L('Dzienne zapotrzebowanie', 'Daily energy needs')}</small><b>${kcal(bmr * fac)}</b><span class="muted small">${lvl} · ${fmtNum(wk / 60, 1)} h ${L('tygodniowo', 'a week')}</span></div>
    <div class="be-item"><small>${L('Tkanka tłuszczowa (szac.)', 'Body fat (est.)')}</small><b>~${fmtNum(fat, 0)}%</b><span class="muted small">${L('typowo', 'typical')} ${fLo}–${fHi}% · ${L('z BMI, wieku i płci', 'from BMI, age and sex')}</span></div>
    <p class="muted small be-note">${L(`Wiek ${age} ${plural(age, 'rok', 'lata', 'lat')}, ${male ? 'mężczyzna' : 'kobieta'}. To wzory populacyjne – przybliżenie, nie pomiar.`, `Age ${age}, ${male ? 'male' : 'female'}. Population formulas – an approximation, not a measurement.`)}</p></div></details>`;
}

export function render(p) {
  const list = entries(), c = bodyCfg(), t = today();
  if (!list.length) {
    return `<section class="card body-empty">${emptyState(L('Trend (średnia z 7 dni), tempo zmian, BMI i waga a ruch.', 'Trend (7-day average), pace of change, BMI and weight vs exercise.'),
      `<div class="form-actions center"><button class="btn" data-action="add">${icon('plus', 18)} ${L('Pierwszy pomiar', 'First weigh-in')}</button><button class="btn ghost" data-action="body-cfg">${L('Wzrost i cel', 'Height and goal')}</button></div>`)}</section>`;
  }
  const last = list[list.length - 1], now = trendAt(list, last.date);
  const ch30 = change(list, 30), ch90 = change(list, 90), pc = pace(list);
  const bmi = bmiInfo(now, c.height);
  const range = ['3m', '1y', 'all'].includes(p.r) ? p.r : '3m';
  const from = range === 'all' ? list[0].date : addDays(t, range === '1y' ? -364 : -90);
  const span = daysBetween(from, t);
  // punkty: dziennie do ~200 dni, dalej tygodniowo (czytelniej i szybciej)
  const weekly = span > 200;
  const keys = []; for (let d = weekly ? weekStart(from) : from; d <= t; d = addDays(d, weekly ? 7 : 1)) keys.push(d);
  const raw = keys.map((d) => { const v = list.filter((x) => (weekly ? x.date >= d && x.date <= addDays(d, 6) : x.date === d)).map((x) => x.kg); return v.length ? sum(v) / v.length : null; });
  const trend = keys.map((d) => (d < list[0].date ? null : trendAt(list, weekly ? addDays(d, 6) : d, weekly ? 28 : 7)));
  const shown = [...raw, ...trend].filter((v) => v !== null);
  const goal = Number(c.goal) || null;
  let lo = Math.floor(Math.min(...shown, goal ?? Infinity) - 0.5), hi = Math.ceil(Math.max(...shown, goal ?? -Infinity) + 0.5);
  // linie co 1 kg (przy dużym zakresie co 2 albo 5), podpis co drugą; zakres wyrównany do pełnych podpisów
  const step = hi - lo <= 12 ? 1 : hi - lo <= 24 ? 2 : 5;
  lo = Math.floor(lo / step) * step; hi = lo + Math.ceil((hi - lo) / (2 * step)) * 2 * step;
  const series = [{ values: raw, color: 'rgba(20,184,166,.55)', dotsOnly: !weekly }, { values: trend, color: '#14b8a6', dots: false }];
  if (goal) series.push({ values: keys.map(() => goal), color: '#f5a524', dash: true });
  const labels = keys.map((d) => `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}`);
  const tips = keys.map((d, i) => (raw[i] !== null ? `${fmtDate(d, false)}${weekly ? ' (' + L('tydzień', 'week') + ')' : ''}: ${kg(raw[i])} · ${L('trend', 'trend')} ${kg(trend[i])}` : ''));
  const chart = shown.length ? lineChart({ series, labels, height: 200, yMin: lo, yMax: hi, yStep: step, yLabelEvery: 2, yFmt: (v) => fmtNum(v, 0), labelEvery: Math.max(1, Math.round(keys.length / 6)), tips }) : emptyState(L("Brak pomiarów w tym okresie – wybierz dłuższy zakres.", "No weigh-ins in this period – pick a longer range."));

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

  return `<div class="grid-4 kpis body-kpis">
    <div class="card kpi"><small>${L('Teraz (trend)', 'Now (trend)')}</small><strong class="kpi-txt">${kg(now)}</strong><span class="muted small">${L('ostatni pomiar', 'last weigh-in')}: ${kg(last.kg)} · ${fmtDate(last.date, false)}</span></div>
    <div class="card kpi"><small>${L('30 dni', '30 days')}</small><strong class="kpi-txt">${ch30 === null ? L('za wcześnie', 'too early') : signed(ch30)}</strong><span class="muted small">${ch30 === null ? `${L('wynik od', 'from')} ${fmtDate(addDays(list[0].date, 30), false)} · ` : ''}${pc !== null ? `${L('tempo', 'pace')} ${signed(pc, L('kg/tydz.', 'kg/wk'), 2)}` : L('za mało pomiarów na tempo', 'not enough data for pace')}</span></div>
    ${ch90 !== null ? `<div class="card kpi"><small>${L('90 dni', '90 days')}</small><strong class="kpi-txt">${signed(ch90)}</strong><span class="muted small">${L('od', 'since')} ${fmtDate(list[0].date, false)}: ${signed(now - list[0].kg)}</span></div>`
      : `<div class="card kpi"><small>${L('Od pierwszego pomiaru', 'Since first weigh-in')}</small><strong class="kpi-txt">${signed(now - list[0].kg)}</strong><span class="muted small">${fmtDate(list[0].date, false)}: ${kg(list[0].kg)} · ${list.length} ${plural(list.length, 'pomiar', 'pomiary', 'pomiarów', ['weigh-in', 'weigh-ins'])}</span></div>`}
    <div class="card kpi${bmi ? " bmi-kpi" : ""}"><div class="bk-main"><small>${goal ? L("Do celu", "To goal") : "BMI"}</small><strong class="kpi-txt">${goal ? (Math.abs(goalLeft) <= 0.2 ? ico('target') : signed(-goalLeft)) : bmi ? fmtNum(bmi.b, 1) : '–'}</strong><span class="muted small">${goal ? `${L('cel', 'goal')} ${kg(goal)}${eta ? ` · ${L('ok.', 'about')} ${eta} ${plural(eta, 'tydzień', 'tygodnie', 'tygodni', ['week', 'weeks'])}` : ''}${bmi ? ` · BMI ${fmtNum(bmi.b, 1)}` : ''}` : bmi ? `<span class="bmi-${bmi.cls}">${bmi.label}</span>` : `<button class="link-btn small" data-action="body-cfg">${L('podaj wzrost', 'add your height')}</button>`}</span></div>${bmi ? bmiScale(bmi, now) : ""}</div>
  </div>
  <section class="card body-chart"><div class="card-head"><h3>${L('Waga', 'Weight')}</h3><div class="seg sm">${[['3m', L('3 mies.', '3 mo')], ['1y', L('Rok', 'Year')], ['all', L('Wszystko', 'All')]].map(([k, l]) => `<a href="#/${ROUTE}?r=${k}" class="${range === k ? 'on' : ''}">${l}</a>`).join('')}</div></div>
    ${chart}
    <p class="chart-legend small muted"><span><i style="background:var(--mc, #14b8a6)"></i>${weekly ? L('trend (średnia 4 tygodni)', 'trend (4-week average)') : L('trend (średnia 7 dni)', 'trend (7-day average)')}</span><span><i class="dot" style="background:color-mix(in srgb, var(--mc, #14b8a6) 45%, transparent)"></i>${weekly ? L('średnia tygodnia', 'weekly average') : L('pomiar', 'weigh-in')}</span>${goal ? `<span><i class="dash"></i>${L('cel', 'goal')}</span>` : ''}<button class="link-btn small" data-action="body-cfg">${L('wzrost i cel', 'height and goal')}</button></p>
    ${insight}</section>
  <div class="grid-2">
    <section class="card"><h3>${L('Tygodnie: waga i ruch', 'Weeks: weight and exercise')}</h3>
      <ul class="body-weeks">${wk.map((w) => `<li><span class="bw-date">${Number(w.ws.slice(8))} ${MONTHS_SHORT[Number(w.ws.slice(5, 7)) - 1]}</span><b>${kg(w.avg)}</b><small class="${w.d === null ? 'muted' : w.d > 0.05 ? 'bw-up' : w.d < -0.05 ? 'bw-down' : 'muted'}">${w.d === null ? '' : signed(w.d)}</small>
        <span class="bw-move" title="${L('ruch w tym tygodniu', 'exercise this week')}"><span class="hbar"><span style="width:${Math.max(2, (w.mv / maxMv) * 100)}%"></span></span><small>${w.mv ? `${fmtNum(w.mv / 60, 1)} h` : '–'}</small></span></li>`).join('')}</ul>
      <p class="muted small">${L('Pasek = czas ruchu w tygodniu (bieg, rower, inne).', 'Bar = exercise time that week (runs, rides, other).')}</p></section>
    <section class="card"><h3>${L('Pomiary', 'Weigh-ins')} <span class="muted small">${list.length}</span></h3>
      <ul class="session-list body-list">${list.slice().reverse().slice(0, 60).map((x, i) => `<li${i >= SHOWN ? ' hidden' : ''}><button data-action="open" data-id="${x.id}"><span class="run-date">${Number(x.date.slice(8))}<small>${MONTHS_SHORT[Number(x.date.slice(5, 7)) - 1]}${x.date.slice(0, 4) !== t.slice(0, 4) ? ` ’${x.date.slice(2, 4)}` : ''}</small></span>
        <span class="run-main"><span><b>${kg(x.kg)}</b>${x.waist ? ` · ${L('pas', 'waist')} ${fmtNum(x.waist, 1)} cm` : ''}</span>${x.note ? `<small class="muted">${esc(x.note)}</small>` : ''}</span></button></li>`).join('')}</ul>${list.length > SHOWN ? `<button type="button" class="btn ghost sm" data-body-all>${L('Pokaż wszystkie', 'Show all')}</button>` : ''}</section>
  </div>
  ${estimates(now, c)}`;
}

export function weighForm(x = {}, ctx) {
  const prev = entries().slice(-1)[0];
  openModal(`<h2>${x.id ? `${L('Pomiar', 'Weigh-in')} · ${fmtDate(x.date, false)}` : L('Nowy pomiar', 'New weigh-in')}</h2><form class="form">
    <div class="row2"><label>${L('Waga (kg)', 'Weight (kg)')}<input name="kg" inputmode="decimal" enterkeyhint="done" required value="${x.kg ? fmtNum(x.kg, 1) : ''}" placeholder="${prev ? fmtNum(prev.kg, 1) : L('np. 78,4', 'e.g. 78.4')}" autofocus></label>
      <label>${L('Data', 'Date')}<input type="date" name="date" value="${x.date || today()}" max="${today()}" required></label></div>
    <label>${L('Obwód pasa (cm, opcjonalnie)', 'Waist (cm, optional)')}<input name="waist" inputmode="decimal" value="${x.waist ? fmtNum(x.waist, 1) : ''}"></label>
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. po urlopie, wieczorem', 'e.g. after holidays, evening')}"></label>    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f), w = num(d.kg);
        if (!w || w < 20 || w > 400) { toast(L('Podaj wagę w kilogramach, np. 78,4', 'Enter the weight in kilograms, e.g. 78.4')); return; }
        const clash = db.get(`body:${d.date}`);
        if (clash && clash.id !== x.id && !confirm(L(`Na ${fmtDate(d.date, false)} jest już pomiar (${fmtNum(Number(clash.data.kg), 1)} kg). Zastąpić go?`, `There is already a weigh-in on ${fmtDate(d.date, false)} (${fmtNum(Number(clash.data.kg), 1)} kg). Replace it?`))) return;
        if (x.id && x.date !== d.date) await db.remove(x.id); // zmiana daty = przeniesienie pomiaru
        await db.save('body', { date: d.date, kg: Math.round(w * 10) / 10, waist: num(d.waist) || null, note: d.note.trim() }, `body:${d.date}`);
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
  el.querySelector('[data-body-all]')?.addEventListener('click', (e) => { el.querySelectorAll('.body-list li[hidden]').forEach((li) => { li.hidden = false; }); e.target.remove(); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') weighForm({}, ctx);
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
