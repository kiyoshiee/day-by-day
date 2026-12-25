// Widok "Ustawienia". Góra, dwie kolumny: Synchronizacja, Kopia, Źródła | Wygląd, Przypomnienie, Cele, O aplikacji.
// Dół: Zakładki i moduły | Nawyki.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills } from '../ui.js';
import { esc, num, today, weekStart } from '../util.js';
import { L, getLang, APP_NAME, plural, locale } from '../i18n.js';
import { SUPABASE_URL } from '../config.js';
import { isOwner } from '../owner.js';
import { rerender, navMode } from '../app.js';
import { GOALS, setupReminderSync } from '../extras.js';
import { lastDataDate } from '../imports.js';
import * as NA from '../native.js';
import { installHtml, onInstallReady, promptInstall, copyAppUrl, startHidden, resetStart } from '../start.js';
import { findPlace, setPlace, setWeatherMode, placeName, placeSource } from '../weather.js';

function syncCard() {
  const s = db.sync;
  const h = `<h3>${icon('sync', 18)} ${L('Synchronizacja', 'Sync')}</h3>`;
  if (!db.hasRemoteConfig()) {
    return `<section class="card">${h}
      <p>${L('Teraz dane są zapisane <b>tylko w tej przeglądarce</b>. Żeby mieć je na telefonie i komputerze naraz, podłącz darmowy projekt Supabase.', 'Your data is stored <b>only in this browser</b> right now. To use it on your phone and computer, connect a free Supabase project.')}</p>
      <form class="form" data-form="sbcfg">
        <label>${L('Adres projektu (Project URL)', 'Project URL')}<input name="url" type="url" inputmode="url" placeholder="https://xxxx.supabase.co" required></label>
        <label>${L('Klucz anon / publishable', 'Anon / publishable key')}<input name="key" placeholder="sb_publishable_…" required></label>
        <div class="form-actions"><button class="btn">${L('Połącz', 'Connect')}</button></div>
      </form></section>`;
  }
  if (!s.user) {
    return `<section class="card">${h}
      <p class="muted small">${L('Bez konta wszystko zapisuje się tylko w tej przeglądarce. Załóż konto albo zaloguj się, żeby mieć swoje dane na każdym urządzeniu.', 'Without an account everything is saved only in this browser. Create an account or sign in to have your data on every device.')}</p>
      <form class="form" data-form="login">
        <label>${L('E-mail', 'Email')}<input name="email" type="email" autocomplete="username" placeholder="${L('ty@przyklad.pl', 'you@example.com')}" required></label>
        <label>${L('Hasło', 'Password')}<input name="password" type="password" autocomplete="current-password" minlength="6" placeholder="${L('min. 6 znaków', 'at least 6 characters')}" required></label>
        <div class="form-actions"><button type="button" class="btn ghost" data-action="signup">${L('Załóż konto', 'Create account')}</button><button class="btn">${L('Zaloguj', 'Sign in')}</button></div>
      </form>
      <button class="link-btn muted small" data-action="forgot">${L('Nie pamiętasz hasła?', 'Forgot your password?')}</button>
      ${SUPABASE_URL && !localStorage.getItem('dpd.sbUrl') ? '' : `<button class="link-btn muted small" data-action="sb-reset">${L('Zmień projekt Supabase', 'Change Supabase project')}</button>`}</section>`;
  }
  const status = {
    ok: L('Wszystko zsynchronizowane', 'Everything is synced'), syncing: L('Synchronizacja…', 'Syncing…'), error: L('Błąd: ', 'Error: ') + (s.error || ''),
    offline: L('Brak internetu – synchronizacja później', 'Offline – will sync later'), idle: L('Połączono', 'Connected'),
  }[s.status] || L('Połączono', 'Connected');
  return `<section class="card">${h}
    <p class="small">${L('Zalogowano jako', 'Signed in as')} <b>${esc(s.user.email)}</b></p>
    <p class="muted small">${esc(status)}${s.lastSync ? ` · ${L('ostatnio', 'last')} ${new Date(s.lastSync).toLocaleTimeString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}${s.pending ? ` · ${L('plików w kolejce', 'files queued')}: ${s.pending}` : ''}</p>
    <p class="muted small" data-usage>${L('Zajęte miejsce: obliczanie…', 'Used space: counting…')}</p>
    <div class="form-actions left"><button class="btn sm" data-action="sync">${icon('sync', 16)} ${L('Synchronizuj', 'Sync now')}</button><button class="btn ghost sm" data-action="newpass">${L('Zmień hasło', 'Change password')}</button><button class="btn ghost sm" data-action="logout">${L('Wyloguj', 'Sign out')}</button></div>
  </section>`;
}

const TAB_DESC = () => ({ dzis: L('podsumowanie dnia, szybkie odhaczanie', 'day summary, quick check-off'), nawyki: L('siatka miesiąca, mapa roku, statystyki', 'month grid, year map, stats') });

function modulesCard() {
  const s = M.settings();
  // Bieganie i Rower to podzakładki „Aktywności” – w ustawieniach jedna pozycja, przełącznik działa na wszystkie trzy
  const order = M.groupedTabOrder(s).filter((k) => k !== 'bieganie' && k !== 'rower' && k !== 'cialo' && (k !== 'cele' || s.plan) && (k !== 'zadania' || s.modules.kalendarz === false));
  const desc = { ...TAB_DESC(), aktywnosci: L('bieganie, rower, inne sporty i waga, wspólny import ze Stravy', 'running, cycling, other sports and weight, one Strava import') };
  return `<section class="card"><div class="card-head"><h3>${icon('grid', 18)} ${L('Zakładki i moduły', 'Tabs and modules')}</h3></div>
    <p class="muted small">${L('Puste = nazwa domyślna. Wyłączony moduł znika, dane zostają.', 'Empty = default name. A module you turn off is hidden; its data stays.')}</p>
    <ul class="habit-edit-list tabs-edit">${order.map((k, i) => { const gi = M.navGroupOf(k), gHead = i === 0 || M.navGroupOf(order[i - 1]) !== gi ? `<li class="tabs-group">${esc(M.NAV_GROUPS()[gi].label)}</li>` : ""; const m = M.MODULES[k]; const off = k === 'aktywnosci' ? ['bieganie', 'rower', 'aktywnosci', 'cialo'].every((x) => s.modules[x] === false) : m && s.modules[k] === false; return `${gHead}<li class="${off ? 'off' : ''}">
      <span class="he-name"><span class="tn-row">${M.customName(k, s) ? `<button type="button" class="icon-btn sm tn-reset" data-action="tab-name-reset" data-key="${k}" title="${esc(L(`Przywróć domyślną nazwę: ${M.TABS[k]}`, `Restore the default name: ${M.TABS[k]}`))}" aria-label="${esc(L('Przywróć domyślną nazwę', 'Restore the default name'))}">↺</button>` : ''}<input class="name-input" data-action="tab-name" data-key="${k}" value="${esc(M.customName(k, s))}" placeholder="${esc(M.TABS[k])}" aria-label="${esc(M.TABS[k])}" maxlength="24"></span><small class="muted" title="${esc(desc[k] || (m ? m.desc : ''))}">${lastEntry(k)}${esc(desc[k] || (m ? m.desc : ''))}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="tab-up" data-i="${i}" ${i === 0 || M.navGroupOf(order[i - 1]) !== gi ? 'disabled' : ''} aria-label="${L('W górę', 'Up')}">▲</button>
        <button class="icon-btn sm" data-action="tab-down" data-i="${i}" ${i === order.length - 1 || M.navGroupOf(order[i + 1]) !== gi ? 'disabled' : ''} aria-label="${L('W dół', 'Down')}">▼</button>
        ${m ? `<label class="switch" title="${L('Włączony', 'On')}"><input type="checkbox" data-action="module" data-key="${k}" ${off ? '' : 'checked'} aria-label="${esc(`${L('Włączony', 'On')}: ${M.tabName(k, s)}`)}"><span></span></label>` : '<span class="switch-ph"></span>'}
      </span></li>`; }).join('')}</ul></section>`;
}

// „Ostatni wpis: …” przy module – widać, czego się nie używa (najnowsza zmiana w rekordach tego modułu)
const MOD_KINDS = { bieganie: ['run'], rower: ['ride'], aktywnosci: ['act'], cialo: ['body'], magia: ['magic', 'trick'], kuchnia: ['meal', 'recipe'], zadania: ['task'], zakupy: ['shop'], notatki: ['note'], ludzie: ['person'], kalendarz: ['event'], jezyk: ['lang', 'word'], geo: ['geo', 'cache'], podroze: ['place', 'country'], finanse: ['tx', 'sub', 'asset'], muzyka: ['music'], sekunda: ['frame'] };
let lastCache = null;
function lastEntry(k) {
  if (!MOD_KINDS[k]) return '';
  if (!lastCache) { lastCache = {}; for (const r of db.allRecords()) { if (r.deleted) continue; const kind = r.kind || r.id.split(':')[0]; const u = r.updated_at ? new Date(r.updated_at) : null, at = u && !Number.isNaN(u.getTime()) ? u.toISOString().slice(0, 10) : r.date || ''; if (at && (!lastCache[kind] || at > lastCache[kind])) lastCache[kind] = at; } setTimeout(() => { lastCache = null; }, 2000); }
  const at = MOD_KINDS[k].map((x) => lastCache[x]).filter(Boolean).sort().pop();
  if (!at) return `<span class="le none">${L('brak wpisów', 'no entries')}</span> · `;
  const d = Math.max(0, Math.round((new Date(today()) - new Date(at)) / 864e5));
  return `<span class="le${d > 60 ? ' old' : ''}">${L('ostatni wpis', 'last entry')}: ${d === 0 ? L('dziś', 'today') : d === 1 ? L('wczoraj', 'yesterday') : L(`${d} dni temu`, `${d} days ago`)}</span> · `;
}

function habitsCard() {
  const s0 = M.settings();
  const hs = s0.habits;
  return `<section class="card"><div class="card-head"><h3>${icon('check', 18)} ${L('Nawyki', 'Habits')}</h3><span class="head-btns"><button class="btn ghost sm" data-action="habit-import">${icon('upload', 16)} CSV</button><button class="btn sm" data-action="habit-new">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></span></div>
    <p class="muted small">${L('Wyłączony nawyk znika z widoków, historia zostaje.', 'A habit you turn off is hidden; its history stays.')}</p>
    <ul class="habit-edit-list">${hs.map((h, i) => `<li class="${h.active ? '' : 'off'}">
      <span class="dot" style="--c:${h.color}"></span>
      <span class="he-name"><b>${esc(h.name)}</b><small class="muted">${esc(M.TYPES[h.type])}${h.type === 'auto' ? ' · ' + esc(M.SOURCES[h.source] || '') : ''}${h.goal ? ' · ' + (h.type === 'limit' ? L('limit ', 'limit ') : L('cel ', 'goal ')) + h.goal + ' ' + (h.unit || '') : ''}${h.perWeek ? ` · ${h.perWeek}×/${L('tydz.', 'wk')}` : ''}${!M.moduleOn(M.habitModule(h), s0) ? ' · ' + L('moduł wyłączony', 'module off') : ''}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="habit-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${L('W górę', 'Up')}">▲</button>
        <button class="icon-btn sm" data-action="habit-down" data-i="${i}" ${i === hs.length - 1 ? 'disabled' : ''} aria-label="${L('W dół', 'Down')}">▼</button>
        <label class="switch" title="${L('Aktywny', 'Active')}"><input type="checkbox" data-action="habit-active" data-i="${i}" ${h.active ? 'checked' : ''} aria-label="${esc(`${L('Aktywny', 'Active')}: ${h.name}`)}"><span></span></label>
        <button class="icon-btn sm" data-action="habit-edit" data-i="${i}" aria-label="${esc(`${L('Edytuj', 'Edit')}: ${h.name}`)}" title="${L('Edytuj', 'Edit')}">${icon('edit', 16)}</button>
      </span></li>`).join('')}</ul></section>`;
}

const FLAGS = {
  en: '<svg class="flag" viewBox="0 0 60 30" aria-hidden="true"><clipPath id="fl-t"><path d="M30,15h30v15zv15h-30zh-30v-15zv-15h30z"/></clipPath><path d="M0,0v30h60v-30z" fill="#012169"/><path d="M0,0L60,30M60,0L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0L60,30M60,0L0,30" clip-path="url(#fl-t)" stroke="#C8102E" stroke-width="4"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  pl: '<svg class="flag" viewBox="0 0 16 10" aria-hidden="true"><rect width="16" height="5" fill="#fff"/><rect y="5" width="16" height="5" fill="#dc143c"/></svg>',
};
const langPills = (v) => `<div class="pills"><input type="hidden" name="lang" value="${v}">${[['en', 'English'], ['pl', 'Polski']].map(([k, l]) => `<button type="button" class="pill${v === k ? ' on' : ''}" data-pill="lang" data-value="${k}">${FLAGS[k]} ${l}</button>`).join('')}</div>`;

// ---------- O aplikacji + instalacja na telefonie (instrukcja wspólna z kartą „Zacznij”, js/start.js) ----------
onInstallReady(() => { if (location.hash.startsWith('#/ustawienia')) rerender(); });
function appCard() {
  const n = db.allRecords().filter((r) => !r.deleted && !/^settings/.test(r.kind || r.id)).length; // bez rekordu ustawień
  const about = `<p class="muted small">${L(`„${APP_NAME()}”: prywatny tracker nawyków, sportu i codziennych drobiazgów. Działa offline, dane synchronizują się po zalogowaniu.`, `“${APP_NAME()}”: a private tracker for habits, sport and everyday bits. Works offline; data syncs once you sign in.`)} ${L('Wpisów', 'Entries')}: <b>${n}</b>.</p>`;
  const again = !db.sync.user && startHidden() ? `<div class="form-actions left"><button class="btn sm ghost" data-action="start-again">${icon('flag', 16)} ${L('Pokaż kartę „Zacznij” na Dziś', 'Show “Start here” on Today')}</button></div>` : '';
  return `<section class="card about"><h3>${icon('book', 18)} ${L('O aplikacji', 'About')}</h3>${about}${again}${installHtml()}</section>`;
}

// Poprzednie wersje ustawień (nazwy, kolejność zakładek, nawyki, limity) – zapisywane automatycznie raz dziennie
function settingsHistoryHtml() {
  const h = db.settingsHistory();
  if (!h.length) return '';
  return `<details class="settings-hist"><summary class="small"><b>${L('Poprzednie wersje ustawień', 'Previous settings versions')}</b> <span class="muted">(${h.length})</span></summary>
    <p class="muted small">${L('Nazwy i kolejność zakładek, nawyki, cele i limity. Przywrócenie nie zmienia wpisów.', 'Tab names and order, habits, goals and limits. Restoring doesn’t change your entries.')}</p>
    <div class="form-actions left"><select data-hist aria-label="${L('Wersja ustawień', 'Settings version')}">${h.map((r) => `<option value="${r.id}">${fmtDateShort(r.id.slice(12))} · ${(r.data.habits || []).length} ${plural((r.data.habits || []).length, 'nawyk', 'nawyki', 'nawyków', ['habit', 'habits'])}</option>`).join('')}</select>
    <button class="btn ghost sm" data-action="hist-restore">${L('Przywróć', 'Restore')}</button></div></details>`;
}

// Przypomnienia w wersji na Androida: wysyła je telefon, więc działają też przy zamkniętej aplikacji
const nativeRem = (r) => `${M.moduleOn('kalendarz') ? `<label class="inline opt-check"><input type="checkbox" data-action="rem-events" ${r.events ? 'checked' : ''}> ${L('Przypomnij pół godziny przed wydarzeniem', 'Remind me half an hour before an event')}</label>` : ''}
    <label class="inline opt-check"><input type="checkbox" data-action="rem-week" ${r.week ? 'checked' : ''}> ${L('W niedzielę o 19:00 przypomnij o uzupełnieniu tygodnia', 'On Sunday at 19:00, remind me to complete the week')}</label>
    ${M.activeHabits().some((h) => h.id === 'telefon') ? `<label class="inline opt-check"><input type="checkbox" data-action="nat-screen" ${NA.screenOn() ? 'checked' : ''}> ${L('Wpisuj czas ekranowy z tego telefonu (tylko puste dni)', 'Fill in screen time from this phone (empty days only)')}</label>` : ''}
    ${NA.state.health && (M.moduleOn('bieganie') || M.moduleOn('rower')) ? `<label class="inline opt-check"><input type="checkbox" data-action="nat-runs" ${NA.runsOn() ? 'checked' : ''}> ${L('Dodawaj biegi i jazdy z Health Connect (np. ze Stravy)', 'Add runs and rides from Health Connect (e.g. from Strava)')}</label>` : ''}
    <p class="muted small">${L('Powiadomienia przychodzą też przy zamkniętej aplikacji, czasem z kilkuminutowym opóźnieniem. Wydarzenia z Kalendarza Google przypomina sam Google.', 'Notifications arrive even when the app is closed, sometimes a few minutes late. Google Calendar events are left to Google.')}
      ${NA.state.notify === false ? `<button class="link-btn" data-action="nat-notify">${L('Zezwól na powiadomienia', 'Allow notifications')}</button>` : ''} ${NA.screenOn() && NA.state.usage === false ? `<button class="link-btn" data-action="nat-usage">${L('Włącz dostęp do użycia', 'Turn on usage access')}</button>` : ''}</p>`;

// Przypomnienie o nawykach + opcjonalne cele roczne
function extrasCard() {
  const s = M.settings();
  const r = s.reminder || { on: false, time: '21:00' };
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  return `<div class="rem-set"><h4 class="small">${icon('calendar', 16)} ${L('Przypomnienia', 'Reminders')}</h4>
    <div class="opt-check"><label class="inline"><input type="checkbox" data-action="rem-on" ${r.on ? 'checked' : ''}> ${L('Przypomnij o nieodhaczonych nawykach po', 'Remind me about unticked habits after')}</label> <input type="time" class="time-sm" data-action="rem-time" value="${esc(r.time || '21:00')}" aria-label="${L('Godzina przypomnienia', 'Reminder time')}"></div>${M.moduleOn('zadania') ? `<label class="inline opt-check"><input type="checkbox" data-action="rem-tasks" ${r.tasks ? 'checked' : ''}> ${L('Rano przypomnij o zaległych i dzisiejszych zadaniach (po 8:00)', 'In the morning, remind me about overdue and today’s tasks (after 8:00)')}</label>` : ''}
    ${NA.native() ? nativeRem(r) : `<p class="muted small">${L('Baner na stronie „Dziś”; w zainstalowanej aplikacji (Chrome na Androidzie) także powiadomienie, z opóźnieniem do kilku godzin.', 'A banner on “Today”; in the installed app (Chrome on Android) also a notification, up to a few hours late.')}
      ${(r.on || r.tasks) && notif === 'default' ? `<button class="link-btn" data-action="rem-perm">${L('Zezwól na powiadomienia', 'Allow notifications')}</button>` : ''}${(r.on || r.tasks) && notif === 'denied' ? L(' Powiadomienia są zablokowane w przeglądarce.', ' Notifications are blocked in the browser.') : ''}</p>`}
  </div>`;
}

// Cele roczne – wszystkie opcjonalne; puste pole = brak celu
function goalsCard() {
  const goals = M.settings().goals || {};
  const defs = Object.entries(GOALS()).filter(([, g]) => M.moduleOn(g.mod));
  const any = Object.values(goals).some((v) => Number(v) > 0);
  return `<details class="card goals-opt"${any ? ' open' : ''}><summary><h3>${icon('trophy', 18)} ${L('Cele roczne', 'Yearly goals')} <span class="muted small">${L('opcjonalnie', 'optional')}</span></h3></summary>
    <p class="muted small">${L('Wszystkie opcjonalne; postęp widać na stronie „Dziś”.', 'All optional; progress shows on “Today”.')}</p>
    <div class="goal-inputs">${defs.map(([k, g]) => `<label>${esc(g.label)}<input inputmode="decimal" data-goal="${k}" value="${esc(goals[k] ?? '')}" placeholder="–"></label>`).join('')}</div></details>`;
}

function backupInfo() {
  let last = null;
  try { last = localStorage.getItem('dpd.lastExport'); } catch { /* brak */ }
  const days = last ? Math.round((new Date(today()) - new Date(last)) / 864e5) : null;
  if (days === null) return `<p class="small backup-warn">${L('Na tym urządzeniu nie pobrano jeszcze kopii.', 'No backup downloaded on this device yet.')}</p>`;
  return `<p class="small ${days > 30 ? 'backup-warn' : 'muted'}">${L('Ostatnia kopia', 'Last backup')}: ${fmtDateShort(last)}${days > 30 ? ` · ${L(`${days} dni temu, czas na nową`, `${days} days ago, time for a new one`)}` : ''}</p>`;
}
// „RRRR-MM-DD” jako data lokalna (new Date('RRRR-MM-DD') to północ UTC – w Ameryce pokazałoby dzień wcześniej)
const fmtDateShort = (d) => new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? `${d}T12:00` : d).toLocaleDateString(document.documentElement.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

// Źródła danych w jednym miejscu: skąd przychodzą dane i kiedy ostatnio – żeby było widać, co się zestarzało
function sourcesCard() {
  const s = M.settings(), lsg = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
  const ago = (ts) => {
    if (!ts) return null; const ms = typeof ts === 'number' ? ts : new Date(/^\d{4}-\d{2}-\d{2}$/.test(ts) ? `${ts}T12:00` : ts).getTime();
    if (!Number.isFinite(ms)) return null; const d = Math.max(0, Math.floor((Date.now() - ms) / 864e5));
    return { d, txt: d === 0 ? L('dziś', 'today') : d === 1 ? L('wczoraj', 'yesterday') : L(`${d} dni temu`, `${d} days ago`) };
  };
  let gcal = null; try { gcal = JSON.parse(lsg('dpd.gcal.cache') || 'null')?.at || null; } catch { /* brak */ }
  // kolejność jak w menu zakładek (Strava = Aktywności)
  const tabOrder = M.groupedTabOrder(s), tabPos = (m) => { const i = tabOrder.findIndex((k) => k === m || (m === 'bieganie' && k === 'aktywnosci')); return i < 0 ? 99 : i; };
  const rows = [
    { name: 'Strava', mod: 'bieganie', icon: 'run', href: '#/bieganie', a: ago(s.imports?.strava || lastDataDate('strava')), max: 30 },
    { name: 'Google Calendar', mod: 'kalendarz', icon: 'calendar', href: '#/kalendarz', a: ago(gcal), max: 7, off: !['1', 'server'].includes(lsg('dpd.gcal.on')) },
    { name: 'ListenBrainz', mod: 'muzyka', icon: 'music', href: '#/muzyka', a: ago(s.musicCfg?.syncedAt), max: 7, off: !s.musicCfg?.user },
    { name: L('Bank (wyciąg)', 'Bank (statement)'), mod: 'finanse', icon: 'wallet', href: '#/finanse', a: ago(s.imports?.bank || lastDataDate('bank')), max: 35 },
    { name: 'Geocaching', mod: 'geo', icon: 'geo', href: '#/geo', a: ago(s.imports?.geo || lastDataDate('geo')), max: 60 },
  ].filter((r) => !r.mod || M.moduleOn(r.mod)).sort((a, b) => tabPos(a.mod) - tabPos(b.mod)).map((r) => {
    if (r.state) return r;
    if (r.off) return { ...r, state: 'none', txt: L('niepołączone', 'not connected') };
    if (!r.a) return { ...r, state: 'none', txt: L('jeszcze nie było', 'never yet') };
    return { ...r, state: r.a.d > r.max ? 'old' : 'ok', txt: r.a.txt };
  });
  if (!rows.length) return '';
  return `<section class="card sources"><h3>${icon('upload', 18)} ${L('Źródła danych', 'Data sources')}</h3>
    <ul class="src-list">${rows.map((r) => `<li><a href="${r.href}"><span class="src-dot ${r.state}"></span><span class="src-name">${icon(r.icon, 15)} ${esc(r.name)}</span><span class="src-when ${r.state}">${esc(r.txt)}</span></a></li>`).join('')}</ul>
    <p class="muted small">${L('Pomarańczowe = dawno nie było nowych danych.', 'Orange = no new data for a while.')}</p></section>`;
}

export function render() {
  const s = M.settings();
  return `<header class="page-head"><div><p class="eyebrow">${L('Konfiguracja', 'Configuration')}</p><h1>${L('Ustawienia', 'Settings')}</h1></div></header>
  <div class="settings-top">
    <div class="st-col">
      ${syncCard()}
      <section class="card bk-card"><div class="bk-head"><h3>${icon('download', 18)} ${L('Kopia zapasowa', 'Backup')}</h3>${backupInfo()}</div>
        <p class="muted small">${L('Po zalogowaniu wpisy są w chmurze. Kopia to dodatkowy plik JSON ze wszystkimi wpisami (bez zdjęć) – na wypadek awarii.', 'When signed in, entries live in the cloud. A backup is an extra JSON file with all entries (no photos), just in case.')}</p>
        ${(() => { let on = false, d = '7'; try { on = localStorage.getItem('dpd.autoBackup') === '1'; d = localStorage.getItem('dpd.autoBackupDays') === '1' ? '1' : '7'; } catch { /* brak */ }
          return `<div class="bk-row bk-auto"><label class="inline small"><input type="checkbox" data-action="auto-backup" ${on ? 'checked' : ''}> ${L('Automatyczna kopia na tym urządzeniu', 'Automatic backup on this device')}</label>
          <select class="auto-bk-freq" data-action="auto-backup-freq" aria-label="${L('Jak często', 'How often')}" ${on ? '' : 'disabled'}><option value="7" ${d === '7' ? 'selected' : ''}>${L('co tydzień', 'every week')}</option><option value="1" ${d === '1' ? 'selected' : ''}>${L('codziennie', 'every day')}</option></select></div>`; })()}
        <div class="bk-row bk-dir" data-bkdir hidden></div>
        <div class="form-actions left bk-main"><button class="btn sm" data-action="export">${icon('download', 16)} ${L('Pobierz', 'Download')}</button>
        <label class="btn ghost sm" tabindex="0" role="button" data-filebtn>${icon('upload', 16)} ${L('Wczytaj', 'Restore')}<input type="file" accept=".json,application/json" hidden data-action="import"></label></div>
        ${settingsHistoryHtml()}
      </section>
      ${sourcesCard()}
      ${goalsCard()}
    </div>
    <div class="st-col">
      ${appCard()}
      <section class="card"><h3>${icon('settings', 18)} ${L('Wygląd, język i przypomnienia', 'Appearance, language and reminders')}</h3>
<label class="inline small page-subs-opt"><input type="checkbox" data-action="page-subs" ${s.pageSubs === false ? '' : 'checked'}> ${L('Krótkie zdanie pod tytułem strony (po co ona jest)', 'A short line under the page title (what it is for)')}</label>
<div class="opt-row"><span>${L('Motyw', 'Theme')}</span>${pills('theme', { auto: L('Jak system', 'System'), light: L('Jasny', 'Light'), dark: L('Ciemny', 'Dark') }, s.theme, { toggleable: false })}</div>        <div class="opt-row"><span>${L('Język', 'Language')}</span>${langPills(s.lang || 'en')}</div>        <div class="opt-row"><span>${L('Menu w telefonie', 'Phone menu')}</span>${pills('nav', { bottom: L('Pasek na dole', 'Bottom bar'), drawer: L('Wysuwane z boku', 'Side drawer') }, navMode(), { toggleable: false })}</div>
        ${weatherSetCard()}
        ${extrasCard()}
      </section>
      ${agentCard()}
    </div>

  </div>
  <div class="grid-2 settings">
    ${modulesCard()}
    ${habitsCard()}
  </div>`;
}

function habitForm(i, ctx) {
  const s = M.settings();
  const h = i === null ? { name: '', type: 'check', color: M.PALETTE[s.habits.length % M.PALETTE.length], active: true } : s.habits[i];
  openModal(`<h2>${i === null ? L('Nowy nawyk', 'New habit') : esc(h.name)}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(h.name)}" placeholder="${L('np. Czytanie', 'e.g. Reading')}" required></label>
    <label>${L('Typ', 'Type')}</label>${pills('type', M.TYPES, h.type, { toggleable: false })}
    <div class="only-auto"><label>${L('Źródło', 'Source')}</label>${pills('source', M.SOURCES, h.source || 'run', { toggleable: false })}</div>
    <label>${L('Jak często', 'How often')}</label>${pills('freq', { daily: L('Codziennie', 'Every day'), weekly: L('Kilka razy w tygodniu', 'A few times a week') }, h.perWeek ? 'weekly' : 'daily', { toggleable: false })}
    <div class="only-weekly"><label>${L('Ile razy w tygodniu', 'Times per week')}<input name="perWeek" inputmode="numeric" value="${h.perWeek || ''}" placeholder="${L('np. 3', 'e.g. 3')}"></label>
      <p class="muted small">${L('Liczy się cały tydzień (pon–nd): dni bez tego nawyku nie obniżają dziennego wyniku, a tydzień jest zaliczony, gdy uzbiera się tyle razy.', 'The whole week (Mon–Sun) counts: days without it don’t lower your daily score, and the week is met once you reach this many.')}</p></div>
    <div class="row2 only-num"><label>${L('Jednostka', 'Unit')}<input name="unit" value="${esc(h.unit || '')}" placeholder="${L('min, str., h, km', 'min, pages, h, km')}"></label>
    <label><span class="goal-label">${L('Cel', 'Goal')}</span><input name="goal" inputmode="decimal" value="${h.goal ?? ''}" placeholder="${L('np. 20', 'e.g. 20')}"></label></div>
    <label>${L('Kolor', 'Colour')}</label><div class="pills colors"><input type="hidden" name="color" value="${h.color}">${M.PALETTE.map((c) => `<button type="button" class="swatch${c === h.color ? ' on' : ''}" style="--c:${c}" data-pill="color" data-value="${c}" aria-label="${c}"></button>`).join('')}</div>
    <div class="form-actions">${i !== null ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      bindPills(m);
      const f = m.querySelector('form');
      const vis = () => {
        const t = f.type.value;
        m.querySelector('.only-auto').hidden = t !== 'auto';
        m.querySelector('.only-num').hidden = !(t === 'number' || t === 'limit');
        m.querySelector('.only-weekly').hidden = f.freq.value !== 'weekly';
        m.querySelector('.goal-label').textContent = t === 'limit' ? L('Limit (maks.)', 'Limit (max)') : L('Cel dzienny', 'Daily goal');
      };
      m.addEventListener('click', (e) => { if (e.target.closest('[data-pill="type"], [data-pill="freq"]')) vis(); });
      vis();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        if (!d.name.trim()) { toast(L('Podaj nazwę nawyku', 'Enter a habit name')); f.querySelector('[name="name"]')?.focus(); return; }
        const habit = { ...h, name: d.name.trim(), type: d.type, color: d.color, unit: d.unit?.trim() || (d.type === 'auto' ? { run: 'km', ride: 'km', act: 'min', magic: 'min', meal: '', lang: 'min', geo: '' }[d.source] : ''),
          goal: num(d.goal), perWeek: d.freq === 'weekly' ? Math.max(1, Math.min(7, Math.round(num(d.perWeek) || 3))) : null, source: d.type === 'auto' ? d.source : undefined };
        if (!habit.id) habit.id = d.name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
        const habits = [...s.habits];
        // zmiana „X razy w tygodniu”: stary cel zostaje dla minionych tygodni, nowy obowiązuje od bieżącego
        if (i === null) { habit.created = today(); habits.push(habit); } else habits[i] = h.perWeek && habit.perWeek ? { ...M.withPerWeek(h, habit.perWeek, weekStart(today())), ...habit, perWeekHist: M.withPerWeek(h, habit.perWeek, weekStart(today())).perWeekHist } : habit;
        await db.saveSettings({ ...s, habits });
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L(`Usunąć „${h.name}” z listy? Zapisane wartości zostaną w bazie, ale nie będą widoczne. Zamiast tego możesz go po prostu wyłączyć.`, `Remove “${h.name}” from the list? Saved values stay in the database but won’t be shown. You can also just turn it off instead.`))) return;
        await db.saveSettings({ ...s, habits: s.habits.filter((_, j) => j !== i) });
        closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

