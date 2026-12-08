// Widok "Zakupy": kilka list (podzakładki), odhaczanie (kupione spadają na dół i można je przywrócić),
// czyszczenie kupionych z potwierdzeniem, dyktowanie głosowe, dodawanie składników z przepisów,
// własna kolejność pozycji (przeciąganie za uchwyt).
//
// Rekordy: shop:<id> -> { name, qty, done, doneAt, added, from (np. nazwa przepisu), list, order }
//   list: id listy ('main' = bazowa „Spożywcze”, tam trafiają składniki z Kuchni); brak = 'main'
//   order: kolejność na liście (mniejsze wyżej); brak = na końcu, w kolejności dodania
// Ustawienia: settings.shopLists = [{ id, name, emoji }] – listy dodatkowe; settings.shopMain = { name, emoji } – zmieniona nazwa bazowej
// Ostatnio otwarta lista: localStorage dpd.shopList (na danym urządzeniu)
// Ustawienia: settings.pantry = [nazwy rzeczy, które zwykle masz w domu – nie dodają się z przepisów]

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, toast, savedToast, deletedToast, emptyState } from '../ui.js';
import { today, esc, itemTitle, fmtDate } from '../util.js';
import { L, getLang, plural, isPL } from '../i18n.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();

// Rozpoznawanie rodzaju rzeczy – tylko po to, żeby dać jej emoji (lista nie jest dzielona na działy)
const CATS = () => [
  ['veg', L('Warzywa i owoce', 'Fruit & veg'), '🥕', /(pomidor|ogór|ogor|cebul|czosn|ziemniak|marchew|papryk|sałat|salat|kapust|brokuł|brokul|cukini|bakłaż|pietruszk|koper|szczypior|jabł|jabl|banan|cytryn|limonk|pomarańcz|pomarancz|grusz|winogr|truskaw|borówk|borowk|malin|awokad|szpinak|rukol|pieczark|grzyb|imbir|dyni|seler|por\b|rzodkiew|kiwi|mango|ananas|owoc|warzyw|tomato|onion|garlic|potato|carrot|pepper|lettuce|apple|banana|lemon|lime|orange|spinach|mushroom|ginger|avocado|fruit|veg)/],
  ['dairy', L('Nabiał i jajka', 'Dairy & eggs'), '🥛', /(mlek|mleczn|ser\b|sera|serek|twaróg|twarog|jogurt|śmietan|smietan|masł|masl|kefir|maślank|jaj|mozzarell|parmezan|feta|milk|cheese|yogurt|yoghurt|cream|butter|egg)/],
  ['bread', L('Pieczywo', 'Bakery'), '🥖', /(chleb|bułk|bulk|bagiet|tortill|pieczyw|rogal|bread|roll|baguette|bagel)/],
  ['meat', L('Mięso i ryby', 'Meat & fish'), '🍗', /(kurczak|piers|mięs|mies|wołow|wolow|wieprz|szynk|boczek|kiełbas|kielbas|parów|parow|indyk|ryb|łosoś|losos|tuńczyk|tunczyk|krewet|chicken|beef|pork|ham|bacon|sausage|turkey|fish|salmon|tuna|shrimp|meat)/],
  ['dry', L('Spiżarnia', 'Pantry'), '🍝', /(makaron|ryż|ryz|kasz|mąk|mak\b|cukier|sól|sol\b|pieprz|olej|oliw|ocet|sos|ketchup|musztard|majonez|przypraw|ziół|ziol|płatk|platk|musli|fasol|ciecierzyc|soczewic|puszk|koncentrat|bulion|kaw|herbat|miód|miod|dżem|dzem|orzech|pasta(?! do z)|rice|flour|sugar|salt|oil|vinegar|sauce|spice|beans|coffee|tea|honey|jam|nuts|oats)/],
  ['drinks', L('Napoje', 'Drinks'), '🧃', /(wod[aey]|sok|piw|win[oa](?![a-z])|winem|napój|napoj|cola|lemoniad|water|juice|beer|wine|soda)/],
  ['home', L('Dom i chemia', 'Household'), '🧴', /(papier|ręcznik|recznik|płyn|plyn|proszek|kapsułk|kapsulk|mydł|mydl|szampon|pasta do zęb|szczoteczk|gąbk|gabk|worki|folia|chusteczk|soap|shampoo|toothpaste|detergent|towel|tissue|sponge|bags)/],
];

