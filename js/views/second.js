// Widok "Sekunda dziennie": klatki z rocznych filmów "1 sekunda dziennie".
// Film nigdzie nie jest wysyłany – przeglądarka sama wycina po jednej klatce na dzień
// i zapisuje tylko małe zdjęcia JPG.

import * as db from '../db.js';
import * as M from '../model.js';
import { setBusy } from '../app.js';
import { icon, ico, todayBtn, openModal, closeModal, toast, compressImage, hydrateImages, emptyState } from '../ui.js';
import { today, iso, fmtDate, esc, daysInYear, MONTHS, MONTHS_GEN, cap, fmtNum, fmtMinutes, sum, pad } from '../util.js';
import { L, plural, locale } from '../i18n.js';
import * as MU from '../music.js';
import * as yearView from './year.js';
import { addDayTo, bindZoomImg, citiesByDay, travelGap, travelPanel } from './travel.js';

const nFrames = (n) => `${n} ${plural(n, 'klatka', 'klatki', 'klatek', ['frame', 'frames'])}`;
const nFramesAcc = (n) => `${n} ${plural(n, 'klatkę', 'klatki', 'klatek', ['frame', 'frames'])}`;

const FPS = 30;
const framePath = (date) => `frames/${date.slice(0, 4)}/${date.slice(5)}.jpg`;
const frameId = (date) => `frame:${date}`;
const videoId = (year) => `video:${year}`;
let ctxRef = null;
const dayIndex = (date) => Math.round((new Date(date + 'T12:00') - new Date(Number(date.slice(0, 4)), 0, 1, 12)) / 86400000);
const yearsWithFrames = () => [...new Set(db.list('frame').map((f) => Number(f.date.slice(0, 4))))].sort((a, b) => b - a);

