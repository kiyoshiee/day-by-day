// Widok "Admin" – osobna zakładka widoczna tylko dla właściciela (nie da się jej wyłączyć ani przenieść).
// Podsumowanie miejsca, konta i ich limity, układ startowy, przypomnienia, FAQ awarii i linki do paneli.
// Dane zwracają funkcje admin_users() i admin_stats() w bazie, które same sprawdzają, czy pyta właściciel
// (supabase/schema.sql, sekcje 7 i 8).

import * as db from '../db.js';
import { settings } from '../model.js';
import { icon, toast } from '../ui.js';
import { esc } from '../util.js';
import { L, getLang, plural } from '../i18n.js';
import { GITHUB_REPO, SUPABASE_URL } from '../config.js';
import { isOwner } from '../owner.js';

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
const barColor = (pct) => (pct > 0.9 ? '#ef4444' : pct > 0.7 ? '#f5a524' : 'var(--accent)');
const bar = (pct) => `<span class="pbar"><span style="width:${Math.min(100, Math.max(1, Math.round(pct * 100)))}%;background:${barColor(pct)}"></span></span>`;

export function render() {
  if (!isOwner()) return `<div class="card"><h3>${L('Brak dostępu', 'No access')}</h3><p class="muted">${L('Ta zakładka jest tylko dla właściciela aplikacji.', 'This tab is only for the app owner.')}</p><a class="btn" href="#/dzis">${L('Wróć', 'Go back')}</a></div>`;
  return `<header class="page-head"><div><p class="eyebrow">${L('Tylko dla Ciebie', 'Only for you')}</p><h1>Admin</h1></div></header>
  <div class="stack admin">
  <div class="grid-4 kpis adm-kpis" data-admin-stats>${kpis(null, null)}</div>
  <p class="muted small adm-note">${L(`Darmowy Supabase ma <b>dwa osobne limity</b>: <b>1 GB na pliki</b> (zdjęcia – tu wchodzą limity kont) i <b>500 MB na bazę</b> (wszystkie wpisy, ustawienia, konta). Wpisy są tekstem i zajmują mało – tysiące wpisów to kilka MB, więc realnie pierwsze skończy się miejsce na zdjęcia. Do tego 5 GB transferu miesięcznie (wyświetlanie zdjęć). Szczegóły: ${X(U.sbUsage, 'Supabase → Usage')}.`, `Free Supabase has <b>two separate limits</b>: <b>1 GB for files</b> (photos – that’s what account limits cover) and <b>500 MB for the database</b> (all entries, settings, accounts). Entries are text and tiny – thousands of them take a few MB – so photo space will realistically run out first. Plus 5 GB of transfer a month (viewing photos). Details: ${X(U.sbUsage, 'Supabase → Usage')}.`)}</p>

  <section class="card">
    <details class="adm-acc" open><summary><h3>${icon('users', 18)} ${L('Konta', 'Accounts')} <span class="muted small" data-acc-count></span></h3></summary>
    <div data-admin-users><p class="muted small">${L('Wczytywanie listy kont…', 'Loading accounts…')}</p></div>
    <p class="muted small">${L('Kliknij nagłówek kolumny, żeby posortować. Kliknij limit, żeby go zmienić (puste = domyślny: 150 MB).', 'Click a column header to sort. Click a limit to change it (empty = default: 150 MB).')}</p>
    </details>
  </section>

  <section class="card"><div class="tpl-box first"><div><h3>${icon('upload', 18)} ${L('Układ startowy dla nowych osób', 'Starting setup for new people')}</h3>
      <p class="muted small">${L('Nawyki, moduły, nazwy i kolejność zakładek z Twoich obecnych ustawień (motyw i język każdy dostaje ze swojego systemu). Dostaje je każdy, kto nie ma jeszcze własnych ustawień (goście i nowe konta). Twoje wpisy, cele i kalendarz nie są udostępniane. Bez publikacji nowe osoby dostają czysty start z kodu: 5 codziennych nawyków, niszowe zakładki wyłączone. Publikacja go zastępuje.', 'Habits, modules, tab names and order from your current settings (theme and language follow each person’s system). Everyone without their own settings yet (guests and new accounts) starts from it. Your entries, goals and calendar are not shared. Without publishing, new people get the clean start from the code: 5 daily habits, niche tabs off. Publishing replaces it.')}${db.template() ? '' : ' ' + L('Jeszcze nieopublikowany.', 'Not published yet.')}</p></div>
      <button class="btn sm" data-action="tpl-publish">${icon('upload', 16)} ${L('Opublikuj mój układ', 'Publish my setup')}</button></div>
  </section>

  <div class="adm-cols">
    <section class="card">${remindersHtml()}</section>
    <section class="card">${faqHtml()}</section>
  </div>

  <section class="card">${linksHtml()}</section>
  </div>`;
}

