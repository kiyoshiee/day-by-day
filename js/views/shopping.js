// Widok "Zakupy": lista do kupienia, odhaczanie (kupione spadają na dół i można je przywrócić),
// czyszczenie kupionych z potwierdzeniem, dyktowanie głosowe, dodawanie składników z przepisów.
//
// Rekordy: shop:<id> -> { name, done, doneAt, added, from (np. nazwa przepisu), cat }
// Ustawienia: settings.pantry = [nazwy rzeczy, które zwykle masz w domu – nie dodają się z przepisów]

import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, toast, savedToast, emptyState } from '../ui.js';
import { today, esc, itemTitle, fmtDate } from '../util.js';
import { L, getLang, plural, isPL } from '../i18n.js';

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/\s+/g, ' ').trim();

// Działy sklepu – proste słowa kluczowe, żeby lista była pogrupowana jak w sklepie
const CATS = () => [
  ['veg', L('Warzywa i owoce', 'Fruit & veg'), '🥕', /(pomidor|ogór|ogor|cebul|czosn|ziemniak|marchew|papryk|sałat|salat|kapust|brokuł|brokul|cukini|bakłaż|pietruszk|koper|szczypior|jabł|jabl|banan|cytryn|limonk|pomarańcz|pomarancz|grusz|winogr|truskaw|borówk|borowk|malin|awokad|szpinak|rukol|pieczark|grzyb|imbir|dyni|seler|por\b|rzodkiew|kiwi|mango|ananas|owoc|warzyw|tomato|onion|garlic|potato|carrot|pepper|lettuce|apple|banana|lemon|lime|orange|spinach|mushroom|ginger|avocado|fruit|veg)/],
  ['dairy', L('Nabiał i jajka', 'Dairy & eggs'), '🥛', /(mlek|mleczn|ser\b|sera|serek|twaróg|twarog|jogurt|śmietan|smietan|masł|masl|kefir|maślank|jaj|mozzarell|parmezan|feta|milk|cheese|yogurt|yoghurt|cream|butter|egg)/],
  ['bread', L('Pieczywo', 'Bakery'), '🥖', /(chleb|bułk|bulk|bagiet|tortill|pieczyw|rogal|bread|roll|baguette|bagel)/],
  ['meat', L('Mięso i ryby', 'Meat & fish'), '🍗', /(kurczak|piers|mięs|mies|wołow|wolow|wieprz|szynk|boczek|kiełbas|kielbas|parów|parow|indyk|ryb|łosoś|losos|tuńczyk|tunczyk|krewet|chicken|beef|pork|ham|bacon|sausage|turkey|fish|salmon|tuna|shrimp|meat)/],
  ['dry', L('Spiżarnia', 'Pantry'), '🍝', /(makaron|ryż|ryz|kasz|mąk|mak\b|cukier|sól|sol\b|pieprz|olej|oliw|ocet|sos|ketchup|musztard|majonez|przypraw|ziół|ziol|płatk|platk|musli|fasol|ciecierzyc|soczewic|puszk|koncentrat|bulion|kaw|herbat|miód|miod|dżem|dzem|orzech|pasta(?! do z)|rice|flour|sugar|salt|oil|vinegar|sauce|spice|beans|coffee|tea|honey|jam|nuts|oats)/],
  ['drinks', L('Napoje', 'Drinks'), '🧃', /(wod|sok|piw|win|napój|napoj|cola|lemoniad|water|juice|beer|wine|soda)/],
  ['home', L('Dom i chemia', 'Household'), '🧴', /(papier|ręcznik|recznik|płyn|plyn|proszek|kapsułk|kapsulk|mydł|mydl|szampon|pasta do zęb|szczoteczk|gąbk|gabk|worki|folia|chusteczk|soap|shampoo|toothpaste|detergent|towel|tissue|sponge|bags)/],
];
const catOf = (name) => (CATS().find(([, , , re]) => re.test(norm(name)) || re.test(String(name).toLowerCase())) || ['other'])[0];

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