const shiftMD = (md, n) => { const d = new Date(2024, Number(md.slice(0, 2)) - 1, Number(md.slice(3)) + n); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mdLabel = (md) => `${Number(md.slice(3))} ${MONTHS_GEN[Number(md.slice(0, 2)) - 1]}`;
const isValidDate = (date) => { const d = new Date(date + 'T12:00'); return !isNaN(d) && iso(d) === date; };

// Lata na liście: od bieżącego w dół do najstarszej klatki. Wcześniejsze dopiero na życzenie (from – z adresu ?od=RRRR),
// żeby nowe konto nie widziało pustych kart od lat, w których nic nie ma.
function years(from) {
  const cur = new Date().getFullYear();
  const min = Math.min(cur, Number(from) || cur, ...db.list('frame').map((f) => Number(f.date.slice(0, 4))));
  return [...Array(cur - min + 1)].map((_, i) => cur - i);
}

function daySummary(date, idx) {
  const day = db.getDay(date);
  const bits = [];
  const runs = db.list('run').filter((r) => r.data.date === date);
  if (runs.length) bits.push(`${ico('run')} ${fmtNum(sum(runs.map((r) => Number(r.data.km))), 1)} km`);
  const rides = db.list('ride').filter((r) => r.data.date === date);
  if (rides.length) bits.push(`${ico('bike')} ${fmtNum(sum(rides.map((r) => Number(r.data.km))), 1)} km`);
  const meals = db.list('meal').filter((r) => r.data.date === date);
  if (meals.length) bits.push(`${ico('cook')} ${meals.map((m) => esc(m.data.name)).join(', ')}`);
  const magic = db.list('magic').filter((r) => r.data.date === date);
  if (magic.length) bits.push(`${ico('magic')} ${fmtMinutes(sum(magic.map((m) => Number(m.data.minutes))))}`);
  const acts = db.list('act').filter((r) => r.data.date === date);
  if (acts.length) bits.push(`${ico('act')} ${acts.map((a) => esc(a.data.name || a.data.sport || '')).filter(Boolean).join(', ')}`);
  const geoN = Math.round(M.geoByDate()[date] || 0);
  if (geoN) bits.push(`${ico('compass')} ${geoN}`);
  const sc = M.dayScore(date, idx);
  if (day.place) bits.unshift(`${ico('mapPin')} ${esc(day.place)}`);
  if (sc.done) bits.push(`✓ ${sc.done}/${sc.total} ${plural(sc.total, 'nawyk', 'nawyki', 'nawyków', ['habit', 'habits'])}`);
  return `${day.note ? `<p class="quote">${ico('edit')} ${esc(day.note)}</p>` : ''}${day.gratitude ? `<p class="small grat-line">${ico('heart')} ${esc(day.gratitude)}</p>` : ''}${bits.length ? `<p class="muted small">${bits.map((b, i) => `<span class="ds-bit">${b}${i < bits.length - 1 ? ' ·' : ''}</span>`).join(' ')}</p>` : ''}`;
}

function dayTab(md, from) {
  const idx = M.buildIndex();
  const t = today();
  const ys = years(from), oldest = ys[ys.length - 1], od = Number(from) && Number(from) <= oldest ? `&od=${oldest}` : '';
  // kalendarz przy dacie otwiera się na oglądanym dniu (ostatni rok, w którym ten dzień już był; 29 lutego tylko w przestępnym)
  let py = Number(t.slice(0, 4)); while (!isValidDate(`${py}-${md}`) || `${py}-${md}` > t) py--;
  const cards = ys.map((y) => {
    const date = `${y}-${md}`;
    if (!isValidDate(date)) return '';
    if (date > t) return '';
    const f = db.get(frameId(date));
    return `<article class="frame-card${date === t ? ' is-today' : ''}">
      <div class="frame-img">${f ? `<img data-blob="${esc(f.data.path)}" alt="${date}" data-action="zoom" data-date="${date}">`
        : `<label class="frame-empty">${icon('camera', 22)}<span>${L('dodaj zdjęcie', 'add a photo')}</span><input type="file" accept="image/*" hidden data-action="upload" data-date="${date}"></label>`}</div>
      ${(() => { const s = M.moduleOn('muzyka') ? MU.songOf(MU.dayRec(date)) : null; return s ? `<a class="frame-song" href="#/muzyka?d=${date}">${ico('music')} ${esc(s.t)} <span class="muted">– ${esc(s.a)}</span></a>` : ''; })()}
      <div class="frame-meta"><b>${y}</b><span class="muted small">${cap(new Date(date + 'T12:00').toLocaleDateString(locale(), { weekday: 'long' }))}${f ? ` · <a href="#/migawki?tab=rok&y=${y}">${L('cały rok →', 'whole year →')}</a>` : ` · <button type="button" class="link-btn small" data-action="day" data-date="${date}">${L('miejsce i szczegóły', 'place and details')}</button>`}</span></div>
      ${daySummary(date, idx)}
    </article>`;
  }).join('');
  return `<div class="toolbar">
      <a class="icon-btn" href="#/migawki?d=${shiftMD(md, -1)}${od}" aria-label="${L('Poprzedni dzień', 'Previous day')}" title="${L('Poprzedni dzień', 'Previous day')}">${icon('left')}</a>
      <h2 class="month-title"><label class="date-pick day-pick" title="${L('Wybierz dzień', 'Pick a day')}">${mdLabel(md)} ${icon('calendar', 18)}<input type="date" data-action="jump" value="${py}-${md}" required aria-label="${L('Wybierz dzień', 'Pick a day')}"></label></h2>
      <a class="icon-btn" href="#/migawki?d=${shiftMD(md, 1)}${od}" aria-label="${L('Następny dzień', 'Next day')}" title="${L('Następny dzień', 'Next day')}">${icon('right')}</a>
      ${todayBtn('#/migawki', md === t.slice(5))}
    </div>
    <div class="frames-grid">${cards}</div>
    <div class="frames-more">
      <a class="btn ghost sm" href="#/migawki?d=${md}&od=${oldest - 1}">${icon('left', 16)} ${L(`Pokaż też ${oldest - 1}`, `Also show ${oldest - 1}`)}</a>
    </div>`;
}

function yearTab(y) {
  const frames = db.list('frame').filter((f) => f.date.startsWith(String(y))).sort((a, b) => a.date.localeCompare(b.date));
  const byMonth = Array.from({ length: 12 }, () => []);
  frames.forEach((f) => byMonth[Number(f.date.slice(5, 7)) - 1].push(f));
  const ys = yearsWithFrames();
  return `${ys.length ? `<div class="chips year-sel">${ys.map((yy) => `<a class="chip${yy === y ? ' on' : ''}" href="#/migawki?tab=rok&y=${yy}">${yy} <b>${db.list('frame').filter((f) => f.date.startsWith(String(yy))).length}</b></a>`).join('')}</div>` : ''}
    <div class="toolbar">
      <a class="icon-btn" href="#/migawki?tab=rok&y=${y - 1}" aria-label="${L('Poprzedni rok', 'Previous year')}" title="${L('Poprzedni rok', 'Previous year')}">${icon('left')}</a>
      <h2 class="month-title">${y} <span class="muted small">${nFrames(frames.length)}</span></h2>
      <a class="icon-btn${y >= new Date().getFullYear() ? ' disabled' : ''}" href="#/migawki?tab=rok&y=${y + 1}" aria-label="${L('Następny rok', 'Next year')}" title="${L('Następny rok', 'Next year')}">${icon('right')}</a>
      ${todayBtn('#/migawki?tab=rok', y === new Date().getFullYear())}
    </div>
    ${frames.length ? `<p class="muted small">${L(`Kadry można poprawić w zakładce <a href="#/migawki?tab=import&y=${y}">Import filmu</a> po wczytaniu tego samego filmu.`, `Shots can be fixed in <a href="#/migawki?tab=import&y=${y}">Video import</a> after loading the same video.`)}</p>` : ''}
    ${frames.length ? byMonth.map((fs, i) => fs.length ? `<h3 class="section-title">${cap(MONTHS[i])}</h3><div class="thumbs">${fs.map((f) => `<button class="thumb" data-action="zoom" data-date="${f.date}" aria-label="${fmtDate(f.date)}"><img data-blob="${esc(f.data.path)}" alt=""><span>${Number(f.date.slice(8))}</span></button>`).join('')}</div>` : '').join('')
      : `<div class="card">${emptyState(L(`Brak klatek z ${y}.`, `No frames from ${y}.`), `<a class="btn" href="#/migawki?tab=import&y=${y}">${icon('upload', 18)} ${L(`Wgraj film z ${y}`, `Upload the ${y} video`)}</a>`)}</div>`}`;
}

function importTab(y) {
  // film roczny można wgrać także za lata sprzed pierwszej klatki (do 30 lat wstecz), na liście postępu tylko lata z klatkami
  const ys = years(Math.min(new Date().getFullYear() - 30, y));
  const counts = Object.fromEntries(ys.map((yy) => [yy, db.list('frame').filter((f) => f.date.startsWith(String(yy))).length]));
  return `<div class="grid-2 import-layout">
    <section class="card">
      <h2>${L('Wgraj film roczny', 'Upload a year video')}</h2>
      <p class="muted">${L('Wybierz film z danego roku. Przeglądarka wytnie po jednej klatce na każdy dzień. Sam film nigdzie nie jest wysyłany.', 'Pick the video for a given year. Your browser will cut one frame for each day. The video itself is never uploaded anywhere.')}</p>
      <form class="form" data-form="import">
        <div class="row2">
          <label>${L('Rok filmu', 'Video year')}<select name="year">${ys.map((yy) => `<option value="${yy}"${yy === y ? ' selected' : ''}>${yy}${counts[yy] ? ` (${nFrames(counts[yy])})` : ''}</option>`).join('')}</select></label>
          <label>${L('1 stycznia zaczyna się w sekundzie', '1 January starts at second')}<input name="offset" type="number" step="0.1" min="0" value="6"></label>
        </div>
        <label class="btn file-btn">${icon('film', 18)} ${L('Wybierz plik wideo', 'Choose a video file')}<input type="file" accept="video/*" hidden name="file"></label>
        <div class="video-box" hidden>
          <video muted playsinline preload="auto"></video>
          <div class="checker">
            <p>${L('<b>Sprawdź dopasowanie.</b> Przesuń suwak i zobacz, czy klatka pasuje do daty. Jeśli nie, popraw przesunięcie.', '<b>Check the alignment.</b> Move the slider and see if the frame matches the date. If not, adjust the offset.')}</p>
            <input type="range" name="day" min="1" max="365" value="1">
            <p class="day-label"></p>
            <div class="nudge"><button type="button" class="btn ghost sm" data-nudge="-1">−1 s</button><button type="button" class="btn ghost sm" data-nudge="-0.1">${L('−0,1 s', '−0.1 s')}</button><button type="button" class="btn ghost sm" data-nudge="0.1">${L('+0,1 s', '+0.1 s')}</button><button type="button" class="btn ghost sm" data-nudge="1">+1 s</button></div>
            <p class="muted small info"></p>
            <label class="inline"><input type="checkbox" name="overwrite"> ${L('Nadpisz klatki, które już istnieją', 'Overwrite existing frames')}</label>
            <button type="submit" class="btn">${icon('film', 18)} ${L('Wytnij klatki', 'Cut frames')}</button>
            <div class="progress" hidden><span></span></div>
            <p class="status"></p>
          </div>
        </div>
      </form>
    </section>
    <section class="card">
      <h3>${L('Postęp według lat', 'Progress by year')}</h3>
      <div class="rate-list">${ys.filter((yy) => counts[yy] || yy === new Date().getFullYear()).map((yy) => `<div class="rate"><span>${yy}</span><span class="pbar"><span style="width:${Math.round((counts[yy] / daysInYear(yy)) * 100)}%;background:var(--accent)"></span></span><b>${counts[yy]}</b></div>`).join('')}</div>
      <p class="muted small">${L('Wskazówka: jeśli film z iPhone\'a (HEVC/.mov) się nie otwiera, wyeksportuj go jako MP4 (H.264) albo otwórz tę stronę w Safari na telefonie.', 'Tip: if an iPhone video (HEVC/.mov) won\'t open, export it as MP4 (H.264) or open this page in Safari on your phone.')}</p>
    </section>
  </div>
  ${((n) => (n ? `<div class="card tv-cta"><div><b>${L('Miejsca ze skrytek', 'Places from caches')}</b><p class="muted small">${L(`${n} ${plural(n, 'dzień', 'dni', 'dni')} ze zdjęciem bez miejsca. Propozycje pochodzą z miast w Podróżach.`, `${n} ${n === 1 ? 'day' : 'days'} with a photo but no place. Suggestions come from your cities in Travel.`)}</p></div><button type="button" class="btn ghost" data-action="places">${icon('geo', 16)} ${L('Przejrzyj', 'Review')}</button></div>` : ''))(placesTodo().length)}
  <details class="card mu-played import-frames" hidden>
    <summary><h3 class="ft"></h3></summary>
    <p class="muted small fhint"></p>
    <div class="thumbs"></div>
  </details>`;
}

export function render(p) {
  const tab = ['rok', 'import', 'podsumowanie'].includes(p.tab) ? p.tab : 'dzien';
  const md = /^\d{2}-\d{2}$/.test(p.d || '') ? p.d : today().slice(5);
  const y = Number(p.y) || yearsWithFrames()[0] || new Date().getFullYear();
  return `<header class="page-head"><div><p class="eyebrow">${L('Świat i wspomnienia', 'World &amp; memories')}</p><h1>${esc(M.pageTitle('sekunda', L('Wspominki', 'Memories')))}</h1></div>${tab === 'podsumowanie' ? `<div class="head-actions"><button class="btn" data-action="story">${icon('film', 18)} ${L('Opowieść', 'Story')}</button></div>` : ''}</header>
    <div class="seg block"><a href="#/migawki?d=${md}" class="${tab === 'dzien' ? 'on' : ''}">${L('Tego dnia', 'On this day')}</a><a href="#/migawki?tab=rok&y=${y}" class="${tab === 'rok' ? 'on' : ''}">${L('Zdjęcia roku', 'Year of photos')}</a><a href="#/migawki?tab=podsumowanie" class="${tab === 'podsumowanie' ? 'on' : ''}">${L('Podsumowanie roku', 'Year in review')}</a><a href="#/migawki?tab=import" class="${tab === 'import' ? 'on' : ''}">${L('Import filmu', 'Video import')}</a></div>
    ${tab === 'dzien' ? dayTab(md, p.od) : tab === 'rok' ? yearTab(y) : tab === 'podsumowanie' ? yearView.render(p, '#/migawki?tab=podsumowanie&').replace(/^\s*<header class="page-head">[\s\S]*?<\/header>/, '') : importTab(Number(p.y) || new Date().getFullYear() - 1)}`;
}

// ---------- Podgląd klatki (lightbox) ----------
function lightbox(date) {
  const all = db.list('frame').map((f) => f.date).sort();
  const show = (d) => {
    const f = db.get(frameId(d));
    if (!f) return;
    const i = all.indexOf(d);
    const m = openModal(`<div class="lightbox"><img data-blob="${esc(f.data.path)}" alt="">
      <div class="row-between"><button class="icon-btn" data-nav="${all[i - 1] || ''}" ${i > 0 ? '' : 'disabled'} aria-label="${L('Poprzednia klatka', 'Previous frame')}" title="${L('Poprzednia klatka', 'Previous frame')}">${icon('left')}</button>
      <div class="center"><b>${fmtDate(d)}</b><div data-daysum>${daySummary(d, M.buildIndex())}</div></div>
      <button class="icon-btn" data-nav="${all[i + 1] || ''}" ${i < all.length - 1 ? '' : 'disabled'} aria-label="${L('Następna klatka', 'Next frame')}" title="${L('Następna klatka', 'Next frame')}">${icon('right')}</button></div>
      ${dayDetails(d)}
      <div class="center"><a class="btn ghost sm" href="#/migawki?d=${d.slice(5)}" data-close>${L('Ten dzień w innych latach', 'This day in other years')}</a>
      <label class="btn ghost sm">${icon('camera', 14)} ${L('Zmień zdjęcie', 'Change photo')}<input type="file" accept="image/*" hidden data-replace="${d}"></label>
      <button type="button" class="btn ghost sm danger" data-frame-del>${icon('trash', 14)} ${L('Usuń zdjęcie', 'Delete photo')}</button></div></div>`, { wide: true });
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b && b.dataset.nav) show(b.dataset.nav); });
    m.querySelector('[data-replace]').onchange = async (e) => { await saveFrame(d, e.target.files[0]); show(d); };
    m.querySelector('[data-frame-del]').onclick = async () => {
      if (!confirm(L(`Usunąć zdjęcie z ${fmtDate(d)}? Nie da się tego cofnąć. Reszta wpisów z tego dnia zostaje.`, `Delete the photo from ${fmtDate(d)}? This can’t be undone. Everything else from that day stays.`))) return;
      await db.remove(frameId(d));
      await db.deleteBlob(f.data.path);
      closeModal(); toast(L('Usunięto zdjęcie', 'Photo deleted'));
      ctxRef?.rerender();
    };
    bindDayDetails(m, d);
    const key = (e) => { if (!document.body.contains(m)) return document.removeEventListener('keydown', key); if (e.target.closest?.('input, textarea, select')) return; /* strzałki w polu „Miejsce” przesuwają kursor, nie klatkę */ if (e.key === 'ArrowLeft' && all[i - 1]) { document.removeEventListener('keydown', key); show(all[i - 1]); } if (e.key === 'ArrowRight' && all[i + 1]) { document.removeEventListener('keydown', key); show(all[i + 1]); } };
    document.addEventListener('keydown', key);
  };
  show(date);
}

