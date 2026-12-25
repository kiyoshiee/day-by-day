// Nowa wersja aplikacji na Androida: pasek na górze każdej zakładki, kropka i przycisk w Ustawieniach → O aplikacji.
// Najnowszą wersję podaje APK w config.js (strona jest zawsze aktualna). Od 0.6 aplikacja aktualizuje się sama,
// starsze dostają link do pliku.

import * as NA from './native.js';
import { APK, APK_URL } from './config.js';
import { icon, toast } from './ui.js';
import { esc } from './util.js';
import { L } from './i18n.js';

const CLOSED = 'dpd.apkClosed'; // numer wersji, przy której pasek zamknięto
const SELF = 6; // pierwsza wersja, która umie się zaktualizować
// 0.5 i starsze nie podają numeru; 0.5 poznajemy po liczbie limitów
const current = () => (NA.state.notify === null ? null : NA.state.version || (NA.state.limits != null ? 5 : 4));
export const versionName = () => NA.state.versionName || (current() ? `0.${current()}` : '');
export const updateReady = () => NA.native() && current() !== null && current() < APK.code;

let step = '', pct = 0, failed = false;
const label = () => ({ load: L(`Pobieranie ${pct}%`, `Downloading ${pct}%`), install: L('Instalowanie…', 'Installing…'), perm: L('Czeka na zgodę', 'Waiting for permission') }[step] || L('Aktualizuj', 'Update'));
export const updateBtn = () => (current() >= SELF && !failed
  ? `<button type="button" class="btn sm" data-apk-update ${step ? 'disabled' : ''}>${label()}</button>`
  : `<a class="btn sm" href="${esc(APK_URL)}" target="_blank" rel="noopener">${L('Pobierz', 'Download')}</a>`);
export const updateNote = () => L(APK.note.pl, APK.note.en);

function paint() {
  const old = document.getElementById('apk-bar');
  if (!updateReady() || (localStorage.getItem(CLOSED) === String(APK.code) && !step)) { old?.remove(); return; }
  const bar = old || document.createElement('section');
  bar.id = 'apk-bar'; bar.className = 'apk-bar'; bar.setAttribute('aria-label', L('Nowa wersja aplikacji', 'New app version'));
  bar.innerHTML = `<p><b>${L('Jest nowa wersja aplikacji', 'A new app version is out')}</b><small>${esc(updateNote())}</small></p>${updateBtn()}
    <button type="button" class="icon-btn sm" data-apk-close aria-label="${L('Zamknij', 'Close')}">${icon('close', 18)}</button>`;
  if (!old) document.querySelector('.content').prepend(bar);
}

export function startUpdate(rerender) {
  const inAbout = () => /^#\/ustawienia/.test(location.hash);
  document.addEventListener('dbd-status', paint);
  document.addEventListener('dbd-update', (e) => {
    const was = step + failed; const s = e.detail.s;
    step = ['load', 'install', 'perm'].includes(s) ? s : ''; pct = e.detail.pct || 0; failed = s === 'error';
    if (failed) toast(L('Nie udało się zaktualizować. Pobierz plik ręcznie.', 'The update didn’t work. Download the file instead.'));
    if (was !== step + failed) { paint(); if (inAbout()) rerender(); } else document.querySelectorAll('[data-apk-update]').forEach((b) => { b.textContent = label(); });
  });
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-apk-update]')) NA.updateApp();
    if (e.target.closest('[data-apk-close]')) { localStorage.setItem(CLOSED, String(APK.code)); document.getElementById('apk-bar')?.remove(); }
  });
}
