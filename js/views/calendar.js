// Widok "Kalendarz": wydarzenia z Kalendarza Google (czytanie i dodawanie) albo, bez Google,
// lokalne wydarzenia z przyciskiem "Dodaj do kalendarza w telefonie" (plik .ics działa z każdym kalendarzem).
//
// Google: logowanie przez Google Identity Services w przeglądarce (bez serwera). Potrzebny jest
// identyfikator klienta OAuth (Client ID) – w js/config.js albo wpisany w tej zakładce (dla innych kont).
// Token żyje ok. godziny i jest w pamięci tej przeglądarki (localStorage), nigdzie nie wysyłamy go dalej.
//
// Rekordy: event:<id> -> { title, date, time, end, allDay, location, notes, gid }

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, ico, todayBtn, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, addDays, fmtDate, fmtDow, esc, itemTitle, cap, parseISO, pad, weekStart, MONTHS, MONTHS_SHORT, DOW_SHORT } from '../util.js';
import { L, locale, plural } from '../i18n.js';
const fmtTime = (ts) => { const d = new Date(ts); const opt = { hour: '2-digit', minute: '2-digit' }; return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString(locale(), opt) : d.toLocaleString(locale(), { day: 'numeric', month: 'short', ...opt }); };
import { GOOGLE_CLIENT_ID } from '../config.js';
import { inApk } from '../start.js';
import { isOwner } from '../owner.js';
import * as tasksView from './tasks.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const clientId = () => (M.settings().calendar?.clientId || GOOGLE_CLIENT_ID || '').trim();
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

// Google daje stronom bez serwera dostęp na ok. godzinę. Żeby nie podpinać za każdym razem:
// pamiętamy, że kalendarz był połączony (dpd.gcal.on), trzymamy ostatnio pobrane wydarzenia
// (dpd.gcal.cache) i odnawiamy dostęp bez pytań przy pierwszym dotknięciu strony kalendarza.
const ls = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* brak */ } }, del: (k) => { try { localStorage.removeItem(k); } catch { /* brak */ } } };
let token = null, tokenExp = 0, gEvents = null, gAt = 0, gError = null, loading = false, fresh = false, renewing = false;
try { const t = JSON.parse(ls.get('dpd.gtoken') || 'null'); if (t && t.exp > Date.now()) { token = t.token; tokenExp = t.exp; } } catch { /* brak */ }
try { const c = JSON.parse(ls.get('dpd.gcal.cache') || 'null'); if (c?.events) { gEvents = c.events; gAt = c.at; } } catch { /* brak */ }
const connected = () => token && tokenExp > Date.now() + 30000;
const wasOn = () => ['1', 'server'].includes(ls.get('dpd.gcal.on'));

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
const setToken = (r) => {
  token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
  ls.set('dpd.gtoken', JSON.stringify({ token, exp: tokenExp }));
};

// ---------- Stały dostęp przez funkcję Supabase (supabase/functions/google-token) ----------
// Zalogowani: Google daje jednorazowy kod, funkcja trzyma klucz odświeżania i wydaje nowy dostęp,
// kiedy stary wygaśnie – bez okienek. Gdy funkcji nie ma, działa stary sposób (okienko co godzinę).
let serverOk = true; // false do końca sesji, gdy funkcja nie jest wdrożona
let serverTriedAt = 0; // kiedy ostatnio próbowano odnowić po cichu (w trybie „server” ponawiamy co najwyżej raz na minutę)
async function serverRenew() {
  if (!serverOk || !db.sync.user || !clientId()) return false;
  serverTriedAt = Date.now();
  try {
    const { data, status } = await db.callFunction('google-token', { action: 'refresh' });
    if (status === 200 && data?.access_token) { setToken(data); ls.set('dpd.gcal.on', 'server'); gError = null; return true; }
    if (status === 404 && data?.error === 'none') { if (ls.get('dpd.gcal.on') === 'server') ls.del('dpd.gcal.on'); return false; }
    if (status === 404 || status === 0) { serverOk = false; } // funkcja niewdrożona
  } catch { /* offline */ }
  return false;
}
async function connectServer(ctx) {
  const cc = window.google.accounts.oauth2.initCodeClient({
    client_id: clientId(), scope: SCOPE, ux_mode: 'popup',
    callback: async (r) => {
      if (r.error) { renewing = false; gError = r.error; ctx.rerender(); return; }
      let data = null, status = 0;
      try { ({ data, status } = await db.callFunction('google-token', { action: 'exchange', code: r.code })); } catch { /* funkcja niedostępna */ }
      renewing = false;
      if (status !== 200 || !data?.access_token) {
        // Bez automatycznego przełączania: okienko otwarte nie z kliknięcia telefon i tak zablokuje.
        // Kolejne „Połącz” w tej sesji użyje zwykłego sposobu (dostęp na godzinę).
        serverOk = false; gError = `server: ${data?.error || data?.code || status}`;
        toast(L(`Serwer kalendarza zwrócił błąd: ${data?.error || data?.code || status}${data?.detail ? ` (${data.detail})` : ''}. Połącz ponownie.`, `Calendar server error: ${data?.error || data?.code || status}${data?.detail ? ` (${data.detail})` : ''}. Connect again.`), 9000);
        ctx.rerender(); return;
      }
      setToken(data); ls.set('dpd.gcal.on', 'server'); gError = null;
      if (!data.saved) toast(L('Google nie dał stałego dostępu. Usuń „Day by day” w myaccount.google.com/permissions i połącz jeszcze raz.', 'Google did not grant lasting access. Remove “Day by day” at myaccount.google.com/permissions and connect again.'), 9000);
      fetchGoogle(ctx);
    },
    error_callback: () => { renewing = false; ctx.rerender(); },
  });
  renewing = true;
  cc.requestCode();
}

