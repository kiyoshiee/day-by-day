// Wspólny widok dla sportów dystansowych: Bieganie i Rower.
// Dziennik treningów, rekordy, wykresy, import ze Stravy (activities.csv – biegi i jazdy naraz).

import * as db from '../db.js';
import { pageTitle, sameRun } from '../model.js';
import { barChart, lineChart } from '../charts.js';
import { icon, ico, openModal, closeModal, toast, savedToast, deletedToast, pills, bindPills, emptyState, formData, pickYear, yearChips } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, num, fmtNum, fmtDuration, parseDuration, fmtPace, fmtMinutes, sum, parseCSV, iso, pad, MONTHS_SHORT, MONTHS, DOW_SHORT, cap, dm } from '../util.js';
import { L, plural, getLang } from '../i18n.js';
import { markImported, stravaBadge } from '../imports.js';
import { timeBtn, tpOpen } from './calendar.js'; // ten sam wybór godziny co w Kalendarzu
import { TRK_VER, zipEntries, parseTrack, analyze, routeSvg } from '../tracks.js';
import { runPanel, planPanel, saveLongDay, saveQuality, saveRunKm, saveSched, predictions, goalModal, raceModal } from '../runplan.js';

const FEEL = {
  get 1() { return L('ciężko', 'hard'); },
  get 2() { return L('słabo', 'meh'); },
  get 3() { return L('ok', 'ok'); },
  get 4() { return L('dobrze', 'good'); },
  get 5() { return L('lekko', 'easy'); },
};

export const SPORTS = {
  run: {
    kind: 'run', route: 'bieganie',
    get title() { return L('Bieganie', 'Running'); },
    get noun() { return L('bieg', 'run'); },
    get nounPl() { return L('biegów', 'runs'); },
    get addLabel() { return L('Dodaj bieg', 'Add run'); },
    get newTitle() { return L('Nowy bieg', 'New run'); },
    color: '#22c55e', speed: 'pace', fastMinKm: 3,
    get namePh() { return L('np. Poranny bieg', 'e.g. Morning run'); },
    get routePh() { return L('np. pętla nad rzeką', 'e.g. river loop'); },
    get types() { return { easy: L('Spokojny', 'Easy'), long: L('Długi', 'Long'), tempo: L('Tempo', 'Tempo'), interval: L('Interwały', 'Intervals'), race: L('Zawody', 'Race'), trail: L('Trail', 'Trail') }; },
    get distances() { return [[1, '1 km'], [5, '5 km'], [10, '10 km'], [15, '15 km'], [21.0975, L('Półmaraton', 'Half marathon')], [30, '30 km'], [42.195, L('Maraton', 'Marathon')]]; },
  },
  ride: {
    kind: 'ride', route: 'rower',
    get title() { return L('Rower', 'Cycling'); },
    get noun() { return L('jazda', 'ride'); },
    get nounPl() { return L('jazd', 'rides'); },
    get addLabel() { return L('Dodaj jazdę', 'Add ride'); },
    get newTitle() { return L('Nowa jazda', 'New ride'); },
    color: '#0ea5e9', speed: 'kmh', fastMinKm: 10,
    get namePh() { return L('np. Popołudniowa jazda', 'e.g. Afternoon ride'); },
    get routePh() { return L('np. Wisła do Tyńca i z powrotem', 'e.g. along the river and back'); },
    get types() { return { road: L('Szosa', 'Road'), gravel: L('Gravel', 'Gravel'), mtb: L('MTB', 'MTB'), city: L('Miasto / dojazd', 'City / commute'), trainer: L('Trenażer', 'Indoor trainer'), ebike: L('E-bike', 'E-bike') }; },
    distances: [[10, '10 km'], [20, '20 km'], [30, '30 km'], [50, '50 km'], [100, '100 km'], [150, '150 km']],
  },
};

// Liczba treningów z odmianą (1 bieg, 2 biegi, 5 biegów)
const countNoun = (cfg, n) => plural(n, cfg.noun, cfg.kind === 'ride' ? L('jazdy', 'rides') : L('biegi', 'runs'), cfg.nounPl, [cfg.noun, cfg.nounPl]);

const pace = (r) => (r.km > 0 && r.sec > 0 ? r.sec / r.km : null);
const kmh = (r) => (r.km > 0 && r.sec > 0 ? r.km / (r.sec / 3600) : null);
const fmtKmh = (v) => (v ? `${fmtNum(v, 1)} km/h` : '–');
// Fizycznie niemożliwe wyniki (błąd GPS / zapomniany stoper) nie liczą się do tempa, średnich i rekordów:
// bieg szybszy niż 2:30/km albo wolniejszy niż 25:00/km; rower średnio powyżej 70 km/h albo poniżej 3 km/h.
const plausible = (cfg, r) => (cfg.speed === 'pace' ? pace(r) >= 150 && pace(r) <= 1500 : kmh(r) >= 3 && kmh(r) <= 70);

