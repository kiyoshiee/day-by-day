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
export const appUrl = () => location.origin + location.pathname;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent);

export async function promptInstall() {
  if (!installEvt) return false;
  installEvt.prompt();
  try { await installEvt.userChoice; } finally { installEvt = null; }
  return true;
}
export const copyAppUrl = () => navigator.clipboard?.writeText(appUrl()).then(() => toast(L('Skopiowano adres', 'Address copied')), () => {});

// Wersja na Androida (dział w Ustawieniach, tylko w przeglądarce): na telefonie przycisk, na komputerze kod QR
export const hasApk = () => !!APK_URL && !inApk() && !isIOS();
export const apkLink = () => (hasApk() ? `<p class="small apk-link"><a href="#/ustawienia?s=android">${L('Wersja na Androida: widżety i limity czasu', 'Android version: widgets and time limits')}</a></p>` : '');
export function apkHtml() {
  const phone = /android/i.test(navigator.userAgent), file = `href="${esc(APK_URL)}" target="_blank" rel="noopener"`;
  return `<section class="card apk-card"><div><p>${L('To samo Day by Day, a do tego widżety na ekran główny, powiadomienia przy zamkniętej aplikacji i limity czasu na wybrane aplikacje.', 'The same Day by Day plus home screen widgets, notifications when the app is closed and time limits for apps you choose.')}</p>
      <p class="muted small">${L(`Wersja ${APK.name}, Android 9 lub nowszy.`, `Version ${APK.name}, Android 9 or newer.`)}</p>
      ${phone ? `<a class="btn" ${file}>${icon('download', 18)} ${L('Pobierz', 'Download')}</a>` : `<p>${L('Zeskanuj kod telefonem.', 'Scan the code with your phone.')} <a class="small" ${file}>${L('Pobierz tutaj', 'Download here')}</a></p>`}</div>
      ${phone ? '' : `<img src="icons/apk-qr.svg" width="148" height="148" alt="${L('Kod QR do pobrania aplikacji', 'QR code to download the app')}">`}</section>
    <section class="card"><h3>${L('Instalacja', 'Installation')}</h3><ol class="steps-list small install-steps">
      <li>${L('Otwórz pobrany plik i zezwól przeglądarce na instalowanie aplikacji.', 'Open the downloaded file and allow your browser to install apps.')}</li>
      <li>${L('Gdy Play Protect ostrzeże, wybierz <b>Więcej szczegółów</b>, potem <b>Zainstaluj mimo to</b>. Aplikacja nie jest ze Sklepu Play.', 'If Play Protect warns you, choose <b>More details</b>, then <b>Install anyway</b>. The app is not from the Play Store.')}</li>
      <li>${L('Zaloguj się tym samym adresem e-mail. Bez konta wcześniej przenieś dane kopią zapasową.', 'Sign in with the same email. Without an account, move your data with a backup first.')}</li>
    </ol></section>`;
}

// Zwijana instrukcja (potrzebna raz). title – nagłówek w <summary>.
export function installHtml(title = L('Jak zainstalować na telefonie', 'How to install on your phone')) {
  if (installed()) return `<p class="muted small">${L('Korzystasz z zainstalowanej aplikacji. Nowe wersje wczytują się same po uruchomieniu.', 'You are in the installed app. New versions load by themselves when you open it.')}</p>${apkLink()}`;
  return `${installEvt ? `<div class="form-actions left"><button class="btn sm" data-action="install">${icon('download', 16)} ${L('Zainstaluj na tym urządzeniu', 'Install on this device')}</button></div>` : ''}
    <details class="install-more"><summary class="small"><b>${title}</b></summary>
    <p class="muted small">${L('Instaluje się jak zwykła aplikacja: ikona na ekranie, pełny ekran bez paska przeglądarki, działa offline.', 'Installs like a normal app: an icon on your home screen, full screen without the browser bar, works offline.')}</p>
    <ol class="steps-list small install-steps">
      <li>${L('Otwórz na telefonie adres', 'On your phone open')} <button type="button" class="link-btn" data-action="copy-url"><b>${esc(appUrl().replace(/^https?:\/\//, ''))}</b></button></li>
      <li><b>Android</b> (Chrome, Opera, Samsung): ${L('menu ⋮ → <b>Zainstaluj aplikację</b> albo <b>Dodaj do ekranu głównego</b>.', 'menu ⋮ → <b>Install app</b> or <b>Add to Home Screen</b>.')}</li>
      <li><b>iPhone</b> (${L('tylko Safari', 'Safari only')}): ${L('przycisk <b>Udostępnij</b> □↑ → <b>Do ekranu początkowego</b>.', '<b>Share</b> button □↑ → <b>Add to Home Screen</b>.')}</li>
      <li>${L('Otwórz aplikację z ikony. Z kontem zaloguj się tym samym adresem e-mail, a dane pojawią się same.', 'Open the app from the icon. With an account, sign in with the same email and your data shows up by itself.')}</li>
    </ol>
    ${isIOS() ? `<p class="muted small">${L('Na iPhonie zainstaluj z Safari – z innych przeglądarek nie da się.', 'On iPhone install from Safari – other browsers can’t do it.')}</p>` : ''}
    </details>${apkLink()}`;
}