// Dzielenie podyktowanego/wklejonego tekstu na pozycje: przecinki, średniki, nowe linie, "i", "oraz", "a także", "and"
export function splitItems(text) {
  let t = ` ${String(text || '').trim()} `;
  // słowo "przecinek" z dyktowania = przecinek
  t = t.replace(/\s+(przecinek|kropka|comma)\b/gi, ',');
  t = t.replace(/^\s*(wpisz|dodaj|dopisz|kup|kupić|add|put|buy)( mi)?( na listę| do listy| na liste| to the list| on the list)?( zakupów| zakupow)?[:,]?\s*/i, ' ');
  return t.split(/\s*(?:,|;|\n|\.\s|\s+i\s+|\s+oraz\s+|\s+a także\s+|\s+a takze\s+|\s+and\s+|\s+plus\s+|\s+potem\s+|\s+jeszcze\s+)\s*/i)
    .flatMap(smartSplit)
    .map((s) => s.trim().replace(/[.!?]$/, ''))
    .filter((s) => s.length > 0)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

// Dyktowanie bez przecinków ("ręcznik papierowy 2 sztuki chleb herbatę"): nowa pozycja zaczyna się
// od rozpoznanego produktu albo liczby; przymiotniki i "2 sztuki" doklejamy do poprzedniej rzeczy.
const FILLER = /^(dobra|dobrze|okej|ok|no|to|yyy|eee|więc|wiec|tak|tylko|jeszcze|potrzebuję|potrzebuje|kupić|kupic|weź|wez)$/i;
const UNIT = /^(szt|sztuk[ia]?|sztukę|opak|opakowani[ae]|opakowań|paczk[aię]|paczek|kg|kilo|g|gram|gramów|dekagram|deko|l|litr[ayów]*|ml|butelk[aię]|butelek|puszk[aię]|puszek|słoik[ia]?|słoików|kostk[aię]|kostek|bochen\w*|pęcz\w*|pieces?|packs?|bottles?|cans?)$/i;
const ADJ = /(owy|owa|owe|owej|owych|ny|na|ne|ni|nych|ski|ska|skie|ckie|cki|cka|ąś|aś|ą|ego|ej|ym)$/i;
const isProduct = (w) => CATS().some(([, , , re]) => re.test(norm(w)) || re.test(w.toLowerCase()));
function smartSplit(chunk) {
  const words = chunk.trim().split(/\s+/).filter(Boolean);
  while (words.length && FILLER.test(words[0])) words.shift();
  if (words.length < 4) return [words.join(' ')];
  const out = [];
  let cur = [], hasProduct = false;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (/^\d+([.,]\d+)?$/.test(w)) {
      if (UNIT.test(words[i + 1] || '') && cur.length) { cur.push(w, words[i + 1]); i++; continue; } // "2 sztuki" do poprzedniej
      if (cur.length) out.push(cur.join(' '));
      cur = [w]; hasProduct = false; continue; // "2 mleka" = nowa pozycja
    }
    // "pudełko / karton / paczka …" zaczyna nową pozycję, a produkt po nim do niej dołącza ("pudełko jajek")
    if (/^(pudełk\w*|pudelk\w*|karton\w*|paczk\w*|opakowani\w*|butelk\w*|słoik\w*|sloik\w*|puszk\w*|kostk\w*|worek|woreczek|siatk\w*|box|pack|bottle|jar|can|bag)$/i.test(w)) {
      if (cur.length && hasProduct) out.push(cur.join(' ')), (cur = []);
      cur.push(w); hasProduct = false;
      if (isProduct(words[i + 1] || '')) { cur.push(words[++i]); hasProduct = true; }
      continue;
    }
    if (isProduct(w) && !ADJ.test(w) && hasProduct) { out.push(cur.join(' ')); cur = [w]; continue; }
    if (isProduct(w) && !ADJ.test(w)) hasProduct = true;
    cur.push(w);
  }
  if (cur.length) out.push(cur.join(' '));
  return out;
}


