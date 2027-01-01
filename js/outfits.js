// Szafa: reguły dobierania zestawów. Bez ekranu i bez bazy, więc da się je sprawdzić testem.
// Rekordy: cloth { name, cat, type (TYPES), colors[], print (ma nadruk), warm 1-3, occ[], rain, photo, back (zdjęcie tyłu), state: 'ok'|'wash'|'off', price, added, todo }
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
  pool: 12, // ile najlepszych rzeczy z kategorii bierzemy do łączenia
};
export const CATS = ['top', 'layer', 'bottom', 'full', 'shoes', 'outer', 'extra'];
// Rodzaj rzeczy: [kategoria, elegancja od, do (1 dres, 5 garnitur), jak się nosi]. Pierwszy w kategorii jest domyślny, gdy rodzaju nie podano.
// closed = przez głowę, zakrywa to, co pod spodem; open = rozpinane, widać, co pod spodem
export const TYPES = {
  tee: ['top', 1, 3], long: ['top', 1, 3], polo: ['top', 2, 4], shirt: ['top', 2, 5],
  hoodie: ['layer', 1, 2, 'closed'], zip: ['layer', 1, 2, 'open'], sweater: ['layer', 2, 4, 'closed'], cardigan: ['layer', 2, 4, 'open'], blazer: ['layer', 3, 5, 'open'],
  jeans: ['bottom', 2, 3], chinos: ['bottom', 2, 4], joggers: ['bottom', 1, 1], cargo: ['bottom', 1, 2], dress: ['bottom', 4, 5], shorts: ['bottom', 1, 2],
  sneakers: ['shoes', 1, 3], sport: ['shoes', 1, 1], boots: ['shoes', 2, 3], formal: ['shoes', 3, 5], sandals: ['shoes', 1, 2],
  jacket: ['outer', 1, 3], parka: ['outer', 1, 3], rain: ['outer', 1, 2], coat: ['outer', 3, 5],
};
export const typesOf = (cat) => Object.keys(TYPES).filter((t) => TYPES[t][0] === cat);
export const typeOf = (x) => (Object.hasOwn(TYPES, x.type || '') && TYPES[x.type][0] === x.cat ? x.type : typesOf(x.cat)[0] || '');
export const OCCS = ['day', 'work', 'out', 'sport'];
// [kolor do pokazania, czy spokojny (pasuje do wszystkiego)]
export const COLORS = {
  black: ['#1d1d20', 1], white: ['#f7f7f5', 1], grey: ['#8f9297', 1], beige: ['#d6c3a1', 1], brown: ['#74502f', 1], navy: ['#1f2d4d', 1], denim: ['#54739b', 1],
  red: ['#cf2e2e', 0], burgundy: ['#6d1f33', 0], pink: ['#eb9dbb', 0], orange: ['#e67a2a', 0], yellow: ['#edc53f', 0], green: ['#2f8a4d', 0], olive: ['#6b6b3a', 1], blue: ['#2c62c9', 0], sky: ['#9cc7e8', 1], purple: ['#7a4fb0', 0],
  multi: ['conic-gradient(#cf2e2e, #edc53f, #2f8a4d, #2c62c9, #cf2e2e)', 0],
};

