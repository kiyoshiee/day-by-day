// Nawyki → Wnioski: ocena miesięcy, profil dni tygodnia, co rośnie / co spada i pogoda.
// Wszystko liczone lokalnie z ostatnich 12 miesięcy (bez dni urlopu i bez dzisiejszego, który jeszcze trwa).
// Liczymy dopiero po pokazaniu zakładki (bindInsights), żeby przełączanie było natychmiastowe.
import * as db from '../db.js';
import * as M from '../model.js';
import { toast, ico } from '../ui.js';
import { outsBetween, money } from '../stats.js';
import { today, addDays, parseISO, dowMon, DOW_FULL, DOW_SHORT, MONTHS, MONTHS_SHORT, cap, esc, fmtNum, fmtDate, sum } from '../util.js';
import { barChart } from '../charts.js';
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
  // Dni sprzed pierwszej transakcji nie liczą się do średnich wydatków (inaczej wchodzą jako 0 zł i zaniżają wynik)
  const finFrom = finOn ? db.list('tx').reduce((m, r) => (r.data.date && r.data.date < m ? r.data.date : m), '9999') : null;
  const wx = weatherDays();
  const days = [];
  for (let d = from; d < t; d = addDays(d, 1)) {
    if (M.isOff(d)) continue;
    const hs = habits.filter((h) => M.counts(h, d, idx));
    const mood = Number(db.getDay(d).mood) || null;
    if (!hs.length && !mood) continue;
    const x = { d, hs: hs.map((h) => [h, M.isDone(h, M.habitValue(h, d, idx))]), mood, dow: dowMon(parseISO(d)), mv: move.has(d), sp: finOn && d >= finFrom ? spend[d] || 0 : null, w: wx[d] || null };
    x.p = pctOf(x);
    days.push(x);
  }
  return { days, habits, moveOn, finOn, finFrom: finOn && finFrom > from ? finFrom : null };
}

// Podsumowanie grupy dni: % nawyków, nastrój, odsetek dni z ruchem, średnie wydatki dziennie
function stat(xs) {
  const ps = xs.map((x) => x.p).filter((v) => v !== null), ms = xs.filter((x) => x.mood).map((x) => x.mood);
  return { n: xs.length, h: avg(ps), m: ms.length >= 3 ? avg(ms) : null, mv: xs.length ? xs.filter((x) => x.mv).length / xs.length : null, sp: (() => { const v = xs.filter((x) => x.sp !== null); return v.length ? sum(v.map((x) => x.sp)) / v.length : null; })() };
}
// Kolor słupka względem pozostałych: najsłabszy czerwony → bursztyn → najlepszy zielony
const heat = (vals) => { const lo = Math.min(...vals), hi = Math.max(...vals); return (v) => { const t = hi - lo < 3 ? 0.6 : (v - lo) / (hi - lo); return `hsl(${Math.round(t * 140)} 68% ${t > 0.4 && t < 0.7 ? 50 : 52}%)`; }; };
const bar = (v, best) => `<span class="in-bar${best ? ' best' : ''}"><i style="width:${Math.round((v || 0) * 100)}%"></i></span>`;
const curY = () => today().slice(0, 4);
const mName = (k, up = true) => { const n = MONTHS[Number(k.slice(5)) - 1]; return (up ? cap(n) : n) + (k.slice(0, 4) !== curY() ? ` ${k.slice(0, 4)}` : ''); };