// ——— Listy ———
export const MAIN = 'main';
const LAST = 'dpd.shopList';
export function shopLists() {
  const s = M.settings(), m = s.shopMain || {};
  return [{ id: MAIN, name: m.name || L('Spożywcze', 'Groceries'), emoji: m.emoji || '🛒', main: true }, ...(s.shopLists || []).filter((x) => x && x.id && x.name)];
}
const listOf = (r) => r.data.list || MAIN;
let curList = MAIN;
function pickList(p) {
  const ids = shopLists().map((x) => x.id);
  let id = p.l || (() => { try { return localStorage.getItem(LAST); } catch { return null; } })() || MAIN;
  if (!ids.includes(id)) id = MAIN;
  try { localStorage.setItem(LAST, id); } catch { /* brak */ }
  return (curList = id);
}
// Dokładniejsze rozpoznawanie: [emoji, dział, początki słów (bez polskich znaków)].
// Wygrywa słowo, które stoi najwcześniej w nazwie („sok owocowy” → sok 🧃, „pasta do zębów” → 🪥),
// a przy remisie dłuższe dopasowanie („masło orzechowe” → 🥜, nie 🧈). Słowa muszą zaczynać wyraz
// (np. „Wingspan” nie jest winem). Dział służy do ustawiania nowych rzeczy obok podobnych.
const SPEC = [
  // napoje
  ['🧃', 'drinks', 'sok|soki|soczek|juice|nektar'], ['💧', 'drinks', 'wod[aey]|woda|water|mineral'], ['🍷', 'drinks', 'win(o|a|em)(?![a-z])|wine|prosecco|szampan'],
  ['🍺', 'drinks', 'piw|beer|cydr|cider'], ['☕', 'drinks', 'kaw(a|y|e|ka)(?![a-z])|coffee|espresso'], ['🍵', 'drinks', 'herbat|tea(?![a-z])|yerba|matcha'],
  ['🥤', 'drinks', 'cola|pepsi|napoj|lemoniad|sprite|fanta|energetyk|tonic|oranzad|soda'],
  // nabiał
  ['🥛', 'dairy', 'mlek|mleczk|milk|kefir|maslank|jogurt|yog|smietan|cream|skyr|serek homo'], ['🧀', 'dairy', 'ser(?![wc])|serek|twarog|mozzarell|parmezan|feta|gouda|cheese|halloumi|camembert|brie|ricott|mascarpone'],
  ['🧈', 'dairy', 'masl(o|a|em)(?![a-z])|butter|margaryn'], ['🥚', 'dairy', 'jaj|egg'],
  // pieczywo
  ['🍞', 'bread', 'chleb|pieczyw|bread|tost'], ['🥖', 'bread', 'bagiet|baguet|bulk|bulecz|kajzer|roll'], ['🥐', 'bread', 'rogal|croissant|drozdzowk'], ['🫓', 'bread', 'tortill|wrap|pita|lawasz'],
  // mięso i ryby
  ['🍗', 'meat', 'kurcz|piers|udk|udzik|skrzyd|indyk|chicken|turkey'], ['🥩', 'meat', 'mies|mielon|wolow|wieprz|schab|karkow|poledwic|beef|pork|steak|stek'], ['🥓', 'meat', 'boczek|bacon'],
  ['🌭', 'meat', 'kielbas|parow|sausage|hot dog'], ['🍖', 'meat', 'szynk|ham(?![a-z])|salam|kabanos|wedlin|pasztet'], ['🐟', 'meat', 'ryb|losos|tunczyk|dorsz|makrel|sledz|pstrag|fish|salmon|tuna|cod(?![a-z])'],
  ['🦐', 'meat', 'krewet|shrimp|owoce morza|kalmar'],
  // owoce i warzywa
  ['🍎', 'veg', 'jabl|apple'], ['🍌', 'veg', 'banan'], ['🍋', 'veg', 'cytryn|limonk|lemon|lime'], ['🍊', 'veg', 'pomarancz|mandaryn|klementyn|orange'], ['🍐', 'veg', 'grusz|pear'],
  ['🍇', 'veg', 'winogr|grape'], ['🍓', 'veg', 'truskaw|poziomk|malin|strawberr|raspberr'], ['🫐', 'veg', 'borowk|jagod|blueberr'], ['🍒', 'veg', 'wisn|czeresn|cherr'],
  ['🍉', 'veg', 'arbuz|watermelon'], ['🍈', 'veg', 'melon'], ['🍑', 'veg', 'brzoskwin|nektaryn|morel|peach|apricot'], ['🥭', 'veg', 'mango'], ['🍍', 'veg', 'ananas|pineapple'], ['🥝', 'veg', 'kiwi'],
  ['🥑', 'veg', 'awokad|avocado'], ['🍅', 'veg', 'pomidor|tomato'], ['🥒', 'veg', 'ogor|cucumber|cukini|zucchini'], ['🧅', 'veg', 'cebul|onion|szalotk|por(?![a-z])|pora(?![a-z])'],
  ['🧄', 'veg', 'czosn|garlic'], ['🥔', 'veg', 'ziemniak|ziemniacz|kartofl|batat|potato'], ['🥕', 'veg', 'marchew|marchw|carrot|pietruszk|seler|pasternak|burak|rzodkiew'], ['🫑', 'veg', 'papryk(?! slodk| ostr| wedzon)|pepper(?! corn)'],
  ['🥬', 'veg', 'salat|rukol|szpinak|kapust|jarmuz|roszpon|lettuce|spinach|kale|cabbage'], ['🥦', 'veg', 'brokul|kalafior|broccoli|cauliflower|brukselk'], ['🍆', 'veg', 'baklaz|eggplant'],
  ['🍄', 'veg', 'pieczark|grzyb|mushroom|boczniak'], ['🌽', 'veg', 'kukurydz|corn'], ['🌿', 'veg', 'koper|natk|szczypior|bazyli|kolendr|miet|rozmaryn|tymianek|herb'], ['🫚', 'veg', 'imbir|ginger'],
  ['🎃', 'veg', 'dyni|pumpkin'], ['🫛', 'veg', 'groszek|fasolk|edamame'],
  // spiżarnia
  ['🍝', 'dry', 'makaron|spaghetti|penne|fusilli|tagliatell|pasta(?! do z)|noodle|lasagn|gnocchi'], ['🍚', 'dry', 'ryz|rice|kasz|kuskus|quinoa|bulgur'],
  ['🌾', 'dry', 'mak[ai](?![a-z])|flour|platk|owsian|musli|granol|oats|otreb|drozdz'], ['🧂', 'dry', 'sol(?![a-z])|soli(?![a-z])|salt|pieprz|przypraw|cynamon|papryka slodk|papryka ostr|papryka wedzon|kurkum|oregano|majeranek|vegeta|curry'],
  ['🍬', 'dry', 'cukier(?!k)|sugar|slodzik|ksylitol'], ['🫒', 'dry', 'oliw|olej|oil'], ['🥫', 'dry', 'puszk|koncentrat|passat|fasol|ciecierzyc|soczewic|bulion|konserw|ketchup|musztard|majonez|sos|ocet|vinegar|sauce|mayo|pesto'],
  ['🍯', 'dry', 'miod|honey|dzem|jam(?![a-z])|nutell|powidl|syrop'], ['🥜', 'dry', 'orzech|orzesz|migdal|nerkow|pistacj|nuts|almond|pestk|slonecznik|maslo orzech|peanut'],
  // słodycze i przekąski
  ['🍫', 'sweets', 'czekolad|chocolate|baton|praliny|kakao|cocoa'], ['🍪', 'sweets', 'ciastk|ciasteczk|herbatnik|cookie|biszkopt|wafel|wafl|pierniczk'], ['🍬', 'sweets', 'cukierk|zelk|candy|lizak|guma do zucia|zelki'],
  ['🍿', 'sweets', 'chips|popcorn|paluszk|krakers|snack|nachos'], ['🍰', 'sweets', 'ciast(o|a)(?![a-z])|tort|cake|sernik|szarlotk|paczk'],
  // mrożonki
  ['🍦', 'frozen', 'lod(y|ow)(?![a-z])|ice cream'], ['🍕', 'frozen', 'pizz'], ['🥟', 'frozen', 'pierog|uszk|dumpling|kopytk'], ['🍟', 'frozen', 'frytk|fries'], ['🧊', 'frozen', 'mrozon|frozen|lod(?![a-z])'],
  // dom i chemia
  ['🧻', 'home', 'papier toalet|recznik|chusteczk|tissue|toilet|serwetk'], ['🪥', 'home', 'szczoteczk|pasta do zeb|nic dentyst|toothpaste|toothbrush|plyn do plukania ust'],
  ['🧼', 'home', 'mydl|soap|zel pod prysznic|plyn do mycia|plyn do nacz|zmywark|kapsulk|tabletk do zmyw|plyn do szyb'], ['🧴', 'home', 'szampon|odzywk|balsam|krem|dezodorant|antyperspir|shampoo|lotion|zel do'],
  ['🧽', 'home', 'gabk|gabek|sponge|scierk|zmywak|scierecz'], ['🧺', 'home', 'proszek|plyn do plukan|plyn do pran|kapsulki do pran|detergent|laundry'], ['🗑️', 'home', 'worki|worek|bags'],
  ['🧹', 'home', 'domestos|cif|ludwik|kret(?![a-z])|wc(?![a-z])|odkamieniacz|odplamiacz|clean'], ['🔋', 'home', 'bateri|batter|zarowk|bulb'], ['📦', 'home', 'foli|papier do piecz|reklamow|woreczk'],
  ['💊', 'home', 'lek(?![a-z])|leki|tabletk|apap|ibuprom|witamin|plaster|vitamin|syrop na'], ['🐾', 'home', 'karma|zwirek|kuwet|pet food|przysmak dla'], ['👶', 'home', 'pieluch|nappy|diaper'],
].map(([e, g, s]) => [e, g, new RegExp(`(^|[^a-z0-9])(${s})`)]);
function spec(name) {
  const t = norm(name);
  let best = null;
  for (const [e, g, re] of SPEC) {
    const m = re.exec(t); if (!m) continue;
    const at = m.index + m[1].length, len = m[2].length;
    if (!best || at < best.at || (at === best.at && len > best.len)) best = { e, g, at, len };
  }
  return best;
}
// Emoji pozycji: dokładna reguła, potem ogólny dział (np. 🥕), a jak nic nie pasuje – emoji listy
const catOf = (name) => (CATS().find(([, , , re]) => re.test(norm(name)) || re.test(String(name).toLowerCase())) || []);
const emojiOf = (name, list) => spec(name)?.e || catOf(name)[2] || list.emoji;
const aisleOf = (name) => spec(name)?.g || catOf(name)[0] || 'other';
const byOrder = (a, b) => (a.data.order ?? 1e12) - (b.data.order ?? 1e12) || (a.data.added || '').localeCompare(b.data.added || '') || a.data.name.localeCompare(b.data.name);

