// Bieganie pod start: ten tydzień vs zeszły, cel tygodniowy, seria tygodni z biegiem,
// start z odliczaniem i przewidywane czasy (wzór Riegla: T2 = T1 · (D2/D1)^1.06).
// Ustawienia w settings.run = { goalKm, race: { name, date, km, note } }.
import * as M from './model.js';
import * as db from './db.js';
import { icon, ico, openModal, closeModal, savedToast, deletedToast, formData } from './ui.js';
import { today, addDays, weekStart, parseISO, esc, num, fmtNum, fmtDuration, fmtPace, sum, fmtDate, dm } from './util.js';
import { L, plural } from './i18n.js';
import { plan, weekIdx, longRun, longDay, longChart, runDays, runFix, schedWeek, schedState } from './plan.js';

const cfg = () => M.settings().run || {};
const DIST = [[1, '1 km'], [5, '5 km'], [10, '10 km'], [15, '15 km'], [21.0975, () => L('Półmaraton', 'Half marathon')], [30, '30 km'], [42.195, () => L('Maraton', 'Marathon')]];
const lbl = (x) => (typeof x === 'function' ? x() : x);

const runs = () => db.list('run').map((r) => ({ ...r.data, km: Number(r.data.km) || 0, sec: Number(r.data.sec) || 0 }))
  .filter((r) => r.km > 0 && !r.quick);
const okPace = (r) => r.sec > 0 && r.sec / r.km >= 150 && r.sec / r.km <= 1500 && !r.noRec;
const kmIn = (all, from, to) => sum(all.filter((r) => r.date >= from && r.date <= to).map((r) => r.km));

// Przewidywane czasy z najlepszego wysiłku ostatnich 120 dni (całe biegi ≥ 3 km i odcinki „be” z tras).
// Wykładnik 1,08 (ostrożniej niż klasyczne 1,06 – dla amatorów Riegel bywa zbyt optymistyczny).
// Dystans dłuższy niż 1,25 × najdłuższy bieg z tego okresu: bez prognozy („jeszcze za daleko”).
export function predictions(all = runs(), from = addDays(today(), -120)) {
  const efforts = [];
  for (const r of all.filter((x) => x.date >= from && okPace(x))) {
    if (r.km >= 3) efforts.push({ km: r.km, sec: r.sec, run: r });
    for (const [d, s] of Object.entries(r.be || {})) if (s > 0) efforts.push({ km: Number(d), sec: Number(s), run: r });
  }
  const solid = efforts.filter((e) => e.km >= 3); // prognoza z wysiłków od 3 km; krótszy odcinek liczy się tylko dla swojego dystansu
  if (!solid.length) return [];
  const longest = Math.max(...all.filter((x) => x.date >= from).map((x) => x.km));
  return DIST.map(([d, l]) => {
    if (d > longest * 1.25) return { d, label: lbl(l), sec: null, longest };
    const near = efforts.filter((e) => (e.km >= 3 && e.km >= d / 3) || e.km === d);
    const pool = near.length ? near : solid;
    const best = pool.map((e) => ({ e, sec: e.sec * Math.pow(d / e.km, 1.08) })).sort((a, b) => a.sec - b.sec)[0];
    return { d, label: lbl(l), sec: best.sec, src: best.e, longest }; // src: bieg albo odcinek, z którego liczona jest prognoza
  });
}
const farTxt = (p) => L(`najdłuższy bieg: ${fmtNum(p.longest, 1)} km`, `longest run: ${fmtNum(p.longest, 1)} km`);