// Dodawanie pozycji: ta sama rzecz (np. „400 g kurczaka” z dwóch przepisów) nie dubluje wiersza,
// tylko zwiększa mnożnik qty na istniejącej pozycji (×2, ×3…); źródła (przepisy) się sumują.
export async function addItems(names, from = '') {
  const open = new Map(db.list('shop').filter((r) => !r.data.done).map((r) => [norm(r.data.name), { id: r.id, data: { ...r.data } }]));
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
    const rec = { kind: 'shop', id: null, data: { name: n.trim(), qty: 1, done: false, doneAt: null, added: today(), from, cat: catOf(n) } };
    items.push(rec); open.set(k, rec);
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

export function render() {
  const all = db.list('shop');
  const open = all.filter((r) => !r.data.done);
  const done = all.filter((r) => r.data.done).sort((a, b) => (b.data.doneAt || '').localeCompare(a.data.doneAt || '') || b.updated_at - a.updated_at);
  const cats = CATS();
  const groups = [...cats.map(([k, label, emoji]) => [k, `${emoji} ${label}`]), ['other', `🛒 ${L('Inne', 'Other')}`]]
    .map(([k, label]) => [label, open.filter((r) => (r.data.cat || catOf(r.data.name)) === k).sort((a, b) => a.data.name.localeCompare(b.data.name))])
    .filter(([, l]) => l.length);
  // Opera (i Opera GX) ma interfejs rozpoznawania mowy, ale bez usługi, która go obsługuje – tam nie pokazujemy mikrofonu.
  const isOpera = /OPR\/|Opera|OPX/.test(navigator.userAgent);
  const speech = !isOpera && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  const row = (r) => `<li class="shop-item${r.data.done ? ' done' : ''}">
      <button class="tick${r.data.done ? ' on' : ''}" data-action="toggle" data-id="${r.id}" aria-label="${L('Kupione', 'Bought')}">${icon('check', 18)}</button>
      <button class="shop-name" data-action="edit" data-id="${r.id}"><span class="shop-line">${esc(r.data.name)}${(r.data.qty || 1) > 1 ? ` <span class="shop-x">×${r.data.qty}</span>${qtyTotal(r.data.name, r.data.qty) ? `<span class="shop-tot">${L('razem', 'total')} ${esc(qtyTotal(r.data.name, r.data.qty))}</span>` : ''}` : ''}</span>${r.data.from ? `<small>${esc(r.data.from)}</small>` : ''}</button></li>`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Lista', 'List')}</p><h1>${esc(M.pageTitle('zakupy', L('Zakupy', 'Shopping')))}</h1></div></header>
  <form class="card shop-add" data-form="add">
    <input name="t" placeholder="${L('Co kupić? np. mleko, 2 jogurty i chleb', 'What to buy? e.g. milk, 2 yogurts and bread')}" autocomplete="off" enterkeyhint="done">
    ${speech ? `<button type="button" class="icon-btn mic" data-action="mic" aria-label="${L('Dyktuj', 'Dictate')}" title="${L('Dyktuj', 'Dictate')}"><svg class="ic" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>` : ''}
    <button class="btn">${icon('plus', 18)}</button>
  </form>
  <p class="muted small shop-hint" data-hint>${speech ? L('Możesz wpisać albo podyktować kilka rzeczy naraz – rozdzielę je na osobne pozycje.', 'Type or dictate several things at once – I’ll split them into separate items.') : L(`Możesz wpisać kilka rzeczy naraz, po przecinku.${isOpera ? ' Dyktowanie: Win + H na komputerze albo mikrofon na klawiaturze telefonu – nawet bez przecinków rozdzielę rzeczy.' : ''}`, `You can type several things at once, separated by commas.${isOpera ? ' To dictate: Win + H on a computer or the mic on your phone keyboard – I’ll split items even without commas.' : ''}`)}</p>
  ${open.length ? `<p class="shop-sum"><b>${open.length}</b> ${L('do kupienia', 'to buy')}${groups.length > 1 ? ` · ${groups.length} ${plural(groups.length, 'dział', 'działy', 'działów', ['aisle', 'aisles'])}` : ''}</p>` : ''}
  <section class="${open.length ? 'shop-groups' : 'card'}">${open.length ? groups.map(([label, list]) => `<div class="card shop-group"><h3 class="shop-cat">${label}<span class="shop-n">${list.length}</span></h3><ul class="shop-list">${list.map(row).join('')}</ul></div>`).join('')
    : emptyState(L('Lista jest pusta. Dopisz coś albo dodaj składniki z przepisu w Kuchni.', 'The list is empty. Add something or add ingredients from a recipe in Kitchen.'))}</section>
  ${done.length ? `<details class="card shop-done"><summary class="row-between"><h3>${L('Kupione', 'Bought')} <span class="muted">${done.length}</span></h3></summary>
    <p class="muted small">${L('Odhacz ponownie, żeby wróciło na listę.', 'Untick to put it back on the list.')}</p>
    <ul class="shop-list">${done.slice(0, 100).map(row).join('')}</ul>
    <div class="form-actions"><button class="btn ghost danger" data-action="clear">${icon('trash', 16)} ${L(`Wyczyść kupione (${done.length})`, `Clear bought (${done.length})`)}</button></div></details>` : ''}`;
}

function editModal(r, ctx) {
  openModal(`<h2>${itemTitle(r.data.name, L('Edytuj pozycję', 'Edit item'))}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(r.data.name)}" placeholder="${L('np. mleko', 'e.g. milk')}" required></label>
    <label>${L('Ilość', 'Quantity')}<input name="qty" type="number" min="1" max="99" inputmode="numeric" value="${r.data.qty || 1}"></label>
    ${r.data.from ? `<p class="muted small">${L('Z przepisu', 'From recipe')}: ${esc(r.data.from)}</p>` : ''}
    <p class="muted small">${L('Dodane', 'Added')} ${fmtDate(r.data.added || today())}</p>
    <div class="form-actions"><button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const name = e.target.elements.namedItem('name').value.trim();
        const qty = Math.min(99, Math.max(1, Math.round(Number(e.target.elements.namedItem('qty').value) || 1)));
        await db.save('shop', { ...r.data, name, qty, cat: catOf(name) }, r.id); closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]').onclick = async () => { if (!confirm(L('Usunąć tę pozycję z listy?', 'Delete this item from the list?'))) return; await db.remove(r.id); closeModal(); ctx.rerender(); toast(L('Usunięto', 'Deleted')); };
    },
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
    const { added, dup } = await addItems(items);
    ctx.rerender();
    toast(L(`Dodano: ${added}${dup ? ` (zwiększono ilość: ${dup})` : ''}`, `Added: ${added}${dup ? ` (quantity increased: ${dup})` : ''}`), 3000);
  };
  rec.start();
}

