// Kategorie finansów: grupy (do wykresów) i kategorie w nich (do przypisywania). Wspólne dla widoku i importów.
import { L } from './i18n.js';
import { ico } from './ui.js';

// [klucz, emoji, PL, EN, kolor]
export const GROUPS = [
  ['food', '🍽', 'Jedzenie', 'Food', '#22c55e'],
  ['home', '🏠', 'Dom', 'Home', '#6366f1'],
  ['transport', '🚗', 'Transport', 'Transport', '#14b8a6'],
  ['health', '💊', 'Zdrowie i uroda', 'Health & beauty', '#ef4444'],
  ['fun', '🎉', 'Rozrywka i hobby', 'Fun & hobbies', '#ec4899'],
  ['shop', '🛍', 'Zakupy osobiste', 'Personal shopping', '#f5a524'],
  ['travel', '✈️', 'Podróże', 'Travel', '#06b6d4'],
  ['subs', '📺', 'Subskrypcje', 'Subscriptions', '#a855f7'],
];
// [klucz, grupa, emoji, PL, EN]
export const OUT = [
  ['daily', 'food', '🛒', 'Zakupy spożywcze', 'Groceries'],
  ['restaurants', 'food', '🍽', 'Restauracje, bary i inne', 'Restaurants, bars & other'],
  ['delivery', 'food', '🛵', 'Jedzenie z dowozem', 'Food delivery'],
  ['rent', 'home', '🔑', 'Czynsz / rata', 'Rent / mortgage'],
  ['utilities', 'home', '💡', 'Media (prąd, gaz, woda)', 'Utilities'],
  ['internet', 'home', '📶', 'Internet i telefon', 'Internet & phone'],
  ['furnish', 'home', '🛋', 'Wyposażenie i naprawy', 'Furnishing & repairs'],
  ['cleaning', 'home', '🧴', 'Chemia i artykuły domowe', 'Household supplies'],
  ['fuel', 'transport', '⛽', 'Paliwo', 'Fuel'],
  ['transit', 'transport', '🚆', 'Komunikacja (MPK, PKP)', 'Public transport'],
  ['taxi', 'transport', '🚕', 'Taxi i przejazdy', 'Taxi & rides'],
  ['car', 'transport', '🚗', 'Samochód (serwis, parking)', 'Car (service, parking)'],
  ['pharmacy', 'health', '💊', 'Apteka', 'Pharmacy'],
  ['doctor', 'health', '🩺', 'Lekarz i badania', 'Doctor & tests'],
  ['cosmetics', 'health', '🧼', 'Higiena i kosmetyki', 'Hygiene & cosmetics'],
  ['hair', 'health', '💇', 'Fryzjer i uroda', 'Hair & beauty'],
  ['outings', 'fun', '🎟', 'Wyjścia (kino, koncerty)', 'Outings (cinema, gigs)'],
  ['hobby', 'fun', '🃏', 'Hobby', 'Hobbies'],
  ['games', 'fun', '🎮', 'Gry i aplikacje', 'Games & apps'],
  ['books', 'fun', '📚', 'Książki', 'Books'],
  ['sport', 'fun', '🏃', 'Sport', 'Sport'],
  ['clothes', 'shop', '👕', 'Ubrania i buty', 'Clothes & shoes'],
  ['electronics', 'shop', '💻', 'Elektronika', 'Electronics'],
  ['gifts', 'shop', '🎁', 'Prezenty', 'Gifts'],
  ['other', 'shop', '📦', 'Inne zakupy', 'Other shopping'],
  ['lodging', 'travel', '🛏', 'Noclegi', 'Lodging'],
  ['tickets', 'travel', '🎫', 'Bilety (samolot, pociąg)', 'Tickets (plane, train)'],
  ['trip', 'travel', '🧳', 'Wydatki na wyjeździe', 'Spending on trips'],
  ['subs', 'subs', '📺', 'Subskrypcje', 'Subscriptions'],
];
// Poza wydatkami (nie liczą się do sum wydatków/przychodów)
export const SPECIAL = [
  ['transfer', '🔁', 'Przelew własny / oszczędności', 'Own transfer / savings', '#64748b'],
  ['friends', '🤝', 'Rozliczenia ze znajomymi', 'Settling up with friends', '#94a3b8'],
];
export const IN = [
  ['salary', '💼', 'Wynagrodzenie', 'Salary', '#22c55e'], ['bonus', '⭐', 'Premia', 'Bonus', '#84cc16'], ['side', '🧰', 'Zlecenia / freelance', 'Side income', '#14b8a6'],
  ['refund', '↩️', 'Zwroty', 'Refunds', '#0ea5e9'], ['sale', '🏷', 'Sprzedaż (Vinted, OLX)', 'Sales', '#f5a524'], ['gift_in', '🎁', 'Prezenty', 'Gifts', '#ec4899'],
  ['interest', '📈', 'Odsetki i dywidendy', 'Interest & dividends', '#6366f1'], ['other_in', '📦', 'Inne', 'Other', '#94a3b8'],
];
// Ikony liniowe kategorii (po kluczu grupy albo kategorii). Emoji w tablicach zostają dla kart „Twój rok”.
const FI = {
  food: 'utensils', home: 'home', transport: 'car', health: 'pill', fun: 'dice', shop: 'bag', travel: 'plane', subs: 'tv',
  daily: 'cart', restaurants: 'utensils', delivery: 'scooter', rent: 'key', utilities: 'bulb', internet: 'wifi', furnish: 'sofa', cleaning: 'spray',
  fuel: 'fuel', transit: 'train', taxi: 'taxi', car: 'car', pharmacy: 'pill', doctor: 'stethoscope', cosmetics: 'droplet', hair: 'scissors',
  outings: 'ticket', hobby: 'cards', games: 'gamepad', books: 'book', sport: 'run', clothes: 'shirt', electronics: 'laptop', gifts: 'gift', other: 'package',
  lodging: 'bed', tickets: 'ticket', trip: 'luggage', transfer: 'repeat', friends: 'users',
  salary: 'briefcase', bonus: 'star', side: 'wrench', refund: 'undo', sale: 'tag', gift_in: 'gift', interest: 'trendUp', other_in: 'package', in: 'coins', special: 'arrows',
};
export const fcIconName = (key) => FI[key] || 'package';
export const fcIcon = (key, size) => ico(fcIconName(key), size);
// stare klucze z pierwszej wersji modułu
const ALIAS = { cafes: 'restaurants', cooking: 'daily', alcohol: 'daily', food: 'daily', eat: 'restaurants', home: 'rent', bills: 'utilities', health: 'pharmacy', fun: 'outings', house: 'furnish', travel: 'trip', edu: 'other' };
export const canon = (k) => ALIAS[k] || k;
const groupOf = (g) => GROUPS.find((x) => x[0] === g) || GROUPS.find((x) => x[0] === 'shop');
// Opis kategorii: { key, emoji (ikona SVG), emo (emoji – do kart „Twój rok”), name, color, group, groupName, special }
export function catInfo(type, key) {
  key = canon(key);
  const s = SPECIAL.find((x) => x[0] === key);
  if (s) return { key, emoji: fcIcon(key), emo: s[1], name: L(s[2], s[3]), color: s[4], group: 'special', groupName: L('Poza wydatkami', 'Excluded from spending'), special: true };
  if (type === 'in' && OUT.some((x) => x[0] === key)) type = 'out';
  if (type === 'in') { const c = IN.find((x) => x[0] === key) || IN[IN.length - 1]; return { key: c[0], emoji: fcIcon(c[0]), emo: c[1], name: L(c[2], c[3]), color: c[4], group: 'in', groupName: L('Przychody', 'Income') }; }
  const c = OUT.find((x) => x[0] === key) || OUT.find((x) => x[0] === 'other'); const g = groupOf(c[1]);
  return { key: c[0], emoji: fcIcon(c[0]), emo: c[2], name: L(c[3], c[4]), color: g[4], group: g[0], groupName: L(g[2], g[3]), groupEmoji: fcIcon(g[0]), groupEmo: g[1] };
}
export const isSpecial = (key) => SPECIAL.some((x) => x[0] === canon(key));
// <select> z kategoriami w grupach (dla wydatku albo przychodu); pusta opcja = „wybierz”
export function catSelect(type, value, attrs = '') {
  const opt = (k, n) => `<option value="${k}" data-i="${fcIconName(k)}"${canon(value) === k ? ' selected' : ''}>${n}</option>`;
  const note = L('Zwrot części wydatku – np. znajomy oddał Ci połowę za obiad. Wybierz kategorię wydatku, a kwota odejmie się od niej zamiast liczyć się jako przychód.', 'Money back for part of an expense – e.g. a friend paid you back half of a dinner. Pick the expense category and the amount is subtracted from it instead of counting as income.');
  const out = GROUPS.map((g, i) => `<optgroup data-c="${g[4]}" data-i="${fcIconName(g[0])}" label="${L(g[2], g[3])}"${type === 'in' && i === 0 ? ` data-note="${note}"` : ''}>${OUT.filter((c) => c[1] === g[0]).map((c) => opt(c[0], L(c[3], c[4]))).join('')}</optgroup>`).join('');
  const inc = `<optgroup data-c="#16a34a" data-i="coins" label="${L('Przychody', 'Income')}">${IN.map((c) => opt(c[0], L(c[2], c[3]))).join('')}</optgroup>`;
  const sp = `<optgroup data-c="#94a3b8" data-i="arrows" label="${L('Poza wydatkami', 'Excluded from spending')}">${SPECIAL.map((c) => opt(c[0], L(c[2], c[3]))).join('')}</optgroup>`;
  const sel = `<select ${attrs} tabindex="-1"><option value="">${L('— wybierz kategorię —', '— pick a category —')}</option>${type === 'in' ? inc + out : out + inc}${sp}</select>`;
  return `<span class="catpick${/ selected>/.test(sel) ? "" : " cp-empty"}">${sel}<button type="button" class="catpick-btn">${pickLabel(sel)}</button></span>`;
}
const PH = () => L('Wybierz kategorię', 'Pick a category');
function pickLabel(html) { const m = html.match(/<option value="([^"]+)" data-i="([^"]*)" selected>([^<]*)</); return m ? `${ico(m[2])}<span>${m[3]}</span>` : `<span class="cp-ph">${PH()}</span>`; }
// Odświeża przycisk po programowej zmianie wartości selecta
export function syncCatPick(sel) {
  const b = sel?.parentElement?.querySelector('.catpick-btn'); if (!b) return;
  const o = sel.selectedOptions[0]; b.innerHTML = sel.value && o ? `${ico(o.dataset.i)}<span>${o.textContent}</span>` : `<span class="cp-ph">${PH()}</span>`;
  b.closest('.catpick').classList.toggle("cp-empty", !sel.value);
}
// Własna lista zamiast natywnej (natywna na Windows/Androidzie wygląda różnie i się rozjeżdża)
let pop = null;
function closePick() { pop?.remove(); pop = null; document.removeEventListener('keydown', onKey, true); }
function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closePick(); } }
function openPick(btn) {
  const sel = btn.parentElement.querySelector('select'); closePick();
  const recent = (JSON.parse(localStorage.getItem('dpd-catrecent') || '[]')).map((k) => sel.querySelector(`option[value="${k}"]`)).filter(Boolean).slice(0, 6);
  const optBtn = (o) => `<button type="button" class="cp-opt${o.value === sel.value ? ' on' : ''}" data-v="${o.value}">${ico(o.dataset.i)}<span>${o.textContent}</span></button>`;
  const groups = (recent.length ? `<div class="cp-group cp-recent"><p class="cp-gh">${L("Ostatnio wybierane", "Recently used")}</p><div class="cp-chips">${recent.map((o) => `<button type="button" class="cp-chip" data-v="${o.value}">${ico(o.dataset.i)} ${o.textContent}</button>`).join("")}</div></div>` : "")
    + [...sel.querySelectorAll('optgroup')].map((g) => `<div class="cp-group" style="--gc:${g.dataset.c || "var(--muted)"}">${g.dataset.note ? `<p class="cp-note">${g.dataset.note}</p>` : ''}<p class="cp-gh">${g.dataset.i ? ico(g.dataset.i) : ''}<span>${g.label}</span></p><div class="cp-opts">${[...g.querySelectorAll('option')].map(optBtn).join('')}</div></div>`).join('');
  pop = document.createElement('div'); pop.className = 'cp-pop';
  pop.innerHTML = `<div class="cp-head"><input type="search" placeholder="${L('Szukaj kategorii…', 'Search categories…')}" class="cp-search">${sel.value ? `<button type="button" class="cp-clear" data-v="">${L('Wyczyść', 'Clear')}</button>` : ''}</div><div class="cp-body">${groups}</div>`;
  document.body.appendChild(pop);
  const phone = innerWidth < 640;
  if (phone) pop.classList.add('sheet');
  else {
    const r = btn.getBoundingClientRect(), vw = document.documentElement.clientWidth, vh = innerHeight, w = Math.min(440, vw - 24);
    pop.style.width = `${w}px`; pop.style.left = `${Math.max(12, Math.min(r.right - w, vw - w - 12))}px`;
    const below = vh - r.bottom - 28, above = r.top - 28, H = Math.min(520, Math.round(vh * 0.6));
    if (below >= H || below >= above) { pop.style.top = `${r.bottom + 6}px`; pop.style.maxHeight = `${Math.min(H, below)}px`; }
    else { pop.style.bottom = `${vh - r.top + 6}px`; pop.style.maxHeight = `${Math.min(H, above)}px`; }
  }
  const s = pop.querySelector('.cp-search'); if (!phone) s.focus();
  pop.querySelector('.cp-on, .cp-opt.on')?.scrollIntoView({ block: 'center' });
  const fold = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  s.addEventListener('input', () => { const q = fold(s.value.trim()); pop.querySelectorAll('.cp-group').forEach((g) => { let any = false; g.querySelectorAll('.cp-opt').forEach((o) => { const hit = !q || fold(o.textContent).includes(q) || fold(g.querySelector('.cp-gh').textContent).includes(q); o.hidden = !hit; any ||= hit; }); g.hidden = !any; }); });
  s.addEventListener('input', () => pop.querySelector('.cp-recent')?.toggleAttribute('hidden', !!s.value.trim()));
  s.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pop.querySelector('.cp-opt:not([hidden])')?.click(); } });
  pop.addEventListener('click', (e) => {
    const o = e.target.closest('[data-v]'); if (!o) return;
    if (o.dataset.v) localStorage.setItem('dpd-catrecent', JSON.stringify([o.dataset.v, ...JSON.parse(localStorage.getItem('dpd-catrecent') || '[]').filter((k) => k !== o.dataset.v)].slice(0, 8)));
    sel.value = o.dataset.v; syncCatPick(sel); sel.dispatchEvent(new Event('change', { bubbles: true })); closePick(); btn.focus();
  });
  document.addEventListener('keydown', onKey, true);
}
if (typeof document !== 'undefined' && !window.__catpick) {
  window.__catpick = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.catpick-btn');
    if (b) { e.preventDefault(); if (pop && pop.__btn === b) closePick(); else { openPick(b); pop.__btn = b; } return; }
    if (pop && !e.target.closest('.cp-pop')) closePick();
  });
  addEventListener('hashchange', closePick); addEventListener('resize', () => innerWidth >= 640 && closePick());
}

