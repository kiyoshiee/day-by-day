// Szafa: wiedza o ubiorze, z której korzysta dobieranie zestawów (js/outfits.js). Same tabele i ocena, bez ekranu i bazy.
// Skąd: poradniki stylu męskiego (m.in. FashionBeans, Real Men Real Style, Ape to Gentleman, Gentleman's Gazette, Mr Vintage) i damskiego (m.in. Vogue India, InStyle,
// Charles & Keith, The Skirt Edit, poradniki polskie), badanie PLOS ONE 2014 o dobieraniu kolorów, tabele ciepła ubrań (clo) i uwagi właściciela.
// Punkty i progi w stopniach to nasze przełożenie tych rad, nie liczby ze źródeł.

// Garderoba z ustawień: 'm' męska, 'w' damska, 'all' wszystko. Zmienia listę rodzajów i te kilka zasad, w których porady naprawdę się różnią.
let MODE = 'all';
export const setWardrobe = (m) => { MODE = ['m', 'w'].includes(m) ? m : 'all'; };
export const shirtAlone = () => MODE === 'w'; // koszula bez niczego pod spodem: tylko w damskiej

// Rodzaj rzeczy: kategoria, elegancja (1 dres, 5 garnitur), ciepło w clo dla lekkiej / średniej / ciepłej, po ilu założeniach prać, sposób noszenia
// closed = przez głowę, zakrywa to, co pod spodem; open = rozpinane. only = tylko w garderobie damskiej (i „wszystko”). Pierwszy w kategorii jest domyślny, gdy rodzaju nie podano.
const T = (cat, f, clo, o = {}) => ({ cat, f, clo, ...o }), W1 = { only: 'w' };
export const TYPES = {
  tee: T('top', 1.5, [0.08, 0.09, 0.12], { wash: 1 }), long: T('top', 1.5, [0.12, 0.16, 0.2], { wash: 1 }), tank: T('top', 1, [0.05, 0.07, 0.1], { wash: 1 }), under: T('top', 1, [0.06, 0.09, 0.16], { wash: 1 }),
  tneck: T('top', 2.5, [0.16, 0.24, 0.3], { wash: 2 }), polo: T('top', 2.5, [0.12, 0.17, 0.22], { wash: 1 }), shirt: T('top', 2.5, [0.2, 0.25, 0.32], { wash: 3 }), dshirt: T('top', 4, [0.2, 0.25, 0.3], { wash: 3 }),
  blouse: T('top', 3, [0.12, 0.15, 0.2], { wash: 2, ...W1 }), crop: T('top', 1.5, [0.05, 0.08, 0.15], { wash: 1, ...W1 }), tunic: T('top', 2, [0.15, 0.2, 0.28], { wash: 2, ...W1 }),
  hoodie: T('layer', 1.5, [0.28, 0.34, 0.39], { wash: 4, wear: 'closed' }), zip: T('layer', 1, [0.28, 0.34, 0.39], { wash: 4, wear: 'open' }), sweater: T('layer', 3, [0.2, 0.28, 0.36], { wash: 5, wear: 'closed' }),
  cardigan: T('layer', 3, [0.2, 0.28, 0.36], { wash: 5, wear: 'open' }), blazer: T('layer', 4, [0.25, 0.35, 0.42], { wash: 0, wear: 'open' }), over: T('layer', 2, [0.25, 0.3, 0.36], { wash: 5, wear: 'open' }),
  fleece: T('layer', 1, [0.28, 0.35, 0.42], { wash: 5, wear: 'open' }), vest: T('layer', 2, [0.12, 0.2, 0.28], { wash: 0, wear: 'open' }), waist: T('layer', 4, [0.1, 0.13, 0.17], { wash: 0, wear: 'open' }),
  jeans: T('bottom', 2, [0.15, 0.24, 0.28], { wash: 5 }), chinos: T('bottom', 3, [0.15, 0.22, 0.28], { wash: 4 }), dress: T('bottom', 4, [0.15, 0.22, 0.28], { wash: 4 }), wide: T('bottom', 2.5, [0.15, 0.22, 0.28], { wash: 4 }),
  joggers: T('bottom', 1, [0.15, 0.24, 0.3], { wash: 3 }), cargo: T('bottom', 1.5, [0.15, 0.24, 0.28], { wash: 4 }), leggings: T('bottom', 1, [0.12, 0.18, 0.26], { wash: 2 }), shorts: T('bottom', 1, [0.06, 0.08, 0.11], { wash: 3 }),
  mini: T('bottom', 2.5, [0.08, 0.12, 0.18], { wash: 4, ...W1 }), midi: T('bottom', 3, [0.14, 0.18, 0.25], { wash: 4, ...W1 }), maxi: T('bottom', 2.5, [0.18, 0.23, 0.3], { wash: 4, ...W1 }),
  dmidi: T('full', 3, [0.2, 0.33, 0.47], W1), dmini: T('full', 2.5, [0.15, 0.27, 0.38], W1), dmaxi: T('full', 3, [0.25, 0.38, 0.5], W1), jump: T('full', 3, [0.25, 0.4, 0.5], W1), gown: T('full', 5, [0.2, 0.3, 0.4], W1),
  sneakers: T('shoes', 2, [0.02, 0.04, 0.1]), sport: T('shoes', 1, [0.02, 0.04, 0.06]), boots: T('shoes', 3, [0.04, 0.06, 0.1]), chelsea: T('shoes', 3, [0.04, 0.06, 0.1]), loafers: T('shoes', 3, [0.02, 0.03, 0.05]), formal: T('shoes', 4, [0.02, 0.04, 0.06]),
  tall: T('shoes', 3, [0.08, 0.1, 0.14], W1), heels: T('shoes', 3.5, [0.02, 0.02, 0.03], W1), flats: T('shoes', 2.5, [0.01, 0.02, 0.03], W1), snow: T('shoes', 1, [0.1, 0.12, 0.15]),
  sandals: T('shoes', 1, [0.01, 0.02, 0.02]), hsand: T('shoes', 3.5, [0.01, 0.02, 0.02], W1), flip: T('shoes', 0.5, [0.01, 0.01, 0.02]),
  jacket: T('outer', 2, [0.25, 0.35, 0.55]), denim: T('outer', 1.5, [0.25, 0.3, 0.45]), leather: T('outer', 2.5, [0.25, 0.35, 0.5]), bomber: T('outer', 1.5, [0.25, 0.35, 0.5]), puffer: T('outer', 1.5, [0.45, 0.6, 0.9]), parka: T('outer', 1.5, [0.6, 0.7, 1]),
  rain: T('outer', 1.5, [0.2, 0.3, 0.5]), trench: T('outer', 3.5, [0.3, 0.4, 0.5]), coat: T('outer', 4, [0.45, 0.6, 0.7]),
};
export const typesOf = (cat) => Object.keys(TYPES).filter((t) => TYPES[t].cat === cat);
// Rodzaje do wyboru w formularzu; `keep` zostaje na liście, nawet gdy garderoba się zmieniła
export const typesFor = (cat, keep = '') => typesOf(cat).filter((t) => t === keep || MODE !== 'm' || TYPES[t].only !== 'w');
export const typeOf = (x) => (Object.hasOwn(TYPES, x.type || '') && TYPES[x.type].cat === x.cat ? x.type : typesOf(x.cat)[0] || '');
const is = (x, ...t) => t.includes(typeOf(x));
export const isShirt = (x) => is(x, 'shirt', 'dshirt');
export const isTee = (x) => is(x, 'tee', 'long', 'tank', 'tneck');
export const isBase = (x) => isTee(x) || is(x, 'under'); // to, co może być przy ciele pod koszulą, bluzą i swetrem
export const isCover = (x) => x.cat === 'layer' && TYPES[typeOf(x)].wear === 'closed';
export const isSkirt = (x) => is(x, 'mini', 'midi', 'maxi');
export const bareLegs = (items) => items.some((x) => isSkirt(x) || (x.cat === 'full' && !is(x, 'jump')));