async function connect(ctx, silent = false) {
  if (!clientId()) return;
  try { await loadGis(); } catch { toast(L('Nie udało się wczytać logowania Google', 'Could not load Google sign-in')); return; }
  if (!silent && db.sync.user && serverOk) {
    // stały dostęp już był – najpierw po cichu, okienko Google tylko gdy to się nie uda
    if (ls.get('dpd.gcal.on') === 'server' && await serverRenew()) { ctx.rerender(); return fetchGoogle(ctx); }
    return connectServer(ctx);
  }
  const tc = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId(), scope: SCOPE,
    callback: (r) => {
      renewing = false;
      if (r.error) { gError = r.error; ctx.rerender(); return; }
      setToken(r); ls.set('dpd.gcal.on', '1');
      gError = null; fetchGoogle(ctx);
    },
    error_callback: () => { renewing = false; ctx.rerender(); }, // np. zamknięte okienko
  });
  renewing = true;
  // Po pierwszej zgodzie kolejne odnowienia idą bez ekranu zgody (okienko samo się zamyka).
  tc.requestAccessToken({ prompt: silent || wasOn() ? '' : 'consent' });
}
async function gapi(url, opts = {}, retry = true) {
  if (!connected() && ls.get('dpd.gcal.on') === 'server') await serverRenew();
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) {
    token = null;
    if (retry && await serverRenew()) return gapi(url, opts, false); // dostęp wygasł – nowy z serwera i jeszcze raz
    throw new Error('auth');
  }
  if (!r.ok) throw new Error(`${r.status}`);
  return r.status === 204 ? null : r.json();
}
// Treść wydarzenia w formacie Google Calendar API
const gBody = (x) => ({ summary: x.title, location: x.location || '', description: x.notes || '',
  // null czyści drugie pole przy PATCH (zmiana „cały dzień” ↔ godzina)
  start: x.allDay || !x.time ? { date: x.date, dateTime: null, timeZone: null } : { date: null, dateTime: `${x.date}T${x.time}:00`, timeZone: tz() },
  end: x.allDay || !x.time ? { date: addDays(x.endDate || x.date, 1), dateTime: null, timeZone: null } : { date: null, dateTime: `${x.endDate || x.date}T${x.end || addHour(x.time)}:00`, timeZone: tz() } });

// Wydarzenia dodane w aplikacji bez połączenia z Google (od dziś w przód) wysyłamy do Google,
// a lokalną kopię usuwamy – od teraz żyją w Kalendarzu Google (i na telefonie).
async function pushLocal() {
  const pending = db.list('event').filter((r) => !r.data.gid && (r.data.endDate || r.data.date) >= today());
  let n = 0;
  for (const r of pending) {
    try { await gapi(API, { method: 'POST', body: JSON.stringify(gBody(r.data)) }); await db.remove(r.id); n++; } catch { /* spróbujemy następnym razem */ }
  }
  if (n) toast(L(`Przeniesiono do Kalendarza Google: ${n}`, `Moved to Google Calendar: ${n}`));
}

