// Strona „Twój rok” (#/rok?y=2026): mapa ciepła całego roku ze wszystkich modułów, kafelki z liczbami
// i „opowieść” – pełnoekranowe karty do przewijania, na końcu karta do zapisania jako obrazek.
// Nie ma jej w menu: wchodzi się z karty na „Dziś” (15 grudnia – 15 stycznia), z Nawyki → Rok i z Finanse → Rok.
import * as M from '../model.js';
import * as db from '../db.js';
import { yearHeatmap, barChart } from '../charts.js';
import { icon, toast, emptyState, todayBtn } from '../ui.js';
import { today, esc, fmtNum, fmtMinutes, fmtDate, MONTHS, MONTHS_GEN, MONTHS_SHORT, DOW_FULL, cap } from '../util.js';
import { L, plural, isPL } from '../i18n.js';
import { money } from '../stats.js';
import { yearSummary, yearsWithData } from '../yearstats.js';

const on = (k) => M.moduleOn(k);
const km = (v) => `${fmtNum(v, v >= 100 ? 0 : 1)} km`;
const hours = (min) => (min >= 120 ? `${fmtNum(min / 60, 0)} h` : fmtMinutes(min));
// Okno, w którym na „Dziś” pokazuje się karta podsumowania (15.12–15.01); w styczniu – poprzedni rok
export function wrapYear(d = today()) {
  const md = d.slice(5);
  if (md >= '12-15') return Number(d.slice(0, 4));
  if (md <= '01-15') return Number(d.slice(0, 4)) - 1;
  return null;
}
// Opis miary „pełności dnia” – wymienia tylko włączone moduły
function fullnessNote() {
  const on = (...ks) => ks.some((k) => M.moduleOn(k));
  const parts = [
    on('bieganie', 'rower', 'aktywnosci') && L('trening', 'exercise'), on('kuchnia') && L('ugotowane danie', 'a cooked dish'),
    on('jezyk') && L('nauka', 'study'), on('sekunda') && L('migawka', 'a snapshot'), on('geo') && 'geocaching',
  ].filter(Boolean);
  return parts.length ? L(`Im ciemniej, tym pełniejszy dzień: odhaczone nawyki plus ${parts.join(', ')}.`, `The darker, the fuller the day: ticked habits plus ${parts.join(', ')}.`)
    : L('Im ciemniej, tym pełniejszy dzień: im więcej odhaczonych nawyków.', 'The darker, the fuller the day: the more habits ticked.');
}
const MIN_STORY_DAYS = 14; // od tylu aktywnych dni w roku jest co pokazać w podsumowaniu

export function wrapCard(d = today()) {
  const y = wrapYear(d); if (!y || d !== today()) return '';
  if (yearSummary(y).activeDays < MIN_STORY_DAYS) return ''; // nowa osoba bez wpisów nie dostaje pustej historii
  return `<a class="card yr-wrap-card" href="#/migawki?tab=podsumowanie&y=${y}&story=1"><span class="ywc-glow"></span><span class="ywc-txt"><small>${L('Podsumowanie roku', 'Year in review')}</small><b>${L(`Twój ${y}`, `Your ${y}`)}</b><span>${L('Kilometry, nawyki, dania, wydatki i najlepsze dni – w kilku kartach.', 'Kilometres, habits, dishes, spending and your best days – in a few cards.')}</span></span><span class="btn sm">▶ ${L('Zobacz', 'Watch')}</span></a>`;
}

// Na stronie ikony liniowe zamiast emoji (emoji zostają tylko w obrazku do zapisania – canvas)
const EI = { '✨': 'star', '💯': 'check', '🔥': 'flame', '🏅': 'trophy', '🏃': 'run', '🚴': 'bike', '⏱️': 'clock', '⚖️': 'scale', '🍳': 'cook', '🗣️': 'lang', '🃏': 'cards', '📦': 'package', '✈️': 'plane', '🎧': 'music', '💸': 'wallet', '📸': 'camera', '✅': 'tasks', '📅': 'calendar' };
const ei = (e, size = 20) => icon(EI[e] || 'star', size);