// Rekordy: ogólne (najdłuższy, najszybszy, przewyższenie, czas, najlepszy tydzień i miesiąc) i najlepsze czasy na dystansach.
// value = liczba, unit = jednostka (mniejsza, obok), ic = ikona kafelka.
function records(cfg, all0, yr) { // yr: czy pisać rok (niepotrzebny, gdy wybrany jest jeden)
  const all = all0.filter((r) => !r.noRec); // „pomiń w rekordach” (np. błąd GPS)
  const out = [], dist = [];
  const run = cfg.kind === 'run';
  const longest = [...all].sort((a, b) => b.km - a.km)[0];
  if (longest) out.push({ ic: 'route', label: run ? L('Najdłuższy bieg', 'Longest run') : L('Najdłuższa jazda', 'Longest ride'), value: fmtNum(longest.km, run ? 2 : 1), unit: 'km', item: longest, sub: `${longest.sec ? `${fmtDuration(longest.sec)} · ` : ''}${fmtDate(longest.date, yr)}` });
  const items = all.filter((r) => plausible(cfg, r));
  const cand = items.filter((r) => r.km >= cfg.fastMinKm && pace(r));
  const fast = cand.sort((a, b) => pace(a) - pace(b))[0];
  if (fast) out.push(cfg.speed === 'pace'
    ? { ic: 'bolt', label: L(`Najszybsze tempo (≥ ${cfg.fastMinKm} km)`, `Fastest pace (≥ ${cfg.fastMinKm} km)`), value: fmtPace(pace(fast)).replace(/\s*\/km$/, ''), unit: '/km', item: fast }
    : { ic: 'bolt', label: L(`Najwyższa średnia (≥ ${cfg.fastMinKm} km)`, `Best average (≥ ${cfg.fastMinKm} km)`), value: fmtNum(kmh(fast), 1), unit: 'km/h', item: fast });
  const climb = [...all].filter((r) => r.elev).sort((a, b) => b.elev - a.elev)[0];
  if (climb) out.push({ ic: 'mountain', label: L('Największe przewyższenie', 'Most climbing'), value: fmtNum(climb.elev, 0), unit: 'm', item: climb });
  // rekord czasu: rower poniżej 5 km/h średnio to raczej zapomniany stoper – pomijamy (w statystykach zostaje)
  const timeMax = [...items].filter((r) => r.sec && (run || kmh(r) >= 5)).sort((a, b) => b.sec - a.sec)[0];
  if (timeMax && timeMax !== longest) out.push({ ic: 'clock', label: L('Najdłużej w ruchu', 'Longest moving time'), value: fmtDuration(timeMax.sec), item: timeMax });
  // najlepszy tydzień i miesiąc (suma km)
  const best = (keyFn) => {
    const m = {};
    for (const r of all) { const k = keyFn(r.date); (m[k] ||= { km: 0, n: 0 }); m[k].km += r.km; m[k].n++; }
    return Object.entries(m).sort((a, b) => b[1].km - a[1].km)[0];
  };
  const bw = best((d) => weekStart(d));
  if (bw && all.length > 1) out.push({ ic: 'calendar', label: L('Najlepszy tydzień', 'Best week'), value: fmtNum(bw[1].km, run ? 1 : 0), unit: 'km', sub: `${L('od', 'from')} ${fmtDate(bw[0], yr)} · ${bw[1].n} ${countNoun(cfg, bw[1].n)}` });
  const bm = best((d) => d.slice(0, 7));
  if (bm && all.length > 1) out.push({ ic: 'trophy', label: L('Najlepszy miesiąc', 'Best month'), value: fmtNum(bm[1].km, run ? 1 : 0), unit: 'km', sub: `${MONTHS[Number(bm[0].slice(5)) - 1]}${yr ? ` ${bm[0].slice(0, 4)}` : ''} · ${bm[1].n} ${countNoun(cfg, bm[1].n)}` });
  for (const [d, label] of cfg.distances) {
    // prawdziwy najszybszy odcinek z trasy (be), a gdy go nie ma – średnia z całego treningu (szacunek)
    let c = null, cs = Infinity, fromTrack = false;
    for (const r of items) {
      const b = r.be?.[String(d)];
      const okB = b && d * 1000 / b <= (run ? 6.7 : 22); // odrzucamy fizycznie niemożliwe odcinki (błąd GPS)
      const s = okB ? b : r.km >= d * 0.985 && pace(r) ? pace(r) * d : null;
      if (s && s < cs) { c = r; cs = s; fromTrack = !!okB; }
    }
    if (c) {
      const sp = run ? fmtPace(cs / d) : fmtKmh(d / (cs / 3600));
      const within = fromTrack && c.km > d * 1.03 ? ` · ${L('w trakcie', 'within')} ${fmtNum(c.km, run ? 1 : 0)} km` : '';
      dist.push({ dist: label, d, value: fmtDuration(cs), item: c, est: !fromTrack && Math.abs(c.km - d) > d * 0.03, sub: `${sp}${within} · ${fmtDate(c.date)}` });
    }
  }
  // zawsze na końcu: najdłuższy trening z jego prawdziwym czasem (pomijamy tylko, gdy to dokładnie ostatni dystans)
  const lg = items.filter((r) => r.sec).sort((a, b) => b.km - a.km)[0];
  const lastD = dist.length ? dist[dist.length - 1].d : 0;
  if (lg && lg.km > lastD * 1.005) dist.push({ dist: `${L('Najdłuższy', 'Longest')} · ${fmtNum(lg.km, run ? 2 : 1)} km`, value: fmtDuration(lg.sec), item: lg, sub: `${speedText(cfg, lg)} · ${fmtDate(lg.date)}` });
  return { out, dist };
}

const speedText = (cfg, r) => (cfg.speed === 'pace' ? fmtPace(pace(r)) : fmtKmh(kmh(r)));

// Kafelek rekordu: z treningiem (klik otwiera) albo bez (np. najlepszy tydzień). Kolor = kolor sportu.
const recTile = (cfg, yr) => (r) => {
  const est = r.est ? `<sup title="${L('szacunek z tempa dłuższego treningu', 'estimated from the pace of a longer workout')}">*</sup>` : '';
  const head = r.dist ? `<span class="rec-dist">${r.dist}</span>` : `<span class="rec-ic">${icon(r.ic, 18)}</span><small>${r.label}</small>`;
  const inner = `${head}<strong>${r.value}${r.unit ? `<span class="rec-u">${r.unit}</span>` : ''}${est}</strong><span class="rec-sub">${r.sub || fmtDate(r.item.date, yr)}</span>`;
  const st = `style="--c:${cfg.color}"`;
  return r.item ? `<button class="card rec${r.dist ? ' dist' : ''}" ${st} data-action="open" data-id="${r.item.id}">${inner}</button>` : `<div class="card rec" ${st}>${inner}</div>`;
};