// Dzień bez zdjęcia: to samo okno co pod klatką, żeby dało się wpisać miejsce
function dayModal(d) {
  const m = openModal(`<h2>${fmtDate(d)}</h2><div class="center" data-daysum>${daySummary(d, M.buildIndex())}</div>${dayDetails(d)}`);
  bindDayDetails(m, d);
}

async function saveFrame(date, file) {
  if (!file) return;
  let blob;
  try { blob = await compressImage(file, 720, 0.78); } catch (err) { toast(err?.message || L('Nie udało się wczytać zdjęcia', 'Could not read the photo')); return; }
  await db.putBlob(framePath(date), blob);
  await db.save('frame', { date, path: framePath(date) }, frameId(date));
  toast(L('Zapisano zdjęcie', 'Photo saved'));
  ctxRef?.rerender();
}

// ---------- Poprawianie kadru z filmu ----------
// Wybierasz dokładny moment (klatka po klatce) w obrębie sekundy danego dnia i zapisujesz go jako klatkę.
// Używany tylko w zakładce Import, gdy film jest wczytany.
function adjustModal(date, { url, offset, onOffset }, onSaved) {
  const frame = db.get(frameId(date))?.data || {};
  const idx = dayIndex(date);
  const base = () => offset + idx; // początek sekundy tego dnia w filmie
  let t = frame.t ?? base() + 0.5;

  const m = openModal(`<h2>${L(`Popraw kadr: ${fmtDate(date)}`, `Fix shot: ${fmtDate(date)}`)}</h2>
    <p class="status muted small"></p>
    <div class="editor checker" hidden>
      <div class="video-box"><video muted playsinline preload="auto"></video></div>
      <input type="range" class="fine" aria-label="${L('Moment w filmie', 'Moment in the video')}">
      <div class="row-between"><b class="tlabel"></b><span class="muted small dlabel"></span></div>
      <div class="nudge">
        <button type="button" class="btn ghost sm" data-step="-1">−1 s</button>
        <button type="button" class="btn ghost sm" data-step="${-1 / FPS}">${L('‹ klatka', '‹ frame')}</button>
        <button type="button" class="btn ghost sm" data-step="${1 / FPS}">${L('klatka ›', 'frame ›')}</button>
        <button type="button" class="btn ghost sm" data-step="1">+1 s</button>
      </div>
      <div class="calib">
        <p class="small">${L(`<b>Film pokazuje inny dzień?</b> Przesuń start filmu, aż obraz będzie z ${fmtDate(date, false)}. Ustawienie zapisze się dla całego roku.`, `<b>Video showing a different day?</b> Shift the video start until the picture is from ${fmtDate(date, false)}. The setting is saved for the whole year.`)}</p>
        <div class="nudge"><span class="small muted">${L('1 stycznia', '1 January')} = <b class="offv">${fmtNum(offset, 1)}</b> s</span>
          <button type="button" class="btn ghost sm" data-off="-1">−1 s</button><button type="button" class="btn ghost sm" data-off="-0.1">${L('−0,1 s', '−0.1 s')}</button>
          <button type="button" class="btn ghost sm" data-off="0.1">${L('+0,1 s', '+0.1 s')}</button><button type="button" class="btn ghost sm" data-off="1">+1 s</button></div>
      </div>
      <div class="form-actions"><button type="button" class="btn" data-save>${icon('check', 16)} ${L('Zapisz ten kadr', 'Save this shot')}</button></div>
    </div>`, { wide: true });

  const video = m.querySelector('video');
  const range = m.querySelector('.fine');
  const clampT = () => { t = Math.max(Number(range.min), Math.min(Number(range.max), t)); };
  const setRange = () => {
    range.min = Math.max(0, base() - 1).toFixed(3);
    range.max = Math.max(0, Math.min(video.duration - 0.04, base() + 2)).toFixed(3);
    range.step = (1 / FPS).toFixed(4);
    clampT(); range.value = t;
  };
  let showing = Promise.resolve();
  const show = () => {
    clampT(); range.value = t;
    m.querySelector('.tlabel').textContent = L(`${fmtNum(t, 2)} s filmu`, `${fmtNum(t, 2)} s into the video`);
    const where = t < base() ? L('to już sekunda poprzedniego dnia', 'that\'s the previous day\'s second') : t >= base() + 1 ? L('to już sekunda następnego dnia', 'that\'s the next day\'s second') : L(`w obrębie ${fmtDate(date, false)}`, `within ${fmtDate(date, false)}`);
    m.querySelector('.dlabel').textContent = where;
    showing = showing.then(() => seek(video, t)).catch(() => {});
  };
  const start = async (url) => {
    video.src = url;
    await new Promise((res, rej) => { video.onloadedmetadata = res; video.onerror = () => rej(new Error(L('Przeglądarka nie umie odtworzyć tego pliku. Spróbuj MP4 (H.264).', 'Your browser can\'t play this file. Try MP4 (H.264).'))); });
    await ensureDuration(video);
    m.querySelector('.editor').hidden = false;
    setRange(); show();
  };
  start(url).catch((err) => { m.querySelector('.status').textContent = err.message; });

  range.oninput = () => { t = Number(range.value); show(); };
  m.addEventListener('click', async (e) => {
    const st = e.target.closest('[data-step]');
    if (st) { t += Number(st.dataset.step); show(); return; }
    const of = e.target.closest('[data-off]');
    if (of) {
      const d = Number(of.dataset.off);
      offset = Math.max(0, Math.round((offset + d) * 10) / 10);
      t += d; // ten sam moment względem dnia
      m.querySelector('.offv').textContent = fmtNum(offset, 1);
      setRange(); show();
      onOffset?.(offset);
      return;
    }
    if (e.target.closest('[data-save]')) {
      await showing;
      const s = Math.min(1, 720 / Math.max(video.videoWidth, video.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.round(video.videoWidth * s); c.height = Math.round(video.videoHeight * s);
      c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
      const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
      await db.putBlob(framePath(date), blob);
      await db.save('frame', { ...frame, date, path: framePath(date), t: Math.round(t * 1000) / 1000 }, frameId(date));
      toast(L('Zapisano nowy kadr', 'New shot saved'));
      closeModal();
      onSaved?.(date);
    }
  });
}

// Niektóre pliki (np. WebM) nie mają zapisanej długości – wymuszamy jej odczyt.
async function ensureDuration(video) {
  if (Number.isFinite(video.duration)) return;
  await new Promise((r) => { video.ondurationchange = () => { if (Number.isFinite(video.duration)) { video.ondurationchange = null; r(); } }; video.currentTime = 1e9; });
}

// ---------- Wycinanie klatek ----------
const seek = (v, t) => new Promise((res, rej) => {
  const done = () => { v.removeEventListener('seeked', done); v.removeEventListener('error', fail); clearTimeout(to); res(); };
  const fail = () => { v.removeEventListener('seeked', done); rej(new Error(L('Błąd odczytu filmu', 'Couldn\'t read the video'))); };
  const to = setTimeout(done, 4000);
  v.addEventListener('seeked', done); v.addEventListener('error', fail);
  v.currentTime = t;
});

function mountImport(el, ctx) {
  const f = el.querySelector('[data-form="import"]');
  if (!f) return;
  const video = f.querySelector('video');
  const box = f.querySelector('.video-box');
  let url = null, fileName = '', running = false, cancel = false;
  const year = () => Number(f.year.value);
  const offset = () => Number(String(f.offset.value).replace(',', '.')) || 0;
  const dayDate = (i) => iso(new Date(year(), 0, i));

  const updateInfo = () => {
    const n = daysInYear(year());
    f.day.max = n;
    if (!video.duration) return;
    const last = offset() + n - 1 + 0.5;
    const ok = last <= video.duration;
    const fits = Math.floor(video.duration - offset());
    const nd = Math.max(0, fits);
    f.querySelector('.info').innerHTML = `${L(`Film trwa ${fmtNum(video.duration, 1)} s.`, `The video is ${fmtNum(video.duration, 1)} s long.`)} ${ok
      ? L(`Ostatni dzień (31 grudnia) wypada na ${fmtNum(last, 1)} s ✓`, `The last day (31 December) falls at ${fmtNum(last, 1)} s ✓`)
      : L(`Przy tym przesunięciu zmieści się ${nd} ${plural(nd, 'dzień', 'dni', 'dni')} (do ${fmtDate(dayDate(Math.max(1, fits)), false)}).`, `With this offset ${nd} ${nd === 1 ? 'day fits' : 'days fit'} (up to ${fmtDate(dayDate(Math.max(1, fits)), false)}).`)}`;
    const nc = Math.min(n, Math.max(0, fits));
    f.querySelector('[type=submit]').innerHTML = `${icon('film', 18)} ${L(`Wytnij ${nFramesAcc(nc)} z ${year()}`, `Cut ${nFramesAcc(nc)} from ${year()}`)}`;
  };
  // Panel wszystkich klatek z wybranego roku – klik = popraw kadr z wczytanego filmu.
  const panel = el.querySelector('.import-frames');
  let pendingFix = null;
  panel?.addEventListener('toggle', () => { if (panel.open) hydrateImages(panel); });
  const renderFrames = () => {
    const frames = db.list('frame').filter((x) => x.date.startsWith(String(year()))).sort((a, b) => a.date.localeCompare(b.date));
    panel.hidden = !frames.length;
    panel.querySelector('.ft').textContent = L(`Klatki z ${year()} (${frames.length})`, `Frames from ${year()} (${frames.length})`);
    panel.querySelector('.fhint').textContent = url && video.duration
      ? L('Wybrana klatka otwiera dobór lepszego kadru z filmu. Zapisany kadr zostaje na stałe – film nie jest już potrzebny.', 'Selecting a frame lets you pick a better shot from the video. A saved shot stays for good; the video is no longer needed.')
      : L(`Do poprawienia kadru potrzebny jest film z ${year()} (nie jest nigdzie wysyłany).`, `Fixing a shot needs the ${year()} video (it is never uploaded).`);
    panel.querySelector('.thumbs').innerHTML = frames.map((x) => `<button type="button" class="thumb" data-fix="${x.date}" title="${fmtDate(x.date)}" aria-label="${L(`Popraw kadr: ${fmtDate(x.date)}`, `Fix shot: ${fmtDate(x.date)}`)}"><img data-blob="${esc(x.data.path)}" alt=""><span>${Number(x.date.slice(8))}.${x.date.slice(5, 7)}</span></button>`).join('');
    if (url && video.duration) panel.open = true; // film wczytany: można poprawiać kadry
    if (panel.open) hydrateImages(panel);
  };
  const saveOffset = async (v) => {
    f.offset.value = v; updateInfo();
    const meta = db.get(videoId(year()))?.data || { year: year() };
    await db.save('video', { ...meta, year: year(), offset: v, file: fileName || meta.file }, videoId(year()));
  };
  const openFix = (date) => adjustModal(date, { url, offset: offset(), onOffset: saveOffset }, (d) => {
    const img = panel.querySelector(`[data-fix="${d}"] img`);
    if (img) { img.removeAttribute('src'); hydrateImages(panel); }
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-fix]'); if (!b || running) return;
    if (!url || !video.duration) { pendingFix = b.dataset.fix; f.file.click(); return; }
    openFix(b.dataset.fix);
  });

  const preview = async () => {
    const i = Number(f.day.value);
    f.querySelector('.day-label').innerHTML = L(`Dzień ${i}: <b>${fmtDate(dayDate(i))}</b> → ${fmtNum(offset() + i - 1 + 0.5, 1)} s filmu`, `Day ${i}: <b>${fmtDate(dayDate(i))}</b> → ${fmtNum(offset() + i - 1 + 0.5, 1)} s into the video`);
    if (video.duration) await seek(video, Math.min(video.duration - 0.05, offset() + i - 1 + 0.5));
  };

  f.file.onchange = () => {
    const file = f.file.files[0]; if (!file) return;
    url = URL.createObjectURL(file); // nie zwalniamy – przyda się do poprawiania kadrów w tej sesji
    fileName = file.name;
    video.src = url;
    box.hidden = false;
    f.querySelector('.status').textContent = L('Ładuję film…', 'Loading video…');
    video.onloadedmetadata = async () => {
      await ensureDuration(video);
      const meta = db.get(videoId(year()))?.data;
      if (meta?.offset !== undefined) f.offset.value = meta.offset;
      setBusy(true); // nie przerysowuj zakładki, dopóki pracujemy z filmem
      f.querySelector('.status').textContent = ''; updateInfo(); preview(); renderFrames();
      if (pendingFix) { const d = pendingFix; pendingFix = null; openFix(d); }
    };
    video.onerror = () => { f.querySelector('.status').textContent = L('Przeglądarka nie umie odtworzyć tego pliku. Spróbuj MP4 (H.264).', 'Your browser can\'t play this file. Try MP4 (H.264).'); };
  };
  { const meta = db.get(videoId(year()))?.data; if (meta?.offset !== undefined) f.offset.value = meta.offset; }
  renderFrames();
  f.day.oninput = preview;
  f.offset.oninput = () => { updateInfo(); preview(); };
  f.year.onchange = () => {
    const meta = db.get(videoId(year()))?.data;
    if (meta?.offset !== undefined) f.offset.value = meta.offset;
    updateInfo(); preview(); renderFrames();
  };
  f.addEventListener('click', (e) => {
    const b = e.target.closest('[data-nudge]'); if (!b) return;
    f.offset.value = Math.max(0, Math.round((offset() + Number(b.dataset.nudge)) * 10) / 10);
    updateInfo(); preview();
  });

  f.onsubmit = async (e) => {
    e.preventDefault();
    if (running) { cancel = true; return; }
    if (!video.duration) return;
    running = true; cancel = false; setBusy(true);
    const btn = f.querySelector('[type=submit]');
    btn.textContent = L('Przerwij', 'Stop');
    const bar = f.querySelector('.progress'); bar.hidden = false;
    const status = f.querySelector('.status');
    const n = daysInYear(year()), off = offset(), overwrite = f.overwrite.checked;
    const canvas = document.createElement('canvas');
    const maxSide = 720, s = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * s); canvas.height = Math.round(video.videoHeight * s);
    const c2d = canvas.getContext('2d');
    const onLeave = (ev) => { ev.preventDefault(); ev.returnValue = ''; };
    window.addEventListener('beforeunload', onLeave);
    let made = 0, skipped = 0, batch = [];
    await db.save('video', { year: year(), offset: off, file: fileName, duration: Math.round(video.duration * 10) / 10 }, videoId(year()));
    try {
      for (let i = 0; i < n && !cancel; i++) {
        const date = dayDate(i + 1);
        const tt = off + i + 0.5;
        if (tt > video.duration - 0.04) break;
        if (!overwrite && db.get(frameId(date))) { skipped++; continue; }
        await seek(video, tt);
        c2d.drawImage(video, 0, 0, canvas.width, canvas.height);
        const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.74));
        await db.putBlob(framePath(date), blob);
        batch.push({ kind: 'frame', id: frameId(date), data: { date, path: framePath(date), t: tt } });
        made++;
        if (batch.length >= 30) { await db.saveMany(batch); batch = []; }
        bar.firstElementChild.style.width = `${Math.round(((i + 1) / n) * 100)}%`;
        status.textContent = `${fmtDate(date)} · ${nFrames(made)}`;
      }
      if (batch.length) await db.saveMany(batch);
      status.innerHTML = `<b>${cancel ? L('Przerwano.', 'Stopped.') : L('Gotowe.', 'Done.')}</b> ${L(`Zapisano ${nFramesAcc(made)}${skipped ? `, pominięto ${skipped} ${plural(skipped, 'istniejącą', 'istniejące', 'istniejących')}` : ''}. Pojedyncze kadry można poprawić poniżej.`, `Saved ${nFramesAcc(made)}${skipped ? `, skipped ${skipped} existing` : ''}. Individual shots can be fixed below.`)}`;
      renderFrames();
      panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      toast(L(`Zapisano ${nFramesAcc(made)}`, `Saved ${nFramesAcc(made)}`));
    } catch (err) {
      if (batch.length) await db.saveMany(batch);
      status.textContent = L(`Błąd: ${err.message}`, `Error: ${err.message}`);
    } finally {
      running = false; setBusy(false);
      window.removeEventListener('beforeunload', onLeave);
      updateInfo();
    }
  };
}

