// Widok „Ustawienia”: działy z listą po lewej (komputer) albo listą na całą stronę i podstronami (telefon).
// Dział jest w adresie: #/ustawienia?s=nawyki. Sam #/ustawienia: na telefonie lista, na komputerze pierwszy dział.

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills } from '../ui.js';
import { esc, num, today, weekStart } from '../util.js';
import { L, getLang, APP_NAME, plural, locale } from '../i18n.js';
import { SUPABASE_URL } from '../config.js';
import { isOwner } from '../owner.js';
import { rerender, navMode, routeIcon } from '../app.js';
import { GOALS, setupReminderSync } from '../extras.js';
import { lastDataDate, stravaFresh } from '../imports.js';
import * as NA from '../native.js';
import { phoneAppHtml, apkHtml, hasApk, inApk, installed, isIOS, onInstallReady, promptInstall, copyAppUrl, startHidden, resetStart, markNew, here } from '../start.js';
import { NEWS } from '../news.js';
import { reportHtml, bindReport } from '../report.js';
import { updateReady, updateBtn, updateNote, versionName } from '../update.js';
import { findPlace, setPlace, setWeatherMode, placeName, placeSource } from '../weather.js';

// Wiersz ustawienia: nazwa i opis po lewej, przełącznik albo pole po prawej
const setRow = (title, desc, control, tag = 'div') => `<${tag} class="set-row"><span class="set-txt"><b>${title}</b>${desc ? `<small>${desc}</small>` : ''}</span>${control}</${tag}>`;
const sw = (action, on, attrs = '') => `<span class="switch"><input type="checkbox" data-action="${action}" ${on ? 'checked' : ''} ${attrs}><span></span></span>`;
const switchRow = (title, desc, action, on) => setRow(title, desc, sw(action, on), 'label');

let lastEmail = ''; // po założeniu konta wpisany adres czeka w formularzu logowania
function syncCard(p) {
  const s = db.sync;
  const h = `<h3>${L('Synchronizacja', 'Sync')}</h3>`;
  if (!db.hasRemoteConfig()) {
    return `<section class="card">${h}
      <p>${L(`Teraz dane są zapisane <b>tylko ${here().pl}</b>. Żeby mieć je na telefonie i komputerze naraz, podłącz darmowy projekt Supabase.`, `Your data is stored <b>only ${here().en}</b> right now. To use it on your phone and computer, connect a free Supabase project.`)}</p>
      <form class="form" data-form="sbcfg">
        <label>${L('Adres projektu (Project URL)', 'Project URL')}<input name="url" type="url" inputmode="url" placeholder="https://xxxx.supabase.co" required></label>
        <label>${L('Klucz anon / publishable', 'Anon / publishable key')}<input name="key" placeholder="sb_publishable_…" required></label>
        <div class="form-actions"><button class="btn">${L('Połącz', 'Connect')}</button></div>
      </form></section>`;
  }
  if (!s.user) {
    const login = p.tryb === 'login';
    return `<section class="card acc-card">
      <div class="seg block acc-seg"><a href="#/ustawienia?s=konto" class="${login ? '' : 'on'}"${login ? '' : ' aria-current="true"'}>${L('Załóż konto', 'Create account')}</a><a href="#/ustawienia?s=konto&tryb=login" class="${login ? 'on' : ''}"${login ? ' aria-current="true"' : ''}>${L('Zaloguj się', 'Sign in')}</a></div>
      <p class="muted">${login ? L('Twoje dane pojawią się tu same.', 'Your data will show up here by itself.') : L('Z kontem masz to samo na telefonie i komputerze, a po zmianie telefonu nic nie zginie.', 'With an account you have the same things on your phone and computer, and nothing gets lost when you change phones.')}</p>
      <form class="form" data-form="${login ? 'login' : 'signup'}">
        <label>${L('E-mail', 'Email')}<input name="email" type="email" autocomplete="username" value="${esc(lastEmail)}" placeholder="${L('ty@przyklad.pl', 'you@example.com')}" required></label>
        <label>${L('Hasło', 'Password')}<input name="password" type="password" autocomplete="${login ? 'current-password' : 'new-password'}" minlength="6" placeholder="${L('min. 6 znaków', 'at least 6 characters')}" required></label>
        <button class="btn acc-go">${login ? L('Zaloguj się', 'Sign in') : L('Załóż konto', 'Create account')}</button>
      </form>
      ${login ? `<button class="link-btn muted small" data-action="forgot">${L('Nie pamiętasz hasła?', 'Forgot your password?')}</button>` : `<p class="muted small acc-note">${L(`Bez konta wszystko zapisuje się tylko ${here().pl}.`, `Without an account everything is saved only ${here().en}.`)}</p>`}
      ${SUPABASE_URL && !localStorage.getItem('dpd.sbUrl') ? '' : `<button class="link-btn muted small" data-action="sb-reset">${L('Zmień projekt Supabase', 'Change Supabase project')}</button>`}</section>`;
  }
  const status = {
    ok: L('Wszystko zsynchronizowane', 'Everything is synced'), syncing: L('Synchronizacja…', 'Syncing…'), error: L('Błąd: ', 'Error: ') + (s.error || ''),
    offline: L('Brak internetu – synchronizacja później', 'Offline – will sync later'), idle: L('Połączono', 'Connected'),
  }[s.status] || L('Połączono', 'Connected');
  return `<section class="card">
    ${setRow(esc(s.user.email), `${esc(status)}${s.lastSync ? ` · ${L('ostatnio', 'last')} ${new Date(s.lastSync).toLocaleTimeString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}` : ''}${s.pending ? ` · ${L('plików w kolejce', 'files queued')}: ${s.pending}` : ''}`, `<button class="btn sm" data-action="sync">${icon('sync', 16)} ${L('Synchronizuj', 'Sync now')}</button>`)}
    ${setRow(L('Zajęte miejsce', 'Used space'), `<span data-usage>${L('Obliczanie…', 'Counting…')}</span>`, '')}
    ${setRow(L('Hasło', 'Password'), '', `<button class="btn ghost sm" data-action="newpass">${L('Zmień', 'Change')}</button>`)}
    ${setRow(L('Wylogowanie', 'Sign out'), L('Wpisy znikną z tego urządzenia, ale zostaną w chmurze.', 'Your entries will be removed from this device but stay in the cloud.'), `<button class="btn ghost sm" data-action="logout">${L('Wyloguj', 'Sign out')}</button>`)}
  </section>`;
}

const TAB_DESC = () => ({ dzis: L('podsumowanie dnia, szybkie odhaczanie', 'day summary, quick check-off'), nawyki: L('siatka miesiąca, mapa roku, statystyki', 'month grid, year map, stats') });

