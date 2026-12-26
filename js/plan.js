// Plan roku (cykle 12-tygodniowe): karta na „Dziś” z krokami do odhaczenia w miejscu.
// Treść planu jest prywatna – leży w ustawieniach użytkownika (settings.plan), nie w kodzie.
// Kroki dnia zapisujemy w rekordzie plan:YYYY-MM-DD; magia, biegi i siła korzystają z istniejących modułów
// (sesje magii, biegi ze Stravy / odhaczenia, aktywności „Siła”), więc nic nie trzeba wpisywać dwa razy.

import * as db from './db.js';
import * as M from './model.js';
import { icon, toast } from './ui.js';
import { today, addDays, weekStart, parseISO, esc, pad, dm } from './util.js';
import { L, plural } from './i18n.js';
import { lateActions, lateAllBtn, bindLate } from './views/tasks.js';

export const plan = () => M.settings().plan || null;
const dayRec = (d) => db.get(`plan:${d}`)?.data || { date: d };
const saveDay = (d, patch) => db.save('plan', { ...dayRec(d), ...patch, date: d }, `plan:${d}`);
const diffDays = (a, b) => Math.round((parseISO(b) - parseISO(a)) / 864e5);
const toMin = (t) => { if (!t) return null; const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
const inWeek = (ws) => (x) => x >= ws && x <= addDays(ws, 6);

// Tydzień planu: 0..weeks-1; ujemny = rozgrzewka przed startem; >= weeks = po cyklu
export const weekIdx = (p, d) => Math.floor(diffDays(p.start, weekStart(d)) / 7);
const weekPlan = (p, wi) => (wi < 0 ? p.warmup || {} : p.weeksPlan?.[wi] || {});

const COLORS = { wake: '#f5a524', move: '#22c55e', magic: '#e879f9', invest: '#38bdf8' };

// --- dane ---
const magicMin = (d) => db.list('magic').filter((r) => r.data.date === d).reduce((s, r) => s + (Number(r.data.minutes) || 0), 0);
const magicWeek = (ws) => db.list('magic').filter((r) => inWeek(ws)(r.data.date)).reduce((s, r) => s + (Number(r.data.minutes) || 0), 0);
const runsWeek = (ws) => db.list('run').filter((r) => inWeek(ws)(r.data.date));
const strengthAll = () => db.list('act').filter((r) => r.data.plan);
const strengthWeek = (ws) => strengthAll().filter((r) => inWeek(ws)(r.data.date));
const investDone = () => { const m = {}; for (const r of db.list('plan')) for (const id of r.data.invest || []) m[id] = r.data.date; return m; };
const wakeOk = (p, d) => { const w = toMin(dayRec(d).wake), t = toMin(p.wake); return w != null && t != null && w <= t + 15; };
const dayDone = (p, d) => wakeOk(p, d) && magicMin(d) >= (p.magicMin || 10);
const callWho = (p, d) => { const n = Math.floor(diffDays('2024-01-01', weekStart(d)) / 7); return (p.calls || [])[n % Math.max(1, (p.calls || []).length)] || ''; };
const callDone = (ws) => db.list('plan').find((r) => inWeek(ws)(r.data.date) && r.data.call);

// Seria: kolejne dni z pobudką o czasie i minimum magii; urlop nie przerywa (i nie dolicza)
export function streak(p, d) {
  const first = p.warmupFrom || p.start;
  let n = 0, x = dayDone(p, d) ? d : addDays(d, -1);
  for (let i = 0; i < 800 && x >= first; i++, x = addDays(x, -1)) {
    if (M.isOff(x)) continue;
    if (!dayDone(p, x)) break;
    n++;
  }
  return n;
}

// Następna sesja siłowa w tygodniu: kolejność z planu tygodnia ('full' = całe ciało, kolejny dzień wyzwania; 'legs' = nogi)
const nextStrength = (wp, ws) => { const done = strengthWeek(ws).length, seq = wp.strength || []; return done < seq.length ? seq[done] : null; };
const fullDayNext = () => strengthAll().filter((r) => r.data.plan === 'full').length + 1;
const sLabel = (k, n) => (k === 'full' ? L(`Całe ciało · dzień ${n}`, `Full body · day ${n}`) : L('Nogi', 'Legs'));

function ring(pct, color, label, sub) {
  const r = 19, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, pct));
  return `<div class="pc-ring" title="${esc(sub)}"><svg viewBox="0 0 48 48" width="48" height="48" aria-hidden="true"><circle cx="24" cy="24" r="${r}" fill="none" stroke="var(--line)" stroke-width="5"/>
    <circle cx="24" cy="24" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(c * v).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 24 24)"/></svg>
    <span><b>${esc(label)}</b><small>${esc(sub)}</small></span></div>`;
}