async function fetchGoogle(ctx) {
  if (!connected() || loading) return;
  loading = true;
  try {
    if (!ctx.quiet) await pushLocal();
    const q = new URLSearchParams({ timeMin: new Date(Date.now() - 62 * 86400000).toISOString(), timeMax: new Date(Date.now() + 186 * 86400000).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const j = await gapi(`${API}?${q}`);
    gEvents = (j.items || []).filter((e) => e.status !== 'cancelled').map((e) => ({
      gid: e.id, kind: e.eventType || '', title: e.summary || L('(bez tytułu)', '(no title)'), location: e.location || '', notes: e.description || '', link: e.htmlLink,
      allDay: !!e.start?.date, date: (e.start?.date || e.start?.dateTime || '').slice(0, 10),
      time: e.start?.dateTime ? e.start.dateTime.slice(11, 16) : '', end: e.end?.dateTime ? e.end.dateTime.slice(11, 16) : '',
      endDate: e.end?.date ? addDays(e.end.date, -1) : e.end?.dateTime?.slice(11, 16) === '00:00' ? addDays(e.end.dateTime.slice(0, 10), -1) : (e.end?.dateTime || '').slice(0, 10),
    }));
    gAt = Date.now(); fresh = true;
    ls.set('dpd.gcal.cache', JSON.stringify({ events: gEvents, at: gAt }));
    gError = null;
  } catch (err) { gError = err.message; }
  loading = false;
  ctx.rerender();
}

// ---------- Plik .ics (dowolny kalendarz: Google, Apple, Outlook, Samsung) ----------
const icsDate = (d, t) => (t ? `${d.replace(/-/g, '')}T${t.replace(':', '')}00` : d.replace(/-/g, ''));
const icsEsc = (s) => String(s || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
function downloadIcs(e) {
  const end = addDays(e.endDate || e.date, 1);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Day by day//EN', 'BEGIN:VEVENT', `UID:${e.id || Date.now()}@daybyday`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    e.allDay || !e.time ? `DTSTART;VALUE=DATE:${icsDate(e.date)}` : `DTSTART;TZID=${tz()}:${icsDate(e.date, e.time)}`,
    e.allDay || !e.time ? `DTEND;VALUE=DATE:${icsDate(end)}` : `DTEND;TZID=${tz()}:${icsDate(e.endDate || e.date, e.end || addHour(e.time))}`,
    `SUMMARY:${icsEsc(e.title)}`, e.location ? `LOCATION:${icsEsc(e.location)}` : '', e.notes ? `DESCRIPTION:${icsEsc(e.notes)}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = `${(e.title || 'event').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const addHour = (t) => { const [h, m] = t.split(':').map(Number); return h >= 23 ? '23:59' : `${pad(h + 1)}:${pad(m)}`; };

const hidden = () => new Set(M.settings().calendar?.hidden || []);
// Wydarzenie trwa od date do endDate (włącznie); bez endDate – jeden dzień
const endOf = (e) => (e.endDate && e.endDate > e.date ? e.endDate : e.date);
const onDay = (e, d) => e.date <= d && d <= endOf(e);
const multi = (e) => endOf(e) > e.date;
// Zakres w kolumnie czasu: data początku, pionowa kreska, data końca (godziny, jeśli są)
const spanV = (e) => { const s = (d) => `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]}`; return `<span class="ev-range"><span>${s(e.date)}${e.time ? `<small>${e.time}</small>` : ""}</span><i aria-hidden="true"></i><span>${s(endOf(e))}${e.end ? `<small>${e.end}</small>` : ""}</span></span>`; };
const evSort = (a, b) => (a.date + (a.allDay ? '' : a.time || '99')).localeCompare(b.date + (b.allDay ? '' : b.time || '99'));

export function render(p) {
  const t = today();
  const hasT = M.moduleOn('zadania');
  const view = p.v === 'month' ? 'month' : p.v === 'tasks' && hasT ? 'tasks' : 'list';
  const local = db.list('event').map((r) => ({ id: r.id, ...r.data }));
  const hid = hidden();
  // Wydarzenia z Google + lokalne, które nie zostały jeszcze wysłane do Google (ukryte urodziny itp. pomijamy)
  const all = [...(gEvents || []), ...local.filter((e) => !e.gid || !gEvents)].filter((e) => !hid.has(e.gid)).sort(evSort);
  // zadania z terminem: na liście tylko otwarte, w miesiącu po wybraniu dnia także zrobione (przekreślone)
  const allT = hasT ? db.list('task') : [], tasks = allT.filter((r) => r.data.due), openT = tasks.filter((r) => !r.data.done);
  const late = openT.filter((r) => r.data.due < t).sort((a, b) => a.data.due.localeCompare(b.data.due));
  const hasClient = !!clientId();
  // identyfikator Google ustawia tylko właściciel (albo ktoś z własną kopią aplikacji, bez domyślnego)
  const canSetup = isOwner() || !GOOGLE_CLIENT_ID;
  const expired = gError === 'auth';

  const status = !hasClient
    ? `<p class="muted small">${L('Wydarzenia zapisują się w aplikacji. Kalendarz Google wymaga jednorazowej konfiguracji: ', 'Events are saved in the app. Google Calendar needs a one-time setup: ')}<button class="link-btn" data-action="setup">${L('konfiguracja', 'setup')}</button></p>`
    : !connected() && renewing ? `<span class="small muted">${L('Odświeżanie połączenia z Google…', 'Refreshing the Google connection…')}</span>`
    : !connected() && wasOn() ? `<span class="small muted">${gAt ? L(`Wydarzenia z ${fmtTime(gAt)}`, `Events as of ${fmtTime(gAt)}`) : L('Kalendarz Google – połączenie wygasło', 'Google Calendar – connection expired')}</span><span class="cal-links"><button class="btn sm" data-action="connect">${icon('sync', 16)} ${L('Odśwież', 'Refresh')}</button><button class="link-btn small" data-action="disconnect">${L('rozłącz', 'disconnect')}</button></span>`
    : connected() ? `<span class="small ok-line">● ${L('Kalendarz Google', 'Google Calendar')}</span><span class="cal-links"><button class="link-btn small" data-action="refresh">${L('odśwież', 'refresh')}</button><button class="link-btn small" data-action="disconnect">${L('rozłącz', 'disconnect')}</button></span>`
      : `<span class="small ${expired ? 'warn-line' : 'muted'}">${expired ? L('Połączenie z Google wygasło (trzyma się ok. godzinę).', 'The Google connection expired (it lasts about an hour).') : gError ? `${L('Nie udało się połączyć', 'Could not connect')} (${esc(gError)})` : L('Kalendarz Google nie jest połączony.', 'Google Calendar is not connected.')}</span>
        <span class="cal-links"><button class="btn sm" data-action="connect">${icon('calendar', 16)} ${expired ? L('Połącz ponownie', 'Reconnect') : L('Połącz', 'Connect')}</button>${canSetup ? `<button class="link-btn small" data-action="setup">${L('ustawienia', 'settings')}</button>` : ''}</span>`;

  // inList: w liście zakres dni jest już w lewej kolumnie, więc przy wydarzeniu tylko liczba dni (i godziny)
  const nDays = (e) => Math.round((parseISO(endOf(e)) - parseISO(e.date)) / 864e5) + 1;
  const item = (e, inList) => `<li class="ev${e.gid ? ' g' : ''}${e.kind === 'birthday' ? ' bday' : ''}"><button data-action="open" data-id="${esc(e.id || '')}" data-gid="${esc(e.gid || '')}">
      <span class="ev-time${multi(e) ? ' multi' : ''}">${multi(e) && inList === true ? `${nDays(e)} ${plural(nDays(e), 'dzień', 'dni', 'dni', ['day', 'days'])}${e.time ? `<small>${e.time}${e.end ? `–${e.end}` : ''}</small>` : ''}` : multi(e) ? spanV(e) : e.allDay || !e.time ? (e.kind === 'birthday' ? ico('cake') : L('cały dzień', 'all day')) : `${e.time}${e.end ? `<small>${e.end}</small>` : ''}`}</span>
      <span class="ev-main"><b>${esc(e.title)}</b>${e.location ? `<small class="muted">${ico('mapPin')} ${esc(e.location)}</small>` : ''}</span></button></li>`;
  const taskItem = (r) => `<li class="ev task${r.data.done ? ' done' : ''}${r.data.prio ? ' prio' : ''}"><div class="ev-row"><span class="ev-tick"><button class="tick sm${r.data.done ? ' on' : ''}" data-action="task-done" data-id="${r.id}" aria-label="${r.data.done ? L('Odznacz', 'Untick') : L('Zrobione', 'Done')}">${icon('check', 14)}</button></span><button class="ev-main" data-action="task-edit" data-id="${r.id}"><b>${esc(r.data.title)}</b>${r.data.list ? `<small class="muted">#${esc(r.data.list)}</small>` : ''}</button></div></li>`;

  let body, nav = ''; // nav: ‹ miesiąc › Dziś – zawsze zaraz pod zakładkami (jak na innych stronach)
  if (view === 'tasks') body = tasksView.render(p, { embedded: true });
  else if (view === 'list') {
    const up = all.filter((e) => endOf(e) >= t).map((e) => (e.date < t ? { ...e, shown: t } : { ...e, shown: e.date }));
    const days = [...new Set([...up.map((e) => e.shown), ...openT.filter((r) => r.data.due >= t && r.data.due <= addDays(t, 30)).map((r) => r.data.due)])].sort().slice(0, 45);
    const dayLabel = (d) => (d === t ? L('Dziś', 'Today') : d === addDays(t, 1) ? L('Jutro', 'Tomorrow') : cap(fmtDow(d)));
    const dm_ = (d) => `<b>${Number(d.slice(8))}</b><small>${esc(MONTHS_SHORT[Number(d.slice(5, 7)) - 1])}</small>`;
    body = days.length ? days.map((d) => {
      // wydarzenie na kilka dni zaczynające się tego dnia: w lewej kolumnie od – kreska – do
      const ends = up.filter((e) => e.shown === d && multi(e)).map(endOf).sort();
      const to = ends[ends.length - 1];
      return `<section class="ev-day${d === t ? ' is-today' : ''}${to ? ' is-range' : ''}"><div class="ev-date">${dm_(d)}${to ? `<i class="ev-date-line" aria-hidden="true"></i>${dm_(to)}` : ''}</div>
      <div class="ev-col"><h3>${dayLabel(d)}${to ? ` <span class="muted">– ${fmtDow(to)}</span>` : ''}</h3>
      <ul class="ev-list">${up.filter((e) => e.shown === d).map((e) => item(e, true)).join('')}${openT.filter((r) => r.data.due === d).map(taskItem).join('')}</ul></div></section>`;
    }).join('')
      : emptyState(L('Nic zaplanowanego na najbliższe tygodnie.', 'Nothing planned for the coming weeks.'));
    // zaległe zadania na górze listy (inaczej znikałyby z oczu, bo lista zaczyna się od dziś)
    if (late.length) body = `<section class="ev-day is-late"><div class="ev-date"><b>!</b><small>${L('zaległe', 'overdue')}</small></div>
      <div class="ev-col"><h3>${L('Zaległe zadania', 'Overdue tasks')} ${tasksView.lateAllBtn(late.length)}</h3><ul class="ev-list">${late.map((r) => taskItem(r).replace('</b>', `</b><small class="warn-line">${esc(fmtDate(r.data.due))}</small>`).replace(/<\/div><\/li>$/, `${tasksView.lateActions(r.id)}</div></li>`)).join('')}</ul></div></section>${body}`;
  } else {
    const m = /^\d{4}-(0[1-9]|1[0-2])$/.test(p.m || '') ? p.m : t.slice(0, 7);
    const first = `${m}-01`, start = addDays(first, -((parseISO(first).getDay() + 6) % 7));
    const prevM = addDays(first, -1).slice(0, 7), nextM = addDays(first, 32).slice(0, 7);
    const cells = [...Array(42)].map((_, i) => addDays(start, i));
    const sel = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && addDays(p.d, 0) === p.d ? p.d : (t.startsWith(m) ? t : first);
    nav = `<div class="toolbar cal-nav"><a class="icon-btn" href="#/kalendarz?v=month&m=${prevM}" aria-label="${L('Poprzedni miesiąc', 'Previous month')}">${icon('left')}</a><h2 class="month-title">${cap(MONTHS[Number(m.slice(5)) - 1])} ${m.slice(0, 4)}</h2><a class="icon-btn" href="#/kalendarz?v=month&m=${nextM}" aria-label="${L('Następny miesiąc', 'Next month')}">${icon('right')}</a>${todayBtn('#/kalendarz?v=month', m === t.slice(0, 7))}</div>`;
    body = `
      <div class="cal-grid">${DOW_SHORT.map((w) => `<span class="cal-h">${w}</span>`).join('')}${cells.map((d) => {
        const evs = all.filter((e) => onDay(e, d)), tk = openT.filter((r) => r.data.due === d);
        return `<a class="cal-cell${d.startsWith(m) ? '' : ' out'}${d === t ? ' today' : ''}${d === sel ? ' sel' : ''}" href="#/kalendarz?v=month&m=${m}&d=${d}"><span class="cal-n">${Number(d.slice(8))}</span>${evs.slice(0, 3).map((e) => `<span class="cal-ev${e.gid ? ' g' : ''}${multi(e) ? ` multi${e.date === d ? ' first' : ''}${endOf(e) === d ? ' last' : ''}` : ''}">${e.kind === 'birthday' ? `${ico('cake')} ` : ''}${esc(e.title)}</span>`).join('')}${evs.length > 3 ? `<span class="cal-more">+${evs.length - 3}</span>` : ''}${tk.length ? '<i class="cal-dot"></i>' : ''}</a>`;
      }).join('')}</div>
      <section class="ev-day sel-day"><div class="ev-col"><h3>${cap(fmtDow(sel))} <span class="muted">${fmtDate(sel)}</span> <button class="link-btn small" data-action="add-on" data-date="${sel}">+ ${L('dodaj', 'add')}</button></h3>
        <ul class="ev-list">${all.filter((e) => onDay(e, sel)).map(item).join('')}${tasks.filter((r) => r.data.due === sel).map(taskItem).join('')}</ul>${!all.some((e) => onDay(e, sel)) && !tasks.some((r) => r.data.due === sel) ? `<p class="muted small">${L('Nic tego dnia.', 'Nothing on this day.')}</p>` : ''}</div></section>`;
  }

  // pasek postępu zadań w tym tygodniu (termin w tym tygodniu albo zrobione w tym tygodniu)
  const ws = weekStart(t), we = addDays(ws, 6);
  const wkT = allT.filter((r) => (r.data.due && r.data.due >= ws && r.data.due <= we) || (r.data.done && r.data.doneAt >= ws && r.data.doneAt <= we));
  const wkDone = wkT.filter((r) => r.data.done).length;
  const weekBar = hasT && view !== 'tasks' && wkT.length ? `<a class="plan-week" href="#/kalendarz?v=tasks"><span>${L('Zadania w tym tygodniu', 'Tasks this week')}</span><span class="plan-week-bar"><i style="width:${Math.round((wkDone / wkT.length) * 100)}%"></i></span><b>${wkDone}/${wkT.length}</b>${late.length ? `<small class="warn-line">${L(`zaległe: ${late.length}`, `overdue: ${late.length}`)}</small>` : ''}</a>` : '';
  const openCount = allT.filter((r) => !r.data.done).length;
  return `<header class="page-head"><div><p class="eyebrow">${hasT ? L('Wydarzenia i zadania', 'Events and tasks') : L('Plan', 'Plan')}</p><h1>${esc(M.pageTitle('kalendarz', L('Kalendarz', 'Calendar')))}</h1></div>
    <div class="head-actions">${hasT && view !== 'tasks' ? `<button class="btn ghost" data-action="add-task">${icon('plus', 18)} ${L('Zadanie', 'Task')}</button>` : ''}<button class="btn" data-action="add">${icon('plus', 18)} ${L('Wydarzenie', 'Event')}</button></div></header>
  <div class="seg block"><a href="#/kalendarz?v=list" class="${view === 'list' ? 'on' : ''}">${L('Lista', 'List')}</a><a href="#/kalendarz?v=month" class="${view === 'month' ? 'on' : ''}">${L('Miesiąc', 'Month')}</a>${hasT ? `<a href="#/kalendarz?v=tasks" class="${view === 'tasks' ? 'on' : ''}">${L('Zadania', 'Tasks')}${openCount ? ` <small>${openCount}</small>` : ''}</a>` : ''}</div>
  ${nav}${view === 'tasks' ? body : `${weekBar}<div class="cal-status">${status}</div>
  <div class="card cal-body">${body}</div>`}
  ${view === 'tasks' ? '' : `<button class="fab" data-action="${hasT ? 'add-choose' : 'add'}" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 22)}<span>${hasT ? L('Dodaj', 'Add') : L('Wydarzenie', 'Event')}</span></button>`}`;
}

// ---------- Wybór godziny: pełne godziny + :15/:30/:45 (natywne pole wstawia bieżące minuty, np. 14:26) ----------
const pad2 = (n) => String(n).padStart(2, '0');
export const timeBtn = (name, v, ph) => `<span class="tp"><input type="hidden" name="${name}" value="${v || ''}"><button type="button" class="tp-btn${v ? '' : ' empty'}" data-tp="${name}" data-ph="${ph}">${icon('clock', 16)}<span>${v || ph}</span></button></span>`;
let tpPop = null;
const tpClose = () => { tpPop?.remove(); tpPop = null; };
export function tpOpen(btn, onPick) {
  tpClose();
  const inp = btn.parentElement.querySelector('input'), cur = inp.value || '';
  const [ch, cm] = cur ? cur.split(':') : ['', '00'];
  tpPop = document.createElement('div'); tpPop.className = 'tp-pop';
  const parts = [[L('Rano', 'Morning'), 6], [L('Po południu', 'Afternoon'), 12], [L('Wieczór', 'Evening'), 18], [L('Noc', 'Night'), 0]];
  tpPop.innerHTML = `<div class="tp-head"><span class="tp-lbl">${L('Godzina', 'Time')}</span><b class="tp-now">${cur || '––:––'}</b></div>
    <div class="tp-hours">${parts.map(([lbl, s]) => `<span class="tp-part">${lbl}</span>${[0, 1, 2, 3, 4, 5].map((k) => { const h = s + k; return `<button type="button" data-h="${pad2(h)}" class="${pad2(h) === ch ? 'on' : ''}">${h}</button>`; }).join('')}`).join('')}</div>
    <div class="tp-mins"><span class="tp-part">${L('Minuty', 'Minutes')}</span>${['00', '15', '30', '45'].map((mi) => `<button type="button" data-m="${mi}" class="${mi === (cm || '00') ? 'on' : ''}">:${mi}</button>`).join('')}</div>
    <div class="tp-foot"><button type="button" class="link-btn small" data-tpclear>${L('Bez godziny', 'No time')}</button><button type="button" class="btn sm" data-tpok>OK</button></div>`;
  document.body.appendChild(tpPop);
  const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, w = Math.min(330, vw - 24);
  tpPop.style.width = `${w}px`; tpPop.style.left = `${Math.max(12, Math.min(r.left, vw - w - 12))}px`;
  const below = innerHeight - r.bottom - 16;
  if (below >= 300 || below > r.top) tpPop.style.top = `${r.bottom + 6}px`; else tpPop.style.bottom = `${innerHeight - r.top + 6}px`;
  let h = ch, mi = cm || '00';
  const set = (v) => { inp.value = v; btn.classList.toggle('empty', !v); btn.querySelector('span').textContent = v || btn.dataset.ph; onPick?.(inp.name, v); const nw = tpPop?.querySelector('.tp-now'); if (nw) nw.textContent = v || '––:––'; };
  tpPop.addEventListener('click', (e) => {
    const hb = e.target.closest('[data-h]'), mb = e.target.closest('[data-m]');
    if (hb) { h = hb.dataset.h; tpPop.querySelectorAll('[data-h]').forEach((b) => b.classList.toggle('on', b === hb)); set(`${h}:${mi}`); }
    else if (mb) { mi = mb.dataset.m; tpPop.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b === mb)); if (!h) { h = '12'; tpPop.querySelector('[data-h="12"]').classList.add('on'); } set(`${h}:${mi}`); }
    else if (e.target.closest('[data-tpclear]')) { set(''); tpClose(); }
    else if (e.target.closest('[data-tpok]')) tpClose();
  });
}
if (!window.__tp) { window.__tp = true; document.addEventListener('click', (e) => { if (tpPop && !e.target.closest('.tp-pop, .tp-btn')) tpClose(); }, true); addEventListener('hashchange', tpClose); }

function eventForm(e = {}, ctx) {
  const google = connected();
  openModal(`<h2>${e.id || e.gid ? itemTitle(e.title, L('Wydarzenie', 'Event')) : L('Nowe wydarzenie', 'New event')}</h2><form class="form">
    <label>${L('Co', 'What')}<input name="title" value="${esc(e.title || '')}" required placeholder="${L('np. Kawa z Kubą', 'e.g. Coffee with Alex')}"></label>
    <div class="ev-when"><div class="row2"><label>${L('Od dnia', 'From')}<input type="date" name="date" value="${e.date || today()}" required></label><label>${L('Do dnia', 'Until')}<input type="date" name="endDate" value="${(e.endDate && e.endDate > e.date ? e.endDate : e.date) || today()}"></label></div>
      <div class="ev-chips"><button type="button" class="chip sm" data-day="0">${L('Dziś', 'Today')}</button><button type="button" class="chip sm" data-day="1">${L('Jutro', 'Tomorrow')}</button><button type="button" class="chip sm" data-day="2">${L('Pojutrze', 'In 2 days')}</button></div>
      <div class="ev-times"><span class="muted small">${L('Godzina', 'Time')}</span>${timeBtn('time', e.time, L('Od', 'From'))}<span class="muted">–</span>${timeBtn('end', e.end, L('Do', 'To'))}<span class="muted small ev-allday">${L('bez godziny = cały dzień', 'no time = all day')}</span></div></div>
    <label>${L('Gdzie', 'Where')}<input name="location" value="${esc(e.location || '')}" placeholder="${L('np. kawiarnia na rynku', 'e.g. café on the square')}"></label>
    <label>${L('Notatka', 'Note')}<textarea name="notes" rows="2" placeholder="${L('Co zabrać, link, szczegóły…', 'What to bring, link, details…')}">${esc(e.notes || '')}</textarea></label>
    <p class="small ${google ? 'ok-line' : 'muted'}">${google ? L('Zapis w Kalendarzu Google.', 'Saved to Google Calendar.') : L('Zapis w aplikacji. Do telefonu: „Do kalendarza telefonu” w otwartym wydarzeniu.', 'Saved in the app. For your phone: “Add to phone calendar” in the opened event.')}</p>
    <div class="form-actions">${e.id || e.gid ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}
      ${(e.id || e.gid) && !google ? `<button type="button" class="btn ghost" data-ics>${icon('download', 16)} ${L('Do kalendarza telefonu', 'Add to phone calendar')}</button>` : ''}
      ${e.link ? `<a class="btn ghost" href="${esc(e.link)}" target="_blank" rel="noopener">Google</a>` : ''}
      <button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      let prevStart = f.elements.date.value;
      f.elements.date.addEventListener('change', () => { const s = f.elements.date.value, en = f.elements.endDate; if (!en.value || en.value < s || en.value === prevStart) en.value = s; en.min = s; prevStart = s; });
      f.elements.endDate.min = f.elements.date.value;
      m.addEventListener('click', (ev) => {
        const tb = ev.target.closest('[data-tp]');
        if (tb) { ev.preventDefault(); tpOpen(tb, (name, v) => { if (name !== 'time' || f.elements.endDate.value > f.elements.date.value) return; const endIn = f.elements.end, endBtn = m.querySelector('[data-tp="end"]'); const nv = v ? (!endIn.value || endIn.value <= v ? addHour(v) : endIn.value) : ''; endIn.value = nv; endBtn.classList.toggle('empty', !nv); endBtn.querySelector('span').textContent = nv || endBtn.dataset.ph; }); return; }
        const db_ = ev.target.closest('[data-day]');
        if (db_) { const d = new Date(); d.setDate(d.getDate() + Number(db_.dataset.day)); const v = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; f.elements.date.value = v; f.elements.endDate.min = v; f.elements.endDate.value = v; prevStart = v; }
      });
      const read = () => { const d = formData(f); return { title: d.title.trim(), date: d.date, endDate: d.endDate > d.date ? d.endDate : '', time: d.time, end: d.end, allDay: !d.time, location: d.location.trim(), notes: d.notes.trim() }; };
      m.querySelector('[data-ics]')?.addEventListener('click', () => downloadIcs({ ...e, ...read() }));
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const x = read();
        if (!x.title) { toast(L('Wpisz nazwę wydarzenia', 'Enter the event name')); return; }
        if (x.time && x.end && !x.endDate && x.end <= x.time) { toast(L('Koniec musi być po początku', 'The end must be after the start')); return; }
        if (google) {
          const body = gBody(x);
          try {
            await gapi(e.gid ? `${API}/${encodeURIComponent(e.gid)}` : API, { method: e.gid ? 'PATCH' : 'POST', body: JSON.stringify(body) });
            if (e.id) await db.remove(e.id);
            closeModal(); toast(e.gid ? L('Zapisano w Kalendarzu Google', 'Saved to Google Calendar') : L('Dodano do Kalendarza Google', 'Added to Google Calendar')); fetchGoogle(ctx); return;
          } catch {
            if (e.gid) { toast(L('Google nie przyjął zmian – sprawdź godziny i połączenie', 'Google refused the change – check the times and the connection'), 4000); return; }
            toast(L('Google nie przyjął wydarzenia – zapisano w aplikacji', 'Google refused the event – saved in the app'), 4000);
          }
        } else if (e.gid) { toast(L('Wydarzenie z Google – zmiana wymaga połączenia z kalendarzem', 'Google event – changing it needs the calendar connection'), 4000); return; }
        const saved = await db.save('event', { ...(e.id ? db.get(e.id)?.data : {}), ...x }, e.id || null);
        closeModal();
        if (!e.id && /^#\/kalendarz\?.*v=tasks/.test(location.hash)) location.hash = '#/kalendarz?v=list'; else ctx.rerender(); // nowe wydarzenie od razu widać na liście
        if (!google) savedToast();
        return saved;
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć to wydarzenie?', 'Delete this event?'))) return;
        // Urodziny z Kontaktów Google (i inne wydarzenia, których Google nie pozwala usunąć) ukrywamy w aplikacji.
        const hide = async () => { const s = M.settings(); await db.saveSettings({ ...s, calendar: { ...(s.calendar || {}), hidden: [...new Set([...(s.calendar?.hidden || []), e.gid])] } }); };
        let hidden = false; // ukrycie ma własny komunikat – wtedy bez „Usunięto”
        if (e.gid) {
          if (!google && e.kind !== 'birthday') { toast(L('Usunięcie wymaga połączenia z Kalendarzem Google', 'Deleting needs the Google Calendar connection'), 4000); return; }
          if (e.kind === 'birthday') { await hide(); hidden = true; toast(L('Ukryto w aplikacji (urodzin z Kontaktów Google nie da się tu usunąć)', 'Hidden in the app (birthdays from Google Contacts can’t be deleted here)'), 4000); }
          else { try { await gapi(`${API}/${encodeURIComponent(e.gid)}`, { method: 'DELETE' }); } catch { await hide(); hidden = true; toast(L('Google nie pozwolił usunąć – ukryto w aplikacji', 'Google refused to delete it – hidden in the app')); } }
        }
        if (e.id) await db.remove(e.id);
        closeModal(); if (e.gid && google) fetchGoogle(ctx); else ctx.rerender();
        if (!hidden) deletedToast();
      });
    },
  });
}

function setupModal(ctx) {
  const origin = location.origin;
  openModal(`<h2>${L('Połączenie z Kalendarzem Google', 'Connecting Google Calendar')}</h2>
    <p class="muted small">${L('Jednorazowo, ok. 5 minut. Google wymaga, żeby każda aplikacja miała własny identyfikator.', 'One-time, about 5 minutes. Google requires every app to have its own ID.')}</p>
    <ol class="steps-list small">
      <li>${L('Wejdź na', 'Go to')} <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">console.cloud.google.com</a> ${L('i utwórz projekt (np. „Day by day”).', 'and create a project (e.g. “Day by day”).')}</li>
      <li>${L('Włącz', 'Enable')} <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener">Google Calendar API</a>.</li>
      <li><a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noopener">OAuth consent screen</a>: ${L('typ „External”, nazwa aplikacji, Twój e-mail. W „Audience → Test users” dodaj e-maile osób, które będą używać kalendarza (Ty i np. bliscy).', 'type “External”, app name, your email. Under “Audience → Test users” add the emails of everyone who will use the calendar (you and e.g. family).')}</li>
      <li><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">Clients → Create client</a>: ${L('typ „Web application”, w „Authorized JavaScript origins” wpisz', 'type “Web application”, under “Authorized JavaScript origins” add')} <code>${esc(origin)}</code>.</li>
      <li>${L('Skopiuj „Client ID” (kończy się na .apps.googleusercontent.com) i wklej poniżej.', 'Copy the “Client ID” (ends with .apps.googleusercontent.com) and paste it below.')}</li>
    </ol>
    <form class="form"><label>Client ID<input name="cid" value="${esc(M.settings().calendar?.clientId || '')}" placeholder="${esc(GOOGLE_CLIENT_ID || '1234-abc.apps.googleusercontent.com')}"></label>
    <p class="muted small">${L('Client ID nie jest hasłem – można go bezpiecznie trzymać w aplikacji. Puste = domyślny z pliku js/config.js.', 'The Client ID is not a password – it is safe to keep in the app. Empty = the default from js/config.js.')}</p>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    wide: true,
    onMount(m) {
      m.querySelector('form').onsubmit = async (ev) => {
        ev.preventDefault();
        const s = M.settings();
        await db.saveSettings({ ...s, calendar: { ...(s.calendar || {}), clientId: formData(ev.target).cid.trim() } });
        closeModal(); ctx.rerender(); savedToast();
      };
    },
  });
}