export function mount(el, p, ctx) {
  if (p.tab === 'podsumowanie') yearView.mount(el, p, ctx); // przyciski podsumowania (opowieść, dzień z mapy)
  ctxRef = ctx;
  mountImport(el, ctx);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action="zoom"]');
    if (t) lightbox(t.dataset.date);
    const dd = e.target.closest('[data-action="day"]');
    if (dd) dayModal(dd.dataset.date);
    if (e.target.closest('[data-action="places"]')) placesModal();
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.action === 'upload') await saveFrame(t.dataset.date, t.files[0]);
    if (t.dataset.action === 'jump' && t.value) location.hash = `#/migawki?d=${t.value.slice(5)}&od=${t.value.slice(0, 4)}`;
  });
}

// ---------- Rozpisany dzień pod klatką: miejsce, nawyki, nastrój, wydarzenia ----------
const MOOD_FACES = [1, 2, 3, 4, 5].map((n) => ico(`mood${n}`));
function dayDetails(d) {
  const idx = M.buildIndex();
  const day = db.getDay(d);
  // te same nawyki co w liczniku „x/y” (codzienne, które wtedy już były prowadzone)
  const habits = M.activeHabits().filter((h) => !h.perWeek && M.started(h, d, idx));
  const chips = habits.map((h) => {
    const v = M.habitValue(h, d, idx);
    const done = M.isDone(h, v);
    const shown = v !== null && v !== '' && typeof v !== 'boolean' && h.type !== 'check' && Number(v) >= 0.001 ? M.displayValue(h, v) : '';
    const val = shown && shown !== '✓' ? ` · ${esc(shown)}` : '';
    return `<span class="dd-habit${done ? ' on' : ''}" style="--c:${h.color}">${done ? '✓' : '○'} ${esc(h.name)}${done ? val : ''}</span>`;
  }).join('');
  // Nawyki „X razy w tygodniu”: liczy się cały tydzień (pon–nd) tego dnia, nie sam dzień
  const ws = M.weekOf(d);
  const weekly = M.activeHabits().filter((h) => h.perWeek && ws[ws.length - 1] >= M.goalStart(h, idx)).map((h) => {
    const n = ws.filter((x) => M.isDone(h, M.habitValue(h, x, idx))).length;
    const today_ = M.isDone(h, M.habitValue(h, d, idx));
    const pw = M.perWeekAt(h, ws[0]), met = n >= pw;
    return `<span class="dd-habit${met ? ' on' : ''}" style="--c:${h.color}" title="${L('w tym tygodniu', 'this week')}">${met ? '✓' : '○'} ${esc(h.name)} · ${Math.min(n, pw)}/${pw}${today_ ? ` <b>${L('(tego dnia)', '(that day)')}</b>` : ''}</span>`;
  }).join('');
  // Geocaching: skrytki znalezione tego dnia (z importu historii), z linkami
  const finds = db.list('find').filter((r) => r.data.date === d).map((r) => r.data);
  const geoHtml = finds.length ? `<details class="dd-sec dd-geo"${finds.length <= 3 ? ' open' : ''}><summary><h4>${L('Geocaching', 'Geocaching')} · ${finds.length}</h4></summary>
    <ul class="dd-finds">${finds.map((c) => `<li><a href="https://coord.info/${esc(c.gc)}" target="_blank" rel="noopener"><b>${esc(c.name || c.gc)}</b></a> <span class="muted">${esc(c.gc)}${c.d ? ` · D${c.d}/T${c.t}` : ''}${(c.state && c.state !== 'None') || c.country ? ` · ${esc(c.state && c.state !== 'None' ? c.state : c.country)}` : ''}</span></li>`).join('')}</ul></details>` : '';
  const local = db.list('event').filter((r) => r.data.date <= d && d <= (r.data.endDate || r.data.date)).map((r) => r.data);
  const evHtml = (list) => list.map((e) => `<li>${e.birthday ? ico('cake') : `<span class="dd-time">${esc(e.time || L('cały dzień', 'all day'))}</span>`} ${esc(e.title)}${e.location ? ` <span class="muted">· ${esc(e.location)}</span>` : ''}</li>`).join('');
  const song = M.moduleOn('muzyka') ? MU.songOf(MU.dayRec(d)) : null; // ta sama piosenka co na małej karcie
  return `<div class="day-details">
    ${song ? `<div class="dd-sec"><h4>${L('Piosenka dnia', 'Song of the day')}</h4><div class="mu-song">${MU.coverHtml(song)}<div class="mu-meta"><b><a href="#/muzyka?d=${d}" data-close>${esc(song.t)}</a></b><span class="muted small">${esc(song.a)}</span></div>${MU.spotifyHtml(song)}</div></div>` : ''}
    ${habits.length ? `<div class="dd-sec"><h4>${L('Nawyki', 'Habits')}</h4><div class="dd-habits">${chips}</div></div>` : ''}
    ${weekly ? `<div class="dd-sec"><h4>${L('Tygodniowe (cały tydzień)', 'Weekly (whole week)')}</h4><div class="dd-habits">${weekly}</div></div>` : ''}
    ${geoHtml}
    <div class="dd-place" data-placebox></div>
    ${day.mood || day.energy ? `<p class="small muted">${day.mood ? `${L('Nastrój', 'Mood')} ${MOOD_FACES[day.mood - 1] || ''}` : ''}${day.mood && day.energy ? ' · ' : ''}${day.energy ? `${L('Energia', 'Energy')} ${day.energy}/5` : ''}</p>` : ''}
    <div class="dd-sec" data-events ${local.length ? '' : 'hidden'}><h4>${L('Kalendarz', 'Calendar')}</h4><ul class="dd-events">${evHtml(local)}</ul></div>
  </div>`;
}
const withTravel = () => M.moduleOn('podroze');
// Miejsce dnia: zapisane widać jako tekst z ołówkiem, pole otwiera się dopiero na życzenie
let placeDirty = false;
function bindPlace(m, d) {
  const box = m.querySelector('[data-placebox]');
  const view = () => {
    const place = db.getDay(d).place || '', near = place || !withTravel() ? [] : citiesByDay()[d] || [];
    // Podróże mają tego dnia inne miasto: dajemy poprawić (brakujące dopisuje się samo po zapisaniu)
    const gap = place && withTravel() ? travelGap(d, place) : { miss: [], wrong: [] }, fix = gap.miss.length && gap.wrong.length;
    box.innerHTML = place
      ? `<div class="dd-prow">${ico('mapPin')} <span class="dd-pname">${esc(place)}</span><button type="button" class="icon-btn sm" data-pedit title="${L('Zmień miejsce', 'Change place')}" aria-label="${L('Zmień miejsce', 'Change place')}">${icon('edit', 16)}</button></div>
        ${fix ? `<div class="dd-prow"><button type="button" class="chip-btn" data-ptravel>${icon('edit', 14)} ${L(`Popraw w Podróżach (jest: ${esc(gap.wrong.join(', '))})`, `Fix in Travel (now: ${esc(gap.wrong.join(', '))})`)}</button></div>` : ''}`
      : `<div class="dd-prow">${ico('mapPin')} ${near.length ? `<span class="muted">${L('Z Podróży tego dnia:', 'From Travel that day:')}</span>${near.map((c) => `<button type="button" class="chip-btn" data-pset="${esc(c)}">${icon('check', 14)} ${esc(c)}</button>`).join('')}<button type="button" class="link-btn small" data-pedit>${L('inne miejsce', 'another place')}</button>` : `<button type="button" class="link-btn small" data-pedit>${L('Dodaj miejsce', 'Add a place')}</button>`}</div>`;
  };
  const fixTravel = () => {
    box.querySelector('[data-ptravel]')?.parentElement.remove();
    box.insertAdjacentHTML('beforeend', '<div class="tv-fix" data-pres></div>');
    travelPanel(box.querySelector('[data-pres]'), d, db.getDay(d).place, () => view());
  };
  const save = async (place) => {
    await db.updateDay(d, { place });
    m.querySelector('[data-daysum]').innerHTML = daySummary(d, M.buildIndex());
    if (!placeDirty) { placeDirty = true; document.addEventListener('dpd:modalclose', () => { placeDirty = false; setTimeout(() => ctxRef?.rerender(), 50); }, { once: true }); } // karta pod oknem też pokaże miejsce
    view();
    if (!withTravel() || !place || !travelGap(d, place).miss.length) return;
    const still = () => db.getDay(d).place === place;
    if ((travelGap(d, place).wrong.length || !await addDayTo(d, place, still)) && still() && box.querySelector('[data-pedit]')) fixTravel();
  };
  const edit = () => {
    const old = db.getDay(d).place || '';
    box.innerHTML = `<form class="dd-prow">${ico('mapPin')} <input name="place" value="${esc(old)}" placeholder="${L('np. Poznań', 'e.g. Berlin')}" aria-label="${L('Miejsce', 'Place')}" autocomplete="off"><button class="btn sm">${L('Zapisz', 'Save')}</button></form>`;
    const f = box.querySelector('form'), i = f.place;
    let done = false;
    const commit = () => { if (done) return; done = true; const v = i.value.trim(); if (v === old) view(); else save(v); };
    f.onsubmit = (e) => { e.preventDefault(); commit(); };
    i.onchange = commit; // kliknięcie obok też zapisuje
    i.onkeydown = (e) => { if (e.key === 'Escape') { e.preventDefault(); done = true; view(); } };
    i.focus(); i.setSelectionRange(old.length, old.length);
  };
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if ('pedit' in b.dataset) edit();
    else if (b.dataset.pset) save(b.dataset.pset);
    else if ('ptravel' in b.dataset) fixTravel();
  });
  view();
}