// --- Biegi tygodnia: dystans i rodzaj każdego z nich ---
// Podstawą jest długi bieg z planu. Zwykłe to połowa długiego (najwyżej 7 km) i kilometr więcej; czwarty bieg jest krótki.
// Mocniejszy bieg (settings.run.quality) zastępuje drugi zwykły: 4 tygodnie bez, potem interwały, a 5 ostatnich przed startem tempo.
const QUALITY = ['intervals', 'tempo', 'sharp'];
const paceOf = (km) => { const x = predictions().find((q) => q.d === km); return x?.sec ? x.sec / km : null; };
// tempo startowe z celu, ale nie szybciej, niż pozwala dzisiejsza forma na 10 km: plan przyspiesza razem z wynikami
function racePace() {
  const r = cfg().race || {}, goal = r.goal > 0 ? r.goal / (Number(r.km) || 21.0975) : null, now = paceOf(10) || paceOf(5);
  return goal && now ? Math.max(goal, now) : goal || now;
}
const raceIn = (ws) => (cfg().race?.date ? Math.round((parseISO(weekStart(cfg().race.date)) - parseISO(ws)) / 6048e5) : null);
function quality(p, ws, long) {
  const wi = weekIdx(p, ws), left = raceIn(ws);
  if (!cfg().quality || wi < 3) return null;
  if (left === null || left > 5) { const reps = Math.min(6, 4 + Math.floor((wi - 3) / 2)), km = Math.round(3 + reps * 0.8 + (reps - 1) * 0.25); return km <= long ? { kind: 'intervals', km, reps } : null; }
  if (left < 1) return null;
  const fast = left > 3 ? 4 : 5; return fast + 3 <= long ? { kind: 'tempo', km: fast + 3, fast } : null;
}
const fromSched = (x) => ({ date: x.d, kind: x.k, km: Number(x.km) || 0, how: x.how || '', sched: true });
// Karta „Plan” na Dziś: cały tydzień razem z opuszczonymi dniami oraz najbliższy bieg po danym dniu
const forCard = (x) => ({ date: x.date, km: x.km, name: runName(x), how: runHow(x) });
export const cardWeek = (ws) => (schedWeek(ws).length ? schedState(ws).filter((x) => !x.run).map(fromSched) : weekRuns(plan(), ws)).map(forCard);
export const cardNext = (d) => { const x = nextRuns(plan()).find((r) => r.date > d); return x ? forCard(x) : null; };
export function weekRuns(p, ws) {
  if (!p?.start || addDays(ws, 6) < (p.warmupFrom || p.start)) return [];
  // biegi wpisane na konkretne dni; opuszczony przepada, więc zostają tylko te od dziś
  if (schedWeek(ws).length) return schedState(ws).filter((x) => !x.run && x.d >= today() && !M.isOffSrc(x.d, 'run')).map(fromSched);
  const t = today(), race = cfg().race, days = runDays(ws), fix = runFix(ws);
  if (raceIn(ws) === 0) { // tydzień startu: spokojnie, krótkie przetarcie i zawody
    const before = days.filter((d) => d < addDays(race.date, -1));
    const l = before.map((date, i) => (i === before.length - 1 && cfg().quality ? { date, kind: 'sharp', km: 5 } : { date, kind: 'light', km: Number(fix.light) || 5 }));
    return race.date >= t ? [...l, { date: race.date, kind: 'race', km: Number(race.km) || 21.0975 }] : l;
  }
  const long = longRun(p, ws); if (!long) return [];
  const at = long.done ? null : long.date;
  const free = days.filter((d) => !at || Math.abs(parseISO(d) - parseISO(at)) > 1.5 * 864e5);
  // biegi już zrobione w tym tygodniu zajmują pierwsze miejsca na liście
  const did = db.list('run').filter((r) => r.data.date >= ws && r.data.date <= t).length - (long.done ? 1 : 0);
  const easy = Math.max(2, Math.min(7, Math.round(long.km / 2))), hard = quality(p, ws, long.km);
  const seq = [{ kind: 'easy', km: easy }, hard || { kind: 'second', km: Math.min(easy + 1, Math.max(2, Math.floor(long.km))) }];
  const out = free.map((date, i) => ({ date, ...(seq[did + i] || { kind: 'light', km: Math.min(5, Math.max(2, easy - 1)) }) }));
  if (at) out.push({ date: at, kind: 'long', km: long.km });
  return out.map((x) => ({ ...x, km: Number(fix[x.kind]) || x.km })).sort((a, b) => a.date.localeCompare(b.date));
}
// Najbliższe biegi z kilku tygodni (karta w Bieganiu i widżet)
export const nextRuns = (p, weeks = 3) => (p?.start ? [...Array(weeks)].flatMap((_, i) => weekRuns(p, addDays(weekStart(today()), i * 7))) : []);
export const runName = (x) => ({ easy: L('Spokojny bieg', 'Easy run'), second: L('Spokojny bieg', 'Easy run'), light: L('Krótki bieg', 'Short run'), long: L('Długi bieg', 'Long run'), intervals: L('Interwały', 'Intervals'), tempo: L('Tempo startowe', 'Race pace'), sharp: L('Przetarcie', 'Shake-out run'), test: L('Test na czas', 'Time trial'), race: esc(cfg().race?.name || L('Start', 'Race')) })[x.kind];
function runHow(x) {
  if (x.how) return esc(x.how);
  const p5 = paceOf(5), rp = racePace(), at = (v) => (v ? L(` po ok. ${fmtPace(v)}`, ` at about ${fmtPace(v)}`) : '');
  const ease = L('Gdy coś boli, pobiegnij całość spokojnie.', 'If anything hurts, run it all easy.');
  return {
    easy: L('Tempo, przy którym da się rozmawiać.', 'A pace you can talk at.'),
    light: L('Lekko. Przy zmęczonych nogach możesz go odpuścić.', 'Light. Skip it if your legs are tired.'),
    long: L('Spokojnie, wolniej niż zwykle. Liczy się dystans.', 'Easy, slower than usual. Distance is what counts.'),
    intervals: L(`2 km rozgrzewki, ${x.reps} × 800 m szybko${at(p5)}, między nimi 2 min truchtu, na koniec 1 km luźno. ${ease}`, `2 km warm-up, ${x.reps} × 800 m fast${at(p5)} with 2 min of jogging in between, then 1 km easy. ${ease}`),
    tempo: L(`2 km rozgrzewki, ${x.fast} km${at(rp) || ' tempem startowym'}, na koniec 1 km luźno. ${ease}`, `2 km warm-up, ${x.fast} km${at(rp) || ' at race pace'}, then 1 km easy. ${ease}`),
    sharp: L(`2 km luźno, 2 km${at(rp) || ' tempem startowym'}, 1 km luźno. Nogi mają zostać świeże.`, `2 km easy, 2 km${at(rp) || ' at race pace'}, 1 km easy. Keep your legs fresh.`),
    race: L('Powodzenia. Pierwsze kilometry spokojnie.', 'Good luck. Take the first kilometres easy.'),
  }[x.kind === 'second' ? 'easy' : x.kind];
}

