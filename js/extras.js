// Dodatki do strony "Dziś": szybkie dodawanie, tydzień w skrócie, cele roczne,
// przypomnienie o nawykach, automatyczna kopia zapasowa.

import * as db from './db.js';
import * as M from './model.js';
import { icon, ico, openModal, closeModal, toast } from './ui.js';
import { today, addDays, weekStart, fmtDate, esc, num, sum, fmtNum, fmtMinutes, parseISO } from './util.js';
import { L } from './i18n.js';
import { stravaUntil, shortDay } from './imports.js';
import { spendBetween, topGroup, money, hasFinance } from './stats.js';
import { weekAvg } from './views/body.js';
// Zmiana wagi: zielono, gdy bliżej celu, czerwono, gdy dalej; bez celu – neutralnie
const kgClass = (a, b) => { const g = Number(M.settings().body?.goal); return !g ? 'flat' : Math.abs(a - g) < Math.abs(b - g) ? 'up' : 'down'; };

// ---------- Szybkie dodawanie ----------
const QUICK = () => [
  ['bieganie', 'run', L('Bieg', 'Run'), '#/bieganie?add=1'],
  ['rower', 'bike', L('Jazda', 'Ride'), '#/rower?add=1'],
  ['aktywnosci', 'act', L('Aktywność', 'Activity'), '#/aktywnosci?add=1'],
  ['cialo', 'scale', L('Waga', 'Weight'), '#/cialo?add=1'],
  ['zadania', 'tasks', L('Zadanie', 'Task'), 'task'],
  ['kalendarz', 'calendar', L('Wydarzenie', 'Event'), '#/kalendarz?add=1'],
  ['zakupy', 'cart', L('Zakupy', 'Shopping'), '#/zakupy?add=1'],
  ['kuchnia', 'cook', L('Danie', 'Dish'), '#/kuchnia?add=1'],
  ['jezyk', 'lang', L('Słówko', 'Word'), '#/jezyk?addword=1'],
  ['magia', 'magic', L('Sesja', 'Session') + ' · ' + M.pageTitle('magia', L('Magia', 'Magic')), '#/magia?add=1'],
  ['geo', 'geo', L('Wyjście geo', 'Geo outing'), '#/geo?add=1'],
];
export const quickAddButton = () => `<button class="btn quick-add-btn" data-action="quick-add" aria-label="${L('Szybkie dodawanie', 'Quick add')}">${icon('plus', 18)}<span>${L('Dodaj', 'Add')}</span></button>`;

export function quickAddModal(ctx, text = '') {
  const items = QUICK().filter(([mod]) => M.moduleOn(mod));
  const hasT = M.moduleOn('zadania'), hasN = M.moduleOn('notatki');
  // Jedno pole, dwa rodzaje: zadanie (termin, #lista, !) albo notatka („złap myśl”). Ostatni wybór zapamiętany.
  let kind = hasT && hasN ? (localStorage.getItem('dpd.qaKind') || 'task') : hasN ? 'note' : 'task';
  const PH = { task: L('np. zadzwonić do mamy jutro !', 'e.g. call mum tomorrow !'), note: L('Złap myśl… #etykieta', 'Catch a thought… #tag') };
  openModal(`<div class="qa-modal"><h2>${L('Szybkie dodawanie', 'Quick add')}</h2>
    <form class="quick-task" data-qt ${hasT || hasN ? '' : 'hidden'}>${hasT && hasN ? `<div class="seg sm qa-kind">${[['task', L('Zadanie', 'Task')], ['note', L('Notatka', 'Note')]].map(([k, l]) => `<a href="#" data-kind="${k}" class="${kind === k ? 'on' : ''}">${l}</a>`).join('')}</div>` : `<p class="qa-lbl">${hasN ? L('Notatka', 'Note') : L('Zadanie', 'Task')}</p>`}<div class="quick-task-row"><input name="t" placeholder="${PH[kind]}" aria-label="${L('Szybki wpis', 'Quick entry')}" autocomplete="off"><button class="btn" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 18)}</button></div></form>
    <p class="qa-lbl">${L('Nowy wpis', 'New entry')}</p>
    <div class="quick-grid">${items.filter(([, , , href]) => href !== 'task').map(([, ic, label, href]) => `<a class="quick-item" href="${href}" data-close><span class="qi-ic">${icon(ic, 20)}</span><span>${esc(label)}</span></a>`).join('')}</div></div>`, {
    onMount(m) {
      const f = m.querySelector('[data-qt]'), inp = f.elements.namedItem('t');
      if (text) inp.value = text; // tekst z „Udostępnij” w wersji na Androida
      f.querySelectorAll('[data-kind]').forEach((a) => a.addEventListener('click', (e) => {
        e.preventDefault(); kind = a.dataset.kind; localStorage.setItem('dpd.qaKind', kind);
        f.querySelectorAll('[data-kind]').forEach((x) => x.classList.toggle('on', x === a)); inp.placeholder = PH[kind]; inp.focus();
      }));
      f.onsubmit = async (e) => {
        e.preventDefault();
        const text = inp.value.trim();
        if (!text) return;
        if (kind === 'note') {
          const now = new Date().toISOString();
          await db.save('note', { title: '', body: text, pinned: false, created: now, updated: now });
          closeModal(); ctx.rerender(); toast(L('Zapisano notatkę', 'Note saved')); return;
        }
        const { parseQuick } = await import('./views/tasks.js');
        const q = parseQuick(text);
        await db.save('task', { title: q.title || text, due: q.due || null, done: false, prio: q.prio, list: q.list || null, created: today() });
        closeModal(); ctx.rerender(); toast(L('Dodano zadanie', 'Task added'));
      };
    },
  });
}

