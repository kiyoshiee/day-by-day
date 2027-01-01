// Strona „Twój rok” (#/rok?y=2026): mapa ciepła całego roku ze wszystkich modułów, kafelki z liczbami
// i „opowieść” – pełnoekranowe karty do przewijania, na końcu karta do zapisania jako obrazek.
// Nie ma jej w menu: wchodzi się z karty na „Dziś” (15 grudnia – 15 stycznia), z Nawyki → Rok i z Finanse → Rok.
import * as M from '../model.js';
import * as db from '../db.js';
import { yearHeatmap, barChart } from '../charts.js';
import { icon, toast, emptyState, todayBtn, hydrateImages } from '../ui.js';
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
  return `<a class="card yr-wrap-card" href="#/migawki?tab=podsumowanie&y=${y}&story=1"><span class="ywc-glow"></span><span class="ywc-txt"><small>${L('Podsumowanie roku', 'Year in review')}</small><b>${L(`Twój ${y}`, `Your ${y}`)}</b><span>${L('Kilometry, nawyki, dania, wydatki i najlepsze dni w kilku kartach.', 'Kilometres, habits, dishes, spending and your best days in a few cards.')}</span></span><span class="btn sm">▶ ${L('Zobacz', 'Watch')}</span></a>`;
}

// Na stronie ikony liniowe zamiast emoji (emoji zostają tylko w obrazku do zapisania – canvas)
const EI = { '✨': 'star', '💯': 'check', '🔥': 'flame', '🏅': 'trophy', '🏃': 'run', '🚴': 'bike', '⏱️': 'clock', '⚖️': 'scale', '🍳': 'cook', '🗣️': 'lang', '🃏': 'cards', '📦': 'package', '✈️': 'plane', '🎧': 'music', '💸': 'wallet', '📸': 'camera', '✅': 'tasks', '📅': 'calendar', '🌟': 'star' };
const ei = (e, size = 20) => icon(EI[e] || 'star', size);

// ---------- Małe wykresy (kafelki i opowieść) ----------
const nowMonth = (y) => (y === Number(today().slice(0, 4)) ? Number(today().slice(5, 7)) - 1 : 11);
// 12 słupków; najwyższy w kolorze i podpisany
function vBars(v, fmt, y) {
  const max = Math.max(...v); if (!(max > 0) || v.filter((x) => x > 0).length < 2) return '';
  const top = v.indexOf(max), last = nowMonth(y);
  return `<span class="yv-bars" role="img" aria-label="${L('Miesiące', 'Months')}: ${v.slice(0, last + 1).map((x, i) => `${MONTHS_SHORT[i]} ${fmt(x)}`).join(', ')}">${v.map((x, i) => `<span class="${i === top ? 'top' : ''}${i > last ? ' off' : ''}" title="${cap(MONTHS[i])}: ${fmt(x)}">${i === top ? `<em>${fmt(x)}</em>` : ''}<i style="height:${x > 0 ? Math.max(6, Math.round((x / max) * 100)) : 3}%"></i><small>${MONTHS_SHORT[i][0]}</small></span>`).join('')}</span>`;
}
// Ranking z paskami
function vRank(l, fmt) {
  if (l.length < 2) return '';
  const max = l[0].v || 1;
  return `<span class="yv-rank">${l.map((x, i) => `<span><small>${i + 1}</small><span>${esc(x.name)}</span><b>${fmt(x.v)}</b><i style="width:${Math.max(3, Math.round((x.v / max) * 100))}%"></i></span>`).join('')}</span>`;
}
const countryName = (cc) => { try { return new Intl.DisplayNames([isPL() ? 'pl' : 'en'], { type: 'region' }).of(cc.toUpperCase()) || cc; } catch { return cc; } };
const vPart = (p) => `<span class="yv-part" role="img" aria-label="${Math.round(p * 100)}%"><i style="width:${Math.round(Math.min(1, p) * 100)}%"></i></span>`;
function vLine(v) {
  if (v.length < 3) return '';
  const lo = Math.min(...v), hi = Math.max(...v), X = (i) => 4 + (i / (v.length - 1)) * 192, Yy = (n) => 6 + (1 - (n - lo) / (hi - lo || 1)) * 48;
  return `<svg class="yv-line" viewBox="0 0 200 60" role="img" aria-label="${v.map((n) => fmtNum(n, 1)).join(', ')} kg"><polyline points="${v.map((n, i) => `${X(i).toFixed(1)},${Yy(n).toFixed(1)}`).join(' ')}"/><circle cx="${X(v.length - 1)}" cy="${Yy(v.at(-1)).toFixed(1)}" r="4"/></svg>`;
}
// Cały rok w kropkach: im pełniejszy dzień, tym mocniejszy kolor
const vDots = (S) => `<span class="yv-dots" aria-hidden="true">${Object.values(S.days).map((x) => `<i style="opacity:${x.score > 0 ? (0.25 + 0.75 * x.score).toFixed(2) : 0.08}"></i>`).join('')}</span>`;
const vPhotos = (l) => (l.length ? `<span class="yv-photos">${l.map((p) => `<img data-blob="${esc(p)}" alt="">`).join('')}</span>` : '');
const vChips = (l) => (l.length ? `<span class="yv-chips">${l.map((x) => `<span>${x}</span>`).join('')}</span>` : '');
// Porównanie z zeszłym rokiem (do tego samego dnia)
function vsPrev(now, prev, y, fmt) {
  if (!(prev > 0) || !(now > 0)) return '';
  const d = now - prev; if (Math.abs(d) / prev < 0.03) return L(`Prawie tyle samo co w ${y - 1}`, `About the same as in ${y - 1}`);
  return d > 0 ? L(`O ${fmt(d)} więcej niż w ${y - 1}`, `${fmt(d)} more than in ${y - 1}`) : L(`O ${fmt(-d)} mniej niż w ${y - 1}`, `${fmt(-d)} less than in ${y - 1}`);
}
const times = (v) => fmtNum(v, v < 10 ? 1 : 0);
// „1,3 maratonu”, „3 maratony”, „14 maratonów”
const timesOf = (v, frac, few, many) => { const n = Number(v.toFixed(v < 10 ? 1 : 0)); return `${times(v)} ${Number.isInteger(n) && n !== 1 ? plural(n, frac, few, many) : frac}`; };