const MONTHS_SHOWN = 3; // tyle miesięcy widać od razu, starsze odsłania przycisk
// Lista treningów: zwijane miesiące z sumą (otwarty najnowszy, a gdy jest krótki, także poprzedni), pasek długości
// (względem najdłuższego na liście), tempo na tle średniej, znaczek przy treningach z rekordem, samopoczucie.
const small = () => matchMedia('(max-width: 820px)').matches; // na telefonie najnowsze treningi są na górze, za to krócej
const MONTH_PAGE = 5; // tyle treningów widać w miesiącu, resztę odsłania „Pokaż wszystkie”
const opened = new Map(); // ręcznie rozwinięte i zwinięte miesiące (zostają po zapisie treningu)
function runRows(cfg, list, recs, t) {
  const page = small() ? 3 : MONTH_PAGE, shown = small() ? 2 : MONTHS_SHOWN;
  const run = cfg.kind === 'run';
  const maxKm = Math.max(1, ...list.map((r) => r.km));
  const ok = list.filter((r) => plausible(cfg, r));
  const avg = ok.length ? sum(ok.map((r) => r.sec)) / sum(ok.map((r) => r.km)) : null; // s/km
  const recIds = new Set(recs.filter((r) => r.item).map((r) => r.item.id));
  const row = (r, hidden) => {
    const p = pace(r);
    // szybciej/wolniej od średniej o ponad 3% (tylko wiarygodne wyniki)
    const rel = avg && p && plausible(cfg, r) ? (p < avg * 0.97 ? 'fast' : p > avg * 1.03 ? 'slow' : '') : '';
    const title = r.name || cfg.types[r.type] || cap(cfg.noun);
    const meta = [r.name && cfg.types[r.type], r.route, FEEL[r.feel] && `${L('odczucie', 'feel')}: ${FEEL[r.feel]}`].filter(Boolean);
    return `<li${hidden ? ' hidden' : ''}><button data-action="open" data-id="${r.id}">
      <span class="run-date">${Number(r.date.slice(8))}<small>${DOW_SHORT[(new Date(`${r.date}T12:00`).getDay() + 6) % 7]}</small></span>
      <span class="run-main">
        <span class="run-top"><b class="run-title">${esc(title)}</b>${recIds.has(r.id) ? `<span class="run-pr" title="${L('Rekord', 'Record')}">${icon('trophy', 12)}</span>` : ''}${r.link ? `<span class="muted run-link">${icon('link', 14)}</span>` : ''}</span>
        <span class="run-stats"><b>${fmtNum(r.km, run ? 2 : 1)} km</b><span>${fmtDuration(r.sec)}</span><span class="run-speed${rel ? ` ${rel}` : ''}" ${rel ? `title="${rel === 'fast' ? L('szybciej niż średnio', 'faster than average') : L('wolniej niż średnio', 'slower than average')}"` : ''}>${speedText(cfg, r)}</span>${r.elev ? `<span>↗ ${fmtNum(r.elev, 0)} m</span>` : ''}</span>
        <span class="run-bar"><i style="width:${Math.max(3, Math.round((r.km / maxKm) * 100))}%"></i></span>
        ${meta.length ? `<small class="muted">${esc(meta.join(' · '))}</small>` : ''}
      </span>${r.poly ? `<span class="run-map">${routeSvg(r.poly, { w: 64, h: 64, color: cfg.color, stroke: 2, dots: false })}</span>` : ''}</button></li>`;
  };
  const groups = [];
  for (const r of list) { const m = r.date.slice(0, 7); if (groups[groups.length - 1]?.m !== m) groups.push({ m, items: [] }); groups[groups.length - 1].items.push(r); }
  return groups.map(({ m, items: g }, i) => {
    const key = `${cfg.kind}:${m}`, open = opened.get(key) ?? (i === 0 || (i === 1 && groups[0].items.length < 3));
    const lim = i === 1 && groups[0].items.length < 3 ? Math.max(1, page - groups[0].items.length) : page, cut = g.length > lim + 2 ? lim : g.length;
    return `<details class="month-group" data-month="${key}"${open ? ' open' : ''}${i >= shown && !opened.get('older') ? ' hidden' : ''}><summary><b>${cap(MONTHS[Number(m.slice(5)) - 1])}${m.slice(0, 4) !== t.slice(0, 4) ? ` ${m.slice(0, 4)}` : ''}</b><span class="muted small">${fmtNum(sum(g.map((x) => x.km)), run ? 1 : 0)} km · ${g.length} ${countNoun(cfg, g.length)}</span></summary>
      <ul class="run-list" style="--c:${cfg.color}">${g.map((r, n) => row(r, n >= cut)).join('')}</ul>
      ${cut < g.length ? `<button type="button" class="btn ghost sm" data-action="run-more">${L(`Pokaż wszystkie (${g.length})`, `Show all (${g.length})`)}</button>` : ''}</details>`;
  }).join('') + (groups.length > shown && !opened.get('older') ? `<button type="button" class="btn ghost sm" data-action="run-older">${L(`Starsze miesiące (${groups.length - shown})`, `Older months (${groups.length - shown})`)}</button>` : '');
}

// Najlepsze czasy na dystansach, a pod nimi prognoza na dziś (tylko w Bieganiu i tylko przy bieżącym roku)
function distTiles(cfg, drecs, pred, allYears) {
  const run = cfg.kind === 'run', tiles = [];
  let far = false; // pokazujemy tylko pierwszy z dużych dystansów, na który jest jeszcze za wcześnie
  for (const [d, name] of cfg.distances) {
    const rec = drecs.find((x) => x.d === d), p = pred.find((x) => x.d === d);
    if (!rec && !p?.sec) { if (!p || far || d === 15 || d === 30) continue; far = true; }
    const date = rec && fmtDate(rec.item.date, allYears), km = rec && `${fmtNum(rec.item.km, run ? 2 : 1)} km`;
    const from = rec ? (rec.est ? L(`${date}, ze średniej ${km}`, `${date}, average of ${km}`) : rec.item.km > d * 1.03 ? L(`${date}, w trakcie ${km}`, `${date}, within ${km}`) : date) : p.sec ? L('jeszcze bez wyniku', 'no result yet') : L('jeszcze za daleko', 'too far for now');
    const body = `<span class="rec-dist">${name}</span><span class="dist-time"><strong>${rec ? `${rec.est ? `<span class="rec-u">${L('ok.', 'about')}</span>` : ''}${rec.value}` : p.sec ? '–' : ico('skull', 28)}</strong>${rec && !(run && d === 1) ? `<span class="dist-pace">${rec.sub.split(' · ')[0]}</span>` : ''}</span><span class="rec-sub">${from}</span>`;
    const next = p ? `<span class="dist-pred"><small>${L('Prognoza na dziś', 'Predicted today')}</small>${p.sec ? `<b>${fmtDuration(Math.round(p.sec))}</b>` : `<span>${L(`po biegu na ${Math.ceil(d / 1.25)} km`, `after a ${Math.ceil(d / 1.25)} km run`)}</span>`}</span>` : '';
    tiles.push(rec ? `<button type="button" class="card dist-tile" data-action="open" data-id="${rec.item.id}">${body}${next}</button>` : `<div class="card dist-tile">${body}${next}</div>`);
  }
  if (!tiles.length) return '';
  const src = pred.find((p) => p.d > 1 && p.sec)?.src;
  return `<h3 class="recs-sub">${L('Czasy na dystansach', 'Times by distance')}</h3>
    <div class="dist-tiles" style="--c:${cfg.color}">${tiles.join('')}</div>
    ${src ? `<p class="muted small recs-note">${L(`Prognoza: na tyle Cię dziś stać, sądząc po Twoim najlepszym biegu z ostatnich 4 miesięcy (${fmtDate(src.run.date, false)}, ${fmtNum(src.km, 2)} km).`, `Predicted: what you could run today, judging by your best run of the last 4 months (${fmtDate(src.run.date, false)}, ${fmtNum(src.km, 2)} km).`)}</p>` : ''}`;
}

// Podsumowanie pod wykresem kilometrów: średnie, sumy, najczęstszy dzień, seria tygodni, rozkład dni tygodnia.
function yearStats(cfg, items) {
  if (!items.length) return '';
  const pl = getLang() === 'pl';
  const DOWF = pl ? ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const km = sum(items.map((r) => r.km)), sec = sum(items.map((r) => r.sec)), elev = sum(items.map((r) => r.elev || 0));
  const weeks = [...new Set(items.map((r) => weekStart(r.date)))].sort();
  // najdłuższa seria kolejnych tygodni z co najmniej jednym treningiem
  let streak = 1, bestStreak = 1;
  for (let i = 1; i < weeks.length; i++) { streak = addDays(weeks[i - 1], 7) === weeks[i] ? streak + 1 : 1; bestStreak = Math.max(bestStreak, streak); }
  const dow = [0, 0, 0, 0, 0, 0, 0];
  for (const r of items) dow[(new Date(r.date + 'T12:00').getDay() + 6) % 7]++;
  const topDow = dow.indexOf(Math.max(...dow));
  const st = (label, value, sub = '') => `<div class="ystat"><small>${label}</small><b>${value}</b>${sub ? `<span class="muted small">${sub}</span>` : ''}</div>`;
  return `<div class="ystats">
    ${st(L('Średnio na trening', 'Average per workout'), `${fmtNum(km / items.length, 1)} km`, fmtDuration(sec / items.length))}
    ${st(L('Na aktywny tydzień', 'Per active week'), `${fmtNum(km / weeks.length, 1)} km`, L(`${weeks.length} tyg. z treningiem`, `${weeks.length} ${weeks.length === 1 ? 'week' : 'weeks'} with a workout`))}
    ${st(L('Seria tygodni', 'Week streak'), `${bestStreak}`, L('najdłuższa', 'longest'))}
    ${st(L('Czas w ruchu', 'Moving time'), fmtMinutes(sec / 60))}
    ${st(L('Przewyższenie', 'Climbing'), `${fmtNum(elev, 0)} m`, elev > 8848 ? `${fmtNum(elev / 8848, 1)}× Mount Everest` : '')}
    ${st(L('Ulubiony dzień', 'Favourite day'), DOWF[topDow], `${dow[topDow]} ${countNoun(cfg, dow[topDow])}`)}
  </div>`;
}

