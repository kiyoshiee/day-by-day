// Widok "Dziś": szybkie odhaczanie nawyków, samopoczucie, zdanie dnia, zadania.

import * as db from '../db.js';
import * as M from '../model.js';
import { donut } from '../charts.js';
import { icon, toast } from '../ui.js';
import { today, addDays, fmtDate, fmtDow, cap, esc, num, parseMinutes, weekStart, DOW_SHORT, parseISO, pad } from '../util.js';

const MOODS = ['😣', '🙁', '😐', '🙂', '😄'];

const goalText = (h) => {
  if (h.type === 'number') return h.goal ? `cel: ${String(h.goal).replace('.', ',')} ${h.unit || ''}` : (h.unit || '');
  if (h.type === 'limit') return `limit: ${h.unit === 'min' ? fmtHM(h.goal) : h.goal + ' ' + (h.unit || '')}`;
  if (h.type === 'auto') return h.perWeek ? `${h.perWeek}× w tygodniu` : 'z modułu';
  return h.perWeek ? `${h.perWeek}× w tygodniu` : '';
};
const fmtHM = (min) => (min >= 60 ? `${Math.floor(min / 60)}h${min % 60 ? pad(min % 60) : ''}` : `${min} min`);
const inputValue = (h, v) => {
  if (v === null || v === undefined || v === '') return '';
  if (h.unit === 'min' && h.type === 'limit') return fmtHM(Number(v));
  return String(v).replace('.', ',');
};

function habitControl(h, v, d) {
  if (h.type === 'check') return `<button class="tick${v ? ' on' : ''}" data-action="toggle" data-id="${h.id}" aria-label="${esc(h.name)}">${icon('check', 18)}</button>`;
  if (h.type === 'auto') {
    const route = { run: 'bieganie', ride: 'rower', magic: 'magia', meal: 'kuchnia' }[h.source];
    return `<span class="auto-val">${v ? esc(M.displayValue(h, v)) : '—'}</span><a class="icon-btn sm" href="#/${route}?add=1&d=${d}" title="Dodaj">${icon('plus', 16)}</a>`;
  }
  return `<input class="hinput" data-habit="${h.id}" inputmode="${h.unit === 'min' && h.type === 'limit' ? 'text' : 'decimal'}" value="${esc(inputValue(h, v))}" placeholder="${h.type === 'limit' && h.unit === 'min' ? 'np. 2h15' : '0'}" aria-label="${esc(h.name)}"><span class="unit">${esc(h.unit || '')}</span>`;
}

function topCards(d) {
  const idx = M.buildIndex();
  const sc = M.dayScore(d, idx);
  const ws = weekStart(d);
  const bars = [...Array(7)].map((_, i) => {
    const day = addDays(ws, i);
    const p = day > today() ? null : M.dayScore(day, idx).pct;
    return `<a href="#/dzis?d=${day}" class="wbar${day === d ? ' cur' : ''}${p === null ? ' future' : ''}"><span class="wbar-track"><span style="height:${Math.round((p || 0) * 100)}%"></span></span><small>${DOW_SHORT[i]}</small></a>`;
  }).join('');
  const wk = M.weekScore(d, idx);
  const mmdd = d.slice(5);
  const frames = db.list('frame').filter((f) => f.date?.slice(5) === mmdd && f.date < d).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 4);
  return `
    <div class="card stat-card">
      ${donut(sc.pct, { size: 112, label: `${Math.round(sc.pct * 100)}%`, sub: `${sc.done} z ${sc.total}` })}
      <div><h3>Ten dzień</h3><p class="muted">${sc.done === sc.total && sc.total ? 'Wszystko odhaczone. Pięknie.' : sc.done ? 'Dobrze idzie.' : 'Każdy ptaszek się liczy.'}</p></div>
    </div>
    <div class="card">
      <div class="row-between"><h3>Tydzień</h3><strong class="big-num">${Math.round(wk.pct * 100)}%</strong></div>
      <div class="wbars">${bars}</div>
    </div>
    ${!M.moduleOn('sekunda') ? '' : `<a class="card history-card" href="#/sekunda?d=${mmdd}">
      <div class="row-between"><h3>Tego dnia kiedyś</h3>${icon('film', 18)}</div>
      ${frames.length ? `<div class="mini-frames">${frames.map((f) => `<figure><img data-blob="${esc(f.data.path)}" alt=""><figcaption>${f.date.slice(0, 4)}</figcaption></figure>`).join('')}</div>`
        : `<p class="muted">Wgraj filmy „1 sekunda dziennie”, a tu zobaczysz, co robiłeś tego dnia w poprzednich latach.</p>`}
    </a>`}`;
}

function tasksHtml(d) {
  const ts = db.list('task').filter((t) => (!t.data.done && t.data.due && t.data.due <= d) || (t.data.done && t.data.doneAt === d))
    .sort((a, b) => (a.data.done - b.data.done) || (a.data.due || '').localeCompare(b.data.due || ''));
  return `<ul class="task-list">${ts.map((t) => `<li class="${t.data.done ? 'done' : ''}">
      <button class="tick sm${t.data.done ? ' on' : ''}" data-action="task" data-id="${t.id}">${icon('check', 14)}</button>
      <span>${esc(t.data.title)}${t.data.due && t.data.due < d && !t.data.done ? ` <em class="late">zaległe</em>` : ''}</span></li>`).join('')}</ul>
    <form class="quick-add" data-form="task"><input name="title" placeholder="Dodaj zadanie na ten dzień…" autocomplete="off"><button class="icon-btn" aria-label="Dodaj">${icon('plus')}</button></form>`;
}