// Karty: kolor, emoji, nagłówek, wielka liczba, podpis; g – grupa na stronie, viz – wykres, fact – zdanie, które daje liczbie skalę
function slides(S) {
  const out = [];
  const add = (c, e, h, big, sub, x = {}) => out.push({ c, e, h, big, sub, ...x });
  const n0 = (v) => fmtNum(v, 0), h0 = (v) => `${fmtNum(v, v < 10 ? 1 : 0)} h`, B = S.by;
  const en = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  add('#7c6cf2', '✨', L(`Twój ${S.y}`, `Your ${S.y}`), `${S.activeDays}`, L(`${plural(S.activeDays, 'aktywny dzień', 'aktywne dni', 'aktywnych dni')} – z odhaczonym nawykiem albo wpisem`, `${S.activeDays === 1 ? 'active day' : 'active days'} – with a ticked habit or an entry`), { viz: vDots(S), fact: L(`To ${Math.round((S.activeDays / S.nDays) * 100)}% ${S.nDays >= 365 ? 'roku' : 'dni od stycznia'}`, `That’s ${Math.round((S.activeDays / S.nDays) * 100)}% of ${S.nDays >= 365 ? 'the year' : 'days since January'}`) });
  if (S.perfect) add('#22c55e', '💯', L('Pełne dni', 'Full days'), `${S.perfect}`, L('wszystkie nawyki dnia odhaczone', 'every daily habit ticked'), { g: 'habits', viz: vBars(B.perfect, n0, S.y), fact: S.perfect >= 20 ? L(`Średnio ${times(S.perfect / (S.nDays / 7))} w tygodniu`, `${times(S.perfect / (S.nDays / 7))} a week on average`) : '' });
  if (S.streak?.best >= 3) add(S.streak.h.color || '#f5a524', '🔥', L('Najdłuższa seria', 'Longest streak'), `${S.streak.best} ${L(plural(S.streak.best, 'dzień', 'dni', 'dni'), S.streak.best === 1 ? 'day' : 'days')}`, esc(S.streak.h.name), { g: 'habits', viz: vPart(S.streak.best / S.nDays), fact: S.streak.best >= 60 ? L(`Czyli ${timesOf(S.streak.best / 30.4, 'miesiąca', 'miesiące', 'miesięcy')} bez przerwy`, `That’s ${times(S.streak.best / 30.4)} months without a break`) : '' });
  if (S.bestHabit) add(S.bestHabit.h.color || '#7c6cf2', '🏅', L('Najwierniejszy nawyk', 'Most consistent habit'), esc(S.bestHabit.h.name), L(`${Math.round(S.bestHabit.rate * 100)}% dni`, `${Math.round(S.bestHabit.rate * 100)}% of days`), { g: 'habits', wide: true, viz: vRank(S.topHabits, (v) => `${Math.round(v * 100)}%`) });
  if (on('bieganie') && S.runKm) add('#22c55e', '🏃', L('Przebiegnięte', 'Ran'), km(S.runKm), L(`${S.runs} ${plural(S.runs, 'bieg', 'biegi', 'biegów')}, najdłuższy ${km(S.longestRun)}`, `${en(S.runs, 'run', 'runs')}, longest ${km(S.longestRun)}`), { g: 'move', viz: vBars(B.run, n0, S.y), fact: S.runKm >= 46.5 ? L(`To ${timesOf(S.runKm / 42.195, 'maratonu', 'maratony', 'maratonów')}`, `That’s ${times(S.runKm / 42.195)} marathons`) : '', cmp: vsPrev(S.runKm, S.prev.run, S.y, km) });
  if (on('rower') && S.rideKm) add('#0ea5e9', '🚴', L('Na rowerze', 'Cycled'), km(S.rideKm), L(`${S.rides} ${plural(S.rides, 'jazda', 'jazdy', 'jazd')}`, en(S.rides, 'ride', 'rides')), { g: 'move', viz: vBars(B.ride, n0, S.y), fact: S.rideKm >= 350 ? L(`Jak ${timesOf(S.rideKm / 170, 'etapu', 'etapy', 'etapów')} Tour de France`, `Like ${times(S.rideKm / 170)} Tour de France stages`) : '', cmp: vsPrev(S.rideKm, S.prev.ride, S.y, km) });
  if (S.moveMin) add('#14b8a6', '⏱️', L('W ruchu', 'Moving'), hours(S.moveMin), L(`${S.moveDays} ${plural(S.moveDays, 'dzień', 'dni', 'dni')} z treningiem${S.topSport ? ` · najczęściej ${esc(S.topSport.name)}` : ''}`, `${en(S.moveDays, 'day', 'days')} with exercise${S.topSport ? ` · mostly ${esc(S.topSport.name)}` : ''}`), { g: 'move', viz: vBars(B.move, h0, S.y), fact: S.moveMin >= 2880 ? L(`To ${timesOf(S.moveMin / 1440, 'doby', 'doby', 'dób')} bez zatrzymania`, `That’s ${times(S.moveMin / 1440)} days non-stop`) : '' });
  if (on('cialo') && S.weight) { const d = S.weight.to - S.weight.from; add('#14b8a6', '⚖️', L('Waga', 'Weight'), `${d > 0 ? '+' : d < 0 ? '−' : '±'}${fmtNum(Math.abs(d), 1)} kg`, `${fmtNum(S.weight.from, 1)} → ${fmtNum(S.weight.to, 1)} kg`, { g: 'move', viz: vLine(S.weights) }); }
  if (on('kuchnia') && S.meals) add('#f97316', '🍳', L('Ugotowane', 'Cooked'), `${S.meals} ${L(plural(S.meals, 'danie', 'dania', 'dań'), S.meals === 1 ? 'dish' : 'dishes')}`, S.favMeal ? L(`najczęściej: ${esc(S.favMeal.name)} (${S.favMeal.n}×)`, `most often: ${esc(S.favMeal.name)} (${S.favMeal.n}×)`) : '', { g: 'daily', viz: S.topMeals[0]?.v > 1 ? vRank(S.topMeals, (v) => `${v}×`) : vBars(B.meals, n0, S.y), wide: S.topMeals[0]?.v > 1 && S.topMeals.length > 1 });
  if (on('jezyk') && S.langDays) add('#e879f9', '🗣️', L('Nauka języka', 'Language study'), S.langMin ? hours(S.langMin) : `${S.langDays} ${L(plural(S.langDays, 'dzień', 'dni', 'dni'), S.langDays === 1 ? 'day' : 'days')}`, S.langMin ? L(`${S.langDays} ${plural(S.langDays, 'dzień', 'dni', 'dni')} nauki`, en(S.langDays, 'study day', 'study days')) : L('z nauką języka', 'with language study'), { g: 'daily', viz: vBars(B.lang, n0, S.y), fact: L(`${Math.round((S.langDays / S.nDays) * 100)}% dni w roku z nauką`, `${Math.round((S.langDays / S.nDays) * 100)}% of days with study`), cmp: vsPrev(S.langDays, S.prev.lang, S.y, (v) => `${v} ${L(plural(v, 'dzień', 'dni', 'dni'), v === 1 ? 'day' : 'days')}`) });
  if (on('magia') && S.magicMin) add('#f5a524', '🃏', L('Magia', 'Magic'), hours(S.magicMin), L('ćwiczeń z kartami', 'of card practice'), { g: 'daily', viz: vBars(B.magic, h0, S.y), fact: S.magicMin >= 2400 ? L(`Jak ${n0(S.magicMin / 480)} dni pracy po 8 godzin`, `Like ${n0(S.magicMin / 480)} eight-hour working days`) : '', cmp: vsPrev(S.magicMin, S.prev.magic, S.y, hours) });
  if (on('geo') && S.finds) add('#84cc16', '📦', 'Geocaching', `${S.finds}`, L(plural(S.finds, 'znaleziona skrytka', 'znalezione skrytki', 'znalezionych skrytek'), 'caches found'), { g: 'world', viz: vBars(B.geo, n0, S.y), cmp: vsPrev(S.finds, S.prev.geo, S.y, n0) });
  if (on('podroze') && (S.cities || S.newCountries.length)) add('#06b6d4', '✈️', L('Podróże', 'Travel'), `${S.cities} ${L(plural(S.cities, 'miasto', 'miasta', 'miast'), S.cities === 1 ? 'city' : 'cities')}`, S.newCountries.length ? L(`nowe kraje: ${S.newCountries.length}`, `new countries: ${S.newCountries.length}`) : '', { g: 'world', wide: S.topCities.length > 2, viz: vChips([...S.newCountries.slice(0, 4).map((cc) => `<img src="https://flagcdn.com/${cc.toLowerCase()}.svg" alt=""> ${esc(countryName(cc))}`), ...S.topCities.map((c) => esc(c.name))]) });
  if (on('muzyka') && S.plays) add('#e11d48', '🎧', L('Muzyka', 'Music'), `${fmtNum(S.plays, 0)}`, `${L(plural(S.plays, 'odsłuch', 'odsłuchy', 'odsłuchań'), S.plays === 1 ? 'play' : 'plays')}${S.topArtist ? ` · ${L('najwięcej', 'most')}: ${esc(S.topArtist.name)}` : ''}`, { g: 'world', wide: S.topArtists.length > 1, viz: vRank(S.topArtists, n0), fact: L(`Średnio ${n0(S.plays / S.nDays)} dziennie`, `${n0(S.plays / S.nDays)} a day on average`), cmp: vsPrev(S.plays, S.prev.plays, S.y, n0) });
  if (on('finanse') && S.spend) add('#10b981', '💸', L('Wydatki', 'Spending'), money(S.spend), [S.spendFrom && S.spendFrom > `${S.y}-01-31` ? L(`od ${MONTHS_GEN[Number(S.spendFrom.slice(5, 7)) - 1]}`, `since ${MONTHS_GEN[Number(S.spendFrom.slice(5, 7)) - 1]}`) : '', S.topGroup ? L(`najwięcej: ${esc(S.topGroup.name)}`, `most: ${esc(S.topGroup.name)}`) : ''].filter(Boolean).join(' · '), { g: 'daily', wide: S.topGroups.length > 1, viz: vRank(S.topGroups, (v) => money(v)) });
  if (on('sekunda') && S.frames) add('#ec4899', '📸', L('Migawki', 'Snapshots'), `${S.frames}`, L(plural(S.frames, 'dzień uwieczniony', 'dni uwiecznione', 'dni uwiecznionych'), S.frames === 1 ? 'day captured' : 'days captured'), { g: 'world', wide: S.framePaths.length > 2, viz: vPhotos(S.framePaths) });
  if (on('zadania') && S.tasks) add('#6366f1', '✅', L('Zadania', 'Tasks'), `${S.tasks}`, L(plural(S.tasks, 'zrobione', 'zrobione', 'zrobionych'), 'done'), { g: 'daily', viz: vBars(B.tasks, n0, S.y) });
  if (S.bestDay) { const x = S.bestDay, D = [x.hs.total && L(`nawyki ${x.hs.done}/${x.hs.total}`, `habits ${x.hs.done}/${x.hs.total}`), x.move && (x.move.km ? km(x.move.km) : hours(x.move.min)), ...x.meals.slice(0, 2).map(esc), x.lang !== undefined && L('nauka języka', 'language study'), x.magic && L(`magia ${hours(x.magic)}`, `magic ${hours(x.magic)}`), x.geo && L(`skrytki: ${x.geo}`, `caches: ${x.geo}`)].filter(Boolean);
    add('#ec4899', '🌟', L('Najbardziej wypełniony dzień', 'Your fullest day'), fmtDate(x.d, false), L('tyle się zmieściło w jednym dniu', 'all of this in a single day'), { g: 'habits', wide: true, viz: vChips(D) }); }
  if (S.bestMonth !== null) add('#7c6cf2', '📅', L('Najlepszy miesiąc', 'Best month'), cap(MONTHS[S.bestMonth]), S.bestWeekday === null ? '' : L(`a najlepszy dzień tygodnia to ${DOW_FULL[S.bestWeekday]}`, `and your best weekday: ${DOW_FULL[S.bestWeekday]}`), { g: 'habits', viz: vBars(S.monthAvg.map((v) => v || 0), (v) => `${Math.round(v * 100)}%`, S.y) });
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

// W styczniu na start miniony rok, bo bieżący jest jeszcze pusty
const startYear = (years) => { const y = Number(today().slice(0, 4)); return today().slice(5, 7) === '01' && years.includes(y - 1) ? y - 1 : y; };
export function render(p, base = '#/rok?') {
  const years = yearsWithData();
  const y = years.includes(Number(p.y)) ? Number(p.y) : startYear(years);
  const S = yearSummary(y);
  const i = years.indexOf(y);
  const all = slides(S), cur = y === Number(today().slice(0, 4));
  const GROUPS = [['habits', L('Nawyki i dni', 'Habits and days')], ['move', L('Ruch i ciało', 'Movement and body')], ['daily', L('Na co dzień', 'Everyday life')], ['world', L('Świat i kultura', 'World and culture')]];
  const tile = (s) => `<button type="button" class="yr-tile${s.wide && s.viz ? ' wide' : ''}" data-action="story-at" data-i="${all.indexOf(s)}" style="--c:${s.c}"><small><span class="yt-e">${ei(s.e, 16)}</span>${s.h}</small><b>${s.big}</b>${s.sub ? `<span class="muted small">${s.sub}</span>` : ''}${s.viz || ''}</button>`;
  const numbers = `<section class="card yr-tiles-card"><h3>${L(`${y} w liczbach`, `${y} in numbers`)}</h3><p class="muted small">${cur ? L(`Od 1 stycznia do dziś. Dotknij kafelka, żeby zobaczyć więcej.`, `From January 1 to today. Tap a tile to see more.`) : L('Cały rok. Dotknij kafelka, żeby zobaczyć więcej.', 'The whole year. Tap a tile to see more.')}</p>
    ${GROUPS.map(([k, name]) => { const l = all.filter((s) => s.g === k).sort((a, b) => !!(a.wide && a.viz) - !!(b.wide && b.viz)); return l.length ? `<h4>${name}</h4><div class="yr-tiles">${l.map(tile).join('')}</div>` : ''; }).join('') || emptyState(L('Za mało danych z tego roku.', 'Not enough data for this year.'))}</section>`;
  return `<header class="page-head"><div><p class="eyebrow">${L('Podsumowanie', 'Summary')}</p><h1>${L(`Twój ${y}`, `Your ${y}`)}</h1></div>
    ${S.activeDays >= MIN_STORY_DAYS ? `<div class="head-actions"><button class="btn" data-action="story">${icon('film', 18)} ${L('Opowieść', 'Story')}</button></div>` : ''}</header>
  <div class="toolbar"><a class="icon-btn${i > 0 ? '' : ' disabled'}" href="${base}y=${years[i - 1] || y}" aria-label="${L('Poprzedni rok', 'Previous year')}" title="${L('Poprzedni rok', 'Previous year')}">${icon('left')}</a><h2 class="month-title">${y}</h2><a class="icon-btn${i < years.length - 1 ? '' : ' disabled'}" href="${base}y=${years[i + 1] || y}" aria-label="${L('Następny rok', 'Next year')}" title="${L('Następny rok', 'Next year')}">${icon('right')}</a>${todayBtn(`${base}y=${today().slice(0, 4)}`, y === Number(today().slice(0, 4)))}</div>
  ${numbers}
  <section class="panel-dark yr-heat"><div class="heat-head"><h3>${L('Każdy dzień roku', 'Every day of the year')}</h3></div>
    <div class="heat-wrap">${yearHeatmap(y, (d) => { const x = S.days[d]; return x && x.score > 0 ? Math.max(0.08, x.score) : 0; }, { color: '#7c6cf2', onClickAttr: 'goto-day', titleFn: (d) => tip(S.days[d]) || fmtDate(d) })}</div>
    <p class="heat-legend" style="--hc:#7c6cf2">${L('mniej', 'less')} <i style="opacity:.3"></i><i style="opacity:.55"></i><i style="opacity:.8"></i><i></i> ${L('więcej', 'more')} · ${L('aktywne dni', 'active days')}: <b>${S.activeDays}</b>${S.perfect ? ` · ${L('pełne', 'full')}: <b>${S.perfect}</b>` : ''}</p>
    <p class="muted small">${fullnessNote()}</p></section>
  ${moodHeat(y)}
  <div class="stack">
    <section class="card"><h3>${L('Miesiąc po miesiącu', 'Month by month')}</h3>${barChart({ values: S.monthAvg.map((v) => (v === null ? 0 : Math.round(v * 100))), labels: MONTHS_SHORT, color: '#7c6cf2', fmt: (v) => `${v}%`, height: 160, denseVals: true })}<p class="muted small">${L('średnia „pełność” dnia', 'average day fullness')}</p></section>
  </div>`;
}

// ---------- Opowieść: pełny ekran, dotknięcie prawej strony = dalej, lewej = wstecz ----------
const SLIDE_MS = 8000;
function story(S, from = 0, backTo = 0) {
  const sl = slides(S);
  const end = { c: '#7c6cf2', e: '🎉', h: L(`To był Twój ${S.y}`, `That was your ${S.y}`), big: '', sub: '', final: true };
  const all = [...sl, end];
  const el = document.createElement('div'); el.className = 'story';
  let i = Math.min(from, all.length - 1), timer = null, left = SLIDE_MS, since = 0, raf = 0;
  const run = () => { clearTimeout(timer); since = Date.now(); if (!all[i].final) timer = setTimeout(() => { i++; draw(); }, left); };
  // Liczba dolicza się od zera; reszta tekstu (jednostka, minus) stoi w miejscu
  const countUp = (b) => {
    const m = b && !matchMedia('(prefers-reduced-motion: reduce)').matches && b.textContent.match(/^([^\d]*)(\d[\d\s\u00a0\u202f]*)(?:([.,])(\d+))?(\D*)$/); if (!m) return;
    const full = b.textContent, dec = m[4]?.length || 0, sep = m[3] || '', to = Number(m[2].replace(/\D/g, '') + (dec ? `.${m[4]}` : '')); if (!(to > 1)) return;
    const t0 = performance.now(); b.style.minWidth = `${b.offsetWidth}px`;
    const step = (t) => { const p = Math.min(1, (t - t0) / 900), v = to * (1 - (1 - p) ** 3); if (p >= 1 || !b.isConnected) { b.textContent = full; return; } b.textContent = m[1] + fmtNum(Number(v.toFixed(dec)), dec).replace(/[.,](?=\d+$)/, dec ? sep : '$&') + m[5].replace(/^\s*/, m[2].endsWith(' ') || /^\s/.test(m[5]) ? ' ' : ''); raf = requestAnimationFrame(step); };
    cancelAnimationFrame(raf); raf = requestAnimationFrame(step);
  };
  const draw = () => {
    const s = all[i];
    el.style.setProperty('--c', s.c);
    el.innerHTML = `<div class="st-bars">${all.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'cur' : ''}"></i>`).join('')}</div>
      <button class="st-x" aria-label="${L('Zamknij', 'Close')}">${icon('close')}</button>
      <div class="st-body${s.final ? ' fin' : ''}">${s.final ? `<h2>${s.h}</h2><ul class="st-final">${sl.slice(1, 9).map((x) => `<li><span class="st-fi">${ei(x.e, 18)}</span><span>${x.h}</span><b>${x.big}</b></li>`).join('')}</ul>
        <div class="st-actions"><button class="btn" data-share>${icon('download', 16)} ${L('Zapisz obrazek', 'Save image')}</button><button class="btn ghost" data-again>${L('Od początku', 'Replay')}</button></div>`
        : `<p class="st-h">${ei(s.e, 22)} ${s.h}</p><p class="st-big">${s.big}</p>${s.sub ? `<p class="st-sub">${s.sub}</p>` : ''}${s.viz ? `<div class="st-viz">${s.viz}</div>` : ''}${s.fact || s.cmp ? `<p class="st-facts">${[s.fact, s.cmp].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p>` : ''}`}</div>`;
    hydrateImages(el); countUp(el.querySelector('.st-big'));
    left = SLIDE_MS; run();
  };
  // „Wstecz” na telefonie zamyka opowieść (wpis w historii), a każda zmiana adresu też ją sprząta.
  // Przeglądarka przy cofaniu przywraca przewinięcie z poprzedniego ekranu, dlatego sami wracamy tam, skąd opowieść ruszyła.
  const hash = location.hash, wasMode = history.scrollRestoration; history.scrollRestoration = 'manual';
  const settle = () => { const go = () => { if (location.hash === hash) window.scrollTo(0, backTo); }; go(); requestAnimationFrame(() => { go(); setTimeout(() => { go(); history.scrollRestoration = wasMode; }, 60); }); };
  const onPop = () => close(false);
  const close = (user = true) => {
    clearTimeout(timer); cancelAnimationFrame(raf); el.remove(); document.removeEventListener('keydown', key); document.body.classList.remove('no-scroll');
    removeEventListener('popstate', onPop); removeEventListener('hashchange', onPop);
    if (user && history.state?.story) { addEventListener('popstate', settle, { once: true }); history.back(); } else settle();
  };
  const key = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight' && i < all.length - 1) { i++; draw(); } else if (e.key === 'ArrowLeft' && i > 0) { i--; draw(); } };
  // Przytrzymanie palca zatrzymuje kartę
  let held = 0;
  el.addEventListener('pointerdown', (e) => { if (all[i].final || e.target.closest('button')) return; held = Date.now(); clearTimeout(timer); left = Math.max(800, left - (Date.now() - since)); el.classList.add('hold'); });
  const release = () => { if (!el.classList.contains('hold')) return; el.classList.remove('hold'); run(); };
  el.addEventListener('pointerup', release); el.addEventListener('pointercancel', release);
  el.addEventListener('click', (e) => {
    if (e.target.closest('.st-x')) return close();
    if (e.target.closest('[data-share]')) return shareImage(S, sl);
    if (e.target.closest('[data-again]')) { i = 0; return draw(); }
    if (all[i].final) return;
    if (held && Date.now() - held > 350) { held = 0; return; }
    held = 0;
    i = Math.max(0, Math.min(all.length - 1, i + (e.clientX < innerWidth * 0.3 ? -1 : 1))); draw();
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
  const y = years.includes(Number(p.y)) ? Number(p.y) : startYear(years);
  if (p.story) { history.replaceState(null, '', location.hash.replace(/[&?]story=1/, '')); const S = yearSummary(y); if (S.activeDays >= MIN_STORY_DAYS) story(S); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    if (t.dataset.action === 'story') story(yearSummary(y));
    else if (t.dataset.action === 'story-at') story(yearSummary(y), Number(t.dataset.i), window.scrollY);
    else if (t.dataset.action === 'goto-day') ctx.go('dzis', { d: t.dataset.date });
  });
}