export function mount(el, p, ctx) {
  bindWeatherSet(el, ctx);
  bindAgent(el);
  if (location.hash.includes('pogoda')) setTimeout(() => el.querySelector('#pogoda')?.scrollIntoView({ block: 'center' }), 50);
  // Zajęte miejsce w chmurze (pliki + wpisy); limit: 150 MB plików na konto, właściciel 900 MB (supabase/schema.sql, sekcja 6)
  const us = el.querySelector('[data-usage]');
  if (us) Promise.all([db.storageUsage(), db.rpc('quota_mb', { uid: db.sync.user?.id }).catch(() => null)]).then(([u, q]) => { if (!u) { us.remove(); return; } const lim = q || (isOwner() ? 900 : 150); const mb = (b) => (b / 1048576).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 }); us.innerHTML = L(`Zajęte miejsce: <b>${mb(u.bytes)} MB</b> zdjęć (${u.files}) z limitu ${lim} MB · wpisy: ${u.records} (${mb(u.recordsBytes)} MB)`, `Used space: <b>${mb(u.bytes)} MB</b> of photos (${u.files}) of the ${lim} MB limit · entries: ${u.records} (${mb(u.recordsBytes)} MB)`); }).catch(() => us.remove());
  bindPills(el);
  // „Wczytaj” (etykieta z ukrytym polem pliku) działa też z klawiatury
  el.addEventListener('keydown', (e) => {
    const fb = e.target.closest?.('[data-filebtn]');
    if (fb && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); fb.querySelector('input[type=file]')?.click(); }
  });
  // Folder na kopie (tylko Chrome/Edge na komputerze)
  const bk = el.querySelector('[data-bkdir]');
  const drawBk = async () => {
    const BD = await import('../backupdir.js');
    if (!bk || !BD.supported()) return;
    const dir = await BD.getDir();
    bk.hidden = false;
    // Z folderem przycisk zapisuje do niego, więc zmieniamy jego nazwę
    const ex = el.querySelector('[data-action="export"]');
    if (ex?.lastChild?.nodeType === 3) ex.lastChild.textContent = ' ' + (dir ? L('Zapisz kopię', 'Save backup') : L('Pobierz', 'Download'));
    bk.innerHTML = dir
      ? `<span class="small">${icon('book', 14)} ${L('Folder na kopie', 'Backup folder')}: <b>${esc(dir.name)}</b></span><span class="bk-acts"><button type="button" class="btn ghost sm" data-bk="pick">${L('Zmień', 'Change')}</button><button type="button" class="btn ghost sm" data-bk="forget">${L('Bez folderu', 'No folder')}</button></span>`
      : `<span class="muted small">${L('Bez folderu kopia trafia do „Pobranych”.', 'Without a folder the backup goes to Downloads.')}</span><span class="bk-acts"><button type="button" class="btn ghost sm" data-bk="pick">${L('Wybierz folder', 'Choose folder')}</button></span>`;
  };
  drawBk();
  bk?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-bk]'); if (!b) return;
    const BD = await import('../backupdir.js');
    if (b.dataset.bk === 'pick') {
      try { const h = await BD.pickDir(); savedToast(L(`Kopie będą zapisywane w „${h.name}”`, `Backups will be saved to “${h.name}”`)); } catch (err) { if (err?.name !== 'AbortError') toast(L('Nie udało się wybrać folderu', 'Could not choose the folder')); }
    } else { await BD.forgetDir(); toast(L('Kopie będą trafiać do „Pobranych”', 'Backups will go to Downloads')); }
    drawBk();
  });
  el.addEventListener('click', async (e) => {
    const navPill = e.target.closest('[data-pill="nav"]');
    if (navPill) { try { localStorage.setItem('dpd.nav', navPill.dataset.value); } catch { /* brak */ } rerender(); return; }
    const pill = e.target.closest('[data-pill="theme"], [data-pill="lang"]');
    if (pill) { await db.saveSettings({ ...M.settings(), [pill.dataset.pill]: pill.dataset.value }); if (pill.dataset.pill === 'lang') db.setUserLang(pill.dataset.value); ctx.rerender(); return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action, i = t.dataset.i !== undefined ? Number(t.dataset.i) : null;
    const s = M.settings();
    if (a === 'habit-import') import('../habitimport.js').then((x) => x.habitImportModal(ctx));
    else if (a === 'habit-new') habitForm(null, ctx);
    else if (a === 'habit-edit') habitForm(i, ctx);
    else if (a === 'habit-up' || a === 'habit-down') {
      const habits = [...s.habits]; const j = a === 'habit-up' ? i - 1 : i + 1;
      [habits[i], habits[j]] = [habits[j], habits[i]];
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (a === 'tab-name-reset') {
      const k = t.dataset.key;
      await db.saveSettings({ ...s, habits: M.retitleModuleHabits(s, k, (s.names?.[k] || '').trim()), names: { ...(s.names || {}), [k]: '' } }); savedToast(L(`Przywrócono nazwę „${M.TABS[k]}”`, `Restored “${M.TABS[k]}”`)); ctx.rerender();
    } else if (a === 'tab-up' || a === 'tab-down') {
      const order = M.groupedTabOrder(s).filter((k) => k !== 'bieganie' && k !== 'rower' && k !== 'cialo' && (k !== 'cele' || s.plan) && (k !== 'zadania' || s.modules.kalendarz === false)); const j = a === 'tab-up' ? i - 1 : i + 1;
      [order[i], order[j]] = [order[j], order[i]];
      order.splice(order.indexOf('aktywnosci') + 1, 0, 'bieganie', 'rower', 'cialo'); // podzakładki trzymamy przy „Aktywnościach”
      await db.saveSettings({ ...s, order }); ctx.rerender();
    } else if (a === 'sync') { db.syncNow().then(() => ctx.rerender()); toast(L('Synchronizacja…', 'Syncing…')); }
    else if (a === 'logout') {
      if (!confirm(L('Wylogować? Dane zostaną usunięte z tego urządzenia (są bezpieczne w chmurze i wrócą po zalogowaniu).', 'Sign out? Your data will be removed from this device (it’s safe in the cloud and comes back when you sign in).'))) return;
      try { await db.signOut(); }
      catch (err) {
        if (err.message !== 'unsynced') { toast(err.message, 5000); return; }
        if (!confirm(L(`Nie udało się wysłać zmian: ${db.unsyncedCount()} (brak internetu?). Wylogować mimo to i je stracić?`, `${db.unsyncedCount()} ${db.unsyncedCount() === 1 ? 'change' : 'changes'} could not be uploaded (offline?). Sign out anyway and lose them?`))) return;
        await db.signOut(true);
      }
      location.reload();
    }
    else if (a === 'sb-reset') {
      if (!confirm(L('Odłączyć ten projekt Supabase? Dane zapisane na tym urządzeniu zostają.', 'Disconnect this Supabase project? Data saved on this device stays.'))) return;
      localStorage.removeItem('dpd.sbUrl'); localStorage.removeItem('dpd.sbKey'); location.reload(); }
    else if (a === 'forgot') {
      const m = openModal(`<h2>${L('Reset hasła', 'Reset password')}</h2><form class="form">
        <p class="muted small">${L('Na ten adres zostanie wysłany link do ustawienia nowego hasła.', 'A link to set a new password will be sent to this address.')}</p>
        <label>${L('E-mail', 'Email')}<input name="email" type="email" required value="${esc(el.querySelector('[data-form="login"] [name=email]')?.value || '')}" placeholder="${L('ty@przyklad.pl', 'you@example.com')}"></label>
        <div class="form-actions"><button class="btn">${L('Wyślij link', 'Send link')}</button></div></form>`);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        try { await db.resetPassword(e.target.email.value.trim()); closeModal(); toast(L('Sprawdź skrzynkę – link przyjdzie za chwilę (zajrzyj też do spamu).', 'Check your inbox – the link is on its way (also check spam).'), 7000); }
        catch (err) { toast(authMsg(err), 6000); }
      };
    } else if (a === 'newpass') newPassModal();
    else if (a === 'signup') {
      const f = el.querySelector('[data-form="login"]');
      if (!f.reportValidity()) return;
      try {
        const res = await db.signUp(f.email.value.trim(), f.password.value);
        toast(res.session ? L('Konto założone, zalogowano', 'Account created, signed in') : L('Sprawdź skrzynkę i potwierdź e-mail, potem się zaloguj', 'Check your inbox, confirm your email, then sign in'), 5000);
      } catch (err) { toast(authMsg(err), 6000); }
    } else if (a === 'export') {
      // Z wybranym folderem kopia trafia do niego (z datą + day-by-day-latest.json); bez folderu albo bez zgody – do „Pobranych”
      const BD = await import('../backupdir.js');
      const dir = await BD.getDir();
      if (dir) {
        try {
          if (await BD.permission(dir, true) === 'granted') {
            const json = db.exportJSON();
            await BD.writeBackup(dir, `day-by-day-${today()}.json`, json);
            await BD.writeBackup(dir, 'day-by-day-latest.json', json);
            try { localStorage.setItem('dpd.lastExport', today()); } catch { /* brak */ }
            savedToast(L(`Zapisano kopię w folderze „${dir.name}”`, `Backup saved to the “${dir.name}” folder`));
            ctx.rerender(); return;
          }
          toast(L('Brak zgody na zapis w folderze – kopia trafi do „Pobranych”', 'No permission for the folder – the backup goes to Downloads'));
        } catch { toast(L('Nie udało się zapisać w folderze – kopia trafi do „Pobranych”', 'Could not write to the folder – the backup goes to Downloads')); }
      }
      const blob = new Blob([db.exportJSON()], { type: 'application/json' });
      const aEl = document.createElement('a');
      aEl.href = URL.createObjectURL(blob); aEl.download = `day-by-day-${today()}.json`; aEl.click();
      setTimeout(() => URL.revokeObjectURL(aEl.href), 2000);
      try { localStorage.setItem('dpd.lastExport', today()); } catch { /* brak */ }
      ctx.rerender();
    } else if (a === 'rem-perm') {
      if ('Notification' in window) await Notification.requestPermission();
      setupReminderSync(true); ctx.rerender();
    } else if (a === 'nat-notify') { NA.askNotify();
    } else if (a === 'nat-usage') { NA.askUsage();
    } else if (a === 'hist-restore') {
      const r = db.get(el.querySelector('[data-hist]').value);
      if (r && confirm(L('Przywrócić ustawienia z tego dnia? Obecne trafią do historii.', 'Restore settings from that day? The current ones go to the history.'))) {
        const { savedAt, ...data } = r.data;
        await db.saveSettings(data); toast(L('Przywrócono ustawienia', 'Settings restored')); ctx.rerender();
      }
    } else if (a === 'install') {
      promptInstall().then(() => ctx.rerender());
    } else if (a === 'copy-url') {
      copyAppUrl();
    } else if (a === 'start-again') {
      resetStart(); location.hash = '#/dzis';
    }
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.goal) {
      const s = M.settings();
      await db.saveSettings({ ...s, goals: { ...(s.goals || {}), [t.dataset.goal]: num(t.value) || null } }); toast(L('Zapisano cel', 'Goal saved')); return;
    }
    if (t.dataset.action === 'nat-runs') { NA.setRuns(t.checked); return; }
    if (t.dataset.action === 'nat-screen') { NA.setScreen(t.checked); if (t.checked && NA.state.usage === false) NA.askUsage(); ctx.rerender(); return; }
    if (['rem-on', 'rem-time', 'rem-tasks', 'rem-events', 'rem-week'].includes(t.dataset.action)) {
      const s = M.settings(); const box = el.querySelector('[data-action="rem-on"]');
      const extra = (k) => { const b = el.querySelector(`[data-action="rem-${k}"]`); return b ? { [k]: b.checked } : {}; }; // są tylko na Androidzie, gdzie indziej zostają bez zmian
      const reminder = { ...s.reminder, ...extra('events'), ...extra('week'), on: box.checked, time: el.querySelector('[data-action="rem-time"]').value || '21:00', tasks: !!el.querySelector('[data-action="rem-tasks"]')?.checked };
      await db.saveSettings({ ...s, reminder });
      if ((reminder.on || reminder.tasks) && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
      if (NA.native() && t.checked !== false) NA.askNotify();
      setupReminderSync(reminder.on || reminder.tasks);
      ctx.rerender(); return;
    }
    if (t.dataset.action === 'page-subs') { await db.saveSettings({ ...M.settings(), pageSubs: t.checked }); toast(t.checked ? L('Zdania pod tytułami włączone', 'Page lines on') : L('Zdania pod tytułami wyłączone', 'Page lines off')); return; }
    if (t.dataset.action === 'auto-backup') {
      try { localStorage.setItem('dpd.autoBackup', t.checked ? '1' : '0'); } catch { /* brak */ }
      const fq = el.querySelector('.auto-bk-freq'); if (fq) fq.disabled = !t.checked;
      const daily = (() => { try { return localStorage.getItem('dpd.autoBackupDays') === '1'; } catch { return false; } })();
      toast(t.checked ? (daily ? L('Kopia będzie zapisywana codziennie', 'A backup will be saved daily') : L('Kopia będzie zapisywana co tydzień', 'A backup will be saved weekly')) : L('Wyłączono', 'Turned off')); return;
    }
    if (t.dataset.action === 'auto-backup-freq') {
      try { localStorage.setItem('dpd.autoBackupDays', t.value === '1' ? '1' : '7'); } catch { /* brak */ }
      toast(t.value === '1' ? L('Kopia codziennie', 'Backup every day') : L('Kopia co tydzień', 'Backup every week')); return;
    }
    if (t.dataset.action === 'tab-name') {
      const s = M.settings();
      await db.saveSettings({ ...s, habits: M.retitleModuleHabits(s, t.dataset.key, (s.names?.[t.dataset.key] || '').trim()), names: { ...(s.names || {}), [t.dataset.key]: t.value.trim() } });
      toast(L('Zapisano nazwę', 'Name saved')); ctx.rerender();
    } else if (t.dataset.action === 'module') {
      const s = M.settings();
      const keys = t.dataset.key === 'aktywnosci' ? ['bieganie', 'rower', 'aktywnosci', 'cialo'] : [t.dataset.key];
      await db.saveSettings({ ...s, modules: { ...s.modules, ...Object.fromEntries(keys.map((k) => [k, t.checked])) } }); ctx.rerender();
    } else if (t.dataset.action === 'habit-active') {
      const s = M.settings(); const habits = [...s.habits];
      habits[Number(t.dataset.i)] = { ...habits[Number(t.dataset.i)], active: t.checked };
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (t.dataset.action === 'import' && t.files[0]) {
      try { const n = await db.importJSON(await t.files[0].text()); toast(L(`Wczytano ${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}`, `Restored ${n} ${n === 1 ? 'entry' : 'entries'}`)); ctx.rerender(); }
      catch (err) { toast(err instanceof SyntaxError ? L('To nie jest plik kopii z tej aplikacji', 'This is not a backup file from this app') : err.message, 5000); }
      finally { t.value = ''; } // ten sam plik można wybrać ponownie
    }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.dataset.form === 'sbcfg') {
      const d = formData(f);
      localStorage.setItem('dpd.sbUrl', d.url.trim().replace(/\/$/, ''));
      localStorage.setItem('dpd.sbKey', d.key.trim());
      location.reload();
    } else if (f.dataset.form === 'login') {
      try { await db.signIn(f.email.value.trim(), f.password.value); toast(L('Zalogowano', 'Signed in')); ctx.rerender(); }
      catch (err) { toast(authMsg(err), 5000); }
    }
  });
}