function kpis(stats, rows) {
  const dash = '<strong>…</strong>';
  const storage = stats ? Number(stats.storage_bytes) : rows ? rows.reduce((s, r) => s + Number(r.bytes || 0), 0) : null;
  const dbb = stats ? Number(stats.db_bytes) : null;
  const assigned = rows ? rows.reduce((s, r) => s + Number(r.quota_mb || 0), 0) : null;
  const active = rows ? rows.filter((r) => r.last_sign_in_at && Date.now() - new Date(r.last_sign_in_at) < 30 * 86400000).length : null;
  const tile = (label, main, sub, pct) => `<div class="card kpi"><small>${label}</small>${main}${pct != null ? bar(pct) : ''}<span class="muted small">${sub}</span></div>`;
  return [
    tile(L('Zdjęcia (pliki)', 'Photos (files)'), storage == null ? dash : `<strong>${fmtMB(storage)} MB</strong>`, L('z 1 GB darmowego planu', 'of the 1 GB free plan'), storage == null ? null : storage / FREE_STORAGE),
    tile(L('Baza (wpisy)', 'Database (entries)'), dbb == null ? (rows && !stats ? '<strong>–</strong>' : dash) : `<strong>${fmtMB(dbb)} MB</strong>`, rows && !stats ? L('uruchom SQL sekcja 8', 'run SQL section 8') : L('z 500 MB darmowego planu', 'of the 500 MB free plan'), dbb == null ? null : dbb / FREE_DB),
    tile(L('Konta', 'Accounts'), rows ? `<strong>${rows.length}</strong>` : dash, rows ? L(`aktywnych w 30 dni: ${active}`, `active in 30 days: ${active}`) : '&nbsp;'),
    tile(L('Przydzielone limity', 'Assigned limits'), assigned == null ? dash : `<strong>${fmtMB(assigned * 1048576)} MB</strong>`, assigned == null ? '&nbsp;' : assigned * 1048576 > FREE_STORAGE ? `<span class="late">${L('więcej niż 1 GB – OK, dopóki nie wszyscy wypełnią swój limit', 'over 1 GB – fine as long as not everyone fills theirs')}</span>` : L('suma limitów wszystkich kont', 'sum of all account limits'), assigned == null ? null : assigned * 1048576 / FREE_STORAGE),
  ].join('');
}