export function render(params) {
  const d = params.d && /^\d{4}-\d{2}-\d{2}$/.test(params.d) ? params.d : today();
  const day = db.getDay(d);
  const idx = M.buildIndex();
  const habits = M.activeHabits();
  const rows = habits.map((h) => {
    const v = M.habitValue(h, d, idx);
    return `<div class="habit-row${M.isDone(h, v) ? ' done' : ''}" style="--c:${h.color}" data-row="${h.id}">
      <span class="dot"></span>
      <div class="hname">${esc(h.name)}<small>${esc(goalText(h))}</small></div>
      <div class="hctl">${habitControl(h, v, d)}</div>
    </div>`;
  }).join('');
  const isToday = d === today();
  return `
  <header class="page-head">
    <div>
      <p class="eyebrow">${isToday ? 'Dziś · ' : ''}${cap(fmtDow(d))}</p>
      <h1>${fmtDate(d, parseISO(d).getFullYear() !== new Date().getFullYear())}</h1>
    </div>
    <div class="date-nav">
      <a class="icon-btn" href="#/dzis?d=${addDays(d, -1)}" aria-label="Poprzedni dzień">${icon('left')}</a>
      ${isToday ? '' : `<a class="btn ghost sm" href="#/dzis">Dziś</a>`}
      <label class="icon-btn date-pick" aria-label="Wybierz datę">${icon('grid', 18)}<input type="date" value="${d}" data-action="pick-date"></label>
      <a class="icon-btn${d >= today() ? ' disabled' : ''}" href="#/dzis?d=${addDays(d, 1)}" aria-label="Następny dzień">${icon('right')}</a>
    </div>
  </header>
  <div class="grid-3" id="today-top">${topCards(d)}</div>
  <div class="grid-2 today-main">
    <section class="card">
      <div class="row-between"><h2>Nawyki</h2><a href="#/ustawienia" class="muted small">edytuj listę</a></div>
      <div class="habit-list">${rows || '<p class="muted">Brak aktywnych nawyków. Dodaj je w ustawieniach.</p>'}</div>
    </section>
    <div class="stack">
      <section class="card">
        <h2>Samopoczucie</h2>
        <div class="mood-row"><span class="muted small">Nastrój</span><div class="moods">${MOODS.map((m, i) => `<button class="mood${day.mood === i + 1 ? ' on' : ''}" data-action="mood" data-key="mood" data-v="${i + 1}">${m}</button>`).join('')}</div></div>
        <div class="mood-row"><span class="muted small">Energia</span><div class="moods">${[1, 2, 3, 4, 5].map((i) => `<button class="mood num${day.energy === i ? ' on' : ''}" data-action="mood" data-key="energy" data-v="${i}">${i}</button>`).join('')}</div></div>
      </section>
      <section class="card">
        <h2>Zdanie dnia</h2>
        <textarea class="note" data-action="note" rows="2" placeholder="Jedno zdanie o tym dniu. Za rok będzie bezcenne.">${esc(day.note || '')}</textarea>
        <label class="muted small grat"><span>Za co jestem wdzięczny</span><input data-action="gratitude" value="${esc(day.gratitude || '')}" placeholder="opcjonalnie"></label>
      </section>
      ${M.moduleOn('zadania') ? `<section class="card">
        <div class="row-between"><h2>Zadania</h2><a href="#/zadania" class="muted small">wszystkie</a></div>
        <div id="today-tasks">${tasksHtml(d)}</div>
      </section>` : ''}
    </div>
  </div>`;
}

export function mount(el, params, ctx) {
  const d = params.d && /^\d{4}-\d{2}-\d{2}$/.test(params.d) ? params.d : today();
  const habits = M.activeHabits();
  const hab = (id) => habits.find((h) => h.id === id);
  const refreshTop = () => { el.querySelector('#today-top').innerHTML = topCards(d); import('../ui.js').then((u) => u.hydrateImages(el)); };
  const refreshRow = (id) => {
    const h = hab(id); const row = el.querySelector(`[data-row="${id}"]`);
    row?.classList.toggle('done', M.isDone(h, M.habitValue(h, d, M.buildIndex())));
  };

  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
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
    } else if (a === 'task') {
      const r = db.get(t.dataset.id);
      const done = !r.data.done;
      await db.save('task', { ...r.data, done, doneAt: done ? d : null }, r.id);
      el.querySelector('#today-tasks').innerHTML = tasksHtml(d);
    }
  });

  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.habit) {
      const h = hab(t.dataset.habit);
      let v = h.unit === 'min' && h.type === 'limit' ? parseMinutes(t.value) : num(t.value);
      if (t.value.trim() && v === null) { toast('Nie rozumiem tej wartości'); return; }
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
      await db.save('task', { title, due: d, done: false, created: today() });
      el.querySelector('#today-tasks').innerHTML = tasksHtml(d);
      el.querySelector('#today-tasks input[name=title]').focus();
    }
  });
}