// ——— Ocena miesięcy (mini wykres) ———
function monthsCard({ days, moveOn, finOn }) {
  const by = {};
  for (const x of days) (by[x.d.slice(0, 7)] ||= []).push(x);
  const ms = Object.entries(by).map(([k, xs]) => ({ k, ...stat(xs), act: xs.filter((x) => x.mv).length, tot: finOn ? sum(xs.map((x) => x.sp)) : null })).filter((m) => m.n >= 7 && m.h !== null);
  const head = `<h3>${ico('calendar')} ${L('Miesiące', 'Months')}</h3>`;
  if (ms.length < 2) return `<section class="card in-card">${head}<p class="muted small">${L('Za mało danych – potrzeba co najmniej dwóch miesięcy.', 'Not enough data yet – at least two months are needed.')}</p></section>`;
  const best = ms.reduce((a, b) => (b.h > a.h ? b : a)), worst = ms.reduce((a, b) => (b.h < a.h ? b : a));
  const last3 = ms.slice(-3), prev3 = ms.slice(-6, -3);
  const a3 = avg(last3.map((m) => m.h)), p3 = prev3.length ? avg(prev3.map((m) => m.h)) : null;
  const trend = p3 === null ? '' : Math.abs(a3 - p3) < 0.03 ? L(`Ostatnie 3 miesiące – równy poziom (${P(a3)}).`, `Last 3 months – steady (${P(a3)}).`)
    : a3 > p3 ? L(`Ostatnie 3 miesiące: <b class="up">${P(a3)}</b>, wcześniej ${P(p3)}.`, `Last 3 months: <b class="up">${P(a3)}</b>, before ${P(p3)}.`)
      : L(`Ostatnie 3 miesiące: <b class="down">${P(a3)}</b>, wcześniej ${P(p3)}.`, `Last 3 months: <b class="down">${P(a3)}</b>, before ${P(p3)}.`);
  const tips = ms.map((m) => [`${mName(m.k)}: ${P(m.h)} ${L('nawyków', 'of habits')}`, m.m !== null ? `${L('nastrój', 'mood')} ${fmtNum(m.m, 1)}` : '', moveOn ? `${m.act} ${plural(m.act, 'dzień z ruchem', 'dni z ruchem', 'dni z ruchem', ['active day', 'active days'])}` : '', finOn ? money(m.tot) : ''].filter(Boolean).join(' · '));
  return `<section class="card in-card">${head}
    <p class="in-lead">${L(`Najlepszy: <b>${mName(best.k, false)}</b> (${P(best.h)}), najsłabszy: <b>${mName(worst.k, false)}</b> (${P(worst.h)}).`, `Best: <b>${mName(best.k)}</b> (${P(best.h)}), weakest: <b>${mName(worst.k)}</b> (${P(worst.h)}).`)} ${trend}</p>
    ${barChart({ values: ms.map((m) => Math.round(m.h * 100)), labels: ms.map((m) => MONTHS_SHORT[Number(m.k.slice(5)) - 1]), color: heat(ms.map((m) => Math.round(m.h * 100))), fmt: (v) => `${v}`, height: 140, tips })}
    <p class="muted small in-foot">${L('% odhaczonych nawyków. Zielony – lepsze miesiące, czerwony – słabsze.', '% of habits ticked. Green – better months, red – weaker.')}</p>
  </section>`;
}

