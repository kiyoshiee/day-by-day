// Szafa: reguły dobierania zestawów. Bez ekranu i bez bazy, więc da się je sprawdzić testem.
// Rekordy: cloth { name, cat, colors[], warm 1-3, occ[], rain, photo, back (zdjęcie tyłu), state: 'ok'|'wash'|'off', price, added, todo }
//          outfit { items[], occ, fav, no (nie łącz), by: 'me'|'claude', note }, wear:<data> { date, items[], occ }
//          inspo { photo, link, note, need: [{ cat, color }], by }, pack:now { days, temp, rain, occ, items[], done[] }

// Ile Szafy widać: 0 nic, 1 katalog ubrań, 2 + zestawy, 3 + wnioski, 4 + inspiracje, 5 + pranie, pakowanie i strój na wydarzenie. Kolejny etap = zmiana tej liczby.
const LIVE = 0;
const local = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const STAGE = local ? Number(localStorage.getItem('dpd.szafa') ?? 5) : LIVE;

// Wszystko, co można stroić po pierwszych tygodniach noszenia
export const RULES = {
  bands: [[24, 'hot'], [17, 'warm'], [10, 'mild'], [3, 'cool'], [-99, 'cold']], // temperatura odczuwana w dzień od…
  rainMm: 1, // od tylu mm szukamy rzeczy na deszcz
  rest: { top: 4, full: 4, layer: 2, bottom: 2, shoes: 0, outer: 0, extra: 0 }, // ile dni rzecz odpoczywa po noszeniu
  forgotten: 60, // po tylu dniach bez noszenia rzecz jest „zapomniana”
  insightsFrom: 30, // od tylu zapisanych dni pokazujemy wnioski o noszeniu
  show: 3, // ile propozycji naraz
  wash: { top: 1, full: 1, layer: 5, bottom: 4 }, // po ilu założeniach rzecz trafia na listę do prania (buty i okrycia nie trafiają)
  washLook: 14, // rzecz bez zapisanego prania: patrzymy tylko na tyle ostatnich dni
  pack: { bottom: 3, layer: 4, shoes: 4 }, // w podróży jeden dół na 3 dni, jedna warstwa na 4, druga para butów od 4 dni
  pool: 16, // ile najlepszych rzeczy z kategorii bierzemy do łączenia
};
export const CATS = ['top', 'layer', 'bottom', 'full', 'shoes', 'outer', 'extra'];
export const OCCS = ['day', 'work', 'out', 'sport'];
// [kolor do pokazania, czy spokojny (pasuje do wszystkiego)]
export const COLORS = {
  black: ['#1d1d20', 1], white: ['#f7f7f5', 1], grey: ['#8f9297', 1], beige: ['#d6c3a1', 1], brown: ['#74502f', 1], navy: ['#1f2d4d', 1], denim: ['#54739b', 1],
  red: ['#cf2e2e', 0], burgundy: ['#6d1f33', 0], pink: ['#eb9dbb', 0], orange: ['#e67a2a', 0], yellow: ['#edc53f', 0], green: ['#2f8a4d', 0], olive: ['#6b6b3a', 0], blue: ['#2c62c9', 0], sky: ['#9cc7e8', 0], purple: ['#7a4fb0', 0],
  multi: ['conic-gradient(#cf2e2e, #edc53f, #2f8a4d, #2c62c9, #cf2e2e)', 0],
};

export const bandOf = (t) => (RULES.bands.find(([from]) => t >= from) || RULES.bands[2])[1]; // bez temperatury: umiarkowanie
// Rekord z konektora może mieć inny kształt, niż się spodziewamy; jeden taki nie może zepsuć Szafy ani Dziś
const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []);
export const clean = {
  cloth: (x) => ({ ...x, name: String(x.name ?? ''), cat: CATS.includes(x.cat) ? x.cat : '', colors: arr(x.colors).filter((c) => Object.hasOwn(COLORS, c)).slice(0, 2), occ: arr(x.occ).filter((o) => OCCS.includes(o)), warm: [1, 2, 3].includes(Number(x.warm)) ? Number(x.warm) : 2, state: ['wash', 'off'].includes(x.state) ? x.state : 'ok', todo: !!x.todo || !CATS.includes(x.cat) }),
  outfit: (x) => ({ ...x, items: [...new Set(arr(x.items))] }),
  wear: (x) => ({ ...x, items: [...new Set(arr(x.items))] }),
  pack: (x) => ({ ...x, days: Math.min(14, Math.max(1, Math.round(Number(x.days)) || 1)), items: [...new Set(arr(x.items))], done: arr(x.done) }),
  inspo: (x) => ({ ...x, need: (Array.isArray(x.need) ? x.need : []).filter((n) => CATS.includes(n?.cat) && Object.hasOwn(COLORS, n.color)) }),
};
export const feels = (max, min) => (min === null || min === undefined ? max : (2 * max + min) / 3); // dzień liczy się bardziej niż noc