// ---------- Warstwy ----------
// how: 'open' = koszula rozpięta na koszulce, 'in' = koszula zapięta i wpuszczona w spodnie, '' = zestaw bez koszuli na wierzchu
export const howOf = (items, how = '') => { const s = items.find(isShirt); return !s || items.some((x) => x.cat === 'layer') ? '' : how === 'open' && !is(s, 'dshirt') && items.some(isTee) ? 'open' : 'in'; };
/* Koszula nigdy nie idzie pod bluzę: jest po to, żeby ją było widać, a pod bluzą znika, jest sztywna, a kaptur zasłania kołnierzyk.
   Pod swetrem może być, bo widać kołnierzyk. Najwyżej: coś przy ciele + koszula albo polo + jedna warstwa + okrycie. */
export function layered(items) {
  const n = (f) => items.filter(f).length, tops = items.filter((x) => x.cat === 'top'), collar = (x) => isShirt(x) || is(x, 'polo');
  if (n((x) => x.cat === 'layer') > 1 || n(isBase) > 1 || tops.length - n(isBase) > 1) return false;
  if (items.some((x) => is(x, 'hoodie', 'zip', 'fleece')) && tops.some((x) => collar(x) || is(x, 'blouse', 'tunic'))) return false;
  if (tops.some((x) => is(x, 'polo', 'blouse', 'crop', 'tunic')) && (n(isBase) || items.some((x) => is(x, 'sweater') && !tops.some((y) => is(y, 'polo', 'blouse'))))) return false;
  if (n((x) => x.cat === 'full') && tops.some((x) => !is(x, 'tneck', 'long'))) return false; // pod sukienkę tylko cienki golf albo longsleeve
  return !(tops.length === 1 && is(tops[0], 'under') && !items.some((x) => isCover(x))); // sam podkoszulek to nie góra
}
// Ile danej rzeczy widać: 1 cała, 0,5 wystaje spod czegoś rozpiętego, 0,15 sam kołnierz
export function shown(items, how = '') {
  const closed = items.some(isCover), open = items.some((x) => x.cat === 'layer') && !closed, shirt = items.some(isShirt), h = howOf(items, how);
  return (x) => (x.cat === 'outer' ? 0.5 : x.cat !== 'top' ? 1 : is(x, 'under') ? 0 : closed ? (isBase(x) ? (items.some((y) => y.cat === 'top' && !isBase(y)) ? 0 : 0.15) : 0.3) : isBase(x) && shirt ? (h === 'open' ? 0.5 : 0.15) : items.some((y) => y.cat === 'full') ? 0.5 : open ? 0.5 : 1);
}
// To, co robi zestaw: bluza albo sweter, koszula, a bez nich góra lub sukienka
export const face = (items) => items.find((x) => x.cat === 'layer') || items.find((x) => x.cat === 'full') || items.find((x) => x.cat === 'top' && !isBase(x)) || items.find((x) => x.cat === 'top');