export const bandOf = (t) => (RULES.bands.find(([from]) => t >= from) || RULES.bands[2])[1]; // bez temperatury: umiarkowanie
// Rekord z konektora może mieć inny kształt, niż się spodziewamy; jeden taki nie może zepsuć Szafy ani Dziś
const arr = (v) => (Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : []);
export const clean = {
  cloth: (x) => ({ ...x, name: String(x.name ?? ''), cat: CATS.includes(x.cat) ? x.cat : '', type: Object.hasOwn(TYPES, x.type || '') && TYPES[x.type][0] === x.cat ? x.type : '', print: !!x.print, colors: arr(x.colors).filter((c) => Object.hasOwn(COLORS, c)).slice(0, 2), occ: arr(x.occ).filter((o) => OCCS.includes(o)), warm: [1, 2, 3].includes(Number(x.warm)) ? Number(x.warm) : 2, state: ['wash', 'off'].includes(x.state) ? x.state : 'ok', todo: !!x.todo || !CATS.includes(x.cat) }),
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

// ---------- Co z czym ----------
// Koszula nigdy nie idzie pod bluzę (hoodie, zip); pod sweter, kardigan i marynarkę tak. Rozpięta koszula leży na gładkim T-shircie.
const has = (items, ...t) => items.find((x) => t.includes(typeOf(x)));
const isCover = (x) => x.cat === 'layer' && TYPES[typeOf(x)][3] === 'closed';
const layered = (items) => {
  const tops = items.filter((x) => x.cat === 'top'), layers = items.filter((x) => x.cat === 'layer');
  if (layers.length > 1 || tops.length > 2) return false;
  if (has(items, 'hoodie', 'zip') && has(items, 'shirt', 'polo')) return false;
  return tops.length < 2 || (!layers.length && tops.filter((x) => typeOf(x) === 'shirt').length === 1 && !!has(tops, 'tee', 'long')); // dwie góry = rozpięta koszula na koszulce
};
// Elegancja: wszystkie rzeczy muszą mieć wspólny poziom, więc dresy nie spotkają koszuli ani trzewików
const sameLevel = (items) => { const t = items.map((x) => TYPES[typeOf(x)]).filter(Boolean); return !t.length || Math.max(...t.map((v) => v[1])) <= Math.min(...t.map((v) => v[2])); };
export const wearable = (items) => layered(items) && sameLevel(((h) => items.filter((x) => !h.includes(x)))(hidden(items)));
// Czego nie widać: koszulki pod bluzą albo swetrem (kołnierzyk koszuli i polo ze swetra wystaje)
export const hidden = (items) => (items.some(isCover) ? items.filter((x) => x.cat === 'top' && !['shirt', 'polo'].includes(typeOf(x))) : []);
export const isOpenShirt = (items) => !items.some((x) => x.cat === 'layer') && items.filter((x) => x.cat === 'top').length === 2;
// To, co robi zestaw: bluza albo sweter, rozpięta koszula, a bez nich góra lub sukienka
const face = (items) => items.find((x) => x.cat === 'layer') || (isOpenShirt(items) && has(items, 'shirt')) || items.find((x) => ['top', 'full'].includes(x.cat));

const FAMILY = { black: 'n', white: 'n', grey: 'n', navy: 'blue', denim: 'blue', sky: 'blue', blue: 'blue', brown: 'earth', beige: 'earth', olive: 'earth', red: 'red', burgundy: 'red', pink: 'red' };
const LIGHT = {}, fam = (k) => FAMILY[k] || k, light = (k) => (LIGHT[k] ??= ((c) => (0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2]) / 255)(hex(COLORS[k][0])));
// Ocena kolorów tego, co widać: spokojna baza, najwyżej jeden mocny kolor, jeden wzór albo nadruk, góra odcina się od dołu
export function colorScore(items) {
  const under = hidden(items), seen = under.length ? items.filter((x) => !under.includes(x)) : items, cols = seen.flatMap((x) => (x.colors || []).filter((k) => COLORS[k] && k !== 'multi'));
  const strong = new Set(cols.filter((k) => !COLORS[k][1]).map(fam)), groups = new Set(cols.map(fam)), patterns = seen.filter((x) => (x.colors || []).includes('multi')).length, prints = seen.filter((x) => x.print && !(x.colors || []).includes('multi')).length;
  let s = strong.size === 1 ? 0.6 : strong.size === 2 ? -3 : strong.size > 2 ? -7 : 0;
  if (patterns > 1) s -= 6;
  if (patterns && prints) s -= 4; else if (prints > 1) s -= 3;
  if (patterns && strong.size) s -= 2; // wzór chce spokojnego towarzystwa
  if (groups.size > 3) s -= 1.5 * (groups.size - 3);
  const up = face(seen), low = seen.find((x) => x.cat === 'bottom'), sh = seen.find((x) => x.cat === 'shoes'), a = up?.colors?.[0], b = low?.colors?.[0];
  if (a && b && COLORS[a] && COLORS[b] && a !== 'multi' && b !== 'multi') s += Math.abs(light(a) - light(b)) >= 0.15 ? 0.4 : a === b && a === 'black' ? 0 : -1; // prawie ten sam odcień wygląda na pomyłkę
  if (b === 'black' && sh?.colors?.[0] === 'brown') s -= 0.8;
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
// Trzon zestawu (to, co widać na górze, + dół albo sukienka + buty): po nim poznajemy „nie łącz” i powtórki
export const coreKey = (items) => { const id = (c) => items.find((x) => x.cat === c)?.id; return id('full') ? pairKey(id('full'), id('shoes') || '') : pairKey(face(items)?.id || '', id('bottom') || ''); };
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
    return s + hash(`${seed}:${date}:${x.id}`) * 1.2; // los tylko rozstrzyga między podobnie dobrymi
  };
  // rzecz, od której zaczynasz, wchodzi zawsze, także wbrew pogodzie i okazji
  const pool = (cat) => {
    if (first?.cat === cat) return [first];
    return live.filter((x) => x.cat === cat && fitsOcc(x, occ) && okTemp(x)).map((x) => [x, single(x)]).sort((a, b) => b[1] - a[1]).slice(0, RULES.pool).map(([x]) => x);
  };
  const P = Object.fromEntries(CATS.map((c) => [c, pool(c)]));
  const why = (cat) => { const all = live.filter((x) => x.cat === cat); return !all.length ? 'none' : !all.some((x) => fitsOcc(x, occ)) ? 'occ' : 'temp'; };

  // Góra zestawu: sama, pod czymś rozpinanym, zakryta bluzą lub swetrem albo pod rozpiętą koszulą
  const lone = { mild: 0, cool: 1.5, cold: 3 }[band] || 0, uppers = [], add = (items, minus = 0) => { if (layered(items) && (!first || !['top', 'layer', 'full'].includes(first.cat) || (items.includes(first) && !hidden(items).includes(first)))) uppers.push({ items, s: -minus }); };
  const nice = (items) => colorScore(items) + items.reduce((a, x) => a + single(x), 0) / items.length, two = (list, x) => [...list].sort((a, b) => nice([b, x]) - nice([a, x])).slice(0, 2);
  const tees = P.top.filter((x) => ['tee', 'long'].includes(typeOf(x))), under = live.filter((x) => x.cat === 'top' && ['tee', 'long'].includes(typeOf(x))).sort((a, b) => !!a.print - !!b.print || single(b) - single(a))[0]; // pod bluzę najlepiej zwykła koszulka, ładne zostają na widok
  for (const t of P.top) add([t], (t.warm || 2) === 3 ? 0 : (t.warm || 2) === 2 ? lone / 2 : lone);
  for (const f of P.full) add([f], lone / 2);
  for (const l of P.layer) {
    for (const f of P.full) add([f, l]);
    if (isCover(l)) { add(under ? [under, l] : [l]); if (typeOf(l) === 'sweater') for (const t of two(P.top.filter((x) => ['shirt', 'polo'].includes(typeOf(x))), l)) add([t, l]); } else for (const t of first?.cat === 'top' ? P.top : two(P.top.filter((x) => layered([x, l])), l)) add([t, l]);
  }
  if (band !== 'hot') for (const s of P.top.filter((x) => typeOf(x) === 'shirt')) for (const t of first === s || !first ? two(tees, s) : tees) add([t, s]);
  if (first && typeOf(first) === 'shirt' && first.cat === 'top' && band !== 'hot') for (const t of two(live.filter((x) => x.cat === 'top' && ['tee', 'long'].includes(typeOf(x)) && fitsOcc(x, occ)), first)) add([t, first]); // gdy zaczynasz od koszuli, koszulki nie ma w P
  uppers.sort((a, b) => nice(b.items) + b.s - nice(a.items) - a.s);
  const bases = [];
  for (const u of uppers.slice(0, 30)) if (u.items.some((x) => x.cat === 'full')) { if (first?.cat !== 'bottom') bases.push(u); } else for (const b of P.bottom) bases.push({ items: [...u.items, b], s: u.s });
  const missing = [];
  if (!bases.length) for (const c of first?.cat === 'full' ? ['full'] : ['top', 'bottom']) if (c === 'bottom' ? !P[c].length : !uppers.length) missing.push({ cat: c, why: why(c) });
  if (!P.shoes.length) missing.push({ cat: 'shoes', why: why('shoes') });
  if (missing.length) return { list: [], missing };

  const blocked = new Set(outfits.filter((o) => o.no).map((o) => coreKey(o.items.map((id) => clothes.find((x) => x.id === id)).filter(Boolean))));
  const liked = new Set(outfits.filter((o) => o.fav).map((o) => coreKey(o.items.map((id) => clothes.find((x) => x.id === id)).filter(Boolean))));
  const best = (items, list) => list.map((x) => [x, colorScore([...items, x]) + single(x)]).sort((a, b) => b[1] - a[1])[0]?.[0] || null;

  let out = [];
  const build = (strict) => {
    for (const base of bases) for (const shoes of P.shoes) {
      const items = [...base.items, shoes];
      if (strict && !wearable(items)) continue;
      const key = coreKey(items); if (blocked.has(key)) continue;
      const h = hidden(items), inside = items.filter((x) => !h.includes(x)), look = colorScore(items); // okrycie zdejmujesz w środku, więc liczy się mniej
      if (first?.cat === 'outer' || need.outer) { const o = best(items, P.outer.filter((x) => !strict || wearable([...items, x]))) || best(items, P.outer); if (o) items.push(o); }
      let score = look * 2 + Math.min(0, colorScore(items) - look) * 0.5 + base.s + inside.reduce((a, x) => a + single(x), 0) / inside.length * 2;
      if (liked.has(key)) score += 1.5;
      out.push({ items, score, key, look });
    }
  };
  build(true); if (!out.length) build(false); // z dresów i koszuli też coś złożymy, gdy nie ma nic innego
  out.sort((a, b) => b.score - a.score);
  // trzy różne propozycje: inna góra, którą widać, i inny dół, potem luźniej; ta sama bluza z inną koszulką pod spodem to dalej ten sam zestaw
  const list = [], take = (ok) => { for (const o of out) { if (list.length >= limit) return; if (!list.includes(o) && ok(o)) list.push(o); } };
  const low = (o) => o.items.find((x) => ['bottom', 'full'].includes(x.cat)), f = (o) => face(o.items), calm = (o) => o.look > -2.5;
  const differ = [(o) => list.every((l) => f(l) !== f(o) && low(l) !== low(o)), (o) => list.every((l) => f(l) !== f(o)), (o) => list.every((l) => l.key !== o.key)];
  for (const d of differ) take((o) => calm(o) && d(o)); // gryzące się kolory dopiero, gdy nic innego nie zostało
  for (const d of differ) take(d);
  for (const o of list) {
    const extra = best(o.items, P.extra); // dodatek tylko, gdy nie psuje kolorów
    if (extra && (first?.cat === 'extra' || colorScore([...o.items, extra]) >= colorScore(o.items))) o.items.push(extra);
    o.items.sort((a, b) => CATS.indexOf(a.cat) - CATS.indexOf(b.cat));
    o.why = [];
    if (isOpenShirt(o.items)) o.why.push('open');
    if (rain && o.items.some((x) => x.rain)) o.why.push('rain');
    if (liked.has(o.key)) o.why.push('liked');
    const old = o.items.find((x) => { const st = stats.get(x.id); return st && daysBetween(st.last, date) >= RULES.forgotten; });
    if (old) o.why.push('forgotten');
    const gap = ['layer', 'outer'].filter((c) => need[c] && !(c === 'layer' ? band === 'mild' || P.layer.length || isOpenShirt(o.items) || o.items.some((x) => x.warm === 3 && ['top', 'full'].includes(x.cat)) : o.items.some((x) => x.cat === c)));
    o.gap = gap; // brakuje np. ciepłej kurtki: zestaw pokazujemy, ale mówimy o tym
  }
  return { list, missing: [] };
}