function dowChart(cfg, items) {
  const pl = getLang() === 'pl';
  const DOW = pl ? ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const DOWF = pl ? ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'] : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const dow = [0, 0, 0, 0, 0, 0, 0];
  for (const r of items) dow[(new Date(r.date + 'T12:00').getDay() + 6) % 7]++;
  return `<h4 class="ystats-h">${L('Treningi wg dni tygodnia', 'Workouts by weekday')}</h4>
  ${barChart({ values: dow, labels: DOW, color: cfg.color, fmt: (v) => v, height: 120, tips: dow.map((v, i) => `${DOWF[i]}: ${v} ${countNoun(cfg, v)}`) })}`;
}

export function makeSport(cfg) {
  function render(p = {}) {
    const all = db.list(cfg.kind).filter((r) => !r.data.quick).map((r) => ({ id: r.id, ...r.data, km: Number(r.data.km) || 0, sec: Number(r.data.sec) || 0, elev: Number(r.data.elev) || 0 }))
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
    const t = today();
    const { years, sel, inSel } = pickYear(p, all.map((r) => r.date));
    const items = all.filter((r) => inSel(r.date));
    const isCur = sel === t.slice(0, 4);
    const selLabel = sel === 'all' ? L('Wszystkie lata', 'All years') : sel;
    const month = t.slice(0, 7);
    const mo = all.filter((r) => r.date.startsWith(month));
    const ws = weekStart(t);
    // Wykres 1: bieżący rok -> ostatnie 16 tygodni; inny rok -> tygodnie tego roku; wszystkie -> lata
    let chart1;
    if (sel === 'all') {
      const ys = [...years].reverse();
      chart1 = { title: L('Kilometry rocznie', 'Kilometres per year'), values: ys.map((y) => Math.round(sum(all.filter((r) => r.date.startsWith(y)).map((r) => r.km)))), labels: ys, every: 1,
        tips: ys.map((y) => { const g = all.filter((r) => r.date.startsWith(y)); return `${y}: ${fmtNum(sum(g.map((r) => r.km)), 0)} km · ${g.length} ${countNoun(cfg, g.length)}`; }) };
    } else {
      const start = isCur ? addDays(ws, -7 * 15) : weekStart(`${sel}-01-01`);
      const n = isCur ? 16 : 53;
      const weeks = [...Array(n)].map((_, i) => addDays(start, 7 * i)).filter((w) => isCur || w.slice(0, 4) <= sel);
      chart1 = { title: isCur ? L('Kilometry tygodniowo', 'Kilometres per week') : L(`Kilometry tygodniowo w ${sel}`, `Kilometres per week in ${sel}`), values: weeks.map((w) => sum(all.filter((r) => r.date >= w && r.date <= addDays(w, 6)).map((r) => r.km))), labels: weeks.map((w) => dm(w)), every: isCur ? 3 : 6,
        tips: weeks.map((w) => { const g = all.filter((r) => r.date >= w && r.date <= addDays(w, 6)); return `${fmtDate(w, false)} – ${fmtDate(addDays(w, 6), false)}: ${fmtNum(sum(g.map((r) => r.km)), 1)} km · ${g.length} ${countNoun(cfg, g.length)}`; }) };
    }
    const monthsKm = [...Array(12)].map((_, i) => sum(items.filter((r) => Number(r.date.slice(5, 7)) === i + 1).map((r) => r.km)));
    const bestMonth = monthsKm.indexOf(Math.max(...monthsKm));
    const ok = items.filter((r) => plausible(cfg, r));
    const bad = items.filter((r) => pace(r) && !plausible(cfg, r));
    const recent = (isCur ? all.filter((r) => plausible(cfg, r)) : ok).filter((r) => r.km >= 2).slice(0, 30).reverse();
    const yrKm = sum(items.map((r) => r.km)), yrSec = sum(items.map((r) => r.sec));
    const okKm = sum(ok.map((r) => r.km)), okSec = sum(ok.map((r) => r.sec));
    const avgSpeed = okKm && okSec ? (cfg.speed === 'pace' ? fmtPace(okSec / okKm) : fmtKmh(okKm / (okSec / 3600))) : '–';
    const { out: recs, dist: drecs } = records(cfg, items, sel === 'all');
    const run1 = cfg.kind === 'run' && isCur;
    // tempo rysujemy z minusem: szybsze (mniej s/km) jest wyżej – tak samo jak prędkość na rowerze
    const speedVals = recent.map((r) => (cfg.speed === 'pace' ? -Math.round(pace(r)) : Math.round(kmh(r) * 10) / 10));
    const sMin = speedVals.length ? Math.min(...speedVals) : 0, sMax = speedVals.length ? Math.max(...speedVals) : 0;
    const sPad = Math.max(cfg.speed === 'pace' ? 5 : 0.5, (sMax - sMin) * 0.08);

    const fresh = isCur && !items.length && all.length > 0, shown = fresh ? all.slice(0, 5) : items; // na początku roku pokazujemy ostatnie treningi z poprzedniego
    const list = `<section class="card runs-card"><h3>${fresh ? L('Ostatnie treningi', 'Recent workouts') : `${L('Treningi', 'Workouts')}${sel === 'all' ? '' : ` ${sel}`} <span class="muted">${items.length}</span>`}</h3>
      ${shown.length ? runRows(cfg, shown, recs.concat(drecs), t) : emptyState(all.length ? L(`Brak treningów w ${sel === 'all' ? 'tym okresie' : sel}.`, `No workouts in ${sel === 'all' ? 'this period' : sel}.`) : L('Nie masz jeszcze treningów. Dodaj pierwszy albo wczytaj historię ze Stravy.', 'No workouts yet. Add your first one or load your Strava history.'))}
    </section>`, first = small(), plan = run1 ? planPanel(first) : '';
    return `<header class="page-head"><div><p class="eyebrow">${L('Aktywność', 'Activity')}</p><h1>${esc(pageTitle(cfg.route, cfg.title))}</h1></div>
      <div class="head-actions">${stravaBadge()}<button class="btn ghost" data-action="import" title="${L('Import z pliku activities.csv', 'Import from activities.csv')}">${icon('upload', 18)} ${L('Import ze Stravy', 'Import from Strava')}</button><button class="btn" data-action="add">${icon('plus', 18)} ${cfg.addLabel}</button></div></header>
    ${all.length ? yearChips(cfg.route, years, sel) : ''}
    ${first ? plan + list : ''}
    <div class="grid-4 kpis">
      <div class="card kpi"><small>${selLabel}</small><strong>${fmtNum(yrKm, 0)} <span class="unit-s">km</span></strong><span class="muted small">${items.length} ${countNoun(cfg, items.length)}</span></div>
      ${isCur ? `<div class="card kpi"><small>${L('Ten miesiąc', 'This month')}</small><strong>${fmtNum(sum(mo.map((r) => r.km)), 1)} <span class="unit-s">km</span></strong><span class="muted small">${mo.length} ${countNoun(cfg, mo.length)}</span></div>`
        : `<div class="card kpi"><small>${L('W ruchu', 'Moving time')}</small><strong class="kpi-txt">${fmtMinutes(yrSec / 60)}</strong><span class="muted small">${sel !== 'all' && monthsKm[bestMonth] ? `${L('najlepszy miesiąc', 'best month')}: ${MONTHS_SHORT[bestMonth]}` : ''}</span></div>`}
      <div class="card kpi"><small>${cfg.speed === 'pace' ? L('Średnie tempo', 'Average pace') : L('Średnia prędkość', 'Average speed')}</small><strong class="kpi-txt">${avgSpeed}</strong>${items.some((r) => r.elev) ? `<span class="muted small">${L(`${fmtNum(sum(items.map((r) => r.elev)), 0)} m w górę`, `${fmtNum(sum(items.map((r) => r.elev)), 0)} m climbed`)}</span>` : ''}</div>
      <div class="card kpi"><small>${L('Łącznie', 'All time')}</small><strong>${fmtNum(sum(all.map((r) => r.km)), 0)} <span class="unit-s">km</span></strong><span class="muted small">${L(`${fmtMinutes(sum(all.map((r) => r.sec)) / 60)} w ruchu`, `${fmtMinutes(sum(all.map((r) => r.sec)) / 60)} moving`)}</span></div>
    </div>
    ${first ? '' : plan}${run1 ? runPanel() : ''}
    <section class="sport-recs"><h2 class="section-title">${icon('trophy', 20)} ${L('Rekordy', 'Records')}${sel !== 'all' ? ` ${sel}` : ''}</h2>
      ${recs.length ? `<div class="recs">${recs.map(recTile(cfg, sel === 'all')).join('')}</div>
      ${distTiles(cfg, drecs, run1 ? predictions() : [], sel === 'all')}
      ${bad.length ? `<p class="muted small">${L(`Pominięto w tempie, średnich i rekordach: ${bad.length} ${plural(bad.length, 'trening', 'treningi', 'treningów')} z niemożliwym wynikiem (błąd GPS albo zapomniany stoper)`, `Left out of pace, averages and records: ${bad.length} ${bad.length === 1 ? 'workout' : 'workouts'} with an impossible result (GPS glitch or a forgotten stopwatch)`)}: ${bad.slice(0, 5).map((r) => `<button class="link-btn" data-action="open" data-id="${r.id}">${fmtDate(r.date)} (${speedText(cfg, r)})</button>`).join(', ')}${bad.length > 5 ? '…' : ''}</p>` : ''}` : `<div class="card">${emptyState(L('Rekordy pojawią się po pierwszych treningach.', 'Records will show up after your first workouts.'), all.length ? `<a class="btn ghost sm" href="#/${cfg.route}?y=all">${L('Zobacz rekordy ze wszystkich lat', 'See all-time records')}</a>` : '')}</div>`}
    </section>
    <div class="grid-2">
      <div class="card"><h3>${chart1.title}</h3>${barChart({ values: chart1.values, labels: chart1.labels, color: cfg.color, fmt: (v) => fmtNum(v, 0), height: 170, highlightLast: isCur || sel === 'all', labelEvery: chart1.every, tips: chart1.tips })}</div>
      <div class="card"><h3>${cfg.speed === 'pace' ? L('Tempo ostatnich treningów', 'Pace of recent workouts') : L('Średnia prędkość ostatnich treningów', 'Average speed of recent rides')}${sel !== 'all' && !isCur ? ` (${sel})` : ''}</h3>${recent.length > 1 ? lineChart({ series: [{ values: speedVals, color: cfg.color }], labels: recent.map((r) => dm(r.date)), height: 170, showDots: true, labelEvery: 6, yMin: sMin - sPad, yMax: sMax + sPad, yFmt: (v) => (cfg.speed === 'pace' ? fmtDuration(-v) : fmtNum(v, 0)), tips: recent.map((r) => `${fmtDate(r.date)} · ${speedText(cfg, r)} · ${fmtNum(r.km, cfg.kind === 'run' ? 2 : 1)} km${r.name ? ' · ' + r.name : ''}`) }) + `<p class="muted small">${cfg.speed === 'pace' ? L('min/km, wyżej = szybciej', 'min/km, higher = faster') : L('km/h, wyżej = szybciej', 'km/h, higher = faster')}</p>` : `<p class="muted">${L('Za mało danych.', 'Not enough data yet.')}</p>`}</div>
    </div>
    <div class="grid-2 year-grid">
    <section class="card year-card"><h3>${sel === 'all' ? L('Kilometry wg miesięcy (wszystkie lata)', 'Kilometres by month (all years)') : L(`Kilometry w ${sel}`, `Kilometres in ${sel}`)}</h3>${barChart({ values: monthsKm.map((v) => Math.round(v)), labels: MONTHS_SHORT, color: cfg.color, fmt: (v) => v, height: 160, tips: monthsKm.map((v, i) => `${MONTHS[i]}${sel !== 'all' ? ' ' + sel : ''}: ${fmtNum(v, 0)} km`) })}${yearStats(cfg, items)}${items.length ? dowChart(cfg, items) : ''}</section>
    ${first ? '' : list}
    </div>`;
  }

  function form(r = {}, ctx) {
    const isNew = !r.id;
    openModal(`<h2>${isNew ? cfg.newTitle : `${cfg.noun.charAt(0).toUpperCase()}${cfg.noun.slice(1)} · ${fmtDate(r.date, false)}`}</h2>${r.poly ? `<div class="trk-map" style="--c:${cfg.color}">${routeSvg(r.poly, { w: 560, h: 260, color: cfg.color, stroke: 3.5 })}</div>` : ''}
      ${r.be && Object.keys(r.be).length ? `<div class="trk-be">${cfg.distances.filter(([d]) => r.be[String(d)]).map(([d, l]) => `<span><small>${l}</small><b>${fmtDuration(r.be[String(d)])}</b></span>`).join('')}</div>` : ''}<form class="form">
      <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${r.date || today()}" required></label>
      <label>${L('Godzina', 'Time')}${timeBtn('time', r.time, L('Bez godziny', 'No time'))}</label></div>
      <div class="row2"><label>${L('Dystans (km)', 'Distance (km)')}<input name="km" inputmode="decimal" value="${r.km ? (getLang() === 'pl' ? String(r.km).replace('.', ',') : String(r.km)) : ''}" required placeholder="${cfg.kind === 'run' ? L('5,2', '5.2') : L('42,5', '42.5')}"></label>
      <label>${L('Czas', 'Duration')}<input name="sec" value="${r.sec ? fmtDuration(r.sec) : ''}" required placeholder="${cfg.kind === 'run' ? '27:45' : '1:35:00'}"></label></div>
      <p class="muted small pace-preview"></p>
      <div class="row2"><label>${L('Przewyższenie (m)', 'Elevation gain (m)')}<input name="elev" inputmode="numeric" value="${r.elev || ''}" placeholder="${L('opcjonalnie', 'optional')}"></label>
      <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.name || '')}" placeholder="${esc(cfg.namePh)}"></label></div>
      <label>${L('Trasa', 'Route')}<input name="route" value="${esc(r.route || '')}" placeholder="${esc(cfg.routePh)}"></label>
      <label>${L('Rodzaj', 'Type')}</label>${pills('type', cfg.types, r.type)}
      <label>${cfg.kind === 'run' ? L('Jak się biegło?', 'How did it feel?') : L('Jak się jechało?', 'How did it feel?')}</label>${pills('feel', FEEL, r.feel)}
      <label>${L('Link do Stravy', 'Strava link')}<input name="link" type="url" value="${esc(r.link || '')}" placeholder="https://www.strava.com/activities/…"></label>
      <label>${L('Notatka', 'Note')}<textarea name="note" rows="2" placeholder="${L('Samopoczucie, trasa, pogoda…', 'How it felt, route, weather…')}">${esc(r.note || '')}</textarea></label>
      <label class="norec-row"><input type="checkbox" name="noRec"${r.noRec ? ' checked' : ''}> ${L('Pomiń w rekordach (np. błąd GPS, zapomniany stoper)', 'Leave out of records (e.g. GPS error, forgotten stopwatch)')}</label>
      <div class="form-actions">${isNew ? '' : `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>`}<button class="btn">${L('Zapisz', 'Save')}</button></div>
    </form>`, {
      onMount(m) {
        bindPills(m);
        m.querySelector('[data-tp]')?.addEventListener('click', (e) => { e.preventDefault(); tpOpen(e.currentTarget); });
        const f = m.querySelector('form');
        const upd = () => { const km = num(f.km.value), s = parseDuration(f.sec.value); m.querySelector('.pace-preview').textContent = km && s ? (cfg.speed === 'pace' ? L(`Tempo: ${fmtPace(s / km)}`, `Pace: ${fmtPace(s / km)}`) : L(`Średnia: ${fmtKmh(km / (s / 3600))}`, `Average: ${fmtKmh(km / (s / 3600))}`)) : ''; };
        f.km.oninput = f.sec.oninput = upd; upd();
        f.onsubmit = async (e) => {
          e.preventDefault();
          const d = formData(f);
          const km = num(d.km), sec = parseDuration(d.sec);
          if (!km || !sec) { toast(L('Podaj dystans i czas', 'Enter distance and time')); return; }
          await db.save(cfg.kind, { ...(r.id ? db.get(r.id).data : {}), date: d.date, time: d.time, km, sec, elev: num(d.elev), name: d.name.trim(), route: d.route.trim(), type: d.type, feel: d.feel ? Number(d.feel) : null, link: d.link.trim(), note: d.note.trim(), noRec: f.noRec.checked || undefined }, r.id || null);
          closeModal(); ctx.rerender(); savedToast();
        };
        m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć ten trening?', 'Delete this workout?'))) { await db.remove(r.id); closeModal(); ctx.rerender(); deletedToast(); } });
      },
    });
  }

  function mount(el, p, ctx) {
    el.addEventListener('toggle', (e) => { const k = e.target.dataset?.month; if (k) opened.set(k, e.target.open); }, true);
    if (p.add) { history.replaceState(null, '', `#/${cfg.route}`); form({ date: p.d || today() }, ctx); }
    el.addEventListener('change', async (e) => { if (e.target.dataset.action === 'long-day') { await saveLongDay(e.target.value === '' ? null : Number(e.target.value)); ctx.rerender(); savedToast(); }
      if (e.target.dataset.action === 'run-quality') { await saveQuality(e.target.checked); ctx.rerender(); savedToast(); }
      if (['sched-km', 'sched-day'].includes(e.target.dataset.action)) {
        const { action, d } = e.target.dataset, ok = await saveSched(d, action === 'sched-km' ? { km: num(e.target.value) } : { d: e.target.value });
        ctx.rerender(); if (ok) savedToast(); else toast(action === 'sched-km' ? L('Wpisz dystans od 1 do 100 km', 'Enter a distance from 1 to 100 km') : L('Tego dnia jest już inny bieg', 'There is already a run that day'));
      }
      if (e.target.dataset.action === 'run-km') { await saveRunKm(e.target.dataset.ws, e.target.dataset.kind, e.target.value); ctx.rerender(); savedToast(); } });
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]');
      if (!t) return;
      if (t.dataset.action === 'add') form({}, ctx);
      else if (t.dataset.action === 'import') stravaImportModal(ctx);
      else if (t.dataset.action === 'run-more') {
        const rest = [...t.closest('details').querySelectorAll('.run-list li[hidden]')];
        rest.forEach((li) => { li.hidden = false; });
        rest[0]?.querySelector('button')?.focus();
        t.remove();
      }
      else if (t.dataset.action === 'run-older') {
        opened.set('older', true);
        const rest = [...el.querySelectorAll('.runs-card details[hidden]')];
        rest.forEach((d) => { d.hidden = false; });
        rest[0]?.querySelector('summary').focus();
        t.remove();
      }
      else if (t.dataset.action === 'run-goal') goalModal(ctx);
      else if (t.dataset.action === 'run-race') raceModal(ctx);
      else if (t.dataset.action === 'open') { const r = db.get(t.dataset.id); if (r) form({ id: r.id, ...r.data }, ctx); }
    });
  }
  return { render, mount, form };
}