// Karty opowieści: [kolor, emoji, nagłówek, wielka liczba, podpis]
function slides(S) {
  const out = [];
  const add = (c, e, h, big, sub) => out.push({ c, e, h, big, sub });
  const en = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  add('#7c6cf2', '✨', L(`Twój ${S.y}`, `Your ${S.y}`), `${S.activeDays}`, L(`${plural(S.activeDays, 'aktywny dzień', 'aktywne dni', 'aktywnych dni')} – z odhaczonym nawykiem albo wpisem`, `${S.activeDays === 1 ? 'active day' : 'active days'} – with a ticked habit or an entry`));
  if (S.perfect) add('#22c55e', '💯', L('Pełne dni', 'Full days'), `${S.perfect}`, L('wszystkie nawyki dnia odhaczone', 'every daily habit ticked'));
  if (S.streak?.best >= 3) add(S.streak.h.color || '#f5a524', '🔥', L('Najdłuższa seria', 'Longest streak'), `${S.streak.best} ${L(plural(S.streak.best, 'dzień', 'dni', 'dni'), S.streak.best === 1 ? 'day' : 'days')}`, esc(S.streak.h.name));
  if (S.bestHabit) add(S.bestHabit.h.color || '#7c6cf2', '🏅', L('Najwierniejszy nawyk', 'Most consistent habit'), esc(S.bestHabit.h.name), L(`${Math.round(S.bestHabit.rate * 100)}% dni`, `${Math.round(S.bestHabit.rate * 100)}% of days`));
  if (on('bieganie') && S.runKm) add('#22c55e', '🏃', L('Przebiegnięte', 'Ran'), km(S.runKm), L(`${S.runs} ${plural(S.runs, 'bieg', 'biegi', 'biegów')}, najdłuższy ${km(S.longestRun)}`, `${en(S.runs, 'run', 'runs')}, longest ${km(S.longestRun)}`));
  if (on('rower') && S.rideKm) add('#0ea5e9', '🚴', L('Na rowerze', 'Cycled'), km(S.rideKm), L(`${S.rides} ${plural(S.rides, 'jazda', 'jazdy', 'jazd')}`, en(S.rides, 'ride', 'rides')));
  if (S.moveMin) add('#14b8a6', '⏱️', L('W ruchu', 'Moving'), hours(S.moveMin), L(`${S.moveDays} ${plural(S.moveDays, 'dzień', 'dni', 'dni')} z treningiem${S.topSport ? ` · najczęściej ${esc(S.topSport.name)}` : ''}`, `${en(S.moveDays, 'day', 'days')} with exercise${S.topSport ? ` · mostly ${esc(S.topSport.name)}` : ''}`));
  if (on('cialo') && S.weight) { const d = S.weight.to - S.weight.from; add('#14b8a6', '⚖️', L('Waga', 'Weight'), `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmtNum(Math.abs(d), 1)} kg`, `${fmtNum(S.weight.from, 1)} → ${fmtNum(S.weight.to, 1)} kg`); }
  if (on('kuchnia') && S.meals) add('#f97316', '🍳', L('Ugotowane', 'Cooked'), `${S.meals} ${L(plural(S.meals, 'danie', 'dania', 'dań'), S.meals === 1 ? 'dish' : 'dishes')}`, S.favMeal ? L(`najczęściej: ${esc(S.favMeal.name)} (${S.favMeal.n}×)`, `most often: ${esc(S.favMeal.name)} (${S.favMeal.n}×)`) : '');
  if (on('jezyk') && S.langDays) add('#e879f9', '🗣️', L('Nauka języka', 'Language study'), S.langMin ? hours(S.langMin) : `${S.langDays} ${L(plural(S.langDays, 'dzień', 'dni', 'dni'), S.langDays === 1 ? 'day' : 'days')}`, S.langMin ? L(`${S.langDays} ${plural(S.langDays, 'dzień', 'dni', 'dni')} nauki`, en(S.langDays, 'study day', 'study days')) : L('z nauką języka', 'with language study'));
  if (on('magia') && S.magicMin) add('#f5a524', '🃏', L('Magia', 'Magic'), hours(S.magicMin), L('ćwiczeń z kartami', 'of card practice'));
  if (on('geo') && S.finds) add('#84cc16', '📦', 'Geocaching', `${S.finds}`, L(plural(S.finds, 'znaleziona skrytka', 'znalezione skrytki', 'znalezionych skrytek'), 'caches found'));
  if (on('podroze') && (S.cities || S.newCountries.length)) add('#06b6d4', '✈️', L('Podróże', 'Travel'), `${S.cities} ${L(plural(S.cities, 'miasto', 'miasta', 'miast'), S.cities === 1 ? 'city' : 'cities')}`, S.newCountries.length ? L(`nowe kraje: ${S.newCountries.length}`, `new countries: ${S.newCountries.length}`) : '');
  if (on('muzyka') && S.plays) add('#e11d48', '🎧', L('Muzyka', 'Music'), `${fmtNum(S.plays, 0)}`, `${L(plural(S.plays, 'odsłuch', 'odsłuchy', 'odsłuchań'), S.plays === 1 ? 'play' : 'plays')}${S.topArtist ? ` · ${L('najwięcej', 'most')}: ${esc(S.topArtist.name)}` : ''}`);
  if (on('finanse') && S.spend) add('#10b981', '💸', L('Wydatki', 'Spending'), money(S.spend), [S.spendFrom && S.spendFrom > `${S.y}-01-31` ? L(`od ${MONTHS_GEN[Number(S.spendFrom.slice(5, 7)) - 1]}`, `since ${MONTHS_GEN[Number(S.spendFrom.slice(5, 7)) - 1]}`) : '', S.topGroup ? L(`najwięcej: ${esc(S.topGroup.name)}`, `most: ${esc(S.topGroup.name)}`) : '', S.topPayee ? L(`najczęstsze miejsce: ${esc(S.topPayee.name)} (${S.topPayee.n}×)`, `most visited: ${esc(S.topPayee.name)} (${S.topPayee.n}×)`) : ''].filter(Boolean).join('<br>'));
  if (on('sekunda') && S.frames) add('#ec4899', '📸', L('Migawki', 'Snapshots'), `${S.frames}`, L(plural(S.frames, 'dzień uwieczniony', 'dni uwiecznione', 'dni uwiecznionych'), S.frames === 1 ? 'day captured' : 'days captured'));
  if (on('zadania') && S.tasks) add('#6366f1', '✅', L('Zadania', 'Tasks'), `${S.tasks}`, L(plural(S.tasks, 'zrobione', 'zrobione', 'zrobionych'), 'done'));
  if (S.bestMonth !== null) add('#7c6cf2', '📅', L('Najlepszy miesiąc', 'Best month'), cap(MONTHS[S.bestMonth]), S.bestWeekday === null ? '' : L(`a najlepszy dzień tygodnia to ${DOW_FULL[S.bestWeekday]}`, `and your best weekday: ${DOW_FULL[S.bestWeekday]}`));
  return out;
}