// ---------- Podpowiedzi kategorii ----------
// Kolejność ma znaczenie (pierwsze dopasowanie wygrywa). Dopasowanie po opisie transakcji / nazwie produktu, bez wielkości liter i polskich znaków.
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
const MERCHANTS = [
  [/przelew wlasny|przelew na rachunek wlasny|lokata|oszczednosc|xtb|revolut .*(save|savings)|na cele|skarbonk/, 'transfer'],
  [/wynagrodzenie|pensja|salary|payroll|wyplata za/, 'salary', 'in'],
  [/vinted|olx/, 'sale', 'in'],
  [/zwrot|refund/, 'refund', 'in'],
  [/odsetki|dywidend|interest/, 'interest', 'in'],
  [/pyszne|glovo|uber\W*eats|eats\.uber|wolt|bolt food/, 'delivery'],
  [/bolt|uber|free ?now|itaxi|taxi/, 'taxi'],
  [/orlen|bp |\bbp\b|shell|circle ?k|moya|amic|lotos|stacja paliw/, 'fuel'],
  [/mpk|ztm|zdtm|pkp|intercity|koleo|jakdojade|skycash|koleje|polregio|flixbus|bilet/, 'transit'],
  [/parking|myjnia|autoserwis|warsztat|oc |ubezpieczenie samoch/, 'car'],
  [/biedronka|lidl|auchan|kaufland|carrefour|zabka|netto|dino|stokrotka|lewiatan|polomarket|intermarche|spolem|freshmarket|delikatesy|piekarnia|frisco|aldi/, 'daily'],
  [/rossmann|hebe|douglas|sephora|natura|super-?pharm/, 'cosmetics'],
  [/apteka|doz|gemini|ziko|dr\.? max/, 'pharmacy'],
  [/medicover|luxmed|lux med|enel|diagnostyka|alab|synevo|stomatolog|dentyst|przychodnia|lekarz/, 'doctor'],
  [/fryzjer|barber|kosmetycz/, 'hair'],
  [/netflix|spotify|youtube|apple\.com|icloud|google (one|storage)|hbo|max\.com|disney|canal\+|player\.pl|chatgpt|openai|patreon|audible|storytel/, 'subs'],
  [/steam|playstation|psn|nintendo|xbox|epic games|google play|app store/, 'games'],
  [/empik|bookbeat|legimi|taniaksiazka|ksiegarn/, 'books'],
  [/kino|cinema city|helios|multikino|ebilet|biletyna|eventim|going\.|teatr|koncert|muzeum/, 'outings'],
  [/zdrofit|calypso|multisport|silownia|fitness|decathlon|basen/, 'sport'],
  [/ikea|castorama|leroy|obi\b|jysk|bricomarche|agata|black red white|pepco|\baction\b/, 'furnish'],
  [/zalando|reserved|h&m|hm\.com|sinsay|cropp|\bhouse\b|ccc|deichmann|eobuwie|zara|bershka|pull&bear|mohito|answear|vinted pay/, 'clothes'],
  [/media ?expert|rtv ?euro|x-kom|morele|komputronik|mediamarkt|apple store/, 'electronics'],
  [/pge|tauron|enea|energa|pgnig|fortum|veolia|wodociag|mpwik|gazownia|innogy|e\.on|eon /, 'utilities'],
  [/orange|play |\bplay\b|t-mobile|plus |\bplus\b|upc|netia|vectra|inea|multimedia|heyah|nju/, 'internet'],
  [/czynsz|spoldzielni|wspolnota|najem|rata kredytu|hipote/, 'rent'],
  [/booking|airbnb|hotel|hostel|apartament|nocleg/, 'lodging'],
  [/ryanair|wizz|lot\b|easyjet|lufthansa|airlines|lotnisko/, 'tickets'],
  [/starbucks|costa|green caffe|kawiarnia|cafe|coffee|lody|cukiernia|bakery|piekarnia na/, 'cafes'],
  [/mcdonald|kfc|burger|pizza|restauracja|bistro|sushi|kebab|bar |pub|ramen|pierogarnia|trattoria/, 'restaurants'],
  [/allegro|amazon|aliexpress|temu|shein/, 'other'],
];
// produkty z paragonu
const PRODUCTS = [
  [/piwo|wino|wodka|whisk|gin\b|rum\b|likier|nalewk|papieros|tyton|iqos|glo\b|cydr|prosecco/, 'alcohol'],
  [/papier toal|recznik papier|plyn do|proszek|kapsulk|domestos|ludwik|worki na smiec|gabk|zmywak|odplamiacz|plyn wc|mydlo w plyn do/, 'cleaning'],
  [/szampon|zel pod|pasta do zeb|dezodor|krem|balsam|zyletk|maszynk|chusteczki|wacik|patyczk/, 'cosmetics'],
  [/piers|kurcz|filet|indyk|wolow|wieprz|schab|karkow|mielone|boczek|ryba|losos|krewet|dorsz|tunczyk|pomidor|ogorek|cebul|czosnek|papryk|marchew|ziemniak|brokul|cukini|pieczark|kapust|makaron|spaghetti|ryz\b|kasza|maka|smietan|smietank|passata|koncentrat|przyprawa|bulion|oliwa|olej|imbir|limonk|cytryn|kolendr|bazyli|pietruszk|szpinak|fasol|ciecierzyc|soczewic|mleko kokos|sos sojow|tofu|parmezan|mozzarell/, 'cooking'],
  [/chleb|bulk|bagiet|pieczyw|rogal|mleko|jogurt|ser\b|serek|maslo|margaryn|jaj|szynk|kielbas|parowk|dzem|miod|platki|musli|owsian|herbat|kawa|kakao|sok|woda|napoj|cola|baton|czekolad|ciastk|chips|orzech|banan|jablk|owoc|gruszk|winogr|mandaryn|pomarancz|jogobell|kefir|maslank/, 'daily'],
];
// Zasady stałe – ważniejsze niż Twoje zapamiętane wybory (Uber Eats to jedzenie, każdy inny Uber to przejazd)
const FORCE = [[/uber\W*eats|eats\.uber/, 'delivery'], [/\buber\b/, 'taxi']];
export function suggestCat(text, { type = 'out', rules = {}, product = false } = {}) {
  const t = fold(text);
  if (!t) return null;
  if (!product && type === 'out') for (const [re, cat] of FORCE) if (re.test(t)) return { cat, by: 'auto' };
  // własne reguły (z zatwierdzonych pozycji) mają pierwszeństwo – najdłuższe dopasowanie
  const hit = Object.entries(rules).filter(([k]) => k && t.includes(k)).sort((a, b) => b[0].length - a[0].length)[0];
  // reguła z kategorią drugiego typu (np. przychód dla wydatku) jest pomijana
  if (hit && OUT.some((c) => c[0] === canon(hit[1])) === (type === "out")) return { cat: canon(hit[1]), by: "rule" };
  for (const [re, cat, ty] of product ? PRODUCTS : MERCHANTS) if (re.test(t) && (!ty || ty === type)) return { cat: canon(cat), by: 'auto' };
  return null;
}
export const forcedCat = (text) => { const t = fold(text); for (const [re, cat] of FORCE) if (re.test(t)) return cat; return null; };
// Klucz reguły z opisu: nazwa sklepu/kontrahenta bez numerów, dat i śmieci z banku
export function ruleKey(text) {
  return fold(text).replace(/\b(platnosc|zakup|transakcja|karta|kartą|karty|blik|przy uzyciu|nr|ref|pos|visa|mastercard|operacja|w dniu|kwota|pln|eur|usd)\b/g, ' ')
    .replace(/[0-9]+[0-9.,:/-]*/g, ' ').replace(/[^a-z& ]+/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter((w) => w.length > 2).slice(0, 3).join(' ');
}
// Wpływ z kategorią wydatku = zwrot (np. znajomy oddał za obiad): liczy się jako ujemny wydatek w tej kategorii
export const isPayback = (x) => x.type === 'in' && OUT.some((c) => c[0] === canon(x.cat));