// Czego wymaga pogoda: dozwolone ciepło rzeczy [od, do] w kategorii; brak wpisu = tej warstwy nie zakładamy
const NEED = {
  hot: { top: [1, 1], full: [1, 1], bottom: [1, 2], shoes: [1, 2] },
  warm: { top: [1, 2], full: [1, 2], bottom: [1, 2], shoes: [1, 2] },
  mild: { top: [1, 3], full: [1, 3], bottom: [2, 3], shoes: [1, 3], layer: [1, 2] },
  cool: { top: [1, 3], full: [2, 3], bottom: [2, 3], shoes: [2, 3], layer: [1, 3], outer: [2, 3] },
  cold: { top: [1, 3], full: [2, 3], bottom: [2, 3], shoes: [2, 3], layer: [2, 3], outer: [3, 3] },
};
export function needs(band, rain) {
  const n = { ...NEED[band] };
  if (rain && !n.outer) n.outer = band === 'mild' ? [1, 2] : [1, 1];
  return n;
}

// Kolory zestawu: najwyżej trzy, w tym jeden mocny; drugi wzór albo drugi mocny kolor obniża ocenę
export function colorScore(items) {
  const all = new Set(items.flatMap((x) => x.colors || [])), strong = [...all].filter((c) => COLORS[c] && !COLORS[c][1]);
  const patterns = items.filter((x) => (x.colors || []).includes('multi')).length;
  let s = 0;
  if (strong.length === 1) s += 0.1;
  if (strong.length === 2) s -= 3;
  if (strong.length > 2) s -= 7;
  if (patterns > 1) s -= 6;
  if (all.size > 3) s -= 2 * (all.size - 3);
  return s;
}

const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);
// Ostatnie założenie i liczba założeń każdej rzeczy (do dnia `date` włącznie)
export function wearStats(wears, date) {
  const m = new Map();
  for (const w of wears) {
    if (!w.date || w.date > date) continue;
    for (const id of new Set(w.items || [])) { const o = m.get(id) || { n: 0, last: '' }; o.n++; if (w.date > o.last) o.last = w.date; m.set(id, o); }
  }
  return m;
}
const pairKey = (a, b) => [a, b].sort().join('|');
// Trzon zestawu (góra + dół albo sukienka + buty): po nim poznajemy „nie łącz” i powtórki
export const coreKey = (items) => { const id = (c) => items.find((x) => x.cat === c)?.id; return id('full') ? pairKey(id('full'), id('shoes') || '') : pairKey(id('top') || '', id('bottom') || ''); };
// Stały „los” z tekstu: te same dane i to samo `seed` dają te same propozycje
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; };

const ready = (x) => !x.todo && (x.state || 'ok') === 'ok' && CATS.includes(x.cat);
const fitsOcc = (x, occ) => !occ || !(x.occ || []).length || x.occ.includes(occ);

/**
 * Propozycje zestawów.
 * { clothes, outfits, wears, date, occ, temp, rain, start (id rzeczy, od której zaczynamy), seed, limit }
 * → { list: [{ items, score, why[] }], missing: [{ cat, why: 'none'|'occ'|'temp' }] }
 */