// Nowe hasło: z ustawień albo po kliknięciu linku „zresetuj hasło” z e-maila
export function newPassModal() {
  const m = openModal(`<h2>${L('Nowe hasło', 'New password')}</h2><form class="form">
    <label>${L('Nowe hasło', 'New password')}<input name="p1" type="password" autocomplete="new-password" minlength="6" required placeholder="${L('min. 6 znaków', 'at least 6 characters')}"></label>
    <label>${L('Powtórz hasło', 'Repeat password')}<input name="p2" type="password" autocomplete="new-password" minlength="6" required></label>
    <div class="form-actions"><button class="btn">${L('Zapisz hasło', 'Save password')}</button></div></form>`);
  m.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    if (e.target.p1.value !== e.target.p2.value) { toast(L('Hasła się różnią', 'Passwords don’t match')); return; }
    try { await db.updatePassword(e.target.p1.value); closeModal(); toast(L('Hasło zmienione', 'Password changed')); }
    catch (err) { toast(authMsg(err), 6000); }
  };
}

// Najczęstsze komunikaty Supabase przy logowaniu i haśle – po polsku/angielsku zamiast surowego tekstu
function authMsg(err) {
  const m = String(err?.message || err || '');
  const map = [
    [/different from the old password/i, L('Nowe hasło musi się różnić od dotychczasowego.', 'The new password must differ from the old one.')],
    [/invalid login credentials/i, L('Nieprawidłowy e-mail lub hasło.', 'Wrong email or password.')],
    [/email not confirmed/i, L('Najpierw potwierdź adres e-mail – link jest w wiadomości od „Day by day” (sprawdź też spam).', 'Confirm your email first – the link is in the “Day by day” message (check spam too).')],
    [/user already registered/i, L('To konto już istnieje – zaloguj się albo zresetuj hasło.', 'This account already exists – sign in or reset your password.')],
    [/password should be at least|weak password/i, L('Hasło jest za krótkie lub za słabe (min. 6 znaków).', 'The password is too short or too weak (at least 6 characters).')],
    [/rate limit|too many requests|security purposes/i, L('Za dużo prób – odczekaj chwilę i spróbuj ponownie.', 'Too many attempts – wait a moment and try again.')],
    [/unable to validate email|invalid email/i, L('Nieprawidłowy adres e-mail.', 'Invalid email address.')],
  ];
  return (map.find(([re]) => re.test(m)) || [null, m])[1];
}

