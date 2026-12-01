// Widok "Kalendarz": wydarzenia z Kalendarza Google (czytanie i dodawanie) albo, bez Google,
// lokalne wydarzenia z przyciskiem "Dodaj do kalendarza w telefonie" (plik .ics działa z każdym kalendarzem).
//
// Google: logowanie przez Google Identity Services w przeglądarce (bez serwera). Potrzebny jest
// identyfikator klienta OAuth (Client ID) – w js/config.js albo wpisany w tej zakładce (dla innych kont).
// Token żyje ok. godziny i jest tylko w pamięci tej karty (sessionStorage), nigdzie nie wysyłamy go dalej.
//
// Rekordy: event:<id> -> { title, date, time, end, allDay, location, notes, gid }

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, emptyState } from '../ui.js';
import { today, addDays, fmtDate, fmtDow, esc, cap, parseISO, pad } from '../util.js';
import { L } from '../i18n.js';
import { GOOGLE_CLIENT_ID } from '../config.js';

const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
const clientId = () => (M.settings().calendar?.clientId || GOOGLE_CLIENT_ID || '').trim();
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

let token = null, tokenExp = 0, gEvents = null, gError = null, loading = false;
try { const t = JSON.parse(sessionStorage.getItem('dpd.gtoken') || 'null'); if (t && t.exp > Date.now()) { token = t.token; tokenExp = t.exp; } } catch { /* brak */ }
const connected = () => token && tokenExp > Date.now() + 30000;

function loadGis() {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
}
async function connect(ctx, silent = false) {
  if (!clientId()) return;
  try { await loadGis(); } catch { toast(L('Nie udało się wczytać logowania Google', 'Could not load Google sign-in')); return; }
  const tc = window.google.accounts.oauth2.initTokenClient({
    client_id: clientId(), scope: SCOPE,
    callback: (r) => {
      if (r.error) { gError = r.error; ctx.rerender(); return; }
      token = r.access_token; tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
      try { sessionStorage.setItem('dpd.gtoken', JSON.stringify({ token, exp: tokenExp })); } catch { /* brak */ }
      gError = null; fetchGoogle(ctx);
    },
  });
  tc.requestAccessToken({ prompt: silent ? '' : 'consent' });
}
async function gapi(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  if (r.status === 401) { token = null; throw new Error('auth'); }
  if (!r.ok) throw new Error(`${r.status}`);
  return r.status === 204 ? null : r.json();
}
// Treść wydarzenia w formacie Google Calendar API
const gBody = (x) => ({ summary: x.title, location: x.location || '', description: x.notes || '',
  start: x.allDay || !x.time ? { date: x.date } : { dateTime: `${x.date}T${x.time}:00`, timeZone: tz() },
  end: x.allDay || !x.time ? { date: addDays(x.date, 1) } : { dateTime: `${x.date}T${x.end || addHour(x.time)}:00`, timeZone: tz() } });

// Wydarzenia dodane w aplikacji bez połączenia z Google (od dziś w przód) wysyłamy do Google,
// a lokalną kopię usuwamy – od teraz żyją w Kalendarzu Google (i na telefonie).
async function pushLocal() {
  const pending = db.list('event').filter((r) => !r.data.gid && r.data.date >= today());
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
    await pushLocal();
    const q = new URLSearchParams({ timeMin: new Date(Date.now() - 86400000).toISOString(), timeMax: new Date(Date.now() + 60 * 86400000).toISOString(), singleEvents: 'true', orderBy: 'startTime', maxResults: '250' });
    const j = await gapi(`${API}?${q}`);
    gEvents = (j.items || []).filter((e) => e.status !== 'cancelled').map((e) => ({
      gid: e.id, title: e.summary || L('(bez tytułu)', '(no title)'), location: e.location || '', notes: e.description || '', link: e.htmlLink,
      allDay: !!e.start?.date, date: (e.start?.date || e.start?.dateTime || '').slice(0, 10),
      time: e.start?.dateTime ? e.start.dateTime.slice(11, 16) : '', end: e.end?.dateTime ? e.end.dateTime.slice(11, 16) : '',
    }));
    gError = null;
  } catch (err) { gError = err.message; }
  loading = false;
  ctx.rerender();
}