export function suggest({ clothes, outfits = [], wears = [], date, occ = '', temp = 15, rain = false, start = '', seed = 0, limit = RULES.show }) {
  const band = bandOf(temp), need = needs(band, rain), stats = wearStats(wears, date);
  const live = clothes.filter(ready), first = live.find((x) => x.id === start) || null;
  const okTemp = (x) => { const r = need[x.cat]; return !!r && (x.warm || 2) >= r[0] && (x.warm || 2) <= r[1]; };
  const memo = new Map(), single = (x) => { if (!memo.has(x.id)) memo.set(x.id, rate(x)); return memo.get(x.id); };
  const rate = (x) => {
    const st = stats.get(x.id), rest = RULES.rest[x.cat] || 0, ago = st ? daysBetween(st.last, date) : null;
    let s = 0;
    if (ago !== null && ago < rest) s -= 6 * (1 - ago / rest);
    if (ago === null || ago >= RULES.forgotten) s += 1;
    if (rain && ['shoes', 'outer'].includes(x.cat)) s += x.rain ? 3 : -2;
    if (occ && (x.occ || []).length === 1 && x.occ[0] === occ) s += 1;
    return s + hash(`${seed}:${date}:${x.id}`) * 3;
  };
  // rzecz, od której zaczynasz, wchodzi zawsze, także wbrew pogodzie i okazji
  const pool = (cat) => {
    if (first?.cat === cat) return [first];
    return live.filter((x) => x.cat === cat && fitsOcc(x, occ) && okTemp(x)).map((x) => [x, single(x)]).sort((a, b) => b[1] - a[1]).slice(0, RULES.pool).map(([x]) => x);
  };
  const P = Object.fromEntries(CATS.map((c) => [c, pool(c)]));
  const why = (cat) => { const all = live.filter((x) => x.cat === cat); return !all.length ? 'none' : !all.some((x) => fitsOcc(x, occ)) ? 'occ' : 'temp'; };

  const bases = [];
  if (!['top', 'bottom'].includes(first?.cat)) for (const f of P.full) bases.push([f]);
  if (first?.cat !== 'full') for (const t of P.top) for (const b of P.bottom) bases.push([t, b]);
  const missing = [];
  if (!bases.length) for (const c of first?.cat === 'full' ? ['full'] : ['top', 'bottom']) if (!P[c].length) missing.push({ cat: c, why: why(c) });
  if (!P.shoes.length) missing.push({ cat: 'shoes', why: why('shoes') });
  if (missing.length) return { list: [], missing };

  const blocked = new Set(outfits.filter((o) => o.no).map((o) => coreKey(o.items.map((id) => clothes.find((x) => x.id === id)).filter(Boolean))));
  const liked = new Set(outfits.filter((o) => o.fav).map((o) => coreKey(o.items.map((id) => clothes.find((x) => x.id === id)).filter(Boolean))));
  const best = (items, list) => list.map((x) => [x, colorScore([...items, x]) + single(x)]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  const out = [];
  for (const base of bases) for (const shoes of P.shoes) {
    const items = [...base, shoes], key = coreKey(items);
    if (blocked.has(key)) continue;
    const thick = base.some((x) => (x.warm || 2) === 3 && x.cat !== 'bottom'); // gruby sweter zastępuje warstwę
    if (first?.cat === 'layer' || (need.layer && !thick)) { const l = best(items, P.layer); if (l) items.push(l); }
    if (first?.cat === 'outer' || need.outer) { const o = best(items, P.outer); if (o) items.push(o); }
    let score = colorScore(items) * 1.5 + items.reduce((a, x) => a + single(x), 0) / items.length * 2;
    if (liked.has(key)) score += 1.5;
    out.push({ items, score, key });
  }
  out.sort((a, b) => b.score - a.score);
  // trzy różne propozycje: najpierw bez powtórzonej góry i dołu, potem luźniej
  const list = [], take = (ok) => { for (const o of out) { if (list.length >= limit) return; if (!list.includes(o) && ok(o)) list.push(o); } };
  const shared = (a, b) => a.items.filter((x) => ['top', 'bottom', 'full'].includes(x.cat) && b.items.includes(x)).length;
  const top = (o) => o.items.find((x) => ['top', 'full'].includes(x.cat));
  const calm = (o) => colorScore(o.items) > -3, differ = [(o) => list.every((l) => shared(l, o) === 0), (o) => list.every((l) => top(l) !== top(o)), (o) => list.every((l) => shared(l, o) <= 1 && l.key !== o.key), (o) => list.every((l) => l.key !== o.key)];
  for (const d of differ) take((o) => calm(o) && d(o)); // gryzące się kolory dopiero, gdy nic innego nie zostało
  for (const d of differ) take(d);
  for (const o of list) {
    const extra = best(o.items, P.extra); // dodatek tylko, gdy nie psuje kolorów
    if (extra && (first?.cat === 'extra' || colorScore([...o.items, extra]) >= colorScore(o.items))) o.items.push(extra);
    o.items.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat));
    o.why = [];
    if (rain && o.items.some((x) => x.rain)) o.why.push('rain');
    if (liked.has(o.key)) o.why.push('liked');
    const old = o.items.find((x) => { const st = stats.get(x.id); return st && daysBetween(st.last, date) >= RULES.forgotten; });
    if (old) o.why.push('forgotten');
    const gap = ['layer', 'outer'].filter((c) => need[c] && !o.items.some((x) => x.cat === c) && !(c === 'layer' && o.items.some((x) => x.warm === 3 && ['top', 'full'].includes(x.cat))));
    o.gap = gap; // brakuje np. ciepłej kurtki: zestaw pokazujemy, ale mówimy o tym
  }
  return { list, missing: [] };
}

