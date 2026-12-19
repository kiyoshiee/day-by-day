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

// Dzielenie podyktowanego/wklejonego tekstu na pozycje. Zawsze: przecinki, średniki, nowe linie.
// Spójniki („i”, „oraz”, „and”…) dzielą tylko na liście spożywczej i tylko gdy po obu stronach jest
// rozpoznany produkt („mleko i chleb” → 2 pozycje, „Kupcy i Budowniczowie” → 1). Na własnych listach
// (planszówki, prezenty…) tytuły zostają w całości – rozdziela tylko przecinek.
const CONJ = /(\s+(?:i|oraz|a także|a takze|and|plus|potem|jeszcze)\s+)/i;
const known = (s) => !!spec(s) || isProduct(s);
// Bilans nawiasów w kawałku tekstu („(po 100 g)” → 0, „(po” → 1) – w nawiasie nigdy nie dzielimy
const parenDelta = (s) => (s.match(/[([]/g) || []).length - (s.match(/[)\]]/g) || []).length;
function splitConj(chunk) {
  const parts = chunk.split(CONJ), out = [parts[0]];
  let depth = parenDelta(parts[0]);
  for (let k = 1; k < parts.length; k += 2) {
    const next = parts[k + 1] || '';
    if (depth <= 0 && known(out[out.length - 1]) && known(next)) out.push(next);
    else out[out.length - 1] += parts[k] + next;
    depth += parenDelta(next);
  }
  return out;
}
// Podział na separatorach (przecinek, średnik, nowa linia, kropka ze spacją), ale nie w nawiasie
// i nie w liczbie dziesiętnej („1,5 kg” zostaje w całości).
function splitTop(t) {
  const out = [];
  let cur = '', depth = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '(' || ch === '[') depth++;
    else if ((ch === ')' || ch === ']') && depth > 0) depth--;
    const sep = depth === 0 && (ch === ';' || ch === '\n'
      || (ch === ',' && !(/\d/.test(t[i - 1] || '') && /\d/.test(t[i + 1] || '')))
      || (ch === '.' && /\s/.test(t[i + 1] || '') && !/\d/.test(t[i - 1] || '')));
    if (sep) { out.push(cur); cur = ''; } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}
export function splitItems(text, list = MAIN) {
  let t = ` ${String(text || '').trim()} `;
  // słowo "przecinek" z dyktowania = przecinek
  t = t.replace(/\s+(przecinek|kropka|comma)\b/gi, ',');
  // polecenie na początku („dodaj mleko”) – tylko całe słowo, żeby nie uciąć „Kupcy…”, „Addams…”
  t = t.replace(/^\s*(wpisz|dodaj|dopisz|kupić|kupic|kup|add|put|buy)(?=[\s:,]|$)( mi)?( na listę| do listy| na liste| to the list| on the list)?( zakupów| zakupow)?[:,]?\s*/i, ' ');
  const grocery = list === MAIN;
  return splitTop(t)
    .flatMap((c) => (grocery ? splitConj(c).flatMap(smartSplit) : [c]))
    .map((s) => s.trim().replace(/[.!?]$/, ''))
    .filter((s) => s.length > 0)
    .map((s) => s.charAt(0).toUpperCase() + s.slice(1));
}