// Kolejność i nazwy są potrzebne rzadko, więc strzałki i pola nazw pokazuje dopiero „Kolejność” ('tabs' | 'habits')
let arranging = '';
const arrangeBtn = (what, label) => `<button class="btn ${arranging === what ? '' : 'ghost'} sm" data-action="arrange" data-what="${what}" aria-pressed="${arranging === what}">${arranging === what ? L('Gotowe', 'Done') : label}</button>`;
const arrows = (a, i, up, down, name) => `<button class="icon-btn sm" data-action="${a}-up" data-i="${i}" ${up ? '' : 'disabled'} aria-label="${esc(`${L('W górę', 'Up')}: ${name}`)}"><span class="ar-up">${icon('left', 16)}</span></button>
        <button class="icon-btn sm" data-action="${a}-down" data-i="${i}" ${down ? '' : 'disabled'} aria-label="${esc(`${L('W dół', 'Down')}: ${name}`)}"><span class="ar-down">${icon('left', 16)}</span></button>`;

// Bieganie i Rower to podzakładki „Aktywności” – w ustawieniach jedna pozycja, przełącznik działa na wszystkie trzy
const tabsOrder = (s) => M.groupedTabOrder(s).filter((k) => k !== 'bieganie' && k !== 'rower' && k !== 'cialo' && (k !== 'cele' || s.plan) && (k !== 'zadania' || s.modules.kalendarz === false));
const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
const tabOff = (k, s) => (k === 'aktywnosci' ? ['bieganie', 'rower', 'aktywnosci', 'cialo'].every((x) => s.modules[x] === false) : !!M.MODULES[k] && s.modules[k] === false);
function modulesCard() {
  const s = M.settings(), order = tabsOrder(s), edit = arranging === 'tabs';
  const desc = { ...TAB_DESC(), aktywnosci: L('bieganie, rower, inne sporty i waga', 'running, cycling, other sports and weight') };
  const groups = [];
  order.forEach((k, i) => { const g = M.navGroupOf(k); if (!groups.length || groups[groups.length - 1].g !== g) groups.push({ g, items: [] }); groups[groups.length - 1].items.push([k, i]); });
  const li = ([k, i], j, items) => {
    const m = M.MODULES[k], off = tabOff(k, s), name = M.tabName(k, s), custom = M.customName(k, s);
    if (edit) return `<li class="${off ? 'off' : ''}"><span class="set-ic">${icon(routeIcon(k), 18)}</span>
      <input class="name-input" data-action="tab-name" data-key="${k}" value="${esc(custom)}" placeholder="${esc(M.TABS[k])}" aria-label="${esc(M.TABS[k])}" maxlength="24">
      <span class="he-actions">${custom ? `<button type="button" class="icon-btn sm" data-action="tab-name-reset" data-key="${k}" title="${esc(L(`Przywróć nazwę ${M.TABS[k]}`, `Restore the name ${M.TABS[k]}`))}" aria-label="${esc(L(`Przywróć nazwę ${M.TABS[k]}`, `Restore the name ${M.TABS[k]}`))}">${icon('undo', 16)}</button>` : ''}
        ${arrows('tab', i, j > 0, j < items.length - 1, name)}</span></li>`;
    const body = `<span class="set-ic">${icon(routeIcon(k), 18)}</span><span class="set-txt"><b>${esc(name)}</b><small>${(m && lastEntry(k)) || esc(cap(desc[k] || (m ? m.desc : '')))}</small></span>`;
    return m ? `<li class="${off ? 'off' : ''}"><label>${body}${sw('module', !off, `data-key="${k}" aria-label="${esc(name)}"`)}</label></li>` : `<li><div>${body}<small class="muted">${L('zawsze', 'always on')}</small></div></li>`;
  };
  return `<div class="set-bar"><p class="muted small">${edit ? L('Puste pole to nazwa domyślna.', 'An empty field means the default name.') : L('Gdy wyłączysz zakładkę, zniknie z menu, ale wpisy zostaną.', 'When you turn a tab off, it leaves the menu but its entries stay.')}</p>${arrangeBtn('tabs', L('Nazwy i kolejność', 'Names and order'))}</div>
    ${groups.map((g) => `<section class="card"><h3>${esc(M.NAV_GROUPS()[g.g].label)}</h3><ul class="set-list">${g.items.map(li).join('')}</ul></section>`).join('')}`;
}

// „Ostatni wpis: …” zamiast opisu modułu, gdy są już wpisy – widać, czego się nie używa (najnowsza zmiana w rekordach tego modułu)
const MOD_KINDS = { bieganie: ['run'], rower: ['ride'], aktywnosci: ['act'], cialo: ['body', 'bodypic'], magia: ['magic', 'trick'], kuchnia: ['meal', 'recipe'], zadania: ['task'], zakupy: ['shop'], notatki: ['note'], ludzie: ['person'], kalendarz: ['event'], jezyk: ['lang', 'word'], geo: ['geo', 'cache'], podroze: ['place', 'country'], finanse: ['tx', 'sub', 'asset'], muzyka: ['music'], sekunda: ['frame'], szafa: ['cloth', 'outfit', 'wear'] };
let lastCache = null;
function lastEntry(k) {
  if (!MOD_KINDS[k]) return '';
  if (!lastCache) { lastCache = {}; for (const r of db.allRecords()) { if (r.deleted) continue; const kind = r.kind || r.id.split(':')[0]; const u = r.updated_at ? new Date(r.updated_at) : null, at = u && !Number.isNaN(u.getTime()) ? u.toISOString().slice(0, 10) : r.date || ''; if (at && (!lastCache[kind] || at > lastCache[kind])) lastCache[kind] = at; } setTimeout(() => { lastCache = null; }, 2000); }
  const at = MOD_KINDS[k].map((x) => lastCache[x]).filter(Boolean).sort().pop();
  if (!at) return '';
  const d = Math.max(0, Math.round((new Date(today()) - new Date(at)) / 864e5));
  return `<span class="le${d > 60 ? ' old' : ''}">${L('Ostatni wpis', 'Last entry')}: ${d === 0 ? L('dziś', 'today') : d === 1 ? L('wczoraj', 'yesterday') : L(`${d} dni temu`, `${d} days ago`)}</span>`;
}

