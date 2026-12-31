// Widok "Admin" – osobna zakładka widoczna tylko dla właściciela (nie da się jej wyłączyć ani przenieść).
// Działy jak w Ustawieniach (#/admin?s=…): stan, konta i ich limity, start nowych osób, FAQ awarii, przypomnienia, linki.
// Dane zwracają funkcje admin_users() i admin_stats() w bazie, które same sprawdzają, czy pyta właściciel
// (supabase/schema.sql, sekcje 7 i 8).

import * as db from '../db.js';
import { settings } from '../model.js';
import { icon, toast, openModal, closeModal } from '../ui.js';
import { esc, today, iso } from '../util.js';
import { L, getLang, plural } from '../i18n.js';
import { GITHUB_REPO, SUPABASE_URL } from '../config.js';
import { isOwner } from '../owner.js';
import { reports, openReports, loadReports, reportsHtml, setReportDone } from '../report.js';

// Limity darmowego planu Supabase (dwa osobne „worki”)
const FREE_STORAGE = 1024 * 1048576; // pliki (zdjęcia): 1 GB
const FREE_DB = 500 * 1048576; // baza (wpisy, ustawienia): 500 MB

const GH = `https://github.com/${GITHUB_REPO}`;
const SB_REF = (SUPABASE_URL.match(/https:\/\/([^.]+)\./) || [])[1];
const SB = SB_REF ? `https://supabase.com/dashboard/project/${SB_REF}` : 'https://supabase.com/dashboard';
// Dokumentacja (HANDOFF, README, SQL, szablony maili, funkcje) leży w prywatnym repo `-notes`,
// więc linki działają tylko dla zalogowanego właściciela.
const FILE = (p) => `https://github.com/${GITHUB_REPO}-notes/blob/main/${p}`;
// Adresy używane w FAQ i w linkach (jedno miejsce do poprawiania)
const U = {
  repo: GH, actions: `${GH}/actions`, keepalive: `${GH}/actions/workflows/keepalive.yml`, pages: `${GH}/settings/pages`, commits: `${GH}/commits/main`,
  handoff: FILE('HANDOFF.md'), schema: FILE('supabase/schema.sql'), mails: FILE('supabase/email-templates.md'), readme: FILE('README.md'),
  redirect: 'https://github.com/kiyoshiee/dzien-po-dniu', site: 'https://kiyoshiee.github.io/day-by-day/',
  sbHome: SB, sbUsers: `${SB}/auth/users`, sbSmtp: `${SB}/auth/smtp`, sbTemplates: `${SB}/auth/templates`, sbUrls: `${SB}/auth/url-configuration`,
  sbSql: `${SB}/sql/new`, sbTables: `${SB}/editor`, sbStorage: `${SB}/storage/buckets`, sbFunctions: `${SB}/functions`, sbSecrets: `${SB}/functions/secrets`,
  sbFnLogs: `${SB}/functions/google-token/logs`, sbLogs: `${SB}/logs/explorer`, sbUsage: `${SB}/settings/usage`, sbApi: `${SB}/settings/api-keys`,
  brevoKeys: 'https://app.brevo.com/settings/keys/smtp', brevoSenders: 'https://app.brevo.com/senders/list', brevo: 'https://app.brevo.com/',
  gAuth: 'https://console.cloud.google.com/auth/overview', gClients: 'https://console.cloud.google.com/auth/clients', gAudience: 'https://console.cloud.google.com/auth/audience',
  gCalApi: 'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com',
  strava: 'https://www.strava.com/athlete/delete_your_account', pq: 'https://www.geocaching.com/pocket/default.aspx',
};
const X = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
const fmtMB = (b) => (b / 1048576).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 });
const LOC = () => (getLang() === 'pl' ? 'pl-PL' : 'en-GB');
const barColor = (pct) => (pct > 0.9 ? '#ef4444' : pct > 0.7 ? '#f5a524' : 'var(--text)');
const bar = (pct) => `<span class="pbar"><span style="width:${Math.min(100, Math.max(1, Math.round(pct * 100)))}%;background:${barColor(pct)}"></span></span>`;
const date = (t) => (t ? new Date(t).toLocaleDateString(LOC(), { day: 'numeric', month: 'long', year: 'numeric' }) : '–');
const count = (n) => Number(n || 0).toLocaleString(LOC());
const ago = (t) => {
  if (!t) return L('nigdy', 'never');
  const n = Math.max(0, Math.round((new Date(today()) - new Date(iso(new Date(t)))) / 86400000));
  return n === 0 ? L('dziś', 'today') : n === 1 ? L('wczoraj', 'yesterday') : L(`${n} dni temu`, `${n} days ago`);
};

