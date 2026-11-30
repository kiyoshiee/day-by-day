// Widok "Zadania": prosta lista z terminami + procent wykonania tygodnia.

import * as db from '../db.js';
import { donut } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc } from '../util.js';

const PRIOS = { 1: 'Ważne', 0: 'Normalne' };

function item(t, d) {
  const late = !t.data.done && t.data.due && t.data.due < d;
  return `<li class="${t.data.done ? 'done' : ''}${t.data.prio == 1 ? ' prio' : ''}">
    <button class="tick sm${t.data.done ? ' on' : ''}" data-action="done" data-id="${t.id}" aria-label="Zrobione">${icon('check', 14)}</button>
    <button class="task-body" data-action="edit" data-id="${t.id}">
      <span>${esc(t.data.title)}</span>
      <small class="${late ? 'late' : 'muted'}">${t.data.due ? (t.data.due === d ? 'dziś' : t.data.due === addDays(d, 1) ? 'jutro' : fmtDate(t.data.due, false)) : ''}${t.data.prio == 1 ? ' · ważne' : ''}${t.data.note ? ' · notatka' : ''}</small>
    </button></li>`;
}

export function render(p) {
  const d = today();
  const all = db.list('task');
  const open = all.filter((t) => !t.data.done);
  const sortFn = (a, b) => (b.data.prio || 0) - (a.data.prio || 0) || (a.data.due || '9').localeCompare(b.data.due || '9');
  const ws = weekStart(d), we = addDays(ws, 6);
  const groups = [
    ['Zaległe', open.filter((t) => t.data.due && t.data.due < d)],
    ['Dziś', open.filter((t) => t.data.due === d)],
    ['Ten tydzień', open.filter((t) => t.data.due > d && t.data.due <= we)],
    ['Później', open.filter((t) => t.data.due > we)],
    ['Bez terminu', open.filter((t) => !t.data.due)],
  ];
  const weekTasks = all.filter((t) => (t.data.due && t.data.due >= ws && t.data.due <= we) || (t.data.done && t.data.doneAt >= ws && t.data.doneAt <= we));
  const weekDone = weekTasks.filter((t) => t.data.done).length;
  const done = all.filter((t) => t.data.done).sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || '')).slice(0, 30);
  const doneMonth = all.filter((t) => t.data.done && t.data.doneAt?.slice(0, 7) === d.slice(0, 7)).length;

  return `<header class="page-head"><div><p class="eyebrow">Plan</p><h1>Zadania</h1></div></header>
  <div class="grid-2 tasks-layout">
    <div class="stack">
      <form class="card quick-add big" data-form="add">
        <input name="title" placeholder="Co jest do zrobienia?" autocomplete="off" required>
        <input name="due" type="date" value="${d}" aria-label="Termin">
        <button class="btn">${icon('plus', 18)} Dodaj</button>
      </form>
      ${groups.filter(([, l]) => l.length).map(([name, l]) => `<section class="card"><h3>${name} <span class="muted">${l.length}</span></h3><ul class="task-list">${l.sort(sortFn).map((t) => item(t, d)).join('')}</ul></section>`).join('')
        || `<div class="card">${emptyState('Pusto. Albo wszystko zrobione, albo czas coś zaplanować.')}</div>`}
      ${done.length ? `<details class="card"><summary><h3>Zrobione <span class="muted">${all.length - open.length}</span></h3></summary><ul class="task-list">${done.map((t) => item(t, d)).join('')}</ul></details>` : ''}
    </div>
    <aside class="stack">
      <div class="card stat-card col">
        ${donut(weekTasks.length ? weekDone / weekTasks.length : 0, { size: 150, stroke: 14 })}
        <div><h3>Ten tydzień</h3><p class="muted">${weekDone} z ${weekTasks.length} zadań zrobione</p></div>
      </div>
      <div class="card kpi"><small>Zrobione w tym miesiącu</small><strong>${doneMonth}</strong></div>
    </aside>
  </div>`;
}

function editModal(t, ctx) {
  const x = t.data;
  openModal(`<h2>Zadanie</h2><form class="form" data-form="edit">
    <label>Treść<input name="title" value="${esc(x.title)}" required></label>
    <div class="row2"><label>Termin<input type="date" name="due" value="${x.due || ''}"></label>
    <label>Priorytet<select name="prio">${Object.entries(PRIOS).map(([v, l]) => `<option value="${v}"${(x.prio || 0) == v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label>Notatka<textarea name="note" rows="3">${esc(x.note || '')}</textarea></label>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button><button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = formData(e.target);
        await db.save('task', { ...x, title: f.title.trim(), due: f.due || null, prio: Number(f.prio), note: f.note.trim() }, t.id);
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]').onclick = async () => { await db.remove(t.id); closeModal(); ctx.rerender(); toast('Usunięto'); };
    },
  });
}

export function mount(el, p, ctx) {
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    if (!f.title?.trim()) return;
    await db.save('task', { title: f.title.trim(), due: f.due || null, done: false, prio: 0, created: today() });
    ctx.rerender();
    document.querySelector('#view input[name=title]')?.focus();
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const r = db.get(t.dataset.id);
    if (t.dataset.action === 'done') {
      const done = !r.data.done;
      await db.save('task', { ...r.data, done, doneAt: done ? today() : null }, r.id);
      ctx.rerender();
    } else if (t.dataset.action === 'edit') editModal(r, ctx);
  });
}
