// Widok „Cele”: przegląd planu roku – cykl 12 tygodni, widżety celów, plan tygodni, historia przeglądów.
// Odhaczanie jest na „Dziś”; tu tylko patrzymy, jak idzie.

import * as db from '../db.js';
import { barChart } from '../charts.js';
import { icon, ico, emptyState } from '../ui.js';
import { today, addDays, weekStart, parseISO, esc, dm } from '../util.js';
import { L } from '../i18n.js';
import * as M from '../model.js';
import { plan, weekIdx, weekStats, review, streak, longChart, longKm } from '../plan.js';
import { weekRuns, runName } from '../runplan.js';

const C = { wake: '#f5a524', move: '#22c55e', magic: '#e879f9', invest: '#38bdf8' };
const toMin = (t) => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + (m || 0); };
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(Math.round(m % 60)).padStart(2, '0')}`;
const bar = (v, max, color) => `<span class="gl-bar"><span style="width:${Math.min(100, (v / Math.max(1, max)) * 100).toFixed(1)}%;background:${color}"></span></span>`;

export function render() {
  const p = plan();
  if (!p) return `<header class="page-head"><div><p class="eyebrow">${L('Plan', 'Plan')}</p><h1>${L('Cele', 'Goals')}</h1></div></header>${emptyState(L('Nie masz jeszcze planu. Cele na rok, np. kilometry albo liczbę ugotowanych dań, wpiszesz w Ustawieniach, a postęp zobaczysz na Dziś.', 'You don’t have a plan yet. Set yearly goals in Settings, such as kilometres or dishes cooked, and follow them on Today.'), `<a class="btn sm" href="#/ustawienia?s=cele">${icon('trophy', 16)} ${L('Ustaw cele roczne', 'Set yearly goals')}</a>`)}`;
  const t = today(), wi = Math.min(weekIdx(p, t), (p.weeks || 12) - 1), started = t >= p.start;
  const weeks = [...Array(p.weeks || 12)].map((_, i) => addDays(p.start, i * 7));
  const curW = weekStart(t);
  // --- poranek: ostatnie 14 dni ---
  const days14 = [...Array(14)].map((_, i) => addDays(t, i - 13));
  const wakes = days14.map((d) => ({ d, w: db.get(`plan:${d}`)?.data?.wake || null }));
  const goal = toMin(p.wake), withW = wakes.filter((x) => x.w);
  const avg = withW.length ? withW.reduce((s, x) => s + toMin(x.w), 0) / withW.length : null;
  const onTime = withW.filter((x) => toMin(x.w) <= goal + 15).length;
  const wakeHtml = `<div class="gl-wake">${wakes.map((x) => `<span class="${x.w ? (toMin(x.w) <= goal + 15 ? 'ok' : 'late') : 'none'}" title="${dm(x.d)}"><b>${x.w || '–'}</b><small>${parseISO(x.d).getDate()}</small></span>`).join('')}</div>
    <p class="muted small">${withW.length ? L(`Średnio ${hm(avg)} · o czasie ${onTime} z ${withW.length} · cel ${p.wake}`, `Average ${hm(avg)} · on time ${onTime} of ${withW.length} · goal ${p.wake}`) : L(`Cel ${p.wake}. Kliknij „Wstałem” na karcie w Dziś.`, `Goal ${p.wake}. Tap “I'm up” on Today.`)}</p>`;
  // --- ruch ---
  const stats = weeks.map((ws) => weekStats(p, ws));
  const longest = Math.max(0, ...db.list('run').filter((r) => r.data.date >= (p.warmupFrom || p.start)).map((r) => Number(r.data.km) || 0));
  const fullN = db.list('act').filter((r) => r.data.plan === 'full').length;
  const moveHtml = `<div class="gl-kv"><span>${L('Najdłuższy bieg w planie', 'Longest run in the plan')}</span><b>${longest.toLocaleString('pl', { maximumFractionDigits: 1 })} / 21,1 km</b></div>${bar(longest, 21.1, C.move)}
    <div class="gl-kv"><span>${L('Wyzwanie „całe ciało”', 'Full-body challenge')}</span><b>${L(`dzień ${Math.min(fullN, 28)} / 28`, `day ${Math.min(fullN, 28)} / 28`)}</b></div>${bar(fullN, 28, C.move)}
    <h4>${L('Długi bieg: plan i wykonanie', 'Long run: plan vs done')}</h4>
    ${longChart(p, stats)}`;
  // --- magia ---
  const tricks = db.list('trick'), by = (k) => tricks.filter((x) => x.data.status === k).length;
  const magicHtml = `${!stats.some((s) => s.magic) ? '' : barChart({ values: stats.map((s) => s.magic), labels: weeks.map((_, i) => String(i + 1)), color: C.magic, height: 140, tips: stats.map((s, i) => L(`Tydzień ${i + 1}: ${s.magic} z ${s.magicGoal} min`, `Week ${i + 1}: ${s.magic} of ${s.magicGoal} min`)) })}
    <p class="muted small">${L(`Cel: ${p.magicWeek || 210} min w tygodniu (min. ${p.magicMin || 10} min dziennie, przy macie).`, `Goal: ${p.magicWeek || 210} min a week (at least ${p.magicMin || 10} min a day, at the mat).`)}</p>
    <div class="gl-chips"><a href="#/magia?s=want">${L('chcę', 'want')} <b>${by('want')}</b></a><a href="#/magia?s=learning">${L('uczę się', 'learning')} <b>${by('learning')}</b></a><a href="#/magia?s=mastered">${L('opanowane', 'mastered')} <b>${by('mastered')}</b></a><a href="#/magia?s=performing">${L('pokazuję', 'performing')} <b>${by('performing')}</b></a></div>
    <p class="gl-focus"><small>${started ? L('W tym tygodniu', 'This week') : L(`Od ${dm(p.start)}`, `From ${dm(p.start)}`)}</small>${esc(p.weeksPlan?.[started ? wi : 0]?.magic || '')}</p>`;
  // --- inwestowanie ---
  const doneMap = {}; for (const r of db.list('plan')) for (const id of r.data.invest || []) doneMap[id] = r.data.date;
  const inv = p.invest || [], invDone = inv.filter((x) => doneMap[x.id]).length;
  // na wierzchu tylko to, co na teraz: pozycje z bieżącego tygodnia i zaległe
  const invLi = (x) => `<li class="${doneMap[x.id] ? 'done' : ''}${x.w === wi + 1 && started ? ' cur' : ''}"><span>${doneMap[x.id] ? '✓' : '○'}</span>${esc(x.t)}<small>${doneMap[x.id] ? dm(doneMap[x.id]) : L(`tydz. ${x.w}`, `wk ${x.w}`)}</small></li>`;
  const upto = started ? wi + 1 : 1, now = inv.filter((x) => x.w === upto || (x.w < upto && !doneMap[x.id]));
  const investHtml = `<div class="gl-kv"><span>${L('Lista nauki', 'Learning list')}</span><b>${invDone} / ${inv.length}</b></div>${bar(invDone, inv.length, C.invest)}
    ${now.length ? `<h4>${started ? L('Teraz', 'Now') : L('Na początek', 'To start with')}</h4><ul class="gl-inv">${now.map(invLi).join('')}</ul>` : ''}
    ${inv.length > now.length ? `<details class="gl-more"><summary>${L(`Cała lista (${inv.length})`, `Full list (${inv.length})`)}</summary><ul class="gl-inv">${inv.map(invLi).join('')}</ul></details>` : ''}`;
  // --- plan tygodni ---
  // plan tygodni: numer + daty po lewej, temat magii jako tytuł, „plakietki” z planem ruchu i nauki,
  // a w minionych/bieżącym tygodniu cztery małe paski wykonania (kolory jak w kartach wyżej)
  const vac = M.vacations().filter((v) => !v.habits);
  const sName = (k) => (k === 'full' ? L('całe ciało', 'full body') : L('nogi', 'legs'));
  const meter = (v, max, c, lbl) => `<span class="gl-m" style="--c:${c}" title="${esc(lbl)}"><em>${esc(lbl.split(' ')[0].replace(':', ''))} <b>${v}/${max}</b></em><span><i style="width:${Math.min(100, (v / Math.max(1, max)) * 100).toFixed(0)}%"></i></span></span>`;
  // przyszły tydzień: wszystkie biegi z dystansem; trwający i miniony: sam długi, bo reszta już się dzieje
  const runChip = (p, ws, only) => {
    const km = longKm(p, ws), l = only ? [] : weekRuns(p, ws), n = (v) => v.toLocaleString(L('pl', 'en'), { maximumFractionDigits: 1 });
    if (!km) return '';
    const hard = l.find((x) => ['intervals', 'tempo', 'test'].includes(x.kind));
    const txt = l.length > 1 ? `${l.map((x) => n(x.km)).join(' + ')} km` : L(`długi ${n(km)} km`, `long ${n(km)} km`);
    return `<span style="--c:${C.move}" title="${l.map((x) => `${runName(x)}: ${n(x.km)} km`).join('\n')}">${icon('run', 13)} ${txt}</span>${hard ? `<span style="--c:${C.move}">${runName(hard)}</span>` : ''}`;
  };
  const weekLi = weeks.map((ws, i) => {
    const w = p.weeksPlan?.[i] || {}, s = stats[i], past = addDays(ws, 6) < t, cur = ws === curW, rv = review(ws);
    const inv = (p.invest || []).filter((x) => x.w === i + 1);
    const brk = vac.some((v) => v.from <= addDays(ws, 6) && (v.to || v.from) >= ws);
    const str = (w.strength || []).map(sName);
    return `<li class="${cur ? 'cur' : ''}${past ? ' past' : ''}">
      <div class="gl-wk"><b>${i + 1}</b><small><span>${dm(ws)}</span><span>${dm(addDays(ws, 6))}</span></small></div>
      <div class="gl-wbody">
        <p class="gl-wtitle">${esc(w.magic || '')}</p>
        <div class="gl-chips2">
          ${runChip(p, ws, past || cur)}
          ${str.length ? `<span style="--c:${C.move}">${ico('dumbbell')} ${esc(str.join(' + '))}</span>` : ''}
          ${inv.length ? `<span style="--c:${C.invest}" title="${esc(inv.map((x) => x.t).join('\n'))}">${icon('wallet', 13)} ${esc(inv.length === 1 ? inv[0].t : L(`${inv[0].t.split(' · ')[0]} · ${inv.length} pozycji`, `${inv[0].t.split(' · ')[0]} · ${inv.length} items`))}</span>` : ''}
          ${brk ? `<span style="--c:#94a3b8">${ico('snow')} ${L('wyjazd – lżej', 'trip – lighter')}</span>` : ''}
        </div>
        ${past || cur ? `<div class="gl-meters">
          ${meter(s.wake, s.days, C.wake, L(`Pobudka ${s.wake}/${s.days}`, `Wake ${s.wake}/${s.days}`))}
          ${meter(s.runs + s.strength, s.runGoal + s.strengthGoal, C.move, L(`Ruch (bieg ${s.runs}/${s.runGoal}, siła ${s.strength}/${s.strengthGoal})`, `Move (run ${s.runs}/${s.runGoal}, strength ${s.strength}/${s.strengthGoal})`))}
          ${meter(s.magic, s.magicGoal, C.magic, L(`Magia ${s.magic}/${s.magicGoal} min`, `Magic ${s.magic}/${s.magicGoal} min`))}
          ${meter(s.invest, s.investGoal || 1, C.invest, L(`Inwestowanie ${s.invest}/${s.investGoal}`, `Investing ${s.invest}/${s.investGoal}`))}
          ${rv?.done ? `<small class="gl-rv">✓ ${L('przegląd', 'review')}</small>` : ''}</div>` : ''}
      </div></li>`;
  });
  const wk0 = started ? wi : 0;
  const weeksHtml = `<ol class="gl-plan">${weekLi[wk0]}</ol><details class="gl-more"><summary>${L(`Wszystkie tygodnie (${weeks.length})`, `All weeks (${weeks.length})`)}</summary><ol class="gl-plan">${weekLi.join('')}</ol></details>`;
  // --- przeglądy ---
  const revs = db.list('planrev').map((r) => r.data).filter((r) => r.done).sort((a, b) => b.week.localeCompare(a.week));
  const revHtml = revs.length ? `<ul class="gl-revs">${revs.map((r) => `<li><b>${dm(r.week)} – ${dm(addDays(r.week, 6))}</b>${r.win ? `<p>${icon('trophy', 14)} ${esc(r.win)}</p>` : ''}${r.moved ? `<p><small>${L('Poszło', 'Moved')}</small>${esc(r.moved)}</p>` : ''}${r.notMoved ? `<p><small>${L('Nie poszło', 'Didn’t')}</small>${esc(r.notMoved)}</p>` : ''}${r.top?.length ? `<p><small>${L('Priorytety na kolejny tydzień', 'Priorities for next week')}</small>${r.top.map((x, i) => `${r.topDone?.[i] ? '✓' : '○'} ${esc(x)}`).join('<br>')}</p>` : ''}</li>`).join('')}</ul>`
    : `<p class="muted small">${L('Pierwszy przegląd zrobisz w niedzielę, na karcie w Dziś.', 'You’ll do your first review on Sunday, on the card on Today.')}</p>`;
  const st = streak(p, t);
  const cyc = started ? Math.min(1, (Math.floor((parseISO(t) - parseISO(p.start)) / 864e5) + 1) / ((p.weeks || 12) * 7)) : 0;
  return `<header class="page-head"><div><p class="eyebrow">${esc(p.title || 'Plan')}</p><h1>${L('Cele', 'Goals')}</h1></div>${st ? `<span class="pc-streak">${icon('flame', 16)} ${st}</span>` : ''}</header>
    <p class="page-intro muted">${started ? L(`${p.cycle || 'C1'} · tydzień ${wi + 1} z ${p.weeks || 12}. Odhaczasz na Dziś – tu widać, jak idzie.`, `${p.cycle || 'C1'} · week ${wi + 1} of ${p.weeks || 12}. Check things off on Today – here you see how it’s going.`) : L(`Start ${dm(p.start)}. Rozgrzewka od ${dm(p.warmupFrom || p.start)}.`, `Starts ${dm(p.start)}. Warm-up from ${dm(p.warmupFrom || p.start)}.`)}</p>
    <div class="gl-cycle">${bar(cyc, 1, 'linear-gradient(90deg,#f5a524,#e879f9,#38bdf8)')}<small>${Math.round(cyc * 100)}% ${L('cyklu', 'of the cycle')}</small></div>
    <div class="grid-2 gl-grid">
      <section class="card gl-card" style="--c:${C.wake}"><h3>${icon('today', 18)} ${L('Poranek i praca', 'Morning and work')}</h3>${wakeHtml}</section>
      <section class="card gl-card" style="--c:${C.move}"><h3>${icon('run', 18)} ${L('Bieganie i siła', 'Running and strength')}</h3>${moveHtml}</section>
      <section class="card gl-card" style="--c:${C.magic}"><h3>${icon('magic', 18)} ${L('Magia na serio', 'Serious magic')}</h3>${magicHtml}</section>
      <section class="card gl-card" style="--c:${C.invest}"><h3>${icon('wallet', 18)} ${L('Nauka inwestowania', 'Learning to invest')}</h3>${investHtml}</section>
    </div>
    <div class="grid-2 gl-grid gl-last">
      <section class="card"><h3>${L('Plan tygodni', 'Week by week')}</h3>${weeksHtml}</section>
      <section class="card"><h3>${L('Przeglądy tygodnia', 'Weekly reviews')}</h3>${revHtml}</section>
    </div>`;
}

export function mount() {}