// ---------- Import Strava (biegi + rower z jednego pliku) ----------
const PL_MONTHS = { sty: 0, lut: 1, mar: 2, kwi: 3, maj: 4, cze: 5, lip: 6, sie: 7, wrz: 8, paź: 9, paz: 9, lis: 10, gru: 11 };
function parseStravaDate(s) {
  let d = new Date(s);
  if (isNaN(d)) {
    const m = s.match(/(\d{1,2})\s+([a-ząćęłńóśźż]+)\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})/i);
    const mi = m && PL_MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mi !== undefined && m) d = new Date(Date.UTC(+m[3], mi, +m[1], +m[4], +m[5]));
  } else if (!/Z|[+-]\d\d:?\d\d$/.test(s)) {
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds())); // Strava: UTC
  }
  return isNaN(d) ? null : d;
}

export function classifyStrava(type) {
  const t = (type || '').toLowerCase();
  if (/rolk|skate|łyżw|narc|ski/.test(t)) return null; // "Jazda na rolkach", "Jazda na nartach" -> Aktywności
  if (/ride|bike|rower|cycl|jazda/.test(t)) {
    const sub = /virtual|wirtual/.test(t) ? 'trainer' : /e-?bike|elektr/.test(t) ? 'ebike' : /gravel/.test(t) ? 'gravel' : /mountain|mtb|górsk/.test(t) ? 'mtb' : '';
    return { kind: 'ride', type: sub };
  }
  if (/run|bieg/.test(t)) return { kind: 'run', type: /trail/.test(t) ? 'trail' : '' };
  return null;
}