// Dodawanie pozycji: ta sama rzecz (np. „400 g kurczaka” z dwóch przepisów) nie dubluje wiersza,
// tylko zwiększa mnożnik qty na istniejącej pozycji (×2, ×3…); źródła (przepisy) się sumują.
// Z Kuchni (i domyślnie) trafia na listę bazową. Na bazowej (spożywczej) nowa rzecz staje za ostatnią
// podobną (owoc obok owoców, nabiał obok nabiału); jak podobnych nie ma – i na pozostałych listach – na koniec.
export async function addItems(names, from = '', list = MAIN) {
  const mine = db.list('shop').filter((r) => listOf(r) === list);
  const live = mine.filter((r) => !r.data.done).sort(byOrder).map((r) => ({ id: r.id, data: { ...r.data } }));
  const open = new Map(live.map((x) => [norm(x.data.name), x]));
  let next = Math.max(0, ...mine.map((r) => r.data.order || 0)) + 1;
  const seq = list === MAIN ? [...live] : null;
  const items = [], bumped = new Map();
  let more = 0;
  for (const n of names) {
    if (!n.trim()) continue;
    const k = norm(n), ex = open.get(k);
    if (ex) {
      ex.data.qty = (ex.data.qty || 1) + 1;
      if (from && !(ex.data.from || '').split(', ').includes(from)) ex.data.from = [ex.data.from, from].filter(Boolean).join(', ');
      if (ex.id) bumped.set(ex.id, ex);
      more++; continue;
    }
    const rec = { kind: 'shop', id: null, data: { name: n.trim(), qty: 1, done: false, doneAt: null, added: today(), from, list, order: next++ } };
    items.push(rec); open.set(k, rec);
    if (seq) {
      const g = aisleOf(rec.data.name);
      let at = -1;
      if (g !== 'other') for (let i = seq.length - 1; i >= 0; i--) if (aisleOf(seq[i].data.name) === g) { at = i; break; }
      if (at < 0) seq.push(rec); else seq.splice(at + 1, 0, rec);
    }
  }
  if (seq && items.length) {
    // przenumeruj kolejność; zapisujemy tylko te istniejące, którym się zmieniła
    seq.forEach((x, i) => {
      if (x.data.order === i + 1) return;
      x.data.order = i + 1;
      if (x.id) bumped.set(x.id, x);
    });
  }
  const all = [...items, ...[...bumped.values()].map((x) => ({ kind: 'shop', id: x.id, data: x.data }))];
  if (all.length) await db.saveMany(all);
  return { added: items.length, dup: more };
}