// ——— Dni tygodnia (mini wykres) ———
const plDow = ['w poniedziałki', 'we wtorki', 'w środy', 'w czwartki', 'w piątki', 'w soboty', 'w niedziele'];
const enDow = ['on Mondays', 'on Tuesdays', 'on Wednesdays', 'on Thursdays', 'on Fridays', 'on Saturdays', 'on Sundays'];
function weekdayCard({ days, habits, moveOn, finOn, finFrom }) {
  const per = [...Array(7)].map((_, i) => stat(days.filter((x) => x.dow === i)));
  const head = `<h3>${ico('calendar')} ${L('Dni tygodnia', 'Days of the week')}</h3>`;
  if (per.some((p) => p.n < 3 || p.h === null)) return `<section class="card in-card">${head}<p class="muted small">${L('Za mało danych – potrzeba kilku tygodni wpisów.', 'Not enough data yet – a few weeks of entries are needed.')}</p></section>`;
  const hv = per.map((p) => p.h), bi = hv.indexOf(Math.max(...hv)), wi = hv.indexOf(Math.min(...hv));
  const lines = [L(`Najlepiej <b>${plDow[bi]}</b> (${P(hv[bi])}), najtrudniej <b>${plDow[wi]}</b> (${P(hv[wi])}).`, `Best <b>${enDow[bi]}</b> (${P(hv[bi])}), hardest <b>${enDow[wi]}</b> (${P(hv[wi])}).`)];
  const rateOf = (h, xs) => { const v = xs.map((x) => x.hs.find(([y]) => y.id === h.id)).filter(Boolean); return v.length >= 3 ? v.filter(([, ok]) => ok).length / v.length : null; };
  const onW = days.filter((x) => x.dow === wi), offW = days.filter((x) => x.dow !== wi);
  const drop = habits.map((h) => { const a = rateOf(h, onW), b = rateOf(h, offW); return a === null || b === null ? null : { h, a, b, d: b - a }; })
    .filter((x) => x && x.d >= 0.15).sort((p, q) => q.d - p.d)[0];
  if (drop) lines.push(L(`Wtedy najbardziej odpada <b>${esc(drop.h.name)}</b> (${P(drop.a)} zamiast ${P(drop.b)}).`, `That's when <b>${esc(drop.h.name)}</b> slips most (${P(drop.a)} instead of ${P(drop.b)}).`));
  if (finOn) { const sps = per.map((p) => p.sp ?? 0), since = finFrom ? L(` (od ${fmtDate(finFrom, false)}, odkąd są dane)`, ` (since ${fmtDate(finFrom, false)}, when the data starts)`) : '', si = sps.indexOf(Math.max(...sps)); if (sps[si] > 0) lines.push(L(`Najwięcej wydajesz ${plDow[si]} – średnio ${money(sps[si])} dziennie${since}.`, `You spend the most ${enDow[si]} – ${money(sps[si])} a day on average${since}.`)); }
  const tips = per.map((p, i) => [`${cap(DOW_FULL[i])}: ${P(p.h)} ${L('nawyków', 'of habits')}`, p.m !== null ? `${L('nastrój', 'mood')} ${fmtNum(p.m, 1)}` : '', moveOn ? `${L('ruch', 'active')} ${P(p.mv)} ${L('dni', 'of days')}` : '', finOn && p.sp !== null ? `${money(p.sp)} / ${L('dzień', 'day')}` : ''].filter(Boolean).join(' · '));
  return `<section class="card in-card">${head}
    <div class="in-lead">${lines.map((l) => `<p>${l}</p>`).join('')}</div>
    ${barChart({ values: hv.map((v) => Math.round(v * 100)), labels: DOW_SHORT, color: heat(hv.map((v) => Math.round(v * 100))), fmt: (v) => `${v}`, height: 140, tips })}
    <p class="muted small in-foot">${L('% odhaczonych nawyków. Zielony – lepsze dni, czerwony – słabsze.', '% of habits ticked. Green – better days, red – weaker.')}</p>
  </section>`;
}

