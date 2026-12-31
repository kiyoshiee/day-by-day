// Zadania „co miesiąc”: { rep: 'm', repDay: 10 }. Po odhaczeniu (w aplikacji, na widżecie albo przez Claude'a) powstaje
// następne, a odhaczone pamięta je w `next`. Cofnięcie odhaczenia usuwa to następne. Wołane po każdej zmianie danych (app.js).
import * as db from './db.js';
import { daysInMonth, today } from './util.js';

// pierwszy taki dzień miesiąca po terminie i po dniu zrobienia (31. w krótszym miesiącu = ostatni dzień)
export function nextDue(due, doneAt, day) {
  const after = doneAt && doneAt > due ? doneAt : due;
  let y = Number(due.slice(0, 4)), m = Number(due.slice(5, 7)) - 1;
  for (;;) {
    const d = `${y}-${String(m + 1).padStart(2, '0')}-${String(Math.min(day, daysInMonth(y, m))).padStart(2, '0')}`;
    if (d > after) return d;
    if (++m > 11) { m = 0; y++; }
  }
}

export function rollTasks() {
  const out = [], gone = [];
  for (const r of db.list('task')) {
    const x = r.data;
    if (x.done && x.rep === 'm' && x.due && !x.next) {
      const day = x.repDay || Number(x.due.slice(8)), due = nextDue(x.due, String(x.doneAt || '').slice(0, 10), day);
      const id = `${r.id.split('~')[0]}~${due}`; // stałe id: dwa urządzenia naraz nie zrobią dwóch zadań
      if (!db.get(id)) out.push({ kind: 'task', id, data: { title: x.title, due, done: false, list: x.list || null, note: x.note || '', prio: x.prio || 0, rep: 'm', repDay: day, created: today() } });
      out.push({ kind: 'task', id: r.id, data: { ...x, next: id } });
    } else if (!x.done && x.next) {
      const n = db.get(x.next);
      if (n && !n.data.done) gone.push(n.id);
      out.push({ kind: 'task', id: r.id, data: { ...x, next: null } });
    }
  }
  if (out.length) db.saveMany(out);
  gone.forEach((id) => db.remove(id));
}