// Suma dla pozycji z ilością na początku: „400 g kurczaka” ×2 → „800 g”, „2 cebule” ×2 → „4”
const QUNIT = /^(g|kg|dag|ml|l|szt\.?|łyżk\w*|łyżeczk\w*|szklank\w*|opak\w*|puszk\w*|ząbk\w*|pęcz\w*|tbsp|tsp|cups?|oz|lb)$/i;
export function qtyTotal(name, qty) {
  const m = String(name).trim().match(/^(\d+(?:[.,]\d+)?)(?:\s*([^\s\d]+))?/);
  if (!m || qty < 2) return '';
  let n = Number(m[1].replace(',', '.')) * qty, unit = m[2];
  if (unit && /^(g|ml)$/i.test(unit) && n >= 1000) { n /= 1000; unit = unit.toLowerCase() === 'g' ? 'kg' : 'l'; } // 1200 g → 1,2 kg
  const val = (Math.round(n * 100) / 100).toString().replace('.', isPL() ? ',' : '.');
  return unit && QUNIT.test(unit) ? `${val} ${unit}` : val;
}


export function render(p = {}) {
  const lists = shopLists(), id = pickList(p), list = lists.find((x) => x.id === id);
  const every = db.list('shop');
  const all = every.filter((r) => listOf(r) === id);
  const open = all.filter((r) => !r.data.done).sort(byOrder);
  const done = all.filter((r) => r.data.done).sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || '') || b.updated_at - a.updated_at);
  const cnt = {}; for (const r of every) if (!r.data.done) cnt[listOf(r)] = (cnt[listOf(r)] || 0) + 1;
  // Opera (i Opera GX) ma interfejs rozpoznawania mowy, ale bez usługi, która go obsługuje – tam nie pokazujemy mikrofonu.
  const isOpera = /OPR\/|Opera|OPX/.test(navigator.userAgent);
  const speech = !isOpera && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const row = (r, drag) => `<li class="shop-item${r.data.done ? ' done' : ''}" data-id="${r.id}">
      ${drag ? `<span class="shop-drag" data-drag title="${L('Przeciągnij, żeby zmienić kolejność', 'Drag to reorder')}" aria-hidden="true"><svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></span>` : ''}
      <button class="tick${r.data.done ? ' on' : ''}" data-action="toggle" data-id="${r.id}" aria-label="${L('Kupione', 'Bought')}">${icon('check', 18)}</button>
      <span class="shop-emo" aria-hidden="true">${emojiOf(r.data.name, list)}</span>
      <button class="shop-name" data-action="edit" data-id="${r.id}"><span class="shop-line">${esc(r.data.name)}${(r.data.qty || 1) > 1 ? ` <span class="shop-x">×${r.data.qty}</span>${qtyTotal(r.data.name, r.data.qty) ? `<span class="shop-tot">${L('razem', 'total')} ${esc(qtyTotal(r.data.name, r.data.qty))}</span>` : ''}` : ''}</span>${r.data.from ? `<small>${esc(r.data.from)}</small>` : ''}</button></li>`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Lista', 'List')}</p><h1>${esc(M.pageTitle('zakupy', L('Zakupy', 'Shopping')))}</h1></div></header>
  <div class="shop-tabrow"><div class="seg block shop-tabs">${lists.map((x) => `<a href="#/zakupy?l=${encodeURIComponent(x.id)}" class="${x.id === id ? 'on' : ''}">${x.emoji} ${esc(x.name)}${cnt[x.id] ? ` <small class="shop-tn">${cnt[x.id]}</small>` : ''}</a>`).join('')}<button type="button" class="shop-newlist" data-action="new-list">${icon('plus', 16)} ${L('Nowa lista', 'New list')}</button></div><button type="button" class="icon-btn shop-editlist" data-action="edit-list" aria-label="${L('Edytuj listę', 'Edit list')}" title="${L('Edytuj listę', 'Edit list')}">${icon('edit', 18)}</button></div>
  <form class="card shop-add" data-form="add">
    <input name="t" placeholder="${list.main ? L('Co kupić? np. mleko, 2 jogurty i chleb', 'What to buy? e.g. milk, 2 yogurts and bread') : L(`Dopisz do listy „${esc(list.name)}”…`, `Add to “${esc(list.name)}”…`)}" autocomplete="off" enterkeyhint="done">
    ${speech ? `<button type="button" class="icon-btn mic" data-action="mic" aria-label="${L('Dyktuj', 'Dictate')}" title="${L('Dyktuj', 'Dictate')}"><svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ''}
    <button class="btn" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 18)}</button>
  </form>
  <p class="muted small shop-hint" data-hint>${speech ? L('Możesz wpisać albo podyktować kilka rzeczy naraz – rozdzielę je na osobne pozycje.', 'Type or dictate several things at once – I’ll split them into separate items.') : L(`Możesz wpisać kilka rzeczy naraz, po przecinku.${isOpera ? ' Dyktowanie: Win + H na komputerze albo mikrofon na klawiaturze telefonu – nawet bez przecinków rozdzielę rzeczy.' : ''}`, `You can type several things at once, separated by commas.${isOpera ? ' To dictate: Win + H on a computer or the mic on your phone keyboard – I’ll split items even without commas.' : ''}`)}</p>
  ${open.length ? `<p class="shop-sum"><b>${open.length}</b> ${L('do kupienia', 'to buy')}${open.length > 1 ? `<span class="muted small"> · ${L('przeciągnij za ⋮⋮, żeby ustawić kolejność', 'drag ⋮⋮ to set the order')}</span>` : ''}</p>` : ''}
  <section class="card shop-card">${open.length ? `<ul class="shop-list" data-sortable>${open.map((r) => row(r, open.length > 1)).join('')}</ul>`
    : emptyState(list.main ? L('Lista jest pusta. Dopisz coś albo dodaj składniki z przepisu w Kuchni.', 'The list is empty. Add something or add ingredients from a recipe in Kitchen.') : L(`Lista „${esc(list.name)}” jest pusta – dopisz pierwszą rzecz powyżej.`, `“${esc(list.name)}” is empty – add the first thing above.`))}</section>
  ${done.length ? `<details class="card shop-done"><summary class="row-between"><h3>${L('Kupione', 'Bought')} <span class="muted">${done.length}</span></h3></summary>
    <p class="muted small">${L('Odhacz ponownie, żeby wróciło na listę.', 'Untick to put it back on the list.')}</p>
    <ul class="shop-list">${done.slice(0, 100).map((r) => row(r, false)).join('')}</ul>
    <div class="form-actions"><button class="btn ghost danger" data-action="clear">${icon('trash', 16)} ${L(`Wyczyść kupione (${done.length})`, `Clear bought (${done.length})`)}</button></div></details>` : ''}`;
}