// Zamienniki jednej rzeczy w zestawie, od najlepiej pasujących; rzeczy nie na tę pogodę na końcu
export function swaps({ clothes, items, cat, wears = [], date, occ = '', temp = 15, rain = false }) {
  const need = needs(bandOf(temp), rain), rest = items.filter((x) => x.cat !== cat), stats = wearStats(wears, date);
  return clothes.filter((x) => ready(x) && x.cat === cat && !items.some((i) => i.id === x.id)).map((x) => {
    const r = need[cat], cold = r && ((x.warm || 2) < r[0] || (x.warm || 2) > r[1]), st = stats.get(x.id);
    const recent = st && daysBetween(st.last, date) < (RULES.rest[cat] || 0);
    return { x, off: !!cold, s: colorScore([...rest, x]) - (cold ? 10 : 0) - (fitsOcc(x, occ) ? 0 : 5) - (recent ? 3 : 0) + (rain && x.rain ? 2 : 0) };
  }).sort((a, b) => b.s - a.s);
}

// ---------- Pranie ----------
// Rzeczy, które od ostatniego prania były na sobie co najmniej tyle razy, ile mówi RULES.wash
export function laundry(clothes, wears, date) {
  return clothes.filter((x) => ready(x) && RULES.wash[x.cat]).map((x) => {
    const from = x.washed || new Date(Date.parse(`${date}T12:00:00Z`) - RULES.washLook * 864e5).toISOString().slice(0, 10);
    return { x, n: new Set(wears.filter((w) => w.date > from && w.date <= date && (w.items || []).includes(x.id)).map((w) => w.date)).size };
  }).filter((r) => r.n >= RULES.wash[r.x.cat]).sort((a, b) => CATS.indexOf(a.x.cat) - CATS.indexOf(b.x.cat) || b.n - a.n);
}

// ---------- Pakowanie ----------
/**
 * Co zabrać na `days` dni: góra na każdy dzień, reszta rzadziej, wszystko w kolorach, które się łączą.
 * → { items: [rzeczy], plan: [[rzeczy dnia]], missing: [{ cat, need, have }] }
 */
export function pack({ clothes, wears = [], date, days, occ = '', temp = 15, rain = false }) {
  const need = needs(bandOf(temp), rain), stats = wearStats(wears, date), live = clothes.filter((x) => ready(x.state === 'wash' ? { ...x, state: 'ok' } : x)); // pranie zdąży wrócić, ale czyste wygrywa
  const ok = (x) => { const r = need[x.cat]; return !!r && (x.warm || 2) >= r[0] && (x.warm || 2) <= r[1] && fitsOcc(x, occ); };
  const of = (...cats) => live.filter((x) => cats.includes(x.cat) && ok(x));
  const calm = (x) => colorScore([x]) - ((x.colors || []).some((c) => COLORS[c] && !COLORS[c][1]) ? 1 : 0); // spokojne kolory łączą się z większą liczbą rzeczy
  const fit = (x, rest) => (rest.length ? rest.reduce((s, r) => s + colorScore([x, r]), 0) / rest.length : 0) + calm(x) - (x.state === 'wash' ? 4 : 0) + (rain && x.rain ? 2 : 0) + Math.min(5, stats.get(x.id)?.n || 0) * 0.1; // lubiane rzeczy wygrywają remisy
  const take = (list, n, rest) => { const out = [], left = [...list]; while (out.length < n && left.length) { left.sort((a, b) => fit(b, rest) - fit(a, rest) || (a.id < b.id ? -1 : 1)); out.push(left.shift()); } return out; };
  const missing = [], want = (cat, list, n, rest) => { const got = take(list, n, rest); if (got.length < n) missing.push({ cat, need: n, have: got.length }); return got; };

  const bottoms = take(of('bottom'), Math.ceil(days / RULES.pack.bottom), of('top'));
  // bez dołów zostają sukienki; kto ma same góry, temu brakuje tylko dołu
  const pool = bottoms.length ? of('top', 'full') : of('full'), bases = pool.length || bottoms.length ? want(bottoms.length ? 'top' : 'full', pool, days, bottoms) : [];
  if (!pool.length && !bottoms.length && !of('top').length) missing.push({ cat: 'top', need: days, have: 0 });
  const nBottom = Math.ceil(bases.filter((x) => x.cat === 'top').length / RULES.pack.bottom); bottoms.length = Math.min(bottoms.length, nBottom);
  if (bottoms.length < nBottom || (!bottoms.length && !bases.length)) missing.push({ cat: 'bottom', need: Math.max(1, nBottom), have: bottoms.length });
  const shoes = want('shoes', of('shoes'), days >= RULES.pack.shoes ? 2 : 1, [...bases, ...bottoms]);
  const layers = need.layer ? want('layer', of('layer'), Math.ceil(days / RULES.pack.layer), [...bases, ...bottoms]) : [];
  const outer = need.outer ? want('outer', of('outer'), 1, [...bases, ...bottoms]) : [];
  const pick = (list, rest, i) => [...list].map((x, k) => [x, colorScore([...rest, x]) - ((k + i) % list.length) * 0.05]).sort((a, b) => b[1] - a[1])[0]?.[0];
  const plan = bases.map((b, i) => { const day = [b]; for (const l of [b.cat === 'full' ? [] : bottoms, shoes, layers, outer]) { const x = pick(l, day, i); if (x) day.push(x); } return day.sort((a, c) => CATS.indexOf(a.cat) - CATS.indexOf(c.cat)); });
  const used = new Set(plan.flat()); // niczego, co nie wejdzie w żaden dzień, nie bierzemy
  return { items: [...bases, ...bottoms, ...layers, ...shoes, ...outer].filter((x) => used.has(x)).sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat)), plan, missing };
}

