// Widok "Sekunda dziennie": klatki z rocznych filmów "1 sekunda dziennie".
// Film nigdzie nie jest wysyłany – przeglądarka sama wycina po jednej klatce na dzień
// i zapisuje tylko małe zdjęcia JPG.

import * as db from '../db.js';
import * as M from '../model.js';
import { setBusy } from '../app.js';
import { icon, openModal, closeModal, toast, compressImage, hydrateImages, emptyState } from '../ui.js';
import { today, iso, fmtDate, esc, daysInYear, MONTHS, MONTHS_GEN, cap, fmtNum, fmtMinutes, sum, pad } from '../util.js';

const FIRST_YEAR = 2018;
const framePath = (date) => `frames/${date.slice(0, 4)}/${date.slice(5)}.jpg`;
const frameId = (date) => `frame:${date}`;

const shiftMD = (md, n) => { const d = new Date(2024, Number(md.slice(0, 2)) - 1, Number(md.slice(3)) + n); return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const mdLabel = (md) => `${Number(md.slice(3))} ${MONTHS_GEN[Number(md.slice(0, 2)) - 1]}`;
const isValidDate = (date) => { const d = new Date(date + 'T12:00'); return !isNaN(d) && iso(d) === date; };

function years() {
  const cur = new Date().getFullYear();
  const min = Math.min(FIRST_YEAR, ...db.list('frame').map((f) => Number(f.date.slice(0, 4))));
  return [...Array(cur - min + 1)].map((_, i) => cur - i);
}

function daySummary(date, idx) {
  const day = db.getDay(date);
  const bits = [];
  const runs = db.list('run').filter((r) => r.data.date === date);
  if (runs.length) bits.push(`🏃 ${fmtNum(sum(runs.map((r) => Number(r.data.km))), 1)} km`);
  const rides = db.list('ride').filter((r) => r.data.date === date);
  if (rides.length) bits.push(`🚴 ${fmtNum(sum(rides.map((r) => Number(r.data.km))), 1)} km`);
  const meals = db.list('meal').filter((r) => r.data.date === date);
  if (meals.length) bits.push(`🍳 ${meals.map((m) => esc(m.data.name)).join(', ')}`);
  const magic = db.list('magic').filter((r) => r.data.date === date);
  if (magic.length) bits.push(`🃏 ${fmtMinutes(sum(magic.map((m) => Number(m.data.minutes))))}`);
  const sc = M.dayScore(date, idx);
  if (sc.done) bits.push(`✓ ${sc.done}/${sc.total} nawyków`);
  return `${day.note ? `<p class="quote">„${esc(day.note)}”</p>` : ''}${bits.length ? `<p class="muted small">${bits.join(' · ')}</p>` : ''}`;
}

function dayTab(md) {
  const idx = M.buildIndex();
  const t = today();
  const cards = years().map((y) => {
    const date = `${y}-${md}`;
    if (!isValidDate(date)) return '';
    if (date > t) return '';
    const f = db.get(frameId(date));
    return `<article class="frame-card${date === t ? ' is-today' : ''}">
      <div class="frame-img">${f ? `<img data-blob="${esc(f.data.path)}" alt="${date}" data-action="zoom" data-date="${date}">`
        : `<label class="frame-empty">${icon('camera', 22)}<span>dodaj klatkę</span><input type="file" accept="image/*" hidden data-action="upload" data-date="${date}"></label>`}</div>
      <div class="frame-meta"><b>${y}</b><span class="muted small">${cap(new Date(date + 'T12:00').toLocaleDateString('pl-PL', { weekday: 'long' }))}</span></div>
      ${daySummary(date, idx)}
    </article>`;
  }).join('');
  return `<div class="toolbar">
      <a class="icon-btn" href="#/sekunda?d=${shiftMD(md, -1)}">${icon('left')}</a>
      <h2 class="month-title">${mdLabel(md)}</h2>
      <a class="icon-btn" href="#/sekunda?d=${shiftMD(md, 1)}">${icon('right')}</a>
      ${md !== t.slice(5) ? `<a class="btn ghost sm" href="#/sekunda">Dziś</a>` : ''}
    </div>
    <div class="frames-grid">${cards}</div>`;
}

function yearTab(y) {
  const frames = db.list('frame').filter((f) => f.date.startsWith(String(y))).sort((a, b) => a.date.localeCompare(b.date));
  const byMonth = Array.from({ length: 12 }, () => []);
  frames.forEach((f) => byMonth[Number(f.date.slice(5, 7)) - 1].push(f));
  return `<div class="toolbar">
      <a class="icon-btn" href="#/sekunda?tab=rok&y=${y - 1}">${icon('left')}</a>
      <h2 class="month-title">${y} <span class="muted small">${frames.length} klatek</span></h2>
      <a class="icon-btn" href="#/sekunda?tab=rok&y=${y + 1}">${icon('right')}</a>
    </div>
    ${frames.length ? byMonth.map((fs, i) => fs.length ? `<h3 class="section-title">${cap(MONTHS[i])}</h3><div class="thumbs">${fs.map((f) => `<button class="thumb" data-action="zoom" data-date="${f.date}"><img data-blob="${esc(f.data.path)}" alt=""><span>${Number(f.date.slice(8))}</span></button>`).join('')}</div>` : '').join('')
      : `<div class="card">${emptyState(`Brak klatek z ${y}.`, `<a class="btn" href="#/sekunda?tab=import&y=${y}">${icon('upload', 18)} Wgraj film z ${y}</a>`)}</div>`}`;
}

function importTab(y) {
  const ys = years();
  const counts = Object.fromEntries(ys.map((yy) => [yy, db.list('frame').filter((f) => f.date.startsWith(String(yy))).length]));
  return `<div class="grid-2 import-layout">
    <section class="card">
      <h2>Wgraj film roczny</h2>
      <p class="muted">Wybierz film z danego roku. Przeglądarka wytnie po jednej klatce na każdy dzień. Sam film nigdzie nie jest wysyłany.</p>
      <form class="form" data-form="import">
        <div class="row2">
          <label>Rok filmu<select name="year">${ys.map((yy) => `<option value="${yy}"${yy === y ? ' selected' : ''}>${yy}${counts[yy] ? ` (${counts[yy]} klatek)` : ''}</option>`).join('')}</select></label>
          <label>1 stycznia zaczyna się w sekundzie<input name="offset" type="number" step="0.1" min="0" value="6"></label>
        </div>
        <label class="btn file-btn">${icon('film', 18)} Wybierz plik wideo<input type="file" accept="video/*" hidden name="file"></label>
        <div class="video-box" hidden>
          <video muted playsinline preload="auto"></video>
          <div class="checker">
            <p><b>Sprawdź dopasowanie.</b> Przesuń suwak i zobacz, czy klatka pasuje do daty. Jeśli nie, popraw przesunięcie.</p>
            <input type="range" name="day" min="1" max="365" value="1">
            <p class="day-label"></p>
            <div class="nudge"><button type="button" class="btn ghost sm" data-nudge="-1">−1 s</button><button type="button" class="btn ghost sm" data-nudge="-0.1">−0,1 s</button><button type="button" class="btn ghost sm" data-nudge="0.1">+0,1 s</button><button type="button" class="btn ghost sm" data-nudge="1">+1 s</button></div>
            <p class="muted small info"></p>
            <label class="inline"><input type="checkbox" name="overwrite"> Nadpisz klatki, które już istnieją</label>
            <button type="submit" class="btn">${icon('film', 18)} Wytnij klatki</button>
            <div class="progress" hidden><span></span></div>
            <p class="status"></p>
          </div>
        </div>
      </form>
    </section>
    <section class="card">
      <h3>Stan lat</h3>
      <div class="rate-list">${ys.map((yy) => `<div class="rate"><span>${yy}</span><span class="pbar"><span style="width:${Math.round((counts[yy] / daysInYear(yy)) * 100)}%;background:var(--accent)"></span></span><b>${counts[yy]}</b></div>`).join('')}</div>
      <p class="muted small">Wskazówka: jeśli film z iPhone'a (HEVC/.mov) się nie otwiera, wyeksportuj go jako MP4 (H.264) albo otwórz tę stronę w Safari na telefonie.</p>
    </section>
  </div>`;
}

export function render(p) {
  const tab = ['rok', 'import'].includes(p.tab) ? p.tab : 'dzien';
  const md = /^\d{2}-\d{2}$/.test(p.d || '') ? p.d : today().slice(5);
  const y = Number(p.y) || new Date().getFullYear() - (tab === 'import' ? 0 : 0);
  return `<header class="page-head"><div><p class="eyebrow">1 sekunda dziennie</p><h1>Ten dzień w historii</h1></div>
    <div class="seg"><a href="#/sekunda?d=${md}" class="${tab === 'dzien' ? 'on' : ''}">Dzień</a><a href="#/sekunda?tab=rok&y=${y}" class="${tab === 'rok' ? 'on' : ''}">Rok</a><a href="#/sekunda?tab=import" class="${tab === 'import' ? 'on' : ''}">Import filmu</a></div></header>
    ${tab === 'dzien' ? dayTab(md) : tab === 'rok' ? yearTab(y) : importTab(Number(p.y) || new Date().getFullYear() - 1)}`;
}

// ---------- Podgląd klatki (lightbox) ----------
function lightbox(date) {
  const all = db.list('frame').map((f) => f.date).sort();
  const show = (d) => {
    const f = db.get(frameId(d));
    if (!f) return;
    const i = all.indexOf(d);
    const m = openModal(`<div class="lightbox"><img data-blob="${esc(f.data.path)}" alt="">
      <div class="row-between"><button class="icon-btn" data-nav="${all[i - 1] || ''}" ${i > 0 ? '' : 'disabled'}>${icon('left')}</button>
      <div class="center"><b>${fmtDate(d)}</b>${daySummary(d, M.buildIndex())}</div>
      <button class="icon-btn" data-nav="${all[i + 1] || ''}" ${i < all.length - 1 ? '' : 'disabled'}>${icon('right')}</button></div>
      <div class="center"><a class="btn ghost sm" href="#/sekunda?d=${d.slice(5)}" data-close>Ten dzień w innych latach</a>
      <label class="btn ghost sm">${icon('camera', 14)} Podmień<input type="file" accept="image/*" hidden data-replace="${d}"></label></div></div>`, { wide: true });
    m.addEventListener('click', (e) => { const b = e.target.closest('[data-nav]'); if (b && b.dataset.nav) show(b.dataset.nav); });
    m.querySelector('[data-replace]').onchange = async (e) => { await saveFrame(d, e.target.files[0]); show(d); };
    const key = (e) => { if (!document.body.contains(m)) return document.removeEventListener('keydown', key); if (e.key === 'ArrowLeft' && all[i - 1]) { document.removeEventListener('keydown', key); show(all[i - 1]); } if (e.key === 'ArrowRight' && all[i + 1]) { document.removeEventListener('keydown', key); show(all[i + 1]); } };
    document.addEventListener('keydown', key);
  };
  show(date);
}

async function saveFrame(date, file) {
  if (!file) return;
  const blob = await compressImage(file, 720, 0.78);
  await db.putBlob(framePath(date), blob);
  await db.save('frame', { date, path: framePath(date) }, frameId(date));
  toast('Zapisano klatkę');
}

// ---------- Wycinanie klatek ----------
const seek = (v, t) => new Promise((res, rej) => {
  const done = () => { v.removeEventListener('seeked', done); v.removeEventListener('error', fail); clearTimeout(to); res(); };
  const fail = () => { v.removeEventListener('seeked', done); rej(new Error('Błąd odczytu filmu')); };
  const to = setTimeout(done, 4000);
  v.addEventListener('seeked', done); v.addEventListener('error', fail);
  v.currentTime = t;
});

function mountImport(el, ctx) {
  const f = el.querySelector('[data-form="import"]');
  if (!f) return;
  const video = f.querySelector('video');
  const box = f.querySelector('.video-box');
  let url = null, running = false, cancel = false;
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
    f.querySelector('.info').innerHTML = `Film trwa ${fmtNum(video.duration, 1)} s. ${ok
      ? `Ostatni dzień (31 grudnia) wypada na ${fmtNum(last, 1)} s ✓`
      : `Przy tym przesunięciu zmieści się ${Math.max(0, fits)} dni (do ${fmtDate(dayDate(Math.max(1, fits)), false)}). Jeśli film kończy się wcześniej, to normalne.`}`;
    f.querySelector('[type=submit]').innerHTML = `${icon('film', 18)} Wytnij ${Math.min(n, Math.max(0, fits))} klatek z ${year()}`;
  };
  const preview = async () => {
    const i = Number(f.day.value);
    f.querySelector('.day-label').innerHTML = `Dzień ${i}: <b>${fmtDate(dayDate(i))}</b> → ${fmtNum(offset() + i - 1 + 0.5, 1)} s filmu`;
    if (video.duration) await seek(video, Math.min(video.duration - 0.05, offset() + i - 1 + 0.5));
  };

  f.file.onchange = () => {
    const file = f.file.files[0]; if (!file) return;
    if (url) URL.revokeObjectURL(url);
    url = URL.createObjectURL(file);
    video.src = url;
    box.hidden = false;
    f.querySelector('.status').textContent = 'Ładuję film…';
    video.onloadedmetadata = async () => {
      if (!Number.isFinite(video.duration)) {
        // niektóre pliki (np. WebM) nie mają zapisanej długości – wymuszamy jej odczyt
        await new Promise((r) => { video.ondurationchange = () => { if (Number.isFinite(video.duration)) { video.ondurationchange = null; r(); } }; video.currentTime = 1e9; });
      }
      f.querySelector('.status').textContent = ''; updateInfo(); preview();
    };
    video.onerror = () => { f.querySelector('.status').textContent = 'Przeglądarka nie umie odtworzyć tego pliku. Spróbuj MP4 (H.264).'; };
  };
  f.day.oninput = preview;
  f.offset.oninput = () => { updateInfo(); preview(); };
  f.year.onchange = () => { updateInfo(); preview(); };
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
    btn.textContent = 'Przerwij';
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
        batch.push({ kind: 'frame', id: frameId(date), data: { date, path: framePath(date) } });
        made++;
        if (batch.length >= 30) { await db.saveMany(batch); batch = []; }
        bar.firstElementChild.style.width = `${Math.round(((i + 1) / n) * 100)}%`;
        status.textContent = `${fmtDate(date)} · ${made} klatek`;
      }
      if (batch.length) await db.saveMany(batch);
      status.innerHTML = `<b>${cancel ? 'Przerwano.' : 'Gotowe!'}</b> Zapisano ${made} klatek${skipped ? `, pominięto ${skipped} istniejących` : ''}. <a href="#/sekunda?tab=rok&y=${year()}">Zobacz rok ${year()} →</a>`;
      toast(`Zapisano ${made} klatek`);
    } catch (err) {
      if (batch.length) await db.saveMany(batch);
      status.textContent = `Błąd: ${err.message}`;
    } finally {
      running = false; setBusy(false);
      window.removeEventListener('beforeunload', onLeave);
      updateInfo();
    }
  };
}

export function mount(el, p, ctx) {
  mountImport(el, ctx);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action="zoom"]');
    if (t) lightbox(t.dataset.date);
  });
  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.action === 'upload') { await saveFrame(t.dataset.date, t.files[0]); ctx.rerender(); }
  });
}