const step = (key, done, color, title, sub, ctrl) => `<li class="pc-step${done ? ' done' : ''}" data-step="${key}" style="--c:${color}">
  <span class="pc-dot">${done ? icon('check', 14) : ''}</span><span class="pc-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span><span class="pc-ctrl">${ctrl}</span></li>`;

// --- przegląd tygodnia (niedziela; zaległy – do środy) ---
export const review = (ws) => db.get(`planrev:${ws}`)?.data || null;
const saveReview = (ws, patch) => db.save('planrev', { ...(review(ws) || {}), ...patch, week: ws }, `planrev:${ws}`);

// Liczby tygodnia z danych – podstawa przeglądu i strony Cele
export function weekStats(p, ws) {
  const wi = weekIdx(p, ws), wp = weekPlan(p, wi);
  const last = [...Array(7)].map((_, i) => addDays(ws, i)).filter((x) => x <= today());
  const runs = runsWeek(ws), inv = p.invest || [], invD = investDone();
  const invWeek = inv.filter((x) => x.w === wi + 1);
  return {
    wake: last.filter((x) => wakeOk(p, x)).length, days: last.length,
    runs: runs.length, long: Math.max(0, ...runs.map((r) => Number(r.data.km) || 0)), longGoal: longKm(p, ws) || null,
    strength: strengthWeek(ws).length, strengthGoal: (wp.strength || []).length,
    magic: magicWeek(ws), magicGoal: p.magicWeek || 210,
    invest: inv.filter((x) => invD[x.id] && inWeek(ws)(invD[x.id])).length, investGoal: invWeek.length,
    call: callDone(ws)?.data.call || null,
  };
}
// Dzień długiego biegu: settings.run.longDay 0 = poniedziałek … 6 = niedziela; brak = w rytmie co 2 dni od ostatniego biegu
const RUN_EVERY = 2;
export const longDay = () => M.settings().run?.longDay ?? null;
export function nextRun() {
  const t = today(), last = db.list('run').map((r) => r.data.date).filter((x) => x && x <= t).sort().pop();
  const x = last ? addDays(last, RUN_EVERY) : t;
  return x < t ? t : x;
}
// Dni biegowe tygodnia w rytmie co 2 dni od ostatniego biegu; urlop pomijamy
export function runDays(ws) {
  const from = nextRun(), end = addDays(ws, 6), skip = Math.max(0, Math.ceil(diffDays(from, ws) / RUN_EVERY)), out = [];
  for (let d = addDays(from, skip * RUN_EVERY); d <= end; d = addDays(d, RUN_EVERY)) if (!M.isOff(d)) out.push(d);
  return out;
}
// Długi: wybrany dzień tygodnia albo ostatni dzień biegowy; null, gdy w tym tygodniu już żaden nie wypada
function longDate(ws) {
  const days = runDays(ws), last = days[days.length - 1] || null;
  if (longDay() == null) return last;
  const d = addDays(ws, longDay());
  if (M.isOff(d)) return last;
  return d >= today() ? d : days[0] || null; // przegapiony przechodzi na najbliższy dzień biegowy
}
// Kilometry długiego w tygodniu: ręczna poprawka, plan, a po jego końcu tydzień zejścia z obciążenia przed startem
export const runFix = (ws) => M.settings().run?.fix?.[ws] || {};
export function longKm(p, ws) {
  const wi = weekIdx(p, ws), n = p.weeks || 12, race = M.settings().run?.race?.date;
  if (Number(runFix(ws).long) > 0) return Number(runFix(ws).long);
  if (wi < n) return Number(weekPlan(p, wi).long) || 0;
  return race && addDays(ws, 7) === weekStart(race) ? Math.round((Number(weekPlan(p, n - 1).long) || 0) * 0.6) : 0;
}
// Długi bieg tygodnia: ile km, którego dnia i czy już zrobiony; przed początkiem planu (albo rozgrzewki) nie ma żadnego
export function longRun(p, ws) {
  const km = longKm(p, ws);
  if (!km || addDays(ws, 6) < (p.warmupFrom || p.start)) return null;
  const best = Math.max(0, ...runsWeek(ws).map((r) => Number(r.data.km) || 0));
  return { km, date: longDate(ws), best, done: best >= km };
}
// Słupki: najdłuższy bieg tygodnia, kreska: plan (Cele i Bieganie)
export function longChart(p, stats) {
  const t = today(), cur = weekStart(t), n = p.weeks || 12, f = (v) => v.toLocaleString(L('pl', 'en'), { maximumFractionDigits: 1 });
  return `<div class="gl-weeks">${[...Array(n)].map((_, i) => {
    const ws = addDays(p.start, i * 7), s = stats?.[i] || weekStats(p, ws), g = longKm(p, ws);
    const tip = `${dm(ws)}–${dm(addDays(ws, 6))}: ${s.long ? L(`${f(s.long)} z ${f(g)} km`, `${f(s.long)} of ${f(g)} km`) : L(`plan ${f(g)} km`, `plan ${f(g)} km`)}`;
    return `<span class="${ws === cur ? 'cur' : ''}${ws > t ? ' fut' : ''}" data-tip="${esc(tip)}" aria-label="${esc(tip)}" tabindex="0"><i style="height:${Math.min(100, (s.long / 21.1) * 100)}%"></i><em style="bottom:${(g / 21.1) * 100}%"></em><small>${i + 1}</small></span>`;
  }).join('')}</div>`;
}
const fmtKm = (v) => (v ? v.toLocaleString('pl', { maximumFractionDigits: 1 }) : '0');
const statsLine = (s) => [
  L(`pobudka o czasie ${s.wake}/${s.days}`, `on-time wake-ups ${s.wake}/${s.days}`),
  L(`bieg ${s.runs}/3${s.longGoal ? ` (długi ${fmtKm(s.long)}/${s.longGoal} km)` : ''}`, `runs ${s.runs}/3${s.longGoal ? ` (long ${fmtKm(s.long)}/${s.longGoal} km)` : ''}`),
  s.strengthGoal ? L(`siła ${s.strength}/${s.strengthGoal}`, `strength ${s.strength}/${s.strengthGoal}`) : '',
  L(`magia ${s.magic}/${s.magicGoal} min`, `magic ${s.magic}/${s.magicGoal} min`),
  s.investGoal ? L(`inwestowanie ${s.invest}/${s.investGoal}`, `investing ${s.invest}/${s.investGoal}`) : '',
  s.call ? L(`telefon: ${s.call} ✓`, `call: ${s.call} ✓`) : L('telefon –', 'call –'),
].filter(Boolean);

