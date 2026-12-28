// Tryb urlopu: okresy, w których nawyki „odpoczywają” – dni nie obniżają procentów i nie przerywają serii.
// Zapis w ustawieniach: settings.vacations = [{ from, to, habits? }] (habits = id wybranych; brak = wszystkie). Logika liczenia jest w model.js (isOff / counts).
import * as db from './db.js';
import * as M from './model.js';
import { icon, ico, openModal, toast, deletedToast } from './ui.js';
import { today, addDays, fmtDate, esc } from './util.js';
import { L, plural } from './i18n.js';

const days = (v) => Math.round((new Date(`${v.to}T12:00`) - new Date(`${v.from}T12:00`)) / 864e5) + 1;
// rok przy dacie tylko, gdy to nie bieżący rok (np. urlop z zeszłego roku albo na przełomie lat)
const fd = (d) => fmtDate(d, d.slice(0, 4) !== today().slice(0, 4));
const range = (v) => (v.from === v.to ? fd(v.from) : `${fd(v.from)} – ${fd(v.to)}`);

// Czego dotyczy urlop: nazwy wybranych nawyków albo „wszystkie nawyki”
const what = (v) => (!v.habits ? L('wszystkie nawyki', 'all habits') : v.habits.map((id) => M.settings().habits.find((h) => h.id === id)?.name).filter(Boolean).join(', ') || L('usunięty nawyk', 'deleted habit'));
const same = (a, b) => a.from === b.from && a.to === b.to && [...(a.habits || [])].sort().join() === [...(b.habits || [])].sort().join();