// Miejsca ze skrytek: dni ze zdjęciem bez miejsca, w których Podróże znają miasto. Karta w „Import filmu” znika, gdy nic nie zostało
function placesTodo() {
  if (!withTravel() || !M.moduleOn('geo')) return [];
  const by = citiesByDay();
  return db.list('frame').map((f) => f.date).filter((d) => by[d] && !db.getDay(d).place && !db.getDay(d).placeSkip).sort().reverse().map((d) => ({ d, cities: by[d] }));
}
function placesModal() {
  const m = openModal(`<h2>${L('Miejsca ze skrytek', 'Places from caches')}</h2>
    <p class="muted small">${L('Dni z jednym miastem są już zaznaczone. Przy kilku wybierz właściwe. Dzień bez wyboru zostaje na później.', 'Days with one city are already selected. With several, pick the right ones. Days with nothing selected stay for later.')}</p><div data-years></div>`, { wide: true });
  bindZoomImg(m);
  const box = m.querySelector('[data-years]');
  const draw = (openY) => {
    const todo = placesTodo(), ys = [...new Set(todo.map((x) => x.d.slice(0, 4)))];
    if (!ys.length) { closeModal(); toast(L('Wszystkie miejsca uzupełnione', 'All places filled in')); return; }
    box.innerHTML = ys.map((y) => { const l = todo.filter((x) => x.d.startsWith(y)); return `<details class="month-group" data-y="${y}"${y === (ys.includes(openY) ? openY : ys[0]) ? ' open' : ''}><summary><b>${y}</b><span class="muted small">${l.length} ${plural(l.length, 'dzień', 'dni', 'dni', ['day', 'days'])}</span></summary>
      <ul class="pf-list">${l.map(({ d, cities }) => `<li data-d="${d}"><button type="button" class="pf-img" title="${L('Powiększ', 'Enlarge')}" aria-label="${L('Powiększ zdjęcie', 'Enlarge photo')}"><img data-blob="${esc(db.get(frameId(d)).data.path)}" data-zoomimg alt="" loading="lazy"></button><div><b>${fmtDate(d)}</b><div class="pf-chips">${cities.map((c) => `<button type="button" class="chip sm${cities.length === 1 ? ' on' : ''}" data-c="${esc(c)}" aria-pressed="${cities.length === 1}">${esc(c)}</button>`).join('')}<button type="button" class="link-btn small" data-other>${L('inne', 'other')}</button><button type="button" class="link-btn small" data-skip>${L('pomiń', 'skip')}</button></div></div></li>`).join('')}</ul>
      <div class="form-actions pf-bar"><button type="button" class="btn" data-save></button></div></details>`; }).join('');
    box.querySelectorAll('details').forEach((g) => { count(g); const h = () => { if (g.open && !g.dataset.h) { g.dataset.h = 1; hydrateImages(g); } }; g.addEventListener('toggle', h); h(); });
  };
  const chosen = (li) => (li.dataset.saved ? '' : li.querySelector('.pf-own input') ? li.querySelector('.pf-own input').value.trim() : [...li.querySelectorAll('.chip.on')].map((c) => c.dataset.c).join(', '));
  const count = (g) => { const n = [...g.querySelectorAll('li')].filter(chosen).length, b = g.querySelector('[data-save]'); b.textContent = L(`Zapisz zaznaczone (${n})`, `Save selected (${n})`); b.disabled = !n; };
  const put = (items) => db.saveMany(items.map(([d, patch]) => { const cur = db.getDay(d); return { kind: 'day', id: `day:${d}`, data: { ...cur, h: cur.h || {}, ...patch, date: d } }; }));
  // jeden dzień załatwiony (zapisany albo pominięty): znika z listy, reszta zaznaczeń zostaje
  const finish = async (li, patch) => {
    const g = li.closest('details'); if (patch) await put([[li.dataset.d, patch]]); li.remove();
    const n = g.querySelectorAll('li').length; if (!n) { draw(); return; }
    count(g); g.querySelector('summary span').textContent = `${n} ${plural(n, 'dzień', 'dni', 'dni', ['day', 'days'])}`;
  };
  const saveOwn = async (li) => { const v = chosen(li); if (!v) { li.querySelector('.pf-own input').focus(); return; }
    await put([[li.dataset.d, { place: v }]]); toast(L(`Zapisano: ${v}`, `Saved: ${v}`));
    if (!travelGap(li.dataset.d, v).miss.length) { finish(li); return; }
    // skoro propozycja była zła, od razu poprawiamy ten dzień w Podróżach
    li.dataset.saved = 1; count(li.closest('details'));
    const host = li.querySelector('.pf-own'); host.className = 'tv-fix';
    travelPanel(host, li.dataset.d, v, () => finish(li));
  };
  // „inne”: własne miejsce zapisuje się od razu (Zapisz albo Enter), Esc wraca do propozycji
  const own = (li, on) => {
    li.querySelector('.pf-own')?.remove(); li.querySelector('.pf-chips').hidden = on;
    if (on) { li.querySelector('.pf-chips').insertAdjacentHTML('afterend', `<div class="pf-own"><input placeholder="${L('np. Poznań', 'e.g. Berlin')}" aria-label="${L('Miejsce', 'Place')}" autocomplete="off"><button type="button" class="btn sm" data-ownsave>${L('Zapisz', 'Save')}</button></div>`); li.querySelector('input').focus(); }
    count(li.closest('details'));
  };
  box.addEventListener('keydown', (e) => {
    if (!e.target.matches('.pf-own input')) return;
    if (e.key === 'Enter') { e.preventDefault(); saveOwn(e.target.closest('li')); }
    if (e.key === 'Escape') { e.preventDefault(); own(e.target.closest('li'), false); }
  });
  box.addEventListener('input', (e) => count(e.target.closest('details')));
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const g = b.closest('details'), li = b.closest('li');
    if (b.dataset.c) { const on = b.classList.toggle('on'); b.setAttribute('aria-pressed', on); count(g); }
    else if ('other' in b.dataset) own(li, true);
    else if ('ownsave' in b.dataset) saveOwn(li);
    else if ('skip' in b.dataset) finish(li, { placeSkip: true });
    else if ('save' in b.dataset) {
      const items = [...g.querySelectorAll('li')].map((x) => [x.dataset.d, { place: chosen(x) }]).filter(([, p]) => p.place);
      await put(items); toast(L(`Zapisane miejsca: ${items.length}`, `Places saved: ${items.length}`)); draw(g.dataset.y);
    }
  });
  document.addEventListener('dpd:modalclose', () => setTimeout(() => ctxRef?.rerender(), 50), { once: true });
  draw();
}

function bindDayDetails(m, d) {
  bindPlace(m, d);
  // Wydarzenia z Kalendarza Google dociągamy w tle (także dla dawnych dat)
  import('./calendar.js').then(async ({ googleEventsOn }) => {
    const list = await googleEventsOn(d);
    if (!list?.length || !document.body.contains(m)) return;
    const box = m.querySelector('[data-events]');
    const ul = box.querySelector('ul');
    ul.insertAdjacentHTML('beforeend', list.map((e) => `<li>${e.birthday ? ico('cake') : `<span class="dd-time">${esc(e.time || L('cały dzień', 'all day'))}</span>`} ${esc(e.title)}${e.location ? ` <span class="muted">· ${esc(e.location)}</span>` : ''}</li>`).join(''));
    box.hidden = false;
  }).catch(() => {});
}