export function importStravaCSV(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  if (!rows.length) throw new Error(L('Plik jest pusty', 'The file is empty'));
  const head = rows.shift().map((h) => h.trim());
  // Strava eksportuje nagłówki w języku konta (angielski / polski). Bierzemy pierwsze wystąpienie
  // (pierwszy "Distance"/"Dystans" jest w km; drugi, dalej, w metrach).
  const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
  const iId = col('Activity ID', 'Identyfikator aktywności'), iDate = col('Activity Date', 'Data aktywności'), iName = col('Activity Name', 'Nazwa aktywności'),
    iType = col('Activity Type', 'Rodzaj aktywności'), iDist = col('Distance', 'Dystans'), iMove = col('Moving Time', 'Czas ruchu'),
    iEl = col('Elapsed Time', 'Czas całkowity'), iDesc = col('Activity Description', 'Opis aktywności'), iElev = col('Elevation Gain', 'Suma przewyższeń');
  const iFile = col('Filename', 'Nazwa pliku');
  const files = {}; // nazwa pliku trasy (bez folderu, małe litery) albo #id -> id treningu
  if (iDate < 0 || iDist < 0) throw new Error(L('To nie wygląda na activities.csv ze Stravy', 'This doesn\'t look like a Strava activities.csv'));
  const items = [];
  const counts = { run: 0, ride: 0, act: 0, skipped: 0 };
  for (const r of rows) {
    const dt = parseStravaDate(r[iDate] || '');
    let km = num(r[iDist]);
    if (km > 1000) km = km / 1000; // metry
    const sec = num(r[iMove]) || num(r[iEl]);
    const cls = classifyStrava(r[iType]);
    // Wszystko, co nie jest biegiem ani rowerem (kajak, squash, siłownia…) -> moduł Aktywności
    if (!cls || !km) {
      if (!dt) { counts.skipped++; continue; }
      const id = r[iId] ? `act:strava-${r[iId]}` : null;
      const existing = id && db.get(id);
      items.push({ kind: 'act', id, data: { ...(existing?.data || {}), date: iso(dt), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, sport: r[iType] || '', km: km ? Math.round(km * 100) / 100 : null, sec: Math.round(sec || 0),
        elev: iElev >= 0 && num(r[iElev]) ? Math.round(num(r[iElev])) : null, name: r[iName] || existing?.data?.name || '', note: existing?.data?.note || r[iDesc] || '', link: r[iId] ? `https://www.strava.com/activities/${r[iId]}` : '', source: 'strava' } });
      counts.act++;
      continue;
    }
    if (!dt) { counts.skipped++; continue; }
    const id = r[iId] ? `${cls.kind}:strava-${r[iId]}` : null;
    if (id) { const fn = iFile >= 0 && r[iFile] ? r[iFile].split('/').pop().toLowerCase() : ''; if (fn) files[fn] = id; files[`#${r[iId]}`] = id; }
    const existing = id && db.get(id);
    items.push({
      kind: cls.kind, id,
      data: { ...(existing?.data || {}), date: iso(dt), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, km: Math.round(km * 100) / 100, sec: Math.round(sec || 0),
        elev: iElev >= 0 && num(r[iElev]) ? Math.round(num(r[iElev])) : existing?.data?.elev ?? null,
        name: r[iName] || existing?.data?.name || '', note: existing?.data?.note || r[iDesc] || '', link: r[iId] ? `https://www.strava.com/activities/${r[iId]}` : '', source: 'strava', type: existing?.data?.type || cls.type },
    });
    counts[cls.kind]++;
  }
  // odhaczenia z „Dziś” (bez szczegółów) i te same treningi pobrane wcześniej z telefonu (Health Connect) z dni, które przyszły ze Stravy – do usunięcia
  const got = new Set(items.map((x) => `${x.kind}|${x.data.date}`));
  const drop = ['run', 'ride'].flatMap((k) => db.list(k).filter((r) => got.has(`${k}|${r.data.date}`) && (r.data.quick || (r.data.source === 'hc' && items.some((x) => x.kind === k && x.data.date === r.data.date && sameRun(x.data, r.data))))).map((r) => r.id));
  return { items, counts, files, drop };
}

