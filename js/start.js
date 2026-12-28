// Pierwsze kroki: karta „Zacznij” na Dziś (dla osób bez konta, do zamknięcia) oraz instalacja
// aplikacji na telefonie – ta sama instrukcja jest w Ustawieniach → O aplikacji.

import * as db from './db.js';
import * as M from './model.js';
import { icon, toast } from './ui.js';
import { esc } from './util.js';
import { L, APP_NAME } from './i18n.js';
import { APK_URL, APK } from './config.js';

// ---------- Instalacja (PWA) ----------
// Chrome / Edge / Opera / Samsung Internet zgłaszają "beforeinstallprompt" – wtedy jest przycisk „Zainstaluj”.
// Na iPhonie instalacja jest tylko z Safari: Udostępnij → Do ekranu początkowego.
let installEvt = null;
const readyFns = new Set();
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; readyFns.forEach((f) => f()); });
export const onInstallReady = (fn) => readyFns.add(fn);
// Wersja na Androida z limitami czasu (WebView) dopisuje się do user agenta
export const inApk = () => / DayByDayAndroid\//.test(navigator.userAgent);
export const installed = () => inApk() || window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
// Gdzie leżą dane bez konta: w aplikacji nie ma mowy o przeglądarce
export const here = () => (inApk() ? { pl: 'na tym telefonie', en: 'on this phone' } : installed() ? { pl: 'na tym urządzeniu', en: 'on this device' } : { pl: 'w tej przeglądarce', en: 'in this browser' });
// Menu w telefonie: z boku (domyślnie) albo na dole
export const navMode = () => { try { return localStorage.getItem('dpd.nav') === 'bottom' ? 'bottom' : 'drawer'; } catch { return 'drawer'; } };
export const appUrl = () => location.origin + location.pathname;
// iPad przedstawia się jako Mac, ale ma ekran dotykowy
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

export async function promptInstall() {
  if (!installEvt) return false;
  installEvt.prompt();
  try { await installEvt.userChoice; } finally { installEvt = null; }
  return true;
}
export const copyAppUrl = () => navigator.clipboard?.writeText(appUrl()).then(() => toast(L('Skopiowano adres', 'Address copied')), () => {});

// Wersja na Androida (dział w Ustawieniach, tylko w przeglądarce): na telefonie przycisk, na komputerze kod QR
export const hasApk = () => !!APK_URL && !inApk() && !isIOS();
export function apkHtml() {
  const phone = /android/i.test(navigator.userAgent), file = `href="${esc(APK_URL)}" target="_blank" rel="noopener"`;
  return `<section class="card apk-card"><div><p>${L('To samo Day by Day, tylko z widżetami, powiadomieniami przy zamkniętej aplikacji i limitami czasu na wybrane aplikacje.', 'The same Day by Day, plus widgets, notifications when it’s closed and time limits for apps you choose.')}</p>
      <p class="muted small">${L(`Wersja ${APK.name}, Android 9 lub nowszy.`, `Version ${APK.name}, Android 9 or newer.`)}</p>
      ${phone ? `<a class="btn" ${file}>${icon('download', 18)} ${L('Pobierz', 'Download')}</a>` : `<p>${L('Zeskanuj kod telefonem.', 'Scan the code with your phone.')} <a class="small" ${file}>${L('Pobierz tutaj', 'Download here')}</a></p>`}</div>
      ${phone ? '' : `<img src="icons/apk-qr.svg" width="148" height="148" alt="${L('Kod QR do pobrania aplikacji', 'QR code to download the app')}">`}</section>
    <section class="card"><h3>${L('Instalacja', 'Installation')}</h3><ol class="steps-list small install-steps">
      <li>${L('Otwórz pobrany plik i zezwól przeglądarce na instalowanie aplikacji.', 'Open the downloaded file and allow your browser to install apps.')}</li>
      <li>${L('Gdy Play Protect ostrzeże, wybierz <b>Więcej szczegółów</b>, potem <b>Zainstaluj mimo to</b>. Aplikacja nie jest ze Sklepu Play.', 'If Play Protect warns you, choose <b>More details</b>, then <b>Install anyway</b>. The app is not from the Play Store.')}</li>
      <li>${L('Zaloguj się tym samym adresem e-mail. Bez konta wcześniej przenieś dane kopią zapasową.', 'Sign in with the same email. Without an account, move your data with a backup first.')}</li>
    </ol></section>`;
}