function editModal(r, ctx) {
  const lists = shopLists(), cur = listOf(r);
  openModal(`<h2>${itemTitle(r.data.name, L('Edytuj pozycję', 'Edit item'))}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.data.name)}" placeholder="${L('np. mleko', 'e.g. milk')}" required></label>
    <label>${L('Ilość', 'Quantity')}<input name="qty" type="number" min="1" max="99" inputmode="numeric" value="${r.data.qty || 1}"></label>
    ${lists.length > 1 ? `<label>${L('Lista', 'List')}<select name="list">${lists.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${x.emoji} ${esc(x.name)}</option>`).join('')}</select></label>` : ''}
    ${r.data.from ? `<p class="muted small">${L('Z przepisu', 'From recipe')}: ${esc(r.data.from)}</p>` : ''}
    <p class="muted small">${L('Dodane', 'Added')} ${fmtDate(r.data.added || today())}</p>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const el = e.target.elements;
        const name = el.namedItem('name').value.trim();
        const qty = Math.min(99, Math.max(1, Math.round(Number(el.namedItem('qty').value) || 1)));
        const list = el.namedItem('list')?.value || cur;
        // przeniesiona na inną listę – ląduje na jej końcu
        const order = list === cur ? r.data.order : Math.max(0, ...db.list('shop').filter((x) => listOf(x) === list).map((x) => x.data.order || 0)) + 1;
        await db.save('shop', { ...r.data, name, qty, list, order }, r.id); closeModal(); ctx.rerender();
        const to = lists.find((x) => x.id === list)?.name || '';
        savedToast(list === cur ? '' : L(`Przeniesiono na listę „${to}”`, `Moved to “${to}”`));
      };
      m.querySelector('[data-del]').onclick = async () => { if (!confirm(L('Usunąć tę pozycję z listy?', 'Delete this item from the list?'))) return; await db.remove(r.id); closeModal(); ctx.rerender(); deletedToast(); };
    },
  });
}