// „+” (telefon) i „+ dodaj” przy dniu: wydarzenie czy zadanie?
function addChooser(date, ctx) {
  openModal(`<h2>${L('Dodaj', 'Add')}${date ? ` <span class="muted">· ${esc(fmtDate(date))}</span>` : ''}</h2>
    <div class="add-choose"><button class="quick-item" data-c="event">${icon('calendar', 22)}<span>${L('Wydarzenie', 'Event')}</span><small class="muted">${L('spotkanie, wyjazd, urodziny', 'meeting, trip, birthday')}</small></button>
    <button class="quick-item" data-c="task">${icon('tasks', 22)}<span>${L('Zadanie', 'Task')}</span><small class="muted">${L('coś do zrobienia', 'something to do')}</small></button></div>`, {
    onMount(m) {
      m.querySelector('[data-c="event"]').onclick = () => eventForm(date ? { date } : {}, ctx);
      m.querySelector('[data-c="task"]').onclick = () => tasksView.newTaskModal(date || '', ctx);
    },
  });
}

export function mount(el, p, ctx) {
  if (p.v === 'tasks' && M.moduleOn('zadania')) tasksView.mount(el, p, ctx);
  else if (M.moduleOn('zadania')) tasksView.bindLate(el, ctx);
  if (clientId() && !connected()) loadGis().catch(() => {}); // okienko Google ma się otworzyć od razu po „Połącz”
  if (p.add) { history.replaceState(null, '', '#/kalendarz'); eventForm({ date: /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') ? p.d : today() }, ctx); }
  if (connected() && (!fresh || Date.now() - gAt > 5 * 60e3)) fetchGoogle(ctx); // po 5 min od ostatniego pobrania – świeże wydarzenia
  // Brak ważnego dostępu: najpierw po cichu z serwera (działa też na nowym urządzeniu po zalogowaniu)
  else if (!connected() && (!serverTriedAt || (ls.get('dpd.gcal.on') === 'server' && Date.now() - serverTriedAt > 60e3)) && !renewing && db.sync.user && serverOk && clientId()) {
    renewing = true;
    serverRenew().then((ok) => { renewing = false; if (ok) fetchGoogle(ctx); else ctx.rerender(); });
  }
  // Tryb bez serwera: odnowienie przy pierwszym dotknięciu (przeglądarka wymaga gestu, żeby otworzyć okienko Google)
  if (!connected() && wasOn() && ls.get('dpd.gcal.on') !== 'server' && clientId()) {
    el.addEventListener('pointerdown', (e) => { if (!connected() && !renewing && !e.target.closest('[data-action="disconnect"],[data-action="connect"]')) connect(ctx, true); }, { once: true });
  }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') eventForm({}, ctx);
    else if (a === 'add-task') tasksView.newTaskModal(p.v === 'month' && /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') ? p.d : '', ctx);
    else if (a === 'add-on' && M.moduleOn('zadania')) addChooser(t.dataset.date, ctx);
    else if (a === 'add-on') eventForm({ date: t.dataset.date }, ctx);
    else if (a === 'add-choose') addChooser(p.v === 'month' && /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') ? p.d : '', ctx);
    else if (a === 'pick-event') eventForm(t.dataset.date ? { date: t.dataset.date } : {}, ctx);
    else if (a === 'pick-task') tasksView.newTaskModal(t.dataset.date || '', ctx);
    else if (a === 'task-done' && p.v !== 'tasks') { const r = db.get(t.dataset.id); if (r) { const done = !r.data.done; db.save('task', { ...r.data, done, doneAt: done ? today() : null }, r.id).then(() => { if (done) toast(L('Zrobione ✓', 'Done ✓')); ctx.rerender(); }); } }
    else if (a === 'task-edit') { const r = db.get(t.dataset.id); if (r) tasksView.editModal(r, ctx); }
    else if (a === 'setup') setupModal(ctx);
    else if (a === 'connect') { if (inApk()) toast(L('Podłącz Kalendarz Google raz w Chrome, na tym samym koncie. Tutaj Google blokuje logowanie.', 'Connect Google Calendar once in Chrome, with the same account. Google blocks sign-in here.')); else if (ls.get('dpd.gcal.hint') || connected() || wasOn()) connect(ctx); else connectHelp(ctx); }
    else if (a === 'refresh') fetchGoogle(ctx);
    else if (a === 'disconnect') {
      if (!confirm(L('Rozłączyć Kalendarz Google?', 'Disconnect Google Calendar?'))) return;
      if (ls.get('dpd.gcal.on') === 'server') db.callFunction('google-token', { action: 'disconnect' }).catch(() => {});
      token = null; gEvents = null; gAt = 0; fresh = false; ['dpd.gtoken', 'dpd.gcal.on', 'dpd.gcal.cache'].forEach(ls.del); ctx.rerender(); }
    else if (a === 'open') {
      const ev = t.dataset.gid ? gEvents?.find((x) => x.gid === t.dataset.gid) : (() => { const r = db.get(t.dataset.id); return r && { id: r.id, ...r.data }; })();
      if (ev) eventForm(ev, ctx);
    }
  });
}

// Przed pierwszym połączeniem: co pokaże Google (aplikacja prywatna, bez weryfikacji Google).
function connectHelp(ctx) {
  loadGis().catch(() => {}); // wczytane zawczasu, żeby okienko Google otworzyło się od razu po kliknięciu (inaczej telefon je blokuje)
  const m = openModal(`<h2>${L('Łączenie z Kalendarzem Google', 'Connecting Google Calendar')}</h2>
    <p class="muted small">${L('„Day by day” to mała, prywatna aplikacja i Google jej nie sprawdzał, dlatego zobaczysz ostrzeżenie. Przeklikujesz je tylko raz.', '“Day by day” is a small private app that Google hasn’t reviewed, so you’ll see a warning. You only click through it once.')}</p>
    <ol class="steps-list small">
      <li>${L('Wybierz swoje konto Google.', 'Choose your Google account.')}</li>
      <li>${L(`Na ekranie <b>„Google nie zweryfikował tej aplikacji”</b> kliknij <b>Zaawansowane</b>, a potem <b>Otwórz: ${location.host} (niebezpieczne)</b>.`, `On the <b>“Google hasn’t verified this app”</b> screen click <b>Advanced</b>, then <b>Go to ${location.host} (unsafe)</b>.`)}</li>
      <li>${L('<b>Zaznacz</b> pole z dostępem do kalendarza (inaczej nic się nie pokaże) i kliknij <b>Dalej</b>.', '<b>Tick</b> the calendar access box (otherwise nothing shows up) and click <b>Continue</b>.')}</li>
    </ol>
    <p class="muted small">${L('Aplikacja widzi tylko Twój główny kalendarz i tylko na Twoim koncie. Dostęp cofniesz przyciskiem „rozłącz” albo na myaccount.google.com/permissions.', 'The app only sees your main calendar, only on your account. Revoke access with “disconnect” or at myaccount.google.com/permissions.')}</p>
    <div class="form-actions"><button class="btn" data-go>${icon('calendar', 16)} ${L('Połącz', 'Connect')}</button></div>`);
  m.querySelector('[data-go]').onclick = () => { ls.set('dpd.gcal.hint', '1'); closeModal(); connect(ctx); };
}

// Wydarzenia z Kalendarza Google z jednego dnia (np. do podglądu dnia w Sekundach).
// null = brak połączenia z Google; ukryte (np. urodziny schowane w kalendarzu aplikacji) pomijamy.
// Widżet na Androidzie: najbliższe wydarzenia z aplikacji i z ostatnio pobranych z Google
export function upcoming(n = 30) {
  const t = today(), hid = hidden();
  // wieczór do drugiej w nocy to dalej jeden dzień: kilkudniowe jest dopiero to, co trwa co najmniej dobę
  const days = (e) => multi(e) && !(!e.allDay && e.time && e.end && e.end < e.time && endOf(e) === addDays(e.date, 1));
  return [...db.list('event').filter((r) => !r.data.gid).map((r) => r.data), ...(gEvents || []).filter((e) => !hid.has(e.gid) && !['workingLocation', 'focusTime', 'outOfOffice'].includes(e.kind))]
    .filter((e) => (days(e) ? endOf(e) : e.date) >= t).sort(evSort).slice(0, n)
    .map((e) => ({ title: e.title, date: e.date, time: e.allDay ? '' : e.time || '', place: e.location || '', ...(days(e) ? { end: endOf(e), until: e.allDay || !e.time ? '' : e.end || '' } : {}) }));
}
export async function refreshGoogle() {
  if (loading || !db.sync.user || !clientId() || Date.now() - gAt < 30 * 60e3 || Date.now() - serverTriedAt < 5 * 60e3) return;
  if (connected() || await serverRenew()) await fetchGoogle({ quiet: true, rerender() {} });
}

export async function googleEventsOn(date) {
  if (!clientId()) return null;
  if (!connected()) await serverRenew();
  if (!connected()) return null;
  try {
    const start = new Date(`${date}T00:00:00`), end = new Date(`${addDays(date, 1)}T00:00:00`); // północ–północ (dzień zmiany czasu ma 23/25 h)
    const q = new URLSearchParams({ timeMin: start.toISOString(), timeMax: end.toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '50' });
    const j = await gapi(`${API}?${q}`);
    const hid = hidden();
    return (j.items || []).filter((e) => e.status !== 'cancelled' && !hid.has(e.id) && (e.start?.date || e.start?.dateTime || '').slice(0, 10) <= date)
      .map((e) => ({ title: e.summary || L('(bez tytułu)', '(no title)'), time: e.start?.dateTime ? e.start.dateTime.slice(11, 16) : '', location: e.location || '', birthday: e.eventType === 'birthday' }));
  } catch { return null; }
}
