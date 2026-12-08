// Nawyki → Wnioski: ocena miesięcy, profil dni tygodnia, co rośnie / co spada i pogoda.
// Wszystko liczone lokalnie z ostatnich 12 miesięcy (bez dni urlopu i bez dzisiejszego, który jeszcze trwa).
// Liczymy dopiero po pokazaniu zakładki (bindInsights), żeby przełączanie było natychmiastowe.
import * as db from '../db.js';
import * as M from '../model.js';
import { toast } from '../ui.js';
import { outsBetween, money } from '../stats.js';
import { today, addDays, parseISO, dowMon, DOW_FULL, MONTHS, cap, esc, fmtNum, sum } from '../util.js';
import { L, plural } from '../i18n.js';
import { weatherOn, weatherDays, wInfo, syncWeather, findPlace, setPlace, placeName } from '../weather.js';

const MIN_N = 5; // tyle dni w grupie, żeby porównanie miało sens
const avg = (xs) => (xs.length ? sum(xs) / xs.length : null);
const pctOf = (x) => (x.hs.length ? x.hs.filter(([, ok]) => ok).length / x.hs.length : null);
const P = (v) => (v === null || v === undefined ? '–' : `${Math.round(v * 100)}%`);
const nDays = (n) => `${n} ${plural(n, 'dzień', 'dni', 'dni', ['day', 'days'])}`;

