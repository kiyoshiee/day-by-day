// Widok "Ustawienia". Góra: O aplikacji (linki) | Synchronizacja, Wygląd i język, Kopia zapasowa.
// Dół: Zakładki i moduły | Nawyki.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills } from '../ui.js';
import { esc, num, today } from '../util.js';
import { L, getLang, APP_NAME, plural, locale } from '../i18n.js';
import { GITHUB_REPO, SUPABASE_URL, OWNER_EMAIL_SHA256 } from '../config.js';
import { stravaImportModal } from './sport.js';
import { rerender, navMode } from '../app.js';
import { GOALS, setupReminderSync } from '../extras.js';

function syncCard() {
  const s = db.sync;
  const h = `<h2>${icon('sync', 20)} ${L('Synchronizacja', 'Sync')}</h2>`;
  if (!db.hasRemoteConfig()) {
    return `<section class="card">${h}
      <p>${L('Teraz dane są zapisane <b>tylko w tej przeglądarce</b>. Żeby mieć je na telefonie i komputerze naraz, podłącz darmowy projekt Supabase (instrukcja w <code>README.md</code>).', 'Your data is stored <b>only in this browser</b> right now. To use it on your phone and computer, connect a free Supabase project (see <code>README.md</code>).')}</p>
      <form class="form" data-form="sbcfg">
        <label>Project URL<input name="url" placeholder="https://xxxx.supabase.co" required></label>
        <label>${L('Klucz anon / publishable', 'Anon / publishable key')}<input name="key" placeholder="sb_publishable_…" required></label>
        <div class="form-actions"><button class="btn">${L('Połącz', 'Connect')}</button></div>
      </form></section>`;
  }
  if (!s.user) {
    return `<section class="card">${h}
      <p>${L('Bez konta wszystko zapisuje się tylko w tej przeglądarce. Załóż konto albo zaloguj się, żeby mieć swoje dane na każdym urządzeniu.', 'Without an account everything is saved only in this browser. Create an account or sign in to have your data on every device.')}</p>
      <form class="form" data-form="login">
        <label>E-mail<input name="email" type="email" autocomplete="username" placeholder="${L('ty@przyklad.pl', 'you@example.com')}" required></label>
        <label>${L('Hasło', 'Password')}<input name="password" type="password" autocomplete="current-password" minlength="6" placeholder="${L('min. 6 znaków', 'at least 6 characters')}" required></label>
        <div class="form-actions"><button type="button" class="btn ghost" data-action="signup">${L('Załóż konto', 'Create account')}</button><button class="btn">${L('Zaloguj', 'Sign in')}</button></div>
      </form>
      <button class="link-btn muted small" data-action="forgot">${L('Nie pamiętasz hasła?', 'Forgot your password?')}</button>
      ${SUPABASE_URL && !localStorage.getItem('dpd.sbUrl') ? '' : `<button class="link-btn muted small" data-action="sb-reset">${L('Zmień projekt Supabase', 'Change Supabase project')}</button>`}</section>`;
  }
  const status = {
    ok: L('Wszystko zsynchronizowane', 'Everything is synced'), syncing: L('Synchronizuję…', 'Syncing…'), error: L('Błąd: ', 'Error: ') + (s.error || ''),
    offline: L('Brak internetu, zsynchronizuję później', 'Offline, will sync later'), idle: L('Połączono', 'Connected'),
  }[s.status];
  return `<section class="card">${h}
    <p class="small">${L('Zalogowano jako', 'Signed in as')} <b>${esc(s.user.email)}</b></p>
    <p class="muted small">${esc(status)}${s.lastSync ? ` · ${L('ostatnio', 'last')} ${new Date(s.lastSync).toLocaleTimeString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}${s.pending ? ` · ${L('plików w kolejce', 'files queued')}: ${s.pending}` : ''}</p>
    <p class="muted small" data-usage>${L('Liczę zajęte miejsce…', 'Counting used space…')}</p>
    <div class="form-actions left"><button class="btn sm" data-action="sync">${icon('sync', 16)} ${L('Synchronizuj', 'Sync now')}</button><button class="btn ghost sm" data-action="newpass">${L('Zmień hasło', 'Change password')}</button><button class="btn ghost sm" data-action="logout">${L('Wyloguj', 'Sign out')}</button></div>
  </section>`;
}

const TAB_DESC = () => ({ dzis: L('podsumowanie dnia, szybkie odhaczanie', 'day summary, quick check-off'), nawyki: L('siatka miesiąca, mapa roku, statystyki', 'month grid, year map, stats') });

function modulesCard() {
  const s = M.settings();
  const order = M.tabOrder(s);
  const desc = TAB_DESC();
  return `<section class="card"><div class="card-head"><h2>${icon('grid', 20)} ${L('Zakładki i moduły', 'Tabs and modules')}</h2></div>
    <p class="muted small">${L('Kliknij nazwę, żeby ją zmienić (puste = domyślna). Strzałki zmieniają kolejność (też na dolnym pasku w telefonie). Wyłączony moduł znika, dane zostają.', 'Click a name to rename it (empty = default). Arrows change the order (also in the phone’s bottom bar). A module you turn off disappears, its data stays.')}</p>
    <ul class="habit-edit-list tabs-edit">${order.map((k, i) => { const m = M.MODULES[k]; const off = m && s.modules[k] === false; return `<li class="${off ? 'off' : ''}">
      <span class="he-name"><input class="name-input" data-action="tab-name" data-key="${k}" value="${esc(s.names?.[k] || '')}" placeholder="${esc(M.TABS[k])}" aria-label="${esc(M.TABS[k])}" maxlength="24"><small class="muted">${esc(m ? m.desc : desc[k] || '')}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="tab-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${L('W górę', 'Up')}">▲</button>
        <button class="icon-btn sm" data-action="tab-down" data-i="${i}" ${i === order.length - 1 ? 'disabled' : ''} aria-label="${L('W dół', 'Down')}">▼</button>
        ${m ? `<label class="switch" title="${L('Włączony', 'On')}"><input type="checkbox" data-action="module" data-key="${k}" ${off ? '' : 'checked'}><span></span></label>` : '<span class="switch-ph"></span>'}
      </span></li>`; }).join('')}</ul></section>`;
}

function habitsCard() {
  const s0 = M.settings();
  const hs = s0.habits;
  return `<section class="card"><div class="card-head"><h2>${icon('check', 20)} ${L('Nawyki', 'Habits')}</h2><span class="head-btns"><button class="btn ghost sm" data-action="habit-import">${icon('upload', 16)} CSV</button><button class="btn sm" data-action="habit-new">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></span></div>
    <p class="muted small">${L('Kolejność tutaj = kolejność w „Dziś” i w siatce. Wyłączony nawyk znika z widoków, ale jego historia zostaje.', 'Order here = order in “Today” and in the grid. A habit you turn off disappears from views, its history stays.')}</p>
    <ul class="habit-edit-list">${hs.map((h, i) => `<li class="${h.active ? '' : 'off'}">
      <span class="dot" style="--c:${h.color}"></span>
      <span class="he-name"><b>${esc(h.name)}</b><small class="muted">${esc(M.TYPES[h.type])}${h.type === 'auto' ? ' · ' + esc(M.SOURCES[h.source] || '') : ''}${h.goal ? ' · ' + (h.type === 'limit' ? L('limit ', 'limit ') : L('cel ', 'goal ')) + h.goal + ' ' + (h.unit || '') : ''}${h.perWeek ? ` · ${h.perWeek}×/${L('tydz.', 'wk')}` : ''}${!M.moduleOn(M.habitModule(h), s0) ? ' · ' + L('moduł wyłączony', 'module off') : ''}</small></span>
      <span class="he-actions">
        <button class="icon-btn sm" data-action="habit-up" data-i="${i}" ${i === 0 ? 'disabled' : ''} aria-label="${L('W górę', 'Up')}">▲</button>
        <button class="icon-btn sm" data-action="habit-down" data-i="${i}" ${i === hs.length - 1 ? 'disabled' : ''} aria-label="${L('W dół', 'Down')}">▼</button>
        <label class="switch" title="${L('Aktywny', 'Active')}"><input type="checkbox" data-action="habit-active" data-i="${i}" ${h.active ? 'checked' : ''}><span></span></label>
        <button class="icon-btn sm" data-action="habit-edit" data-i="${i}" aria-label="${L('Edytuj', 'Edit')}">${icon('edit', 16)}</button>
      </span></li>`).join('')}</ul></section>`;
}

// Czy zalogowany użytkownik to właściciel (porównanie skrótu SHA-256 e-maila)
let ownerFor = null, isOwner = false;
async function checkOwner() {
  const email = (db.sync.user?.email || '').trim().toLowerCase();
  if (email === ownerFor) return;
  ownerFor = email;
  let ok = false;
  if (email && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(email));
    ok = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('') === OWNER_EMAIL_SHA256;
  }
  if (ok !== isOwner) { isOwner = ok; if (location.hash.startsWith('#/ustawienia')) rerender(); }
}

function aboutCard() {
  checkOwner();
  if (!isOwner) return `<section class="card about"><h2>${icon('book', 20)} ${L('O aplikacji', 'About')}</h2>
    <p class="muted small">${L(`„${APP_NAME()}”: prywatny tracker nawyków, sportu i codziennych drobiazgów. Działa offline, dane synchronizują się po zalogowaniu.`, `“${APP_NAME()}”: a private tracker for habits, sport and everyday bits. Works offline; data syncs once you sign in.`)} ${L('Wpisów', 'Entries')}: <b>${db.allRecords().length}</b>.</p></section>`;
  const gh = `https://github.com/${GITHUB_REPO}`;
  const sbRef = (SUPABASE_URL.match(/https:\/\/([^.]+)\./) || [])[1];
  const sb = sbRef ? `https://supabase.com/dashboard/project/${sbRef}` : 'https://supabase.com/dashboard';
  const file = (p) => `${gh}/blob/main/${p}`;
  const A = (href, text, sub) => `<a class="about-link" href="${href}" target="_blank" rel="noopener"><b>${text}</b><small class="muted">${sub}</small></a>`;
  return `<section class="card about"><h2>${icon('book', 20)} ${L('O aplikacji', 'About')}</h2>
    <p class="muted small">${L(`„${APP_NAME()}”: prywatny tracker, działa offline. Kod jest na GitHubie, każda zmiana publikuje się w ok. minutę.`, `“${APP_NAME()}”: a private tracker that works offline. The code lives on GitHub; each change goes live in about a minute.`)} ${L('Wpisów', 'Entries')}: <b>${db.allRecords().length}</b>.</p>
    <div class="about-cols">
      <div><h4>GitHub</h4>
        ${A(gh, L('Repozytorium', 'Repository'), L('cały kod, historia zmian', 'all code, change history'))}
        ${A(`https://github.dev/${GITHUB_REPO}`, L('Edytor w przeglądarce', 'Editor in the browser'), L('zmiany bez instalowania czegokolwiek', 'edit without installing anything'))}
        ${A(`${gh}/settings/pages`, 'GitHub Pages', L('adres strony, publikacja', 'site address, publishing'))}
        ${A(`${gh}/actions`, L('Publikacje', 'Deployments'), L('czy nowa wersja już wyszła', 'is the new version live yet'))}</div>
      <div><h4>Supabase</h4>
        ${A(`${sb}/editor`, L('Tabela z danymi', 'Data table'), L('wszystkie wpisy (records)', 'all entries (records)'))}
        ${A(`${sb}/storage/buckets`, L('Pliki', 'Files'), L('zdjęcia (media)', 'photos (media)'))}
        ${A(`${sb}/auth/users`, L('Użytkownicy', 'Users'), L('konto, reset hasła', 'account, password reset'))}
        ${A(`${sb}/auth/providers`, L('Logowanie', 'Sign-in'), L('rejestracja nowych kont', 'new account sign-ups'))}</div>
      <div><h4>${L('Co gdzie w kodzie', 'Where things are')}</h4>
        ${A(file('css/style.css'), 'css/style.css', L('kolory, czcionki, wygląd', 'colours, fonts, look'))}
        ${A(file('js/model.js'), 'js/model.js', L('domyślne nawyki, moduły, %', 'default habits, modules, %'))}
        ${A(`${gh}/tree/main/js/views`, 'js/views/', L('każda zakładka to osobny plik', 'one file per tab'))}
        ${A(file('js/i18n.js'), 'js/i18n.js', L('języki, nazwy miesięcy', 'languages, month names'))}</div>
    </div>
    <div class="tpl-box"><div><b>${L('Układ startowy dla nowych osób', 'Starting setup for new people')}</b>
      <p class="muted small">${L('Nawyki, moduły, nazwy i kolejność zakładek, motyw i język z Twoich obecnych ustawień. Dostaje je każdy, kto nie ma jeszcze własnych ustawień (goście i nowe konta). Twoje wpisy, cele i kalendarz nie są udostępniane.', 'Habits, modules, tab names and order, theme and language from your current settings. Everyone without their own settings yet (guests and new accounts) starts from it. Your entries, goals and calendar are not shared.')}${db.template() ? '' : ' ' + L('Jeszcze nieopublikowany.', 'Not published yet.')}</p></div>
      <button class="btn sm" data-action="tpl-publish">${icon('upload', 16)} ${L('Opublikuj mój układ', 'Publish my setup')}</button></div>
  </section>`;
}

// Flagi jako SVG (Windows nie wyświetla emoji flag, tylko litery)
const FLAGS = {
  en: '<svg class="flag" viewBox="0 0 60 30" aria-hidden="true"><clipPath id="fl-t"><path d="M30,15h30v15zv15h-30zh-30v-15zv-15h30z"/></clipPath><path d="M0,0v30h60v-30z" fill="#012169"/><path d="M0,0L60,30M60,0L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0L60,30M60,0L0,30" clip-path="url(#fl-t)" stroke="#C8102E" stroke-width="4"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  pl: '<svg class="flag" viewBox="0 0 16 10" aria-hidden="true"><rect width="16" height="5" fill="#fff"/><rect y="5" width="16" height="5" fill="#dc143c"/></svg>',
};
const langPills = (v) => `<div class="pills"><input type="hidden" name="lang" value="${v}">${[['en', 'English'], ['pl', 'Polski']].map(([k, l]) => `<button type="button" class="pill${v === k ? ' on' : ''}" data-pill="lang" data-value="${k}">${FLAGS[k]} ${l}</button>`).join('')}</div>`;

// ---------- Aplikacja na telefonie (PWA) ----------
// Chrome / Edge / Opera / Samsung Internet na Androidzie i komputerze zgłaszają "beforeinstallprompt" –
// wtedy pokazujemy przycisk "Zainstaluj". Na iPhonie instalacja jest tylko z Safari: Udostępnij → Do ekranu początkowego.
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; if (location.hash.startsWith('#/ustawienia')) rerender(); });
const installed = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const appUrl = () => location.origin + location.pathname;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

function appCard() {
  if (installed()) return `<section class="card"><h2>${icon('link', 20)} ${L('Aplikacja', 'App')}</h2><p class="muted small">${L('Działasz w zainstalowanej aplikacji. Nowe wersje wczytują się same po uruchomieniu.', 'You are in the installed app. New versions load by themselves when you open it.')}</p></section>`;
  return `<section class="card"><h2>${icon('link', 20)} ${L('Aplikacja na telefon', 'App on your phone')}</h2>
    <p class="muted small">${L('„Day by day” instaluje się jak zwykła aplikacja: ikona na ekranie, pełny ekran bez paska przeglądarki, działa offline, dane synchronizują się z komputerem.', '“Day by day” installs like a normal app: an icon on your home screen, full screen without the browser bar, works offline, data syncs with your computer.')}</p>
    ${installEvt ? `<div class="form-actions left"><button class="btn sm" data-action="install">${icon('download', 16)} ${L('Zainstaluj na tym urządzeniu', 'Install on this device')}</button></div>` : ''}
    <ol class="steps-list small install-steps">
      <li>${L('Otwórz na telefonie adres', 'On your phone open')} <button class="link-btn" data-action="copy-url"><b>${esc(appUrl().replace(/^https?:\/\//, ''))}</b></button></li>
      <li><b>Android</b> (Chrome, Opera, Samsung): ${L('menu ⋮ → <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>.', 'menu ⋮ → <b>Install app</b> or <b>Add to Home Screen</b>.')}</li>
      <li><b>iPhone</b> (${L('tylko Safari', 'Safari only')}): ${L('przycisk <b>Udostępnij</b> □↑ → <b>Do ekranu początkowego</b>.', '<b>Share</b> button □↑ → <b>Add to Home Screen</b>.')}</li>
      <li>${L('Otwórz aplikację z ikony i zaloguj się tym samym kontem (Sync).', 'Open the app from the icon and sign in with the same account (Sync).')}</li>
    </ol>
    ${isIOS() ? `<p class="muted small">${L('Na iPhonie zainstaluj z Safari – z innych przeglądarek nie da się.', 'On iPhone install from Safari – other browsers can’t do it.')}</p>` : ''}
  </section>`;
}

// Poprzednie wersje ustawień (nazwy, kolejność zakładek, nawyki, limity) – zapisywane automatycznie raz dziennie
function settingsHistoryHtml() {
  const h = db.settingsHistory();
  if (!h.length) return '';
  return `<details class="settings-hist"><summary class="small"><b>${L('Poprzednie wersje ustawień', 'Previous settings versions')}</b> <span class="muted">(${h.length})</span></summary>
    <p class="muted small">${L('Nazwy i kolejność zakładek, nawyki, cele i limity. Przywrócenie nie rusza wpisów.', 'Tab names and order, habits, goals and limits. Restoring doesn’t touch your entries.')}</p>
    <div class="form-actions left"><select data-hist>${h.map((r) => `<option value="${r.id}">${fmtDateShort(r.id.slice(12))} · ${(r.data.habits || []).length} ${plural((r.data.habits || []).length, 'nawyk', 'nawyki', 'nawyków', ['habit', 'habits'])}</option>`).join('')}</select>
    <button class="btn ghost sm" data-action="hist-restore">${L('Przywróć', 'Restore')}</button></div></details>`;
}

// Przypomnienie o nawykach + opcjonalne cele roczne
function extrasCard() {
  const s = M.settings();
  const r = s.reminder || { on: false, time: '21:00' };
  const goals = s.goals || {};
  const defs = Object.entries(GOALS()).filter(([, g]) => M.moduleOn(g.mod));
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  return `<section class="card"><h2>${icon('calendar', 20)} ${L('Przypomnienie', 'Reminder')}</h2>
    <label class="inline"><input type="checkbox" data-action="rem-on" ${r.on ? 'checked' : ''}> ${L('Przypomnij o nieodhaczonych nawykach po', 'Remind me about unticked habits after')} <input type="time" class="time-sm" data-action="rem-time" value="${r.time || '21:00'}"></label>
    <p class="muted small">${L('Na stronie „Dziś” pojawi się baner. W zainstalowanej aplikacji (Chrome na Androidzie) także powiadomienie; telefon budzi aplikację co kilka godzin, więc przychodzi przy pierwszej okazji po tej godzinie.', 'A banner shows on “Today”. In the installed app (Chrome on Android) also a notification; the phone wakes the app every few hours, so it arrives at the first chance after that time.')}
      ${r.on && notif === 'default' ? `<button class="link-btn" data-action="rem-perm">${L('Zezwól na powiadomienia', 'Allow notifications')}</button>` : ''}${r.on && notif === 'denied' ? L(' Powiadomienia są zablokowane w przeglądarce.', ' Notifications are blocked in the browser.') : ''}</p>
  </section>`;
}

// Cele roczne – wszystkie opcjonalne; puste pole = brak celu
function goalsCard() {
  const goals = M.settings().goals || {};
  const defs = Object.entries(GOALS()).filter(([, g]) => M.moduleOn(g.mod));
  return `<section class="card"><h2>${icon('trophy', 20)} ${L(`Cele na ${today().slice(0, 4)}`, `Goals for ${today().slice(0, 4)}`)}</h2>
    <p class="muted small">${L('Wpisz tylko te, które chcesz – postęp pokaże się na stronie „Dziś”.', 'Fill in only the ones you want – progress shows on “Today”.')}</p>
    <div class="goal-inputs">${defs.map(([k, g]) => `<label>${esc(g.label)}<input inputmode="numeric" data-goal="${k}" value="${goals[k] || ''}" placeholder="–"></label>`).join('')}</div></section>`;
}

function backupInfo() {
  let last = null;
  try { last = localStorage.getItem('dpd.lastExport'); } catch { /* brak */ }
  const days = last ? Math.round((new Date(today()) - new Date(last)) / 864e5) : null;
  if (days === null) return `<p class="small backup-warn">${L('Na tym urządzeniu nie pobrano jeszcze kopii.', 'No backup downloaded on this device yet.')}</p>`;
  return `<p class="small ${days > 30 ? 'backup-warn' : 'muted'}">${L('Ostatnia kopia', 'Last backup')}: ${fmtDateShort(last)}${days > 30 ? ` · ${L(`${days} dni temu, czas na nową`, `${days} days ago, time for a new one`)}` : ''}</p>`;
}
const fmtDateShort = (d) => new Date(d).toLocaleDateString(document.documentElement.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export function render() {
  const s = M.settings();
  return `<header class="page-head"><div><p class="eyebrow">${L('Konfiguracja', 'Configuration')}</p><h1>${L('Ustawienia', 'Settings')}</h1></div></header>
  <div class="settings-top">
    <div class="stack">
      ${syncCard()}
      <section class="card"><h2>${icon('download', 20)} ${L('Kopia zapasowa', 'Backup')}</h2>
        <p class="muted small">${L('Plik JSON ze wszystkimi wpisami (bez zdjęć). Dane są też w chmurze i na każdym urządzeniu, ale własna kopia raz w miesiącu to dobry pomysł.', 'A JSON file with all entries (no photos). Your data also lives in the cloud and on each device, but a copy of your own once a month is a good idea.')}</p>
        ${backupInfo()}
        <label class="inline small auto-bk"><input type="checkbox" data-action="auto-backup" ${(() => { try { return localStorage.getItem('dpd.autoBackup') === '1' ? 'checked' : ''; } catch { return ''; } })()}> ${L('Automatycznie pobieraj kopię co tydzień na tym urządzeniu', 'Automatically download a backup every week on this device')}</label>
        <div class="form-actions left"><button class="btn ghost sm" data-action="export">${icon('download', 16)} ${L('Pobierz', 'Download')}</button>
        <label class="btn ghost sm">${icon('upload', 16)} ${L('Wczytaj', 'Restore')}<input type="file" accept=".json,application/json" hidden data-action="import"></label></div>
        ${settingsHistoryHtml()}
      </section>
      <section class="card"><h2>${icon('settings', 20)} ${L('Wygląd i język', 'Look and language')}</h2>
<div class="opt-row"><span>${L('Motyw', 'Theme')}</span>${pills('theme', { auto: L('Jak system', 'System'), light: L('Jasny', 'Light'), dark: L('Ciemny', 'Dark') }, s.theme, { toggleable: false })}</div>        <div class="opt-row"><span>${L('Język', 'Language')}</span>${langPills(s.lang || 'en')}</div>        <div class="opt-row"><span>${L('Menu w telefonie', 'Phone menu')}</span>${pills('nav', { bottom: L('Pasek na dole', 'Bottom bar'), drawer: L('Wysuwane z boku', 'Side drawer') }, navMode(), { toggleable: false })}</div>
      </section>
      ${goalsCard()}
    </div>
    <div class="stack">
      ${aboutCard()}
      <section class="card strava-tile"><h2><span class="strava-mark">S</span> Strava</h2>
        <p class="muted small">${L('Import z pliku activities.csv (z archiwum konta Strava): biegi → Bieganie, jazdy → Rower, reszta → Aktywności. Ponowny import niczego nie dubluje.', 'Import activities.csv (from your Strava account archive): runs → Running, rides → Cycling, the rest → Activities. Re-importing never duplicates.')}</p>
        <div class="form-actions left"><button class="btn sm" data-action="strava">${icon('upload', 16)} ${L('Import ze Stravy', 'Import from Strava')}</button></div>
      </section>
      ${appCard()}
      ${extrasCard()}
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
    <label>${L('Jak często', 'How often')}</label>${pills('freq', { daily: L('Codziennie', 'Every day'), weekly: L('Kilka razy w tygodniu', 'Some days a week') }, h.perWeek ? 'weekly' : 'daily', { toggleable: false })}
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
        m.querySelector('.goal-label').textContent = t === 'limit' ? 'Limit (max)' : L('Cel dzienny', 'Daily goal');
      };
      m.addEventListener('click', (e) => { if (e.target.closest('[data-pill="type"], [data-pill="freq"]')) vis(); });
      vis();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const habit = { ...h, name: d.name.trim(), type: d.type, color: d.color, unit: d.unit?.trim() || (d.type === 'auto' ? { run: 'km', ride: 'km', act: 'min', magic: 'min', meal: '', lang: 'min', geo: '' }[d.source] : ''),
          goal: num(d.goal), perWeek: d.freq === 'weekly' ? Math.min(7, num(d.perWeek) || 3) : null, source: d.type === 'auto' ? d.source : undefined };
        if (!habit.id) habit.id = d.name.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') + '-' + Date.now().toString(36).slice(-4);
        const habits = [...s.habits];
        if (i === null) { habit.created = today(); habits.push(habit); } else habits[i] = habit;
        await db.saveSettings({ ...s, habits });
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L(`Usunąć „${h.name}” z listy? Zapisane wartości zostaną w bazie, ale nie będą widoczne. Zamiast tego możesz go po prostu wyłączyć.`, `Remove “${h.name}”? Saved values stay in the database but won’t be shown. You can also just turn it off instead.`))) return;
        await db.saveSettings({ ...s, habits: s.habits.filter((_, j) => j !== i) });
        closeModal(); ctx.rerender();
      });
    },
  });
}