// ——— Co rośnie, co spada (ostatnie 90 dni wobec 90 wcześniejszych) ———
function trendsCard({ days, habits }) {
  const t = today(), a = addDays(t, -90), b = addDays(t, -180);
  const now = days.filter((x) => x.d >= a), was = days.filter((x) => x.d >= b && x.d < a);
  const rate = (h, xs) => { const v = xs.map((x) => x.hs.find(([y]) => y.id === h.id)).filter(Boolean); return v.length >= 20 ? v.filter(([, ok]) => ok).length / v.length : null; };
  const rows = habits.map((h) => ({ h, now: rate(h, now), was: rate(h, was) })).filter((r) => r.now !== null && r.was !== null).map((r) => ({ ...r, d: r.now - r.was }));
  const up = rows.filter((r) => r.d >= 0.05).sort((p, q) => q.d - p.d).slice(0, 4), down = rows.filter((r) => r.d <= -0.05).sort((p, q) => p.d - q.d).slice(0, 4);
  const li = (r) => `<li><span class="in-name">${esc(r.h.name)}</span><span class="muted">${P(r.was)} →</span><b>${P(r.now)}</b><em class="${r.d > 0 ? 'up' : 'down'}">${r.d > 0 ? '▲' : '▼'} ${Math.round(Math.abs(r.d) * 100)} ${L('p.p.', 'pp')}</em></li>`;
  return `<section class="card in-card"><h3>${ico('trendUp')} ${L('Co rośnie, co spada', 'Rising and falling')}</h3>
    <p class="muted small">${L('Ostatnie 3 miesiące w porównaniu z 3 wcześniejszymi.', 'The last 3 months compared with the 3 before.')}</p>
    ${!rows.length ? `<p class="muted">${L('Za mało danych – potrzeba pół roku wpisów.', 'Not enough data yet – half a year of entries is needed.')}</p>`
      : !up.length && !down.length ? `<p>${L('Wszystkie nawyki trzymają poziom – bez zmian większych niż 5 p.p.', 'All habits are steady – no change bigger than 5 pp.')}</p>`
      : `${up.length ? `<h4 class="in-sub up">▲ ${L('W górę', 'Up')}</h4><ul class="in-trend">${up.map(li).join('')}</ul>` : ''}${down.length ? `<h4 class="in-sub down">▼ ${L('W dół', 'Down')}</h4><ul class="in-trend">${down.map(li).join('')}</ul>` : ''}`}
  </section>`;
}

// ——— Pogoda ———
function weatherCard({ days }) {
  if (!weatherOn()) {
    return `<section class="card in-card wx-card"><h3>${ico('cloudSun')} ${L('Pogoda', 'Weather')}</h3>
      <p class="muted">${L('Pogoda przy każdym dniu (także wstecz) i jej związek z nawykami. Dane: Open-Meteo; wysyłane są tylko współrzędne miasta.', 'Weather on every day (also in the past) and how it relates to your habits. Data: Open-Meteo; only the city’s coordinates are sent.')}</p>
      <form class="wx-find" data-wxfind><input name="q" placeholder="${L('np. Kraków', 'e.g. London')}" aria-label="${L('Miasto', 'City')}" required><button class="btn sm">${L('Szukaj', 'Search')}</button></form><div class="chips wx-res"></div></section>`;
  }
  const G = { sun: ['today', L('słonecznie', 'sunny'), L('słonecznie', 'sunny')], cloud: ['cloud', L('pochmurno', 'cloudy'), L('pochmurno', 'cloudy')], rain: ['rain', L('deszcz', 'rain'), L('pada', 'raining')], snow: ['snow', L('śnieg', 'snow'), L('pada śnieg', 'snowing')] };
  const withW = days.filter((x) => x.w);
  const groups = Object.entries(G).map(([g, [e, l, s]]) => ({ l: `${ico(e)} ${l}`, s, ...stat(withW.filter((x) => wInfo(x.w[0])[3] === g)) })).filter((g) => g.n >= MIN_N && g.h !== null);
  const T = [[-99, 5, L('zimno (< 5°)', 'cold (< 5°)')], [5, 15, '5–15°'], [15, 25, '15–25°'], [25, 99, L('upał (> 25°)', 'hot (> 25°)')]];
  const temps = T.map(([a, b, l]) => ({ l: `${ico('thermo')} ${l}`, ...stat(withW.filter((x) => x.w[1] >= a && x.w[1] < b)) })).filter((g) => g.n >= MIN_N && g.h !== null);
  const all = [...groups, ...temps], hasMood = all.some((g) => g.m !== null);
  let lead = '';
  if (groups.length > 1) {
    const bg = groups.reduce((a, b) => (b.h > a.h ? b : a)), wg = groups.reduce((a, b) => (b.h < a.h ? b : a));
    lead = bg.h - wg.h >= 0.05 ? L(`Najlepiej Ci idzie, gdy jest <b>${bg.s}</b> (${P(bg.h)}), najsłabiej, gdy <b>${wg.s}</b> (${P(wg.h)}).`, `You do best when it's <b>${bg.s}</b> (${P(bg.h)}), worst when it's <b>${wg.s}</b> (${P(wg.h)}).`)
      : L('Pogoda nie robi dużej różnicy – wyniki są podobne przy każdej.', 'The weather makes little difference – results are similar in any.');
  }
  const row = (g) => `<div class="in-tr"><span class="in-name">${g.l} <small class="muted">${nDays(g.n)}</small></span><span class="in-h">${bar(g.h)}<b>${P(g.h)}</b></span>${hasMood ? `<span>${g.m === null ? '–' : fmtNum(g.m, 1)}</span>` : ''}</div>`;
  return `<section class="card in-card wx-card"><div class="row-between"><h3>${ico('cloudSun')} ${L('Pogoda a Twoje dni', 'Weather and your days')}</h3><span class="small muted">${esc(placeName())} · <a class="link-btn small" href="#/ustawienia?s=pogoda">${L('zmień', 'change')}</a></span></div>
    ${all.length ? `${lead ? `<p class="in-lead">${lead}</p>` : ''}<div class="in-table c${hasMood ? 1 : 0}"><div class="in-tr hd"><span></span><small>${L('nawyki', 'habits')}</small>${hasMood ? `<small>${L('nastrój', 'mood')}</small>` : ''}</div>${groups.map(row).join('')}${temps.length ? `<div class="in-sep"></div>${temps.map(row).join('')}` : ''}</div>`
      : `<p class="muted">${L('Za mało dni z pogodą – porównanie pojawi się, gdy będzie po kilka dni każdego rodzaju.', 'Not enough days with weather yet – the comparison appears once there are a few days of each kind.')}</p>`}
  </section>`;
}

