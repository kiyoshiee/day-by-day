// Widok "Admin" – osobna zakładka widoczna tylko dla właściciela (nie da się jej wyłączyć ani przenieść).
// Konta i ich limity, układ startowy dla nowych osób, przypomnienia, FAQ awarii i linki do paneli.
// Dane kont zwraca funkcja admin_users() w bazie, która sama sprawdza, czy pyta właściciel (supabase/schema.sql, sekcja 7).

import * as db from '../db.js';
import { settings } from '../model.js';
import { icon, toast } from '../ui.js';
import { esc } from '../util.js';
import { L, getLang, plural } from '../i18n.js';
import { GITHUB_REPO, SUPABASE_URL } from '../config.js';
import { isOwner } from '../owner.js';

export function render() {
  if (!isOwner()) return `<div class="card"><h2>${L('Brak dostępu', 'No access')}</h2><p class="muted">${L('Ta zakładka jest tylko dla właściciela aplikacji.', 'This tab is only for the app owner.')}</p><a class="btn" href="#/dzis">${L('Wróć', 'Go back')}</a></div>`;
  return `<header class="page-head"><div><p class="eyebrow">${L('Tylko dla Ciebie', 'Only for you')}</p><h1>Admin</h1></div></header>
  ${adminCard()}`;
}

export function mount(el, p, ctx) {
  if (!isOwner()) return;
  loadAdminUsers(el);
  el.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-action="tpl-publish"]')) return;
      if (!confirm(L('Opublikować obecny układ jako start dla nowych osób?', 'Publish your current setup as the start for new people?'))) return;
      try { await db.publishTemplate(settings()); toast(L('Opublikowano układ startowy', 'Starting setup published')); ctx.rerender(); }
      catch (err) { toast(/app_defaults|relation|schema cache/i.test(err.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql (sekcja 4).', 'First run the SQL from supabase/schema.sql (section 4) in Supabase.') : err.message, 7000); }
  });
}