function habitsCard() {
  const s0 = M.settings(), hs = s0.habits, edit = arranging === 'habits';
  return `<section class="card"><div class="card-head"><h3>${L('Lista nawyków', 'Your habits')}</h3><span class="head-btns">${hs.length > 1 ? arrangeBtn('habits', L('Kolejność', 'Order')) : ''}${edit ? '' : `<button class="btn sm" data-action="habit-new">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button>`}</span></div>
    <ul class="set-list">${hs.map((h, i) => {
    const info = `${esc(M.TYPES[h.type])}${h.type === 'auto' ? ' · ' + esc(M.SOURCES[h.source] || '') : ''}${h.goal ? ' · ' + (h.type === 'limit' ? L('limit ', 'limit ') : L('cel ', 'goal ')) + String(h.goal).replace('.', L(',', '.')) + ' ' + esc(h.unit || '') : ''}${h.perWeek ? ` · ${h.perWeek}×/${L('tydz.', 'wk')}` : ''}${!M.moduleOn(M.habitModule(h), s0) ? ' · ' + L('zakładka wyłączona', 'tab off') : ''}`;
    const body = `<span class="dot" style="--c:${h.color}"></span><span class="set-txt"><b>${esc(h.name)}</b><small>${info}</small></span>`;
    return edit ? `<li class="${h.active ? '' : 'off'}">${body}<span class="he-actions">${arrows('habit', i, i > 0, i < hs.length - 1, h.name)}</span></li>`
      : `<li class="${h.active ? '' : 'off'}"><button type="button" class="set-open" data-action="habit-edit" data-i="${i}" aria-label="${esc(`${L('Edytuj', 'Edit')}: ${h.name}`)}">${body}</button><label class="set-sw">${sw('habit-active', h.active, `data-i="${i}" aria-label="${esc(h.name)}"`)}</label></li>`;
  }).join('')}</ul>
    <p class="muted small">${L('Dotknij nawyku, żeby zmienić cel, typ albo kolor. Po wyłączeniu zniknie z listy, ale historia zostanie.', 'Tap a habit to change its goal, type or colour. Turn it off and it leaves the list, but its history stays.')} <button type="button" class="link-btn" data-action="habit-import">${L('Wczytaj z pliku CSV', 'Import from CSV')}</button></p></section>`;
}

const FLAGS = {
  en: '<svg class="flag" viewBox="0 0 60 30" aria-hidden="true"><clipPath id="fl-t"><path d="M30,15h30v15zv15h-30zh-30v-15zv-15h30z"/></clipPath><path d="M0,0v30h60v-30z" fill="#012169"/><path d="M0,0L60,30M60,0L0,30" stroke="#fff" stroke-width="6"/><path d="M0,0L60,30M60,0L0,30" clip-path="url(#fl-t)" stroke="#C8102E" stroke-width="4"/><path d="M30,0v30M0,15h60" stroke="#fff" stroke-width="10"/><path d="M30,0v30M0,15h60" stroke="#C8102E" stroke-width="6"/></svg>',
  pl: '<svg class="flag" viewBox="0 0 16 10" aria-hidden="true"><rect width="16" height="5" fill="#fff"/><rect y="5" width="16" height="5" fill="#dc143c"/></svg>',
};
const langPills = (v) => `<div class="pills"><input type="hidden" name="lang" value="${v}">${[['en', 'English'], ['pl', 'Polski']].map(([k, l]) => `<button type="button" class="pill${v === k ? ' on' : ''}" data-pill="lang" data-value="${k}">${FLAGS[k]} ${l}</button>`).join('')}</div>`;