// ---------- Karta „Zacznij” ----------
const START_KEY = 'dpd.startDone';
const NEW_KEY = 'dpd.startNew'; // konto założone na tym urządzeniu: karta zostaje, żeby wybrać zakładki i nawyki
export const markNew = () => { try { localStorage.setItem(NEW_KEY, '1'); } catch { /* brak */ } };
const fresh = () => !!localStorage.getItem(NEW_KEY) && db.allRecords().filter((r) => !r.deleted && !/^settings/.test(r.kind || r.id)).length < 5;
export const showStart = () => !localStorage.getItem(START_KEY) && (!db.sync.user || fresh());

// Zakładki do wyboru na starcie (Aktywności włączają też Bieganie, Rower i Ciało – jak w Ustawieniach)
const START_MODULES = ['kalendarz', 'zakupy', 'notatki', 'kuchnia', 'finanse', 'aktywnosci', 'sekunda', 'podroze', 'ludzie', 'jezyk', 'muzyka', 'magia', 'geo'];
const moduleKeys = (k) => (k === 'aktywnosci' ? ['bieganie', 'rower', 'aktywnosci', 'cialo'] : [k]);

const chip = (attr, key, on, label) => `<button type="button" class="pill${on ? ' on' : ''}" ${attr}="${esc(key)}" aria-pressed="${on}">${on ? icon('check', 14) : ''}${esc(label)}</button>`;

export function startCard() {
  if (!showStart()) return '';
  const s = M.settings();
  const lang = s.lang === 'pl' ? 'pl' : 'en';
  const mods = START_MODULES.map((k) => chip('data-start-mod', k, s.modules[moduleKeys(k)[0]] !== false, M.MODULES[k].label)).join('');
  const habits = s.habits.filter((h) => !M.habitModule(h)).map((h) => chip('data-start-habit', h.id, h.active !== false, h.name)).join('');
  const user = db.sync.user, account = !user && db.hasRemoteConfig();
  return `<section class="card start-card" aria-labelledby="start-h">
    <div class="start-top"><h3 id="start-h">${user ? L('Konto gotowe. Wybierz, czego używasz', 'Your account is ready. Pick what you use') : L('Zacznij tutaj', 'Start here')}</h3>
      <div class="pills start-lang" role="group" aria-label="${L('Język', 'Language')}">${[['pl', 'Polski'], ['en', 'English']].map(([k, l]) => `<button type="button" class="pill${lang === k ? ' on' : ''}" data-start-lang="${k}" aria-pressed="${lang === k}">${l}</button>`).join('')}</div>
      <button type="button" class="icon-btn sm" data-start="close" aria-label="${L('Zamknij kartę', 'Close this card')}" title="${L('Zamknij', 'Close')}">${icon('close', 16)}</button></div>
    ${account ? `<div class="start-acc">
      <h4>${L('Załóż konto', 'Create an account')}</h4>
      <p>${L('Nawyki, ruch, jedzenie, pieniądze i wspomnienia w jednym miejscu, te same na telefonie i komputerze. Zostają też po zmianie telefonu.', 'Habits, exercise, food, money and memories in one place, the same on your phone and computer. They stay when you change phones too.')}</p>
      <div class="start-btns"><a class="btn" href="#/ustawienia?s=konto">${L('Załóż konto', 'Create account')}</a><a class="btn ghost" href="#/ustawienia?s=konto&tryb=login">${L('Mam już konto', 'I have an account')}</a></div>
      <p class="muted small">${L(`Konto możesz też założyć później. Do tego czasu wpisy są tylko ${here().pl}.`, `You can also do it later. Until then your entries are only ${here().en}.`)}</p>
    </div>` : ''}
    <div class="start-steps">
      <div class="start-step"><h4>${L('Zakładki', 'Tabs')}</h4>
        <p class="muted small">${L('Zostaw w menu tylko to, czego używasz.', 'Keep only what you use in the menu.')}</p>
        <div class="pills">${mods}</div></div>
      <div class="start-step"><h4>${L('Codzienne nawyki', 'Daily habits')}</h4>
        <p class="muted small">${L('Odhaczasz je na Dziś. Własne dodasz w <a href="#/ustawienia?s=nawyki">Ustawieniach</a>.', 'You tick them off on Today. Add your own in <a href="#/ustawienia?s=nawyki">Settings</a>.')}</p>
        <div class="pills">${habits}</div></div>
    </div>
    ${installed() ? '' : `<div class="start-install">${installHtml(L('Aplikacja na telefonie', 'App on your phone'))}</div>`}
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
