// Nawyki → Wnioski: co sprzyja dobrym dniom, profil dni tygodnia i pogoda.
// Wszystko liczone lokalnie z ostatniego roku (bez dni urlopu i bez dzisiejszego, który jeszcze trwa).
// Uczciwość porównań: przy czynniku „trening” nie liczymy nawyków, które same są treningiem (itd.).
import * as db from '../db.js';
import * as M from '../model.js';
import { barChart } from '../charts.js';
import { toast } from '../ui.js';
import { today, addDays, parseISO, dowMon, DOW_SHORT, esc, fmtNum, sum } from '../util.js';
import { L, plural } from '../i18n.js';
import { weatherOn, weatherDays, wInfo, syncWeather, findPlace, setPlace, placeName } from '../weather.js';

const MIN_N = 5; // tyle dni w każdej grupie, żeby porównanie miało sens
const avg = (xs) => (xs.length ? sum(xs) / xs.length : null);
const studied = (x) => !!(x && (x.anki || Number(x.minutes) > 0 || x.acts?.length));

function collect() {
  const idx = M.buildIndex(), habits = M.activeHabits().filter((h) => !h.perWeek), t = today();
  const from = addDays(t, -365);
  const dates = (kind, ok = () => true) => new Set(db.list(kind).filter((r) => r.data.date && r.data.date >= from && ok(r.data)).map((r) => r.data.date));
  const move = new Set([...dates('run'), ...dates('ride'), ...dates('act')]);
  const meal = dates('meal'), lang = dates('lang', studied), magic = dates('magic', (d) => Number(d.minutes) > 0), frame = dates('frame');
  const geo = new Set(Object.keys(M.geoByDate()).filter((d) => d >= from));
  const tasks = new Set(db.list('task').filter((r) => r.data.done && r.data.doneAt >= from).map((r) => r.data.doneAt));
  const wx = weatherDays();
  const days = [];
  for (let d = from; d < t; d = addDays(d, 1)) {
    if (M.isOff(d)) continue;
    const hs = habits.filter((h) => M.counts(h, d, idx));
    const mood = Number(db.getDay(d).mood) || null;
    if (!hs.length && !mood) continue;
    days.push({ d, hs: hs.map((h) => [h, M.isDone(h, M.habitValue(h, d, idx))]), mood, dow: dowMon(parseISO(d)),
      f: { move: move.has(d), meal: meal.has(d), lang: lang.has(d), magic: magic.has(d), frame: frame.has(d), geo: geo.has(d), tasks: tasks.has(d), weekend: dowMon(parseISO(d)) >= 5 },
      w: wx[d] || null });
  }
  return days;
}
// % odhaczonych nawyków dnia z pominięciem tych, które „są” danym czynnikiem
const pct = (x, skip) => { const hs = skip ? x.hs.filter(([h]) => !skip(h)) : x.hs; return hs.length ? hs.filter(([, ok]) => ok).length / hs.length : null; };

const FACTORS = () => [
  ['move', '🏃', M.moduleOn('bieganie') || M.moduleOn('aktywnosci') || M.moduleOn('rower'), L('z treningiem', 'with exercise'), L('bez treningu', 'without'), (h) => h.type === 'auto' && ['run', 'ride', 'act'].includes(h.source)],
  ['meal', '🍳', M.moduleOn('kuchnia'), L('z gotowaniem', 'with cooking'), L('bez gotowania', 'without'), (h) => h.source === 'meal'],
  ['lang', '🗣️', M.moduleOn('jezyk'), L('z nauką języka', 'with language study'), L('bez nauki', 'without'), (h) => h.source === 'lang'],
  ['magic', '🃏', M.moduleOn('magia'), L('z ćwiczeniem magii', 'with magic practice'), L('bez magii', 'without'), (h) => h.source === 'magic'],
  ['frame', '📸', M.moduleOn('sekunda'), L('z migawką', 'with a snippet'), L('bez migawki', 'without'), (h) => h.module === 'sekunda' || h.id === 'sekunda'],
  ['geo', '📦', M.moduleOn('geo'), L('z geocachingiem', 'with geocaching'), L('bez geocachingu', 'without'), (h) => h.source === 'geo'],
  ['tasks', '✅', M.moduleOn('zadania'), L('z zamkniętym zadaniem', 'with a task done'), L('bez zamkniętych zadań', 'without'), null],
  ['weekend', '🛋️', true, L('weekendowe', 'at the weekend'), L('roboczymi', 'on weekdays'), null],
];