const tip = (x) => {
  if (!x) return '';
  const p = [fmtDate(x.d)];
  if (x.hs.total) p.push(L(`nawyki ${x.hs.done}/${x.hs.total}`, `habits ${x.hs.done}/${x.hs.total}`));
  if (x.move && (x.move.km || x.move.min >= 1)) p.push(x.move.km ? km(x.move.km) : hours(x.move.min));
  if (x.meals.length) p.push(`🍳 ${x.meals[0]}`);
  if (x.lang !== undefined) p.push(L('język', 'language'));
  if (x.geo) p.push(`📦 ${x.geo}`);
  if (x.frame) p.push('📸');
  if (x.spend) p.push(money(x.spend));
  return p.join(' · ');
};

// Rok w pikselach według nastroju (1–5 z karty „Dziś”): czerwony = ciężko, zielony = świetnie
const MOOD_C = ['#ef4444', '#f97316', '#eab308', '#84cc16', '#22c55e'];
function moodHeat(y) {
  const t = today(), names = L('ciężko|słabo|tak sobie|dobrze|świetnie', 'rough|low|okay|good|great').split('|');
  const ms = [];
  for (let d = new Date(y, 0, 1); d.getFullYear() === y; d.setDate(d.getDate() + 1)) { const k = `${y}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (k > t) break; const m = db.getDay(k).mood; if (m) ms.push(m); }
  if (ms.length < 5) return '';
  const avg = ms.reduce((a, b) => a + b, 0) / ms.length;
  return `<section class="panel-dark yr-heat"><div class="heat-head"><h3>${L('Nastrój dzień po dniu', 'Mood day by day')}</h3></div>
    <div class="heat-wrap">${yearHeatmap(y, (d) => db.getDay(d).mood || 0, { colorFn: (v) => MOOD_C[v - 1], onClickAttr: 'goto-day', titleFn: (d, v) => `${fmtDate(d)}${v ? ` · ${names[v - 1]}` : ''}` })}</div>
    <p class="heat-legend mood-legend">${names.map((n, i) => `<span><i style="background:${MOOD_C[i]}"></i>${n}</span>`).join('')}<span>${L('dni z wpisem', 'days logged')}: <b>${ms.length}</b> · ${L('średnio', 'average')}: <b>${fmtNum(avg, 1)}</b></span></p></section>`;
}

export function render(p, base = '#/rok?') {
  const years = yearsWithData();
  const y = years.includes(Number(p.y)) ? Number(p.y) : Number(today().slice(0, 4));
  const S = yearSummary(y);
  const i = years.indexOf(y);
  const tiles = slides(S).slice(1);
  return `<header class="page-head"><div><p class="eyebrow">${L('Podsumowanie', 'Summary')}</p><h1>${L(`Twój ${y}`, `Your ${y}`)}</h1></div>
    ${S.activeDays >= MIN_STORY_DAYS ? `<div class="head-actions"><button class="btn" data-action="story">${icon('film', 18)} ${L('Opowieść', 'Story')}</button></div>` : ''}</header>
  <div class="toolbar"><a class="icon-btn${i > 0 ? '' : ' disabled'}" href="${base}y=${years[i - 1] || y}" aria-label="${L('Poprzedni rok', 'Previous year')}" title="${L('Poprzedni rok', 'Previous year')}">${icon('left')}</a><h2 class="month-title">${y}</h2><a class="icon-btn${i < years.length - 1 ? '' : ' disabled'}" href="${base}y=${years[i + 1] || y}" aria-label="${L('Następny rok', 'Next year')}" title="${L('Następny rok', 'Next year')}">${icon('right')}</a>${todayBtn('#/rok', y === Number(today().slice(0, 4)))}</div>
  <section class="panel-dark yr-heat"><div class="heat-head"><h3>${L('Każdy dzień roku', 'Every day of the year')}</h3></div>
    <div class="heat-wrap">${yearHeatmap(y, (d) => { const x = S.days[d]; return x && x.score > 0 ? Math.max(0.08, x.score) : 0; }, { color: '#7c6cf2', onClickAttr: 'goto-day', titleFn: (d) => tip(S.days[d]) || fmtDate(d) })}</div>
    <p class="heat-legend" style="--hc:#7c6cf2">${L('mniej', 'less')} <i style="opacity:.3"></i><i style="opacity:.55"></i><i style="opacity:.8"></i><i></i> ${L('więcej', 'more')} · ${L('aktywne dni', 'active days')}: <b>${S.activeDays}</b>${S.perfect ? ` · ${L('pełne', 'full')}: <b>${S.perfect}</b>` : ''}</p>
    <p class="muted small">${fullnessNote()}</p></section>
  ${moodHeat(y)}
  <div class="grid-2">
    <section class="card"><h3>${L('Miesiąc po miesiącu', 'Month by month')}</h3>${barChart({ values: S.monthAvg.map((v) => (v === null ? 0 : Math.round(v * 100))), labels: MONTHS_SHORT, color: '#7c6cf2', fmt: (v) => `${v}%`, height: 160, denseVals: true })}<p class="muted small">${L('średnia „pełność” dnia', 'average day fullness')}</p></section>
    <section class="card yr-tiles-card"><h3>${L('W liczbach', 'In numbers')}</h3><div class="yr-tiles">${tiles.map((s) => `<div class="yr-tile" style="--c:${s.c}"><span class="yt-e">${ei(s.e)}</span><small>${s.h}</small><b>${s.big}</b>${s.sub ? `<span class="muted small">${s.sub}</span>` : ''}</div>`).join('') || emptyState(L('Za mało danych z tego roku.', 'Not enough data for this year.'))}</div></section>
  </div>`;
}

// ---------- Opowieść: pełny ekran, dotknięcie prawej strony = dalej, lewej = wstecz ----------
function story(S) {
  const sl = slides(S);
  const end = { c: '#7c6cf2', e: '🎉', h: L(`To był Twój ${S.y}`, `That was your ${S.y}`), big: '', sub: '', final: true };
  const all = [...sl, end];
  const el = document.createElement('div'); el.className = 'story';
  let i = 0, timer = null;
  const draw = () => {
    const s = all[i];
    el.style.setProperty('--c', s.c);
    el.innerHTML = `<div class="st-bars">${all.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'cur' : ''}"></i>`).join('')}</div>
      <button class="st-x" aria-label="${L('Zamknij', 'Close')}">${icon('close')}</button>
      <div class="st-body">${s.final ? `<p class="st-e">${ei(s.e, 40)}</p><h2>${s.h}</h2><ul class="st-final">${sl.slice(1, 9).map((x) => `<li><span class="st-fi">${ei(x.e, 18)}</span><span>${x.h}</span><b>${x.big}</b></li>`).join('')}</ul>
        <div class="st-actions"><button class="btn" data-share>${icon('download', 16)} ${L('Zapisz obrazek', 'Save image')}</button><button class="btn ghost" data-again>↺ ${L('Od początku', 'Replay')}</button></div>`
        : `<p class="st-e">${ei(s.e, 40)}</p><p class="st-h">${s.h}</p><p class="st-big">${s.big}</p>${s.sub ? `<p class="st-sub">${s.sub}</p>` : ''}`}</div>
      ${s.final ? '' : `<p class="st-hint">${L('‹ wstecz · dalej ›', '‹ back · next ›')}</p>`}`;
    clearTimeout(timer);
    if (!s.final) timer = setTimeout(() => { i++; draw(); }, 6000);
  };
  // „Wstecz” na telefonie zamyka opowieść (wpis w historii), a każda zmiana adresu też ją sprząta
  const onPop = () => close(false);
  const close = (user = true) => {
    clearTimeout(timer); el.remove(); document.removeEventListener('keydown', key); document.body.classList.remove('no-scroll');
    removeEventListener('popstate', onPop); removeEventListener('hashchange', onPop);
    if (user && history.state?.story) history.back();
  };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight' && i < all.length - 1) { i++; draw(); } else if (e.key === 'ArrowLeft' && i > 0) { i--; draw(); } };
  el.addEventListener('click', (e) => {
    if (e.target.closest('.st-x')) return close();
    if (e.target.closest('[data-share]')) return shareImage(S, sl);
    if (e.target.closest('[data-again]')) { i = 0; return draw(); }
    if (all[i].final) return;
    const left = e.clientX < innerWidth * 0.3;
    i = Math.max(0, Math.min(all.length - 1, i + (left ? -1 : 1))); draw();
  });
  document.addEventListener('keydown', key);
  history.pushState({ ...(history.state || {}), story: 1 }, '');
  addEventListener('popstate', onPop); addEventListener('hashchange', onPop);
  document.body.appendChild(el); document.body.classList.add('no-scroll');
  draw();
}

// Obrazek 1080×1350 z najważniejszymi liczbami (do zapisania albo udostępnienia)
async function shareImage(S, sl) {
  const W = 1080, H = 1350, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const bg = g.createLinearGradient(0, 0, W, H); bg.addColorStop(0, '#1b1540'); bg.addColorStop(1, '#0b0d14');
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(124,108,242,.22)'; g.beginPath(); g.arc(W - 40, H - 160, 300, 0, Math.PI * 2); g.fill();
  const font = (w, s) => `${w} ${s}px Montserrat, Inter, system-ui, sans-serif`;
  g.fillStyle = '#a5a0ff'; g.font = font(700, 34); g.fillText('day by day.', 80, 110);
  g.fillStyle = '#fff'; g.font = font(900, 110); g.fillText(L(`Mój ${S.y}`, `My ${S.y}`), 80, 250);
  const rows = sl.slice(1, 9);
  const plain = (s) => String(s).replace(/<br>/g, ' · ').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  rows.forEach((r, k) => {
    const y = 360 + k * 112;
    g.fillStyle = 'rgba(255,255,255,.06)'; g.beginPath(); if (g.roundRect) g.roundRect(70, y - 70, W - 140, 96, 24); else g.rect(70, y - 70, W - 140, 96); g.fill();
    g.fillStyle = '#fff'; g.font = font(400, 46); g.fillText(r.e, 100, y - 6);
    g.fillStyle = 'rgba(255,255,255,.65)'; g.font = font(600, 30); g.fillText(plain(r.h), 180, y - 10); const lw = 180 + g.measureText(plain(r.h)).width;
    g.fillStyle = '#fff'; g.font = font(900, 44); let t = plain(r.big); while (t.length > 3 && W - 100 - g.measureText(t).width < lw + 30) t = `${t.slice(0, -2).trimEnd()}…`; g.fillText(t, W - 100 - g.measureText(t).width, y - 4);
  });
  g.fillStyle = 'rgba(255,255,255,.5)'; g.font = font(600, 28); g.fillText(L(`${S.activeDays} ${plural(S.activeDays, 'aktywny dzień', 'aktywne dni', 'aktywnych dni')}`, `${S.activeDays} ${S.activeDays === 1 ? 'active day' : 'active days'}`), 80, H - 70);
  const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
  const file = new File([blob], `moj-${S.y}.png`, { type: 'image/png' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: L(`Mój ${S.y}`, `My ${S.y}`) }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  toast(L('Zapisano obrazek', 'Image saved'));
}

export function mount(el, p, ctx) {
  const years = yearsWithData();
  const y = years.includes(Number(p.y)) ? Number(p.y) : Number(today().slice(0, 4));
  if (p.story) { history.replaceState(null, '', location.hash.replace(/[&?]story=1/, '')); const S = yearSummary(y); if (S.activeDays >= MIN_STORY_DAYS) story(S); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    if (t.dataset.action === 'story') story(yearSummary(y));
    else if (t.dataset.action === 'goto-day') ctx.go('dzis', { d: t.dataset.date });
  });
}