// ---------- Statystyki tygodnia (do podsumowania) ----------
function weekStats(ws) {
  const we = addDays(ws, 6);
  const inW = (d) => d >= ws && d <= we;
  const idx = M.buildIndex();
  const sc = M.weekScore(we > today() ? today() : we, idx);
  const runs = db.list('run').filter((r) => inW(r.data.date)), rides = db.list('ride').filter((r) => inW(r.data.date));
  const geo = M.geoByDate();
  const lang = db.list('lang').filter((r) => inW(r.data.date));
  return {
    habits: sc.perHabit?.length ? Math.round((sc.pct || 0) * 100) : null, // null = cały tydzień urlopu
    runKm: sum(runs.map((r) => Number(r.data.km) || 0)), runs: runs.length,
    rideKm: sum(rides.map((r) => Number(r.data.km) || 0)), rides: rides.length,
    actMin: sum(db.list('act').filter((r) => inW(r.data.date)).map((r) => (Number(r.data.sec) || 0) / 60)),
    finds: sum(Object.keys(geo).filter(inW).map((d) => Math.round(geo[d]))),
    langMin: sum(lang.map((r) => Number(r.data.minutes) || 0)), anki: lang.filter((r) => r.data.anki).length,
    tasks: db.list('task').filter((r) => r.data.done && r.data.doneAt && inW(r.data.doneAt)).length,
    meals: db.list('meal').filter((r) => inW(r.data.date)).length,
    kg: weekAvg(ws),
    spend: hasFinance() ? spendBetween(ws, we) : 0, top: hasFinance() ? topGroup(ws, we) : null,
    magic: sum(db.list('magic').filter((r) => inW(r.data.date)).map((r) => Number(r.data.minutes) || 0)),
  };
}