// ---------- Kolory ----------
// 171 par: W pasuje, C zależy od odcienia, A unikaj
const ORDER = ['black', 'white', 'grey', 'beige', 'brown', 'navy', 'denim', 'red', 'burgundy', 'pink', 'orange', 'yellow', 'green', 'olive', 'blue', 'sky', 'purple', 'multi'];
const PAIRS = ['WWWWCCWCWCCCWWWWWW', 'WCWWWWWCWWWWWWWWWW', 'WWWWWWWWWWWWWWWWWW', 'WWWCWWWWWWWCWWWWWW', 'CWWWCWWWCWWWWWWWCW', 'CWWWWCCWWWWWWWWWWW', 'WWWWWCCWWWWWWWCWWW', 'CCWWWWWAAAAAACCCAC', 'WWWWCWWACCACCWWWAC', 'CWWWWWWACAACWWWWCC', 'CWWWWWWAAAAACCCCAC', 'CWWCWWWACCAACWWCCC', 'WWWWWWWACWCCCCWWCC', 'WWWWWWWCWWCWCCWWCW', 'WWWWWWCCWWCWWWWWCC', 'WWWWWWWCWWCCWWWCWC', 'WWWWCWWAACACCCCWAC', 'WWWWWWWCCCCCCWCCCA'];
export const pairOf = (a, b) => PAIRS[ORDER.indexOf(a)]?.[ORDER.indexOf(b)] || 'W';
// Ile kolor „waży” jako akcent (0 spokojny, 1 mocny) i jak jest jasny (0-100)
const ACCENT = { olive: 0.25, sky: 0.25, burgundy: 0.5, green: 0.5, blue: 0.5, pink: 1, purple: 1, yellow: 1, orange: 1, red: 1, multi: 1 };
const LIGHT = { black: 8, navy: 18, burgundy: 25, brown: 32, purple: 32, green: 36, blue: 40, denim: 40, olive: 42, red: 45, grey: 55, orange: 65, sky: 75, pink: 78, beige: 80, yellow: 82, white: 96 };
const FAMILY = { black: 'n', white: 'n', grey: 'n', navy: 'blue', denim: 'blue', sky: 'blue', blue: 'blue', brown: 'earth', beige: 'earth', olive: 'earth', red: 'red', burgundy: 'red', pink: 'red' };
export const fam = (k) => FAMILY[k] || k;
const cols = (x) => (x.colors || []).filter((k) => ORDER.includes(k)), isMulti = (x) => cols(x).includes('multi');
const light = (x) => { const c = cols(x); return !c.length || isMulti(x) ? null : c.length > 1 ? (LIGHT[c[0]] * 2 + LIGHT[c[1]]) / 3 : LIGHT[c[0]]; };
// Odcień „prawie ten sam” wygląda na pomyłkę; czerń z czernią jest w porządku
const step = (a, b) => { const p = light(a), q = light(b); if (p === null || q === null) return 0; const d = Math.abs(p - q); return d >= 25 ? 1 : d < 12 && fam(cols(a)[0]) === fam(cols(b)[0]) && !(cols(a)[0] === 'black' && cols(b)[0] === 'black') ? -1 : 0; };
const isSuit = (up, low) => is(up, 'blazer', 'waist') && is(low, 'dress', 'wide', 'mini', 'midi') && !isMulti(up) && cols(up)[0] === cols(low)[0]; // garnitur albo komplet: ten sam kolor jest zamierzony
// Spokojna baza i jeden mocniejszy kolor, jeden wzór albo nadruk, wyraźna różnica jasności góry i dołu, powtórzony kolor na plus
export function colorScore(items, how = '') {
  const w = shown(items, how), seen = items.map((x) => [x, w(x)]).filter(([, k]) => k > 0);
  let s = 0, accent = 0;
  for (let i = 0; i < seen.length; i++) {
    const [a, wa] = seen[i], ca = cols(a);
    accent += wa * ca.reduce((m, k, n) => Math.max(m, (ACCENT[k] || 0) * (n ? 0.5 : 1)), 0);
    for (let j = i + 1; j < seen.length; j++) ca.forEach((p, n) => cols(seen[j][0]).forEach((q, m) => { const v = pairOf(p, q); if (v !== 'W' && p !== q) s -= (v === 'A' ? 2 : 0.35) * Math.min(wa, seen[j][1]) * (n || m ? 0.4 : 1); }));
  }
  s += accent > 1.5 ? -0.5 - 2 * (accent - 1.5) : accent >= 0.4 && accent <= 1.25 ? 0.6 : 0;
  const multi = seen.filter(([x, k]) => k >= 0.3 && isMulti(x)), prints = seen.filter(([x, k]) => k >= 0.5 && x.print && !isMulti(x));
  if (multi.length > 1) s -= 6;
  if (multi.length && prints.length) s -= 4; else if (prints.length > 1) s -= 3;
  if (multi.length && seen.some(([x, k]) => k >= 0.5 && x.cat !== 'top' && !isMulti(x) && cols(x).some((c) => ACCENT[c] >= 0.5))) s -= 2; // wzór chce spokojnego towarzystwa; gładka koszulka pod nim może mieć kolor
  const up = face(items), low = items.find((x) => x.cat === 'bottom'), sh = items.find((x) => x.cat === 'shoes');
  if (up && low) { const d = step(up, low); s += d > 0 || isSuit(up, low) ? 0.5 : d * 1.5; }
  const out = items.find((x) => is(x, 'denim')); if (out && low && is(low, 'jeans') && step(out, low) < 0) s -= 1; // jeans na jeansie tylko w wyraźnie innym odcieniu
  if (low && sh && step(low, sh) < 0 && cols(sh)[0] !== 'white') s -= 0.8;
  if (up && sh && cols(sh).some((k) => !['black', 'white', 'grey'].includes(k) && cols(up).includes(k))) s += 0.4;
  return s;
}