// Dyktowanie bez przecinków ("ręcznik papierowy 2 sztuki chleb herbatę"): nowa pozycja zaczyna się
// od rozpoznanego produktu albo liczby; przymiotniki i "2 sztuki" doklejamy do poprzedniej rzeczy.
const FILLER = /^(dobra|dobrze|okej|ok|no|to|yyy|eee|więc|wiec|tak|tylko|jeszcze|potrzebuję|potrzebuje|kupić|kupic|weź|wez)$/i;
const UNIT = /^(szt|sztuk[ia]?|sztukę|opak|opakowani[ae]|opakowań|paczk[aię]|paczek|kg|kilo|g|gram|gramów|dekagram|deko|l|litr[ayów]*|ml|butelk[aię]|butelek|puszk[aię]|puszek|słoik[ia]?|słoików|kostk[aię]|kostek|bochen\w*|pęcz\w*|pieces?|packs?|bottles?|cans?)$/i;
const ADJ = /(owy|owa|owe|owej|owych|ny|na|ne|ni|nych|ski|ska|skie|ckie|cki|cka|ąś|aś|ą|ego|ej|ym)$/i;
// Ogólne działy dopasowujemy od początku słowa („sokół” to nie sok, „piwnica” to nie piwo)
let CRE = null;
const catRes = () => (CRE ||= CATS().map(([k, , e, re]) => [k, null, e, new RegExp(`(?:^|[^a-ząćęłńóśźż0-9])(?:${re.source})`)]));
const isProduct = (w) => catRes().some(([, , , re]) => re.test(norm(w)) || re.test(w.toLowerCase()));
function smartSplit(chunk) {
  const words = chunk.trim().split(/\s+/).filter(Boolean);
  while (words.length && FILLER.test(words[0])) words.shift();
  if (words.length < 4) return [words.join(' ')];
  const out = [];
  let cur = [], hasProduct = false, depth = 0;
  const bare = (s) => (s || '').replace(/^[([]+|[)\].,;:!?]+$/g, ''); // „g)” → „g”, „(2” → „2”
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    // Wszystko w nawiasie („(po 100 g)”, „(bez soli)”) należy do bieżącej pozycji
    if (depth > 0 || /[([]/.test(w)) { cur.push(w); depth = Math.max(0, depth + parenDelta(w)); continue; }
    if (/^\d+([.,]\d+)?$/.test(bare(w))) {
      // „po 100 g”, „x 2”, „2 sztuki” – liczba opisuje poprzednią rzecz, nie zaczyna nowej
      if (cur.length && /^(po|x|×|każd\w*|kazd\w*|each|á|à)$/i.test(bare(words[i - 1]))) { cur.push(w); continue; }
      if (UNIT.test(bare(words[i + 1])) && cur.length) { cur.push(w, words[i + 1]); i++; continue; } // "2 sztuki" do poprzedniej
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
// Licznik w menu: rzeczy do kupienia na ostatnio otwartej liście (inne listy, np. „kiedyś” – planszówki, nie zawyżają)
export function shopCount() {
  const ids = shopLists().map((x) => x.id);
  let id = null; try { id = localStorage.getItem(LAST); } catch { /* brak */ }
  if (!ids.includes(id)) id = MAIN;
  const n = db.list('shop').filter((r) => !r.data.done && listOf(r) === id).length;
  return { n, name: shopLists().find((x) => x.id === id)?.name || '' };
}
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
  ['🧃', 'drinks', 'sok|soki|soczek|juice|nektar|kompot|smoothie|kubus|tymbark'],
  ['💧', 'drinks', 'wod[aey](?![a-z])|woda|water|mineral|zywiec zdr|cisowianka|muszynianka|nalecz'],
  ['🍷', 'drinks', 'win(o|a|em)(?![a-z])|wine|sangri|grzaniec'],
  ['🍾', 'drinks', 'prosecco|szampan|szampa|cava(?![a-z])|champagne|musujac'],
  ['🥃', 'drinks', 'wodk|whisk|rum(?![a-z])|gin(?![a-z])|likier|nalewk|brandy|koniak|tequil|vodka|jager|aperol|bimber|cytrynowk|zoladkow|amaretto|bourbon'],
  ['🍺', 'drinks', 'piw|beer|cydr|cider|radler|lager|ipa(?![a-z])|tyskie|zywiec(?! zdr)|lech(?![a-z])|okocim|heineken|warka|perla'],
  ['☕', 'drinks', 'kaw(a|y|e|ka|ke|ki)(?![a-z])|coffee|espresso|cappuccino|latte|nescafe|jacobs|tchibo|kapsulki do kaw|filtr do kaw|filtry do kaw'],
  ['🍵', 'drinks', 'herbat|tea(?![a-z])|yerba|matcha|rumian|melis|mieta do picia|napar|lipton|earl grey|zielona herbat'],
  ['🥤', 'drinks', 'cola|pepsi|napoj|lemoniad|sprite|fanta|energetyk|tonic|oranzad|soda(?! oczysz)|izoton|red bull|redbull|monster|tiger|kombucha|mirinda|7up|schweppes|oshee|ice tea|lipton ice|kubus play'],
  ['🧋', 'drinks', 'bubble tea|mrozona kaw|kawa mrozon'],
  // nabiał i lodówka
  ['🥛', 'dairy', 'mlek|mleczk|milk|kefir|maslank|jogurt|yog|smietan|smietank|cream|skyr|zsiadl|ayran|danio|monte|actimel|jogobell|serek homo|maslank|napoj owsian|napoj sojow|napoj migdal|alpro'],
  ['🧀', 'dairy', 'ser(?![wc])|serek|serki|twarog|mozzarell|parmezan|parmigian|grana padano|feta|gouda|cheese|halloumi|camembert|brie|ricott|mascarpone|cheddar|edam|emmental|gorgonzol|oscypek|burrata|hochland|almette|philadelphi|bryndz|korycin|salami serow'],
  ['🧈', 'dairy', 'masl(o|a|em)(?![a-z])|butter|margaryn|smalec|ghee|delma|rama(?![a-z])|kasia?(?![a-z])'],
  ['🥚', 'dairy', 'jaj|egg'],
  ['🧆', 'dairy', 'hummus|falafel|tofu|tempeh|seitan|pasta z ciecierz|pasta kanapk|pasta jajeczn|pasta z tunczyk'],
  ['🥗', 'dairy', 'salatk|surowk|coleslaw|gotowa salat'],
  // pieczywo
  ['🍞', 'bread', 'chleb|pieczyw|bread|tost|grahamk|razow|pumpernik|pieczywo chrupk|wasa'],
  ['🥖', 'bread', 'bagiet|baguet|bulk(?! tart)|bulecz|kajzer|roll|ciabat|weka|paryzank|kajzerk|hot dog bulk'],
  ['🥨', 'bread', 'precel(?!k)|pretzel'], ['🥯', 'bread', 'bajgiel|bajgl|bagel|obwarzan'],
  ['🥐', 'bread', 'rogal|croissant|drozdzowk|jagodzian|cynamonk|strucl|chalk'],
  ['🫓', 'bread', 'tortill(?!a chip)|wrap|pita|lawasz|naan|podplomyk|placki tortill'],
  // mięso i ryby
  ['🍗', 'meat', 'kurcz|piers|udk|udzik|skrzyd|indyk|chicken|turkey|drob|nugget|kaczk|kaczka|gesi|ges(?![a-z])|podudzi|cwiartk'],
  ['🥩', 'meat', 'mies(o|a|em|ny|na|ne)(?![a-z])|miesn|mielon|wolow|wieprz|schab|karkow|poledwic(?! sopock)|beef|pork|steak|stek|cielec|jagnie|baranin|rostbef|antrykot|zeberk|zebra(?![a-z])|golonk|watrob|watrobk|podrob|gulasz|tatar|burger|kotlet|rozbratel|lopatk|szponder|ligaw|krolik|dziczyzn|sarnin|mieso mielon'],
  ['🥓', 'meat', 'boczek|boczk|bacon|slonin|pancetta|guanciale|skwark'],
  ['🌭', 'meat', 'kielbas|kielbask|parow|sausage|hot dog|kaszank|kiszk|frankfurter|chorizo|bialej kielbas|biala kielbas|serdelk|kabanos'],
  ['🍖', 'meat', 'szynk|ham(?![a-z])|salam|wedlin|pasztet|poledwica sopock|mortadel|prosciutto|baleron|krakowsk|mielonk|salceson|galart|zimne nogi|pieczen|bresaol|parmen'],
  ['🐟', 'meat', 'ryb|losos|tunczyk|dorsz|makrel|sledz|pstrag|fish|salmon|tuna|cod(?![a-z])|halibut|mintaj|morszczuk|tilapi|panga|sardyn|szprot|karp|sandacz|okon|szczupak|paluszki rybne|surimi|kawior|ikra|anchois|sushi'],
  ['🦐', 'meat', 'krewet|shrimp|prawn|owoce morza|kalmar|malz|osmiornic|homar|krab|ostryg|langust|przegrzebk'],
  // owoce
  ['🍎', 'veg', 'jabl|apple|szarlotk do piecz'], ['🍌', 'veg', 'banan'], ['🍋', 'veg', 'cytryn|limonk|lemon|lime(?![a-z])'],
  ['🍊', 'veg', 'pomarancz|mandaryn|klementyn|orange|grejpfrut|grapefruit|pomelo|pomel'], ['🍐', 'veg', 'grusz|pear'],
  ['🍇', 'veg', 'winogr|grape'], ['🍓', 'veg', 'truskaw|poziomk|malin|strawberr|raspberr|jezyn|porzeczk|agrest|zurawin|cranberr|owoce lesn'],
  ['🫐', 'veg', 'borowk|jagod|blueberr|aroni|czarny bez'], ['🍒', 'veg', 'wisn|czeresn|cherr'],
  ['🍉', 'veg', 'arbuz|watermelon'], ['🍈', 'veg', 'melon'], ['🍑', 'veg', 'brzoskwin|nektaryn|morel|peach|apricot|sliwk|sliwek|plum|renklod|wegierk'],
  ['🥭', 'veg', 'mango|papaj|marakuj|liczi|granat|kaki(?![a-z])|persymon|figa|figi|pitahaj|smoczy owoc|karambol|physalis|miechunk'],
  ['🍍', 'veg', 'ananas|pineapple'], ['🥝', 'veg', 'kiwi'], ['🥥', 'veg', 'kokos|coconut'], ['🥑', 'veg', 'awokad|avocado'],
  ['🍏', 'veg', 'owoc(?! morz)|fruit'],
  // warzywa
  ['🍅', 'veg', 'pomidor|tomato'], ['🥒', 'veg', 'ogor|ogork|cucumber|korniszon|cukini|zucchini|kabacz|patison'],
  ['🧅', 'veg', 'cebul|onion|szalotk|por(?![a-z])|pora(?![a-z])|pory(?![a-z])|dymk'], ['🧄', 'veg', 'czosn|garlic'],
  ['🥔', 'veg', 'ziemniak|ziemniacz|kartofl|batat|potato|pyry|mlode ziemn'],
  ['🥕', 'veg', 'marchew|marchw|marchewk|carrot|pietruszk|seler|pasternak|burak|buracz|botwin|rzodkiew|rzodkiewk|rzepa|topinambur|kalarep|warzywa na zup|wloszczyzn'],
  ['🫑', 'veg', 'papryk(?! slodk| ostr| wedzon| mielon| w proszk)|pepper(?! corn)'], ['🌶️', 'veg', 'chili|chilli|jalapen|papryczk|habanero|peperoncin'],
  ['🥬', 'veg', 'salat|rukol|szpinak|kapust|jarmuz|roszpon|lettuce|spinach|kale(?![a-z])|cabbage|endyw|cykori|radicchio|pak choi|lodowa|rzymsk|mix salat'],
  ['🥦', 'veg', 'brokul|kalafior|broccoli|cauliflower|brukselk|romanesco'], ['🍆', 'veg', 'baklaz|eggplant'],
  ['🌱', 'veg', 'szparag|kielk|rzezuch|asparagus|sprouts|microgreen'],
  ['🍄', 'veg', 'pieczark|grzyb|mushroom|boczniak|kurk(?![a-z])|kurki|borowik|podgrzyb|shiitake|portobello|kanie'],
  ['🌽', 'veg', 'kukurydz|corn(?![a-z])'], ['🫛', 'veg', 'groszek|fasolk|edamame|bob(?![a-z])|strak|cukrow groszek'],
  ['🌿', 'veg', 'koper|koperk|natk|szczypior|bazyli|kolendr|miet|rozmaryn|tymianek|herb|lubczyk|estragon|szalwi|melisa swiez|ziola swiez|swieze ziol'],
  ['🫚', 'veg', 'imbir|ginger'], ['🎃', 'veg', 'dyni|dynia|pumpkin|hokkaido'], ['🫒', 'veg', 'oliwk|olives|kapary'],
  ['🥦', 'veg', 'warzyw|veg(?![a-z])'],
  // spiżarnia
  ['🍝', 'dry', 'makaron|spaghetti|penne|fusilli|tagliatell|pasta(?! do z| z | kanap| jajecz)|lasagn|lazank|gnocchi|kluski|nitki|swiderk|kokardk|farfalle|rigatoni|ravioli|tortellini|muszelk|kolanka|lane kluski|lazanki'],
  ['🍜', 'dry', 'zupk|ramen|noodle|udon|soba(?![a-z])|makaron ryzow|makaron sojow|chinsk'],
  ['🍚', 'dry', 'ryz|rice|kasz(?!k)|kuskus|quinoa|komos|bulgur|jaglan|gryczan|peczak|manna|amarant|risotto|arborio|basmati|jasmin'],
  ['🥣', 'dry', 'platk|owsian|musli|granol|cornflak|otreb|kaszk|cheerio|nesquik|cini minis|chrupki sniad|sniadaniow'],
  ['🌾', 'dry', 'mak[ai](?![a-z])|flour|drozdz|proszek do piecz|soda oczysz|bulka tart|bulki tart|panierk|zelatyn|skrobi|maizen|mak(?![a-z])|kakao do piecz|cukier puder|cukier waniliow|aromat|barwnik'],
  ['🧂', 'dry', 'sol(?![a-z])|soli(?![a-z])|salt|pieprz|przypraw|cynamon|papryka slodk|papryka ostr|papryka wedzon|papryka mielon|kurkum|oregano|majeranek|vegeta|curry|ziele angielsk|lisc laur|liscie laur|galk|kmin|gozdzik|anyz|kardamon|czosnek granul|czosnek w proszk|ziola prowans|bazylia suszon|garam|zatar|chili w proszk|lubczyk suszon|kostki rosol|kostka rosol|kucharek|maggi|knorr|fix(?![a-z])'],
  ['🍬', 'dry', 'cukier(?!k| puder| waniliow)|sugar|slodzik|ksylitol|erytrytol|stewi|ksylit'],
  ['🫒', 'dry', 'oliw(?!k)|olej(?!ek)|oil'],
  ['🥫', 'dry', 'puszk|koncentrat|passat|fasol(?!k)|ciecierzyc|soczewic|bulion|rosol|konserw|ketchup|musztard|majonez|sos|ocet|vinegar|sauce|mayo|pesto|chrzan|sriracha|tabasco|teriyaki|sojow|przecier|pomidory z puszk|pomidory w puszc|krojone pomidor|pulpa|zupa|zupy|gotowe dan|sloik|pikle|kiszon|ogorki konserw|kukurydza konserw|groszek konserw|tunczyk w puszc|mleczko kokos|mleko kokos|curry pasta|pasta curry|pasta tahini|tahini|harissa|ajvar|salsa|dip'],
  ['🍯', 'dry', 'miod|honey|dzem|jam(?![a-z])|nutell|powidl|syrop(?! na| przeciw)|marmolad|konfitur|krem czekolad|krem orzech|krem kakao|krem pistacj|syrop klon|agaw'],
  ['🥜', 'dry', 'orzech|orzesz|migdal|nerkow|pistacj|nuts|almond|pestk|slonecznik|maslo orzech|peanut|nasion|siemie|chia|sezam|len(?![a-z])|laskow|wloskie|pekan|makadami|brazylijsk'],
  ['🌰', 'dry', 'rodzynk|suszon|daktyl|kasztan|bakali|zurawina suszon|morele suszon|sliwki suszon|figi suszon|mieszanka studenck'],
  ['🍮', 'dry', 'budyn|kisiel|galaretk|pudding|deser w proszk|panna cott'],
  // słodycze i przekąski
  ['🍫', 'sweets', 'czekolad|chocolate|baton|praliny|kakao(?! do piecz)|cocoa|snickers|twix|kitkat|kit kat|milka|wedel|grzesk|kinder|prince polo|princessa|bounty|lion(?![a-z])|ptasie mlecz|raffaello|ferrero|merci|toblerone|m&m|mars(?![a-z])|knoppers|duplo'],
  ['🍪', 'sweets', 'ciastk|ciasteczk|herbatnik|cookie|biszkopt|wafel|wafl|pierniczk|piernik|oreo|delicj|petitk|markiz|hit(?![a-z])|leibniz|belvita|krakersy slodk|sezamk|kruche'],
  ['🍬', 'sweets', 'cukierk|zelk|candy|lizak|guma do zucia|guma(?![a-z])|gumy|haribo|landrynk|krowk|mentos|tic tac|michalk|irysk|pianki|marshmallow|chalw|lukrecj'],
  ['🍿', 'sweets', 'chips|czips|popcorn|paluszk(?! rybn)|krakers|snack|nachos|chrupk(?! sniad)|precelk|lays|pringles|crunchips|doritos|prazynk|tortilla chip|chrupiace|krazki cebul'],
  ['🍰', 'sweets', 'ciast(o|a)(?![a-z])|tort|cake|sernik|szarlotk|babk|brownie|eklerk|tiramisu|makowiec|keks|beza|bezy|donut|paczek(?![a-z])|ptys|napoleonk|karpatk|rurk'],
  ['🧁', 'sweets', 'babeczk|muffin|cupcake|magdalenk'], ['🧇', 'sweets', 'gofr|waffle'], ['🥞', 'sweets', 'nalesnik|pancake|placki|racuch|omlet'],
  // mrożonki
  ['🍦', 'frozen', 'lod(y|ow)(?![a-z])|ice cream|sorbet|gelato|magnum|rozek|algida|zielona budk|koral|grycan'],
  ['🍕', 'frozen', 'pizz|zapiekank|casero|feliciana'], ['🥟', 'frozen', 'pierog|uszk|dumpling|kopytk|knedl|kluski slask|pyzy|gyoza|pelmen|kolduny|krokiet|nalesniki z'],
  ['🍟', 'frozen', 'frytk|fries|talarki|ziemniaczki z piek|pieczone ziemn'], ['🧊', 'frozen', 'mrozon|frozen|lod(?![a-z])|lodu(?![a-z])|na patelni|mieszanka warzyw|bukiet warzyw'],
  // dom, chemia, kosmetyki
  ['🧻', 'home', 'papier(?!os| do piecz| do drukark| sniadaniow| sciern)|papier toalet|recznik|chusteczk|tissue|toilet|serwet|ligni|reczniki papier|velvet|regina|foxy'],
  ['🪥', 'home', 'szczoteczk|pasta do zeb|nic dentyst|toothpaste|toothbrush|plyn do plukania ust|wykalacz|listerin|colgate|elmex|sensodyne|blend a med|aquafresh|irygator'],
  ['🧼', 'home', 'mydl|soap|zel pod prysznic|plyn do mycia|plyn do nacz|zmywark|kapsulk(?! do pran| do kaw)|tabletki do zmyw|tabletka do zmyw|plyn do szyb|fairy|ludwik|pur(?![a-z])|finish|sol do zmyw|nablyszczacz|plyn do rak|dove|palmolive|luksja'],
  ['🧴', 'home', 'szampon|odzywk|balsam|krem(?! czekolad| orzech| kakao| pistacj)|dezodorant|antyperspir|shampoo|lotion|zel do (?!pran|gol)|perfum|woda toaletow|tonik|micel|demakijaz|wacik|patyczk|kosmetyk|maseczk|serum|olejek|spf|filtr przeciwsl|nivea|garnier|ziaja|lakier|pianka do wlos|zel do wlos|plyn do soczew|pomadk|szminka|tusz do rzes|podklad|puder(?![a-z])'],
  ['🪒', 'home', 'maszynk|golark|ostrz|zyletk|pianka do gol|zel do gol|razor|gillette|wkladki do maszynk'],
  ['🌸', 'home', 'podpask|tampon|wkladk(?! do maszynk)|kubeczek menstr|always|bella(?![a-z])'],
  ['🧽', 'home', 'gabk|gabek|sponge|scierk|zmywak|scierecz|druciak|mop|scierka|rekawiczk|rekawice gum'],
  ['🧺', 'home', 'proszek(?! do piecz)|plyn do plukan|plyn do pran|kapsulki do pran|zel do pran|detergent|laundry|perwoll|vizir|ariel|persil|lenor|vanish|odplamiacz|chusteczki do pran|wybielacz|krochmal'],
  ['🗑️', 'home', 'worki|worek|bags|smieci|na smiec'],
  ['🧹', 'home', 'domestos|cif(?![a-z])|kret(?![a-z])|wc(?![a-z])|odkamieniacz|clean|plyn do podlog|plyn do lazien|plyn uniwers|mleczko do czysz|spray do|odswiezacz|ace(?![a-z])|szczotk|zmiotk|szufelk|miotl|tytan|sidolux|mr musc|kostka do wc|kostki do wc|udrazniacz|antykamien|czyscik|srodek czyszcz'],
  ['🔋', 'home', 'bateri|batter|akumulator|ladowark|kabel|przedluzacz'], ['💡', 'home', 'zarowk|bulb|ledow|swietlowk'],
  ['🕯️', 'home', 'swieczk|swiec|znicz|podgrzewacz|zapalk|zapalnicz|candle'],
  ['📦', 'home', 'foli|papier do piecz|reklamow|woreczk|rekaw do piecz|folia alu|filtry|tasm|klej(?![a-z])|pojemnik|sloiki puste|torebki strunow|papier sniadaniow|wykalaczk|patyczki do szasz|szaszlyk|grill|wegiel|rozpalk|talerzyki|kubki jednoraz|slomk'],
  ['📝', 'home', 'dlugopis|zeszyt|olowek|kredk|papier do drukark|kopert|notes|marker|zakreslacz|gumka do mazan|segregator|karteczk|tusz do drukark|toner'],
  ['💊', 'home', 'lek(?![a-z])|leki|tabletk|apap|ibuprom|ibupro|paracet|witamin|plaster|plastr|vitamin|syrop na|syrop przeciw|krople|masc|bandaz|termometr|rutinoscorbin|magnez|probiotyk|suplement|kolagen|omega|elektrolit|wapno|aspiryn|nurofen|strepsil|gripex|theraflu|polopiryn|altacet|octenisept|wod(a|y) utlenion|spirytus salicyl|prezerwatyw|test ciazow'],
  ['🐾', 'home', 'karma|zwirek|kuwet|pet food|przysmak dla|dla kota|dla psa|whiskas|pedigree|felix|sheba|gryzak|kocie|psie|saszetki dla|obroz|smycz'],
  ['👶', 'home', 'pieluch|pieluszk|nappy|diaper|pampers|mleko modyfik|bebilon|nan pro|hipp|gerber|bobovit|sloiczk|chusteczki naw|smoczek|kaszka dla'],
  ['🌷', 'home', 'kwiat|bukiet|tulipan|roze(?![a-z])|roza(?![a-z])|storczyk|flowers'], ['🪴', 'home', 'ziemi(a|e) do|ziemia(?![a-z])|nawoz|doniczk|sadzonk|podloze|nasiona do siew'],
  ['🎁', 'home', 'prezent|kartk(?! papier)|ozdob|balon|papier do prezent|wstazk|choink|bombk|lampk'],
  ['🧦', 'home', 'skarpet|rajstop|majtk|bielizn|sznurowadl'], ['🔧', 'home', 'srubk|gwozdz|wkret|kolki|tasma izol|silikon|farb|pedzel|wkretak|klucz'],
].map(([e, g, s]) => [e, g, new RegExp(`(^|[^a-z0-9])(${s.match(/(?:\([^)]*\)|[^|])+/g).sort((a, b) => b.length - a.length).join('|')})`)]);
// ilość i opakowanie na początku nie decydują („2 butelki wina” → wino, „paczka makaronu” → makaron)
const LEAD = /^(?:(?:\d+(?:[.,]\d+)?\s*(?:x|szt\.?|kg|dag|g|l|ml)?|pol|kilka|dwie|dwa|trzy|cztery|piec|(?:paczk|opakowan|butelk|puszk|sloik|karton|torebk|pek|siatk|kilo|litr|zgrzewk|tabliczk|bochen|kawalek|kawalk|szklank|garsc|pudel|tubk)\w*)\s+)+/;
function spec(name) {
  const t = norm(name).replace(LEAD, '');
  let best = null;
  for (const [e, g, re] of SPEC) {
    const m = re.exec(t); if (!m) continue;
    const at = m.index + m[1].length, len = m[2].length;
    if (!best || at < best.at || (at === best.at && len > best.len)) best = { e, g, at, len };
  }
  return best;
}
// Emoji pozycji: dokładna reguła, potem ogólny dział (np. 🥕), a jak nic nie pasuje – emoji listy
const catOf = (name) => (catRes().find(([, , , re]) => re.test(norm(name)) || re.test(String(name).toLowerCase())) || []);
// Pierwszy adres http(s) z notatki pozycji
const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const linkOf = (r) => ((r.data.note || '').match(URL_RE) || [])[0] || '';
// Ręcznie wybrane emoji pamiętamy dla nazwy (settings.shopEmoji: { nazwa → emoji }), więc kolejne
// dodanie tej samej rzeczy od razu je dostaje; bez wyboru – automat.
const ownEmoji = (name) => (M.settings().shopEmoji || {})[norm(name)] || '';
const autoEmoji = (name, list) => spec(name)?.e || catOf(name)[2] || list.emoji;
const emojiOf = (name, list) => ownEmoji(name) || autoEmoji(name, list);
// Do wyboru w edycji: wszystkie emoji z reguł + emoji list, bez powtórzeń
let PICK = null;
const pickEmojis = () => (PICK ||= [...new Set([...SPEC.map(([e]) => e), ...EMOJIS, '🛒', '⭐', '❓'])]);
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
  const m = String(name).trim().match(/^(\d+(?:[.,]\d+)?)(?:(\s*)([^\s\d]+))?/);
  if (!m || qty < 2) return '';
  // „7up”, „4ever” – liczba przyklejona do słowa to część nazwy, nie ilość
  if (m[3] && !m[2] && !QUNIT.test(m[3]) && !/^x$/i.test(m[3])) return '';
  let n = Number(m[1].replace(',', '.')) * qty, unit = m[3];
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
  // druga linijka pod nazwą: przepis i notatka (sam adres pokazujemy jako domenę, link otwiera ikonka obok)
  const sub = (r) => {
    const n = (r.data.note || '').replace(URL_RE, (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } }).trim();
    const t = [r.data.from, n].filter(Boolean).join(' · ');
    return t ? `<small>${esc(t)}</small>` : '';
  };
  // „razem 800 g” tylko na liście spożywczej – na własnych listach liczba w tytule („1984”) to nie ilość
  const total = (r) => (list.main ? qtyTotal(r.data.name, r.data.qty || 1) : '');
  const row = (r, drag) => `<li class="shop-item${r.data.done ? ' done' : ''}" data-id="${r.id}">
      ${drag ? `<span class="shop-drag" data-drag title="${L('Przeciągnij, żeby zmienić kolejność', 'Drag to reorder')}" aria-hidden="true"><svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor"><circle cx="3" cy="3" r="1.6"/><circle cx="9" cy="3" r="1.6"/><circle cx="3" cy="9" r="1.6"/><circle cx="9" cy="9" r="1.6"/><circle cx="3" cy="15" r="1.6"/><circle cx="9" cy="15" r="1.6"/></svg></span>` : ''}
      <button class="tick${r.data.done ? ' on' : ''}" data-action="toggle" data-id="${r.id}" aria-label="${r.data.done ? L('Przywróć na listę', 'Put back on the list') : L('Kupione', 'Bought')}">${icon('check', 18)}</button>
      <span class="shop-emo" aria-hidden="true">${esc(emojiOf(r.data.name, list))}</span>
      <button class="shop-name" data-action="edit" data-id="${r.id}"><span class="shop-line">${esc(r.data.name)}${(r.data.qty || 1) > 1 ? ` <span class="shop-x">×${r.data.qty}</span>${total(r) ? `<span class="shop-tot">${L('razem', 'total')} ${esc(total(r))}</span>` : ''}` : ''}</span>${sub(r)}</button>${linkOf(r) ? `<a class="icon-btn shop-link" href="${esc(linkOf(r))}" target="_blank" rel="noopener noreferrer" aria-label="${L('Otwórz link', 'Open link')}" title="${esc(linkOf(r))}">${icon('link', 16)}</a>` : ''}</li>`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Lista', 'List')}</p><h1>${esc(M.pageTitle('zakupy', L('Zakupy', 'Shopping')))}</h1></div></header>
  <div class="shop-tabrow"><div class="seg block shop-tabs">${lists.map((x) => `<a href="#/zakupy?l=${encodeURIComponent(x.id)}" class="${x.id === id ? 'on' : ''}">${esc(x.emoji)} ${esc(x.name)}${cnt[x.id] ? ` <small class="shop-tn">${cnt[x.id]}</small>` : ''}</a>`).join('')}<button type="button" class="shop-newlist" data-action="new-list">${icon('plus', 16)} ${L('Nowa lista', 'New list')}</button></div><button type="button" class="icon-btn shop-editlist" data-action="edit-list" aria-label="${L('Edytuj listę', 'Edit list')}" title="${L('Edytuj listę', 'Edit list')}">${icon('edit', 18)}</button></div>
  <form class="card shop-add" data-form="add">
    <input name="t" aria-label="${L('Dodaj do listy', 'Add to the list')}" placeholder="${list.main ? L('Co kupić? np. mleko, chleb', 'What to buy? e.g. milk, bread') : L(`Dopisz do listy „${esc(list.name)}”…`, `Add to “${esc(list.name)}”…`)}" autocomplete="off" enterkeyhint="done">
    ${speech ? `<button type="button" class="icon-btn mic" data-action="mic" aria-label="${L('Dyktuj', 'Dictate')}" title="${L('Dyktuj', 'Dictate')}"><svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ''}
    <button class="btn" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 18)}</button>
  </form>
  <p class="muted small shop-hint" data-hint>${!list.main ? L('Kilka pozycji naraz oddziel przecinkami.', 'Separate multiple items with commas.') : speech ? L('Kilka pozycji naraz: po przecinku lub dyktowane.', 'Several items at once: comma-separated or dictated.') : L(`Kilka pozycji naraz: po przecinku.${isOpera ? ' Dyktowanie: Win + H na komputerze albo mikrofon na klawiaturze telefonu.' : ''}`, `Several items at once: comma-separated.${isOpera ? ' To dictate: Win + H on a computer or the mic on your phone keyboard.' : ''}`)}</p>
  ${open.length ? `<p class="shop-sum"><b>${open.length}</b> ${L('do kupienia', 'to buy')}</p>` : ''}
  <section class="card shop-card">${open.length ? `<ul class="shop-list" data-sortable>${open.map((r) => row(r, open.length > 1)).join('')}</ul>`
    : emptyState(list.main ? L('Lista jest pusta. Składniki można też dodać z przepisu w Kuchni.', 'The list is empty. Ingredients can also be added from a recipe in Kitchen.') : L(`Lista „${esc(list.name)}” jest pusta.`, `“${esc(list.name)}” is empty.`))}</section>
  ${done.length ? `<details class="card shop-done"><summary class="row-between"><h3>${L('Kupione', 'Bought')} <span class="muted">${done.length}</span></h3></summary>
    <p class="muted small">${L('Odznaczone pozycje wracają na listę.', 'Unticked items go back on the list.')}</p>
    <ul class="shop-list">${done.slice(0, 100).map((r) => row(r, false)).join('')}</ul>
    <div class="form-actions"><button class="btn ghost danger" data-action="clear">${icon('trash', 16)} ${L(`Wyczyść kupione (${done.length})`, `Clear bought (${done.length})`)}</button></div></details>` : ''}`;
}

function editModal(r, ctx) {
  const lists = shopLists(), cur = listOf(r);
  const curL = lists.find((x) => x.id === cur) || lists[0];
  const own = ownEmoji(r.data.name), auto = autoEmoji(r.data.name, curL);
  openModal(`<h2>${itemTitle(r.data.name, L('Edytuj pozycję', 'Edit item'))}</h2><form class="form">
    <div class="shop-namerow"><button type="button" class="shop-emobtn" data-emotoggle aria-expanded="false" aria-label="${L('Zmień emoji', 'Change emoji')}" title="${L('Zmień emoji', 'Change emoji')}">${own || auto}</button>
      <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.data.name)}" placeholder="${L('np. mleko', 'e.g. milk')}" required></label></div>
    <div class="chips shop-emojis shop-emopick" hidden><button type="button" class="chip shop-emoauto${own ? '' : ' on'}" data-emo="">${L('Auto', 'Auto')} <span data-auto>${auto}</span></button>${pickEmojis().map((e) => `<button type="button" class="chip${e === own ? ' on' : ''}" data-emo="${e}">${e}</button>`).join('')}</div>
    <input type="hidden" name="emoji" value="${esc(own)}">
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="1" class="shop-note" placeholder="${L('np. link do sklepu, rozmiar, kolor', 'e.g. shop link, size, colour')}">${esc(r.data.note || '')}</textarea></label>
    <label>${L('Ilość', 'Quantity')}<input name="qty" type="number" min="1" max="99" inputmode="numeric" value="${r.data.qty || 1}"></label>
    ${lists.length > 1 ? `<label>${L('Lista', 'List')}<select name="list">${lists.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.emoji)} ${esc(x.name)}</option>`).join('')}</select></label>` : ''}
    ${r.data.from ? `<p class="muted small">${L('Z przepisu', 'From recipe')}: ${esc(r.data.from)}</p>` : ''}
    <p class="muted small">${L('Dodane', 'Added')} ${fmtDate(r.data.added || today())}</p>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form');
      // notatka rośnie w dół razem z treścią zamiast przewijać się w bok
      const nt = f.elements.namedItem('note'); const grow = () => { nt.style.height = 'auto'; nt.style.height = nt.scrollHeight + 2 + 'px'; }; nt.addEventListener('input', grow); requestAnimationFrame(grow); setTimeout(grow, 350); // po animacji okna szerokość jest już ostateczna
      // emoji: przycisk obok nazwy rozwija siatkę; wybór zamyka ją i podmienia ikonkę
      const btn = m.querySelector('[data-emotoggle]'), pick = m.querySelector('.shop-emopick');
      btn.onclick = () => { pick.hidden = !pick.hidden; btn.setAttribute('aria-expanded', String(!pick.hidden)); };
      m.querySelectorAll('[data-emo]').forEach((b) => b.addEventListener('click', () => {
        f.elements.namedItem('emoji').value = b.dataset.emo;
        m.querySelectorAll('[data-emo]').forEach((x) => x.classList.toggle('on', x === b));
        btn.textContent = b.dataset.emo || autoEmoji(f.elements.namedItem('name').value, curL);
        pick.hidden = true; btn.setAttribute('aria-expanded', 'false');
      }));
      // podgląd automatu nadąża za zmianą nazwy
      f.elements.namedItem('name').addEventListener('input', (e) => {
        const a = autoEmoji(e.target.value, curL);
        m.querySelector('[data-auto]').textContent = a;
        if (!f.elements.namedItem('emoji').value) btn.textContent = a;
      });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const el = e.target.elements;
        const name = el.namedItem('name').value.trim();
        const emo = el.namedItem('emoji').value, s = M.settings(), map = { ...(s.shopEmoji || {}) };
        const before = JSON.stringify(map);
        delete map[norm(r.data.name)];
        if (emo) map[norm(name)] = emo; else delete map[norm(name)];
        if (JSON.stringify(map) !== before) await db.saveSettings({ ...s, shopEmoji: map });
        const qty = Math.min(99, Math.max(1, Math.round(Number(el.namedItem('qty').value) || 1)));
        const list = el.namedItem('list')?.value || cur;
        // przeniesiona na inną listę – ląduje na jej końcu
        const order = list === cur ? r.data.order : Math.max(0, ...db.list('shop').filter((x) => listOf(x) === list).map((x) => x.data.order || 0)) + 1;
        const note = el.namedItem('note').value.trim();
        await db.save('shop', { ...r.data, name, qty, list, order, note }, r.id); closeModal(); ctx.rerender();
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
    const items = splitItems(f.elements.namedItem('t').value, curList);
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
      // odznaczona wraca na koniec listy (stare „order” kupionych mogłoby kolidować z przenumerowaną listą)
      const order = done ? r.data.order : Math.max(0, ...db.list('shop').filter((x) => listOf(x) === listOf(r) && !x.data.done).map((x) => x.data.order || 0)) + 1;
      await db.save('shop', { ...r.data, done, doneAt: done ? new Date().toISOString() : null, order }, r.id);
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
  hint.textContent = L('Nasłuchiwanie… np. „mleko, jajka i chleb”', 'Listening… e.g. “milk, eggs and bread”');
  rec.onresult = (e) => {
    let interim = '';
    gotAny = true;
    for (let i = e.resultIndex; i < e.results.length; i++) { if (e.results[i].isFinal) finalText += e.results[i][0].transcript + ' '; else interim += e.results[i][0].transcript; }
    hint.textContent = `🎙 ${finalText}${interim}`;
  };
  rec.onerror = (e) => { err = e.error; };
  rec.onend = async () => {
    clearTimeout(noResult);
    const msg = { 'not-allowed': L('Brak zgody na mikrofon – zezwól w ustawieniach strony.', 'Microphone permission denied – allow it in the site settings.'), 'service-not-allowed': L('Ta przeglądarka nie obsługuje dyktowania. Działa w Chrome i Edge.', 'This browser doesn’t support dictation. It works in Chrome and Edge.'), network: L('Dyktowanie potrzebuje internetu (rozpoznawanie mowy działa na serwerze przeglądarki).', 'Dictation needs the internet (speech is recognised by the browser’s server).'), 'audio-capture': L('Nie znaleziono mikrofonu.', 'No microphone found.'), 'no-speech': L('Nie wykryto mowy.', 'No speech detected.'), silent: L('Przeglądarka nie zwraca rozpoznanego tekstu. Dyktowanie działa w Chrome i Edge.', 'The browser returns no recognised text. Dictation works in Chrome and Edge.') }[err];
    if (msg) { btn.classList.remove('rec'); rec = null; hint.textContent = msg; return; }
    btn.classList.remove('rec'); rec = null;
    const items = splitItems(finalText, curList);
    if (!items.length) return;
    const { added, dup } = await addItems(items, "", curList);
    ctx.rerender();
    toast(L(`Dodano: ${added}${dup ? ` (zwiększono ilość: ${dup})` : ''}`, `Added: ${added}${dup ? ` (quantity increased: ${dup})` : ''}`), 3000);
  };
  rec.start();
}