// Dane z bazy: wspólne dla wszystkich działów, odświeżane po minucie
const D = { rows: null, stats: null, newsOff: null, err: '', at: 0 };
let sortBy = 'bytes';
const SORTS = () => ({ bytes: L('Najwięcej zdjęć', 'Most photos'), last_sign_in_at: L('Ostatnio aktywne', 'Recently active'), records: L('Najwięcej wpisów', 'Most entries'), created_at: L('Najnowsze', 'Newest'), email: L('Alfabetycznie', 'A–Z') });
const storage = () => (D.stats ? Number(D.stats.storage_bytes) : D.rows ? D.rows.reduce((s, r) => s + Number(r.bytes || 0), 0) : null);
const activeN = () => D.rows.filter((r) => r.last_sign_in_at && Date.now() - new Date(r.last_sign_in_at) < 30 * 86400000).length;
const waiting = () => `<div class="card"><p class="${D.err ? 'late' : 'muted small'}">${D.err ? esc(D.err) : L('Wczytywanie…', 'Loading…')}</p></div>`;

function statusHtml() {
  if (!D.rows) return waiting();
  const st = storage(), dbb = D.stats ? Number(D.stats.db_bytes) : null, assigned = D.rows.reduce((s, r) => s + Number(r.quota_mb || 0), 0);
  const row = (name, val, pct, sub = '') => `<div class="set-row adm-row"><span class="set-txt"><span>${name}</span>${sub ? `<small>${sub}</small>` : ''}</span><b>${val}</b>${pct == null ? '' : bar(pct)}</div>`;
  return `<div class="card">
    ${row(L('Zdjęcia', 'Photos'), L(`${fmtMB(st)} MB z 1 GB`, `${fmtMB(st)} MB of 1 GB`), st / FREE_STORAGE)}
    ${row(L('Baza (wpisy)', 'Database (entries)'), dbb == null ? '–' : L(`${fmtMB(dbb)} MB z 500 MB`, `${fmtMB(dbb)} MB of 500 MB`), dbb == null ? null : dbb / FREE_DB, dbb == null ? L('Uruchom SQL, sekcja 8', 'Run SQL, section 8') : '')}
    ${row(L('Aktywne konta', 'Active accounts'), L(`${activeN()} z ${D.rows.length}`, `${activeN()} of ${D.rows.length}`), null, L('w ostatnich 30 dniach', 'in the last 30 days'))}
    ${row(L('Przydzielone limity', 'Assigned limits'), `${count(assigned)} MB`, null, L('Suma limitów wszystkich kont. Może być większa niż 1 GB, dopóki nie wszyscy wypełnią swój.', 'Total of all account limits. It can go over 1 GB as long as not everyone fills theirs.'))}
  </div>
  <p class="muted small set-foot adm-note">${L(`Pierwsze skończy się miejsce na zdjęcia, bo wpisy są małe. Darmowy plan ma też 5 GB transferu na miesiąc. Szczegóły: ${X(U.sbUsage, 'Supabase → Usage')}.`, `Photo space will run out first, because entries are small. The free plan also has 5 GB of transfer a month. Details: ${X(U.sbUsage, 'Supabase → Usage')}.`)}</p>`;
}