export function mount(el, p, ctx) {
  const f = el.querySelector('[data-form="add"]');
  if (p.add) { setTimeout(() => f.elements.namedItem('t').focus(), 50); history.replaceState(null, '', '#/zakupy'); }
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const items = splitItems(f.elements.namedItem('t').value);
    if (!items.length) return;
    const { dup } = await addItems(items);
    ctx.rerender();
    if (dup) toast(L(`Już było na liście – zwiększono ilość: ${dup}`, `Already on the list – quantity increased: ${dup}`));
    document.querySelector('#view [data-form="add"] input')?.focus();
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'mic') { dictate(el, ctx); return; }
    if (a === 'clear') {
      const done = db.list('shop').filter((r) => r.data.done);
      if (!confirm(L(`Usunąć kupione (${done.length})? Tego nie da się cofnąć.`, `Delete ${done.length} bought ${done.length === 1 ? 'item' : 'items'}? This can’t be undone.`))) return;
      for (const r of done) await db.remove(r.id);
      ctx.rerender(); toast(L('Wyczyszczono kupione', 'Cleared bought items'));
      return;
    }
    const r = db.get(t.dataset.id);
    if (!r) return;
    if (a === 'toggle') {
      const done = !r.data.done;
      t.closest("li")?.classList.add("leaving");
      // odznaczenie kupionego, gdy ta sama rzecz już czeka na liście → łączymy ilości zamiast dublować
      const twin = !done && db.list("shop").find((x) => x.id !== r.id && !x.data.done && norm(x.data.name) === norm(r.data.name));
      if (twin) { await db.save("shop", { ...twin.data, qty: (twin.data.qty || 1) + (r.data.qty || 1) }, twin.id); await db.remove(r.id); setTimeout(() => ctx.rerender(), 180); return; }
      await db.save('shop', { ...r.data, done, doneAt: done ? new Date().toISOString() : null }, r.id);
      setTimeout(() => ctx.rerender(), 180);
    } else if (a === 'edit') editModal(r, ctx);
  });
}
