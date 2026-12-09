// Tryb urlopu: okresy, w których nawyki „odpoczywają” – dni nie obniżają procentów i nie przerywają serii.
// Zapis w ustawieniach: settings.vacations = [{ from, to }]. Logika liczenia jest w model.js (isOff / counts).
import * as db from './db.js';
import * as M from './model.js';
import { icon, openModal, toast, deletedToast } from './ui.js';
import { today, addDays, fmtDate } from './util.js';
import { L, plural } from './i18n.js';

const days = (v) => Math.round((new Date(`${v.to}T12:00`) - new Date(`${v.from}T12:00`)) / 864e5) + 1;
const range = (v) => (v.from === v.to ? fmtDate(v.from, false) : `${fmtDate(v.from, false)} – ${fmtDate(v.to, false)}`);

export function vacationModal(ctx) {
  const list = [...M.vacations()].sort((a, b) => b.from.localeCompare(a.from));
  const t = today();
  openModal(`<h2>🏖 ${L('Urlop od nawyków', 'Habit break')}</h2>
    <p class="muted small">${L('W te dni nawyki odpoczywają: nie obniżają procentów i nie przerywają serii. Jeśli coś mimo to zrobisz, liczy się na plus.', 'On these days habits rest: they don’t lower percentages or break streaks. Anything you still do counts as a bonus.')}</p>
    <form class="form"><div class="row2"><label>${L('Od', 'From')}<input type="date" name="from" value="${t}" required></label><label>${L('Do', 'Until')}<input type="date" name="to" value="${addDays(t, 6)}" required></label></div>
      <div class="form-actions"><button class="btn">${icon('plus', 16)} ${L('Dodaj urlop', 'Add break')}</button></div></form>
    ${list.length ? `<h3 class="vac-h">${L('Zapisane', 'Saved')}</h3><ul class="vac-list">${list.map((v) => `<li class="${v.to < t ? 'past' : v.from <= t ? 'now' : ''}"><span><b>${range(v)}</b><small class="muted">${days(v)} ${plural(days(v), 'dzień', 'dni', 'dni', ['day', 'days'])}${v.from <= t && v.to >= t ? ` · ${L('trwa', 'now')}` : ''}</small></span><button type="button" class="icon-btn sm" data-del="${v.from}|${v.to}" aria-label="${L('Usuń', 'Delete')}">${icon('trash', 16)}</button></li>`).join('')}</ul>` : ''}`, {
    onMount(m) {
      const f = m.querySelector('form');
      f.elements.from.addEventListener('change', () => { if (f.elements.to.value < f.elements.from.value) f.elements.to.value = f.elements.from.value; f.elements.to.min = f.elements.from.value; });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const from = f.elements.from.value, to = f.elements.to.value;
        if (!from || !to || to < from) { toast(L('Koniec urlopu musi być po początku', 'The end must be after the start')); return; }
        await db.saveSettings({ ...M.settings(), vacations: [...M.vacations(), { from, to }] });
        toast(L('Dodano urlop', 'Break added')); ctx.rerender(); vacationModal(ctx);
      };
      m.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => {
        if (!confirm(L('Usunąć ten urlop?', 'Delete this break?'))) return;
        const [from, to] = b.dataset.del.split('|');
        await db.saveSettings({ ...M.settings(), vacations: M.vacations().filter((v) => !(v.from === from && v.to === to)) });
        ctx.rerender(); vacationModal(ctx); deletedToast();
      }));
    },
  });
}

// Pasek na ekranie Dziś w dzień urlopu
export function vacationBanner(d) {
  const v = M.vacations().find((x) => d >= x.from && d <= x.to);
  if (!v) return '';
  return `<p class="vac-banner">🏖 <span>${L(`Urlop od nawyków (${range(v)}) – ${d === today() ? 'dziś' : 'tego dnia'} nic nie przerywa serii.`, `Habit break (${range(v)}) – nothing breaks your streaks ${d === today() ? 'today' : 'on this day'}.`)}</span></p>`;
}