// Karta w Bieganiu: najpierw najbliższy bieg, pod nim reszta jego tygodnia, a wykres i ustawienia zwinięte
export function planPanel(short = false) {
  const p = plan(); if (!p?.start) return '';
  const t = today(), ws = weekStart(t), all = nextRuns(p), first = all[0];
  if (!first) return '';
  const fw = weekStart(first.date), rest = all.slice(1).filter((x) => x.date <= addDays(fw, 6)), here = longRun(p, ws);
  const n = db.list('run').filter((r) => r.data.date >= ws && r.data.date <= t).length, left = sum([first, ...rest].map((x) => x.km));
  const names = [...Array(7)].map((_, i) => parseISO(addDays(ws, i)).toLocaleDateString(L('pl', 'en-GB'), { weekday: 'long' }));
  const when = (x) => { const d = Math.round((parseISO(x) - parseISO(t)) / 864e5); return `${d === 0 ? L('dziś', 'today') : d === 1 ? L('jutro', 'tomorrow') : names[(parseISO(x).getDay() + 6) % 7]}, ${dm(x)}`; };
  const km = (x) => `${fmtNum(x.km, 1)} km`;
  const fixIt = (x) => (x.sched ? `<div class="rp-move"><label class="rp-fix"><span>${L('Dystans', 'Distance')}</span><input type="text" inputmode="decimal" data-action="sched-km" data-d="${x.date}" value="${fmtNum(x.km, 1)}"><span>km</span></label>
      <label class="rp-fix"><span>${L('Dzień', 'Day')}</span><input type="date" data-action="sched-day" data-d="${x.date}" min="${t}" value="${x.date}"></label></div>` : ['easy', 'second', 'light', 'long'].includes(x.kind) ? `<label class="rp-fix"><span>${L('Dystans', 'Distance')}</span><input type="text" inputmode="decimal" data-action="run-km" data-ws="${weekStart(x.date)}" data-kind="${x.kind}" value="${fmtNum(x.km, 1)}"><span>km</span></label>` : '');
  const day = `<label class="rp-day"><span>${L('Dzień długiego biegu', 'Long run day')}</span><select data-action="long-day"><option value="">${L('w rytmie co 2 dni', 'every 2 days')}</option>${names.map((x, i) => `<option value="${i}"${i === longDay() ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="rp-hard"><input type="checkbox" data-action="run-quality"${cfg().quality ? ' checked' : ''}><span><b>${L('Mocniejszy bieg raz w tygodniu', 'One harder run a week')}</b><small>${L('Interwały, a w ostatnich tygodniach przed startem tempo startowe. Pierwsze 4 tygodnie są bez niego.', 'Intervals, then race pace in the last weeks before the race. The first 4 weeks go without it.')}</small></span></label>`;
  return `<section class="card rp-plan" style="--c:var(--green)">
    <div class="rp-next"><h3>${L('Następny bieg', 'Next run')}</h3>
      <div class="rp-big"><b>${fmtNum(first.km, 1)}</b><span>km</span></div>
      <p class="rp-when">${when(first.date)}</p>
      <p class="small rp-then"><b>${runName(first)}.</b> ${runHow(first)}</p>${fixIt(first) ? `<details class="rp-chg"><summary>${first.sched ? L('Zmień dystans albo dzień', 'Change distance or day') : L('Zmień dystans', 'Change distance')}</summary>${fixIt(first)}</details>` : ''}</div>
    <div class="rp-side">${rest.length ? `<div class="rp-rest"><div class="row-between"><h4>${fw === ws ? L('Potem w tym tygodniu', 'Later this week') : L('Potem w tym samym tygodniu', 'Later that week')}</h4><span class="small muted">${L(`razem ${fmtNum(left, 1)} km`, `${fmtNum(left, 1)} km in total`)}</span></div>
      ${rest.map((x) => `<details class="gl-more rp-run"><summary><span class="rp-rd">${when(x.date)}</span><span class="rp-rn">${runName(x)}</span><b>${km(x)}</b></summary><p class="small muted">${runHow(x)}</p>${fixIt(x)}</details>`).join('')}</div>` : ''}
      <p class="muted small rp-done">${fw === ws || n ? L(`Do dziś w tym tygodniu: ${n} ${plural(n, 'bieg', 'biegi', 'biegów')}${here?.best ? `, najdłuższy ${fmtNum(here.best, 1)} km` : ''}.`, `So far this week: ${n} ${n === 1 ? 'run' : 'runs'}${here?.best ? `, longest ${fmtNum(here.best, 1)} km` : ''}.`) : ''}</p>
      <details class="gl-more rp-more"><summary>${L('Plan tygodni i ustawienia', 'Weekly plan and settings')}</summary><div class="rp-long"><div class="row-between"><h4>${L('Długie biegi tydzień po tygodniu', 'Long runs week by week')}</h4>${M.moduleOn('cele') ? `<a class="small muted" href="#/cele">${L('Cały plan', 'Full plan')}</a>` : ''}</div>${longChart(p)}
      <p class="muted small">${L('Kreska to plan, słupek to Twój najdłuższy bieg.', 'The line is the plan, the bar is your longest run.')}</p>${first.sched ? '' : day}</div></details></div>
  </section>`;
}
export const saveQuality = (on) => save({ quality: on });
// pusta albo zła liczba wraca do dystansu z planu
export const saveRunKm = (ws, kind, v) => { const km = num(v), fix = { ...(cfg().fix || {}) }, w = { ...(fix[ws] || {}) }; if (km > 0 && km <= 100) w[kind] = km; else delete w[kind]; fix[ws] = w; if (!Object.keys(w).length) delete fix[ws]; return save({ fix }); };
// Bieg z wpisanego planu: inny dystans albo dzień. Na zajęty dzień nie przesuwamy, żeby żaden bieg nie zniknął.
export async function saveSched(d, patch) {
  const l = cfg().sched || [];
  if ('km' in patch && !(patch.km > 0 && patch.km <= 100)) return false;
  if (patch.d !== undefined && (!patch.d || l.some((x) => x.d === patch.d && x.d !== d))) return false;
  await save({ sched: l.map((x) => (x.d === d ? { ...x, ...patch } : x)) }); return true;
}
export const saveLongDay = (i) => save({ longDay: i });

export function runPanel() {
  const all = runs(), t = today(), ws = weekStart(t), c = cfg();
  const thisKm = kmIn(all, ws, t), lastKm = kmIn(all, addDays(ws, -7), addDays(ws, -1));
  const lastSame = kmIn(all, addDays(ws, -7), addDays(t, -7)); // zeszły tydzień do tego samego dnia
  const n = all.filter((r) => r.date >= ws && r.date <= t).length;
  // seria: kolejne tygodnie z co najmniej jednym biegiem (bieżący liczy się, jeśli już był bieg)
  let streak = 0, w = n ? ws : addDays(ws, -7);
  while (all.some((r) => r.date >= w && r.date <= addDays(w, 6))) { streak++; w = addDays(w, -7); }
  const avg4 = [1, 2, 3, 4].map((i) => kmIn(all, addDays(ws, -7 * i), addDays(ws, -7 * i + 6)));
  const goal = Number(c.goalKm) || 0;
  const delta = lastSame > 0 && thisKm > 0 ? Math.round(((thisKm - lastSame) / lastSame) * 100) : null; // bez biegu w tym tygodniu nie straszymy „−100%”
  const race = c.race?.date ? c.race : null;
  const days = race ? Math.round((parseISO(race.date) - parseISO(t)) / 864e5) : null;
  const pred = predictions(all);
  const rkm = race ? Number(race.km) || 21.0975 : 0;
  const rp = race && pred.length ? (pred.find((p) => Math.abs(p.d - rkm) < 0.2) || (() => { const b = pred.filter((p) => p.sec && p.d <= rkm).pop(); return rkm > pred[0].longest * 1.25 ? { sec: null, longest: pred[0].longest } : b ? { sec: b.sec * Math.pow(rkm / b.d, 1.08) } : null; })()) : null;
  const pct = goal ? Math.min(100, (thisKm / goal) * 100) : (Math.max(...avg4) ? Math.min(100, (thisKm / Math.max(1, sum(avg4) / 4)) * 100) : 0);

  return `<div class="grid-3 rp">
    <section class="card rp-week">
      <div class="row-between"><h3>${L('Ten tydzień', 'This week')}</h3><button class="link-btn small muted" data-action="run-goal">${goal ? L(`cel ${fmtNum(goal, 0)} km`, `goal ${fmtNum(goal, 0)} km`) : L('ustaw cel', 'set goal')}</button></div>
      <div class="rp-big"><b>${fmtNum(thisKm, 1)}</b><span>${goal ? `/ ${fmtNum(goal, 0)} km` : 'km'}</span></div>
      <div class="rp-bar"><i style="width:${pct.toFixed(0)}%"></i></div>
      <p class="muted small">${n} ${plural(n, 'bieg', 'biegi', 'biegów', ['run', 'runs'])}${delta !== null ? ` · <span class="${delta >= 0 ? 'up' : 'down'}">${delta >= 0 ? '+' : ''}${delta}%</span> ${L('vs zeszły tydzień do dziś', 'vs last week so far')}` : ''}${lastKm ? ` · ${L('zeszły', 'last')}: ${fmtNum(lastKm, 1)} km` : ''}${!goal && sum(avg4) ? ` · ${L('średnio', 'avg')} ${fmtNum(sum(avg4) / 4, 1)} km` : ''}</p>
    </section>
    <section class="card rp-streak">
      <h3>${L('Seria tygodni', 'Week streak')}</h3>
      <div class="rp-big"><b>${streak}</b><span>${plural(streak, 'tydzień', 'tygodnie', 'tygodni', ['week', 'weeks'])}</span></div>
      <div class="rp-weeks">${[7, 6, 5, 4, 3, 2, 1, 0].map((i) => { const a = addDays(ws, -7 * i), z = addDays(a, 6), km = kmIn(all, a, z), cnt = all.filter((r) => r.date >= a && r.date <= z).length; const tip = `${dm(a)}–${dm(z)}${i === 0 ? L(' (ten)', ' (this)') : ''}: ${cnt ? `${cnt} ${plural(cnt, 'bieg', 'biegi', 'biegów', ['run', 'runs'])} · ${fmtNum(km, 1)} km` : L('bez biegu', 'no runs')}`; return `<span class="${km ? 'on' : ''}${i === 0 ? ' cur' : ''}" data-tip="${esc(tip)}" aria-label="${esc(tip)}" tabindex="0" style="--h:${Math.min(100, km * 4)}%"></span>`; }).join('')}</div>
      <p class="muted small">${L('z co najmniej jednym biegiem; ostatnie 8 tygodni', 'with at least one run; last 8 weeks')}</p>
    </section>
    <section class="card rp-race">
      <div class="row-between"><h3>${L('Najbliższy start', 'Next race')}</h3><button class="link-btn small muted" data-action="run-race">${race ? L('zmień', 'edit') : L('dodaj', 'add')}</button></div>
      ${race ? `<p class="rp-rname">${esc(race.name || L('Start', 'Race'))}</p><div class="rp-big"><b>${days >= 0 ? days : '✓'}</b><span>${days > 0 ? `${plural(days, 'dzień', 'dni', 'dni', ['day', 'days'])} · ${fmtDate(race.date, true)}` : days === 0 ? L('dziś!', 'today!') : fmtDate(race.date, true)}</span></div>
        <p class="muted small">${fmtNum(Number(race.km) || 21.0975, Number(race.km) % 1 ? 1 : 0)} km${days > 0 ? ` · ${Math.floor(days / 7)} ${L('tyg.', 'wks')}` : ''}${race.note ? ` · ${esc(race.note)}` : ''}</p>
        ${rp ? `<p class="small rp-pred1">${rp.sec ? `${L('Dziś przewidywany czas', 'Predicted time today')}: <b>${fmtDuration(Math.round(rp.sec))}</b>` : `${ico('skull')} ${L('Na dziś jeszcze za daleko', 'Too far for today')} <span class="muted">· ${farTxt(rp)}</span>`}</p>` : ''}`
        : `<p class="muted small">${L('Dodaj zawody, żeby widzieć odliczanie i przewidywany czas.', 'Add a race to see a countdown and a predicted time.')}</p>`}
    </section>
  </div>`;
}

const save = (patch) => db.saveSettings({ ...M.settings(), run: { ...cfg(), ...patch } });

export function goalModal(ctx) {
  openModal(`<h2>${L('Cel tygodniowy', 'Weekly goal')}</h2><form class="form">
    <label>${L('Kilometry w tygodniu', 'Kilometres per week')}<input name="km" inputmode="decimal" value="${cfg().goalKm || ''}" placeholder="${L('np. 20 (puste = bez celu)', 'e.g. 20 (empty = no goal)')}"></label>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) { const f = m.querySelector('form'); f.onsubmit = async (e) => { e.preventDefault(); await save({ goalKm: num(f.km.value) || null }); closeModal(); ctx.rerender(); savedToast(); }; },
  });
}