// Niezrobione zadania z terminem w przeszłości – w przeglądzie jednym kliknięciem na dziś / jutro / dzień
function lateTasksHtml() {
  if (!M.moduleOn('zadania')) return '';
  const t = today(), late = db.list('task').filter((x) => !x.data.done && x.data.due && x.data.due < t).sort((a, b) => a.data.due.localeCompare(b.data.due));
  if (!late.length) return '';
  return `<div class="pc-late"><p class="pc-late-h"><b>${L('Niezrobione zadania', 'Unfinished tasks')}</b> <span class="muted">${late.length}</span> ${lateAllBtn(late.length)}</p>
    <ul>${late.slice(0, 6).map((x) => `<li><span>${esc(x.data.title)}</span>${lateActions(x.id)}</li>`).join('')}</ul>${late.length > 6 ? `<a class="small muted" href="#/kalendarz?v=tasks">${L(`i ${late.length - 6} więcej →`, `and ${late.length - 6} more →`)}</a>` : ''}</div>`;
}
function reviewHtml(p, rws, late) {
  const s = weekStats(p, rws), nwi = weekIdx(p, addDays(rws, 7)), nwp = weekPlan(p, nwi);
  const nextInv = (p.invest || []).filter((x) => x.w === nwi + 1).map((x) => x.t);
  const sugg = [nwp.magic ? L(`Magia: ${nwp.magic}`, `Magic: ${nwp.magic}`) : '', nwp.long ? L(`Długi bieg ${nwp.long} km`, `Long run ${nwp.long} km`) : '', nextInv[0] || ''].filter(Boolean);
  const r = review(rws) || {};
  return `<form class="pc-review" data-review="${rws}">
    <p class="eyebrow">${late ? L('Zaległy przegląd tygodnia', 'Overdue weekly review') : L('Niedziela · przegląd tygodnia (10 min)', 'Sunday · weekly review (10 min)')}</p>
    <ul class="pc-stats">${statsLine(s).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${lateTasksHtml()}
    <label>${L('Co poszło do przodu?', 'What moved forward?')}<textarea name="moved" rows="2">${esc(r.moved || '')}</textarea></label>
    <label>${L('Co nie poszło – i dlaczego?', 'What didn’t – and why?')}<textarea name="notMoved" rows="2">${esc(r.notMoved || '')}</textarea></label>
    <label>${L('Zwycięstwo tygodnia', 'Win of the week')}<input name="win" value="${esc(r.win || '')}" placeholder="${L('jedna rzecz, z której jesteś zadowolony', 'one thing you’re glad about')}"></label>
    <label>${L('3 najważniejsze rzeczy na przyszły tydzień', 'Top 3 for next week')}</label>
    <div class="pc-top-in">${[0, 1, 2].map((i) => `<input name="t${i + 1}" value="${esc(r.top?.[i] || '')}" placeholder="${esc(sugg[i] || '')}">`).join('')}</div>
    <div class="pc-rev-foot"><small class="muted">${L('Puste pole = podpowiedź z planu.', 'Empty = the hint from the plan.')}</small><button class="btn sm">${L('Zapisz przegląd', 'Save review')}</button></div>
  </form>`;
}

