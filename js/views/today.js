// Widok "Dziś": szybkie odhaczanie nawyków, samopoczucie, dzień w skrócie, zadania.

import * as db from '../db.js';
import * as M from '../model.js';
import { donut } from '../charts.js';
import { icon, ico, toast, todayBtn } from '../ui.js';
import { today, addDays, fmtDate, fmtDow, cap, esc, num, parseMinutes, weekStart, DOW_SHORT, parseISO, pad } from '../util.js';
import { L, isPL, plural } from '../i18n.js';
import { quickAddButton, quickAddModal, weekSummaryHtml, goalsHtml, reminderBanner } from '../extras.js';
import { vacationBanner } from '../vacation.js';
import { startCard, bindStart } from '../start.js';
import { weatherChip, weatherOn, syncWeather, weatherOf } from '../weather.js';
import * as MU from '../music.js';
import { subsDueHtml, hideDue } from '../subs.js';
import { picsDueHtml, picsLater } from './bodypics.js';
import { birthdaysHtml } from './people.js';
import { outfitTodayHtml } from './wardrobe.js';
import { wrapCard } from './year.js';
import { stravaPending, stravaUntil, shortDay } from '../imports.js';
import { planCard, bindPlan, strengthOn, toggleStrength } from '../plan.js';
import { cardWeek, cardNext } from '../runplan.js';

const MOODS = [1, 2, 3, 4, 5].map((n) => icon(`mood${n}`, 22));
const WB_LABEL = () => ({ mood: L('ciężko|słabo|tak sobie|dobrze|świetnie', 'rough|low|okay|good|great').split('|'), energy: L('brak sił|niska|średnia|dobra|pełna', 'drained|low|medium|good|full').split('|') });

