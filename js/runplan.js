// Bieganie pod start: ten tydzień vs zeszły, cel tygodniowy, seria tygodni z biegiem,
// start z odliczaniem i przewidywane czasy (wzór Riegla: T2 = T1 · (D2/D1)^1.06).
// Ustawienia w settings.run = { goalKm, race: { name, date, km, note } }.
import * as M from './model.js';
import * as db from './db.js';
import { icon, ico, openModal, closeModal, savedToast, deletedToast, formData } from './ui.js';
import { today, addDays, weekStart, parseISO, esc, num, fmtNum, fmtDuration, fmtPace, sum, fmtDate, dm } from './util.js';
import { L, plural } from './i18n.js';
import { plan, longRun, nextRun, longDay, longChart } from './plan.js';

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

// Plan długich biegów (ten sam co w Celach): najbliższy z datą, a niżej wszystkie tygodnie
export function planPanel(short = false) {
  const p = plan(); if (!p?.start) return '';
  const t = today(), ws = weekStart(t), here = longRun(p, ws), long = [here, longRun(p, addDays(ws, 7)), longRun(p, addDays(ws, 14))].find((x) => x?.date && !x.done);
  if (!long) return '';
  const n = runs().filter((r) => r.date >= ws && r.date <= t).length, longAt = long.date < t ? t : long.date, soon = nextRun(), isLong = longAt <= soon, date = isLong ? longAt : soon;
  const names = [...Array(7)].map((_, i) => parseISO(addDays(ws, i)).toLocaleDateString(L('pl', 'en-GB'), { weekday: 'long' }));
  const when = (x) => { const d = Math.round((parseISO(x) - parseISO(t)) / 864e5); return `${d === 0 ? L('dziś', 'today') : d === 1 ? L('jutro', 'tomorrow') : names[(parseISO(x).getDay() + 6) % 7]}, ${dm(x)}`; };
  const day = `<label class="rp-day"><span>${L('Dzień długiego biegu', 'Long run day')}</span><select data-action="long-day"><option value="">${L('w rytmie co 2 dni', 'every 2 days')}</option>${names.map((x, i) => `<option value="${i}"${i === longDay() ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`;
  // na telefonie (short) wykres i wybór dnia są zwinięte, żeby zaraz pod spodem było widać ostatni bieg
  return `<section class="card rp-plan" style="--c:var(--green)">
    <div class="rp-next"><h3>${isLong ? L('Następny bieg: długi', 'Next run: the long one') : L('Następny bieg', 'Next run')}</h3>
      ${isLong ? `<div class="rp-big"><b>${fmtNum(long.km, 1)}</b><span>km</span></div>` : ''}
      <p class="rp-when">${when(date)}</p>
      ${isLong ? '' : `<p class="small rp-then">${L(`Długi, ${fmtNum(long.km, 1)} km: ${when(longAt)}`, `Long run, ${fmtNum(long.km, 1)} km: ${when(longAt)}`)}</p>`}
      <p class="muted small">${here?.done ? L(`W tym tygodniu długi już zrobiony: ${fmtNum(here.best, 1)} km.`, `Long run done this week: ${fmtNum(here.best, 1)} km.`) : L(`W tym tygodniu ${n} ${plural(n, 'bieg', 'biegi', 'biegów')}${here?.best ? `, najdłuższy ${fmtNum(here.best, 1)} km` : ''}.`, `${n} ${n === 1 ? 'run' : 'runs'} this week${here?.best ? `, longest ${fmtNum(here.best, 1)} km` : ''}.`)}</p>
      ${short ? '' : day}</div>
    ${short ? `<details class="gl-more rp-more"><summary>${L('Plan tygodni i dzień biegu', 'Weekly plan and run day')}</summary>` : ''}<div class="rp-long"><div class="row-between"><h4>${L('Długie biegi tydzień po tygodniu', 'Long runs week by week')}</h4><a class="small muted" href="#/cele">${L('Cały plan', 'Full plan')}</a></div>${longChart(p)}
      <p class="muted small">${L('Kreska to plan, słupek to Twój najdłuższy bieg.', 'The line is the plan, the bar is your longest run.')}</p>${short ? day : ''}</div>${short ? '</details>' : ''}
  </section>`;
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

export function raceModal(ctx) {
  const r = cfg().race || {};
  openModal(`<h2>${L('Start', 'Race')}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.name || '')}" placeholder="${L('np. Półmaraton Poznań', 'e.g. City half marathon')}"></label>
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${r.date || ''}" required></label>
    <label>${L('Dystans (km)', 'Distance (km)')}<input name="km" inputmode="decimal" value="${r.km ? String(r.km).replace('.', ',') : '21,0975'}"></label></div>
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(r.note || '')}" placeholder="${L('np. decyzja do końca lutego', 'e.g. decide by end of February')}"></label>
    <div class="form-actions">${r.date ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.onsubmit = async (e) => { e.preventDefault(); const d = formData(f); await save({ race: { name: d.name.trim(), date: d.date, km: num(d.km) || 21.0975, note: d.note.trim() } }); closeModal(); ctx.rerender(); savedToast(); };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { await save({ race: null }); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}