// Zamienniki jednej rzeczy w zestawie, od najlepiej pasujących; rzeczy nie na tę pogodę na końcu
export function swaps({ clothes, items, cat, id = '', wears = [], date, occ = '', temp = 15, rain = false }) {
  const need = needs(bandOf(temp), rain), rest = items.filter((x) => (id ? x.id !== id : x.cat !== cat)), stats = wearStats(wears, date);
  return clothes.filter((x) => ready(x) && x.cat === cat && !items.some((i) => i.id === x.id)).map((x) => {
    const r = need[cat], cold = r && ((x.warm || 2) < r[0] || (x.warm || 2) > r[1]), st = stats.get(x.id);
    const recent = st && daysBetween(st.last, date) < (RULES.rest[cat] || 0);
    return { x, off: !!cold, bad: !wearable([...rest, x]), s: colorScore([...rest, x]) - (wearable([...rest, x]) ? 0 : 8) - (cold ? 10 : 0) - (fitsOcc(x, occ) ? 0 : 5) - (recent ? 3 : 0) + (rain && x.rain ? 2 : 0) };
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
  const pick = (list, rest, i) => { const fit2 = list.filter((x) => wearable([...rest, x])); return (fit2.length || list[0]?.cat === 'layer' ? fit2 : [...list]).map((x, k) => [x, colorScore([...rest, x]) - ((k + i) % list.length) * 0.05]).sort((a, b) => b[1] - a[1])[0]?.[0]; };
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
  const ok = (items) => colorScore(items) > -1.5 && wearable(items) && OCCS.some((o) => items.every((x) => fitsOcc(x, o)));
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
// Nadruk: jeden kolor przeważa, ale na co najmniej 2% rzeczy są wyraźne, nasycone barwy z innej grupy
export function hasPrint(px) {
  const main = mainColors(px); if (main.includes('multi')) return false;
  const own = new Set(main.map(fam)); let n = 0, all = 0;
  for (let i = 0; i < px.length; i += 4 * Math.max(1, Math.round(px.length / 4 / 6007))) { if (px[i + 3] < 128) continue; all++; const [, s, v] = hsv([px[i], px[i + 1], px[i + 2]]); if (s > 0.45 && v > 0.45 && !own.has(fam(colorName([px[i], px[i + 1], px[i + 2]])))) n++; }
  return n / all >= 0.02;
}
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
