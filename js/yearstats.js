// Statystyki całego roku ze wszystkich modułów – dla strony „Twój rok” (mapa ciepła + opowieść).
import * as db from './db.js';
import { stayDays } from './views/travel.js';
import * as M from './model.js';
import { today, addDays, sum } from './util.js';
import { outsBetween, brandOf } from './stats.js';
import { catInfo, canon, isSpecial, isPayback } from './fincats.js';
import { sportInfo } from './views/activities.js';
import { creditMap, dayArts } from './music.js';
const studied = (x) => !!(x && (x.anki || Number(x.minutes) > 0 || x.acts?.length));

const inY = (y) => (d) => !!d && d.slice(0, 4) === String(y);
const top = (map) => Object.entries(map).sort((a, b) => b[1] - a[1])[0] || null;
const count = (arr) => arr.reduce((m, k) => { if (k) m[k] = (m[k] || 0) + 1; return m; }, {});
const fold = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
const GENERIC = /^(sklep|restauracja|bar|pub|cafe|kawiarnia|apteka|stacja|przelew|platnosc|zakup|the|www|pizzeria|piekarnia|kebab|hotel|salon|studio|centrum|firma)$/;
// „BIEDRONKA NR 123 KRAKOW” → klucz „biedronka”, nazwa „Biedronka”
function payee(note) {
  const first = String(note || '').split(' · ')[0].trim();
  const brand = brandOf(first); if (brand) return { key: brand.toLowerCase(), name: brand };
  const w = fold(first).replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter((s) => s.length > 1 && !/^\d+$/.test(s));
  if (!w.length) return null;
  const key = GENERIC.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0];
  // nazwa z tych samych słów co klucz (bez numerów i jednoliterowych śmieci), z oryginalną pisownią
  const words = first.split(/\s+/).filter((s) => { const f = fold(s).replace(/[^a-z0-9&]+/g, ''); return f.length > 1 && !/^\d+$/.test(f); }).slice(0, key.split(' ').length).join(' ') || key;
  const name = words === words.toUpperCase() && words.length > 4 ? words.charAt(0) + words.slice(1).toLowerCase() : words;
  return { key, name };
}

// Dzień: co się działo (do mapy ciepła i podpowiedzi)
export function dayMap(y) {
  const idx = M.buildIndex(), habits = M.activeHabits(), ok = inY(y), t = today();
  const by = (kind, f) => { const m = {}; for (const r of db.list(kind)) if (ok(r.data.date)) f(m, r.data); return m; };
  const move = by('run', (m, d) => { (m[d.date] ||= { km: 0, min: 0 }).km += Number(d.km) || 0; m[d.date].min += (Number(d.sec) || 0) / 60; });
  for (const k of ['ride', 'act']) by(k, (m, d) => { const x = (move[d.date] ||= { km: 0, min: 0 }); x.min += (Number(d.sec) || 0) / 60; if (k === 'ride') x.km += Number(d.km) || 0; });
  const meals = by('meal', (m, d) => { (m[d.date] ||= []).push(d.name); });
  const lang = by('lang', (m, d) => { if (studied(d)) m[d.date] = Number(d.minutes) || 0; });
  const frames = by('frame', (m, d) => { m[d.date] = 1; });
  const magic = by('magic', (m, d) => { m[d.date] = (m[d.date] || 0) + (Number(d.minutes) || 0); });
  const geo = M.geoByDate();
  const spend = {}; for (const x of outsBetween(`${y}-01-01`, `${y}-12-31`)) spend[x.date] = (spend[x.date] || 0) + x.amount;
  const out = {};
  for (let d = `${y}-01-01`; d <= `${y}-12-31` && d <= t; d = addDays(d, 1)) {
    const hs = M.dayScore(d, idx, habits);
    const extras = [move[d], meals[d], lang[d] !== undefined, frames[d], magic[d], geo[d]].filter(Boolean).length;
    const score = hs.total ? 0.65 * hs.pct + 0.35 * Math.min(1, extras / 2) : Math.min(1, extras / 3);
    out[d] = { d, hs, move: move[d], meals: meals[d] || [], lang: lang[d], frame: !!frames[d], magic: magic[d], geo: geo[d] ? Math.round(geo[d]) : 0, spend: spend[d] || 0, score };
  }
  return out;
}