function factorRows(days) {
  const out = [];
  for (const [k, e, on, yes, no, skip] of FACTORS()) {
    if (!on) continue;
    const a = days.filter((x) => x.f[k]), b = days.filter((x) => !x.f[k]);
    const pa = avg(a.map((x) => pct(x, skip)).filter((v) => v !== null)), pb = avg(b.map((x) => pct(x, skip)).filter((v) => v !== null));
    const ma = a.filter((x) => x.mood), mb = b.filter((x) => x.mood);
    const row = { k, e, yes, no, na: a.length, nb: b.length };
    if (a.length >= MIN_N && b.length >= MIN_N && pa !== null && pb !== null) { row.ha = pa; row.hb = pb; row.hd = pa - pb; }
    if (ma.length >= MIN_N && mb.length >= MIN_N) { row.ma = avg(ma.map((x) => x.mood)); row.mb = avg(mb.map((x) => x.mood)); row.md = row.ma - row.mb; }
    if (row.hd !== undefined || row.md !== undefined) out.push(row);
  }
  // najpierw to, co różni się najbardziej (nawyki w p.p., nastrój przeliczony na skalę 0–100)
  const score = (r) => Math.max(Math.abs(r.hd || 0) * 100, Math.abs(r.md || 0) * 25);
  return out.sort((p, q) => score(q) - score(p));
}

const pp = (v) => `${v > 0 ? '+' : '−'}${fmtNum(Math.abs(v * 100), 0)} ${L('p.p.', 'pts')}`;
const moodTxt = (v) => fmtNum(v, 1);
function rowHtml(r) {
  const big = Math.abs(r.hd || 0) >= 0.05 || Math.abs(r.md || 0) >= 0.3;
  const parts = [];
  if (r.hd !== undefined) parts.push(`<span class="in-m"><small>${L('nawyki', 'habits')}</small><b>${Math.round(r.ha * 100)}%</b><span class="muted">${L('vs', 'vs')} ${Math.round(r.hb * 100)}%</span><em class="${Math.abs(r.hd) < 0.05 ? 'flat' : r.hd > 0 ? 'up' : 'down'}">${pp(r.hd)}</em></span>`);
  if (r.md !== undefined) parts.push(`<span class="in-m"><small>${L('nastrój', 'mood')}</small><b>${moodTxt(r.ma)}</b><span class="muted">${L('vs', 'vs')} ${moodTxt(r.mb)}</span><em class="${Math.abs(r.md) < 0.3 ? 'flat' : r.md > 0 ? 'up' : 'down'}">${r.md > 0 ? '+' : '−'}${fmtNum(Math.abs(r.md), 1)}</em></span>`);
  return `<li class="${big ? '' : 'weak'}"><span class="in-e">${r.e}</span><span class="in-t"><b>${L('Dni', 'Days')} ${r.yes}</b><small class="muted">${r.na} ${plural(r.na, 'dzień', 'dni', 'dni', ['day', 'days'])} · ${L('porównanie z dniami', 'compared with days')} ${r.no} (${r.nb})</small></span>${parts.join('')}</li>`;
}