function remindersHtml() {
  return `<h3>${icon('bell', 18)} ${L('Do pamiętania', 'Keep in mind')}</h3>
    <ul class="adm-list small">
      <li>${L(`<b>Klucz SMTP w Brevo</b> wygasa po 90 dniach bez wysłania maila (i po ustawionym terminie). Objaw: znajomi nie dostają maili z potwierdzeniem ani resetem hasła. Naprawa: „Maile nie dochodzą” obok.`, `<b>The Brevo SMTP key</b> expires after 90 days without sending (and at its set date). Symptom: friends get no confirmation or reset emails. Fix: “Emails don’t arrive” next to this.`)}</li>
      <li>${L(`<b>Supabase usypia</b> darmowe projekty po tygodniu bez ruchu – zapobiega temu ${X(U.keepalive, 'zadanie „keepalive”')} na GitHubie (co 3 dni). Raz w miesiącu robi też commit, żeby GitHub go nie wyłączył po 60 dniach ciszy w repo.`, `<b>Supabase pauses</b> free projects after a week without traffic – the GitHub ${X(U.keepalive, '“keepalive” job')} (every 3 days) prevents it, and commits monthly so GitHub doesn’t disable it after 60 quiet days.`)}</li>
      <li>${L(`<b>Kalendarz Google</b>: aplikacja niezweryfikowana – najwyżej 100 osób może ją podłączyć, a przy łączeniu widać ostrzeżenie (Zaawansowane → Otwórz). Dostęp wygasa po 6 miesiącach nieużywania – wtedy tylko „Połącz” jeszcze raz.`, `<b>Google Calendar</b>: unverified app – at most 100 people can connect, and a warning shows when connecting (Advanced → Go to). Access lapses after 6 months unused – then just “Connect” again.`)}</li>
      <li>${L(`<b>Miejsce</b>: zdjęcia mają osobny limit 1 GB na wszystkich, a pojedynczy plik najwyżej 1 MB. Gdy suma zbliży się do 1 GB, obniż limity albo poproś o usunięcie starych zdjęć.`, `<b>Space</b>: photos share a separate 1 GB, and a single file is at most 1 MB. When the total nears 1 GB, lower limits or ask people to delete old photos.`)}</li>
      <li>${L(`<b>Kopie zapasowe</b>: darmowy Supabase ich nie robi. Włącz automatyczną kopię co tydzień w Ustawieniach → Kopia zapasowa.`, `<b>Backups</b>: free Supabase doesn’t make them. Turn on the weekly automatic backup in Settings → Backup.`)}</li>
      <li>${L(`<b>Import</b>: Strava i geocaching nie synchronizują się same – przy przyciskach importu widać datę ostatniego, a po 30 dniach przypomnienie.`, `<b>Imports</b>: Strava and geocaching don’t sync by themselves – the import buttons show the last date and remind you after 30 days.`)}</li>
      <li>${L(`<b>Stary adres</b> (…/dzien-po-dniu/) przekierowuje dzięki ${X(U.redirect, 'repozytorium dzien-po-dniu')} – nie usuwaj go.`, `<b>The old address</b> (…/dzien-po-dniu/) redirects thanks to the ${X(U.redirect, 'dzien-po-dniu repo')} – don’t delete it.`)}</li>
      <li>${L(`<b>Nowa wersja aplikacji</b> wymaga podbicia numeru w <code>sw.js</code> (CACHE), inaczej telefony mogą trzymać starą.`, `<b>A new app version</b> needs the number in <code>sw.js</code> (CACHE) bumped, or phones may keep the old one.`)}</li>
    </ul>`;
}