export function mount(el, p, ctx) {
  // Zajęte miejsce w chmurze (pliki + wpisy); limit: 150 MB plików na konto, właściciel 900 MB (supabase/schema.sql, sekcja 6)
  const us = el.querySelector('[data-usage]');
  if (us) db.storageUsage().then((u) => { if (!u) { us.remove(); return; } const mb = (b) => (b / 1048576).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 }); us.innerHTML = L(`Zajęte miejsce: <b>${mb(u.bytes)} MB</b> zdjęć (${u.files}) z limitu ${isOwner ? 900 : 150} MB · wpisy: ${u.records} (${mb(u.recordsBytes)} MB)`, `Used space: <b>${mb(u.bytes)} MB</b> of photos (${u.files}) of the ${isOwner ? 900 : 150} MB limit · entries: ${u.records} (${mb(u.recordsBytes)} MB)`); }).catch(() => us.remove());
  bindPills(el);
  el.addEventListener('click', async (e) => {
    const navPill = e.target.closest('[data-pill="nav"]');
    if (navPill) { try { localStorage.setItem('dpd.nav', navPill.dataset.value); } catch { /* brak */ } rerender(); return; }
    const pill = e.target.closest('[data-pill="theme"], [data-pill="lang"]');
    if (pill) { await db.saveSettings({ ...M.settings(), [pill.dataset.pill]: pill.dataset.value }); if (pill.dataset.pill === 'lang') db.setUserLang(pill.dataset.value); ctx.rerender(); return; }
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action, i = t.dataset.i !== undefined ? Number(t.dataset.i) : null;
    const s = M.settings();
    if (a === 'strava') stravaImportModal(ctx);
    else if (a === 'habit-import') import('../habitimport.js').then((x) => x.habitImportModal(ctx));
    else if (a === 'habit-new') habitForm(null, ctx);
    else if (a === 'habit-edit') habitForm(i, ctx);
    else if (a === 'habit-up' || a === 'habit-down') {
      const habits = [...s.habits]; const j = a === 'habit-up' ? i - 1 : i + 1;
      [habits[i], habits[j]] = [habits[j], habits[i]];
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (a === 'tab-up' || a === 'tab-down') {
      const order = M.tabOrder(s); const j = a === 'tab-up' ? i - 1 : i + 1;
      [order[i], order[j]] = [order[j], order[i]];
      await db.saveSettings({ ...s, order }); ctx.rerender();
    } else if (a === 'sync') { db.syncNow().then(() => ctx.rerender()); toast(L('Synchronizuję…', 'Syncing…')); }
    else if (a === 'logout') {
      if (!confirm(L('Wylogować? Dane zostaną usunięte z tego urządzenia (są bezpieczne w chmurze i wrócą po zalogowaniu).', 'Sign out? Your data will be removed from this device (it’s safe in the cloud and comes back when you sign in).'))) return;
      try { await db.signOut(); }
      catch (err) {
        if (err.message !== 'unsynced') { toast(err.message, 5000); return; }
        if (!confirm(L(`${db.unsyncedCount()} zmian nie udało się wysłać (brak internetu?). Wylogować mimo to i je stracić?`, `${db.unsyncedCount()} changes could not be uploaded (offline?). Sign out anyway and lose them?`))) return;
        await db.signOut(true);
      }
      location.reload();
    } else if (a === 'tpl-publish') {
      if (!confirm(L('Opublikować obecny układ jako start dla nowych osób?', 'Publish your current setup as the start for new people?'))) return;
      try { await db.publishTemplate(s); toast(L('Opublikowano układ startowy', 'Starting setup published')); ctx.rerender(); }
      catch (err) { toast(/app_defaults|relation|schema cache/i.test(err.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql (sekcja 4).', 'First run the SQL from supabase/schema.sql (section 4) in Supabase.') : err.message, 7000); }
    }
    else if (a === 'sb-reset') { localStorage.removeItem('dpd.sbUrl'); localStorage.removeItem('dpd.sbKey'); location.reload(); }
    else if (a === 'forgot') {
      const m = openModal(`<h2>${L('Reset hasła', 'Reset password')}</h2><form class="form">
        <p class="muted small">${L('Wyślę na ten adres link do ustawienia nowego hasła.', 'I’ll send a link to set a new password to this address.')}</p>
        <label>E-mail<input name="email" type="email" required value="${esc(el.querySelector('[data-form="login"] [name=email]')?.value || '')}" placeholder="${L('ty@przyklad.pl', 'you@example.com')}"></label>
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
        toast(res.session ? L('Konto założone, zalogowano', 'Account created, signed in') : L('Sprawdź skrzynkę i potwierdź e-mail, potem się zaloguj', 'Check your inbox, confirm the e-mail, then sign in'), 5000);
      } catch (err) { toast(authMsg(err), 6000); }
    } else if (a === 'export') {
      const blob = new Blob([db.exportJSON()], { type: 'application/json' });
      const aEl = document.createElement('a');
      aEl.href = URL.createObjectURL(blob); aEl.download = `day-by-day-${today()}.json`; aEl.click();
      setTimeout(() => URL.revokeObjectURL(aEl.href), 2000);
      try { localStorage.setItem('dpd.lastExport', today()); } catch { /* brak */ }
      ctx.rerender();
    } else if (a === 'rem-perm') {
      if ('Notification' in window) await Notification.requestPermission();
      setupReminderSync(true); ctx.rerender();
    } else if (a === 'hist-restore') {
      const r = db.get(el.querySelector('[data-hist]').value);
      if (r && confirm(L('Przywrócić ustawienia z tego dnia? Obecne trafią do historii.', 'Restore settings from that day? The current ones go to the history.'))) {
        const { savedAt, ...data } = r.data;
        await db.saveSettings(data); toast(L('Przywrócono ustawienia', 'Settings restored')); ctx.rerender();
      }
    } else if (a === 'install') {
      if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; ctx.rerender(); }); }
    } else if (a === 'copy-url') {
      navigator.clipboard?.writeText(appUrl()).then(() => toast(L('Skopiowano adres', 'Address copied')), () => {});
    }
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.goal) {
      const s = M.settings();
      await db.saveSettings({ ...s, goals: { ...(s.goals || {}), [t.dataset.goal]: num(t.value) || null } }); toast(L('Zapisano cel', 'Goal saved')); return;
    }
    if (t.dataset.action === 'rem-on' || t.dataset.action === 'rem-time') {
      const s = M.settings(); const box = el.querySelector('[data-action="rem-on"]');
      const reminder = { on: box.checked, time: el.querySelector('[data-action="rem-time"]').value || '21:00' };
      await db.saveSettings({ ...s, reminder });
      if (reminder.on && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
      setupReminderSync(reminder.on);
      ctx.rerender(); return;
    }
    if (t.dataset.action === 'auto-backup') {
      try { localStorage.setItem('dpd.autoBackup', t.checked ? '1' : '0'); } catch { /* brak */ }
      toast(t.checked ? L('Kopia będzie pobierana co tydzień', 'A backup will download weekly') : L('Wyłączono', 'Turned off')); return;
    }
    if (t.dataset.action === 'tab-name') {
      const s = M.settings();
      await db.saveSettings({ ...s, names: { ...(s.names || {}), [t.dataset.key]: t.value.trim() } });
      toast(L('Zapisano nazwę', 'Name saved')); ctx.rerender();
    } else if (t.dataset.action === 'module') {
      const s = M.settings();
      await db.saveSettings({ ...s, modules: { ...s.modules, [t.dataset.key]: t.checked } }); ctx.rerender();
    } else if (t.dataset.action === 'habit-active') {
      const s = M.settings(); const habits = [...s.habits];
      habits[Number(t.dataset.i)] = { ...habits[Number(t.dataset.i)], active: t.checked };
      await db.saveSettings({ ...s, habits }); ctx.rerender();
    } else if (t.dataset.action === 'import' && t.files[0]) {
      try { const n = await db.importJSON(await t.files[0].text()); toast(L(`Wczytano ${n} ${plural(n, 'wpis', 'wpisy', 'wpisów')}`, `Restored ${n} entries`)); ctx.rerender(); }
      catch (err) { toast(err.message, 4000); }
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