function headline(rows) {
  const best = rows.find((r) => (r.hd || 0) >= 0.05 || (r.md || 0) >= 0.3);
  if (!best) return '';
  const h = best.hd !== undefined && best.hd >= 0.05 ? L(`odhaczasz średnio <b>${Math.round(best.ha * 100)}%</b> nawyków, a w pozostałe ${Math.round(best.hb * 100)}%`, `you tick <b>${Math.round(best.ha * 100)}%</b> of habits on average, otherwise ${Math.round(best.hb * 100)}%`)
    : L(`nastrój jest średnio <b>${moodTxt(best.ma)}</b> zamiast ${moodTxt(best.mb)}`, `your mood averages <b>${moodTxt(best.ma)}</b> instead of ${moodTxt(best.mb)}`);
  return `<p class="in-head">${best.e} ${L(`W dni ${best.yes} ${h}.`, `On days ${best.yes} ${h}.`)}</p>`;
}

function weekdayCard(days) {
  const per = [...Array(7)].map((_, i) => { const xs = days.filter((x) => x.dow === i); return { h: avg(xs.map((x) => pct(x)).filter((v) => v !== null)), m: avg(xs.filter((x) => x.mood).map((x) => x.mood)), n: xs.length }; });
  if (per.filter((p) => p.h !== null).length < 7 || Math.min(...per.map((p) => p.n)) < 3) return `<section class="card"><h3>${L('Profil dni tygodnia', 'Weekday profile')}</h3><p class="muted small">${L('Za mało danych – wróć za kilka tygodni.', 'Not enough data yet – check back in a few weeks.')}</p></section>`;
  const hv = per.map((p) => Math.round((p.h || 0) * 100));
  const bi = hv.indexOf(Math.max(...hv)), wi = hv.indexOf(Math.min(...hv));
  const moods = per.map((p) => p.m);
  const hasMood = moods.filter(Boolean).length >= 5;
  const plDow = ['w poniedziałek', 'we wtorek', 'w środę', 'w czwartek', 'w piątek', 'w sobotę', 'w niedzielę']; // „w …” – biernik
  const enDow = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  return `<section class="card"><h3>${L('Profil dni tygodnia', 'Weekday profile')}</h3>
    ${barChart({ values: hv, labels: DOW_SHORT, color: '#7c6cf2', fmt: (v) => `${v}%`, height: 150 })}
    <p class="small">${L(`Najlepiej idzie Ci <b>${plDow[bi]}</b> (${hv[bi]}%), najtrudniej <b>${plDow[wi]}</b> (${hv[wi]}%).`, `Your best day is <b>${enDow[bi]}</b> (${hv[bi]}%), the hardest is <b>${enDow[wi]}</b> (${hv[wi]}%).`)}</p>
    ${hasMood ? `<div class="in-moods">${moods.map((m, i) => `<span><small>${DOW_SHORT[i]}</small><b>${m ? fmtNum(m, 1) : '–'}</b></span>`).join('')}</div><p class="muted small">${L('Średni nastrój (1–5) w danym dniu tygodnia.', 'Average mood (1–5) per weekday.')}</p>` : ''}
  </section>`;
}