// ---------- Plik .ics (dowolny kalendarz: Google, Apple, Outlook, Samsung) ----------
const icsDate = (d, t) => (t ? `${d.replace(/-/g, '')}T${t.replace(':', '')}00` : d.replace(/-/g, ''));
const icsEsc = (s) => String(s || '').replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, '\\n');
function downloadIcs(e) {
  const end = e.allDay || !e.time ? addDays(e.date, 1) : e.date;
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Day by day//EN', 'BEGIN:VEVENT', `UID:${e.id || Date.now()}@daybyday`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}Z`,
    e.allDay || !e.time ? `DTSTART;VALUE=DATE:${icsDate(e.date)}` : `DTSTART;TZID=${tz()}:${icsDate(e.date, e.time)}`,
    e.allDay || !e.time ? `DTEND;VALUE=DATE:${icsDate(end)}` : `DTEND;TZID=${tz()}:${icsDate(e.date, e.end || addHour(e.time))}`,
    `SUMMARY:${icsEsc(e.title)}`, e.location ? `LOCATION:${icsEsc(e.location)}` : '', e.notes ? `DESCRIPTION:${icsEsc(e.notes)}` : '', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
  a.download = `${(e.title || 'event').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 40)}.ics`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
const addHour = (t) => { const [h, m] = t.split(':').map(Number); return `${pad(Math.min(23, h + 1))}:${pad(m)}`; };

export function render(p) {
  const t = today();
  const local = db.list('event').map((r) => ({ id: r.id, ...r.data }));
  // Wydarzenia z Google + lokalne, które nie zostały jeszcze wysłane do Google
  const all = [...(gEvents || []), ...local.filter((e) => !e.gid || !gEvents)].filter((e) => e.date >= addDays(t, -1))
    .sort((a, b) => (a.date + (a.allDay ? '' : a.time || '99')).localeCompare(b.date + (b.allDay ? '' : b.time || '99')));
  const tasks = M.moduleOn('zadania') ? db.list('task').filter((r) => !r.data.done && r.data.due && r.data.due >= t && r.data.due <= addDays(t, 30)) : [];
  const days = [...new Set([...all.map((e) => e.date), ...tasks.map((r) => r.data.due)])].sort().filter((d) => d >= t).slice(0, 45);
  const hasClient = !!clientId();

  const status = !hasClient
    ? `<p class="muted small">${L('Wydarzenia zapisują się w aplikacji; przy każdym możesz kliknąć „Do kalendarza telefonu” (plik .ics otwiera Twój kalendarz). Połączenie z Kalendarzem Google wymaga jednorazowej konfiguracji: ', 'Events are saved in the app; each one has an “Add to phone calendar” button (an .ics file opens your calendar). Connecting Google Calendar needs a one-time setup: ')}<button class="link-btn" data-action="setup">${L('jak to zrobić', 'how to set it up')}</button></p>`
    : connected() ? `<p class="small ok-line">✓ ${L('Połączono z Kalendarzem Google – nowe wydarzenia od razu pojawią się w telefonie.', 'Connected to Google Calendar – new events show up on your phone right away.')} <button class="link-btn" data-action="refresh">${L('odśwież', 'refresh')}</button> · <button class="link-btn" data-action="disconnect">${L('rozłącz', 'disconnect')}</button></p>`
      : `<div class="form-actions left"><button class="btn sm" data-action="connect">${icon('calendar', 16)} ${L('Połącz z Kalendarzem Google', 'Connect Google Calendar')}</button><button class="link-btn small" data-action="setup">${L('ustawienia połączenia', 'connection settings')}</button></div>${gError ? `<p class="small late">${L('Nie udało się połączyć', 'Could not connect')} (${esc(gError)}).</p>` : ''}`;

  const item = (e) => `<li class="ev${e.gid ? ' g' : ''}"><button data-action="open" data-id="${esc(e.id || '')}" data-gid="${esc(e.gid || '')}">
      <span class="ev-time">${e.allDay || !e.time ? L('cały dzień', 'all day') : `${e.time}${e.end ? `–${e.end}` : ''}`}</span>
      <span class="ev-main"><b>${esc(e.title)}</b>${e.location ? `<small class="muted">📍 ${esc(e.location)}</small>` : ''}</span>
      ${e.gid ? '<span class="ev-src" title="Google">G</span>' : ''}</button></li>`;
  const agenda = days.map((d) => `<section class="ev-day"><h3>${d === t ? L('Dziś', 'Today') : d === addDays(t, 1) ? L('Jutro', 'Tomorrow') : cap(fmtDow(d))} <span class="muted">${fmtDate(d, false)}</span></h3>
      <ul class="ev-list">${all.filter((e) => e.date === d).map(item).join('')}${tasks.filter((r) => r.data.due === d).map((r) => `<li class="ev task"><a href="#/zadania"><span class="ev-time">✓</span><span class="ev-main">${esc(r.data.title)}</span></a></li>`).join('')}</ul></section>`).join('');

  return `<header class="page-head"><div><p class="eyebrow">${L('Plan', 'Plan')}</p><h1>${esc(M.pageTitle('kalendarz', L('Kalendarz', 'Calendar')))}</h1></div>
    <div class="head-actions"><button class="btn" data-action="add">${icon('plus', 18)} ${L('Wydarzenie', 'Event')}</button></div></header>
  <div class="card cal-status">${status}</div>
  <div class="card">${days.length ? agenda : emptyState(L('Nic zaplanowanego na najbliższe tygodnie.', 'Nothing planned for the coming weeks.'))}</div>`;
}

function eventForm(e = {}, ctx) {
  const google = connected();
  openModal(`<h2>${e.id || e.gid ? esc(e.title) : L('Nowe wydarzenie', 'New event')}</h2><form class="form">
    <label>${L('Co', 'What')}<input name="title" value="${esc(e.title || '')}" required placeholder="${L('np. Kawa z Kubą', 'e.g. Coffee with Alex')}"></label>
    <div class="row3"><label>${L('Dzień', 'Day')}<input type="date" name="date" value="${e.date || today()}" required></label>
      <label>${L('Od', 'From')}<input type="time" name="time" value="${e.time || ''}"></label><label>${L('Do', 'To')}<input type="time" name="end" value="${e.end || ''}"></label></div>
    <p class="muted small">${L('Bez godziny = wydarzenie na cały dzień.', 'No time = all-day event.')}</p>
    <label>${L('Gdzie', 'Where')}<input name="location" value="${esc(e.location || '')}"></label>
    <label>${L('Notatka', 'Note')}<textarea name="notes" rows="2">${esc(e.notes || '')}</textarea></label>
    <p class="small ${google ? 'ok-line' : 'muted'}">${google ? L('Zapisze się w Twoim Kalendarzu Google.', 'Will be saved to your Google Calendar.') : L('Zapisze się w aplikacji. Potem „Do kalendarza telefonu”, żeby dodać je też tam.', 'Saved in the app. Then use “Add to phone calendar” to put it there too.')}</p>
    <div class="form-actions">${e.id || e.gid ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)}</button>` : ''}
      ${e.date && !google ? `<button type="button" class="btn ghost" data-ics>${icon('download', 16)} ${L('Do kalendarza telefonu', 'Add to phone calendar')}</button>` : ''}
      ${e.link ? `<a class="btn ghost" href="${esc(e.link)}" target="_blank" rel="noopener">Google</a>` : ''}
      <button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      const read = () => { const d = formData(f); return { title: d.title.trim(), date: d.date, time: d.time, end: d.end, allDay: !d.time, location: d.location.trim(), notes: d.notes.trim() }; };
      m.querySelector('[data-ics]')?.addEventListener('click', () => downloadIcs({ ...e, ...read() }));
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        const x = read();
        if (google) {
          const body = gBody(x);
          try {
            await gapi(e.gid ? `${API}/${encodeURIComponent(e.gid)}` : API, { method: e.gid ? 'PATCH' : 'POST', body: JSON.stringify(body) });
            if (e.id) await db.remove(e.id);
            closeModal(); toast(L('Dodano do Kalendarza Google', 'Added to Google Calendar')); fetchGoogle(ctx); return;
          } catch { toast(L('Google nie przyjął wydarzenia – zapisuję w aplikacji', 'Google refused the event – saving in the app')); }
        }
        const saved = await db.save('event', { ...(e.id ? db.get(e.id)?.data : {}), ...x }, e.id || null);
        closeModal(); ctx.rerender();
        if (!e.id) toast(L('Zapisano. Kliknij wydarzenie → „Do kalendarza telefonu”.', 'Saved. Tap the event → “Add to phone calendar”.'), 4000);
        return saved;
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć wydarzenie?', 'Delete this event?'))) return;
        if (e.gid && google) { try { await gapi(`${API}/${encodeURIComponent(e.gid)}`, { method: 'DELETE' }); } catch { /* już usunięte */ } }
        if (e.id) await db.remove(e.id);
        closeModal(); if (e.gid) fetchGoogle(ctx); else ctx.rerender();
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
      <li><a href="https://console.cloud.google.com/auth/branding" target="_blank" rel="noopener">OAuth consent screen</a>: ${L('typ „External”, nazwa aplikacji, Twój e-mail. W „Audience → Test users” dodaj e-maile osób, które będą używać kalendarza (Ty i np. bliscy).', 'type “External”, app name, your e-mail. Under “Audience → Test users” add the e-mails of everyone who will use the calendar (you and e.g. family).')}</li>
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
        closeModal(); ctx.rerender();
      };
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { eventForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/kalendarz'); }
  if (connected() && !gEvents) fetchGoogle(ctx);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') eventForm({}, ctx);
    else if (a === 'setup') setupModal(ctx);
    else if (a === 'connect') connect(ctx);
    else if (a === 'refresh') fetchGoogle(ctx);
    else if (a === 'disconnect') { token = null; gEvents = null; try { sessionStorage.removeItem('dpd.gtoken'); } catch { /* brak */ } ctx.rerender(); }
    else if (a === 'open') {
      const ev = t.dataset.gid ? gEvents?.find((x) => x.gid === t.dataset.gid) : (() => { const r = db.get(t.dataset.id); return r && { id: r.id, ...r.data }; })();
      if (ev) eventForm(ev, ctx);
    }
  });
}