// Nowa lista / edycja listy (nazwa, emoji; dodatkowe listy można usunąć razem z pozycjami)
const EMOJIS = ['🛒', '🎲', '🏠', '🎁', '📚', '👕', '💻', '🌱', '🧸', '🎮', '🍷', '📝'];
function listModal(list, ctx) {
  const isNew = !list;
  const l = list || { name: '', emoji: '📝' };
  openModal(`<h2>${isNew ? L('Nowa lista', 'New list') : itemTitle(l.name, L('Edytuj listę', 'Edit list'))}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(l.name)}" placeholder="${L('np. Planszówki, Do domu, Prezenty', 'e.g. Board games, Home, Gifts')}" maxlength="40" required></label>
    <label>${L('Emoji', 'Emoji')}</label><div class="chips shop-emojis">${EMOJIS.map((e) => `<button type="button" class="chip${e === l.emoji ? ' on' : ''}" data-emo="${e}">${e}</button>`).join('')}</div>
    <input type="hidden" name="emoji" value="${esc(l.emoji)}">
    ${l.main ? `<p class="muted small">${L('To lista bazowa – tu trafiają składniki dodane z przepisów w Kuchni.', 'This is the base list – ingredients added from recipes in Kitchen go here.')}</p>` : ''}
    <div class="form-actions">${!isNew && !l.main ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń listę', 'Delete list')}</button>` : ''}<button class="btn">${isNew ? L('Utwórz', 'Create') : L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      if (isNew) setTimeout(() => f.elements.namedItem('name').focus(), 50);
      m.querySelectorAll('[data-emo]').forEach((b) => b.addEventListener('click', () => { f.elements.namedItem('emoji').value = b.dataset.emo; m.querySelectorAll('[data-emo]').forEach((x) => x.classList.toggle('on', x === b)); }));
      f.onsubmit = async (e) => {
        e.preventDefault();
        const name = f.elements.namedItem('name').value.trim(), emoji = f.elements.namedItem('emoji').value || '📝';
        if (!name) return;
        const s = M.settings();
        if (l.main) await db.saveSettings({ ...s, shopMain: { name, emoji } });
        else if (isNew) {
          const id = `l${Date.now().toString(36)}`;
          await db.saveSettings({ ...s, shopLists: [...(s.shopLists || []), { id, name, emoji }] });
          try { localStorage.setItem(LAST, id); } catch { /* brak */ }
          closeModal(); savedToast(L(`Utworzono listę „${name}”`, `Created “${name}”`)); location.hash = `#/zakupy?l=${id}`; return;
        } else await db.saveSettings({ ...s, shopLists: (s.shopLists || []).map((x) => (x.id === l.id ? { ...x, name, emoji } : x)) });
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        const items = db.list('shop').filter((r) => listOf(r) === l.id);
        if (!confirm(items.length ? L(`Usunąć listę „${l.name}” razem z ${items.length} ${plural(items.length, 'pozycją', 'pozycjami', 'pozycjami')}?`, `Delete “${l.name}” with ${items.length} ${items.length === 1 ? 'item' : 'items'}?`) : L(`Usunąć listę „${l.name}”?`, `Delete “${l.name}”?`))) return;
        for (const r of items) await db.remove(r.id);
        const s = M.settings();
        await db.saveSettings({ ...s, shopLists: (s.shopLists || []).filter((x) => x.id !== l.id) });
        try { localStorage.setItem(LAST, MAIN); } catch { /* brak */ }
        closeModal(); deletedToast(); location.hash = '#/zakupy?l=main';
      });
    },
  });
}