// Pokazuje się raz w tygodniu – w poniedziałek, za cały miniony tydzień (pon–nd). Domyślnie zwinięte do paska.
export function weekSummaryHtml(d, force = false) {
  if (d > today() && !force) return '';
  const dow = (parseISO(d).getDay() + 6) % 7;
  if (dow !== 0 && !force) return '';
  const ws = addDays(weekStart(d), -7), we = addDays(ws, 6);
  const cur = weekStats(ws), prev = weekStats(addDays(ws, -7));
  const until = stravaUntil(), stale = !!until && until < we; // treningi mogą nie być kompletne do końca tego tygodnia
  const delta = (a, b, fmt = (x) => fmtNum(x, 0)) => (a === b ? '<small class="same">=</small>' : `<small class="${a > b ? 'up' : 'down'}">${a > b ? '▲' : '▼'} ${fmt(Math.abs(a - b))}</small>`);
  const rows = [
    cur.habits === null ? null : [L("Nawyki", "Habits"), `${cur.habits}%`, prev.habits === null ? "" : delta(cur.habits, prev.habits, (x) => `${fmtNum(x, 0)} ${L('p.p.', 'pp')}`), '#7c6cf2', 'grid'],
    M.moduleOn('bieganie') && cur.runKm + prev.runKm ? [M.pageTitle('bieganie', L('Bieganie', 'Running')), `${fmtNum(cur.runKm, 1)} km`, delta(cur.runKm, prev.runKm, (x) => `${fmtNum(x, 1)} km`), '#22c55e', 'run'] : null,
    M.moduleOn('rower') && cur.rideKm + prev.rideKm ? [M.pageTitle('rower', L('Rower', 'Cycling')), `${fmtNum(cur.rideKm, 0)} km`, delta(cur.rideKm, prev.rideKm, (x) => `${fmtNum(x, 0)} km`), '#0ea5e9', 'bike'] : null,
    M.moduleOn('aktywnosci') && cur.actMin + prev.actMin ? [L('Aktywności', 'Activities'), fmtMinutes(cur.actMin), delta(cur.actMin, prev.actMin, fmtMinutes), '#14b8a6', 'act'] : null,
    M.moduleOn('jezyk') && cur.langMin + prev.langMin ? [M.pageTitle('jezyk', L('Język', 'Language')), fmtMinutes(cur.langMin), delta(cur.langMin, prev.langMin, fmtMinutes), '#e879f9', 'lang'] : null,
    M.moduleOn('geo') && cur.finds + prev.finds ? ['Geocaching', `${cur.finds}`, delta(cur.finds, prev.finds), '#84cc16', 'geo'] : null,
    M.moduleOn('magia') && cur.magic + prev.magic ? [M.pageTitle('magia', L('Magia', 'Magic')), fmtMinutes(cur.magic), delta(cur.magic, prev.magic, fmtMinutes), '#f5a524', 'magic'] : null,
    M.moduleOn('kuchnia') && cur.meals + prev.meals ? [L('Ugotowane', 'Cooked'), `${cur.meals}`, delta(cur.meals, prev.meals), '#f97316', 'cook'] : null,
    M.moduleOn('zadania') && cur.tasks + prev.tasks ? [L('Zadania zrobione', 'Tasks done'), `${cur.tasks}`, delta(cur.tasks, prev.tasks), '#6366f1', 'tasks'] : null,
  ].filter(Boolean);
  // Wydatki i waga – zdaniem pod listą, nie jako kolejne kafelki
  const notes = [];
  if (M.moduleOn('finanse') && cur.spend + prev.spend) {
    const dd = cur.spend - prev.spend;
    notes.push(`${ico('wallet')} ${L('Wydatki', 'Spending')}: <b>${money(cur.spend)}</b>${prev.spend && Math.abs(dd) >= 1 ? ` <span class="${dd > 0 ? 'down' : 'up'}">(${dd > 0 ? L(`o ${money(dd)} więcej`, `${money(dd)} more`) : L(`o ${money(-dd)} mniej`, `${money(-dd)} less`)} ${L('niż tydzień wcześniej', 'than the week before')})</span>` : ''}${cur.top ? `, ${L("najwięcej na", "most on")} ${cur.top.emoji || ''} ${esc(cur.top.name)} – ${money(cur.top.amount)}` : ''}.`);
  }
  if (M.moduleOn('cialo') && cur.kg !== null) {
    const dk = prev.kg !== null ? cur.kg - prev.kg : null;
    notes.push(`${ico('scale')} ${L('Średnia waga', 'Average weight')}: <b>${fmtNum(cur.kg, 1)} kg</b>${dk !== null && Math.abs(dk) >= 0.05 ? ` <span class="${kgClass(cur.kg, prev.kg)}">(${dk > 0 ? '+' : '−'}${fmtNum(Math.abs(dk), 1)} kg)</span>` : ''}.`);
  }
  if (!rows.length && !notes.length) return ''; // pusty tydzień – bez pustej karty
  // pasek zwinięty: 3 najważniejsze liczby
  const teaser = rows.slice(0, 3).map(([l, v]) => `<span><small>${esc(l)}</small> ${v}</span>`).join('');
  return `<details class="card week-sum"><summary><span class="wsum-t">${icon('calendar', 16)} <b>${L('Tydzień w skrócie', 'Week in brief')}</b><small class="muted">${fmtDate(ws, false)} – ${fmtDate(we, false)}</small></span><span class="wsum-teaser">${teaser}</span><span class="wsum-chev">${icon('right', 16)}</span></summary>
    <ul class="ws-list">${rows.map(([l, v, dl, c, ic]) => `<li style="--c:${c}"><span class="ws-ic">${icon(ic, 14)}</span><span class="ws-l">${esc(l)}</span><b>${v}</b>${stale && ['run', 'bike', 'act'].includes(ic) ? `<small class="ws-until" title="${L('Treningi są zapisane tylko do', 'Workouts are saved only up to')} ${shortDay(until)}">${ico('alert')} ${L('do', 'until')} ${shortDay(until)}</small>` : dl}</li>`).join('')}</ul>
    ${notes.length ? `<div class="ws-notes">${notes.map((n) => `<p>${n}</p>`).join('')}</div>` : ''}
    ${stale && rows.some((r) => ['run', 'bike', 'act'].includes(r[4])) ? `<p class="ws-stale">${ico('clock')} ${L(`Treningi są zapisane tylko do ${shortDay(until)}. Późniejsze uzupełni następny <a href="#/aktywnosci">import ze Stravy</a>.`, `Workouts are saved only up to ${shortDay(until)}. The next <a href="#/aktywnosci">Strava import</a> fills in later ones.`)}</p>` : ''}
    <p class="muted small ws-foot">${L('▲▼ w porównaniu z tygodniem wcześniej.', '▲▼ compared with the week before.')}</p></details>`;
}

