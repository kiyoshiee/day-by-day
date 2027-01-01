// Widok "Zadania": pasek tygodnia, listy (#dom, #praca), szybkie dodawanie
// z rozpoznawaniem terminu ("jutro", "pt", "!" = ważne), przekładanie na jutro.

import * as db from '../db.js';
import { pageTitle, PALETTE } from '../model.js';
import { donut, barChart } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, itemTitle, fmtDow, parseISO, dowMon, DOW_SHORT, MONTHS, MONTHS_SHORT, dm } from '../util.js';
import { L } from '../i18n.js';

const PRIOS = { get 1() { return L('Ważne', 'Important'); }, get 0() { return L('Normalne', 'Normal'); } };
const DOW_WORDS = [['pn', 'pon', 'poniedzialek', 'poniedziałek', 'mon', 'monday'], ['wt', 'wto', 'wtorek', 'tue', 'tues', 'tuesday'], ['sr', 'śr', 'sroda', 'środa', 'srode', 'środę', 'wed', 'weds', 'wednesday'], ['czw', 'cz', 'czwartek', 'thu', 'thur', 'thurs', 'thursday'], ['pt', 'pia', 'pią', 'piatek', 'piątek', 'fri', 'friday'], ['sb', 'sob', 'sobota', 'sobote', 'sobotę', 'saturday', 'sat'], ['nd', 'ndz', 'niedz', 'niedziela', 'niedziele', 'niedzielę', 'sunday', 'sun']];

const listColor = (name) => { let h = 0; for (const ch of name || '') h = (h * 31 + ch.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };

// "kupić mleko jutro #dom !" -> { title: 'kupić mleko', due: jutro, list: 'dom', prio: 1 }
export function parseQuick(text, d = today()) {
  let due = null, list = null, prio = 0;
  const all = text.trim().split(/\s+/), isDay = (w) => DOW_WORDS.some((ws) => ws.includes(String(w || '').toLowerCase().replace(/[.,]$/, '')));
  const words = all.filter((w, i) => {
    const lw = w.toLowerCase().replace(/[.,]$/, '');
    if (/^(w|we|on)$/.test(lw) && isDay(all[i + 1])) return false; // „w środę”: razem z dniem znika przyimek
    if (lw === '!' || lw === '!!') { prio = 1; return false; }
    if (/^#\S+/.test(w)) { list = w.slice(1).toLowerCase(); return false; }
    if (lw === 'dziś' || lw === 'dzis' || lw === 'dzisiaj' || lw === 'today' || lw === 'tonight') { due = d; return false; }
    if (lw === 'jutro' || lw === 'tomorrow' || lw === 'tmr' || lw === 'tmrw') { due = addDays(d, 1); return false; }
    if (lw === 'pojutrze') { due = addDays(d, 2); return false; }
    const di = DOW_WORDS.findIndex((ws) => ws.includes(lw));
    if (di >= 0) { const cur = dowMon(parseISO(d)); due = addDays(d, (di - cur + 7) % 7); return false; }
    return true;
  });
  return { title: words.join(' '), due, list, prio };
}

function dueLabel(due, d) {
  if (!due) return '';
  if (due === d) return L('dziś', 'today');
  if (due === addDays(d, 1)) return L('jutro', 'tomorrow');
  if (due < d) { const n = Math.round((parseISO(d) - parseISO(due)) / 864e5); return n === 1 ? L('wczoraj', 'yesterday') : L(`${n} dni temu`, `${n} days ago`); }
  if (due <= addDays(d, 6)) return DOW_SHORT[dowMon(parseISO(due))].toLowerCase() + ' ' + Number(due.slice(8));
  return fmtDate(due, false);
}

// Zaległe zadanie → na dziś / jutro / wybrany dzień (jednym kliknięciem); używane też w Kalendarzu i w przeglądzie tygodnia
export const lateActions = (id) => `<span class="late-acts"><button type="button" class="chip-btn" data-action="move-today" data-id="${id}">${L('Dziś', 'Today')}</button><button type="button" class="chip-btn" data-action="move-tomorrow" data-id="${id}">${L('Jutro', 'Tomorrow')}</button><label class="chip-btn date-pick" title="${L('Wybierz dzień', 'Pick a day')}">${icon('calendar', 14)}<input type="date" data-move-date data-id="${id}" min="${today()}" aria-label="${L('Przenieś na dzień', 'Move to a day')}"></label></span>`;
export const lateAllBtn = (n) => (n > 1 ? `<button type="button" class="link-btn small" data-action="late-all">${L(`wszystkie ${n} na dziś`, `all ${n} to today`)}</button>` : '');
export async function moveTask(id, due) { const r = db.get(id); if (r) await db.save('task', { ...r.data, due }, r.id); }
export function bindLate(el, ctx) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action="move-today"],[data-action="move-tomorrow"],[data-action="late-all"]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    const a = b.dataset.action, t = today();
    if (a === 'late-all') {
      const late = db.list('task').filter((x) => !x.data.done && x.data.due && x.data.due < t);
      for (const x of late) await moveTask(x.id, t);
      toast(L(`Przeniesione na dziś: ${late.length}`, `Moved to today: ${late.length}`));
    } else {
      await moveTask(b.dataset.id, a === 'move-today' ? t : addDays(t, 1));
      toast(a === 'move-today' ? L('Na dziś', 'Moved to today') : L('Na jutro', 'Moved to tomorrow'));
    }
    ctx.rerender();
  }, true);
  el.addEventListener('change', async (e) => {
    const i = e.target.closest('[data-move-date]');
    if (!i || !i.value) return;
    await moveTask(i.dataset.id, i.value);
    toast(L(`Przeniesione na ${fmtDate(i.value)}`, `Moved to ${fmtDate(i.value)}`)); ctx.rerender();
  });
}