// ---------- Panel administratora (tylko właściciel) ----------
function adminCard() {
  const gh = `https://github.com/${GITHUB_REPO}`;
  const sbRef = (SUPABASE_URL.match(/https:\/\/([^.]+)\./) || [])[1];
  const sb = sbRef ? `https://supabase.com/dashboard/project/${sbRef}` : 'https://supabase.com/dashboard';
  const file = (p) => `${gh}/blob/main/${p}`;
  const A = (href, text, sub) => `<a class="about-link" href="${href}" target="_blank" rel="noopener"><b>${text}</b><small class="muted">${sub}</small></a>`;
  const item = (title, body) => `<details class="adm-faq"><summary>${title}</summary><div class="small">${body}</div></details>`;
  return `<div class="stack admin">
  <section class="card">
    <h2>${icon('users', 20)} ${L('Konta', 'Accounts')}</h2>
    <div data-admin-users><p class="muted small">${L('Wczytuję listę kont…', 'Loading accounts…')}</p></div>
    <p class="muted small">${L('Domyślny limit zdjęć: 150 MB na konto (Twoje: 900 MB). Darmowy Supabase ma 1 GB na wszystkich i 500 MB bazy – zerknij tu od czasu do czasu.', 'Default photo limit: 150 MB per account (yours: 900 MB). Free Supabase has 1 GB for everyone and a 500 MB database – check here now and then.')}</p>
  </section>
  <section class="card"><div class="tpl-box first"><div><h2>${icon('upload', 20)} ${L('Układ startowy dla nowych osób', 'Starting setup for new people')}</h2>
      <p class="muted small">${L('Nawyki, moduły, nazwy i kolejność zakładek, motyw i język z Twoich obecnych ustawień. Dostaje je każdy, kto nie ma jeszcze własnych ustawień (goście i nowe konta). Twoje wpisy, cele i kalendarz nie są udostępniane.', 'Habits, modules, tab names and order, theme and language from your current settings. Everyone without their own settings yet (guests and new accounts) starts from it. Your entries, goals and calendar are not shared.')}${db.template() ? '' : ' ' + L('Jeszcze nieopublikowany.', 'Not published yet.')}</p></div>
      <button class="btn sm" data-action="tpl-publish">${icon('upload', 16)} ${L('Opublikuj mój układ', 'Publish my setup')}</button></div>
  </section>
  <div class="adm-cols">
    <section class="card">
        <h2>${icon('bell', 20)} ${L('Do pamiętania', 'Keep in mind')}</h2>
        <ul class="adm-list small">
          <li>${L('<b>Klucz SMTP w Brevo</b> wygasa po 90 dniach bez wysłania maila (i po ustawionym terminie). Objaw: znajomi nie dostają maili z potwierdzeniem ani resetem hasła.', '<b>The Brevo SMTP key</b> expires after 90 days without sending (and at its set date). Symptom: friends get no confirmation or reset emails.')}</li>
          <li>${L('<b>Supabase usypia</b> darmowe projekty po tygodniu bez ruchu – zapobiega temu zadanie „keepalive” na GitHubie (co 3 dni). Raz w miesiącu robi też commit, żeby GitHub go nie wyłączył.', '<b>Supabase pauses</b> free projects after a week without traffic – the GitHub “keepalive” job (every 3 days) prevents it, and commits monthly so GitHub doesn’t disable it.')}</li>
          <li>${L('<b>Kalendarz Google</b>: aplikacja niezweryfikowana – najwyżej 100 osób może ją podłączyć; klucz dostępu znika po 6 miesiącach nieużywania (wtedy tylko „Połącz” jeszcze raz).', '<b>Google Calendar</b>: unverified app – at most 100 people can connect; access lapses after 6 months unused (then just “Connect” again).')}</li>
          <li>${L('<b>Kopie zapasowe</b>: darmowy Supabase ich nie robi. Włącz automatyczną kopię co tydzień w karcie „Kopia zapasowa”.', '<b>Backups</b>: free Supabase doesn’t make them. Turn on the weekly automatic backup in the “Backup” card.')}</li>
          <li>${L('<b>Stary adres</b> (…/dzien-po-dniu/) przekierowuje dzięki repozytorium <code>dzien-po-dniu</code> – nie usuwaj go.', '<b>The old address</b> (…/dzien-po-dniu/) redirects thanks to the <code>dzien-po-dniu</code> repo – don’t delete it.')}</li>
        </ul>
    </section>
    <section class="card">
        <h2>${icon('alert', 20)} ${L('Gdy coś nie działa', 'When something breaks')}</h2>
        ${item(L('Maile nie dochodzą (rejestracja, reset hasła)', 'Emails don’t arrive (sign-up, password reset)'), L('1. Brevo → SMTP &amp; API → SMTP → <b>Generate a new SMTP key</b>. 2. Supabase → Authentication → SMTP Settings → wklej klucz w „Password” → Save. 3. Test: „Nie pamiętasz hasła?”. Sprawdź też folder spam.', '1. Brevo → SMTP &amp; API → SMTP → <b>Generate a new SMTP key</b>. 2. Supabase → Authentication → SMTP Settings → paste it into “Password” → Save. 3. Test with “Forgot password?”. Also check spam.'))}
        ${item(L('Nikt nie może się zalogować / „Błąd synchronizacji”', 'Nobody can sign in / “Sync error”'), L('Najczęściej Supabase uśpił projekt. Supabase → projekt → <b>Restore project</b>. Potem sprawdź na GitHubie → Actions, czy zadanie „keepalive” działa (zielone).', 'Usually Supabase paused the project. Supabase → project → <b>Restore project</b>. Then check GitHub → Actions that the “keepalive” job is green.'))}
        ${item(L('Kalendarz Google się nie łączy', 'Google Calendar won’t connect'), L('Sprawdź w Google Cloud, czy aplikacja jest „W produkcji” (Odbiorcy). Gdy błąd serwera kalendarza – Supabase → Edge Functions → google-token → Logs. Klucz Google (Client secret) jest w Supabase → Edge Functions → Secrets.', 'Check in Google Cloud that the app is “In production” (Audience). On a calendar server error – Supabase → Edge Functions → google-token → Logs. The Google client secret is in Supabase → Edge Functions → Secrets.'))}
        ${item(L('Ktoś nie może dodać zdjęć', 'Someone can’t add photos'), L('Pewnie przekroczył limit miejsca – zobacz w tabeli „Konta” wyżej i zwiększ mu limit albo poproś o usunięcie starych zdjęć. Pojedynczy plik może mieć najwyżej 1 MB (aplikacja sama zmniejsza zdjęcia).', 'They probably hit their space limit – check the “Accounts” table above and raise it, or ask them to delete old photos. A single file can be at most 1 MB (the app shrinks photos itself).'))}
        ${item(L('Strona nie pokazuje najnowszej wersji', 'The site doesn’t show the latest version'), L('GitHub → Actions: czy ostatnia publikacja jest zielona. W przeglądarce Ctrl+Shift+R; na telefonie zamknij i otwórz aplikację.', 'GitHub → Actions: is the latest deployment green. In the browser press Ctrl+Shift+R; on the phone close and reopen the app.'))}
        ${item(L('Jak przywrócić dane', 'How to restore data'), L('Ustawienia → Kopia zapasowa → <b>Wczytaj</b> plik JSON. Ustawienia (nawyki, zakładki) mają też „Poprzednie wersje ustawień”. Pełne instrukcje: plik HANDOFF.md w repozytorium.', 'Settings → Backup → <b>Restore</b> a JSON file. Settings (habits, tabs) also have “Previous settings versions”. Full notes: HANDOFF.md in the repo.'))}
    </section>
  </div>
  <section class="card"><h2>${icon('link', 20)} ${L('Linki', 'Links')}</h2>
    <div class="about-cols">
      <div><h4>GitHub</h4>
        ${A(gh, L('Repozytorium', 'Repository'), L('cały kod, historia zmian', 'all code, change history'))}
        ${A(`${gh}/actions`, L('Publikacje i keepalive', 'Deployments and keepalive'), L('czy nowa wersja wyszła, czy keepalive działa', 'is the new version live, is keepalive running'))}
        ${A(`${gh}/settings/pages`, 'GitHub Pages', L('adres strony, publikacja', 'site address, publishing'))}
        ${A(file('HANDOFF.md'), 'HANDOFF.md', L('notatki o całej aplikacji', 'notes about the whole app'))}</div>
      <div><h4>Supabase</h4>
        ${A(`${sb}/auth/users`, L('Użytkownicy', 'Users'), L('konta, ręczny reset, usuwanie', 'accounts, manual reset, deleting'))}
        ${A(`${sb}/auth/smtp`, L('Poczta (SMTP)', 'Email (SMTP)'), L('klucz z Brevo', 'the Brevo key'))}
        ${A(`${sb}/settings/usage`, L('Zużycie', 'Usage'), L('miejsce, limity darmowego planu', 'space, free plan limits'))}
        ${A(`${sb}/functions`, 'Edge Functions', L('kalendarz Google, logi', 'Google Calendar, logs'))}</div>
      <div><h4>${L('Inne', 'Other')}</h4>
        ${A('https://app.brevo.com/settings/keys/smtp', L('Brevo – klucze SMTP', 'Brevo – SMTP keys'), L('nowy klucz, gdy maile nie dochodzą', 'new key when emails stop'))}
        ${A('https://console.cloud.google.com/auth/overview', 'Google Cloud', L('kalendarz: klient OAuth, publikacja', 'calendar: OAuth client, publishing'))}
        ${A(file('supabase/schema.sql'), 'schema.sql', L('cała baza, limity, uprawnienia', 'database, limits, permissions'))}
        ${A(file('supabase/email-templates.md'), L('Szablony maili', 'Email templates'), L('do wklejenia w Supabase', 'to paste into Supabase'))}</div>
  </div>
  </section>
  </div>`;
}
async function loadAdminUsers(el) {
  const box = el.querySelector('[data-admin-users]');
  if (!box) return;
  let rows;
  try { rows = await db.rpc('admin_users'); }
  catch (e) { box.innerHTML = `<p class="small late">${/admin_users|schema cache|function/i.test(e.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql, sekcja 7.', 'First run the SQL from supabase/schema.sql, section 7, in Supabase.') : esc(e.message)}</p>`; return; }
  const mb = (b) => (b / 1048576).toLocaleString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { maximumFractionDigits: 1 });
  const d = (t) => (t ? new Date(t).toLocaleDateString(getLang() === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
  const total = rows.reduce((s, r) => s + Number(r.bytes || 0), 0);
  box.innerHTML = `<div class="adm-table-wrap"><table class="adm-table"><thead><tr><th>${L('Konto', 'Account')}</th><th>${L('Od', 'Since')}</th><th>${L('Ostatnio', 'Last seen')}</th><th>${L('Wpisy', 'Entries')}</th><th>${L('Zdjęcia', 'Photos')}</th><th>${L('Limit', 'Limit')}</th></tr></thead><tbody>
    ${rows.map((r) => { const used = Number(r.bytes || 0), pct = used / (r.quota_mb * 1048576); return `<tr><td>${esc(r.email || '–')}</td><td>${d(r.created_at)}</td><td>${d(r.last_sign_in_at)}</td><td>${Number(r.records || 0).toLocaleString()}</td>
      <td><div class="adm-use"><span>${mb(used)} MB</span><span class="pbar"><span style="width:${Math.min(100, Math.round(pct * 100))}%;background:${pct > 0.9 ? '#ef4444' : pct > 0.7 ? '#f5a524' : 'var(--accent)'}"></span></span></div></td>
      <td><button class="btn ghost sm" data-quota="${r.id}" data-mb="${r.quota_mb}">${r.quota_mb} MB</button></td></tr>`; }).join('')}
    </tbody></table></div>
    <p class="muted small">${L(`Razem: ${rows.length} ${plural(rows.length, 'konto', 'konta', 'kont')}, ${mb(total)} MB zdjęć z 1024 MB.`, `Total: ${rows.length} accounts, ${mb(total)} MB of photos out of 1024 MB.`)}</p>`;
  box.querySelectorAll('[data-quota]').forEach((b) => {
    b.onclick = async () => {
      const v = prompt(L('Nowy limit zdjęć w MB (10–2000). Puste = domyślny.', 'New photo limit in MB (10–2000). Empty = default.'), b.dataset.mb);
      if (v === null) return;
      const n = v.trim() === '' ? null : Math.round(Number(v));
      if (n !== null && !(n >= 10 && n <= 2000)) { toast(L('Podaj liczbę od 10 do 2000', 'Enter a number from 10 to 2000')); return; }
      try { await db.rpc('admin_set_quota', { uid: b.dataset.quota, mb: n }); toast(L('Limit zmieniony', 'Limit changed')); loadAdminUsers(el); }
      catch (e) { toast(e.message, 6000); }
    };
  });
}

// Flagi jako SVG (Windows nie wyświetla emoji flag, tylko litery)