// ---------- Co z czym (2 świetnie, 1 dobrze, 0 zależy, -1 unikaj, -2 nigdy) ----------
const table = (head, rows) => Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, Object.fromEntries(head.map((h, i) => [h, v[i]]))]));
const LOW = ['jeans', 'chinos', 'dress', 'joggers', 'cargo', 'shorts', 'wide', 'leggings', 'mini', 'midi', 'maxi'], DRESS = ['dmini', 'dmidi', 'dmaxi', 'jump', 'gown'];
const SHOES = table([...LOW, ...DRESS], {
  sneakers: [2, 2, 1, 2, 1, 2, 1.5, 2, 1.5, 1.5, 1, 1.5, 1.5, 1.5, 1, -1], sport: [-1, -1, -2, 0, 0, -1, -1, 0, -1, -1, -1, -1, -1, -1, -1, -2],
  boots: [2, 2, 0, -0.9, 2, -1, 1, 1.5, 2, 1, 1.5, 2, 1, 1.5, 0.5, -1], chelsea: [2, 2, 1.5, -1, 0, -1, 1, 1.5, 2, 1, 1, 2, 1, 1, 1, -0.5],
  loafers: [1.5, 2, 2, -1, -0.5, 0.5, 2, 1, 2, 1.5, 0.5, 2, 1.5, 0.5, 1, -1], formal: [0, 2, 2, -1, -1, -1, 1, -1, 0, 0.5, 0, 0, 0.5, 0, 1, 0],
  tall: [1, 0, -0.5, -1, -1, -1, -0.5, 2, 2, 2, 1, 2, 2, 1, -0.5, -1], heels: [1.5, 1, 2, -1, 0, -0.5, 2, 0, 1.5, 2, 1, 1.5, 2, 1.5, 2, 2], flats: [1.5, 1.5, 2, -0.5, -0.5, 1, 1, 1, 2, 1.5, 1, 2, 1.5, 1, 1, 0.5],
  snow: [1, 0.5, -1, 1, 1, -2, 0, 2, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -0.5, -2], sandals: [-1, 0, -2, 0, 0, 2, 1, -0.5, 2, 2, 2, 2, 2, 2, 1, -1], hsand: [1.5, 1, 1.5, -1, 0, 0, 2, -0.5, 2, 2, 1.5, 2, 2, 1.5, 2, 2], flip: [-1, -1, -2, 0, 0, 2, 0, 0, 1, 0, 1, 1, 1, 1, 0, -2],
});
const TOPS = table(LOW, {
  tee: [2, 2, 0, 2, 2, 2, 1.5, 1, 2, 1.5, 1.5], long: [2, 2, 0, 2, 2, 1, 1.5, 1, 2, 1.5, 1.5], tank: [1.5, 1, 0, 2, 1, 2, 1.5, 1, 1.5, 1.5, 1.5], under: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], tneck: [2, 2, 2, -0.5, 0.5, 0, 2, 1, 2, 2, 1.5],
  polo: [2, 2, 1, -1, 1, 2, 1, -1, 1, 0.5, 0], shirt: [2, 2, 1, -1, 1, 1, 2, 1.5, 1.5, 2, 1], dshirt: [1, 2, 2, -2, -1, -1, 2, 0, 1.5, 2, 1],
  blouse: [2, 2, 2, -1, 0, 0.5, 2, 1, 2, 2, 1.5], crop: [2, 1, 0.5, 1.5, 1.5, 2, 2, 0, 1, 2, 2], tunic: [1, 0, -0.5, 0, -1, 0.5, -1, 2, -0.5, -1, -1],
  zip: [2, 1, -1, 2, 2, 1, 0.5, 2, 1, 0, 0], hoodie: [2, 1, -1, 2, 2, 1, 0.5, 2, 1, 0.5, 0], fleece: [2, 1, -1, 2, 2, 1, 0.5, 2, 0, -0.5, -0.5], over: [2, 2, 0.5, 0.5, 2, 1, 1, 1.5, 1.5, 0.5, 0.5],
  sweater: [2, 2, 2, -1, 1, 0, 1.5, 2, 2, 2, 1], cardigan: [2, 2, 2, -1, 1, 0, 1.5, 1.5, 2, 2, 1.5], blazer: [1, 2, 2, -2, -1, -1, 2, 1, 2, 1.5, 0.5], vest: [2, 2, 0.5, 1, 1.5, 0.5, 1, 1.5, 0.5, 0, 0], waist: [1, 1.5, 2, -2, -1, -1, 2, 0, 1, 1, 0],
});
// Warstwa na sukience
const OVER = table(DRESS, { sweater: [1, 1.5, 1, -1, -1], cardigan: [1.5, 2, 1.5, 1, 0], blazer: [2, 1.5, 0.5, 1.5, 0.5], hoodie: [0.5, -0.5, -0.5, -1, -2], zip: [0, -1, -1, -1, -2], over: [0.5, 0.5, 0.5, 0, -2], fleece: [-1, -1, -1, -1, -2], vest: [0, 0, -0.5, -0.5, -2], waist: [-1, -1, -1, -1, -2] });
const OUTER = table(['tee', 'long', 'polo', 'shirt', 'dshirt', 'zip', 'hoodie', 'sweater', 'cardigan', 'blazer', 'tank', 'tneck', 'crop', 'blouse', 'tunic', 'over', 'fleece', 'vest', 'waist', ...DRESS], {
  jacket: [1, 1, 1, 2, 1, 1, 2, 2, 0, -1, 1, 2, 1, 1, 0.5, 0, 0, 0, 0, 1, 1, 0.5, 1, -1], denim: [2, 2, 1, 1, -1, 1, 2, 1.5, 0.5, -2, 2, 1.5, 2, 1, 1, -1, 0, 0, -1, 2, 2, 2, 1, -1.5],
  leather: [2, 2, 1, 1.5, 0, 0.5, 1.5, 2, 0.5, -1, 2, 2, 2, 1.5, 0.5, -0.5, -0.5, 0, 0, 2, 2, 1.5, 1.5, 0.5], bomber: [2, 2, 1.5, 1, -0.5, 0, 1, 1.5, 0, -2, 2, 1.5, 2, 1, 0.5, -1, -1, -1, -1, 1.5, 1.5, 1, 1, -1],
  puffer: [1, 1, 0.5, 1, 0, 2, 2, 2, 1, -1, 1, 2, 1, 0.5, 1, 1, 2, -1, -0.5, 1, 1, 0.5, 0, -1.5], parka: [1, 1, 1, 1, 1, 2, 2, 2, 1, -0.5, 1, 1, 1, 0.5, 1, 1, 2, 1, 0, 0.5, 0, 0, 0, -1], rain: [1, 1, 1, 1, 1, 1, 1, 1, 1, -1, 1, 1, 1, 0.5, 1, 1, 1, 1, 0, 0.5, 0.5, 0.5, 0.5, -1],
  trench: [1, 1, 1, 2, 2, -0.5, 0.5, 2, 2, 2, 1, 2, 1, 2, 1, 0.5, -1, 0, 2, 2, 2, 1.5, 2, 1], coat: [0, 0, 1, 2, 2, 0, 0.5, 2, 2, 2, 0, 2, 0, 2, 1, 0.5, -1, 0, 2, 1.5, 2, 2, 2, 2],
});
const COAT = { joggers: -1, shorts: -2, sport: -1, sandals: -2, flip: -2 }; // płaszcz i trencz z dresem, szortami i butami do biegania
// Tu porady dla obu garderób się rozchodzą: te same rzeczy w damskiej są zwyczajnym zestawem
const SOFT = { 'sandals/jeans': 1.5, 'sandals/chinos': 1.5, 'sandals/dress': 0.5, 'blazer/shorts': 1, 'dshirt/shorts': 0.5, 'formal/jeans': 1, 'sneakers/dress': 1.5 };
const cell = (tab, a, b) => { const k = `${typeOf(a)}/${typeOf(b)}`; return MODE !== 'm' && k in SOFT ? SOFT[k] : tab[typeOf(a)]?.[typeOf(b)] ?? 0; };