// Trasy z całego eksportu (rozpakowany folder albo ZIP): najlepsze odcinki + uproszczona mapka.
// Zapisujemy tylko wyniki (kilkaset bajtów na trening); treningi już policzone pomijamy.
async function importTracks(src, onProgress, isCancelled) {
  let csvText, entries; // entries: [{ name, read() }]
  if (src instanceof File) {
    const z = await zipEntries(src);
    const csv = z.find((e) => /(^|\/)activities\.csv$/i.test(e.name));
    if (!csv) throw new Error(L('W pliku ZIP nie ma activities.csv', 'There is no activities.csv in the ZIP'));
    csvText = new TextDecoder().decode(await csv.read());
    entries = z;
  } else {
    const list = [...src];
    const csv = list.find((f) => /(^|\/)activities\.csv$/i.test(f.webkitRelativePath || f.name));
    if (!csv) throw new Error(L('W tym folderze nie ma activities.csv – wybierz cały rozpakowany eksport', 'No activities.csv in this folder – pick the whole unzipped export'));
    csvText = await csv.text();
    entries = list.map((f) => ({ name: f.webkitRelativePath || f.name, read: async () => new Uint8Array(await f.arrayBuffer()) }));
  }
  const { items, counts, files, drop } = importStravaCSV(csvText);
  await db.saveMany(items);
  for (const id of drop) await db.remove(id);
  await markImported('strava');
  const jobs = [];
  for (const e of entries) {
    const base = e.name.split('/').pop().toLowerCase();
    if (!/\.(gpx|tcx|fit)(\.gz)?$/.test(base)) continue;
    const id = files[base] || files[`#${base.replace(/\..*$/, '')}`];
    const rec = id && db.get(id);
    if (!rec || rec.data.trk === TRK_VER) continue;
    jobs.push({ e, id });
  }
  let done = 0, withBe = 0, withMap = 0, failed = 0, batch = [];
  const flush = async () => { if (batch.length) { await db.saveMany(batch); batch = []; } };
  for (const { e, id } of jobs) {
    if (isCancelled?.()) break;
    try {
      const rec = db.get(id), kind = rec.kind;
      const pts = await parseTrack(e.name, await e.read());
      const { be, poly } = analyze(pts, kind, SPORTS[kind].distances.map(([d]) => d), rec.data.km);
      if (Object.keys(be).length) withBe++;
      if (poly) withMap++;
      batch.push({ kind, id, data: { ...rec.data, be, poly, trk: TRK_VER } });
    } catch { failed++; }
    done++;
    if (batch.length >= 25) await flush();
    if (done % 5 === 0 || done === jobs.length) { onProgress?.(done, jobs.length); await new Promise((r) => setTimeout(r, 0)); }
  }
  await flush();
  return { counts, total: jobs.length, done, withBe, withMap, failed };
}
// Usunięcie wyliczonych odcinków i tras (rekordy wracają do średnich z CSV)
async function clearTracks() {
  const list = [...db.list('run'), ...db.list('ride')].filter((r) => r.data.trk || r.data.be || r.data.poly);
  const out = list.map((r) => { const { be, poly, trk, ...rest } = r.data; return { kind: r.kind, id: r.id, data: rest }; });
  for (let i = 0; i < out.length; i += 200) await db.saveMany(out.slice(i, i + 200));
  return out.length;
}