function faqHtml() {
  const item = (title, body) => `<details class="adm-faq"><summary>${title}</summary><div class="small">${body}</div></details>`;
  return `<h3>${icon('alert', 18)} ${L('Gdy coś nie działa', 'When something breaks')}</h3>
    ${item(L('Maile nie dochodzą (rejestracja, reset hasła)', 'Emails don’t arrive (sign-up, password reset)'), L(`1. ${X(U.brevoKeys, 'Brevo → SMTP &amp; API → SMTP')} → <b>Generate a new SMTP key</b>, skopiuj go.<br>2. ${X(U.sbSmtp, 'Supabase → Authentication → SMTP Settings')} → wklej klucz w „Password” → <b>Save changes</b>.<br>3. Test: wyloguj się i użyj „Nie pamiętasz hasła?”. Sprawdź też spam.<br>Gdy Brevo pisze o nadawcy – ${X(U.brevoSenders, 'Brevo → Senders')} (adres musi być zweryfikowany).`, `1. ${X(U.brevoKeys, 'Brevo → SMTP &amp; API → SMTP')} → <b>Generate a new SMTP key</b>, copy it.<br>2. ${X(U.sbSmtp, 'Supabase → Authentication → SMTP Settings')} → paste it into “Password” → <b>Save changes</b>.<br>3. Test: sign out and use “Forgot password?”. Also check spam.<br>If Brevo complains about the sender – ${X(U.brevoSenders, 'Brevo → Senders')} (the address must be verified).`))}
    ${item(L('Link z maila prowadzi w złe miejsce', 'The email link opens the wrong page'), L(`${X(U.sbUrls, 'Supabase → Authentication → URL Configuration')}: „Site URL” musi być <code>${U.site}</code>, a w „Redirect URLs” ten sam adres.`, `${X(U.sbUrls, 'Supabase → Authentication → URL Configuration')}: “Site URL” must be <code>${U.site}</code>, and the same address in “Redirect URLs”.`))}
    ${item(L('Nikt nie może się zalogować / „Błąd synchronizacji”', 'Nobody can sign in / “Sync error”'), L(`Najczęściej Supabase uśpił projekt: ${X(U.sbHome, 'Supabase → projekt')} → <b>Restore project</b> (kilka minut). Potem sprawdź ${X(U.keepalive, 'GitHub → Actions → keepalive')} – ostatnie uruchomienia powinny być zielone. Inne błędy: ${X(U.sbLogs, 'Supabase → Logs')}.`, `Usually Supabase paused the project: ${X(U.sbHome, 'Supabase → project')} → <b>Restore project</b> (a few minutes). Then check ${X(U.keepalive, 'GitHub → Actions → keepalive')} – recent runs should be green. Other errors: ${X(U.sbLogs, 'Supabase → Logs')}.`))}
    ${item(L('Kalendarz Google się nie łączy', 'Google Calendar won’t connect'), L(`1. ${X(U.gAudience, 'Google Cloud → Odbiorcy')}: stan publikacji „W produkcji”.<br>2. ${X(U.gClients, 'Google Cloud → Klienci')}: w kliencie OAuth jest adres strony w „Autoryzowane źródła JavaScript” i „URI przekierowania”.<br>3. Błąd serwera: ${X(U.sbFnLogs, 'Supabase → google-token → Logs')}. Klucz Google (Client secret) jest w ${X(U.sbSecrets, 'Edge Functions → Secrets')}.`, `1. ${X(U.gAudience, 'Google Cloud → Audience')}: publishing status “In production”.<br>2. ${X(U.gClients, 'Google Cloud → Clients')}: the OAuth client lists the site in “Authorised JavaScript origins” and “Redirect URIs”.<br>3. Server error: ${X(U.sbFnLogs, 'Supabase → google-token → Logs')}. The Google client secret is in ${X(U.sbSecrets, 'Edge Functions → Secrets')}.`))}
    ${item(L('Ktoś nie może dodać zdjęć', 'Someone can’t add photos'), L(`Pewnie przekroczył limit – zobacz tabelę „Konta” wyżej i zwiększ mu limit albo poproś o usunięcie starych zdjęć. Pojedynczy plik może mieć najwyżej 1 MB (aplikacja sama zmniejsza zdjęcia). Pliki: ${X(U.sbStorage, 'Supabase → Storage')}.`, `They probably hit their limit – check the “Accounts” table above and raise it, or ask them to delete old photos. A single file can be at most 1 MB (the app shrinks photos itself). Files: ${X(U.sbStorage, 'Supabase → Storage')}.`))}
    ${item(L('Strona nie pokazuje najnowszej wersji', 'The site doesn’t show the latest version'), L(`${X(U.actions, 'GitHub → Actions')}: czy ostatnia publikacja („pages build and deployment”) jest zielona. W przeglądarce Ctrl+Shift+R; na telefonie zamknij i otwórz aplikację.`, `${X(U.actions, 'GitHub → Actions')}: is the latest “pages build and deployment” green. In the browser press Ctrl+Shift+R; on the phone close and reopen the app.`))}
    ${item(L('Ktoś prosi o usunięcie konta', 'Someone asks to delete their account'), L(`${X(U.sbUsers, 'Supabase → Users')} → przy koncie „…” → <b>Delete user</b>. Wpisy i limit znikną same; zdjęcia usuń w ${X(U.sbStorage, 'Storage → media')} (folder o tym samym ID).`, `${X(U.sbUsers, 'Supabase → Users')} → “…” next to the account → <b>Delete user</b>. Entries and the limit go with it; delete photos in ${X(U.sbStorage, 'Storage → media')} (folder with the same ID).`))}
    ${item(L('Jak przywrócić dane', 'How to restore data'), L(`Ustawienia → Kopia zapasowa → <b>Wczytaj</b> plik JSON. Ustawienia (nawyki, zakładki) mają też „Poprzednie wersje ustawień”. Pełne notatki: ${X(U.handoff, 'HANDOFF.md')}.`, `Settings → Backup → <b>Restore</b> a JSON file. Settings (habits, tabs) also have “Previous settings versions”. Full notes: ${X(U.handoff, 'HANDOFF.md')}.`))}`;
}