const dec = (v) => (isPL() ? String(v).replace('.', ',') : String(v)); // przecinek tylko po polsku
const goalText = (h) => {
  if (h.type === 'number') return h.goal ? L(`cel: ${dec(h.goal)} ${h.unit || ''}`, `goal: ${dec(h.goal)} ${h.unit || ''}`) : (h.unit || '');
  if (h.type === 'limit') return `limit: ${dec(h.goal ?? '–')} ${h.unit || ''}${h.unit === 'min' && h.goal >= 60 ? ` (${fmtHM(h.goal)})` : ''}`;
  if (h.type === 'auto') return h.perWeek ? L(`${h.perWeek}× w tygodniu`, `${h.perWeek}× a week`) : '';
  return h.perWeek ? L(`${h.perWeek}× w tygodniu`, `${h.perWeek}× a week`) : '';
};
const fmtHM = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? pad(min % 60) : ''}` : `${min} min`);
const inputValue = (h, v) => {
  if (v === null || v === undefined || v === '' || v === true) return ''; // true = odhaczone bez liczby
  if (h.unit === 'min' && h.type === 'limit') return String(Math.round(Number(v)));
  return dec(v);
};

function habitControl(h, v, d, edit = false) {
  // uzupełnia się samo: liczba zamiast pola; stuknięcie pozwala wpisać ręcznie
  if (!edit && M.selfScreen(h)) {
    const none = v === null || v === undefined || v === '';
    return `<button type="button" class="self-val${none ? ' none' : ''}" data-action="self-edit" data-id="${h.id}" title="${L('Wpisz ręcznie', 'Enter by hand')}" aria-label="${esc(h.name)}: ${none ? '' : `${inputValue(h, v)} ${esc(h.unit || '')}, `}${L('wpisz ręcznie', 'enter by hand')}">${!none ? `${inputValue(h, v)} ${esc(h.unit || '')}` : d >= today() ? L('wpisze się jutro', 'fills in tomorrow') : L('brak danych', 'no data')}</button>`;
  }
  if (h.type === 'check') return `<button class="tick${v ? ' on' : ''}" data-action="toggle" data-id="${h.id}" aria-label="${esc(h.name)}">${icon('check', 18)}</button>`;
  if (h.type === 'auto') {
    const route = { run: 'bieganie', ride: 'rower', act: 'aktywnosci', magic: 'magia', meal: 'kuchnia', lang: 'jezyk', geo: 'geo' }[h.source];
    // Język: zwykłe odhaczenie (Anki zrobione) – zapisuje się też w zakładce Język
    if (h.source === 'lang') { const on = !!db.get(`lang:${d}`)?.data?.anki; return `${v && !on ? `<span class="auto-val">${esc(M.displayValue(h, v))}</span>` : ''}<button class="tick${on ? ' on' : ''}" data-action="lang-anki" data-id="${h.id}" title="${L('Anki zrobione', 'Anki done')}" aria-label="${esc(h.name)}">${icon('check', 18)}</button>`; }
    // pozostałe moduły: formularz otwiera się tu, na „Dziś”, dla wybranego dnia (geocaching – w swojej zakładce)
    const inPlace = ['magic', 'meal', 'run', 'ride', 'act'].includes(h.source);
    // Jeden kwadrat jak przy zwykłym odhaczaniu: puste = jeszcze nie, pełne z ✓ = zrobione; wartość (min, km) obok
    if (h.source === 'gym') { const on = !!strengthOn(d); return `<button class="tick${on ? ' on' : ''}" data-action="gym" data-id="${h.id}" title="${on ? esc(strengthOn(d).data.sport) : L('Trening siłowy zrobiony – liczy się też w planie', 'Strength workout done – counts in the plan too')}" aria-label="${esc(h.name)}">${icon('check', 18)}</button>`; }
    if (h.source === 'run' || h.source === 'ride') {
      const recs = db.list(h.source).filter((r) => r.data.date === d), real = recs.some((r) => !r.data.quick);
      return `${real ? `<span class="auto-val">${esc(M.displayValue(h, v))}</span>` : ''}<button class="tick${recs.length ? ' on' : ''}" data-action="quick-done" data-src="${h.source}" data-id="${h.id}"${real ? ' disabled' : ''} title="${real ? L('Trening zapisany', 'Workout saved') : L('Był trening – szczegóły uzupełni import ze Stravy', 'Done – details come with the next Strava import')}" aria-label="${esc(h.name)}">${icon('check', 18)}</button>`;
    }
    const tip = v ? L('Dodaj jeszcze', 'Add more') : L('Dodaj', 'Add');
    const sq = `${v ? icon('check', 18) : icon('plus', 16)}`;
    return `${v ? `<span class="auto-val">${esc(M.displayValue(h, v))}</span>` : ''}${inPlace
      ? `<button class="tick add${v ? ' on' : ''}" data-action="mod-add" data-src="${h.source}" title="${tip}" aria-label="${tip}: ${esc(h.name)}">${sq}</button>`
      : `<a class="tick add${v ? ' on' : ''}" href="#/${route}?add=1&d=${d}" title="${tip}" aria-label="${tip}: ${esc(h.name)}">${sq}</a>`}`;
  }
  return `<span class="hnum"><input class="hinput" data-habit="${h.id}" inputmode="${h.unit === 'min' && h.type === 'limit' ? 'numeric' : 'decimal'}" value="${esc(inputValue(h, v))}" placeholder="0" aria-label="${esc(h.name)}">${h.unit ? `<small class="unit">${esc(h.unit)}</small>` : ''}</span>`;
}

// Dwie najdłuższe trwające serie (codzienne nawyki) – żeby kafelek „Ten dzień” nie był samym kółkiem.
// Nieodhaczony jeszcze dzień nie przerywa serii: liczymy do wczoraj.
function streakChips(d, idx) {
  const top = M.activeHabits().filter((h) => !h.perWeek).map((h) => {
    const doneNow = M.isDone(h, M.habitValue(h, d, idx));
    return { h, n: M.streaks(h, idx, addDays(d, -400), doneNow ? d : addDays(d, -1)).current };
  }).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 2);
  if (!top.length) return '';
  return `<div class="streak-chips">${top.map(({ h, n }) => `<span class="streak-chip" style="--c:${h.color}" title="${L('Seria dni z rzędu', 'Days in a row')}"><i></i>${esc(h.name)} <b>${n} ${L(plural(n, 'dzień', 'dni', 'dni'), n === 1 ? 'day' : 'days')}</b></span>`).join('')}</div>`;
}

function topCards(d) {
  const idx = M.buildIndex();
  const sc = M.dayScore(d, idx);
  const ws = weekStart(d);
  const bars = [...Array(7)].map((_, i) => {
    const day = addDays(ws, i);
    const p = day > today() ? null : M.dayScore(day, idx).pct;
    return `<a href="#/dzis?d=${day}" class="wbar${day === d ? ' cur' : ''}${p === null ? ' future' : ''}"${p === null ? '' : ` data-tip="${fmtDate(day, false)}: ${Math.round(p * 100)}%"`}><span class="wbar-track"><span style="height:${Math.round((p || 0) * 100)}%"></span></span><small>${DOW_SHORT[i]}</small></a>`;
  }).join('');
  const wk = M.weekScore(d, idx);
  const mmdd = d.slice(5);
  const frames = db.list('frame').filter((f) => f.date?.slice(5) === mmdd && f.date < d).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  return `
    <div class="card stat-card">
      ${sc.off && !sc.total ? donut(0, { size: 112, label: '–', sub: L('urlop', 'break') }) : !sc.total ? donut(0, { size: 112, label: '–', sub: L('brak codziennych', 'no daily habits') }) : donut(sc.pct, { size: 112, label: `${Math.round(sc.pct * 100)}%`, sub: L(`${sc.done} z ${sc.total}`, `${sc.done} of ${sc.total}`) })}
      <div class="stat-txt"><h3>${L('Ten dzień', 'This day')}</h3>${sc.total ? `<p class="muted">${sc.done === sc.total ? L('Wszystko odhaczone.', 'All done.') : L(`Jeszcze ${sc.total - sc.done} do pełnego dnia.`, `${sc.total - sc.done} more for a full day.`)}</p>` : ''}${streakChips(d, idx)}</div>
    </div>
    <div class="card">
      <div class="row-between"><h3>${L('Tydzień', 'Week')}</h3><strong class="big-num">${Math.round(wk.pct * 100)}%</strong></div>
      <div class="wbars">${bars}</div>
    </div>
    ${onThisDay(d, mmdd, frames)}`;
}

// "Tego dnia kiedyś": klatki z filmów + zdanie dnia i wdzięczność z poprzednich lat.
// Pokazuje tylko to, co faktycznie jest; bez niczego (i bez modułu Sekunda) karta znika.
function onThisDay(d, mmdd, frames) {
  const sec = M.moduleOn('sekunda');
  const notes = db.list('day').filter((r) => r.data.date?.slice(5) === mmdd && r.data.date < d && (r.data.note || r.data.gratitude))
    .sort((a, b) => b.data.date.localeCompare(a.data.date)).slice(0, 4);
  const songs = []; // piosenki z poprzednich lat pokazujemy w Migawkach (tu rozciągały kartę)
  if (!sec && !notes.length && !songs.length) return '';
  const head = `<div class="row-between"><h3>${L('Tego dnia kiedyś', 'On this day')}</h3>${sec ? icon('film', 18) : ''}</div>`;
  const pics = frames.length ? `<div class="mini-frames">${frames.map((f) => `<figure><img data-blob="${esc(f.data.path)}" alt=""><figcaption>${f.date.slice(0, 4)}</figcaption></figure>`).join('')}</div>` : '';
  const songLines = songs.map((r) => { const s = MU.songOf(r); return `<li><b>${r.date.slice(0, 4)}</b><span>${ico('music')} ${esc(s.t)}<small>${esc(s.a)}${r.plays ? ` · ${r.plays}×` : ''}</small></span></li>`; }).join('');
  const lines = notes.length || songLines ? `<ul class="otd-notes">${songLines}${notes.map((r) => `<li><b>${r.data.date.slice(0, 4)}</b><span>${r.data.note ? esc(r.data.note) : ''}${r.data.gratitude ? `<small>${ico('heart')} ${esc(r.data.gratitude)}</small>` : ''}</span></li>`).join('')}</ul>` : '';
  const empty = !pics && !lines ? `<p class="muted small">${L('Tu zobaczysz swoje zdjęcia i wpisy z tego samego dnia w poprzednich latach.', 'You’ll see your photos and entries from this same day in past years here.')}</p>` : '';
  return sec ? `<a class="card history-card" href="#/migawki?d=${mmdd}">${head}${pics}${lines}${empty}</a>` : `<div class="card history-card">${head}${lines}</div>`;
}

function tasksHtml(d) {
  const ts = db.list('task').filter((t) => (!t.data.done && t.data.due && t.data.due <= d) || (t.data.done && t.data.doneAt === d))
    .sort((a, b) => (a.data.done - b.data.done) || (a.data.due || '').localeCompare(b.data.due || ''));
  return `<ul class="task-list">${ts.map((t) => `<li class="${t.data.done ? 'done' : ''}">
      <button class="tick sm${t.data.done ? ' on' : ''}" data-action="task" data-id="${t.id}" aria-label="${L('Zrobione', 'Done')}: ${esc(t.data.title)}">${icon('check', 14)}</button>
      <span class="task-txt">${esc(t.data.title)}${t.data.due && t.data.due < d && !t.data.done ? ` <em class="late">${L('zaległe', 'overdue')}</em>` : ''}</span></li>`).join('')}</ul>
    <form class="quick-add" data-form="task"><input name="title" placeholder="${L('Dodaj zadanie na ten dzień…', 'Add a task for this day…')}" autocomplete="off" aria-label="${L('Nowe zadanie', 'New task')}"><button class="icon-btn" aria-label="${L('Dodaj zadanie', 'Add task')}">${icon('plus')}</button></form>`;
}

// Lista nawyków na „Dziś”: dwie grupy – codzienne i tygodniowe (X razy w tygodniu, z postępem tygodnia).
// Kontrolki zawsze przy prawej krawędzi; jednostka (strony, min, h) pod polem.
function weekDone(h, d, idx) {
  const ws = weekStart(d);
  let n = 0;
  for (let i = 0; i < 7; i++) { const day = addDays(ws, i); if (day <= today() && M.isDone(h, M.habitValue(h, day, idx))) n++; }
  return n;
}
// Cel tygodnia pomniejszony o dni urlopu (jak w wyniku tygodnia); cały tydzień urlopu – pełny cel
const weekGoal = (h, d) => M.weekTarget(h, weekStart(d)) || Math.min(7, h.perWeek);
// Dopisek przy biegu/rowerze/aktywnościach, gdy ten dzień jest po ostatnim imporcie ze Stravy
const stravaNote = (h, d) => (h.type === 'auto' && stravaPending(h.source, d) ? ` <span class="strava-wait" title="${L('Treningi z tego dnia pojawią się po następnym imporcie ze Stravy', 'Workouts from this day will appear after the next Strava import')}">· ${L('treningi do', 'workouts until')} ${shortDay(stravaUntil())}</span>` : '');
function habitSub(h, d, idx) {
  if (!M.started(h, d, idx)) return L(`liczy się od ${fmtDate(M.habitStart(h, idx), false)}`, `counts from ${fmtDate(M.habitStart(h, idx), false)}`);
  if (M.isOff(d, h)) return `${ico('umbrella')} ${L('urlop, nie psuje serii', 'on a break, streak is safe')}`;
  if (!h.perWeek) return (M.selfScreen(h) ? `${L('uzupełnia się sam', 'fills in on its own')}${h.goal ? ' · ' : ''}` : '') + (M.selfScreen(h) && !h.goal ? '' : esc(M.selfScreen(h) ? goalText(h).replace(/ \(.*\)$/, '') : goalText(h))) + stravaNote(h, d);
  const n = weekDone(h, d, idx), goal = weekGoal(h, d);
  return `<span class="wk-prog">${[...Array(goal)].map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>${L(`${n} z ${goal} w tym tygodniu`, `${n} of ${goal} this week`)}${n >= goal ? ' ✓' : ''}${stravaNote(h, d)}`;
}
function habitRow(h, d, idx) {
  const v = M.habitValue(h, d, idx);
  return `<div class="habit-row${M.isDone(h, v) ? ' done' : ''}" style="--c:${h.color}" data-row="${h.id}">
      <span class="dot"></span>
      <div class="hname">${esc(h.name)}<small>${habitSub(h, d, idx)}</small></div>
      <div class="hctl">${habitControl(h, v, d)}</div>
    </div>`;
}
function groupHead(key, label, list, d, idx) {
  list = list.filter((h) => M.counts(h, d, idx) && !M.pending(h, d, idx)); // nawyk, który jeszcze się nie zaczął albo ma urlop, nie zaniża licznika
  const done = key === 'week' ? list.filter((h) => weekDone(h, d, idx) >= weekGoal(h, d)).length : list.filter((h) => M.isDone(h, M.habitValue(h, d, idx))).length;
  return `<div class="hgroup-head" data-ghead="${key}"><span>${label}</span><b>${done}/${list.length}</b></div>`;
}
function habitsHtml(habits, d, idx) {
  const daily = M.selfLast(habits.filter((h) => !h.perWeek)), weekly = habits.filter((h) => h.perWeek);
  if (!habits.length) return `<p class="muted">${L('Nie masz włączonych nawyków. Dodasz je w Ustawieniach.', 'You have no habits turned on. Add them in Settings.')}</p>`;
  const group = (key, label, list) => (list.length ? `<div class="hgroup" data-group="${key}">${daily.length && weekly.length ? groupHead(key, label, list, d, idx) : ''}${list.map((h) => habitRow(h, d, idx)).join('')}</div>` : '');
  return group('day', L('Codziennie', 'Every day'), daily) + group('week', L('Kilka razy w tygodniu', 'A few times a week'), weekly);
}

// Oglądany dzień: z adresu (?d=), a bez niego – ostatnio oglądany w tej sesji (np. po północy dalej
// „wczoraj”, gdy wracasz z innej zakładki). Pamięć wygasa po 6 h; przycisk „Dziś” skacze do bieżącego dnia.
const LASTD = 'dpd.lastDay';
function dayOf(params) {
  const ok = (x) => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && addDays(x, 0) === x; // też odrzuca np. 2026-02-31
  if (ok(params.d)) {
    try { sessionStorage.setItem(LASTD, JSON.stringify({ d: params.d, at: Date.now() })); } catch { /* brak */ }
    return params.d;
  }
  try {
    const s = JSON.parse(sessionStorage.getItem(LASTD) || 'null');
    if (s && ok(s.d) && s.d <= today() && Date.now() - s.at < 6 * 3600e3) return s.d; // 6 h od ostatniego wybrania dnia (nie przedłużamy przy powrotach)
  } catch { /* brak */ }
  return today();
}

export function render(params) {
  const d = dayOf(params);
  const day = db.getDay(d);
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  const isToday = d === today();
  return `
  <header class="page-head">
    <div>
      <p class="eyebrow">${isToday ? L('Dziś · ', 'Today · ') + fmtDow(d) : cap(fmtDow(d))}${weatherChip(d)}</p>
      <h1>${fmtDate(d, parseISO(d).getFullYear() !== new Date().getFullYear())}</h1>
    </div>
    <div class="date-nav day-nav">
      <a class="icon-btn" href="#/dzis?d=${addDays(d, -1)}" aria-label="${L('Poprzedni dzień', 'Previous day')}">${icon('left')}</a>
      <label class="icon-btn date-pick" aria-label="${L('Wybierz datę', 'Pick a date')}">${icon('calendar', 18)}<input type="date" value="${d}" data-action="pick-date" aria-label="${L('Wybierz datę', 'Pick a date')}"></label>
      <a class="icon-btn${d >= today() ? ' disabled' : ''}" href="#/dzis?d=${addDays(d, 1)}" aria-label="${L('Następny dzień', 'Next day')}">${icon('right')}</a>
      ${todayBtn(`#/dzis?d=${today()}`, isToday)}
      <span class="day-nav-add">${quickAddButton()}</span>
    </div>
  </header>
  <div id="today-reminder" style="display:contents">${reminderBanner(d)}</div>${subsDueHtml(d)}${picsDueHtml(d)}${birthdaysHtml(d)}${outfitTodayHtml(d)}${vacationBanner(d)}
  ${isToday ? startCard() : ''}
  ${M.moduleOn('cele') ? planCard(d, cardWeek, cardNext) : ''}
  <div class="grid-3" id="today-top">${topCards(d)}</div>
  <div class="grid-2 today-main">
    <section class="card">
      <div class="row-between"><h3>${icon('grid', 18)} ${L('Nawyki', 'Habits')}</h3><a href="#/ustawienia?s=nawyki" class="muted small">${L('edytuj listę', 'edit list')}</a></div>
      <div class="habit-list">${habitsHtml(habits, d, idx)}</div>
    </section>
    <div class="stack">
      <section class="card">
        <h3>${icon('star', 18)} ${L('Samopoczucie', 'Wellbeing')}</h3>
        <div class="wb-block"><div class="wb-head"><span>${L('Nastrój', 'Mood')}</span><b data-wb="mood">${day.mood ? WB_LABEL().mood[day.mood - 1] : ''}</b></div><div class="moods">${MOODS.map((m, i) => `<button class="mood${day.mood === i + 1 ? ' on' : ''}" data-action="mood" data-key="mood" data-v="${i + 1}" title="${WB_LABEL().mood[i]}" aria-label="${L('Nastrój', 'Mood')}: ${WB_LABEL().mood[i]}">${m}</button>`).join('')}</div></div>
        <div class="wb-block"><div class="wb-head"><span>${L('Energia', 'Energy')}</span><b data-wb="energy">${day.energy ? WB_LABEL().energy[day.energy - 1] : ''}</b></div><div class="moods">${[1, 2, 3, 4, 5].map((i) => `<button class="mood num${day.energy === i ? ' on' : ''}" data-action="mood" data-key="energy" data-v="${i}" title="${WB_LABEL().energy[i - 1]}">${i}</button>`).join('')}</div></div>
      </section>
      <section class="card">
        <h3>${icon('edit', 18)} ${L('Dzień w skrócie', 'Day in brief')}</h3>
        <textarea class="note" data-action="note" rows="2" aria-label="${L('Dzień w skrócie', 'Day in brief')}" placeholder="${L('Jak minął dzień?', 'How was the day?')}">${esc(day.note || '')}</textarea>
        <div class="grat-block"><div class="wb-head"><span>${icon('heart', 15)} ${L('Wdzięczność', 'Grateful for')}</span></div><input class="grat-input" data-action="gratitude" value="${esc(day.gratitude || '')}" placeholder="${L('Jedna dobra rzecz z tego dnia', 'One good thing from the day')}" aria-label="${L('Wdzięczność', 'Grateful for')}"></div>
      </section>
      ${M.moduleOn('zadania') ? `<section class="card">
        <div class="row-between"><h3>${icon('tasks', 18)} ${L('Zadania', 'Tasks')}</h3><a href="#/kalendarz?v=tasks" class="muted small">${L('wszystkie', 'all')}</a></div>
        <div id="today-tasks">${tasksHtml(d)}</div>
      </section>` : ''}
      ${M.moduleOn('muzyka') ? MU.songCard(d, { link: true }) : ''}
    </div>
  </div>
  ${wrapCard(d)}${weekSummaryHtml(d)}${goalsHtml()}`;
}

// Formularz modułu (sesja magii, danie, trening, aktywność) otwierany bez wychodzenia z „Dziś”; po zapisie odświeża się „Dziś”
async function openModuleForm(src, d, ctx) {
  if (src === 'magic') (await import('./magic.js')).sessionForm({ date: d }, ctx);
  else if (src === 'meal') (await import('./cooking.js')).mealForm({ date: d }, ctx);
  else if (src === 'act') (await import('./activities.js')).actForm({ date: d }, ctx);
  else if (src === 'run' || src === 'ride') { const sp = await import('./sport.js'); sp.makeSport(sp.SPORTS[src]).form({ date: d }, ctx); }
}

export function mount(el, params, ctx) {
  const d = dayOf(params);
  bindStart(el, ctx.rerender);
  // pogoda: dociągamy w tle; gdy przyszła dla oglądanego dnia, odświeżamy widok
  if (weatherOn()) { const had = !!weatherOf(d); syncWeather({ history: d < addDays(today(), -85) }).then((ch) => { if (ch && !had && weatherOf(d) && location.hash.startsWith('#/dzis')) ctx.rerender(); }); }
  const habits = M.activeHabits();
  const hab = (id) => habits.find((h) => h.id === id);
  const refreshSong = () => { const c = el.querySelector('.mu-day'); if (c) c.outerHTML = MU.songCard(d, { link: true }); };
  if (M.moduleOn('muzyka')) { MU.bindRating(el, refreshSong); MU.syncIfStale().then((n) => { if (n) refreshSong(); }); }
  const refreshTop = () => { el.querySelector('#today-top').innerHTML = topCards(d); el.querySelector('#today-reminder').innerHTML = reminderBanner(d); import('../ui.js').then((u) => u.hydrateImages(el)); };
  const refreshRow = (id) => {
    const h = hab(id); if (!h) return;
    const row = el.querySelector(`[data-row="${id}"]`);
    const idx = M.buildIndex();
    row?.classList.toggle('done', M.isDone(h, M.habitValue(h, d, idx)));
    if (h.perWeek) { const sm = row?.querySelector('.hname small'); if (sm) sm.innerHTML = habitSub(h, d, idx); }
    const key = h.perWeek ? 'week' : 'day', head = el.querySelector(`[data-ghead="${key}"]`);
    if (head) head.outerHTML = groupHead(key, head.querySelector('span').textContent, habits.filter((x) => !!x.perWeek === !!h.perWeek), d, idx);
  };

  // Plan roku: karta z krokami; po każdej zmianie odświeżamy górne karty i wiersze nawyków (magia, bieg)
  bindPlan(el, d, () => { refreshTop(); habits.forEach((h) => refreshRow(h.id)); }, () => planCard(d, cardWeek, cardNext));

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    if (t.dataset.action === 'self-edit') {
      const h = hab(t.dataset.id), box = t.parentElement; if (!h) return;
      const show = (edit) => { box.innerHTML = habitControl(h, M.habitValue(h, d, M.buildIndex()), d, edit); };
      show(true); const inp = box.querySelector('input'); inp.focus(); inp.select();
      // zapis robi „change”, który przychodzi przed „blur”; liczba wraca dopiero po nim
      inp.addEventListener('blur', () => setTimeout(() => { if (inp.isConnected) show(false); }, 150));
      return;
    }
    if (t.dataset.action === 'subs-hide') { await hideDue(t.dataset.ids.split(' ')); ctx.rerender(); return; }
    if (t.dataset.action === 'pic-later') { await picsLater(); ctx.rerender(); return; }
    if (t.dataset.action === 'quick-add') { quickAddModal(ctx); return; }
    if (t.dataset.action === 'mod-add') { openModuleForm(t.dataset.src, d, ctx); return; }
    if (t.dataset.action === 'gym') { const on = await toggleStrength(d); if (on) toast(L('Zapisane – liczy się też w planie', 'Saved – counts in the plan too')); ctx.rerender(); return; }
    if (t.dataset.action === 'quick-done') {
      const src = t.dataset.src, quick = db.list(src).filter((r) => r.data.date === d && r.data.quick);
      if (quick.length) for (const r of quick) await db.remove(r.id);
      else await db.save(src, { date: d, km: 0, sec: 0, quick: true });
      t.classList.toggle('on', !quick.length); refreshRow(t.dataset.id); refreshTop(); return;
    }
    if (t.dataset.action === 'lang-anki') {
      const cur = db.get(`lang:${d}`)?.data || { date: d, anki: false, minutes: null, acts: [], note: '' };
      await db.save('lang', { ...cur, date: d, anki: !cur.anki }, `lang:${d}`);
      t.classList.toggle('on', !cur.anki); refreshRow(t.dataset.id); refreshTop(); return;
    }
    const a = t.dataset.action;
    if (a === 'toggle') {
      const cur = !!db.getDay(d).h?.[t.dataset.id];
      t.classList.toggle('on', !cur);
      await db.updateDay(d, { h: { [t.dataset.id]: !cur } });
      refreshRow(t.dataset.id); refreshTop();
    } else if (a === 'mood') {
      const key = t.dataset.key, v = Number(t.dataset.v);
      const cur = db.getDay(d)[key];
      const nv = cur === v ? null : v;
      await db.updateDay(d, { [key]: nv });
      el.querySelectorAll(`[data-action="mood"][data-key="${key}"]`).forEach((b) => b.classList.toggle('on', Number(b.dataset.v) === nv));
      const lab = el.querySelector(`[data-wb="${key}"]`); if (lab) lab.textContent = nv ? WB_LABEL()[key][nv - 1] : '';
    } else if (a === 'task') {
      const r = db.get(t.dataset.id);
      if (!r) { el.querySelector('#today-tasks').innerHTML = tasksHtml(d); return; }
      const done = !r.data.done;
      await db.save('task', { ...r.data, done, doneAt: done ? d : null }, r.id);
      el.querySelector('#today-tasks').innerHTML = tasksHtml(d);
    }
  });

  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.habit) {
      const h = hab(t.dataset.habit);
      if (!h) return;
      let v = h.unit === 'min' && h.type === 'limit' ? parseMinutes(t.value) : num(t.value);
      if (t.value.trim() && v === null) { toast(L('Nieprawidłowa wartość', 'Invalid value')); return; }
      await db.updateDay(d, { h: { [h.id]: v } });
      t.value = inputValue(h, v);
      refreshRow(h.id); refreshTop();
    } else if (t.dataset.action === 'note') {
      await db.updateDay(d, { note: t.value.trim() });
    } else if (t.dataset.action === 'gratitude') {
      await db.updateDay(d, { gratitude: t.value.trim() });
    } else if (t.dataset.action === 'pick-date' && t.value) {
      ctx.go('dzis', { d: t.value });
    }
  });

  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.dataset.habit) e.target.blur();
  });

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form === 'task') {
      const title = f.elements.namedItem('title').value.trim();
      if (!title) return;
      const { parseQuick } = await import('./tasks.js'); const q = parseQuick(title, d); await db.save('task', { title: q.title || title, due: q.due || d, list: q.list, prio: q.prio, done: false, created: today() });
      el.querySelector('#today-tasks').innerHTML = tasksHtml(d);
      el.querySelector('#today-tasks input[name=title]').focus();
    }
  });
}