// ---------- O aplikacji + instalacja na telefonie (instrukcja wspólna z kartą „Zacznij”, js/start.js) ----------
onInstallReady(() => { if (location.hash.startsWith('#/ustawienia')) rerender(); });
function apkCard() {
  const v = versionName(), nw = updateReady();
  return `<section class="card" id="wersja">${setRow(nw ? L('Jest nowa wersja aplikacji', 'A new app version is out') : L('Wersja aplikacji', 'App version'), nw ? `${L('Masz', 'You have')} ${esc(v)}. ${esc(updateNote())}` : L('Masz najnowszą.', 'You have the latest.'), nw ? updateBtn() : `<b>${esc(v)}</b>`)}
    <p class="muted small">${L('Zakładki i ustawienia odświeżają się same. Aktualizacji wymagają tylko widżety, limity i powiadomienia.', 'Tabs and settings refresh by themselves. Only widgets, limits and notifications need an update.')}</p>
    <p class="muted small">${L('Kalendarz Google podłącz raz w Chrome, na tym samym koncie. Dyktować możesz z widżetu Zakupy, a w pozostałych miejscach w Chrome.', 'Connect Google Calendar once in Chrome, with the same account. You can dictate from the Shopping widget, elsewhere only in Chrome.')}</p></section>`;
}
function appCard(p = {}) {
  const n = db.allRecords().filter((r) => !r.deleted && !/^settings/.test(r.kind || r.id)).length; // bez rekordu ustawień
  const again = !db.sync.user && startHidden() ? setRow(L('Karta „Zacznij tutaj”', '“Start here” card'), L('Szybkie ustawienie zakładek i nawyków na Dziś.', 'Quick setup of tabs and habits on Today.'), `<button class="btn sm ghost" data-action="start-again">${L('Pokaż', 'Show')}</button>`) : '';
  return `<section class="card about">
    <p>${L(`„${APP_NAME()}” to prywatny dziennik: nawyki, sport, finanse, przepisy i wspomnienia. Działa też bez internetu.`, `“${APP_NAME()}” is a private log of your habits, sport, finances, recipes and memories. It works without internet too.`)}</p>
    ${setRow(L('Twoje wpisy', 'Your entries'), '', `<b>${n}</b>`)}${again}</section>
    ${inApk() ? apkCard() : `<section class="card"><h3>${L('Aplikacja na telefonie', 'App on your phone')}</h3>${phoneAppHtml()}</section>`}
    <section class="card"><details class="settings-hist news"${p.nowe ? ' open' : ''}><summary>${L('Co nowego', 'What’s new')}<span class="muted">${fmtDateShort(NEWS[0].d)}</span></summary>${NEWS.map((x) => `<h4>${fmtDateShort(x.d)}</h4><ul>${L(x.pl, x.en).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`).join('')}</details></section>`;
}

// Poprzednie wersje ustawień (nazwy, kolejność zakładek, nawyki, limity) – zapisywane automatycznie raz dziennie
function settingsHistoryHtml() {
  const h = db.settingsHistory();
  if (!h.length) return '';
  return `<details class="settings-hist"><summary class="small"><b>${L('Poprzednie wersje ustawień', 'Previous settings versions')}</b> <span class="muted">(${h.length})</span></summary>
    <p class="muted small">${L('Możesz wrócić do wcześniejszych nawyków, zakładek, celów i limitów. Wpisy się nie zmienią.', 'You can go back to your earlier habits, tabs, goals and limits. Your entries won’t change.')}</p>
    <div class="form-actions left"><select data-hist aria-label="${L('Wersja ustawień', 'Settings version')}">${h.map((r) => `<option value="${r.id}">${fmtDateShort(r.id.slice(12))} · ${(r.data.habits || []).length} ${plural((r.data.habits || []).length, 'nawyk', 'nawyki', 'nawyków', ['habit', 'habits'])}</option>`).join('')}</select>
    <button class="btn ghost sm" data-action="hist-restore">${L('Przywróć', 'Restore')}</button></div></details>`;
}

// Przypomnienia. W wersji na Androida wysyła je telefon, więc działają też przy zamkniętej aplikacji.
function remindersCard() {
  const r = M.settings().reminder || {}, nat = NA.native();
  const notif = 'Notification' in window ? Notification.permission : 'unsupported';
  const ios = !nat && isIOS(); // Safari nie budzi aplikacji w tle, więc zgoda na powiadomienia nic by nie dała
  const warn = !nat && !ios && (r.on || r.tasks) && notif === 'default';
  // zielona dopiero wtedy, gdy telefon pozwala i jest co wysłać
  const any = r.on || (r.tasks && M.moduleOn('zadania')) || (r.events && M.moduleOn('kalendarz')) || r.week, ok = NA.state.notify;
  const [dot, txt] = !ok ? ['old', L('Wyłączone w telefonie, więc przypomnienia nie przyjdą.', 'Turned off on this phone, so reminders won’t arrive.')]
    : any ? ['ok', L('Włączone, przypomnienia będą przychodzić.', 'On, your reminders will arrive.')]
      : ['', L('Telefon na nie pozwala. Włącz poniżej, o czym przypominać.', 'Your phone allows them. Choose below what to be reminded about.')];
  const btn = !ok ? `<button class="btn sm" data-action="nat-notify">${L('Włącz', 'Turn on')}</button>` : NA.state.version >= 8 ? `<button class="btn ghost sm" data-action="nat-notify">${L('Zmień', 'Change')}</button>` : '';
  const allow = nat && ok !== null ? `<section class="card ag-set"><div class="set-row"><span class="src-dot ${dot}"></span><span class="set-txt"><b>${L('Powiadomienia z aplikacji', 'App notifications')}</b><small>${txt}</small></span>${btn}</div></section>` : '';
  return `${allow}${warn ? `<section class="card set-warn"><p>${L('Masz wyłączone powiadomienia, więc przypomnienia nie przyjdą.', 'Your notifications are off, so reminders won’t arrive.')}</p><button class="btn sm" data-action="rem-perm">${L('Zezwól', 'Allow')}</button></section>` : ''}
  <section class="card">
    ${switchRow(L('Nieodhaczone nawyki', 'Unticked habits'), L('Wieczorem, jeśli coś zostało na dziś.', 'In the evening, if anything is left for today.'), 'rem-on', r.on)}
    ${setRow(L('Godzina', 'Time'), '', `<input type="time" class="time-sm" data-action="rem-time" value="${esc(r.time || '21:00')}" ${r.on ? '' : 'disabled'} aria-label="${L('Godzina przypomnienia', 'Reminder time')}">`)}
    ${M.moduleOn('zadania') ? switchRow(L('Zadania na dziś i zaległe', 'Today’s and overdue tasks'), L('Rano, po 8:00.', 'In the morning, after 8:00.'), 'rem-tasks', r.tasks) : ''}
    ${nat && M.moduleOn('kalendarz') ? switchRow(L('Wydarzenia', 'Events'), L('Pół godziny wcześniej. O wydarzeniach z Kalendarza Google przypomina sam Google.', 'Half an hour before. Google itself reminds you about Google Calendar events.'), 'rem-events', r.events) : ''}
    ${nat ? switchRow(L('Podsumowanie tygodnia', 'Weekly wrap-up'), L('W niedzielę o 19:00.', 'On Sunday at 19:00.'), 'rem-week', r.week) : ''}
  </section>
  <p class="muted small set-foot">${nat ? L('Przychodzą też przy zamkniętej aplikacji, czasem kilka minut później.', 'They arrive even when the app is closed, sometimes a few minutes late.') : ios ? L('Na iPhonie powiadomienia nie przychodzą. Przypomnienie zobaczysz jako baner na „Dziś”, gdy otworzysz aplikację.', 'Notifications don’t arrive on iPhone. You’ll see the reminder as a banner on Today when you open the app.') : `${L('W przeglądarce przypomnienie to baner na „Dziś”. W aplikacji zainstalowanej z Chrome przychodzi też powiadomienie, nawet kilka godzin później.', 'In the browser a reminder is a banner on “Today”. In the app installed from Chrome you also get a notification, up to a few hours late.')}${notif === 'denied' ? ` ${L('Powiadomienia są zablokowane w przeglądarce.', 'Notifications are blocked in the browser.')}` : ''}`}</p>`;
}

// Limity czasu: same limity ustawia się na ekranie w aplikacji na Androida (LimitsActivity)
const hasPhoneHabit = () => M.activeHabits().some((h) => h.id === 'telefon');
function limitsCard() {
  if (!inApk()) {
    return `<section class="card"><p>${L('Ustawiasz na przykład 5 minut Instagrama dziennie, a gdy się skończą, ekran się zasłania. Potrzebujesz do tego aplikacji na Androida, bo przeglądarka nie widzi innych aplikacji.', 'Set, say, 5 minutes of Instagram a day, and once they’re up the app gets covered. You need the Android app for this, because a browser can’t see other apps.')}</p>${hasApk() ? `<a class="btn sm" href="#/ustawienia?s=android">${L('Aplikacja na Androida', 'Android app')}</a>` : `<p class="muted small">${L('Na iPhonie podobnie działa wbudowany Czas przed ekranem.', 'On iPhone the built-in Screen Time does something similar.')}</p>`}</section>`;
  }
  const n = NA.state.limits;
  return `<section class="card">
    ${setRow(L('Limity na aplikacje', 'App limits'), n > 0 ? L(`${n} ${plural(n, 'ustawiony limit', 'ustawione limity', 'ustawionych limitów')}`, `${n} ${n === 1 ? 'limit' : 'limits'} set`) : L('Na przykład 5 minut Instagrama dziennie.', 'For example 5 minutes of Instagram a day.'), `<a class="btn sm" href="daybyday://limits">${n > 0 ? L('Otwórz', 'Open') : L('Ustaw', 'Set up')}</a>`)}
    ${hasPhoneHabit() ? switchRow(L('Czas ekranowy do nawyku', 'Screen time to the habit'), L('Zapisuje się sam z tego telefonu, ale nie nadpisze tego, co wpiszesz ręcznie.', 'It fills in from this phone, but never overwrites what you typed in.'), 'nat-screen', NA.screenOn()) : ''}
    ${NA.screenOn() && NA.state.usage === false ? setRow(L('Dostęp do użycia', 'Usage access'), L('Bez tej zgody telefon nie poda czasu.', 'Without it the phone can’t share the time.'), `<button class="btn ghost sm" data-action="nat-usage">${L('Włącz', 'Turn on')}</button>`) : ''}
  </section>`;
}
// Health Connect: na wierzchu stan, reszta zwinięta. Zgoda to jeszcze nie treningi: te musi wysłać np. Strava.
function healthCard() {
  if (!NA.native() || !NA.state.health || !(M.moduleOn('bieganie') || M.moduleOn('rower'))) return '';
  const on = NA.runsOn(), ok = NA.state.healthOk, got = NA.runsInfo();
  const [dot, txt] = !on ? ['', L('Niepołączony. Dodaje biegi i jazdy zapisane w telefonie, na przykład ze Stravy.', 'Not connected. It adds runs and rides saved on the phone, for example from Strava.')]
    : ok === false ? ['old', L('Brakuje zgody na odczyt treningów.', 'It needs permission to read your workouts.')]
      : got && !got.n && got.skipped?.length ? ['old', L('Połączone, ale tych treningów nie da się dodać samych.', 'Connected, but these workouts can’t be added automatically.')]
      : got?.error ? ['old', L('Telefon nie oddał treningów. Sprawdź jeszcze raz za chwilę.', 'The phone didn’t share the workouts. Check again in a moment.')]
      : got?.n ? ['ok', L(`Połączony. Ostatni trening w telefonie: ${fmtDateShort(got.last)}.`, `Connected. Latest workout on the phone: ${fmtDateShort(got.last)}.`)]
        : ok && got ? ['old', L('Zgoda jest, ale w Health Connect nie ma biegu ani jazdy z dystansem z ostatnich 30 dni.', 'Permission is on, but Health Connect has no run or ride with a distance from the last 30 days.')]
          : ['', L('Czekam na dane z telefonu.', 'Waiting for data from the phone.')];
  const btn = !on ? L('Połącz', 'Connect') : ok === false ? L('Zezwól', 'Allow') : '';
  // trening jest w telefonie, ale nie da się go dodać: mówimy który i dlaczego
  const bad = (got?.skipped || []).map((x) => ({ ...x, d: new Date(x.at).toLocaleDateString(L('pl-PL', 'en-GB'), { day: 'numeric', month: 'short' }) }));
  const why = bad.length ? `<ul class="hc-skip">${bad.map((x) => `<li>${esc(x.why === 'km' ? L(`${x.d}, ${x.app}: trening bez dystansu, dopisz go ręcznie.`, `${x.d}, ${x.app}: a workout without distance, add it by hand.`) : L(`${x.d}, ${x.app}: to nie bieg ani rower, więc go pominęliśmy.`, `${x.d}, ${x.app}: not a run or a ride, so we skipped it.`))}</li>`).join('')}</ul>` : '';
  const checked = got?.at ? L(`Sprawdzone ${new Date(got.at).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}. `, `Checked at ${new Date(got.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}. `) : '';
  return `<section class="card ag-set">
    <div class="set-row"><span class="src-dot ${dot}"></span><span class="set-txt"><b>Health Connect</b><small>${txt}</small></span>${btn ? `<button type="button" class="btn sm" data-action="nat-health-ask">${btn}</button>` : ''}</div>
    ${on && ok ? `${setRow(L('Brakuje biegu?', 'Missing a run?'), checked + L('Otwórz Stravę, pociągnij jej stronę główną w dół i wróć tutaj. Strava często wysyła bieg dopiero wtedy.', 'Open Strava, pull down to refresh its home feed, then come back here. Strava often sends the run only then.'), `<button type="button" class="btn ghost sm" data-action="nat-health-ask">${L('Sprawdź', 'Check')}</button>`)}${why}` : ''}
    ${on ? `<details class="settings-hist ag-more"${ok && got && !got.n && !got.skipped?.length ? ' open' : ''}><summary>${L('Jak połączyć Stravę', 'How to connect Strava')}</summary>
      <ol class="hc-steps"><li>${L('W aplikacji Strava otwórz kartę „Ty” i dotknij koła zębatego.', 'In the Strava app, open the “You” tab and tap the gear icon.')}</li><li>${L('Wejdź w „Zarządzaj aplikacjami i urządzeniami”.', 'Go to “Manage Apps and Devices”.')}</li><li>${L('Wybierz „Health Connect” i zezwól na zapis.', 'Choose “Health Connect” and allow writing.')}</li></ol></details>
    <details class="settings-hist ag-more"><summary>${L('Zarządzaj połączeniem', 'Manage connection')}</summary>
      ${ok ? setRow(L('Zgody w telefonie', 'Phone permissions'), L('Day by day tylko odczytuje ćwiczenia i dystans.', 'Day by day only reads exercise and distance.'), `<button type="button" class="btn ghost sm" data-action="nat-health">${L('Otwórz', 'Open')}</button>`) : ''}
      ${setRow(L('Odłącz Health Connect', 'Disconnect Health Connect'), L('Nowe treningi przestaną się dodawać, a dodane zostaną.', 'New workouts stop being added, the ones you have stay.'), `<button type="button" class="btn ghost sm" data-action="nat-health-off">${L('Odłącz', 'Disconnect')}</button>`)}</details>` : ''}
  </section>`;
}

// Cele roczne – wszystkie opcjonalne; puste pole = brak celu
function goalsCard() {
  const goals = M.settings().goals || {};
  const defs = Object.entries(GOALS()).filter(([, g]) => M.moduleOn(g.mod));
  return `<section class="card" id="cele"><h3>${L('Cele roczne', 'Yearly goals')}</h3>
    <p class="muted small">${L('Wpisz tylko te, które chcesz śledzić. Postęp widać na Dziś.', 'Fill in only the ones you want to track. Progress shows on Today.')}</p>
    <div class="goal-inputs">${defs.map(([k, g]) => `<label>${esc(g.label)}<input inputmode="decimal" data-goal="${k}" value="${esc(goals[k] ?? '')}" placeholder="–"></label>`).join('')}</div></section>`;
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
    { name: 'Strava', mod: 'bieganie', icon: 'run', href: '#/bieganie', a: ago(stravaFresh()), max: 30 },
    { name: L('Kalendarz Google', 'Google Calendar'), mod: 'kalendarz', icon: 'calendar', href: '#/kalendarz', a: ago(gcal), max: 7, off: !['1', 'server'].includes(lsg('dpd.gcal.on')) },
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
  return `<section class="card sources"><h3>${L('Skąd przychodzą dane', 'Where data comes from')}</h3>
    <ul class="src-list">${rows.map((r) => `<li><a href="${r.href}"><span class="src-dot ${r.state}"></span><span class="src-name">${icon(r.icon, 15)} ${esc(r.name)}</span><span class="src-when ${r.state}">${esc(r.txt)}</span></a></li>`).join('')}</ul>
    ${rows.some((r) => r.state === 'old') ? `<p class="muted small">${L('Pomarańczowe: dawno nie było nowych danych.', 'Orange: no new data for a while.')}</p>` : ''}</section>`;
}

function backupCard() {
  let on = false, d = '7'; try { on = localStorage.getItem('dpd.autoBackup') === '1'; d = localStorage.getItem('dpd.autoBackupDays') === '1' ? '1' : '7'; } catch { /* brak */ }
  return `<section class="card bk-card">
    ${backupInfo()}
    <p class="muted small">${L('Plik ze wszystkimi wpisami, ale bez zdjęć. Warto go mieć na wszelki wypadek, nawet z kontem.', 'A file with all your entries, but without photos. Good to have just in case, even with an account.')}</p>
    <div class="form-actions left bk-main"><button class="btn sm" data-action="export">${icon('download', 16)} ${L('Pobierz', 'Download')}</button>
      <label class="btn ghost sm" tabindex="0" role="button" data-filebtn>${icon('upload', 16)} ${L('Wczytaj', 'Restore')}<input type="file" accept=".json,application/json" hidden data-action="import"></label></div>
  </section>
  <section class="card">
    ${switchRow(L('Automatyczna kopia', 'Automatic backup'), L('Zapisuje się na tym urządzeniu.', 'Saved on this device.'), 'auto-backup', on)}
    ${setRow(L('Jak często', 'How often'), '', `<select class="auto-bk-freq" data-action="auto-backup-freq" aria-label="${L('Jak często', 'How often')}" ${on ? '' : 'disabled'}><option value="7" ${d === '7' ? 'selected' : ''}>${L('co tydzień', 'every week')}</option><option value="1" ${d === '1' ? 'selected' : ''}>${L('codziennie', 'every day')}</option></select>`)}
    <div class="set-row" data-bkdir hidden></div>
  </section>
  ${settingsHistoryHtml() ? `<section class="card">${settingsHistoryHtml()}</section>` : ''}`;
}
function looksCard() {
  const s = M.settings();
  return `<section class="card">
    ${setRow(L('Motyw', 'Theme'), '', pills('theme', { auto: L('Jak system', 'System'), light: L('Jasny', 'Light'), dark: L('Ciemny', 'Dark') }, s.theme, { toggleable: false }))}
    ${setRow(L('Język', 'Language'), '', langPills(s.lang || 'en'))}
    ${setRow(L('Menu w telefonie', 'Phone menu'), '', pills('nav', { drawer: L('Z boku', 'Side'), bottom: L('Na dole', 'Bottom') }, navMode(), { toggleable: false }))}
    ${switchRow(L('Zdanie pod tytułem strony', 'Line under the page title'), L('Krótko mówi, do czego jest zakładka.', 'Says briefly what the tab is for.'), 'page-subs', s.pageSubs !== false)}
  </section>
  <section class="card">${weatherSetCard()}</section>`;
}

// ---------- Działy ----------
const SECTIONS = () => {
  const s = M.settings(), r = s.reminder || {}, act = s.habits.filter((h) => h.active).length, tabs = tabsOrder(s).filter((k) => !tabOff(k, s)).length;
  const rem = [r.on, r.tasks, NA.native() && r.events, NA.native() && r.week].filter(Boolean).length;
  let exp = null; try { exp = localStorage.getItem('dpd.lastExport'); } catch { /* brak */ }
  return [
    { k: 'konto', ic: 'users', label: L('Konto', 'Account'), sub: db.sync.user ? db.sync.user.email : L('Załóż konto albo zaloguj się', 'Create an account or sign in'), body: syncCard },
    ...(hasApk() ? [{ k: 'android', ic: 'phone', label: L('Aplikacja na Androida', 'Android app'), sub: L('Widżety i limity czasu', 'Widgets and time limits'), body: apkHtml }] : []),
    { k: 'zakladki', ic: 'grid', label: L('Zakładki', 'Tabs'), sub: L(`${tabs} ${plural(tabs, 'włączona', 'włączone', 'włączonych')}`, `${tabs} on`), body: modulesCard, sep: true },
    { k: 'nawyki', ic: 'check', label: L('Nawyki i cele', 'Habits and goals'), sub: L(`${act} ${plural(act, 'aktywny nawyk', 'aktywne nawyki', 'aktywnych nawyków')}`, `${act} active ${act === 1 ? 'habit' : 'habits'}`), body: () => habitsCard() + goalsCard() },
    { k: 'wyglad', ic: 'today', label: L('Wygląd i język', 'Appearance and language'), sub: L('Motyw, menu, pogoda', 'Theme, menu, weather'), body: looksCard },
    { k: 'powiadomienia', ic: 'bell', label: L('Powiadomienia', 'Notifications'), sub: rem ? L(`${rem} ${plural(rem, 'włączone', 'włączone', 'włączonych')}`, `${rem} on`) : L('Wyłączone', 'Off'), body: remindersCard, sep: true },
    { k: 'limity', ic: 'clock', label: L('Limity czasu', 'Time limits'), sub: inApk() ? L('Ile minut na którą aplikację', 'How many minutes for each app') : L('W wersji na Androida', 'In the Android version'), body: limitsCard },
    { k: 'polaczenia', ic: 'link', label: L('Połączenia', 'Connections'), sub: db.sync.user ? L('Strava, kalendarz, Claude', 'Strava, calendar, Claude') : L('Strava, kalendarz, muzyka', 'Strava, calendar, music'), body: () => healthCard() + sourcesCard() + agentCard(), sep: true },
    { k: 'kopia', ic: 'download', label: L('Kopia zapasowa', 'Backup'), sub: exp ? `${L('Ostatnia', 'Last')}: ${fmtDateShort(exp)}` : L('Jeszcze nie pobrana', 'Not downloaded yet'), body: backupCard },
    { k: 'o', ic: 'book', label: L('O aplikacji', 'About'), dot: updateReady(), sub: updateReady() ? L('Jest nowa wersja', 'New version available') : inApk() ? L(`Wersja ${versionName()}`, `Version ${versionName()}`) : installed() ? L('Zainstalowana', 'Installed') : L('Instalacja na telefonie', 'Install on your phone'), body: appCard },
    { k: 'problem', ic: 'alert', label: L('Zgłoś problem', 'Report a problem'), sub: L('Napisz, co nie działa', 'Tell us what isn’t working'), body: reportHtml, sep: true, cls: 'report' },
  ];
};
const ALIAS = { pogoda: 'wyglad', cele: 'nawyki' }; // linki do konkretnej karty w dziale

export function render(p = {}) {
  const all = SECTIONS(), key = ALIAS[p.s] || p.s, open = all.some((x) => x.k === key), cur = all.find((x) => x.k === key) || all[0];
  if ((arranging === 'tabs' && cur.k !== 'zakladki') || (arranging === 'habits' && cur.k !== 'nawyki')) arranging = '';
  return `<header class="page-head set-head${open ? ' in' : ''}"><div><h1>${L('Ustawienia', 'Settings')}</h1></div></header>
  <div class="set-layout${open ? ' in' : ''}">
    <nav class="set-nav" aria-label="${L('Działy ustawień', 'Settings sections')}">${all.map((x) => `<a href="#/ustawienia?s=${x.k}" class="${x === cur ? 'on' : ''}${x.sep ? ' sep' : ''}${x.cls ? ` ${x.cls}` : ''}"${x === cur && open ? ' aria-current="page"' : ''}><span class="set-ic">${icon(x.ic, 18)}</span><span class="set-txt"><b>${x.label}</b><small>${esc(x.sub)}</small></span>${x.dot ? '<span class="set-dot"></span>' : ''}<span class="set-go">${icon('right', 16)}</span></a>`).join('')}</nav>
    <div class="set-body"><a class="set-back" href="#/ustawienia">${icon('left', 18)} ${L('Ustawienia', 'Settings')}</a><h2>${cur.label}</h2>${cur.body(p)}</div>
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
      <p class="muted small">${L('Liczy się cały tydzień, od poniedziałku do niedzieli. Dzień bez tego nawyku nie psuje wyniku, jeśli w tygodniu uzbiera się tyle razy.', 'The whole week counts, Monday to Sunday. A day without this habit doesn’t hurt your score, and the week counts once you reach this number.')}</p></div>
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
        if (!confirm(L(`Usunąć „${h.name}” z listy? Wartości zostaną zapisane, ale ich nie zobaczysz. Możesz też po prostu wyłączyć ten nawyk.`, `Remove “${h.name}” from the list? Its values stay saved, but you won’t see them. You can also just turn this habit off.`))) return;
        await db.saveSettings({ ...s, habits: s.habits.filter((_, j) => j !== i) });
        closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

export function mount(el, p, ctx) {
  if (p.nowe) setTimeout(() => el.querySelector('.news')?.closest('.card').scrollIntoView({ block: 'start' }), 60); // z paska o nowościach
  bindWeatherSet(el, ctx);
  bindAgent(el);
  bindReport(el, ctx);
  if (ALIAS[p.s]) setTimeout(() => el.querySelector(`#${p.s}`)?.scrollIntoView({ block: 'center' }), 50);
  // Zajęte miejsce w chmurze (pliki + wpisy); limit: 150 MB plików na konto, właściciel 900 MB (supabase/schema.sql, sekcja 6)
  const us = el.querySelector('[data-usage]');
  if (us) Promise.all([db.storageUsage(), db.rpc('quota_mb', { uid: db.sync.user?.id }).catch(() => null)]).then(([u, q]) => { if (!u) { us.closest('.set-row').remove(); return; } const lim = q || (isOwner() ? 900 : 150); const mb = (b) => (b / 1048576).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 }); us.innerHTML = L(`<b>${mb(u.bytes)} MB</b> zdjęć (${u.files}) z limitu ${lim} MB · wpisy: ${u.records} (${mb(u.recordsBytes)} MB)`, `<b>${mb(u.bytes)} MB</b> of photos (${u.files}) of the ${lim} MB limit · entries: ${u.records} (${mb(u.recordsBytes)} MB)`); }).catch(() => us.closest('.set-row')?.remove());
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
      ? `<span class="set-txt"><b>${L('Folder', 'Folder')}</b><small>${esc(dir.name)}</small></span><span class="bk-acts"><button type="button" class="btn ghost sm" data-bk="pick">${L('Zmień', 'Change')}</button><button type="button" class="btn ghost sm" data-bk="forget">${L('Bez folderu', 'No folder')}</button></span>`
      : `<span class="set-txt"><b>${L('Folder', 'Folder')}</b><small>${L('Teraz kopia trafia do „Pobranych”.', 'The backup goes to Downloads now.')}</small></span><span class="bk-acts"><button type="button" class="btn ghost sm" data-bk="pick">${L('Wybierz folder', 'Choose folder')}</button></span>`;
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
    if (a === 'arrange') { arranging = arranging === t.dataset.what ? '' : t.dataset.what; ctx.rerender(); }
    else if (a === 'habit-import') import('../habitimport.js').then((x) => x.habitImportModal(ctx));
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
      const order = tabsOrder(s); const j = a === 'tab-up' ? i - 1 : i + 1;
      [order[i], order[j]] = [order[j], order[i]];
      order.splice(order.indexOf('aktywnosci') + 1, 0, 'bieganie', 'rower', 'cialo'); // podzakładki trzymamy przy „Aktywnościach”
      await db.saveSettings({ ...s, order }); ctx.rerender();
    } else if (a === 'sync') { db.syncNow().then(() => ctx.rerender()); toast(L('Synchronizacja…', 'Syncing…')); }
    else if (a === 'logout') {
      if (!confirm(L('Wylogować? Wpisy znikną z tego urządzenia, ale są w chmurze i wrócą po zalogowaniu.', 'Sign out? Your entries will leave this device, but they’re in the cloud and come back when you sign in.'))) return;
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
        <p class="muted small">${L('Wyślemy tam link do ustawienia nowego hasła.', 'We’ll send a link there to set a new password.')}</p>
        <label>${L('E-mail', 'Email')}<input name="email" type="email" required value="${esc(el.querySelector('.acc-card [name=email]')?.value || '')}" placeholder="${L('ty@przyklad.pl', 'you@example.com')}"></label>
        <div class="form-actions"><button class="btn">${L('Wyślij link', 'Send link')}</button></div></form>`);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        try { await db.resetPassword(e.target.email.value.trim()); closeModal(); toast(L('Link zaraz przyjdzie na maila. Jeśli go nie widzisz, sprawdź spam.', 'The link will be in your inbox shortly. If you can’t see it, check spam.'), 7000); }
        catch (err) { toast(authMsg(err), 6000); }
      };
    } else if (a === 'newpass') newPassModal();
    else if (a === 'export') {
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
    } else if (a === 'nat-notify') { NA.askNotify(true);
    } else if (a === 'nat-health') { NA.openHealth();
    } else if (a === 'nat-health-off') { NA.setRuns(false); ctx.rerender();
    } else if (a === 'nat-health-ask') { if (NA.runsOn() && NA.state.healthOk) NA.checkRuns(); else NA.setRuns(true); ctx.rerender();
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
    if (t.dataset.action === 'nat-screen') { NA.setScreen(t.checked); if (t.checked && NA.state.usage === false) NA.askUsage(); ctx.rerender(); return; }
    if (['rem-on', 'rem-time', 'rem-tasks', 'rem-events', 'rem-week'].includes(t.dataset.action)) {
      const s = M.settings(); const box = el.querySelector('[data-action="rem-on"]');
      const extra = (k) => { const b = el.querySelector(`[data-action="rem-${k}"]`); return b ? { [k]: b.checked } : {}; }; // są tylko na Androidzie, gdzie indziej zostają bez zmian
      const reminder = { ...s.reminder, ...extra('events'), ...extra('week'), on: box.checked, time: el.querySelector('[data-action="rem-time"]').value || '21:00', tasks: !!el.querySelector('[data-action="rem-tasks"]')?.checked };
      await db.saveSettings({ ...s, reminder });
      if ((reminder.on || reminder.tasks) && !isIOS() && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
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
      const b = f.querySelector('.acc-go'); b.disabled = true;
      try { await db.signIn(f.email.value.trim(), f.password.value); toast(L('Zalogowano', 'Signed in')); ctx.rerender(); }
      catch (err) { b.disabled = false; toast(authMsg(err), 5000); }
    } else if (f.dataset.form === 'signup') {
      const b = f.querySelector('.acc-go'); b.disabled = true;
      try {
        lastEmail = f.email.value.trim();
        const res = await db.signUp(lastEmail, f.password.value);
        markNew();
        if (res.session) { toast(L('Konto założone', 'Account created'), 5000); location.hash = '#/dzis'; }
        else { toast(L('Wysłaliśmy Ci maila z linkiem. Kliknij go, a potem zaloguj się tutaj. Jeśli go nie widzisz, sprawdź spam.', 'We’ve sent you an email with a link. Click it, then sign in here. If you can’t see it, check spam.'), 9000); location.hash = '#/ustawienia?s=konto&tryb=login'; }
      } catch (err) { b.disabled = false; toast(authMsg(err), 6000); }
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
    [/email not confirmed/i, L('Najpierw potwierdź adres e-mail. Link jest w mailu od „Day by day”, czasem ląduje w spamie.', 'Confirm your email first. The link is in the email from “Day by day”, which sometimes lands in spam.')],
    [/user already registered/i, L('Na ten adres jest już konto. Zaloguj się albo zresetuj hasło.', 'There’s already an account for this email. Sign in or reset your password.')],
    [/password should be at least|weak password/i, L('Hasło jest za krótkie albo za proste (co najmniej 6 znaków).', 'The password is too short or too simple (at least 6 characters).')],
    [/rate limit|too many requests|security purposes/i, L('Za dużo prób. Odczekaj chwilę i spróbuj jeszcze raz.', 'Too many attempts. Wait a moment and try again.')],
    [/unable to validate email|invalid email/i, L('Nieprawidłowy adres e-mail.', 'Invalid email address.')],
  ];
  return (map.find(([re]) => re.test(m)) || [null, m])[1];
}

// ---------- Pogoda: miasto (własne albo dom z Podróży) ----------
function weatherSetCard() {
  const src = placeSource(), home = M.settings().travel?.home;
  const ph = src === 'off' ? L('wyłączona', 'off') : src === 'own' ? placeName() : src === 'home' ? `${placeName()} · ${L('dom z Podróży', 'home from Travel')}` : L('Wpisz miasto', 'Type a city');
  const tip = L('Widać ją nad tytułem każdej zakładki i we Wnioskach. Bez miasta bierze dom z Podróży.', 'Shown above every tab title and in Insights. Without a city it uses your home from Travel.');
  return `<div class="set-row wx-set" id="pogoda"><span class="set-txt"><b>${L('Pogoda', 'Weather')}</b><small>${esc(tip)}</small></span>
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
  return `<section class="card ag-set" id="claude">
    <div class="set-row"><span class="src-dot"></span><span class="set-txt"><b>Claude</b><small class="ag-state">${L('Sprawdzam…', 'Checking…')}</small></span><button type="button" class="btn sm" data-ag="new" hidden>${L('Połącz', 'Connect')}</button></div>
    <div class="ag-new" hidden>
      <div class="row gap"><input class="ag-url" readonly aria-label="${L('Adres konektora', 'Connector address')}"><button type="button" class="btn sm" data-ag="copy">${L('Kopiuj', 'Copy')}</button></div>
      <p class="muted small">${L('Widać go tylko teraz. Wklej w claude.ai → Ustawienia → Konektory → Dodaj własny konektor. Nikomu go nie pokazuj.', 'Shown only now. Paste it in claude.ai → Settings → Connectors → Add custom connector. Don’t show it to anyone.')}</p>
    </div>
    ${logs.length ? `<details class="settings-hist ag-more"><summary>${L('Ostatnie zmiany Claude’a', 'Claude’s recent changes')}</summary><ul class="ag-log small">${logs.map((r) => `<li><span class="muted">${when(r.data.at)}</span> ${esc(r.data.summary || r.data.target)}${r.data.undone ? ` <span class="muted">(${L('cofnięte', 'undone')})</span>` : ''}</li>`).join('')}</ul></details>` : ''}
    <details class="settings-hist ag-more" data-ag-manage hidden><summary>${L('Zarządzaj połączeniem', 'Manage connection')}</summary>
      ${setRow(L('Nowy adres', 'New address'), L('Gdy podłączasz Claude’a od nowa. Stary przestanie działać.', 'For connecting Claude again. The old one stops working.'), `<button type="button" class="btn ghost sm" data-ag="renew">${L('Utwórz', 'Create')}</button>`)}
      ${setRow(L('Odłącz Claude’a', 'Disconnect Claude'), L('Straci dostęp do aplikacji, a wpisy zostaną.', 'It loses access to the app, your entries stay.'), `<button type="button" class="btn ghost sm" data-ag="revoke">${L('Odłącz', 'Disconnect')}</button>`)}
    </details>
  </section>`;
}
function bindAgent(el) {
  const card = el.querySelector('#claude'); if (!card) return;
  const st = card.querySelector('.ag-state'), dot = card.querySelector('.src-dot'), bNew = card.querySelector('[data-ag="new"]'), manage = card.querySelector('[data-ag-manage]');
  const show = (info) => {
    const day = (iso) => { const d = new Date(iso), now = new Date(); return d.toDateString() === now.toDateString() ? L('dziś', 'today') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }); };
    dot.className = `src-dot ${info ? (info.last_used ? 'ok' : 'old') : ''}`;
    st.textContent = !info ? L('Niepołączony. Może czytać, dodawać i zmieniać wpisy, ale nie usuwa.', 'Not connected. It can read, add and edit entries, but never deletes.')
      : info.last_used ? L(`Połączony na stałe. Ostatnio używany: ${day(info.last_used)}.`, `Connected for good. Last used: ${day(info.last_used)}.`)
        : L('Adres jest gotowy, wklej go w Claude.', 'The address is ready, paste it into Claude.');
    bNew.hidden = !!info; manage.hidden = !info;
  };
  db.rpc('agent_token_info').then((r) => show(r?.[0] || null)).catch(() => { st.textContent = L('Nie udało się sprawdzić połączenia.', 'Couldn’t check the connection.'); });
  const create = async () => {
    try {
      const t = await db.rpc('agent_token_new');
      card.querySelector('.ag-url').value = `${SUPABASE_URL}/functions/v1/mcp/${t}`;
      card.querySelector('.ag-new').hidden = false; manage.open = false;
      show({ created_at: new Date().toISOString(), last_used: null });
    } catch { toast(L('Nie udało się utworzyć adresu', 'Couldn’t create the address')); }
  };
  bNew.addEventListener('click', create);
  card.querySelector('[data-ag="renew"]').addEventListener('click', () => { if (confirm(L('Stary adres przestanie działać. Utworzyć nowy?', 'The old address will stop working. Create a new one?'))) create(); });
  card.querySelector('[data-ag="revoke"]').addEventListener('click', async () => {
    if (!confirm(L('Claude straci dostęp do aplikacji. Odłączyć?', 'Claude will lose access to the app. Disconnect?'))) return;
    try { await db.rpc('agent_token_revoke'); card.querySelector('.ag-new').hidden = true; show(null); toast(L('Odłączono', 'Disconnected')); } catch { toast(L('Nie udało się', 'Failed')); }
  });
  card.querySelector('[data-ag="copy"]').addEventListener('click', async () => {
    const u = card.querySelector('.ag-url'); try { await navigator.clipboard.writeText(u.value); toast(L('Skopiowano', 'Copied')); } catch { u.select(); }
  });
}