// Okazja odgadnięta z nazwy wydarzenia; gdy nie wiadomo, każda
const word = (w) => new RegExp(`(^|[^\\p{L}])(${w})`, 'iu'); // od początku słowa: „zabieg” to nie „bieg”; bez (?<!…), bo Safari przed 16.4 tego nie zna i nie ruszyłaby cała aplikacja
const GUESS = [['sport', word('trening|bieg|siłown|mecz|basen|fitness|jog[ai]|półmaraton|run(?!\\p{L})|gym|workout|match')], ['work', word('spotkani|klient|rozmow|konferenc|szkoleni|prezentac|prac[aąyę](?!\\p{L})|biur|meeting|client|interview|conference|office')], ['out', word('urodzin|imprez|kolacj|koncert|teatr|kin[oa](?!\\p{L})|wesel|randk|party|birthday|dinner|concert|wedding|date night')]];
export const guessOcc = (title) => GUESS.find(([, re]) => re.test(title || ''))?.[0] || '';

// ---------- Wnioski ----------
const combos = (list) => {
  const by = (c) => list.filter((x) => x.cat === c), shoes = by('shoes'); let n = 0;
  const ok = (items) => colorScore(items) >= 0 && OCCS.some((o) => items.every((x) => fitsOcc(x, o)));
  for (const s of shoes) { for (const f of by('full')) if (ok([f, s])) n++; for (const t of by('top')) for (const b of by('bottom')) if (ok([t, b, s])) n++; }
  return n;
};
// Ile nowych pasujących zestawów da jedna spokojna rzecz więcej w danej kategorii
export function whatToBuy(clothes) {
  const live = clothes.filter((x) => !x.todo && x.state !== 'off'), now = combos(live);
  const gain = ['top', 'bottom', 'shoes'].map((cat) => ({ cat, have: live.filter((x) => x.cat === cat).length, plus: combos([...live, { id: '?', cat, colors: ['grey'], warm: 2, occ: [] }]) - now })).sort((a, b) => b.plus - a.plus);
  return { now, gain };
}
export function insights(clothes, wears, date) {
  const stats = wearStats(wears, date), live = clothes.filter((x) => !x.todo && x.state !== 'off');
  const rows = live.map((x) => { const st = stats.get(x.id); return { x, n: st?.n || 0, last: st?.last || '', idle: daysBetween(st?.last || x.added || date, date), per: Number(x.price) > 0 && st?.n ? Number(x.price) / st.n : null }; });
  return {
    days: new Set(wears.filter((w) => w.date <= date && (w.items || []).length).map((w) => w.date)).size,
    most: rows.filter((r) => r.n).sort((a, b) => b.n - a.n || b.last.localeCompare(a.last)),
    idle: rows.filter((r) => r.idle >= RULES.forgotten).sort((a, b) => b.idle - a.idle),
    cost: rows.filter((r) => r.per !== null).sort((a, b) => b.per - a.per),
    cats: CATS.map((cat) => ({ cat, n: live.filter((x) => x.cat === cat).length })).filter((c) => c.n),
  };
}