// Aplikacja na telefon (karta „Zacznij” i Ustawienia → O aplikacji): najpierw plik APK,
// skrót z przeglądarki jako zwinięta alternatywa. Na iPhonie jest tylko skrót.
export function phoneAppHtml() {
  const phone = /android/i.test(navigator.userAgent), ios = isIOS();
  // Safari i ikona na iPhonie mają osobną pamięć: bez konta wpisy zostałyby w Safari
  const accFirst = ios && !db.sync.user && db.hasRemoteConfig();
  const steps = `<ol class="steps-list small install-steps">
      ${accFirst ? `<li>${L('Najpierw <a href="#/ustawienia?s=konto">załóż konto</a>. Aplikacja z ikony ma na iPhonie osobną pamięć, więc bez konta wpisy z Safari się w niej nie pojawią.', 'First <a href="#/ustawienia?s=konto">create an account</a>. On iPhone the app opened from its icon has its own storage, so without an account your Safari entries won’t show up there.')}</li>` : ''}
      ${phone || ios ? '' : `<li>${L('Otwórz na telefonie adres', 'On your phone open')} <button type="button" class="link-btn" data-action="copy-url"><b>${esc(appUrl().replace(/^https?:\/\//, ''))}</b></button></li>`}
      ${ios ? '' : `<li><b>Android</b>: ${L('menu przeglądarki, potem <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>.', 'browser menu, then <b>Install app</b> or <b>Add to Home Screen</b>.')}</li>`}
      ${phone ? '' : `<li><b>iPhone</b> (${L('tylko Safari', 'Safari only')}): ${L('przycisk <b>Udostępnij</b>, potem <b>Do ekranu początkowego</b>.', '<b>Share</b> button, then <b>Add to Home Screen</b>.')}</li>`}
      <li>${L('Otwórz aplikację z ikony. Jeśli masz konto, zaloguj się i wszystko już tam będzie.', 'Open the app from its icon. If you have an account, sign in and everything will be there.')}</li>
    </ol>`;
  const inst = installed(), using = `<p class="muted small">${L('Korzystasz ze skrótu z przeglądarki. Nowe wersje wczytują się same.', 'You are using the browser shortcut. New versions load by themselves.')}</p>`;
  if (!hasApk()) return inst ? using : `<p>${L('Dostajesz ikonę na ekranie i aplikację bez paska przeglądarki. Działa też bez internetu.', 'You get an icon on your home screen and no browser bar. It works without internet too.')}</p>${steps}`;
  const file = `href="${esc(APK_URL)}" target="_blank" rel="noopener"`;
  return `<div class="get-app"><div><p>${L('Dostajesz widżety na ekran główny i limity na aplikacje, które za bardzo wciągają. Powiadomienia też działają pewniej.', 'You get home screen widgets and limits for the apps that eat up your time. Notifications are more reliable too.')}</p>
      ${phone ? `<div class="get-btns"><a class="btn" ${file}>${icon('download', 18)} ${L('Pobierz na Androida', 'Download for Android')}</a></div>` : `<p>${L('Zeskanuj kod telefonem z Androidem.', 'Scan the code with your Android phone.')}</p>`}
      <p class="muted small">${L(`Wersja ${APK.name}, Android 9 lub nowszy.`, `Version ${APK.name}, Android 9 or newer.`)} <a href="#/ustawienia?s=android">${L('Jak zainstalować', 'How to install')}</a></p></div>
      ${phone ? '' : `<img src="icons/apk-qr.svg" width="112" height="112" alt="${L('Kod QR do pobrania aplikacji', 'QR code to download the app')}">`}</div>
    ${inst ? using : `<details class="install-more"><summary class="small muted">${phone ? L('Inny sposób: skrót z przeglądarki', 'Another way: browser shortcut') : L('iPhone albo skrót z przeglądarki', 'iPhone or browser shortcut')}</summary>
    <p class="muted small">${L('Też działa bez internetu, ale nie ma widżetów ani limitów czasu. Powiadomienia mogą się spóźniać.', 'It works without internet too, but has no widgets or time limits. Notifications can be late.')}</p>
    ${installEvt ? `<div class="form-actions left"><button type="button" class="btn ghost sm" data-action="install">${icon('download', 16)} ${L('Zainstaluj skrót', 'Install shortcut')}</button></div>` : ''}
    ${steps}</details>`}`;
}

// ---------- Karta „Zacznij” ----------
const START_KEY = 'dpd.startDone';
const NEW_KEY = 'dpd.startNew'; // konto założone na tym urządzeniu: karta zostaje, żeby wybrać zakładki i nawyki
export const markNew = () => { try { localStorage.setItem(NEW_KEY, '1'); } catch { /* brak */ } };
const fresh = () => !!localStorage.getItem(NEW_KEY) && db.allRecords().filter((r) => !r.deleted && !/^settings/.test(r.kind || r.id)).length < 5;
export const showStart = () => !localStorage.getItem(START_KEY) && (!db.sync.user || fresh());

// Zakładki do wyboru na starcie (Aktywności włączają też Bieganie, Rower i Ciało – jak w Ustawieniach)
const START_MODULES = ['kalendarz', 'zakupy', 'notatki', 'kuchnia', 'finanse', 'muzyka', 'aktywnosci', 'sekunda', 'podroze', 'ludzie', 'jezyk', 'magia', 'geo'];
const moduleKeys = (k) => (k === 'aktywnosci' ? ['bieganie', 'rower', 'aktywnosci', 'cialo'] : [k]);

const chip = (attr, key, on, label) => `<button type="button" class="pill${on ? ' on' : ''}" ${attr}="${esc(key)}" aria-pressed="${on}">${on ? icon('check', 14) : ''}${esc(label)}</button>`;

// Opis aplikacji dla kogoś, kto dostał sam link
function aboutHtml() {
  const items = [
    ['today', L('Twój dzień', 'Your day'), L('Nawyki, zadania, kalendarz i notatki. Wieczorem zapisujesz nastrój i to, jak minął dzień.', 'Habits, tasks, calendar and notes. In the evening you log your mood and how the day went.')],
    ['target', L('Cele i nauka', 'Goals and learning'), L('Cele na cały rok, np. kilometry albo liczba ugotowanych dań. Do tego dziennik nauki języka i powtórki słówek.', 'Goals for the year, like kilometres run or dishes cooked. Plus a language study log and word reviews.')],
    ['wallet', L('Finanse', 'Finances'), L('Wydatki, przychody i budżety. Widzisz, na co idą pieniądze i ile zostało do końca miesiąca.', 'Spending, income and budgets. You see where your money goes and what’s left for the month.')],
    ['cook', L('Kuchnia i zakupy', 'Kitchen and shopping'), L('Twoje przepisy i dania ze zdjęciami. Składniki z przepisu dodasz od razu do listy zakupów.', 'Your recipes and photos of what you cooked. Ingredients go straight from a recipe to your shopping list.')],
    ['music', L('Muzyka', 'Music'), L('Zbiera to, czego słuchasz na Spotify. Możesz wybrać piosenkę dnia i sprawdzić, co leci u Ciebie najczęściej.', 'Collects what you play on Spotify. Pick a song of the day and check what you listen to most.')],
    ['camera', L('Wspomnienia', 'Memories'), L('Zdjęcie z każdego dnia, mapa podróży i przypomnienie, co działo się tego dnia przed laty.', 'A photo for every day, a map of your travels and a look back at this day in past years.')],
  ];
  return `<div class="start-about">
      <h4>${L(`Czym jest ${APP_NAME()}?`, `What is ${APP_NAME()}?`)}</h4>
      <p>${L('To Twój prywatny dziennik całego życia. Codziennie zapisujesz po trochu, a z czasem robią się z tego wykresy, rekordy i podsumowanie roku.', 'It’s your own private log of your whole life. You add a little every day, and over time it turns into charts, records and a year in review.')}</p>
      <ul>${items.map(([ic, t, d]) => `<li>${icon(ic, 22)}<div><b>${t}</b><p>${d}</p></div></li>`).join('')}</ul>
      <p class="muted small">${L('Są też zakładki na treningi (np. ze Stravy), urodziny bliskich, geocaching i magię karcianą. Włączasz tylko te, których używasz. Aplikacja działa bez internetu i nie ma reklam.', 'There are also tabs for workouts (from Strava, for example), birthdays, geocaching and card magic. Turn on only the ones you use. The app works offline and has no ads.')}</p>
    </div>`;
}

export function startCard() {
  if (!showStart()) return '';
  const s = M.settings();
  const lang = s.lang === 'pl' ? 'pl' : 'en';
  const mods = START_MODULES.map((k) => chip('data-start-mod', k, s.modules[moduleKeys(k)[0]] !== false, M.MODULES[k].label)).join('');
  const habits = s.habits.filter((h) => !M.habitModule(h)).map((h) => chip('data-start-habit', h.id, h.active !== false, h.name)).join('');
  const user = db.sync.user, account = !user && db.hasRemoteConfig();
  return `<section class="card start-card" aria-labelledby="start-h">
    <div class="start-top"><h3 id="start-h">${user ? L('Konto gotowe. Wybierz, czego używasz', 'Your account is ready. Pick what you use') : L('Zacznij tutaj', 'Start here')}</h3>
      <div class="start-opts">
        <div class="start-opt"><span>${L('Język', 'Language')}</span><div class="pills start-lang" role="group" aria-label="${L('Język', 'Language')}">${[['pl', 'Polski'], ['en', 'English']].map(([k, l]) => `<button type="button" class="pill${lang === k ? ' on' : ''}" data-start-lang="${k}" aria-pressed="${lang === k}">${l}</button>`).join('')}</div></div>
        <div class="start-opt start-nav"><span>Menu</span><div class="pills start-lang" role="group" aria-label="${L('Menu w telefonie', 'Phone menu')}">${[['drawer', L('Z boku', 'Side')], ['bottom', L('Na dole', 'Bottom')]].map(([k, l]) => `<button type="button" class="pill${navMode() === k ? ' on' : ''}" data-start-nav="${k}" aria-pressed="${navMode() === k}">${l}</button>`).join('')}</div></div>
      </div>
      <button type="button" class="icon-btn sm" data-start="close" aria-label="${L('Zamknij kartę', 'Close this card')}" title="${L('Zamknij', 'Close')}">${icon('close', 16)}</button></div>
    ${user ? '' : aboutHtml()}
    ${account ? `<div class="start-acc">
      <h4>${L('Załóż konto', 'Create an account')}</h4>
      <p>${L('Z kontem otworzysz swoje wpisy na telefonie i komputerze, a po zmianie telefonu nic nie zginie.', 'With an account you can open your entries on your phone and computer, and nothing gets lost when you change phones.')}</p>
      <div class="start-btns"><a class="btn" href="#/ustawienia?s=konto">${L('Załóż konto', 'Create account')}</a><a class="btn ghost" href="#/ustawienia?s=konto&tryb=login">${L('Mam już konto', 'I have an account')}</a></div>
      <p class="muted small">${L(`Możesz też zacząć bez konta i założyć je później. Na razie wpisy będą tylko ${here().pl}.`, `You can also start without one and sign up later. Until then your entries are only ${here().en}.`)}</p>
    </div>` : ''}
    ${inApk() || (installed() && !hasApk()) ? '' : `<div class="start-app"><h4>${hasApk() ? L('Pobierz aplikację', 'Get the app') : L('Aplikacja na telefonie', 'App on your phone')}</h4>${phoneAppHtml()}</div>`}
    <div class="start-steps">
      <div class="start-step"><h4>${L('Zakładki', 'Tabs')}</h4>
        <p class="muted small">${L('Wybierz te, z których chcesz korzystać. Resztę włączysz później.', 'Pick the ones you want to use. You can turn the rest on later.')}</p>
        <div class="pills">${mods}</div></div>
      <div class="start-step"><h4>${L('Codzienne nawyki', 'Daily habits')}</h4>
        <p class="muted small">${L('Odhaczasz je codziennie na ekranie Dziś. Swoje dodasz w <a href="#/ustawienia?s=nawyki">Ustawieniach</a>.', 'You tick them off every day on Today. Add your own in <a href="#/ustawienia?s=nawyki">Settings</a>.')}</p>
        <div class="pills">${habits}</div></div>
    </div>
    <div class="form-actions left"><button type="button" class="btn${account ? ' ghost' : ''}" data-start="done">${L('Gotowe', 'Done')}</button></div>
  </section>`;
}

// rerender – przerysowanie widoku po zmianie (język, zakładki, nawyki)
export function bindStart(el, rerender) {
  const card = el.querySelector('.start-card');
  if (!card) return;
  card.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const s = M.settings();
    if (b.dataset.start) { localStorage.setItem(START_KEY, '1'); if (b.dataset.start === 'done') toast(L('Gotowe. Resztę zmienisz w Ustawieniach.', 'Done. Change the rest in Settings.')); rerender(); return; }
    if (b.dataset.startLang) { await db.saveSettings({ ...s, lang: b.dataset.startLang }); db.setUserLang(b.dataset.startLang); rerender(); return; }
    if (b.dataset.startNav) { try { localStorage.setItem('dpd.nav', b.dataset.startNav); } catch { /* brak */ } rerender(); return; }
    if (b.dataset.startMod) {
      const keys = moduleKeys(b.dataset.startMod);
      const on = s.modules[keys[0]] === false;
      // Włączenie zakładki włącza jej automatyczne nawyki; wyłączenie wyłącza wszystkie jej nawyki
      const habits = s.habits.map((h) => (keys.includes(M.habitModule(h)) && (!on || h.type === 'auto') ? { ...h, active: on } : h));
      await db.saveSettings({ ...s, modules: { ...s.modules, ...Object.fromEntries(keys.map((k) => [k, on])) }, habits });
      rerender(); return;
    }
    if (b.dataset.startHabit) {
      const habits = s.habits.map((h) => (h.id === b.dataset.startHabit ? { ...h, active: h.active === false } : h));
      await db.saveSettings({ ...s, habits }); rerender(); return;
    }
    if (b.dataset.action === 'install') { await promptInstall(); rerender(); }
    else if (b.dataset.action === 'copy-url') copyAppUrl();
  });
}

// Ustawienia: przywrócenie karty
export const resetStart = () => localStorage.removeItem(START_KEY);
export const startHidden = () => !!localStorage.getItem(START_KEY);