// Priorytety bieżącego tygodnia = „3 najważniejsze” z przeglądu poprzedniego tygodnia
function topHtml(ws) {
  const pws = addDays(ws, -7), r = review(pws);
  if (!r?.top?.length) return '';
  return `<div class="pc-top"><p class="eyebrow">${L('Priorytety tygodnia', 'This week’s priorities')}</p><ul>${r.top.map((x, i) => `<li><button class="tick sm${r.topDone?.[i] ? ' on' : ''}" data-plan="top" data-ws="${pws}" data-i="${i}" aria-label="${esc(x)}">${icon('check', 14)}</button><span class="${r.topDone?.[i] ? 'done' : ''}">${esc(x)}</span></li>`).join('')}</ul></div>`;
}

export function planCard(d) {
  const p = plan();
  if (!p || !p.start) return '';
  const wi = weekIdx(p, d);
  const firstDay = p.warmupFrom || p.start;
  if (d < firstDay || wi >= (p.weeks || 12)) return '';
  const ws = weekStart(d), wp = weekPlan(p, wi), rec = dayRec(d), weak = !!rec.weak, isT = d === today();
  const off = M.isOff(d);
  // --- nagłówek ---
  const head = wi < 0
    ? L(`Rozgrzewka · start za ${diffDays(today(), p.start)} ${plural(diffDays(today(), p.start), 'dzień', 'dni', 'dni')}`, `Warm-up · starts in ${diffDays(today(), p.start)} days`)
    : L(`${p.cycle || 'C1'} · tydzień ${wi + 1} z ${p.weeks || 12}`, `${p.cycle || 'C1'} · week ${wi + 1} of ${p.weeks || 12}`);
  const st = streak(p, d);
  // --- pierścienie tygodnia ---
  const wakeDays = [...Array(7)].map((_, i) => addDays(ws, i)).filter((x) => x <= today() && wakeOk(p, x)).length;
  const runs = runsWeek(ws), runN = runs.length, longKm = Math.max(0, ...runs.map((r) => Number(r.data.km) || 0));
  const sN = strengthWeek(ws).length, sT = (wp.strength || []).length;
  const mW = magicWeek(ws), mT = p.magicWeek || 210;
  const inv = p.invest || [], invD = investDone(), invWeek = inv.filter((x) => x.w === wi + 1), invWeekDone = invWeek.filter((x) => invD[x.id]).length;
  const rings = `<div class="pc-rings">
    ${ring(wakeDays / 7, COLORS.wake, L('Poranek', 'Morning'), L(`${wakeDays}/7 o czasie`, `${wakeDays}/7 on time`))}
    ${ring((Math.min(runN, 3) + Math.min(sN, sT)) / (3 + sT), COLORS.move, L('Ruch', 'Training'), L(`bieg ${runN}/3 · siła ${sN}/${sT}`, `run ${runN}/3 · strength ${sN}/${sT}`))}
    ${ring(mW / mT, COLORS.magic, L('Magia', 'Magic'), `${mW}/${mT} min`)}
    ${ring(invWeek.length ? invWeekDone / invWeek.length : (wi < 0 ? 0 : 1), COLORS.invest, L('Inwestowanie', 'Investing'), invWeek.length ? `${invWeekDone}/${invWeek.length}` : '—')}
  </div>`;
  // --- kroki dnia ---
  const steps = [];
  // 1. pobudka
  const wake = rec.wake;
  steps.push(step('wake', wakeOk(p, d), COLORS.wake, wake ? L(`Pobudka ${wake}`, `Woke up ${wake}`) : L('Pobudka', 'Wake up'),
    wake ? (wakeOk(p, d) ? L(`cel ${p.wake} ✓`, `goal ${p.wake} ✓`) : L(`cel ${p.wake} – jutro się uda`, `goal ${p.wake} – tomorrow`)) : L(`cel ${p.wake}`, `goal ${p.wake}`),
    wake ? `<button class="link-btn small muted" data-plan="wake-clear">${L('zmień', 'change')}</button>`
      : `${isT ? `<button class="btn sm pc-main" data-plan="wake">${L('Wstałem', 'I\'m up')}</button>` : ''}<input type="time" class="pc-time" data-plan="wake-set" aria-label="${L('Godzina pobudki', 'Wake-up time')}" title="${L('albo wpisz godzinę', 'or type the time')}">`));
  // 2. magia
  const mm = magicMin(d), mGoal = weak ? (p.magicMin || 10) : (p.magicDay || 30);
  steps.push(step('magic', mm >= (p.magicMin || 10), COLORS.magic, L(`Magia przy macie · ${mm}/${mGoal} min`, `Magic at the mat · ${mm}/${mGoal} min`),
    esc(wp.magic || ''), `<button class="btn ghost sm" data-plan="magic" data-min="10">+10</button><button class="btn ghost sm" data-plan="magic" data-min="30">+30</button>`));
  // 3. trening (tydzień): bieg + siła
  const ranToday = runs.some((r) => r.data.date === d), quickToday = runs.some((r) => r.data.date === d && r.data.quick);
  const sToday = strengthWeek(ws).find((r) => r.data.date === d), sNext = nextStrength(wp, ws);
  const runSub = `${L(`bieg ${runN}/3`, `run ${runN}/3`)}${wp.long ? L(` · długi ${longKm ? longKm.toLocaleString('pl', { maximumFractionDigits: 1 }) : 0}/${wp.long} km`, ` · long ${longKm}/${wp.long} km`) : ''}`;
  const sSub = sToday ? L(`dziś: ${esc(sToday.data.sport)}`, `today: ${esc(sToday.data.sport)}`) : sNext ? L(`siła ${sN}/${sT} · następna: ${sLabel(sNext, fullDayNext())}`, `strength ${sN}/${sT} · next: ${sLabel(sNext, fullDayNext())}`) : (sT ? L(`siła ${sN}/${sT} ✓`, `strength ${sN}/${sT} ✓`) : '');
  steps.push(step('move', ranToday || !!sToday, COLORS.move, weak ? L('Trening · wersja lekka: 20 min spokojnie albo 10 min rozciągania', 'Training · light: 20 min easy or 10 min stretching') : L('Trening', 'Training'),
    [runSub, sSub].filter(Boolean).join('<br>'),
    `<button class="btn ghost sm${ranToday ? ' on' : ''}" data-plan="run"${ranToday && !quickToday ? ' disabled' : ''}>${L('Bieg', 'Run')}${ranToday ? ' ✓' : ''}</button>${sToday ? `<button class="btn ghost sm on" data-plan="strength-undo" data-id="${sToday.id}">${L('Siła ✓', 'Strength ✓')}</button>` : sNext ? `<button class="btn ghost sm" data-plan="strength" data-k="${sNext}">${L('Siła', 'Strength')}</button>` : ''}`));
  // 4. inwestowanie: następna pozycja z listy
  const nextInv = inv.find((x) => !invD[x.id]), invToday = inv.filter((x) => invD[x.id] === d);
  if (nextInv || invToday.length) {
    steps.push(step('invest', invToday.length > 0, COLORS.invest, nextInv ? esc(nextInv.t) : L('Lista nauki skończona', 'Learning list done'),
      [invToday.length ? L(`dziś: ${invToday.map((x) => esc(x.t)).join(', ')}`, `today: ${invToday.map((x) => esc(x.t)).join(', ')}`) : '', invWeek.length ? L(`w tym tygodniu ${invWeekDone}/${invWeek.length}`, `this week ${invWeekDone}/${invWeek.length}`) : ''].filter(Boolean).join(' · '),
      `${invToday.length ? `<button class="link-btn small muted" data-plan="invest-undo">${L('cofnij', 'undo')}</button>` : ''}${nextInv ? `<button class="btn ghost sm" data-plan="invest" data-id="${esc(nextInv.id)}">${L('Zrobione', 'Done')}</button>` : ''}`));
  }
  // 5. telefon do rodziny: od piątku, aż do odhaczenia
  const cd = callDone(ws), who = callWho(p, d), dow = (parseISO(d).getDay() + 6) % 7;
  if (who && ((dow >= 4 && !cd) || cd?.data.date === d)) {
    steps.push(step('call', !!cd, '#fb7185', cd ? L(`Telefon: ${esc(cd.data.call)} ✓`, `Call: ${esc(cd.data.call)} ✓`) : L(`Zadzwoń: ${esc(who)}`, `Call: ${esc(who)}`),
      cd ? '' : L('raz w tygodniu, na zmianę', 'once a week, taking turns'),
      cd ? `<button class="link-btn small muted" data-plan="call-undo">${L('cofnij', 'undo')}</button>` : `<button class="btn ghost sm" data-plan="call" data-who="${esc(who)}">${L('Zrobione', 'Done')}</button>`));
  }
  const doneAll = dayDone(p, d);
  // przegląd: w niedzielę za bieżący tydzień; pon–śr – zaległy za poprzedni (jeśli plan już wtedy trwał)
  const pws = addDays(ws, -7);
  let revBlock = '';
  if (dow === 6 && !review(ws)?.done) revBlock = reviewHtml(p, ws, false);
  else if (dow <= 2 && !review(pws)?.done && addDays(pws, 6) >= firstDay) revBlock = reviewHtml(p, pws, true);
  else if (dow === 6 && review(ws)?.done) revBlock = `<p class="pc-rev-done">${L('Przegląd tygodnia zapisany ✓', 'Weekly review saved ✓')} <button class="link-btn small muted" data-plan="rev-edit" data-ws="${ws}">${L('edytuj', 'edit')}</button></p>`;
  return `<section class="card plan-card${doneAll ? ' all-done' : ''}" id="plan-card">
    <div class="pc-head"><div><p class="eyebrow">${esc(p.title || 'Plan')}${off ? ` · ${L('urlop', 'break')}` : ''}</p><h3>${head}</h3></div>
      <div class="pc-head-r">${st ? `<span class="pc-streak" title="${L('Dni z rzędu: pobudka o czasie i magia', 'Days in a row: on-time wake-up and magic')}">${icon('flame', 16)} ${st}</span>` : ''}
      <button class="chip pc-weak${weak ? ' on' : ''}" data-plan="weak" title="${L('Wersje minimum kroków na dziś', 'Minimum versions of today’s steps')}">${L('Słaby dzień', 'Low-energy day')}</button></div></div>
    ${revBlock}
    ${rings}
    ${topHtml(ws)}
    <ul class="pc-steps">${steps.join('')}</ul>
    ${doneAll ? `<p class="pc-yay">${L('Dzień zaliczony. Tak się buduje rok.', 'Day done. This is how a year gets built.')}</p>` : ''}
  </section>`;
}