// ---------- Cele roczne (opcjonalne) ----------
export const GOALS = () => ({
  run_km: { get label() { return `${M.pageTitle('bieganie', L('Bieganie', 'Running'))} (km)`; }, mod: 'bieganie', val: (y) => sum(db.list('run').filter((r) => r.data.date?.startsWith(y)).map((r) => Number(r.data.km) || 0)) },
  ride_km: { get label() { return `${M.pageTitle('rower', L('Rower', 'Cycling'))} (km)`; }, mod: 'rower', val: (y) => sum(db.list('ride').filter((r) => r.data.date?.startsWith(y)).map((r) => Number(r.data.km) || 0)) },
  act_h: { get label() { return `${M.pageTitle('aktywnosci', L('Aktywności', 'Activities'))} (${L('godziny', 'hours')})`; }, mod: 'aktywnosci', val: (y) => sum(db.list('act').filter((r) => r.data.date?.startsWith(y)).map((r) => (Number(r.data.sec) || 0) / 3600)) },
  geo_finds: { get label() { return `${M.pageTitle('geo', 'Geocaching')} (${L('skrytki', 'finds')})`; }, mod: 'geo', val: (y) => { const g = M.geoByDate(); return sum(Object.keys(g).filter((d) => d.startsWith(y)).map((d) => Math.round(g[d]))); } },
  lang_days: { get label() { return `${M.pageTitle('jezyk', L('Język', 'Language'))} (${L('dni nauki', 'study days')})`; }, mod: 'jezyk', val: (y) => db.list('lang').filter((r) => r.data.date?.startsWith(y) && (r.data.anki || Number(r.data.minutes) > 0 || r.data.acts?.length)).length },
  magic_h: { get label() { return `${M.pageTitle('magia', L('Magia', 'Magic'))} (${L('godziny', 'hours')})`; }, mod: 'magia', val: (y) => sum(db.list('magic').filter((r) => r.data.date?.startsWith(y)).map((r) => (Number(r.data.minutes) || 0) / 60)) },
  meals: { get label() { return `${M.pageTitle('kuchnia', L('Kuchnia', 'Kitchen'))} (${L('dania', 'dishes')})`; }, mod: 'kuchnia', val: (y) => db.list('meal').filter((r) => r.data.date?.startsWith(y)).length },
  tasks: { get label() { return `${M.pageTitle('zadania', L('Zadania', 'Tasks'))} (${L('zrobione', 'done')})`; }, mod: 'zadania', val: (y) => db.list('task').filter((r) => r.data.done && r.data.doneAt?.startsWith(y)).length },
});

export function goalsHtml() {
  const goals = M.settings().goals || {};
  const defs = GOALS();
  const y = today().slice(0, 4);
  const start = parseISO(`${y}-01-01`), end = parseISO(`${Number(y) + 1}-01-01`);
  const frac = (parseISO(today()) - start + 864e5) / (end - start);
  const rows = Object.entries(goals).filter(([k, g]) => defs[k] && Number(g) > 0 && M.moduleOn(defs[k].mod)).map(([k, g]) => {
    const v = defs[k].val(y), target = Number(g), plan = target * frac, diff = v - plan;
    const pct = Math.min(100, Math.round((v / target) * 100));
    return `<li><div class="row-between"><span>${esc(defs[k].label)}</span><b>${fmtNum(v, v < 100 ? 1 : 0)} / ${fmtNum(target, 0)}</b></div>
      <span class="goal-track"><span style="width:${pct}%"></span><i style="left:${Math.min(100, frac * 100).toFixed(1)}%" title="${L('plan na dziś', 'plan for today')}"></i></span>
      <small class="${diff >= 0 ? 'up' : 'muted'}">${v >= target ? L('cel osiągnięty', 'goal reached') : diff >= 0 ? L(`${fmtNum(diff, 0)} przed planem`, `${fmtNum(diff, 0)} ahead of plan`) : L(`${fmtNum(-diff, 0)} za planem`, `${fmtNum(-diff, 0)} behind plan`)}</small></li>`;
  });
  if (!rows.length) return '';
  return `<section class="card goals-card"><div class="card-head"><h3>${icon('flag', 18)} ${L(`Cele na ${y}`, `Goals for ${y}`)}</h3><a class="link-btn small" href="#/ustawienia?s=cele">${L('zmień', 'edit')}</a></div><ul class="goals">${rows.join('')}</ul></section>`;
}