export function stravaImportModal(ctx) {
  openModal(`<h2>${L('Import ze Stravy', 'Import from Strava')}</h2>
  <ol class="steps">
    <li>${L('Otwórz', 'Open')} <a href="https://www.strava.com/athlete/delete_your_account" target="_blank" rel="noopener"><b>${L('Strava → pobierz archiwum', 'Strava → download your archive')}</b></a> ${L('(zaloguj się, jeśli Strava o to poprosi) i kliknij <b>Poproś o archiwum</b>.', '(sign in if Strava asks) and click <b>Request Your Archive</b>.')}</li>
    <li>${L('Za kilka minut przyjdzie mail z plikiem ZIP – rozpakuj go i wybierz tu', 'In a few minutes you’ll get an email with a ZIP – unzip it and pick')} <code>activities.csv</code>${L('.', ' here.')}</li>
  </ol>
  <p class="muted small">${L('Jeden plik rozdziela się sam na Bieganie, Rower i Inne. Ponowny import niczego nie dubluje, tylko aktualizuje.', 'One file splits itself into Running, Cycling and Other. Importing again won’t create duplicates, it just updates.')}</p>
  <label class="btn file-btn">${icon('upload', 18)} ${L('Wybierz activities.csv', 'Choose activities.csv')}<input type="file" accept=".csv,text/csv" hidden data-csv></label>
  <p class="import-result"></p>
  <div class="trk-box">
    <h3>${L('Dokładne rekordy i mapki tras', 'Exact records and route maps')}</h3>
    <p class="muted small">${L('Z plików tras w eksporcie apka liczy prawdziwe najszybsze odcinki (np. najlepszy 1 km w trakcie dłuższego biegu) i rysuje mapkę. Pliki są czytane tylko na tym urządzeniu – zapisują się same wyniki, ok. 1–2 KB na trening. Wybierz plik ZIP ze Stravy albo rozpakowany folder.', 'From the route files in the export the app finds your real fastest segments (e.g. the best 1 km inside a longer run) and draws a map. Files are read only on this device – only the results are saved, about 1–2 KB per workout. Pick the Strava ZIP or the unzipped folder.')}</p>
    <div class="form-actions left">
      <label class="btn ghost file-btn">${icon('upload', 16)} ${L('Plik ZIP', 'ZIP file')}<input type="file" accept=".zip,application/zip" hidden data-zip></label>
      <label class="btn ghost file-btn">${icon('upload', 16)} ${L('Folder', 'Folder')}<input type="file" webkitdirectory hidden data-dir></label>
    </div>
    <div class="trk-prog" hidden><div class="bar"><i></i></div><span class="muted small"></span> <button type="button" class="link-btn small" data-stop>${L('przerwij', 'stop')}</button></div>
    <p class="trk-result small"></p>
    ${[...db.list('run'), ...db.list('ride')].some((r) => r.data.trk) ? `<button type="button" class="link-btn small muted" data-clear>${L('Usuń wyliczone odcinki i mapki', 'Remove computed segments and maps')}</button>` : ''}
  </div>`, {
    onMount(m) {
      let stop = false;
      const prog = m.querySelector('.trk-prog'), res = m.querySelector('.trk-result');
      const runTracks = async (src) => {
        stop = false; prog.hidden = false; res.textContent = '';
        prog.querySelector('span').textContent = L('Czytanie eksportu…', 'Reading the export…');
        try {
          const r = await importTracks(src, (d, n) => { prog.querySelector('i').style.width = `${Math.round((d / n) * 100)}%`; prog.querySelector('span').textContent = L(`Trasy: ${d} z ${n}`, `Routes: ${d} of ${n}`); }, () => stop);
          prog.hidden = true;
          res.innerHTML = r.total
            ? L(`<b>Gotowe: ${r.done} z ${r.total} tras.</b> Odcinki: ${r.withBe}, mapki: ${r.withMap}${r.failed ? `, nie udało się odczytać: ${r.failed}` : ''}.`, `<b>Done: ${r.done} of ${r.total} routes.</b> Segments: ${r.withBe}, maps: ${r.withMap}${r.failed ? `, unreadable: ${r.failed}` : ''}.`)
            : L('Wszystkie trasy były już policzone (albo eksport nie ma plików tras).', 'All routes were already processed (or the export has no route files).');
          ctx.rerender();
        } catch (err) { prog.hidden = true; res.textContent = err.message === 'zip' ? L('To nie wygląda na plik ZIP.', 'This doesn’t look like a ZIP file.') : err.message; }
      };
      m.querySelector('[data-zip]').onchange = (e) => { if (e.target.files[0]) runTracks(e.target.files[0]); };
      m.querySelector('[data-dir]').onchange = (e) => { if (e.target.files.length) runTracks(e.target.files); };
      m.querySelector('[data-stop]').onclick = () => { stop = true; };
      m.querySelector('[data-clear]')?.addEventListener('click', async (e) => { if (!confirm(L('Usunąć wyliczone odcinki i mapki? Rekordy wrócą do szacunków ze średnich.', 'Remove computed segments and maps? Records go back to estimates from averages.'))) return; const n = await clearTracks(); e.target.remove(); res.textContent = L(`Usunięto z ${n} treningów.`, `Removed from ${n} workouts.`); ctx.rerender(); });
      m.querySelector('[data-csv]').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const { items, counts, drop } = importStravaCSV(await file.text());
          await db.saveMany(items);
          for (const id of drop) await db.remove(id);
          await markImported('strava');
          m.querySelector('.import-result').innerHTML = L(
            `<b>Zaimportowano: ${counts.run} ${plural(counts.run, 'bieg', 'biegi', 'biegów')}, ${counts.ride} ${plural(counts.ride, 'jazdę', 'jazdy', 'jazd')} rowerem i ${counts.act} ${plural(counts.act, 'inną aktywność', 'inne aktywności', 'innych aktywności')}.</b>${counts.skipped ? ` <span class="muted">(pominięto ${counts.skipped} bez daty)</span>` : ''}`,
            `<b>Imported ${counts.run} ${counts.run === 1 ? 'run' : 'runs'}, ${counts.ride} ${counts.ride === 1 ? 'ride' : 'rides'} and ${counts.act} other ${counts.act === 1 ? 'activity' : 'activities'}.</b>${counts.skipped ? ` <span class="muted">(skipped ${counts.skipped} without a date)</span>` : ''}`);
          ctx.rerender();
        } catch (err) { m.querySelector('.import-result').textContent = err.message; }
      };
    },
  });
}