function linksHtml() {
  const A = (href, text, sub) => `<a class="about-link" href="${href}" target="_blank" rel="noopener"><b>${text}</b><small class="muted">${sub}</small></a>`;
  return `<h3>${icon('link', 18)} ${L('Linki', 'Links')}</h3>
    <div class="adm-links">
      <div><h4>GitHub</h4>
        ${A(U.repo, L('Repozytorium', 'Repository'), L('cały kod', 'all code'))}
        ${A(U.actions, 'Actions', L('publikacje: czy nowa wersja wyszła', 'deployments: is the new version live'))}
        ${A(U.keepalive, 'Keepalive', L('budzi Supabase co 3 dni', 'wakes Supabase every 3 days'))}
        ${A(U.commits, L('Historia zmian', 'Change history'), L('wszystkie commity', 'all commits'))}
        ${A(U.pages, 'GitHub Pages', L('adres strony, publikacja', 'site address, publishing'))}
        ${A(U.redirect, L('Repo przekierowania', 'Redirect repo'), L('stary adres → nowy', 'old address → new'))}</div>
      <div><h4>Supabase</h4>
        ${A(U.sbUsers, L('Użytkownicy', 'Users'), L('konta, usuwanie, ręczne potwierdzenie', 'accounts, deleting, manual confirm'))}
        ${A(U.sbUsage, L('Zużycie', 'Usage'), L('miejsce i limity darmowego planu', 'space and free plan limits'))}
        ${A(U.sbSql, 'SQL Editor', L('nowe zapytanie', 'new query'))}
        ${A(U.sbTables, 'Table Editor', L('podgląd tabel', 'browse tables'))}
        ${A(U.sbStorage, 'Storage', L('zdjęcia (bucket media)', 'photos (media bucket)'))}
        ${A(U.sbLogs, 'Logs', L('błędy bazy i logowania', 'database and auth errors'))}</div>
      <div><h4>${L('Supabase – logowanie i funkcje', 'Supabase – auth and functions')}</h4>
        ${A(U.sbSmtp, L('Poczta (SMTP)', 'Email (SMTP)'), L('tu wklejasz klucz z Brevo', 'paste the Brevo key here'))}
        ${A(U.sbTemplates, L('Szablony maili', 'Email templates'), L('treść maili PL/EN', 'PL/EN email content'))}
        ${A(U.sbUrls, 'URL Configuration', L('adres strony dla linków z maili', 'site address for email links'))}
        ${A(U.sbFunctions, 'Edge Functions', L('google-token (kalendarz)', 'google-token (calendar)'))}
        ${A(U.sbSecrets, L('Sekrety funkcji', 'Function secrets'), L('klucz Google (Client secret)', 'Google client secret'))}
        ${A(U.sbApi, L('Klucze API', 'API keys'), L('publiczny klucz anon w config.js', 'public anon key in config.js'))}</div>
      <div><h4>${L('Poczta i Google', 'Email and Google')}</h4>
        ${A(U.brevoKeys, L('Brevo – klucze SMTP', 'Brevo – SMTP keys'), L('nowy klucz, gdy maile nie dochodzą', 'new key when emails stop'))}
        ${A(U.brevoSenders, L('Brevo – nadawcy', 'Brevo – senders'), L('zweryfikowany adres nadawcy', 'verified sender address'))}
        ${A(U.brevo, 'Brevo', L('statystyki wysłanych maili', 'sent email stats'))}
        ${A(U.gAuth, 'Google Cloud', L('ekran zgody OAuth', 'OAuth consent screen'))}
        ${A(U.gClients, L('Google – klienci OAuth', 'Google – OAuth clients'), L('adresy strony, Client ID', 'site addresses, Client ID'))}
        ${A(U.gCalApi, 'Google Calendar API', L('musi być włączone', 'must be enabled'))}</div>
      <div><h4>${L('Pliki i inne', 'Files and other')}</h4>
        ${A(U.handoff, 'HANDOFF.md', L('notatki o całej aplikacji', 'notes about the whole app'))}
        ${A(U.schema, 'schema.sql', L('baza, limity, uprawnienia', 'database, limits, permissions'))}
        ${A(U.mails, 'email-templates.md', L('szablony do wklejenia', 'templates to paste'))}
        ${A(U.readme, 'README.md', L('instalacja od zera', 'setup from scratch'))}
        ${A(U.strava, L('Strava – archiwum', 'Strava – archive'), L('plik do importu aktywności', 'file for importing activities'))}
        ${A(U.pq, 'Pocket Queries', L('plik do importu skrytek', 'file for importing caches'))}</div>
    </div>`;
}

export function mount(el, p, ctx) {
  if (!isOwner()) return;
  loadAdmin(el);
  el.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-action="tpl-publish"]')) return;
    if (!confirm(L('Opublikować obecny układ jako start dla nowych osób?', 'Publish your current setup as the start for new people?'))) return;
    try { await db.publishTemplate(settings()); toast(L('Opublikowano układ startowy', 'Starting setup published')); ctx.rerender(); }
    catch (err) { toast(/app_defaults|relation|schema cache/i.test(err.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql (sekcja 4).', 'First run the SQL from supabase/schema.sql (section 4) in Supabase.') : err.message, 7000); }
  });
}