// ---------- Pogoda: miasto (własne albo dom z Podróży) ----------
function weatherSetCard() {
  const src = placeSource(), home = M.settings().travel?.home;
  const ph = src === 'off' ? L('wyłączona', 'off') : src === 'own' ? placeName() : src === 'home' ? `${placeName()} · ${L('dom z Podróży', 'home from Travel')}` : L('Wpisz miasto', 'Type a city');
  const tip = L('Pogoda stoi nad tytułem każdej zakładki, a we Wnioskach porównuje dni z nawykami. Bez własnego miasta bierze dom z Podróży.', 'Weather shows above every tab title and Insights compare it with your habits. Without its own city it uses your home from Travel.');
  return `<div class="opt-row wx-set" id="pogoda" title="${esc(tip)}"><span>${L('Pogoda', 'Weather')}</span>
    <form class="wx-find" data-wxfind><input name="q" placeholder="${esc(ph)}" aria-label="${L('Miasto pogody', 'Weather city')}: ${esc(ph)}" autocomplete="off"><button class="btn ghost sm icon-only" aria-label="${L('Szukaj miasta', 'Search city')}">${icon('search', 16)}</button>${src === 'own' && home ? `<button type="button" class="btn ghost sm icon-only" data-wxmode="home" aria-label="${L('Używaj domu z Podróży', 'Use home from Travel')}" title="${L('Używaj domu z Podróży', 'Use home from Travel')}">${icon('home', 16)}</button>` : ''}${src === 'off' ? `<button type="button" class="btn ghost sm" data-wxmode="home">${L('Włącz', 'Turn on')}</button>` : `<button type="button" class="btn ghost sm" data-wxmode="off">${L('Wyłącz', 'Turn off')}</button>`}</form>
    <div class="wx-res chips"></div></div>`;
}
function bindWeatherSet(el, ctx) {
  const f = el.querySelector('.wx-set [data-wxfind]'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const q = f.elements.q.value.trim(), box = el.querySelector('.wx-set .wx-res'); if (!q) return;
    try {
      const res = await findPlace(q);
      box.innerHTML = res.length ? res.map((p, i) => `<button type="button" class="chip" data-wxpick="${i}">${esc(p.name)} <small class="muted">${esc(p.region)}</small></button>`).join('') : `<span class="muted small">${L('Nie znaleziono', 'Not found')}</span>`;
      box.querySelectorAll('[data-wxpick]').forEach((b) => b.addEventListener('click', async () => { await setPlace(res[Number(b.dataset.wxpick)]); toast(L('Zapisano miasto', 'City saved')); ctx.rerender(); }));
    } catch { toast(L('Brak połączenia z serwisem pogody', 'Can’t reach the weather service')); }
  };
  el.querySelectorAll('.wx-set [data-wxmode]').forEach((b) => b.addEventListener('click', async () => { await setWeatherMode(b.dataset.wxmode); ctx.rerender(); }));
}