// ---------- Krój: jedna rzecz luźna, druga bliżej ciała ----------
const LOOSE = { wide: 1, maxi: 1, tunic: 1, leggings: -1, tneck: -0.5, crop: -1 }; // krój wynikający z rodzaju, gdy nie podano innego
export const fitOf = (x) => (x.fit === 'loose' ? 1 : x.fit === 'slim' ? -1 : LOOSE[typeOf(x)] || 0);
export function fitScore(items, sport = false) {
  const up = face(items), low = items.find((x) => x.cat === 'bottom'); if (!up || !low) return 0;
  const a = fitOf(up), b = fitOf(low), short = is(up, 'crop');
  if (is(low, 'leggings') && !sport && a <= 0 && !['layer'].includes(up.cat)) return -1.5; // legginsy chcą czegoś dłuższego albo luźniejszego na górze
  return a > 0 && b > 0 ? -1 : a * b < 0 ? 0.7 : short && b > 0 ? 0.5 : 0;
}
// Obcas: jakie wysokości mają sens przy danych butach (pole w formularzu). Im krótszy dół, tym niższy obcas: wysoki do mini to minus na co dzień, na wyjście bez kary.
// Czółenka bez podanej wysokości liczymy jak wysokie. Przy kozakach i botkach porady się różnią, więc wysoki obcas jest tylko słabszy niż płaski.
const HEELS = { heels: ['low', 'high'], hsand: ['low', 'high'], tall: ['flat', 'low', 'high'], chelsea: ['flat', 'low', 'high'] };
export const heelsFor = (type) => (MODE !== 'm' && Object.hasOwn(HEELS, type || '') ? HEELS[type] : []);
const shoeScore = (sh, body, evening) => (!evening && is(body, 'mini', 'dmini') && (sh.heel || (is(sh, 'heels') ? 'high' : '')) === 'high' && Object.hasOwn(HEELS, typeOf(sh)) ? (is(sh, 'heels', 'hsand') ? -0.5 : 0.5) : cell(SHOES, sh, body));
// Suma ocen z tabel; `bad` = coś z czymś się wyklucza, `evening` = wyjście
export function pairScore(items, sport = false, evening = false) {
  const up = face(items), by = (c) => items.find((x) => x.cat === c), low = by('bottom'), sh = by('shoes'), out = by('outer'), full = by('full'), body = full || low, v = [];
  if (sh && body) v.push(sport && typeOf(sh) === 'sport' ? 2 : shoeScore(sh, body, evening));
  if (full) v.push(up === full ? 2 : cell(OVER, up, full)); // sukienka sama jest już gotową górą i dołem
  if (up && low && up !== full) v.push(cell(TOPS, up, low));
  if (up && sh && !full) { const gap = Math.abs(TYPES[typeOf(up)].f - TYPES[typeOf(sh)].f); v.push(gap >= (MODE === 'm' ? 2.5 : 3) || (typeOf(sh) === 'sport' && gap >= 1.5) ? -1 : gap <= 1 ? 0.5 : 0); }
  if (out && up) v.push(cell(OUTER, out, full || up) * 0.5);
  if (out && is(out, 'coat', 'trench')) for (const x of [low, sh]) if (x && COAT[typeOf(x)]) v.push(COAT[typeOf(x)]);
  return { s: v.reduce((a, b) => a + b, 0), bad: v.some((x) => x <= -1) };
}
export const wearable = (items, sport = false) => layered(items) && !pairScore(items, sport).bad;
// Elegancja, jakiej chce okazja [od, do], liczona ze średniej góry, dołu i butów
const NOT = { work: ['crop', 'tank', 'shorts', 'leggings', 'joggers', 'sport', 'flip', 'snow', 'gown', 'hoodie'], out: ['sport', 'flip', 'snow', 'fleece', 'joggers'], sport: ['shirt', 'dshirt', 'blouse', 'tunic', 'tneck', 'polo', 'sweater', 'cardigan', 'blazer', 'chelsea', 'boots', 'heels', 'flats', 'loafers', 'formal', 'tall', 'jeans', 'chinos', 'dress', 'wide', 'mini', 'midi', 'maxi', 'dmini', 'dmidi', 'dmaxi', 'jump', 'gown'] }; // czego na tę okazję nie
const OCC_F = { work: [2, 3.5], out: [2.2, 4], sport: [1, 1.5] };
export function occScore(items, occ) {
  const r = OCC_F[occ], l = [face(items), ...items.filter((x) => ['bottom', 'shoes'].includes(x.cat))].filter((x) => x && typeOf(x)).map((x) => TYPES[typeOf(x)].f); if (!r || !l.length) return 0;
  const m = l.reduce((a, b) => a + b, 0) / l.length; return -1.5 * Math.max(0, r[0] - m, m - r[1]) - 1.5 * items.filter((x) => (NOT[occ] || []).includes(typeOf(x)) && (!isBase(x) || face(items) === x)).length;
}