const nowHM = () => { const n = new Date(); return `${pad(n.getHours())}:${pad(n.getMinutes())}`; };

export function bindPlan(el, d, after) {
  const redraw = () => { const c = el.querySelector('#plan-card'); if (c) c.outerHTML = planCard(d); after?.(); };
  bindLate(el, { rerender: redraw });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.plan === 'wake-set' && t.value) { await saveDay(d, { wake: t.value }); redraw(); }
  });
  // Przegląd tygodnia: zapis formularza na karcie
  el.addEventListener('submit', async (e) => {
    const f = e.target.closest('form[data-review]');
    if (!f) return;
    e.preventDefault(); e.stopPropagation();
    const g = (n) => f.elements.namedItem(n)?.value.trim() || '';
    const gt = (n) => { const i = f.elements.namedItem(n); return (i?.value.trim() || i?.placeholder || '').trim(); }; // puste = podpowiedź z planu
    const top = [gt('t1'), gt('t2'), gt('t3')].filter(Boolean);
    if (!top.length) { toast(L('Wpisz choć jedną rzecz na przyszły tydzień', 'Add at least one thing for next week')); return; }
    await saveReview(f.dataset.review, { moved: g('moved'), notMoved: g('notMoved'), win: g('win'), top, topDone: [], done: true, at: today() });
    toast(L('Przegląd zapisany. Dobrego tygodnia!', 'Review saved. Have a good week!'));
    redraw();
  }, true);
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-plan]');
    if (!t || t.tagName === 'INPUT') return;
    const a = t.dataset.plan, rec = dayRec(d), p = plan();
    if (a === 'wake') await saveDay(d, { wake: nowHM() });
    else if (a === 'wake-clear') await saveDay(d, { wake: null });
    else if (a === 'weak') await saveDay(d, { weak: !rec.weak });
    else if (a === 'magic') { await db.save('magic', { date: d, minutes: Number(t.dataset.min), tricks: [], learned: '', links: '' }); toast(L(`+${t.dataset.min} min magii`, `+${t.dataset.min} min of magic`)); }
    else if (a === 'run') {
      const quick = db.list('run').filter((r) => r.data.date === d && r.data.quick);
      if (quick.length) for (const r of quick) await db.remove(r.id); else await db.save('run', { date: d, km: 0, sec: 0, quick: true });
    } else if (a === 'strength') {
      const k = t.dataset.k, n = fullDayNext();
      await db.save('act', { date: d, time: '', sport: k === 'full' ? L(`Siła · całe ciało (dzień ${n})`, `Strength · full body (day ${n})`) : L('Siła · nogi', 'Strength · legs'), sec: 0, km: null, name: '', note: '', plan: k, planDay: k === 'full' ? n : null });
    } else if (a === 'strength-undo') await db.remove(t.dataset.id);
    else if (a === 'invest') await saveDay(d, { invest: [...(rec.invest || []), t.dataset.id] });
    else if (a === 'invest-undo') { const list = rec.invest || []; await saveDay(d, { invest: list.slice(0, -1) }); }
    else if (a === 'call') await saveDay(d, { call: t.dataset.who });
    else if (a === 'call-undo') await saveDay(d, { call: null });
    else if (a === 'top') { const r = review(t.dataset.ws) || {}; const done = [...(r.topDone || [])]; const i = Number(t.dataset.i); done[i] = !done[i]; await saveReview(t.dataset.ws, { topDone: done }); }
    else if (a === 'rev-edit') await saveReview(t.dataset.ws, { done: false });
    else return;
    const wasDone = el.querySelector('#plan-card')?.classList.contains('all-done');
    redraw();
    if (!wasDone && p && dayDone(p, d)) toast(L('Dzień zaliczony', 'Day done'));
  });
}

// Trening siłowy z „Dziś” (nawyk Workout): ten sam zapis co przycisk w planie – kolejny z tygodniowej sekwencji
export const strengthOn = (d) => strengthAll().find((r) => r.data.date === d) || null;
export async function toggleStrength(d) {
  const had = strengthOn(d);
  if (had) { await db.remove(had.id); return false; }
  const p = M.settings().plan || {}, ws = weekStart(d);
  let k = 'full';
  try { k = nextStrength(weekPlan(p, weekIdx(p, ws)), ws) || 'full'; } catch { /* bez planu */ }
  const n = fullDayNext();
  await db.save('act', { date: d, time: '', sport: k === 'full' ? L(`Siła · całe ciało (dzień ${n})`, `Strength · full body (day ${n})`) : L('Siła · nogi', 'Strength · legs'), sec: 0, km: null, name: '', note: '', plan: k, planDay: k === 'full' ? n : null });
  return true;
}