function accountsHtml() {
  if (!D.rows) return waiting();
  const val = (r) => (sortBy === 'email' ? String(r.email || '').toLowerCase() : ['records', 'bytes'].includes(sortBy) ? -Number(r[sortBy] || 0) : -(r[sortBy] ? new Date(r[sortBy]).getTime() : 0));
  const rows = [...D.rows].sort((a, b) => { const x = val(a), y = val(b); return x < y ? -1 : x > y ? 1 : 0; });
  return `<div class="card"><label class="set-row"><span>${L('Kolejność', 'Order')}</span><select data-acc-sort>${Object.entries(SORTS()).map(([k, l]) => `<option value="${k}"${k === sortBy ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
    <ul class="set-list">${rows.map((r) => { const used = Number(r.bytes || 0), q = Number(r.quota_mb) || 0; return `<li><button type="button" class="set-open" data-acc="${esc(r.id)}"><span class="adm-acct"><span class="adm-acct-h"><b>${esc(r.email || '–')}</b><small>${ago(r.last_sign_in_at)}</small></span><small>${L(`${count(r.records)} ${plural(Number(r.records || 0), 'wpis', 'wpisy', 'wpisów')}, zdjęcia ${fmtMB(used)} z ${q || '–'} MB`, `${count(r.records)} ${Number(r.records) === 1 ? 'entry' : 'entries'}, photos ${fmtMB(used)} of ${q || '–'} MB`)}</small>${bar(q ? used / (q * 1048576) : 0)}</span><span class="set-ic">${icon('right', 16)}</span></button></li>`; }).join('')}</ul></div>`;
}

const startHtml = () => `<div class="card"><p>${L('Nowe konta i goście dostają Twoje nawyki, moduły oraz nazwy i kolejność zakładek. Motyw i język biorą się z ich telefonu. Wpisy, cele i kalendarz zostają tylko u Ciebie.', 'New accounts and guests get your habits, modules, tab names and order. Theme and language come from their phone. Your entries, goals and calendar stay with you.')}</p>
  ${db.template() ? '' : `<p class="muted small">${L('Układ jest jeszcze nieopublikowany, więc nowe osoby zaczynają od 5 codziennych nawyków i podstawowych zakładek.', 'The setup is not published yet, so new people start with 5 daily habits and the basic tabs.')}</p>`}
  <button class="btn sm" data-action="tpl-publish">${icon('upload', 16)} ${L('Opublikuj mój układ', 'Publish my setup')}</button></div>`;

const SECTIONS = () => {
  const n = D.rows?.length, st = storage(), wait = D.err ? L('Nie udało się wczytać', 'Could not load') : L('Wczytywanie…', 'Loading…');
  return [
    { k: 'stan', ic: 'target', label: L('Stan', 'Status'), sub: D.rows ? L(`Zdjęcia: ${fmtMB(st)} MB z 1 GB`, `Photos: ${fmtMB(st)} MB of 1 GB`) : wait, body: statusHtml },
    { k: 'konta', ic: 'users', label: L('Konta', 'Accounts'), sub: D.rows ? L(`${n} ${plural(n, 'konto', 'konta', 'kont')}, aktywne w tym miesiącu: ${activeN()}`, `${n} ${n === 1 ? 'account' : 'accounts'}, active this month: ${activeN()}`) : wait, body: accountsHtml },
    { k: 'zgloszenia', ic: 'alert', label: L('Zgłoszenia', 'Reports'), sub: reports.rows ? (openReports() ? L(`Nowe: ${openReports()}`, `New: ${openReports()}`) : L('Nic nowego', 'Nothing new')) : reports.err ? L('Nie udało się wczytać', 'Could not load') : L('Wczytywanie…', 'Loading…'), dot: openReports() > 0, body: reportsHtml },
    { k: 'start', ic: 'upload', label: L('Start nowych osób', 'New people’s start'), sub: db.template() ? L('Twój układ jest opublikowany', 'Your setup is published') : L('Układ jeszcze nieopublikowany', 'Setup not published yet'), body: startHtml },
    { k: 'awarie', ic: 'alert', label: L('Gdy coś nie działa', 'When something breaks'), sub: L('Maile, logowanie, kalendarz, zdjęcia', 'Emails, sign-in, calendar, photos'), body: () => `<div class="card">${faqHtml()}</div>`, sep: true },
    { k: 'pamietaj', ic: 'bell', label: L('Do pamiętania', 'Keep in mind'), sub: L('Klucze, limity i terminy usług', 'Service keys, limits and dates'), body: () => `<div class="card">${remindersHtml()}</div>` },
    { k: 'linki', ic: 'link', label: L('Linki', 'Links'), sub: 'GitHub, Supabase, Brevo, Google', body: linksHtml },
  ];
};

export function render(p = {}) {
  if (!isOwner()) return `<div class="card"><h3>${L('Brak dostępu', 'No access')}</h3><p class="muted">${L('Ta zakładka jest tylko dla właściciela aplikacji.', 'This tab is only for the app owner.')}</p><a class="btn" href="#/dzis">${L('Wróć', 'Go back')}</a></div>`;
  const all = SECTIONS(), open = all.some((x) => x.k === p.s), cur = all.find((x) => x.k === p.s) || all[0];
  return `<header class="page-head set-head${open ? ' in' : ''}"><div><h1>Admin</h1></div></header>
  <div class="set-layout admin${open ? ' in' : ''}">
    <nav class="set-nav" aria-label="${L('Działy panelu', 'Admin sections')}">${all.map((x) => `<a href="#/admin?s=${x.k}" class="${x === cur ? 'on' : ''}${x.sep ? ' sep' : ''}"${x === cur && open ? ' aria-current="page"' : ''}><span class="set-ic">${icon(x.ic, 18)}</span><span class="set-txt"><b>${x.label}</b><small>${esc(x.sub)}</small></span>${x.dot ? '<span class="set-dot"></span>' : ''}<span class="set-go">${icon('right', 16)}</span></a>`).join('')}</nav>
    <div class="set-body"><a class="set-back" href="#/admin">${icon('left', 18)} Admin</a><h2>${cur.label}</h2>${cur.body()}</div>
  </div>`;
}

function remindersHtml() {
  return `<ul class="adm-list">
      <li>${L(`<b>Klucz SMTP w Brevo</b> wygasa po 90 dniach bez wysłania maila (i po ustawionym terminie). Każdy wysłany mail liczy 90 dni od nowa, więc wystarczy raz użyć „Nie pamiętasz hasła?”. Objaw: znajomi nie dostają maili z potwierdzeniem ani resetem hasła. Naprawa: dział „Gdy coś nie działa”.`, `<b>The Brevo SMTP key</b> expires after 90 days without sending (and at its set date). Every email sent restarts the 90 days, so using “Forgot password?” once is enough. Symptom: friends get no confirmation or reset emails. Fix: the “When something breaks” section.`)}</li>
      <li>${L(`<b>Supabase usypia</b> darmowe projekty po tygodniu bez ruchu – zapobiega temu ${X(U.keepalive, 'zadanie „keepalive”')} na GitHubie (co 3 dni). Raz w miesiącu robi też commit, żeby GitHub go nie wyłączył po 60 dniach ciszy w repo.`, `<b>Supabase pauses</b> free projects after a week without traffic – the GitHub ${X(U.keepalive, '“keepalive” job')} (every 3 days) prevents it, and commits monthly so GitHub doesn’t disable it after 60 quiet days.`)}</li>
      <li>${L(`<b>Kalendarz Google</b>: aplikacja niezweryfikowana – najwyżej 100 osób może ją podłączyć, a przy łączeniu widać ostrzeżenie (Zaawansowane → Otwórz). Dostęp wygasa po 6 miesiącach nieużywania – wtedy tylko „Połącz” jeszcze raz.`, `<b>Google Calendar</b>: unverified app – at most 100 people can connect, and a warning shows when connecting (Advanced → Go to). Access lapses after 6 months unused – then just “Connect” again.`)}</li>
      <li>${L(`<b>Miejsce</b>: zdjęcia mają osobny limit 1 GB na wszystkich, a pojedynczy plik najwyżej 1 MB. Gdy suma zbliży się do 1 GB, obniż limity albo poproś o usunięcie starych zdjęć.`, `<b>Space</b>: photos share a separate 1 GB, and a single file is at most 1 MB. When the total nears 1 GB, lower limits or ask people to delete old photos.`)}</li>
      <li>${L(`<b>Kopie zapasowe</b>: darmowy Supabase ich nie robi. Kopia z Ustawień → Kopia zapasowa ma wszystkie wpisy, ale bez zdjęć, więc oryginały zdjęć i filmów trzymaj osobno. Każdy włącza ją u siebie.`, `<b>Backups</b>: free Supabase doesn’t make them. The backup in Settings → Backup has all entries but no photos, so keep the original photos and videos elsewhere. Everyone turns it on for themselves.`)}</li>
      <li>${L(`<b>Import</b>: treningi ze Stravy mogą się dodawać same przez Health Connect (aplikacja na Androida), ale bez nazwy, trasy i przewyższenia. Pełne dane ze Stravy i geocaching importujesz ręcznie, a po 30 dniach jest przypomnienie.`, `<b>Imports</b>: Strava workouts can be added automatically through Health Connect (Android app), but without name, route and elevation. Full Strava data and geocaching are imported by hand, with a reminder after 30 days.`)}</li>
      <li>${L(`<b>Stary adres</b> (…/dzien-po-dniu/) przekierowuje dzięki ${X(U.redirect, 'repozytorium dzien-po-dniu')} – nie usuwaj go.`, `<b>The old address</b> (…/dzien-po-dniu/) redirects thanks to the ${X(U.redirect, 'dzien-po-dniu repo')} – don’t delete it.`)}</li>
      <li>${L(`<b>Nowa wersja aplikacji</b> wymaga podbicia numeru w <code>sw.js</code> (CACHE), inaczej telefony mogą trzymać starą.`, `<b>A new app version</b> needs the number in <code>sw.js</code> (CACHE) bumped, or phones may keep the old one.`)}</li>
    </ul>`;
}

function faqHtml() {
  const item = (title, body) => `<details class="adm-faq"><summary>${title}</summary><div class="small">${body}</div></details>`;
  return `${item(L('Maile nie dochodzą (rejestracja, reset hasła)', 'Emails don’t arrive (sign-up, password reset)'), L(`1. ${X(U.brevoKeys, 'Brevo → SMTP &amp; API → SMTP')} → <b>Generate a new SMTP key</b>, skopiuj go.<br>2. ${X(U.sbSmtp, 'Supabase → Authentication → SMTP Settings')} → wklej klucz w „Password” → <b>Save changes</b>.<br>3. Test: wyloguj się i użyj „Nie pamiętasz hasła?”. Sprawdź też spam.<br>Gdy Brevo pisze o nadawcy – ${X(U.brevoSenders, 'Brevo → Senders')} (adres musi być zweryfikowany).`, `1. ${X(U.brevoKeys, 'Brevo → SMTP &amp; API → SMTP')} → <b>Generate a new SMTP key</b>, copy it.<br>2. ${X(U.sbSmtp, 'Supabase → Authentication → SMTP Settings')} → paste it into “Password” → <b>Save changes</b>.<br>3. Test: sign out and use “Forgot password?”. Also check spam.<br>If Brevo complains about the sender – ${X(U.brevoSenders, 'Brevo → Senders')} (the address must be verified).`))}
    ${item(L('Link z maila prowadzi w złe miejsce', 'The email link opens the wrong page'), L(`${X(U.sbUrls, 'Supabase → Authentication → URL Configuration')}: „Site URL” musi być <code>${U.site}</code>, a w „Redirect URLs” ten sam adres.`, `${X(U.sbUrls, 'Supabase → Authentication → URL Configuration')}: “Site URL” must be <code>${U.site}</code>, and the same address in “Redirect URLs”.`))}
    ${item(L('Nikt nie może się zalogować / „Błąd synchronizacji”', 'Nobody can sign in / “Sync error”'), L(`Najczęściej Supabase uśpił projekt: ${X(U.sbHome, 'Supabase → projekt')} → <b>Restore project</b> (kilka minut). Potem sprawdź ${X(U.keepalive, 'GitHub → Actions → keepalive')} – ostatnie uruchomienia powinny być zielone. Inne błędy: ${X(U.sbLogs, 'Supabase → Logs')}.`, `Usually Supabase paused the project: ${X(U.sbHome, 'Supabase → project')} → <b>Restore project</b> (a few minutes). Then check ${X(U.keepalive, 'GitHub → Actions → keepalive')} – recent runs should be green. Other errors: ${X(U.sbLogs, 'Supabase → Logs')}.`))}
    ${item(L('Kalendarz Google się nie łączy', 'Google Calendar won’t connect'), L(`1. ${X(U.gAudience, 'Google Cloud → Odbiorcy')}: stan publikacji „W produkcji”.<br>2. ${X(U.gClients, 'Google Cloud → Klienci')}: w kliencie OAuth jest adres strony w „Autoryzowane źródła JavaScript” i „URI przekierowania”.<br>3. Błąd serwera: ${X(U.sbFnLogs, 'Supabase → google-token → Logs')}. Klucz Google (Client secret) jest w ${X(U.sbSecrets, 'Edge Functions → Secrets')}.`, `1. ${X(U.gAudience, 'Google Cloud → Audience')}: publishing status “In production”.<br>2. ${X(U.gClients, 'Google Cloud → Clients')}: the OAuth client lists the site in “Authorised JavaScript origins” and “Redirect URIs”.<br>3. Server error: ${X(U.sbFnLogs, 'Supabase → google-token → Logs')}. The Google client secret is in ${X(U.sbSecrets, 'Edge Functions → Secrets')}.`))}
    ${item(L('Ktoś nie może dodać zdjęć', 'Someone can’t add photos'), L(`Pewnie przekroczył limit – otwórz jego konto w dziale „Konta” i zwiększ limit albo poproś o usunięcie starych zdjęć. Pojedynczy plik może mieć najwyżej 1 MB (aplikacja sama zmniejsza zdjęcia). Pliki: ${X(U.sbStorage, 'Supabase → Storage')}.`, `They probably hit their limit – open their account in the “Accounts” section and raise it, or ask them to delete old photos. A single file can be at most 1 MB (the app shrinks photos itself). Files: ${X(U.sbStorage, 'Supabase → Storage')}.`))}
    ${item(L('Strona nie pokazuje najnowszej wersji', 'The site doesn’t show the latest version'), L(`${X(U.actions, 'GitHub → Actions')}: czy ostatnia publikacja („pages build and deployment”) jest zielona. W przeglądarce Ctrl+Shift+R; na telefonie zamknij i otwórz aplikację.`, `${X(U.actions, 'GitHub → Actions')}: is the latest “pages build and deployment” green. In the browser press Ctrl+Shift+R; on the phone close and reopen the app.`))}
    ${item(L('Ktoś prosi o usunięcie konta', 'Someone asks to delete their account'), L(`${X(U.sbUsers, 'Supabase → Users')} → przy koncie „…” → <b>Delete user</b>. Wpisy i limit znikną same; zdjęcia usuń w ${X(U.sbStorage, 'Storage → media')} (folder o tym samym ID).`, `${X(U.sbUsers, 'Supabase → Users')} → “…” next to the account → <b>Delete user</b>. Entries and the limit go with it; delete photos in ${X(U.sbStorage, 'Storage → media')} (folder with the same ID).`))}
    ${item(L('Jak przywrócić dane', 'How to restore data'), L(`Ustawienia → Kopia zapasowa → <b>Wczytaj</b> plik JSON. Ustawienia (nawyki, zakładki) mają też „Poprzednie wersje ustawień”. Pełne notatki: ${X(U.handoff, 'HANDOFF.md')}.`, `Settings → Backup → <b>Restore</b> a JSON file. Settings (habits, tabs) also have “Previous settings versions”. Full notes: ${X(U.handoff, 'HANDOFF.md')}.`))}`;
}

function linksHtml() {
  const A = (href, text, sub) => `<a class="set-row adm-link" href="${href}" target="_blank" rel="noopener"><span class="set-txt"><span>${text}</span><small>${sub}</small></span><span class="set-ic">${icon('right', 16)}</span></a>`;
  return `<div class="adm-links">
      <section class="card"><h3>GitHub</h3>
        ${A(U.repo, L('Repozytorium', 'Repository'), L('cały kod', 'all code'))}
        ${A(U.actions, 'Actions', L('publikacje: czy nowa wersja wyszła', 'deployments: is the new version live'))}
        ${A(U.keepalive, 'Keepalive', L('budzi Supabase co 3 dni', 'wakes Supabase every 3 days'))}
        ${A(U.commits, L('Historia zmian', 'Change history'), L('wszystkie commity', 'all commits'))}
        ${A(U.pages, 'GitHub Pages', L('adres strony, publikacja', 'site address, publishing'))}
        ${A(U.redirect, L('Repo przekierowania', 'Redirect repo'), L('stary adres → nowy', 'old address → new'))}</section>
      <section class="card"><h3>Supabase</h3>
        ${A(U.sbUsers, L('Użytkownicy', 'Users'), L('konta, usuwanie, ręczne potwierdzenie', 'accounts, deleting, manual confirm'))}
        ${A(U.sbUsage, L('Zużycie', 'Usage'), L('miejsce i limity darmowego planu', 'space and free plan limits'))}
        ${A(U.sbSql, 'SQL Editor', L('nowe zapytanie', 'new query'))}
        ${A(U.sbTables, 'Table Editor', L('podgląd tabel', 'browse tables'))}
        ${A(U.sbStorage, 'Storage', L('zdjęcia (bucket media)', 'photos (media bucket)'))}
        ${A(U.sbLogs, 'Logs', L('błędy bazy i logowania', 'database and auth errors'))}</section>
      <section class="card"><h3>${L('Supabase – logowanie i funkcje', 'Supabase – auth and functions')}</h3>
        ${A(U.sbSmtp, L('Poczta (SMTP)', 'Email (SMTP)'), L('tu wklejasz klucz z Brevo', 'paste the Brevo key here'))}
        ${A(U.sbTemplates, L('Szablony maili', 'Email templates'), L('treść maili PL/EN', 'PL/EN email content'))}
        ${A(U.sbUrls, 'URL Configuration', L('adres strony dla linków z maili', 'site address for email links'))}
        ${A(U.sbFunctions, 'Edge Functions', L('google-token (kalendarz)', 'google-token (calendar)'))}
        ${A(U.sbSecrets, L('Sekrety funkcji', 'Function secrets'), L('klucz Google (Client secret)', 'Google client secret'))}
        ${A(U.sbApi, L('Klucze API', 'API keys'), L('publiczny klucz anon w config.js', 'public anon key in config.js'))}</section>
      <section class="card"><h3>${L('Poczta i Google', 'Email and Google')}</h3>
        ${A(U.brevoKeys, L('Brevo – klucze SMTP', 'Brevo – SMTP keys'), L('nowy klucz, gdy maile nie dochodzą', 'new key when emails stop'))}
        ${A(U.brevoSenders, L('Brevo – nadawcy', 'Brevo – senders'), L('zweryfikowany adres nadawcy', 'verified sender address'))}
        ${A(U.brevo, 'Brevo', L('statystyki wysłanych maili', 'sent email stats'))}
        ${A(U.gAuth, 'Google Cloud', L('ekran zgody OAuth', 'OAuth consent screen'))}
        ${A(U.gClients, L('Google – klienci OAuth', 'Google – OAuth clients'), L('adresy strony, Client ID', 'site addresses, Client ID'))}
        ${A(U.gCalApi, 'Google Calendar API', L('musi być włączone', 'must be enabled'))}</section>
      <section class="card"><h3>${L('Pliki i inne', 'Files and other')}</h3>
        ${A(U.handoff, 'HANDOFF.md', L('notatki o całej aplikacji', 'notes about the whole app'))}
        ${A(U.schema, 'schema.sql', L('baza, limity, uprawnienia', 'database, limits, permissions'))}
        ${A(U.mails, 'email-templates.md', L('szablony do wklejenia', 'templates to paste'))}
        ${A(U.readme, 'README.md', L('instalacja od zera', 'setup from scratch'))}
        ${A(U.strava, L('Strava – archiwum', 'Strava – archive'), L('plik do importu aktywności', 'file for importing activities'))}
        ${A(U.pq, 'Pocket Queries', L('plik do importu skrytek', 'file for importing caches'))}</section>
    </div>`;
}

export function mount(el, p, ctx) {
  if (!isOwner()) return;
  if (Date.now() - D.at > 60000) loadAdmin(ctx);
  el.querySelector('[data-acc-sort]')?.addEventListener('change', (e) => { sortBy = e.target.value; ctx.rerender(); });
  el.addEventListener('click', async (e) => {
    const acc = e.target.closest('[data-acc]');
    if (acc) { accountModal(D.rows.find((r) => String(r.id) === acc.dataset.acc), ctx); return; }
    const rd = e.target.closest('[data-rep-done]');
    if (rd) {
      rd.disabled = true;
      try { await setReportDone(Number(rd.dataset.repDone), !!rd.dataset.v); await loadReports(); ctx.rerender(); } catch (err) { rd.disabled = false; toast(err.message, 6000); }
      return;
    }
    if (!e.target.closest('[data-action="tpl-publish"]')) return;
    if (!confirm(L('Opublikować obecny układ jako start dla nowych osób?', 'Publish your current setup as the start for new people?'))) return;
    try { await db.publishTemplate(settings()); toast(L('Opublikowano układ startowy', 'Starting setup published')); ctx.rerender(); }
    catch (err) { toast(/app_defaults|relation|schema cache/i.test(err.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql (sekcja 4).', 'First run the SQL from supabase/schema.sql (section 4) in Supabase.') : err.message, 7000); }
  });
}

async function loadAdmin(ctx) {
  D.at = Date.now();
  await loadReports();
  try { D.rows = await db.rpc('admin_users'); D.err = ''; }
  catch (e) { D.rows = null; D.err = /admin_users|schema cache|function/i.test(e.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql, sekcja 7.', 'First run the SQL from supabase/schema.sql, section 7, in Supabase.') : e.message; }
  if (D.rows) { try { D.newsOff = new Set(await db.rpc('admin_news_off')); } catch { D.newsOff = null; } }
  if (D.rows) { try { D.stats = (await db.rpc('admin_stats'))?.[0] || null; } catch { D.stats = null; } }
  if (location.hash.startsWith('#/admin')) ctx.rerender();
}

function accountModal(r, ctx) {
  if (!r) return;
  const row = (a, b) => `<div class="set-row"><span>${a}</span><b>${b}</b></div>`;
  openModal(`<h2 class="adm-mail">${esc(r.email || '–')}</h2>
    <div class="adm-facts">${row(L('Założone', 'Created'), date(r.created_at))}${row(L('Ostatnio', 'Last seen'), ago(r.last_sign_in_at))}${row(L('Wpisy', 'Entries'), count(r.records))}${row(L('Zdjęcia', 'Photos'), `${fmtMB(Number(r.bytes || 0))} MB`)}<label class="set-row"><span class="set-txt"><span>${L('Pasek „Co nowego”', '“What’s new” bar')}</span><small>${D.newsOff ? L('Najwyżej raz dziennie, wieczorem.', 'At most once a day, in the evening.') : L('Uruchom SQL, sekcja 10', 'Run SQL, section 10')}</small></span><span class="switch"><input type="checkbox" data-news ${D.newsOff?.has(r.id) ? '' : 'checked'}${D.newsOff ? '' : ' disabled'}><span></span></span></label></div>
    <form class="form"><label>${L('Limit zdjęć w MB', 'Photo limit in MB')}<input name="mb" inputmode="numeric" value="${Number(r.quota_mb) || ''}" placeholder="150"></label>
    <p class="muted small">${L('Od 10 do 2000. Puste pole to limit domyślny: 150 MB.', 'From 10 to 2000. Empty means the default: 150 MB.')}</p>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('[data-news]').onchange = async (e) => {
        const i = e.target, off = !i.checked; i.disabled = true;
        try { await db.rpc('admin_set_news', { uid: r.id, hide: off }); D.newsOff[off ? 'add' : 'delete'](r.id); toast(off ? L('Pasek wyłączony na tym koncie', 'Bar turned off for this account') : L('Pasek włączony na tym koncie', 'Bar turned on for this account')); }
        catch (err) { i.checked = off; toast(err.message, 6000); }
        i.disabled = false;
      };
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const v = e.target.mb.value.trim(), n = v === '' ? null : Math.round(Number(v.replace(',', '.')));
        if (n !== null && !(n >= 10 && n <= 2000)) { toast(L('Podaj liczbę od 10 do 2000', 'Enter a number from 10 to 2000')); return; }
        const b = e.target.querySelector('.btn'); b.disabled = true;
        try { await db.rpc('admin_set_quota', { uid: r.id, mb: n }); closeModal(); toast(L('Limit zmieniony', 'Limit changed')); loadAdmin(ctx); }
        catch (err) { b.disabled = false; toast(err.message, 6000); }
      };
    },
  });
}