// ---------- Claude: konektor (Edge Function "mcp") z osobnym tokenem ----------
function agentCard() {
  if (!db.sync.user) return '';
  const logs = db.list('agentlog').sort((a, b) => String(b.data.at).localeCompare(String(a.data.at))).slice(0, 8);
  const when = (iso) => new Date(iso).toLocaleString(locale(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `<section class="card ag-set" id="claude"><h3>${icon('key', 18)} ${L('Claude (konektor)', 'Claude (connector)')}</h3>
    <p class="muted small">${L('Stały dostęp Claude’a do aplikacji: czytanie, dodawanie i zmiany, bez usuwania. Każdą zmianę da się cofnąć.', 'Lasting Claude access to the app: reading, adding and editing, no deleting. Every change can be undone.')}</p>
    <p class="small ag-state">${L('Sprawdzam…', 'Checking…')}</p>
    <div class="ag-new" hidden>
      <div class="row gap"><input class="ag-url" readonly aria-label="${L('Adres konektora', 'Connector address')}"><button type="button" class="btn sm" data-ag="copy">${L('Kopiuj', 'Copy')}</button></div>
      <p class="muted small">${L('Widać go tylko teraz. Wklej w claude.ai → Ustawienia → Konektory → Dodaj własny konektor. Nikomu go nie pokazuj.', 'Shown only now. Paste it in claude.ai → Settings → Connectors → Add custom connector. Don’t show it to anyone.')}</p>
    </div>
    <div class="form-actions left"><button type="button" class="btn sm" data-ag="new">${L('Utwórz adres', 'Create address')}</button><button type="button" class="btn ghost sm" data-ag="revoke" hidden>${L('Unieważnij', 'Revoke')}</button></div>
    ${logs.length ? `<details class="settings-hist ag-hist"><summary class="small"><b>${L('Ostatnie zmiany Claude’a', 'Claude’s recent changes')}</b> <span class="muted">(${logs.length})</span></summary><ul class="ag-log small">${logs.map((r) => `<li><span class="muted">${when(r.data.at)}</span> ${esc(r.data.summary || r.data.target)}${r.data.undone ? ` <span class="muted">(${L('cofnięte', 'undone')})</span>` : ''}</li>`).join('')}</ul></details>` : ''}
  </section>`;
}
function bindAgent(el) {
  const card = el.querySelector('.ag-set'); if (!card) return;
  const st = card.querySelector('.ag-state'), bNew = card.querySelector('[data-ag="new"]'), bRev = card.querySelector('[data-ag="revoke"]');
  const show = (info) => {
    const day = (iso) => new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' });
    if (info) {
      st.innerHTML = `${L('Adres działa od', 'Address active since')} <b>${day(info.created_at)}</b> · ${info.last_used ? `${L('ostatnio użyty', 'last used')} ${day(info.last_used)}` : L('jeszcze nieużyty', 'not used yet')}`;
      bNew.textContent = L('Nowy adres (stary przestanie działać)', 'New address (the old one stops working)'); bRev.hidden = false;
    } else { st.textContent = L('Brak adresu: Claude nie ma dostępu.', 'No address: Claude has no access.'); bNew.textContent = L('Utwórz adres', 'Create address'); bRev.hidden = true; }
  };
  db.rpc('agent_token_info').then((r) => show(r?.[0] || null)).catch(() => { st.textContent = L('Konektor nie jest jeszcze włączony na serwerze.', 'The connector isn’t set up on the server yet.'); bNew.hidden = true; });
  bNew.addEventListener('click', async () => {
    if (!bRev.hidden && !confirm(L('Stary adres przestanie działać. Utworzyć nowy?', 'The old address will stop working. Create a new one?'))) return;
    try {
      const t = await db.rpc('agent_token_new');
      card.querySelector('.ag-url').value = `${SUPABASE_URL}/functions/v1/mcp/${t}`;
      card.querySelector('.ag-new').hidden = false;
      show({ created_at: new Date().toISOString(), last_used: null });
    } catch { toast(L('Nie udało się utworzyć adresu', 'Couldn’t create the address')); }
  });
  bRev.addEventListener('click', async () => {
    if (!confirm(L('Claude straci dostęp do aplikacji. Unieważnić adres?', 'Claude will lose access to the app. Revoke the address?'))) return;
    try { await db.rpc('agent_token_revoke'); card.querySelector('.ag-new').hidden = true; show(null); toast(L('Unieważniono', 'Revoked')); } catch { toast(L('Nie udało się', 'Failed')); }
  });
  card.querySelector('[data-ag="copy"]').addEventListener('click', async () => {
    const u = card.querySelector('.ag-url'); try { await navigator.clipboard.writeText(u.value); toast(L('Skopiowano', 'Copied')); } catch { u.select(); }
  });
}