// edit = zapisany urlop do zmiany: to samo okno z jego datami i nawykami, bez listy
export function vacationModal(ctx, edit = null) {
  const t = today(), all = M.vacations();
  // trwające i nadchodzące od najbliższego, zakończone zwinięte pod spodem
  const next = all.filter((v) => v.to >= t).sort((a, b) => a.from.localeCompare(b.from)), past = all.filter((v) => v.to < t).sort((a, b) => b.from.localeCompare(a.from));
  const row = (v) => `<li class="${v.to < t ? 'past' : v.from <= t ? 'now' : ''}"><span><b>${range(v)}</b><small class="muted">${v.from <= t && v.to >= t ? `${L('trwa', 'now')} · ` : ''}${days(v)} ${plural(days(v), 'dzień', 'dni', 'dni', ['day', 'days'])} · ${esc(what(v))}</small></span><div class="vac-acts"><button type="button" class="icon-btn sm" data-edit="${all.indexOf(v)}" aria-label="${L('Zmień urlop', 'Edit break')}: ${range(v)}" title="${L('Zmień urlop', 'Edit break')}">${icon('edit', 16)}</button><button type="button" class="icon-btn sm" data-del="${all.indexOf(v)}" aria-label="${L('Usuń urlop', 'Delete break')}: ${range(v)}" title="${L('Usuń urlop', 'Delete break')}">${icon('trash', 16)}</button></div></li>`;
  const active = M.activeHabits(), sel = edit?.habits || [];
  const habits = [...active, ...M.settings().habits.filter((h) => sel.includes(h.id) && !active.some((x) => x.id === h.id))]; // wybrany wcześniej, a dziś wyłączony nawyk też widać
  const on = (yes) => `class="pill${yes ? ' on' : ''}" aria-pressed="${yes}"`;
  openModal(`<h2>${ico('umbrella')} ${edit ? L('Zmień urlop', 'Edit break') : L('Urlop od nawyków', 'Habit break')}</h2>
    <p class="muted small vac-p">${L('Urlop nie psuje procentów ani serii. Jeśli mimo to zrobisz nawyk, liczy się na plus.', 'Days off don’t hurt your percentages or streaks. If you do a habit anyway, it counts in your favour.')}</p>
    <form class="form"><div class="row2"><label>${L('Od', 'From')}<input type="date" name="from" value="${edit?.from || t}" required></label><label>${L('Do', 'Until')}<input type="date" name="to" value="${edit?.to || addDays(t, 6)}" min="${edit?.from || t}" required></label></div>
      ${habits.length > 1 || sel.length ? `<div class="vac-for" role="group" aria-labelledby="vac-for"><span id="vac-for">${L('Od czego', 'What to pause')}</span><div class="check-pills"><button type="button" ${on(!sel.length)} data-vh="">${L('Wszystkie', 'All')}</button>${habits.map((h) => `<button type="button" ${on(sel.includes(h.id))} data-vh="${esc(h.id)}">${esc(h.name)}</button>`).join('')}</div></div>` : ''}
      <div class="form-actions">${edit ? `<button type="button" class="btn ghost" data-cancel>${L('Anuluj', 'Cancel')}</button><button class="btn">${L('Zapisz', 'Save')}</button>` : `<button class="btn">${icon('plus', 16)} ${L('Dodaj urlop', 'Add break')}</button>`}</div></form>
    ${all.length && !edit ? `<section class="vac-saved"><h3>${L('Twoje urlopy', 'Your breaks')}</h3>${next.length ? `<ul class="vac-list">${next.map(row).join('')}</ul>` : ''}${past.length ? `<details${next.length ? '' : ' open'}><summary>${L('Zakończone', 'Finished')} (${past.length})</summary><ul class="vac-list">${past.map(row).join('')}</ul></details>` : ''}</section>` : ''}`, {
    onMount(m) {
      const f = m.querySelector('form'), pills = [...m.querySelectorAll('[data-vh]')], picked = new Set(sel);
      f.elements.from.addEventListener('change', () => { if (f.elements.to.value < f.elements.from.value) f.elements.to.value = f.elements.from.value; f.elements.to.min = f.elements.from.value; });
      pills.forEach((b) => b.addEventListener('click', () => {
        const id = b.dataset.vh;
        if (!id) picked.clear(); else if (!picked.delete(id)) picked.add(id);
        pills.forEach((x) => { const on = x.dataset.vh ? picked.has(x.dataset.vh) : !picked.size; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); });
      }));
      f.onsubmit = async (e) => {
        e.preventDefault();
        const from = f.elements.from.value, to = f.elements.to.value, v = { from, to, ...(picked.size ? { habits: [...picked] } : {}) };
        if (!from || !to || to < from) { toast(L('Koniec urlopu musi być po początku', 'The end must be after the start')); return; }
        if (M.vacations().some((x) => same(x, v) && !(edit && same(x, edit)))) { toast(L('Taki urlop już jest zapisany', 'This break is already saved')); return; }
        await db.saveSettings({ ...M.settings(), vacations: edit ? M.vacations().map((x) => (same(x, edit) ? v : x)) : [...M.vacations(), v] });
        toast(edit ? L('Zmieniono urlop', 'Break updated') : L('Dodano urlop', 'Break added')); ctx.rerender(); vacationModal(ctx);
      };
      m.querySelector('[data-cancel]')?.addEventListener('click', () => vacationModal(ctx));
      m.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => vacationModal(ctx, all[Number(b.dataset.edit)])));
      m.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm(L('Usunąć ten urlop?', 'Delete this break?'))) return;
        const v = all[Number(b.dataset.del)];
        await db.saveSettings({ ...M.settings(), vacations: M.vacations().filter((x) => !same(x, v)) });
        ctx.rerender(); vacationModal(ctx); deletedToast();
      }));
    },
  });
}

// Pasek na ekranie Dziś w dzień urlopu od wszystkiego (urlop od wybranych widać przy samych nawykach)
export function vacationBanner(d) {
  const v = M.vacations().find((x) => !x.habits && d >= x.from && d <= x.to);
  if (!v) return '';
  return `<p class="vac-banner">${ico('umbrella')} <span>${L(`Urlop od nawyków (${range(v)}) – ${d === today() ? 'dziś' : 'tego dnia'} nic nie przerywa serii.`, `Habit break (${range(v)}) – nothing breaks your streaks ${d === today() ? 'today' : 'on this day'}.`)}</span></p>`;
}