// zadanie co miesiąc: dzień miesiąca zmienia się tylko razem z terminem w oknie zadania (przełożenie na jutro go nie rusza)
const repOf = (f, x = {}) => (f.rep ? { rep: 'm', repDay: x.rep && x.repDay && x.due === f.due ? x.repDay : Number(f.due.slice(8)) } : { rep: null, repDay: null });

// z lewej dzień: termin, a przy zrobionych dzień zrobienia. Pod liczbą miesiąc, a gdy miesiąc jest w nagłówku (byMonth), dzień tygodnia
function item(t, d, byMonth = false) {
  const x = t.data, day = x.done ? String(x.doneAt || '').slice(0, 10) : x.due;
  const late = !x.done && x.due && x.due < d;
  return `<li class="task${x.done ? ' done' : ''}${x.prio == 1 ? ' prio' : ''}" ${x.list ? `style="--lc:${listColor(x.list)}"` : ''}>
    <button class="tick sm${x.done ? ' on' : ''}" data-action="done" data-id="${t.id}" aria-label="${L('Zrobione', 'Done')}">${icon('check', 14)}</button>
    ${day ? `<span class="task-day"><b>${Number(day.slice(8))}</b><small>${byMonth ? DOW_SHORT[dowMon(parseISO(day))].toLowerCase() : MONTHS_SHORT[Number(day.slice(5, 7)) - 1]}</small></span>` : ''}
    <button class="task-body" data-action="edit" data-id="${t.id}">
      <span class="task-title">${x.prio == 1 ? `<span class="prio-flag" title="${L('Ważne', 'Important')}">${icon('flag', 13)}</span>` : ''}${esc(x.title)}</span>
      <span class="task-meta">
        ${late ? `<span class="due late">${dueLabel(x.due, d)}</span>` : ''}
        ${x.rep && !x.done ? `<span class="rep-tag">${icon('repeat', 13)} ${L('co miesiąc', 'monthly')}</span>` : ''}
        ${x.list ? `<span class="list-tag">#${esc(x.list)}</span>` : ''}
        ${x.note ? `<span class="note-prev">${esc(x.note.slice(0, 60))}</span>` : ''}
      </span>
    </button>
    ${late ? lateActions(t.id) : !x.done ? `<button class="icon-btn sm later" data-action="later" data-id="${t.id}" title="${L('Przełóż na jutro', 'Move to tomorrow')}" aria-label="${L('Przełóż na jutro', 'Move to tomorrow')}">${icon('right', 16)}</button>` : ''}
  </li>`;
}

// embedded: widok „Zadania” wewnątrz strony Plan (Kalendarz) – bez własnego nagłówka, linki list prowadzą do #/kalendarz?v=tasks
export function render(p, { embedded = false } = {}) {
  const base = embedded ? "#/kalendarz?v=tasks" : "#/zadania", lhref = (l) => (l ? `${base}${embedded ? "&" : "?"}l=${encodeURIComponent(l)}` : base);
  const d = today();
  const all = db.list('task');
  const lists = [...new Set(all.map((t) => t.data.list).filter(Boolean))].sort();
  const lf = p.l && lists.includes(p.l) ? p.l : '';
  const inList = (t) => !lf || t.data.list === lf;
  const open = all.filter((t) => !t.data.done && inList(t));
  const sortFn = (a, b) => (a.data.due || '9').localeCompare(b.data.due || '9') || (b.data.prio || 0) - (a.data.prio || 0) || (a.data.created || '').localeCompare(b.data.created || '');
  const ws = weekStart(d), we = addDays(ws, 6);
  const groups = [
    ['late', L('Zaległe', 'Overdue'), open.filter((t) => t.data.due && t.data.due < d)],
    ['today', L('Dziś', 'Today'), open.filter((t) => t.data.due === d)],
    ['week', L('Do końca tygodnia', 'Rest of the week'), open.filter((t) => t.data.due > d && t.data.due <= we)],
    ['later', L('Później', 'Later'), open.filter((t) => t.data.due > we)],
    ['none', L('Bez terminu', 'No due date'), open.filter((t) => !t.data.due)],
  ];
  const months = (l) => [...new Set(l.map((t) => t.data.due.slice(0, 7)))].map((m) => `<h4 class="task-month">${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</h4><ul class="task-list">${l.filter((t) => t.data.due.startsWith(m)).map((t) => item(t, d, true)).join('')}</ul>`).join('');
  const dayName = (x) => (x === addDays(d, 1) ? L('jutro', 'tomorrow') : x === addDays(d, 2) ? L('pojutrze', fmtDow(x)) : fmtDow(x));
  const days = (l) => [...new Set(l.map((t) => t.data.due))].sort().map((x) => `<h4 class="task-month">${dayName(x)}</h4><ul class="task-list">${l.filter((t) => t.data.due === x).map((t) => item(t, d)).join('')}</ul>`).join('');
  const weekTasks = all.filter((t) => inList(t) && ((t.data.due && t.data.due >= ws && t.data.due <= we) || (t.data.done && t.data.doneAt >= ws && t.data.doneAt <= we)));
  const weekDone = weekTasks.filter((t) => t.data.done).length;
  const doneAll = all.filter((t) => t.data.done && inList(t));
  const done = doneAll.sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || ''));
  const doneGroups = [...new Set(done.map((t) => (t.data.doneAt || '').slice(0, 7)))].map((m) => ({ m, l: done.filter((t) => (t.data.doneAt || '').slice(0, 7) === m) }));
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
    <a class="chip${!lf ? ' on' : ''}" href="${lhref('')}">${L('Wszystkie', 'All')} <b>${all.filter((t) => !t.data.done).length}</b></a>
    ${lists.map((l) => `<a class="chip${lf === l ? ' on' : ''}" href="${lhref(l)}" style="--c:${listColor(l)}"><span class="dot"></span>#${esc(l)} <b>${all.filter((t) => !t.data.done && t.data.list === l).length}</b></a>`).join('')}
  </div>` : '';

  return `${embedded ? '' : `<header class="page-head"><div><p class="eyebrow">${L('Plan', 'Plan')}</p><h1>${esc(pageTitle('zadania', L('Zadania', 'Tasks')))}</h1></div></header>`}
  <div class="card week-strip">${strip}</div>
  <div class="grid-2 tasks-layout">
    <div class="stack">
      <form class="card quick-add big" data-form="add">
        <div class="qa-row">
          <textarea name="title" rows="1" class="grow" placeholder="${L('Nowe zadanie…', 'New task…')}" aria-label="${L('Nowe zadanie', 'New task')}" autocomplete="off" enterkeyhint="done" required></textarea>
          <input name="due" type="date" value="" aria-label="${L('Termin', 'Due date')}">
          <button class="btn">${icon('plus', 18)} ${L('Dodaj', 'Add')}</button>
        </div>
        <small class="qa-hint muted" data-hint>${L('<b>dziś</b>, <b>jutro</b>, <b>pt</b> – termin · <b>#lista</b> – lista · <b>!</b> – ważne', '<b>today</b>, <b>tomorrow</b>, <b>fri</b> – due date · <b>#list</b> – list · <b>!</b> – important')}</small>
      </form>
      ${listChips}
      ${groups.filter(([, , l]) => l.length).map(([k, name, l]) => `<section class="card task-group g-${k}"><h3>${name} <span class="count">${l.length}</span>${k === 'late' ? lateAllBtn(l.length) : ''}</h3>${k === 'later' ? months(l.sort(sortFn)) : k === 'week' ? days(l.sort(sortFn)) : `<ul class="task-list">${l.sort(sortFn).map((t) => item(t, d)).join('')}</ul>`}</section>`).join('')
        || `<div class="card">${emptyState(all.length ? L('Wszystko zrobione.', 'All done.') : L('Brak zadań.', 'No tasks yet.'))}</div>`}
      ${done.length ? `<details class="card task-group g-done"><summary><h3>${L('Zrobione', 'Done')} <span class="count">${doneAll.length}</span></h3></summary>${doneGroups.map(({ m, l }, i) => `<details class="month-group"${i ? '' : ' open'}><summary><b>${m ? `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}` : L('bez daty', 'no date')}</b><span class="muted small">${l.length}</span></summary><ul class="task-list">${l.map((t) => item(t, d, true)).join('')}</ul></details>`).join('')}</details>` : ''}
    </div>
    <aside class="stack">
      <div class="card stat-card col">
        ${donut(weekTasks.length ? weekDone / weekTasks.length : 0, { size: 150, stroke: 14, color: weekDone >= weekTasks.length * 0.8 ? 'var(--green)' : weekDone >= weekTasks.length * 0.5 ? 'var(--amber)' : 'var(--red)' })}
        <div><h3>${L('Ten tydzień', 'This week')}${lf ? ` · #${esc(lf)}` : ''}</h3><p class="muted">${L(`Zrobione: ${weekDone} z ${weekTasks.length}`, `Done: ${weekDone} of ${weekTasks.length}`)}</p></div>
      </div>
      <div class="grid-2 mini-kpis">
        <div class="card kpi"><small>${L('Otwarte', 'Open')}</small><strong>${open.length}</strong></div>
        <div class="card kpi"><small>${L('Zrobione w tym miesiącu', 'Done this month')}</small><strong>${doneMonth}</strong></div>
      </div>
      <div class="card"><h3>${L('Zrobione tygodniowo', 'Done per week')}</h3>${barChart({ values: perWeek, labels: weeks.map((w) => dm(w)), height: 130, highlightLast: true, labelEvery: 2 })}</div>
    </aside>
  </div>`;
}

const NEED_DUE = () => L('Ustaw termin, żeby zadanie mogło się powtarzać', 'Set a due date so the task can repeat');

// Nowe zadanie z kalendarza (termin podpowiedziany wybranym dniem; „jutro”, „#lista”, „!” działają jak zawsze)
export function newTaskModal(due, ctx) {
  openModal(`<h2>${L('Nowe zadanie', 'New task')}</h2><form class="form" data-form="new">
    <label>${L('Co trzeba zrobić?', 'What needs doing?')}<textarea name="title" rows="1" class="grow" placeholder="${L('np. zadzwonić do mamy #dom !', 'e.g. call mum #home !')}" required></textarea></label>
    <div class="row2"><label>${L('Termin', 'Due date')}<input type="date" name="due" value="${due || ''}"></label>
    <label>${L('Powtarzanie', 'Repeat')}<select name="rep"><option value="">${L('Nie', 'No')}</option><option value="m">${L('Co miesiąc', 'Every month')}</option></select></label></div>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="2" class="grow" data-nl placeholder="${L('Szczegóły, linki, kolejne kroki…', 'Details, links, next steps…')}"></textarea></label>
    <small class="muted">${L('<b>#lista</b> – lista · <b>!</b> – ważne · słowo <b>jutro</b>/<b>pt</b> zmienia termin', '<b>#list</b> – list · <b>!</b> – important · <b>tomorrow</b>/<b>fri</b> changes the date')}</small>
    <div class="form-actions"><button class="btn">${icon('plus', 16)} ${L('Dodaj zadanie', 'Add task')}</button></div></form>`, {
    onMount(m) {
      bindGrow(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = formData(e.target), q = parseQuick(f.title || '');
        if (!q.title) { toast(L('Wpisz treść zadania', 'Enter the task')); return; }
        if (f.rep && !q.due && !f.due) { toast(NEED_DUE()); return; }
        await db.save('task', { title: q.title, due: q.due || f.due || null, done: false, prio: q.prio, list: q.list || null, created: today(), ...(f.note.trim() ? { note: f.note.trim() } : {}), ...(f.rep ? repOf({ rep: f.rep, due: q.due || f.due }) : {}) });
        closeModal(); ctx.rerender(); toast(L('Dodano zadanie', 'Task added'));
      };
    },
  });
}

export function editModal(t, ctx) {
  const x = t.data;
  const lists = [...new Set(db.list('task').map((r) => r.data.list).filter(Boolean))];
  openModal(`<h2>${itemTitle(x.title, L('Edytuj zadanie', 'Edit task'))}</h2><form class="form" data-form="edit">
    <label>${L('Treść', 'Task')}<textarea name="title" rows="2" class="grow" placeholder="${L('Co trzeba zrobić?', 'What needs doing?')}" required>${esc(x.title)}</textarea></label>
    <label>${L('Termin', 'Due date')}<span class="due-row"><input type="date" name="due" value="${x.due || ''}"><span class="due-chips">${[[today(), L('Dziś', 'Today')], [addDays(today(), 1), L('Jutro', 'Tomorrow')], [addDays(today(), 7), L('Za tydzień', 'In a week')], ['', L('Bez terminu', 'No due date')]].map(([v, l]) => `<button type="button" class="chip sm" data-due="${v}">${l}</button>`).join('')}</span></span></label>
    <div class="row2 pair"><label>${L('Powtarzanie', 'Repeat')}<select name="rep"><option value="">${L('Nie', 'No')}</option><option value="m"${x.rep ? ' selected' : ''}>${L('Co miesiąc', 'Every month')}</option></select></label>
    <label>${L('Priorytet', 'Priority')}<select name="prio">${Object.entries(PRIOS).map(([v, l]) => `<option value="${v}"${(x.prio || 0) == v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
    ${lists.length ? `<label>${L('Lista', 'List')}<input name="list" value="${esc(x.list || '')}" list="task-lists" placeholder="${L('np. dom, praca, zakupy', 'e.g. home, work, shopping')}"><datalist id="task-lists">${lists.map((l) => `<option value="${esc(l)}">`).join('')}</datalist></label>` : ''}
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" class="grow" data-nl placeholder="${L('Szczegóły, linki, kolejne kroki…', 'Details, links, next steps…')}">${esc(x.note || '')}</textarea></label>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      bindGrow(m);
      m.querySelectorAll('[data-due]').forEach((b) => (b.onclick = () => { m.querySelector('[name=due]').value = b.dataset.due; }));
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = formData(e.target);
        if (!f.title.trim()) { toast(L('Wpisz treść zadania', 'Enter the task')); return; }
        if (f.rep && !f.due) { toast(NEED_DUE()); return; }
        await db.save('task', { ...x, title: f.title.trim(), due: f.due || null, prio: Number(f.prio), list: (f.list || '').trim().replace(/^#/, '').toLowerCase() || null, note: f.note.trim(), ...(f.rep || x.rep ? repOf(f, x) : {}) }, t.id);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]').onclick = async () => { if (!confirm(L('Usunąć to zadanie?', 'Delete this task?'))) return; await db.remove(t.id); closeModal(); ctx.rerender(); deletedToast(); };
    },
  });
}

// Pole treści rośnie razem z tekstem (zamiast przewijać w bok); Enter zapisuje, Shift+Enter = nowa linia (w notatce, data-nl, Enter to zawsze nowa linia)
function bindGrow(root) {
  root.querySelectorAll('textarea.grow').forEach((t) => {
    const fit = () => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
    t.addEventListener('input', fit);
    if (!('nl' in t.dataset)) t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); t.form?.requestSubmit(); } });
    requestAnimationFrame(fit);
  });
}

export function mount(el, p, ctx) {
  bindLate(el, ctx);
  const form = el.querySelector('[data-form="add"]');
  bindGrow(form);
  const hint = el.querySelector('[data-hint]');
  const titleIn = form.elements.namedItem('title');
  const hint0 = hint.innerHTML;
  titleIn.addEventListener('input', () => {
    const q = parseQuick(titleIn.value);
    const bits = [q.due && L(`termin: ${dueLabel(q.due, today())}`, `due: ${dueLabel(q.due, today())}`), q.list && L(`lista: #${q.list}`, `list: #${q.list}`), q.prio && L('ważne', 'important')].filter(Boolean);
    hint.innerHTML = bits.length ? `→ ${esc(bits.join(' · '))}` : hint0;
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formData(form);
    const q = parseQuick(f.title || '');
    if (!q.title) return;
    await db.save('task', { title: q.title, due: q.due || f.due || null, done: false, prio: q.prio, list: q.list || p.l || null, created: today() });
    ctx.rerender();
    document.querySelector('#view [data-form="add"] [name=title]')?.focus();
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
      ctx.rerender(); toast(base === today() ? L('Przełożone na jutro', 'Moved to tomorrow') : L('Przełożone o dzień', 'Moved by a day'));
    } else if (a === 'edit') editModal(r, ctx);
  });
}