// ---------- Ciepło ----------
const cloOf = (x) => (x.cat === 'extra' ? 0 : (TYPES[typeOf(x)]?.clo || [0, 0, 0])[(x.warm || 2) - 1]);
// Rajstopy do spódnicy i sukienki: od 16° zwykłe, od 7° grube albo ocieplane (nie są osobną rzeczą w szafie)
export const tights = (items, t) => (!bareLegs(items) || t > 16 ? '' : t <= 7 ? 'thick' : 'thin');
export const warmth = (items, t = 99) => 0.06 + items.reduce((a, x) => a + cloOf(x), 0) + ({ thin: 0.04, thick: 0.15 }[tights(items, t)] || 0); // 0,06 = bielizna i skarpety
const TARGET = [[-10, 1.5], [-5, 1.45], [0, 1.4], [5, 1.25], [10, 1.05], [15, 0.8], [20, 0.6], [25, 0.42], [30, 0.2]];
export function target(t) { if (t <= -10) return 1.5; for (let i = 1; i < TARGET.length; i++) { const [b, y] = TARGET[i], [a, x] = TARGET[i - 1]; if (t <= b) return x + ((y - x) * (t - a)) / (b - a); } return 0.2; }
// Do 8° jedna rzecz pod kurtką nie wystarczy, chyba że to gruby golf, tunika albo sukienka; razem bez okrycia ma być 0,6 clo. Od 8 do 12° to tylko gorsza propozycja.
export const COLD = 8;
export const DRESS_COLD = 5; // poniżej tylu stopni nawet gruba sukienka chce swetra, kardiganu albo golfa pod spodem
export function warmScore(items, t) {
  const inside = warmth(items.filter((x) => x.cat !== 'outer'), t), body = items.filter((x) => ['top', 'layer', 'full'].includes(x.cat)), lone = body.length === 1 && !(body[0].warm === 3 && (body[0].cat === 'full' ? t >= DRESS_COLD : is(body[0], 'tneck', 'tunic'))), thin = lone || inside < 0.6, d = warmth(items, t) - target(t);
  return { bad: t <= COLD && thin, s: (t > COLD && t <= 12 && thin ? -2 : 0) + (d < 0 ? 6 * d : 0) - (t >= 20 ? 8 : 2) * Math.max(0, d - (t >= 20 ? 0.15 : 0.6)) };
}
// Rzeczy na temperaturę: w mróz buty za kostkę, latem przewiewne; krótkie rzeczy nie na chłód
const SEASON = { boots: [[0, 2], [7, 1.5], [14, 0], [22, -1], [99, -3]], sneakers: [[0, -3.5], [7, -2.5], [14, 0], [99, 0.5]], sport: [[0, -3], [7, -1.5], [99, 0]], formal: [[0, -2], [7, -0.5], [99, 0]], sandals: [[17, -4], [22, -1], [99, 0.5]],
  chelsea: [[0, 1], [7, 1.5], [14, 0.5], [22, -1], [99, -3]], tall: [[0, 2], [7, 1.8], [14, 0.3], [20, -1.5], [99, -3]], snow: [[0, 2.5], [4, 0.5], [8, -2], [99, -5]], loafers: [[0, -3], [7, -1.5], [99, 0.3]], flats: [[0, -4], [7, -2.5], [12, -0.5], [99, 0.5]],
  heels: [[0, -2.5], [7, -1], [99, 0]], hsand: [[14, -4], [19, -1], [99, 0.5]], flip: [[20, -4], [24, -1], [99, 0]], shorts: [[12, -5], [17, -2], [99, 0.3]], mini: [[0, -2], [5, -0.5], [99, 0]], dmini: [[0, -2], [5, -0.5], [99, 0]], tneck: [[16, 0], [20, -1], [99, -4]], crop: [[10, -3], [16, -1], [99, 0]], tank: [[14, -2], [18, -0.5], [99, 0]] };
