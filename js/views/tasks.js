// Widok "Zadania": pasek tygodnia, listy (#dom, #praca), szybkie dodawanie
// z rozpoznawaniem terminu ("jutro", "pt", "!" = ważne), przekładanie na jutro.

import * as db from '../db.js';
import { pageTitle, PALETTE } from '../model.js';
import { donut, barChart } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, parseISO, dowMon, DOW_SHORT } from '../util.js';

const PRIOS = { 1: 'Ważne', 0: 'Normalne' };
const DOW_WORDS = [['pn', 'pon', 'poniedzialek', 'poniedziałek'], ['wt', 'wto', 'wtorek'], ['sr', 'śr', 'sroda', 'środa'], ['czw', 'cz', 'czwartek'], ['pt', 'pia', 'pią', 'piatek', 'piątek'], ['sb', 'sob', 'sobota'], ['nd', 'nie', 'ndz', 'niedz', 'niedziela']];

const listColor = (name) => { let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };

// "kupić mleko jutro #dom !" -> { title: 'kupić mleko', due: jutro, list: 'dom', prio: 1 }
export function parseQuick(text, d = today()) {
  let due = null, list = null, prio = 0;
  const words = text.trim().split(/\s+/).filter((w) => {
    const lw = w.toLowerCase().replace(/[.,]$/, '');
    if (lw === '!' || lw === '!!') { prio = 1; return false; }
    if (/^#\S+/.test(w)) { list = w.slice(1).toLowerCase(); return false; }
    if (lw === 'dziś' || lw === 'dzis' || lw === 'dzisiaj') { due = d; return false; }
    if (lw === 'jutro') { due = addDays(d, 1); return false; }
    if (lw === 'pojutrze') { due = addDays(d, 2); return false; }
    const di = DOW_WORDS.findIndex((ws) => ws.includes(lw));
    if (di >= 0) { const cur = dowMon(parseISO(d)); due = addDays(d, (di - cur + 7) % 7); return false; }
    return true;
  });
  return { title: words.join(' '), due, list, prio };
}

function dueLabel(due, d) {
  if (!due) return '';
  if (due === d) return 'dziś';
  if (due === addDays(d, 1)) return 'jutro';
  if (due < d) { const n = Math.round((parseISO(d) - parseISO(due)) / 864e5); return n === 1 ? 'wczoraj' : `${n} dni temu`; }
  if (due <= addDays(d, 6)) return DOW_SHORT[dowMon(parseISO(due))].toLowerCase() + ' ' + Number(due.slice(8));
  return fmtDate(due, false);
}

function item(t, d) {
  const x = t.data;
  const late = !x.done && x.due && x.due < d;
  return `<li class="task${x.done ? ' done' : ''}${x.prio == 1 ? ' prio' : ''}" ${x.list ? `style="--lc:${listColor(x.list)}"` : ''}>
    <button class="tick sm${x.done ? ' on' : ''}" data-action="done" data-id="${t.id}" aria-label="Zrobione">${icon('check', 14)}</button>
    <button class="task-body" data-action="edit" data-id="${t.id}">
      <span class="task-title">${x.prio == 1 ? `<span class="prio-flag" title="Ważne">${icon('flag', 13)}</span>` : ''}${esc(x.title)}</span>
      <span class="task-meta">
        ${x.due ? `<span class="due${late ? ' late' : x.due === d ? ' today' : ''}">${dueLabel(x.due, d)}</span>` : ''}
        ${x.list ? `<span class="list-tag">#${esc(x.list)}</span>` : ''}
        ${x.note ? `<span class="note-prev">${esc(x.note.slice(0, 60))}</span>` : ''}
      </span>
    </button>
    ${!x.done ? `<button class="icon-btn sm later" data-action="later" data-id="${t.id}" title="Przełóż na jutro" aria-label="Przełóż na jutro">${icon('right', 16)}</button>` : ''}
  </li>`;
}

export function render(p) {
  const d = today();
  const all = db.list('task');
  const lists = [...new Set(all.map((t) => t.data.list).filter(Boolean))].sort();
  const lf = p.l && lists.includes(p.l) ? p.l : '';
  const inList = (t) => !lf || t.data.list === lf;
  const open = all.filter((t) => !t.data.done && inList(t));
  const sortFn = (a, b) => (b.data.prio || 0) - (a.data.prio || 0) || (a.data.due || '9').localeCompare(b.data.due || '9') || (a.data.created || '').localeCompare(b.data.created || '');
  const ws = weekStart(d), we = addDays(ws, 6);
  const groups = [
    ['late', 'Zaległe', open.filter((t) => t.data.due && t.data.due < d)],
    ['today', 'Dziś', open.filter((t) => t.data.due === d)],
    ['week', 'Do końca tygodnia', open.filter((t) => t.data.due > d && t.data.due <= we)],
    ['later', 'Później', open.filter((t) => t.data.due > we)],
    ['none', 'Bez terminu', open.filter((t) => !t.data.due)],
  ];
  const weekTasks = all.filter((t) => inList(t) && ((t.data.due && t.data.due >= ws && t.data.due <= we) || (t.data.done && t.data.doneAt >= ws && t.data.doneAt <= we)));
  const weekDone = weekTasks.filter((t) => t.data.done).length;
  const doneAll = all.filter((t) => t.data.done && inList(t));
  const done = doneAll.sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || '')).slice(0, 30);
  const doneMonth = doneAll.filter((t) => t.data.doneAt?.slice(0, 7) === d.slice(0, 7)).length;
  const weeks = [...Array(8)].map((_, i) => addDays(ws, -7 * (7 - i)));
  const perWeek = weeks.map((w) => doneAll.filter((t) => t.data.doneAt >= w && t.data.doneAt <= addDays(w, 6)).length);

  const strip = [...Array(7)].map((_, i) => {
    const day = addDays(ws, i);
    const due = all.filter((t) => inList(t) && t.data.due === day);
    const o = due.filter((t) => !t.data.done).length, dn = due.filter((t) => t.data.done).length;
    return `<button class="wday${day === d ? ' today' : ''}${day < d ? ' past' : ''}" data-action="pick-day" data-date="${day}">
      <small>${DOW_SHORT[i]}</small><b>${Number(day.slice(8))}</b>
      <span class="wday-dots">${o ? `<i class="o">${o}</i>` : ''}${dn ? `<i class="d">✓${dn}</i>` : ''}${!o && !dn ? '<i class="e">·</i>' : ''}</span></button>`;
  }).join('');

  const listChips = lists.length ? `<div class="chips">
    <a class="chip${!lf ? ' on' : ''}" href="#/zadania">Wszystkie <b>${all.filter((t) => !t.data.done).length}</b></a>
    ${lists.map((l) => `<a class="chip${lf === l ? ' on' : ''}" href="#/zadania?l=${encodeURIComponent(l)}" style="--c:${listColor(l)}"><span class="dot"></span>#${esc(l)} <b>${all.filter((t) => !t.data.done && t.data.list === l).length}</b></a>`).join('')}
  </div>` : '';

  return `<header class="page-head"><div><p class="eyebrow">Plan</p><h1>${esc(pageTitle('zadania', 'Zadania'))}</h1></div></header>
  <div class="card week-strip">${strip}</div>
  <div class="grid-2 tasks-layout">
    <div class="stack">
      <form class="card quick-add big" data-form="add">
        <div class="qa-row">
          <input name="title" placeholder="Co jest do zrobienia? np. zadzwonić do mamy jutro #dom !" autocomplete="off" required>
          <input name="due" type="date" value="" aria-label="Termin">
          <button class="btn">${icon('plus', 18)} Dodaj</button>
        </div>
        <small class="qa-hint muted" data-hint>Podpowiedź: <b>dziś</b>, <b>jutro</b>, <b>pt</b> ustawiają termin, <b>#lista</b> przypisuje listę, <b>!</b> oznacza ważne.</small>
      </form>
      ${listChips}
      ${groups.filter(([, , l]) => l.length).map(([k, name, l]) => `<section class="card task-group g-${k}"><h3>${name} <span class="count">${l.length}</span></h3><ul class="task-list">${l.sort(sortFn).map((t) => item(t, d)).join('')}</ul></section>`).join('')
        || `<div class="card">${emptyState(all.length ? 'Wszystko zrobione. Dobra robota.' : 'Pusto. Dodaj pierwsze zadanie powyżej.')}</div>`}
      ${done.length ? `<details class="card task-group g-done"><summary><h3>Zrobione <span class="count">${doneAll.length}</span></h3></summary><ul class="task-list">${done.map((t) => item(t, d)).join('')}</ul></details>` : ''}
    </div>
    <aside class="stack">
      <div class="card stat-card col">
        ${donut(weekTasks.length ? weekDone / weekTasks.length : 0, { size: 150, stroke: 14 })}
        <div><h3>Ten tydzień${lf ? ` · #${esc(lf)}` : ''}</h3><p class="muted">${weekDone} z ${weekTasks.length} zadań zrobione</p></div>
      </div>
      <div class="grid-2 mini-kpis">
        <div class="card kpi"><small>Otwarte</small><strong>${open.length}</strong></div>
        <div class="card kpi"><small>Zrobione w tym mies.</small><strong>${doneMonth}</strong></div>
      </div>
      <div class="card"><h3>Zrobione tygodniowo</h3>${barChart({ values: perWeek, labels: weeks.map((w) => `${Number(w.slice(8))}.${w.slice(5, 7)}`), height: 130, highlightLast: true, labelEvery: 2 })}</div>
    </aside>
  </div>`;
}

function editModal(t, ctx) {
  const x = t.data;
  const lists = [...new Set(db.list('task').map((r) => r.data.list).filter(Boolean))];
  openModal(`<h2>Zadanie</h2><form class="form" data-form="edit">
    <label>Treść<input name="title" value="${esc(x.title)}" required></label>
    <div class="row2"><label>Termin<input type="date" name="due" value="${x.due || ''}"></label>
    <label>Priorytet<select name="prio">${Object.entries(PRIOS).map(([v, l]) => `<option value="${v}"${(x.prio || 0) == v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <label>Lista<input name="list" value="${esc(x.list || '')}" list="task-lists" placeholder="np. dom, praca, zakupy"><datalist id="task-lists">${lists.map((l) => `<option value="${esc(l)}">`).join('')}</datalist></label>
    <label>Notatka<textarea name="note" rows="3">${esc(x.note || '')}</textarea></label>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button><button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = formData(e.target);
        await db.save('task', { ...x, title: f.title.trim(), due: f.due || null, prio: Number(f.prio), list: f.list.trim().replace(/^#/, '').toLowerCase() || null, note: f.note.trim() }, t.id);
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]').onclick = async () => { await db.remove(t.id); closeModal(); ctx.rerender(); toast('Usunięto'); };
    },
  });
}

export function mount(el, p, ctx) {
  const form = el.querySelector('[data-form="add"]');
  const hint = el.querySelector('[data-hint]');
  const titleIn = form.elements.namedItem('title');
  const hint0 = hint.innerHTML;
  titleIn.addEventListener('input', () => {
    const q = parseQuick(titleIn.value);
    const bits = [q.due && `termin: ${dueLabel(q.due, today())}`, q.list && `lista: #${q.list}`, q.prio && 'ważne'].filter(Boolean);
    hint.innerHTML = bits.length ? `→ ${esc(bits.join(' · '))}` : hint0;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    const q = parseQuick(f.title || '');
    if (!q.title) return;
    await db.save('task', { title: q.title, due: q.due || f.due || null, done: false, prio: q.prio, list: q.list || p.l || null, created: today() });
    ctx.rerender();
    document.querySelector('#view input[name=title]')?.focus();
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'pick-day') {
      form.due.value = t.dataset.date;
      el.querySelectorAll('.wday').forEach((b) => b.classList.toggle('picked', b === t));
      titleIn.focus();
      return;
    }
    const r = db.get(t.dataset.id);
    if (!r) return;
    if (a === 'done') {
      const done = !r.data.done;
      t.closest('li')?.classList.add('leaving');
      await db.save('task', { ...r.data, done, doneAt: done ? today() : null }, r.id);
      setTimeout(() => ctx.rerender(), done ? 220 : 0);
    } else if (a === 'later') {
      const base = r.data.due && r.data.due > today() ? r.data.due : today();
      await db.save('task', { ...r.data, due: addDays(base, 1) }, r.id);
      ctx.rerender(); toast('Przełożone o dzień');
    } else if (a === 'edit') editModal(r, ctx);
  });
}