// ---------- Inspiracje ----------
// Kolory „prawie takie same”, gdy nie ma dokładnie tego z inspiracji
const NEAR = [['black', 'navy', 'grey'], ['white', 'beige', 'grey'], ['navy', 'denim', 'blue'], ['brown', 'beige'], ['red', 'burgundy'], ['green', 'olive'], ['sky', 'denim', 'blue'], ['pink', 'purple', 'burgundy'], ['orange', 'yellow', 'brown']];
// Odtwarza inspirację z własnych rzeczy: [{ need, x (rzecz albo null), exact }]
export function recreate(need, clothes) {
  const used = new Set();
  return need.map((n) => {
    const own = clothes.filter((x) => ready(x) && x.cat === n.cat && !used.has(x.id));
    const exact = own.find((x) => (x.colors || [])[0] === n.color) || own.find((x) => (x.colors || []).includes(n.color));
    const near = exact || own.find((x) => NEAR.some((g) => g.includes(n.color) && (x.colors || []).some((c) => g.includes(c))));
    if (near) used.add(near.id);
    return { need: n, x: near || null, exact: !!exact };
  });
}

// ---------- Kolor ze zdjęcia ----------
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function hsv([r, g, b]) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  const h = !d ? 0 : mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, mx ? d / mx : 0, mx / 255];
}
const SWATCH = Object.entries(COLORS).filter(([k]) => !['multi', 'black', 'white'].includes(k)).map(([k, [c]]) => [k, hsv(hex(c))]);
export function colorName(rgb) {
  const [h, s, v] = hsv(rgb);
  if (v < 0.2) return 'black';
  if (s < 0.1 || (s < 0.16 && v < 0.7)) return v > 0.85 ? 'white' : v < 0.28 ? 'black' : 'grey';
  let best = 'grey', bd = Infinity;
  for (const [k, [h2, s2, v2]] of SWATCH) {
    const dh = Math.min(Math.abs(h - h2), 360 - Math.abs(h - h2)) / 180;
    const d = (dh * 3 * Math.min(1, s * 2)) ** 2 + (s - s2) ** 2 + (v - v2) ** 2;
    if (d < bd) { bd = d; best = k; }
  }
  return best;
}
// Cień i połysk zmieniają odcień, nie kolor: granat z czarnym cieniem to dalej granat, a brązowa skóra to nie wzór
const SHADE = { navy: 'blue', denim: 'blue', sky: 'blue', blue: 'blue', brown: 'brown', beige: 'brown', olive: 'brown', orange: 'brown', red: 'red', burgundy: 'red', pink: 'red' };
const NEUTRAL = ['black', 'white', 'grey'];
// Piksele RGBA → najwyżej dwa główne kolory (drugi tylko, gdy zajmuje co najmniej jedną czwartą); trzy różne grupy barw, z których żadna nie przeważa = wzór
export function mainColors(px) {
  const g = {}, step = 4 * Math.max(1, Math.round(px.length / 4 / 6007)); let all = 0; // ok. 6 tys. próbek wystarcza
  for (let i = 0; i < px.length; i += step) {
    if (px[i + 3] < 128) continue;
    const c = colorName([px[i], px[i + 1], px[i + 2]]), f = SHADE[c] || c, x = (g[f] ||= { f, k: 0, r: 0, g: 0, b: 0 });
    x.k++; x.r += px[i]; x.g += px[i + 1]; x.b += px[i + 2]; all++;
  }
  const top = Object.values(g).sort((a, b) => b.k - a.k), tone = (l) => l.reduce((n, x) => n + x.k, 0) / all >= 0.12;
  if (top[0]?.k < all / 2 && top.filter((x) => !NEUTRAL.includes(x.f) && tone([x])).length + tone(top.filter((x) => NEUTRAL.includes(x.f))) >= 3) return ['multi'];
  // nazwa z uśrednionego koloru grupy, więc światło i cień się znoszą
  return [...new Set(top.filter((x, i) => i === 0 || (i === 1 && x.k / all >= 0.25)).map((x) => colorName([x.r / x.k, x.g / x.k, x.b / x.k])))];
}