// „2:00” i „1:59:30” to godziny
const goalSec = (v) => { const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(String(v || '').trim()); return m ? m[1] * 3600 + m[2] * 60 + Number(m[3] || 0) : null; };
export function raceModal(ctx) {
  const r = cfg().race || {};
  openModal(`<h2>${L('Start', 'Race')}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.name || '')}" placeholder="${L('np. Półmaraton Poznań', 'e.g. City half marathon')}"></label>
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${r.date || ''}" required></label>
    <label>${L('Dystans (km)', 'Distance (km)')}<input name="km" inputmode="decimal" value="${r.km ? String(r.km).replace('.', ',') : '21,0975'}"></label></div>
    <label>${L('Cel (czas, h:mm)', 'Goal (time, h:mm)')}<input name="goal" inputmode="numeric" value="${r.goal ? fmtDuration(r.goal) : ''}" placeholder="${L('np. 2:00', 'e.g. 2:00')}"></label>
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(r.note || '')}" placeholder="${L('np. decyzja do końca lutego', 'e.g. decide by end of February')}"></label>
    <div class="form-actions">${r.date ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.onsubmit = async (e) => { e.preventDefault(); const d = formData(f); await save({ race: { name: d.name.trim(), date: d.date, km: num(d.km) || 21.0975, note: d.note.trim(), goal: goalSec(d.goal) } }); closeModal(); ctx.rerender(); savedToast(); };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { await save({ race: null }); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}