function weatherCard(days) {
  if (!weatherOn()) {
    return `<section class="card wx-card"><h3>🌤️ ${L('Pogoda', 'Weather')}</h3>
      <p class="muted small">${L('Podaj miasto, a przy każdym dniu pokaże się pogoda (także wstecz), a tutaj – czy wpływa na Twoje dni. Dane z darmowego serwisu Open-Meteo; wysyłane są tylko współrzędne miasta.', 'Pick a city to see the weather on every day (also in the past) and here – whether it affects your days. Data from the free Open-Meteo service; only the city’s coordinates are sent.')}</p>
      <form class="wx-find" data-wxfind><input name="q" placeholder="${L('np. Kraków', 'e.g. London')}" required><button class="btn sm">${L('Szukaj', 'Search')}</button></form><div class="chips wx-res"></div></section>`;
  }
  const G = { sun: ['☀️', L('słonecznie', 'sunny')], cloud: ['☁️', L('pochmurno', 'cloudy')], rain: ['🌧️', L('deszcz', 'rain')], snow: ['❄️', L('śnieg', 'snow')] };
  const withW = days.filter((x) => x.w);
  const groups = Object.entries(G).map(([g, [e, l]]) => { const xs = withW.filter((x) => wInfo(x.w[0])[3] === g); return { e, l, n: xs.length, h: avg(xs.map((x) => pct(x)).filter((v) => v !== null)), m: avg(xs.filter((x) => x.mood).map((x) => x.mood)) }; }).filter((g) => g.n >= MIN_N);
  const T = [[-99, 5, L('zimno (< 5°)', 'cold (< 5°)')], [5, 15, '5–15°'], [15, 25, '15–25°'], [25, 99, L('upał (> 25°)', 'hot (> 25°)')]];
  const temps = T.map(([a, b, l]) => { const xs = withW.filter((x) => x.w[1] >= a && x.w[1] < b); return { l, n: xs.length, h: avg(xs.map((x) => pct(x)).filter((v) => v !== null)), m: avg(xs.filter((x) => x.mood).map((x) => x.mood)) }; }).filter((g) => g.n >= MIN_N);
  const row = (g, lbl) => `<li><span>${lbl}</span><small class="muted">${g.n} ${plural(g.n, 'dzień', 'dni', 'dni', ['day', 'days'])}</small><b>${g.h === null ? '–' : `${Math.round(g.h * 100)}%`}</b><b class="muted">${g.m ? fmtNum(g.m, 1) : '–'}</b></li>`;
  return `<section class="card wx-card"><div class="row-between"><h3>🌤️ ${L('Pogoda a Twoje dni', 'Weather and your days')}</h3><span class="small muted">${esc(placeName())} · <button class="link-btn small" data-wxchange>${L('zmień', 'change')}</button></span></div>
    ${groups.length || temps.length ? `<ul class="wx-tab"><li class="hd"><span></span><small></small><small>${L('nawyki', 'habits')}</small><small>${L('nastrój', 'mood')}</small></li>${groups.map((g) => row(g, `${g.e} ${g.l}`)).join('')}${temps.length ? `<li class="sep"></li>${temps.map((g) => row(g, `🌡️ ${g.l}`)).join('')}` : ''}</ul>`
      : `<p class="muted small">${L('Pobieram pogodę… Porównanie pojawi się, gdy będzie po kilka dni każdego rodzaju.', 'Fetching weather… The comparison appears once there are a few days of each kind.')}</p>`}
  </section>`;
}

export function insightsView() {
  const days = collect();
  const rows = factorRows(days);
  const vac = M.vacations().length;
  return `<p class="muted small in-intro">${L(`Na podstawie ${days.length} ${plural(days.length, 'dnia', 'dni', 'dni')} z ostatniego roku${vac ? ' (bez dni urlopu)' : ''}. To zależności, nie dowód przyczyny – ale dobrze pokazują, co idzie w parze z udanym dniem.`, `Based on ${days.length} days from the last year${vac ? ' (excluding breaks)' : ''}. These are correlations, not proof of cause – but they show what tends to come with a good day.`)}</p>
    <section class="card"><h3>${L('Co sprzyja dobrym dniom', 'What goes with good days')}</h3>
      ${rows.length ? `${headline(rows)}<ul class="in-list">${rows.map(rowHtml).join('')}</ul><p class="muted small">${L('Nawyki: % odhaczonych nawyków codziennych (bez tych, które same są danym czynnikiem, np. biegania przy treningu). Nastrój: średnia 1–5 z ekranu Dziś.', 'Habits: % of daily habits ticked (excluding ones that are the factor itself, e.g. running for exercise). Mood: 1–5 average from Today.')}</p>`
        : `<p class="muted small">${L('Za mało danych do porównań – potrzeba po kilka dni z i bez danej rzeczy.', 'Not enough data to compare yet – a few days with and without each thing are needed.')}</p>`}
    </section>
    <div class="grid-2">${weekdayCard(days)}${weatherCard(days)}</div>`;
}

export function bindInsights(el, ctx) {
  if (weatherOn()) syncWeather({ history: true }).then((ch) => { if (ch && location.hash.includes('v=wnioski')) ctx.rerender(); });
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