function collect() {
  const idx = M.buildIndex(), habits = M.activeHabits().filter((h) => !h.perWeek), t = today();
  const d0 = parseISO(t); d0.setDate(1); d0.setMonth(d0.getMonth() - 11);
  const from = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-01`;
  const move = new Set(['run', 'ride', 'act'].flatMap((k) => Object.keys(idx[k] || {})));
  const moveOn = (M.moduleOn('bieganie') || M.moduleOn('aktywnosci') || M.moduleOn('rower')) && [...move].some((d) => d >= from);
  const spend = {};
  const finOn = M.moduleOn('finanse') && db.list('tx').length > 0;
  if (finOn) for (const x of outsBetween(from, addDays(t, -1))) spend[x.date] = (spend[x.date] || 0) + x.amount;
  const wx = weatherDays();
  const days = [];
  for (let d = from; d < t; d = addDays(d, 1)) {
    if (M.isOff(d)) continue;
    const hs = habits.filter((h) => M.counts(h, d, idx));
    const mood = Number(db.getDay(d).mood) || null;
    if (!hs.length && !mood) continue;
    const x = { d, hs: hs.map((h) => [h, M.isDone(h, M.habitValue(h, d, idx))]), mood, dow: dowMon(parseISO(d)), mv: move.has(d), sp: spend[d] || 0, w: wx[d] || null };
    x.p = pctOf(x);
    days.push(x);
  }
  return { days, habits, moveOn, finOn };
}

// Podsumowanie grupy dni: % nawyków, nastrój, odsetek dni z ruchem, średnie wydatki dziennie
function stat(xs) {
  const ps = xs.map((x) => x.p).filter((v) => v !== null), ms = xs.filter((x) => x.mood).map((x) => x.mood);
  return { n: xs.length, h: avg(ps), m: ms.length >= 3 ? avg(ms) : null, mv: xs.length ? xs.filter((x) => x.mv).length / xs.length : null, sp: xs.length ? sum(xs.map((x) => x.sp)) / xs.length : null };
}
const bar = (v, best) => `<span class="in-bar${best ? ' best' : ''}"><i style="width:${Math.round((v || 0) * 100)}%"></i></span>`;
const curY = () => today().slice(0, 4);
const mName = (k, up = true) => { const n = MONTHS[Number(k.slice(5)) - 1]; return (up ? cap(n) : n) + (k.slice(0, 4) !== curY() ? ` ${k.slice(0, 4)}` : ''); };

// ——— Ocena miesięcy ———
function monthsCard({ days, moveOn, finOn }) {
  const by = {};
  for (const x of days) (by[x.d.slice(0, 7)] ||= []).push(x);
  const ms = Object.entries(by).map(([k, xs]) => ({ k, ...stat(xs), tot: finOn ? sum(xs.map((x) => x.sp)) : null })).filter((m) => m.n >= 7 && m.h !== null);
  if (ms.length < 2) return `<section class="card in-card"><h3>📅 ${L('Ocena miesięcy', 'Months compared')}</h3><p class="muted">${L('Za mało danych – potrzeba co najmniej dwóch miesięcy.', 'Not enough data yet – at least two months are needed.')}</p></section>`;
  const best = ms.reduce((a, b) => (b.h > a.h ? b : a)), worst = ms.reduce((a, b) => (b.h < a.h ? b : a));
  const last3 = ms.slice(-3), prev3 = ms.slice(-6, -3);
  const a3 = avg(last3.map((m) => m.h)), p3 = prev3.length ? avg(prev3.map((m) => m.h)) : null;
  const trend = p3 === null ? '' : Math.abs(a3 - p3) < 0.03
    ? L(` Ostatnie 3 miesiące trzymasz poziom (${P(a3)}).`, ` The last 3 months are steady (${P(a3)}).`)
    : a3 > p3 ? L(` Ostatnie 3 miesiące: <b class="up">${P(a3)}</b> – lepiej niż 3 wcześniejsze (${P(p3)}).`, ` Last 3 months: <b class="up">${P(a3)}</b> – better than the 3 before (${P(p3)}).`)
      : L(` Ostatnie 3 miesiące: <b class="down">${P(a3)}</b> – słabiej niż 3 wcześniejsze (${P(p3)}).`, ` Last 3 months: <b class="down">${P(a3)}</b> – lower than the 3 before (${P(p3)}).`);
  const hasMood = ms.some((m) => m.m !== null);
  const ncol = 1 + (moveOn ? 1 : 0) + (hasMood ? 1 : 0) + (finOn ? 1 : 0);
  return `<section class="card in-card"><h3>📅 ${L('Ocena miesięcy', 'Months compared')}</h3>
    <p class="in-lead">${L(`Najlepszy był <b>${mName(best.k, false)}</b> (${P(best.h)} nawyków), najsłabszy <b>${mName(worst.k, false)}</b> (${P(worst.h)}).`, `Your best month was <b>${mName(best.k)}</b> (${P(best.h)} of habits), the weakest <b>${mName(worst.k)}</b> (${P(worst.h)}).`)}${trend}</p>
    <div class="in-table c${ncol - 1}"><div class="in-tr hd"><span></span><small>${L('nawyki', 'habits')}</small>${moveOn ? `<small>${L('dni z ruchem', 'active days')}</small>` : ''}${hasMood ? `<small>${L('nastrój', 'mood')}</small>` : ''}${finOn ? `<small>${L('wydatki', 'spending')}</small>` : ''}</div>
    ${ms.slice().reverse().map((m) => `<div class="in-tr${m === best ? ' top' : ''}"><span class="in-name">${mName(m.k)}${m === best ? ' 🏆' : ''}</span><span class="in-h">${bar(m.h, m === best)}<b>${P(m.h)}</b></span>${moveOn ? `<span>${Math.round(m.mv * m.n)}<small class="muted"> / ${m.n}</small></span>` : ''}${hasMood ? `<span>${m.m === null ? '–' : fmtNum(m.m, 1)}</span>` : ''}${finOn ? `<span>${money(m.tot)}</span>` : ''}</div>`).join('')}
    </div>
    <p class="muted small in-foot">${L('Nawyki: % odhaczonych nawyków codziennych. Dni urlopu nie są liczone.', 'Habits: % of daily habits ticked. Break days are not counted.')}</p>
  </section>`;
}

// ——— Dni tygodnia ———
const plDow = ['w poniedziałki', 'we wtorki', 'w środy', 'w czwartki', 'w piątki', 'w soboty', 'w niedziele'];
const enDow = ['on Mondays', 'on Tuesdays', 'on Wednesdays', 'on Thursdays', 'on Fridays', 'on Saturdays', 'on Sundays'];
function weekdayCard({ days, habits, moveOn, finOn }) {
  const per = [...Array(7)].map((_, i) => stat(days.filter((x) => x.dow === i)));
  if (per.some((p) => p.n < 3 || p.h === null)) return `<section class="card in-card"><h3>🗓️ ${L('Dni tygodnia', 'Days of the week')}</h3><p class="muted">${L('Za mało danych – wróć za kilka tygodni.', 'Not enough data yet – check back in a few weeks.')}</p></section>`;
  const hv = per.map((p) => p.h), bi = hv.indexOf(Math.max(...hv)), wi = hv.indexOf(Math.min(...hv));
  const lines = [L(`Najlepiej idzie Ci <b>${plDow[bi]}</b> (${P(hv[bi])}), najtrudniej <b>${plDow[wi]}</b> (${P(hv[wi])}).`, `You do best <b>${enDow[bi]}</b> (${P(hv[bi])}) and find it hardest <b>${enDow[wi]}</b> (${P(hv[wi])}).`)];
  // który nawyk najbardziej „siada” w najsłabszy dzień (w porównaniu z resztą tygodnia)
  const rateOf = (h, xs) => { const v = xs.map((x) => x.hs.find(([y]) => y.id === h.id)).filter(Boolean); return v.length >= 3 ? v.filter(([, ok]) => ok).length / v.length : null; };
  const onW = days.filter((x) => x.dow === wi), offW = days.filter((x) => x.dow !== wi);
  const drop = habits.map((h) => { const a = rateOf(h, onW), b = rateOf(h, offW); return a === null || b === null ? null : { h, a, b, d: b - a }; })
    .filter((x) => x && x.d >= 0.15).sort((p, q) => q.d - p.d)[0];
  if (drop) lines.push(L(`${cap(plDow[wi])} najbardziej odpada nawyk <b>${esc(drop.h.name)}</b>: ${P(drop.a)} zamiast zwykłych ${P(drop.b)}.`, `${cap(enDow[wi])} you most often skip <b>${esc(drop.h.name)}</b>: ${P(drop.a)} instead of the usual ${P(drop.b)}.`));
  const we = stat(days.filter((x) => x.dow >= 5)), wd = stat(days.filter((x) => x.dow < 5));
  if (we.h !== null && wd.h !== null && Math.abs(we.h - wd.h) >= 0.05) lines.push(we.h > wd.h ? L(`Weekendy idą Ci lepiej niż dni robocze: ${P(we.h)} wobec ${P(wd.h)}.`, `Weekends go better than weekdays: ${P(we.h)} vs ${P(wd.h)}.`) : L(`Weekendy są trudniejsze niż dni robocze: ${P(we.h)} wobec ${P(wd.h)}.`, `Weekends are harder than weekdays: ${P(we.h)} vs ${P(wd.h)}.`));
  if (finOn) { const sps = per.map((p) => p.sp), si = sps.indexOf(Math.max(...sps)); if (sps[si] > 0) lines.push(L(`Najwięcej wydajesz <b>${plDow[si]}</b> – średnio ${money(sps[si])}.`, `You spend the most <b>${enDow[si]}</b> – ${money(sps[si])} on average.`)); }
  const hasMood = per.filter((p) => p.m !== null).length >= 5;
  const ncol = 1 + (moveOn ? 1 : 0) + (hasMood ? 1 : 0) + (finOn ? 1 : 0);
  return `<section class="card in-card"><h3>🗓️ ${L('Dni tygodnia', 'Days of the week')}</h3>
    <div class="in-lead">${lines.map((l) => `<p>${l}</p>`).join('')}</div>
    <div class="in-table c${ncol - 1}"><div class="in-tr hd"><span></span><small>${L('nawyki', 'habits')}</small>${moveOn ? `<small>${L('z ruchem', 'active')}</small>` : ''}${hasMood ? `<small>${L('nastrój', 'mood')}</small>` : ''}${finOn ? `<small>${L('wydatki / dzień', 'spent / day')}</small>` : ''}</div>
    ${per.map((p, i) => `<div class="in-tr${i === bi ? ' top' : ''}"><span class="in-name">${cap(DOW_FULL[i])}</span><span class="in-h">${bar(p.h, i === bi)}<b>${P(p.h)}</b></span>${moveOn ? `<span>${P(p.mv)}</span>` : ''}${hasMood ? `<span>${p.m === null ? '–' : fmtNum(p.m, 1)}</span>` : ''}${finOn ? `<span>${money(p.sp)}</span>` : ''}</div>`).join('')}
    </div>
    ${moveOn ? `<p class="muted small in-foot">${L('„Z ruchem” – odsetek dni z treningiem (bieganie, rower, aktywności).', '“Active” – share of days with a workout (running, cycling, activities).')}</p>` : ''}
  </section>`;
}

// ——— Co rośnie, co spada (ostatnie 90 dni wobec 90 wcześniejszych) ———
function trendsCard({ days, habits }) {
  const t = today(), a = addDays(t, -90), b = addDays(t, -180);
  const now = days.filter((x) => x.d >= a), was = days.filter((x) => x.d >= b && x.d < a);
  const rate = (h, xs) => { const v = xs.map((x) => x.hs.find(([y]) => y.id === h.id)).filter(Boolean); return v.length >= 20 ? v.filter(([, ok]) => ok).length / v.length : null; };
  const rows = habits.map((h) => ({ h, now: rate(h, now), was: rate(h, was) })).filter((r) => r.now !== null && r.was !== null).map((r) => ({ ...r, d: r.now - r.was }));
  const up = rows.filter((r) => r.d >= 0.05).sort((p, q) => q.d - p.d).slice(0, 4), down = rows.filter((r) => r.d <= -0.05).sort((p, q) => p.d - q.d).slice(0, 4);
  const li = (r) => `<li><span class="in-name">${esc(r.h.name)}</span><span class="muted">${P(r.was)} →</span><b>${P(r.now)}</b><em class="${r.d > 0 ? 'up' : 'down'}">${r.d > 0 ? '▲' : '▼'} ${Math.round(Math.abs(r.d) * 100)} ${L('p.p.', 'pts')}</em></li>`;
  return `<section class="card in-card"><h3>📈 ${L('Co rośnie, co spada', 'Rising and falling')}</h3>
    <p class="muted small">${L('Ostatnie 3 miesiące w porównaniu z 3 wcześniejszymi.', 'The last 3 months compared with the 3 before.')}</p>
    ${!rows.length ? `<p class="muted">${L('Za mało danych – potrzeba pół roku wpisów.', 'Not enough data yet – half a year of entries is needed.')}</p>`
      : !up.length && !down.length ? `<p>${L('Wszystkie nawyki trzymają poziom – bez zmian większych niż 5 p.p.', 'All habits are steady – no change bigger than 5 pts.')}</p>`
      : `${up.length ? `<h4 class="in-sub up">▲ ${L('W górę', 'Up')}</h4><ul class="in-trend">${up.map(li).join('')}</ul>` : ''}${down.length ? `<h4 class="in-sub down">▼ ${L('W dół', 'Down')}</h4><ul class="in-trend">${down.map(li).join('')}</ul>` : ''}`}
  </section>`;
}

// ——— Pogoda ———
function weatherCard({ days }) {
  if (!weatherOn()) {
    return `<section class="card in-card wx-card"><h3>🌤️ ${L('Pogoda', 'Weather')}</h3>
      <p class="muted">${L('Podaj miasto, a przy każdym dniu pokaże się pogoda (także wstecz), a tutaj – czy wpływa na Twoje dni. Dane z darmowego serwisu Open-Meteo; wysyłane są tylko współrzędne miasta.', 'Pick a city to see the weather on every day (also in the past) and here – whether it affects your days. Data from the free Open-Meteo service; only the city’s coordinates are sent.')}</p>
      <form class="wx-find" data-wxfind><input name="q" placeholder="${L('np. Kraków', 'e.g. London')}" required><button class="btn sm">${L('Szukaj', 'Search')}</button></form><div class="chips wx-res"></div></section>`;
  }
  const G = { sun: ['☀️', L('słonecznie', 'sunny'), L('słonecznie', 'sunny')], cloud: ['☁️', L('pochmurno', 'cloudy'), L('pochmurno', 'cloudy')], rain: ['🌧️', L('deszcz', 'rain'), L('pada', 'raining')], snow: ['❄️', L('śnieg', 'snow'), L('pada śnieg', 'snowing')] };
  const withW = days.filter((x) => x.w);
  const groups = Object.entries(G).map(([g, [e, l, s]]) => ({ l: `${e} ${l}`, s, ...stat(withW.filter((x) => wInfo(x.w[0])[3] === g)) })).filter((g) => g.n >= MIN_N && g.h !== null);
  const T = [[-99, 5, L('zimno (< 5°)', 'cold (< 5°)')], [5, 15, '5–15°'], [15, 25, '15–25°'], [25, 99, L('upał (> 25°)', 'hot (> 25°)')]];
  const temps = T.map(([a, b, l]) => ({ l: `🌡️ ${l}`, ...stat(withW.filter((x) => x.w[1] >= a && x.w[1] < b)) })).filter((g) => g.n >= MIN_N && g.h !== null);
  const all = [...groups, ...temps], hasMood = all.some((g) => g.m !== null);
  let lead = '';
  if (groups.length > 1) {
    const bg = groups.reduce((a, b) => (b.h > a.h ? b : a)), wg = groups.reduce((a, b) => (b.h < a.h ? b : a));
    lead = bg.h - wg.h >= 0.05 ? L(`Najlepiej Ci idzie, gdy jest <b>${bg.s}</b> (${P(bg.h)}), najsłabiej, gdy <b>${wg.s}</b> (${P(wg.h)}).`, `You do best when it's <b>${bg.s}</b> (${P(bg.h)}), worst when it's <b>${wg.s}</b> (${P(wg.h)}).`)
      : L('Pogoda nie robi dużej różnicy – nawyki idą Ci podobnie przy każdej.', 'The weather makes little difference – your habits go about the same in any.');
  }
  const row = (g) => `<div class="in-tr"><span class="in-name">${g.l} <small class="muted">${nDays(g.n)}</small></span><span class="in-h">${bar(g.h)}<b>${P(g.h)}</b></span>${hasMood ? `<span>${g.m === null ? '–' : fmtNum(g.m, 1)}</span>` : ''}</div>`;
  return `<section class="card in-card wx-card"><div class="row-between"><h3>🌤️ ${L('Pogoda a Twoje dni', 'Weather and your days')}</h3><span class="small muted">${esc(placeName())} · <button class="link-btn small" data-wxchange>${L('zmień', 'change')}</button></span></div>
    ${all.length ? `${lead ? `<p class="in-lead">${lead}</p>` : ''}<div class="in-table c${hasMood ? 1 : 0}"><div class="in-tr hd"><span></span><small>${L('nawyki', 'habits')}</small>${hasMood ? `<small>${L('nastrój', 'mood')}</small>` : ''}</div>${groups.map(row).join('')}${temps.length ? `<div class="in-sep"></div>${temps.map(row).join('')}` : ''}</div>`
      : `<p class="muted">${L('Pobieram pogodę… Porównanie pojawi się, gdy będzie po kilka dni każdego rodzaju.', 'Fetching weather… The comparison appears once there are a few days of each kind.')}</p>`}
  </section>`;
}

export function insightsView() {
  return `<div data-insights><p class="muted in-wait">${L('Liczę wnioski…', 'Crunching the numbers…')}</p></div>`;
}

function fill(box, ctx) {
  const c = collect();
  const vac = M.vacations().length;
  box.innerHTML = `<p class="muted small in-intro">${L(`Na podstawie ${c.days.length} ${plural(c.days.length, 'dnia', 'dni', 'dni')} z ostatnich 12 miesięcy${vac ? ' (bez dni urlopu)' : ''}.`, `Based on ${c.days.length} days from the last 12 months${vac ? ' (excluding breaks)' : ''}.`)}</p>
    ${monthsCard(c)}${weekdayCard(c)}<div class="grid-2 in-grid">${trendsCard(c)}${weatherCard(c)}</div>`;
  bindWeather(box, ctx);
}

export function bindInsights(el, ctx) {
  const box = el.querySelector('[data-insights]'); if (!box) return;
  // najpierw pokazujemy zakładkę, liczymy chwilę później
  setTimeout(() => { if (box.isConnected) fill(box, ctx); }, 30);
  if (weatherOn()) syncWeather({ history: true }).then((ch) => { if (ch && box.isConnected) fill(box, ctx); });
}

function bindWeather(el, ctx) {
  const f = el.querySelector('[data-wxfind]');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const box = el.querySelector('.wx-res');
    try {
      const res = await findPlace(f.elements.q.value.trim());
      box.innerHTML = res.length ? res.map((p, i) => `<button type="button" class="chip" data-wxpick="${i}">${esc(p.name)} <small class="muted">${esc(p.region)}</small></button>`).join('') : `<span class="muted small">${L('Nie znaleziono', 'Not found')}</span>`;
      box.querySelectorAll('[data-wxpick]').forEach((b) => b.addEventListener('click', async () => { await setPlace(res[Number(b.dataset.wxpick)]); toast(L('Zapisano miasto – pobieram pogodę', 'City saved – fetching weather')); ctx.rerender(); }));
    } catch { toast(L('Brak połączenia z serwisem pogody', 'Can’t reach the weather service')); }
  };
  el.querySelector('[data-wxchange]')?.addEventListener('click', async () => { if (confirm(L('Zmienić miasto? Pogoda zostanie pobrana od nowa.', 'Change the city? Weather will be fetched again.'))) { await setPlace(null); ctx.rerender(); } });
}