// ---------- Przypomnienie o nawykach ----------
// settings.reminder = { on: true, time: '21:00' }. Na stronie "Dziś" baner po tej godzinie,
// a w zainstalowanej aplikacji (Chrome na Androidzie) także powiadomienie z service workera.
// Codzienne nawyki z innych zakładek (Cardistry, język) też tu są: dopóki nie ma wpisu, jest co uzupełnić.
export const undoneHabits = (d = today()) => {
  const idx = M.buildIndex();
  return M.activeHabits().filter((h) => !h.perWeek && !M.isOff(d, h) && !(d >= today() && M.selfScreen(h)) && !M.isDone(h, M.habitValue(h, d, idx)));
};
export function reminderBanner(d) {
  const r = M.settings().reminder;
  if (!r?.on || d !== today()) return '';
  const now = new Date(), [hh, mm] = (/^\d{1,2}:\d{2}$/.test(r.time || '') ? r.time : '21:00').split(':').map(Number);
  if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm) return '';
  const left = undoneHabits(d);
  if (!left.length) return '';
  return `<div class="reminder-banner">${ico('bell')} ${L('Jeszcze do odhaczenia', 'Still to tick off')}: <b>${left.map((h) => esc(h.name)).join(', ')}</b></div>`;
}
export async function setupReminderSync(on) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg?.periodicSync) return false;
    if (!on) { await reg.periodicSync.unregister('dpd-reminder'); return true; }
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
    if (st.state !== 'granted') return false;
    await reg.periodicSync.register('dpd-reminder', { minInterval: 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}

// ---------- Automatyczna kopia zapasowa (na tym urządzeniu) ----------
// Z wybranym folderem (Chrome/Edge na komputerze) kopia zapisuje się tam bez pobierania;
// bez folderu – jak dotąd trafia do „Pobranych”.
export async function autoBackupCheck() {
  try {
    if (localStorage.getItem('dpd.autoBackup') !== '1' || !db.allRecords().length) return;
    const last = localStorage.getItem('dpd.lastExport');
    const every = localStorage.getItem('dpd.autoBackupDays') === '1' ? 1 : 7; // co tydzień (domyślnie) albo codziennie
    if (last && (parseISO(today()) - parseISO(last)) / 864e5 < every) return;
    const BD = await import('./backupdir.js');
    const dir = await BD.getDir();
    if (dir) {
      const name = `day-by-day-${today()}.json`;
      const save = async (ask) => {
        if (await BD.permission(dir, ask) !== 'granted') return false;
        const json = db.exportJSON();
        await BD.writeBackup(dir, name, json);
        await BD.writeBackup(dir, 'day-by-day-latest.json', json); // zawsze najnowsza kopia pod stałą nazwą (np. dla Claude'a)
        localStorage.setItem('dpd.lastExport', today());
        toast(L(`Zapisano kopię w folderze „${dir.name}”`, `Backup saved to the “${dir.name}” folder`), 3500);
        return true;
      };
      if (await save(false)) return;
      // przeglądarka wymaga kliknięcia, żeby znów pozwolić na zapis w folderze
      const t = toast(L('Czas na cotygodniową kopię zapasową.', 'Time for the weekly backup.'), 20000);
      const b = document.createElement('button');
      b.className = 'toast-btn'; b.type = 'button'; b.textContent = L('Zapisz w folderze', 'Save to folder');
      b.onclick = async () => { b.disabled = true; try { if (!(await save(true))) toast(L('Brak zgody na zapis w folderze', 'No permission to write to the folder')); } catch { toast(L('Nie udało się zapisać kopii', 'Could not save the backup')); } t.remove(); };
      t.append(' ', b);
      return;
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([db.exportJSON()], { type: 'application/json' }));
    a.download = `day-by-day-${today()}.json`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    localStorage.setItem('dpd.lastExport', today());
    toast(L('Pobrano cotygodniową kopię zapasową', 'Weekly backup downloaded'), 3500);
  } catch { /* brak dostępu do localStorage */ }
}