export const season = (x, t) => SEASON[typeOf(x)]?.find(([to]) => t <= to)?.[1] || 0;

// Najważniejszy powód, dla którego to do siebie pasuje (zdania są w js/views/wardrobe.js)
export function reason(items, how = '') {
  const w = shown(items, how), up = face(items), low = items.find((x) => x.cat === 'bottom'), sh = items.find((x) => x.cat === 'shoes'), seen = items.filter((x) => w(x) >= 0.5);
  if (colorScore(items, how) < -0.8) return '';
  if (up && isMulti(up)) return howOf(items, how) === 'open' ? 'calmtee' : isShirt(up) ? 'pattern' : up.cat === 'full' ? 'patdress' : '';
  if (low && isMulti(low)) return 'patlow';
  if (up && low && isSuit(up, low)) return 'suit';
  if (seen.some((x) => x.print)) return 'print';
  if (up && sh && cols(sh).some((k) => !['black', 'white', 'grey'].includes(k) && cols(up).includes(k))) return 'echo';
  if (seen.filter((x) => cols(x).some((k) => ACCENT[k] >= 0.5)).length === 1) return 'accent';
  if (up && low && fitOf(up) * fitOf(low) < 0) return fitOf(up) > 0 ? 'loosetop' : 'looselow';
  return up && low && step(up, low) > 0 ? 'contrast' : '';
}