export function yearSummary(y) {
  const ok = inY(y), idx = M.buildIndex(), habits = M.activeHabits();
  const days = dayMap(y), list = Object.values(days);
  const from = `${y}-01-01`, to = `${y}-12-31` < today() ? `${y}-12-31` : today();
  const S = { y, days, nDays: list.length };
  // Nawyki
  S.activeDays = list.filter((x) => x.score > 0).length;
  S.perfect = list.filter((x) => x.hs.total && x.hs.done === x.hs.total).length;
  const daily = habits.filter((h) => !h.perWeek);
  const per = daily.map((h) => { const ds = list.map((x) => x.d).filter((d) => M.counts(h, d, idx)); const done = ds.filter((d) => M.isDone(h, M.habitValue(h, d, idx))).length; return { h, done, rate: ds.length ? done / ds.length : 0, n: ds.length, best: M.streaks(h, idx, from, to).best }; }).filter((x) => x.n >= 14);
  S.bestHabit = per.slice().sort((a, b) => b.rate - a.rate)[0] || null;
  S.topHabits = per.slice().sort((a, b) => b.rate - a.rate).slice(0, 4).map((x) => ({ name: x.h.name, v: x.rate }));
  S.streak = per.slice().sort((a, b) => b.best - a.best)[0] || null;
  // najlepszy miesiąc i dzień tygodnia (średni wynik dnia)
  const mAvg = [...Array(12)].map((_, i) => { const xs = list.filter((x) => Number(x.d.slice(5, 7)) === i + 1); return xs.length ? sum(xs.map((x) => x.score)) / xs.length : null; });
  S.monthAvg = mAvg;
  const bm = mAvg.map((v, i) => [i, v]).filter(([, v]) => v !== null).sort((a, b) => b[1] - a[1])[0];
  S.bestMonth = bm && bm[1] > 0 ? bm[0] : null;
  const wd = [...Array(7)].map((_, i) => { const xs = list.filter((x) => (new Date(`${x.d}T12:00:00`).getDay() + 6) % 7 === i); return xs.length ? sum(xs.map((x) => x.score)) / xs.length : 0; });
  S.bestWeekday = Math.max(...wd) > 0 ? wd.indexOf(Math.max(...wd)) : null;
  // Ruch
  const runs = db.list('run').filter((r) => ok(r.data.date)), rides = db.list('ride').filter((r) => ok(r.data.date)), acts = db.list('act').filter((r) => ok(r.data.date));
  S.runKm = sum(runs.map((r) => Number(r.data.km) || 0)); S.runs = runs.length;
  S.longestRun = Math.max(0, ...runs.map((r) => Number(r.data.km) || 0));
  S.rideKm = sum(rides.map((r) => Number(r.data.km) || 0)); S.rides = rides.length;
  S.actMin = sum(acts.map((r) => (Number(r.data.sec) || 0) / 60)); S.acts = acts.length;
  S.moveMin = sum([...runs, ...rides, ...acts].map((r) => (Number(r.data.sec) || 0) / 60));
  S.moveDays = new Set([...runs, ...rides, ...acts].map((r) => r.data.date)).size;
  const sk = {}; for (const r of acts) { const i = sportInfo(r.data); (sk[i.k] ||= { name: i.label, emoji: i.emo, n: 0 }).n++; }
  S.topSport = Object.values(sk).sort((a, b) => b.n - a.n)[0] || null;
  // Kuchnia
  const meals = db.list('meal').filter((r) => ok(r.data.date));
  S.meals = meals.length;
  const fav = top(count(meals.map((r) => (r.data.name || '').trim())));
  S.favMeal = fav && fav[1] > 1 ? { name: fav[0], n: fav[1] } : null;
  S.bestMeal = meals.filter((r) => Number(r.data.rating) >= 4.5).map((r) => r.data.name)[0] || null;
  // Język, magia, geo, migawki, zadania
  const lang = db.list('lang').filter((r) => ok(r.data.date));
  S.langMin = sum(lang.map((r) => Number(r.data.minutes) || 0)); S.langDays = lang.filter((r) => studied(r.data)).length;
  S.magicMin = sum(db.list('magic').filter((r) => ok(r.data.date)).map((r) => Number(r.data.minutes) || 0));
  const geo = M.geoByDate(); S.finds = Math.round(sum(Object.entries(geo).filter(([d]) => ok(d)).map(([, v]) => v)));
  S.frames = db.list('frame').filter((r) => ok(r.data.date)).length;
  S.tasks = db.list('task').filter((r) => r.data.done && ok(r.data.doneAt)).length;
  // Podróże
  const places = db.list('place').map((r) => ({ ...r.data, visits: [...(r.data.visits || [])].sort() }));
  const st = stayDays(); S.cities = places.filter((p) => st(p).some(ok)).length;
  const firstByCc = {}; for (const p of places) for (const v of p.visits) if (p.cc && (!firstByCc[p.cc] || v < firstByCc[p.cc])) firstByCc[p.cc] = v;
  S.newCountries = Object.entries(firstByCc).filter(([, d]) => ok(d)).map(([cc]) => cc);
  // Muzyka
  const mus = db.list('music').filter((r) => ok(r.data.date));
  S.plays = sum(mus.map((r) => Number(r.data.plays) || 0));
  const credits = creditMap(); const arts = {}; for (const r of mus) if (r.data.arts) for (const [a, n] of Object.entries(dayArts(r.data, credits))) arts[a] = (arts[a] || 0) + n;
  const ta = top(arts); S.topArtist = ta ? { name: ta[0], n: ta[1] } : null;
  // Finanse
  const outs = outsBetween(from, to);
  S.spend = sum(outs.map((x) => x.amount));
  S.spendFrom = outs.length ? outs.reduce((m, x) => (x.date < m ? x.date : m), outs[0].date) : null; // dane finansowe mogą zaczynać się w trakcie roku
  S.income = sum(db.list('tx').map((r) => ({ ...r.data, cat: canon(r.data.cat), amount: Number(r.data.amount) || 0 })).filter((x) => ok(x.date) && x.type === 'in' && !isSpecial(x.cat) && !isPayback(x)).map((x) => x.amount));
  const gs = {}; for (const x of outs) { const c = catInfo('out', x.cat); (gs[c.group] ||= { name: c.groupName, emoji: c.groupEmo, v: 0 }).v += x.amount; }
  S.topGroup = Object.values(gs).sort((a, b) => b.v - a.v)[0] || null;
  const pk = {}; for (const x of outs) { const p = payee(x.note); if (!p || x.amount <= 0) continue; (pk[p.key] ||= { name: p.name, n: 0, v: 0 }).n++; pk[p.key].v += x.amount; }
  S.topPayee = Object.values(pk).sort((a, b) => b.n - a.n)[0] || null;
  // Waga
  const body = db.list('body').filter((r) => ok(r.data.date) && Number(r.data.kg)).map((r) => r.data).sort((a, b) => a.date.localeCompare(b.date));
  S.weight = body.length >= 2 ? { from: Number(body[0].kg), to: Number(body[body.length - 1].kg) } : null;
  // Rozkład na miesiące i krótkie rankingi: wykresy na kaflach i w opowieści
  const months = (rows, val) => rows.reduce((m, r) => { const i = Number(String(r.data.date).slice(5, 7)) - 1; if (i >= 0) m[i] += val(r.data); return m; }, Array(12).fill(0));
  const num = (k) => (d) => Number(d[k]) || 0, one = () => 1;
  const rank = (map, n = 4) => Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, n).map(([name, v]) => ({ name, v }));
  S.by = {
    run: months(runs, num('km')), ride: months(rides, num('km')), move: months([...runs, ...rides, ...acts], (d) => (Number(d.sec) || 0) / 3600),
    meals: months(meals, one), lang: months(lang.filter((r) => studied(r.data)), one), magic: months(db.list('magic').filter((r) => ok(r.data.date)), (d) => (Number(d.minutes) || 0) / 60),
    geo: Object.entries(geo).filter(([d]) => ok(d)).reduce((m, [d, v]) => { m[Number(d.slice(5, 7)) - 1] += v; return m; }, Array(12).fill(0)),
    plays: months(mus, num('plays')), spend: months(outs.map((x) => ({ data: x })), num('amount')),
    perfect: months(list.filter((x) => x.hs.total && x.hs.done === x.hs.total).map((x) => ({ data: { date: x.d } })), one),
    tasks: months(db.list('task').filter((r) => r.data.done && ok(r.data.doneAt)).map((r) => ({ data: { date: String(r.data.doneAt).slice(0, 10) } })), one),
  };
  S.topMeals = rank(count(meals.map((r) => (r.data.name || '').trim())), 3);
  S.topArtists = rank(arts, 5);
  S.topGroups = Object.values(gs).filter((g) => g.v > 0).sort((a, b) => b.v - a.v).slice(0, 4).map((g) => ({ name: g.name, v: g.v }));
  S.weights = body.map((b) => Number(b.kg));
  S.topCities = places.map((p) => ({ name: p.name, v: st(p).filter(ok).length })).filter((p) => p.v).sort((a, b) => b.v - a.v).slice(0, 5);
  const frs = db.list('frame').filter((r) => ok(r.data.date) && r.data.path).sort((a, b) => a.data.date.localeCompare(b.data.date));
  S.framePaths = frs.length <= 9 ? frs.map((r) => r.data.path) : [...Array(9)].map((_, i) => frs[Math.round((i * (frs.length - 1)) / 8)].data.path);
  // Najpełniejszy dzień: najwięcej różnych rzeczy naraz, przy remisie więcej ruchu
  const rich = (x) => [x.move && x.move.min >= 1, x.meals.length, x.lang !== undefined, x.frame, x.magic, x.geo].filter(Boolean).length;
  const bd = list.slice().sort((a, b) => rich(b) - rich(a) || (b.move?.min || 0) - (a.move?.min || 0))[0];
  S.bestDay = bd && rich(bd) >= 3 ? bd : null;
  // To samo z zeszłego roku, do tego samego dnia (żeby porównanie było uczciwe w trakcie roku)
  const pOk = (d) => !!d && d >= `${y - 1}-01-01` && d <= `${y - 1}${to.slice(4)}`;
  const pSum = (kind, f) => sum(db.list(kind).filter((r) => pOk(r.data.date)).map((r) => f(r.data)));
  S.prev = { run: pSum('run', num('km')), ride: pSum('ride', num('km')), magic: pSum('magic', num('minutes')), plays: pSum('music', num('plays')), lang: pSum('lang', (d) => (studied(d) ? 1 : 0)), geo: Math.round(sum(Object.entries(geo).filter(([d]) => pOk(d)).map(([, v]) => v))) };
  return S;
}

// Lata, dla których jest cokolwiek
export function yearsWithData() {
  const ys = new Set();
  const add = (d) => { if (d) ys.add(Number(String(d).slice(0, 4))); };
  for (const k of ['day', 'run', 'ride', 'act', 'meal', 'lang', 'tx', 'frame', 'music', 'body', 'magic', 'geo', 'find']) for (const r of db.list(k)) add(r.data.date);
  for (const r of db.list('task')) if (r.data.done) add(r.data.doneAt);
  for (const r of db.list('place')) (r.data.visits || []).forEach(add);
  ys.add(Number(today().slice(0, 4)));
  return [...ys].filter((y) => y > 1990).sort();
}