export function insightsView() {
  return `<div data-insights><p class="muted in-wait">${L('Obliczanie…', 'Calculating…')}</p></div>`;
}

function fill(box, ctx) {
  const c = collect();
  const vac = M.vacations().some((v) => !v.habits);
  box.innerHTML = `<p class="muted small in-intro">${L(`Na podstawie ${c.days.length} ${plural(c.days.length, 'dnia', 'dni', 'dni')} z ostatnich 12 miesięcy${vac ? ' (bez dni urlopu)' : ''}.`, `Based on ${c.days.length} ${c.days.length === 1 ? 'day' : 'days'} from the last 12 months${vac ? ' (excluding breaks)' : ''}.`)}</p>
    <div class="grid-2 in-grid">${monthsCard(c)}${weekdayCard(c)}${trendsCard(c)}${weatherCard(c)}</div>`;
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
    if (!f.elements.q.value.trim()) return;
    try {
      const res = await findPlace(f.elements.q.value.trim());
      box.innerHTML = res.length ? res.map((p, i) => `<button type="button" class="chip" data-wxpick="${i}">${esc(p.name)} <small class="muted">${esc(p.region)}</small></button>`).join('') : `<span class="muted small">${L('Nie znaleziono', 'Not found')}</span>`;
      box.querySelectorAll('[data-wxpick]').forEach((b) => b.addEventListener('click', async () => { await setPlace(res[Number(b.dataset.wxpick)]); toast(L('Zapisano miasto', 'City saved')); ctx.rerender(); }));
    } catch { toast(L('Brak połączenia z serwisem pogody', 'Can’t reach the weather service')); }
  };
  el.querySelector('[data-wxchange]')?.addEventListener('click', async () => { if (confirm(L('Zmienić miasto? Pogoda zostanie pobrana od nowa.', 'Change the city? Weather will be fetched again.'))) { await setPlace(null); ctx.rerender(); } });
}