// Sortowanie tabeli kont (pamiętane do przeładowania strony)
let sortBy = 'bytes', sortDir = -1;
const COLS = [
  ['email', () => L('Konto', 'Account')], ['created_at', () => L('Od', 'Since')], ['last_sign_in_at', () => L('Ostatnio', 'Last seen')],
  ['records', () => L('Wpisy', 'Entries')], ['bytes', () => L('Zdjęcia', 'Photos')], ['quota_mb', () => L('Limit', 'Limit')],
];

async function loadAdmin(el) {
  const box = el.querySelector('[data-admin-users]'), kp = el.querySelector('[data-admin-stats]');
  if (!box) return;
  let rows, stats = null;
  try { rows = await db.rpc('admin_users'); }
  catch (e) { box.innerHTML = `<p class="small late">${/admin_users|schema cache|function/i.test(e.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql, sekcja 7.', 'First run the SQL from supabase/schema.sql, section 7, in Supabase.') : esc(e.message)}</p>`; return; }
  try { stats = (await db.rpc('admin_stats'))?.[0] || null; } catch { stats = null; }
  if (kp) kp.innerHTML = kpis(stats, rows);
  const cnt = el.querySelector('[data-acc-count]'); if (cnt) cnt.textContent = `(${rows.length})`;
  const draw = () => {
    const val = (r) => { const v = r[sortBy]; return ['records', 'bytes', 'quota_mb'].includes(sortBy) ? Number(v || 0) : sortBy === 'email' ? String(v || '') : v ? new Date(v).getTime() : 0; };
    const sorted = [...rows].sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : 0) * sortDir; });
    const d = (t) => (t ? new Date(t).toLocaleDateString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
    box.innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr>${COLS.map(([k, l]) => `<th><button type="button" class="adm-sort${sortBy === k ? ' on' : ''}" data-sort="${k}">${l()}${sortBy === k ? (sortDir > 0 ? ' ↑' : ' ↓') : ''}</button></th>`).join('')}</tr></thead><tbody>
      ${sorted.map((r) => { const used = Number(r.bytes || 0), q = Number(r.quota_mb) || 0, pct = q ? used / (q * 1048576) : 0; const lb = (i) => esc(COLS[i][1]()); return `<tr><td data-l="${lb(0)}">${esc(r.email || '–')}</td><td data-l="${lb(1)}">${d(r.created_at)}</td><td data-l="${lb(2)}">${d(r.last_sign_in_at)}</td><td data-l="${lb(3)}">${Number(r.records || 0).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB')}</td>
        <td data-l="${lb(4)}"><div class="adm-use"><span>${fmtMB(used)} MB</span>${bar(pct)}</div></td>
        <td data-l="${lb(5)}"><button class="btn ghost sm" data-quota="${esc(r.id)}" data-mb="${q || ''}" aria-label="${esc(`${L('Zmień limit', 'Change limit')}: ${r.email || ''}`)}">${q ? `${q} MB` : '–'}</button></td></tr>`; }).join('')}
      </tbody></table></div>`;
    box.querySelectorAll('[data-sort]').forEach((b) => {
      b.onclick = () => { const k = b.dataset.sort; if (sortBy === k) sortDir = -sortDir; else { sortBy = k; sortDir = k === 'email' ? 1 : -1; } draw(); };
    });
    box.querySelectorAll('[data-quota]').forEach((b) => {
      b.onclick = async () => {
        const v = prompt(L('Nowy limit zdjęć w MB (10–2000). Puste = domyślny.', 'New photo limit in MB (10–2000). Empty = default.'), b.dataset.mb);
        if (v === null) return;
        const n = v.trim() === '' ? null : Math.round(Number(v));
        if (n !== null && !(n >= 10 && n <= 2000)) { toast(L('Podaj liczbę od 10 do 2000', 'Enter a number from 10 to 2000')); return; }
        try { await db.rpc('admin_set_quota', { uid: b.dataset.quota, mb: n }); toast(L('Limit zmieniony', 'Limit changed')); loadAdmin(el); }
        catch (e) { toast(e.message, 6000); }
      };
    });
  };
  draw();
}