// Przeciąganie za uchwyt ⋮⋮ (mysz i dotyk) – kolejność zapisujemy w polu order
function bindDrag(ul) {
  ul.addEventListener('pointerdown', (e) => {
    const h = e.target.closest('[data-drag]'); if (!h) return;
    e.preventDefault();
    const li = h.closest('li');
    li.classList.add('dragging'); ul.classList.add('sorting');
    // nasłuch na oknie (nie na uchwycie): przestawienie wiersza w DOM zrywa przechwycenie wskaźnika
    let raf = 0, y = e.clientY;
    const place = () => {
      const after = [...ul.children].filter((x) => x !== li).find((x) => { const r = x.getBoundingClientRect(); return y < r.top + r.height / 2; });
      if (after) { if (li.nextElementSibling !== after) ul.insertBefore(li, after); } else if (ul.lastElementChild !== li) ul.appendChild(li);
    };
    // przy krawędzi ekranu przewijamy, żeby dało się przenieść daleko
    const tick = () => { const d = y < 80 ? -10 : y > innerHeight - 120 ? 10 : 0; if (d) { scrollBy(0, d); place(); } raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    const move = (ev) => { y = ev.clientY; place(); };
    const up = async () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      li.classList.remove('dragging'); ul.classList.remove('sorting');
      const changed = [];
      [...ul.children].forEach((x, i) => { const r = db.get(x.dataset.id); if (r && r.data.order !== i + 1) changed.push({ kind: 'shop', id: r.id, data: { ...r.data, order: i + 1 } }); });
      if (changed.length) await db.saveMany(changed);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  });
}

export function mount(el, p, ctx) {
  const f = el.querySelector('[data-form="add"]');
  if (p.add) { setTimeout(() => f.elements.namedItem('t').focus(), 50); history.replaceState(null, '', `#/zakupy?l=${encodeURIComponent(curList)}`); }
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const items = splitItems(f.elements.namedItem('t').value);
    if (!items.length) return;
    const { dup } = await addItems(items, '', curList);
    ctx.rerender();
    if (dup) toast(L(`Już było na liście – zwiększono ilość: ${dup}`, `Already on the list – quantity increased: ${dup}`));
    document.querySelector('#view [data-form="add"] input')?.focus();
  });
  const ul = el.querySelector('[data-sortable]');
  if (ul) bindDrag(ul);
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'mic') { dictate(el, ctx); return; }
    if (a === 'new-list') { listModal(null, ctx); return; }
    if (a === 'edit-list') { listModal(shopLists().find((x) => x.id === curList), ctx); return; }
    if (a === 'clear') {
      const done = db.list('shop').filter((r) => r.data.done && listOf(r) === curList);
      if (!confirm(L(`Usunąć kupione (${done.length})? Tego nie da się cofnąć.`, `Delete ${done.length} bought ${done.length === 1 ? 'item' : 'items'}? This can’t be undone.`))) return;
      for (const r of done) await db.remove(r.id);
      ctx.rerender(); toast(L('Wyczyszczono kupione', 'Cleared bought items'));
      return;
    }
    const r = db.get(t.dataset.id);
    if (!r) return;
    if (a === 'toggle') {
      const done = !r.data.done;
      t.closest('li')?.classList.add('leaving');
      // odznaczenie kupionego, gdy ta sama rzecz już czeka na tej liście → łączymy ilości zamiast dublować
      const twin = !done && db.list('shop').find((x) => x.id !== r.id && !x.data.done && listOf(x) === listOf(r) && norm(x.data.name) === norm(r.data.name));
      if (twin) { await db.save('shop', { ...twin.data, qty: (twin.data.qty || 1) + (r.data.qty || 1) }, twin.id); await db.remove(r.id); setTimeout(() => ctx.rerender(), 180); return; }
      await db.save('shop', { ...r.data, done, doneAt: done ? new Date().toISOString() : null }, r.id);
      setTimeout(() => ctx.rerender(), 180);
    } else if (a === 'edit') editModal(r, ctx);
  });
}

// Dyktowanie: Web Speech API (Chrome na Androidzie i komputerze; mowa jest rozpoznawana przez usługę Google przeglądarki)
let rec = null;
function dictate(el, ctx) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  const btn = el.querySelector('[data-action="mic"]'), hint = el.querySelector('[data-hint]');
  if (rec) { rec.stop(); return; }
  rec = new SR();
  rec.lang = getLang() === 'pl' ? 'pl-PL' : (M.settings().shopLang || 'en-GB');
  rec.interimResults = true;
  rec.continuous = false;
  let finalText = '', gotAny = false, err = '';
  const noResult = setTimeout(() => { if (!gotAny && rec) { err = 'silent'; rec.abort(); } }, 9000); // przeglądarka nic nie zwraca
  btn.classList.add('rec');
  hint.textContent = L('Słucham… powiedz np. „mleko, jajka i chleb”', 'Listening… say e.g. “milk, eggs and bread”');
  rec.onresult = (e) => {
    let interim = '';
    gotAny = true;
    for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' '; else interim += e.results[i][0].transcript; }
    hint.textContent = `🎙 ${finalText}${interim}`;
  };
  rec.onerror = (e) => { err = e.error; };
  rec.onend = async () => {
    clearTimeout(noResult);
    const msg = { 'not-allowed': L('Brak zgody na mikrofon – zezwól w ustawieniach strony.', 'Microphone permission denied – allow it in the site settings.'), 'service-not-allowed': L('Ta przeglądarka nie obsługuje dyktowania. Działa w Chrome i Edge.', 'This browser doesn’t support dictation. It works in Chrome and Edge.'), network: L('Dyktowanie potrzebuje internetu (rozpoznawanie mowy działa na serwerze przeglądarki).', 'Dictation needs the internet (speech is recognised by the browser’s server).'), 'audio-capture': L('Nie znaleziono mikrofonu.', 'No microphone found.'), 'no-speech': L('Nic nie słychać – spróbuj jeszcze raz.', 'Didn’t hear anything – try again.'), silent: L('Przeglądarka nie zwraca rozpoznanego tekstu. Dyktowanie działa w Chrome i Edge.', 'The browser returns no recognised text. Dictation works in Chrome and Edge.') }[err];
    if (msg) { btn.classList.remove('rec'); rec = null; hint.textContent = msg; return; }
    btn.classList.remove('rec'); rec = null;
    const items = splitItems(finalText);
    if (!items.length) return;
    const { added, dup } = await addItems(items, "", curList);
    ctx.rerender();
    toast(L(`Dodano: ${added}${dup ? ` (zwiększono ilość: ${dup})` : ''}`, `Added: ${added}${dup ? ` (quantity increased: ${dup})` : ''}`), 3000);
  };
  rec.start();
}
