// Przepisy: zamiana tekstu (Markdown albo JSON) na rekordy i z powrotem.
//
// Format pliku .md (jeden plik może mieć wiele przepisów, każdy zaczyna się od "# "):
//
//   # Ramen z boczkiem
//   Porcje: 2
//   Czas: 45 min
//   Tagi: azjatyckie, zupa
//   Kategoria: obiad
//   Źródło: czat / https://...
//
//   Krótki opis (opcjonalnie).
//
//   ## Składniki
//   ### Bulion            <- opcjonalne grupy
//   - 1 l bulionu
//   - 2 łyżki sosu sojowego
//
//   ## Przygotowanie
//   1. Zagotuj bulion.
//   2. ...
//
//   ## Notatki
//   Dowolny tekst.

import { L } from './i18n.js';

export const RECIPE_CATS = {
  get breakfast() { return L('Śniadanie', 'Breakfast'); },
  get lunch() { return L('Obiad', 'Lunch'); },
  get dinner() { return L('Kolacja', 'Dinner'); },
  get dessert() { return L('Deser', 'Dessert'); },
  get snack() { return L('Przekąska', 'Snack'); },
  get other() { return L('Inne', 'Other'); },
};

const CHAT_PROMPT_EN = `Export the recipe(s) from this conversation as a single Markdown (.md) file in EXACTLY this format, with no text before or after:

# Recipe title
Servings: 2
Time: 1 h 5 min
Tags: tag1, tag2
Category: lunch
Source: chat

One or two sentences of description (optional).

## Ingredients
### Group name (only if there are groups, e.g. Sauce)
- amount + ingredient
- amount + ingredient

## Shopping list
- pork neck – about 600 g
- onions – 2
- rapeseed oil

## Method
### Prep (10 min)
1. Meat: pat dry and cut into 3 cm cubes.
### Browning (15 min)
1. Meat: brown in two batches over medium-high heat, 3–4 min per side.
2. Onion: meanwhile, between turns, peel and dice it (about 1 cm).
### Stewing (40 min)
1. Stew: add the onion and the stock, cover and simmer over low heat for 40 min, until the meat is soft.
2. Pepper: meanwhile, without hurry, cut the pepper into 2 cm pieces.

## Notes
- Frying: short tip.
- Swap: e.g. spelt flour instead of wheat flour, 1:1.
- Storage: how long and how to reheat.

Rules:
- Write the whole recipe (title, ingredients, steps, notes, units) in the language of our conversation. The section headings may be in that language too (e.g. Polish: Składniki, Przygotowanie, Notatki; Porcje, Czas, Kategoria).
- Put the whole file in ONE \`\`\`markdown code block so it is easy to copy. No comments outside it.
- Each further recipe starts on a new line with "# Title". If we discussed variants, export each as a separate recipe.
- Use the final version we agreed on (with all changes from the conversation), not the first draft.
- Ingredients: one per line, amount and unit FIRST, then the ingredient name, e.g. "- 200 g spaghetti", "- 2 cloves garlic", "- salt to taste". Units in the language of the recipe: in Polish write "łyżka, łyżeczka, szklanka, szt., szczypta, ząbek, garść" (never tbsp, tsp, pcs or cup); in English g, kg, ml, l, tbsp, tsp, pcs. Mark optional ones with "(optional)" in the recipe’s language (Polish: "(opcjonalnie)").
- Shopping list: a separate list of what to actually buy in a shop, not a copy of the ingredients. When the amount matters for buying, give it in a practical form (e.g. "- pork neck – about 600 g", "- onions – 2", "- buckwheat – 1 pack"). Spices and pantry items without amounts but with the kind (e.g. "- rapeseed oil", "- salt", "- sweet paprika"). Leave out water and anything you don’t buy. The list is always complete – include every bought ingredient even if I said I already have it; the recipe is permanent and I untick items in the app. For products that are easy to mix up (fish, meat, dairy, flour, cream), say what form to buy and what to avoid (e.g. "- raw salmon, skin-on fillet, fresh or frozen, not smoked – about 300 g"). For less common ones, briefly add which section of the shop to look in and what to take instead. The same product used several times – once, with the total amount. Water in the ingredients only when its amount matters for the recipe.
- Method: split into stages (milestones such as Prep, Browning, Stewing, Serving) – as many as the dish naturally has, no fixed number: a quick salad may need one or two, a slow stew more. Do not invent stages just to have them. Each stage is a "### Stage name (time)" line followed by its own numbered sub-steps starting from 1.
- Order: lead me through the cooking in real time, one step ahead. Before the heat goes on, chop only what goes into the pan first (e.g. onion, carrot); chop the next ingredient while the previous ones fry ("Onion: fry 3 min. Meanwhile start cutting the pepper"). If an ingredient is not ready in time, lower the heat – the pan waits, never me. Keep the dish's normal frying times, do not stretch them to fit chopping. Never ask for two things that need constant stirring at the same time.
- Heat: describe it in words (lowest, low, medium, medium-high, high), never as a number on a scale – I cook on gas.
- Each sub-step begins with what it is about and a colon (an ingredient or action: "Onion:", "Spices:", "Stewing:") and is concrete: amounts, heat in words, time, how to tell it is done. Merge trivial micro-steps into one (e.g. "Buckwheat: rinse in a sieve and put in a separate pot" is one step, not two). Use as many sub-steps as the stage really needs – no fewer, no more.
- Time is the realistic total time including washing, peeling and chopping, e.g. "45 min" or "1 h 15 min". Count it for a home cook working without hurry, not the optimistic cookbook figure; it is usually more than the frying and baking alone. If the conversation mentioned my actual time or a realistic time for me, use that. The stage times must add up to the total time. Servings is a number.
- Category is exactly one of: breakfast, lunch, dinner, dessert, snack, other. Use lunch for a main hot meal (Polish: obiad) and dinner only for a light evening meal (Polish: kolacja). Tags: 2–5 short words (cuisine, main ingredient, e.g. vegetarian).
- Do not invent anything that was not in the conversation; if something is unknown (e.g. time), leave that line out.
- Notes: only the essentials – what can go wrong, a key technique, a useful swap, storage and reheating. Leave out the obvious and decorative (serving suggestions, flavour descriptions, "enjoy"); fewer is better, and skip the section if nothing important remains. Format: a bulleted list ("- "), one short tip per line (max 1–2 sentences), each starting with a one- or two-word topic and a colon (e.g. Frying:, Sauce:, Storage:, Reheating:). Group similar tips under the same topic word.
- Plain text inside lines: no bold, emoji or links (except the URL in Source).`;

export const chatPrompt = () => L(CHAT_PROMPT_PL, CHAT_PROMPT_EN);

const CHAT_PROMPT_PL = `Wyeksportuj przepis(y) z tej rozmowy jako jeden plik Markdown (.md) w DOKŁADNIE takim formacie, bez żadnego tekstu przed ani po:

# Nazwa przepisu
Porcje: 2
Czas: 1 h 5 min
Tagi: tag1, tag2
Kategoria: obiad
Źródło: czat

Jedno-dwa zdania opisu (opcjonalnie).

## Składniki
### Nazwa grupy (tylko jeśli są grupy, np. Sos)
- ilość + składnik
- ilość + składnik

## Lista zakupów
- karkówka wieprzowa – ok. 600 g
- cebula – 2 szt.
- olej rzepakowy

## Przygotowanie
### Przygotowanie (10 min)
1. Mięso: osusz i pokrój w kostkę 3 cm.
### Obsmażanie (15 min)
1. Mięso: obsmaż w dwóch partiach na średnio-dużym ogniu, 3–4 min z każdej strony.
2. Cebula: w tym czasie, między obracaniem, obierz ją i pokrój w kostkę (ok. 1 cm).
### Duszenie (40 min)
1. Duszenie: dodaj cebulę, wlej bulion, przykryj i duś na małym ogniu 40 min, aż mięso będzie miękkie.
2. Papryka: w tym czasie, na spokojnie, pokrój ją w kawałki 2 cm.

## Notatki
- Smażenie: krótka wskazówka.
- Zamiennik: np. mąka orkiszowa zamiast pszennej, 1:1.
- Przechowywanie: ile i jak odgrzać.

Zasady:
- Cały plik daj w JEDNYM bloku kodu \`\`\`markdown, żeby łatwo go skopiować. Bez komentarzy poza nim.
- Każdy kolejny przepis zaczyna się od nowej linii "# Nazwa". Jeśli były warianty, każdy wyeksportuj jako osobny przepis.
- Użyj ostatecznej wersji, na którą się umówiliśmy (ze wszystkimi zmianami z rozmowy), nie pierwszego szkicu.
- Składniki: jeden na linię, NAJPIERW ilość i jednostka, potem nazwa, np. "- 200 g spaghetti", "- 2 ząbki czosnku", "- sól do smaku". Jednostki po polsku: g, kg, ml, l, łyżka, łyżeczka, szklanka, szt., szczypta, ząbek, garść – nigdy angielskie skróty (tbsp, tsp, pcs, cup). Liczby po polsku (przecinek). Opcjonalne oznacz „(opcjonalnie)”.
- Lista zakupów: osobna lista tego, co faktycznie kupić w sklepie, nie kopia składników. Gdy ilość ma znaczenie przy zakupie, podaj ją w wygodnej formie (np. "- karkówka wieprzowa – ok. 600 g", "- cebula – 2 szt.", "- kasza gryczana – 1 opakowanie"). Przyprawy i produkty z szafki podawaj bez ilości, za to z rodzajem (np. "- olej rzepakowy", "- sól", "- papryka słodka mielona"). Pomiń wodę i to, co się nie kupuje. Lista ma być zawsze pełna – każdy kupowany składnik, także ten, o którym mówiłem, że go mam; przepis jest na stałe, a w apce sam odznaczam, czego nie potrzebuję. Przy produkcie, który łatwo pomylić (ryby, mięso, nabiał, mąka, śmietana), napisz, w jakiej ma być postaci i czego nie brać (np. "- łosoś surowy, filet ze skórą, świeży lub mrożony, nie wędzony – ok. 300 g"). Przy rzadziej kupowanym dodaj krótko, na którym dziale szukać i co wziąć w zamian. Ten sam produkt użyty kilka razy – raz, z łączną ilością. Woda w składnikach tylko wtedy, gdy jej ilość jest ważna dla przepisu.
- Przygotowanie: podziel na etapy (kamienie milowe, np. Przygotowanie, Obsmażanie, Duszenie, Podanie) – tyle, ile naturalnie ma danie, bez sztywnej liczby: szybka sałatka może mieć jeden czy dwa, długi gulasz więcej. Nie wymyślaj etapów na siłę. Każdy etap to linia "### Nazwa etapu (czas)", a pod nią jego własne numerowane podkroki od 1.
- Kolejność: prowadź mnie przez gotowanie w czasie rzeczywistym, o krok do przodu. Przed włączeniem ognia pokrój tylko to, co idzie na patelnię jako pierwsze (np. cebula, marchewka); kolejny składnik kroję, kiedy poprzednie się smażą ("Cebula: smaż 3 min. W tym czasie zacznij kroić paprykę"). Gdy składnik nie jest gotowy na czas, zmniejsz ogień – patelnia czeka, nie ja. Czasy smażenia zostają normalne, nie wydłużaj ich pod krojenie. Nie każ robić naraz dwóch rzeczy, które wymagają ciągłego mieszania.
- Ogień opisuj słownie (najmniejszy, mały, średni, średnio-duży, duży), nigdy liczbą w skali – gotuję na gazie.
- Każdy podkrok zaczyna się od tego, czego dotyczy, i dwukropka (składnik albo czynność: "Cebula:", "Przyprawy:", "Duszenie:") i jest konkretny: ilości, ogień słownie, czas, po czym poznać, że gotowe. Drobne czynności łącz w jeden krok (np. "Kasza: przepłucz na sitku i wsyp do osobnego garnka" to jeden krok, nie dwa). Podkroków tyle, ile etap naprawdę potrzebuje – nie mniej i nie więcej.
- Czas to realny czas całkowity razem z myciem, obieraniem i krojeniem, np. "45 min" albo "1 h 15 min". Licz go dla domowego kucharza, który gotuje bez pośpiechu, a nie optymistycznie jak w książce kucharskiej; zwykle wychodzi więcej niż suma samego smażenia i pieczenia. Jeśli w rozmowie padł mój faktyczny czas albo realny czas dla mnie, użyj go. Czasy etapów mają się sumować do czasu całkowitego. Porcje to liczba.
- Kategoria to dokładnie jedno z: śniadanie, obiad, kolacja, deser, przekąska, inne. Tagi: 2–5 krótkich słów (kuchnia, główny składnik, np. wege).
- Nie dopisuj niczego, czego nie było w rozmowie; jeśli czegoś nie wiadomo (np. czasu), pomiń tę linię.
- Notatki: tylko to, co naprawdę ważne – co może pójść źle, kluczowa technika, przydatny zamiennik, przechowywanie i odgrzewanie. Pomiń oczywistości i ozdobniki (propozycje podania, opisy smaku, „smacznego”); im mniej, tym lepiej, a jeśli nic ważnego nie zostaje, pomiń sekcję. Forma: lista punktów ("- "), jedna krótka wskazówka na linię (max 1–2 zdania), każda zaczyna się od tematu w 1–2 słowach i dwukropka (np. Smażenie:, Sos:, Przechowywanie:, Odgrzewanie:). Podobne wskazówki pod tym samym tematem.
- Zwykły tekst w liniach: bez pogrubień, emoji i linków (poza adresem w Źródle).`;

const norm = (s) => (s || '').trim().toLowerCase();
const strip = (s) => s.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim();
const isItem = (s) => /^\s*(?:[-*•–]|\d+[.)])\s+/.test(s);

const SECTION = [
  ['shop', /^(lista zakupów|lista zakupow|do kupienia|zakupy|shopping list|to buy|shopping)/i],
  ['ingredients', /^(składniki|skladniki|ingredients|potrzebne|you will need|you'll need)/i],
  ['steps', /^(przygotowanie|sposób|sposob|kroki|instrukcj|wykonanie|steps|method|directions|instructions|preparation|how to make|przepis)/i],
  ['notes', /^(notatki|uwagi|wskazówki|wskazowki|tips|notes|porady|podanie|serwowanie|serving|to serve)/i],
];
const META = [
  ['servings', /^(porcje|porcji|ilość porcji|servings|serves|yield|portions)\s*[:：]\s*(.+)$/i],
  ['time', /^(czas|czas przygotowania|time|total time|prep time|cook time|cooking time)\s*[:：]\s*(.+)$/i],
  ['tags', /^(tagi|tags|etykiety|labels)\s*[:：]\s*(.+)$/i],
  ['source', /^(źródło|zrodlo|source|link)\s*[:：]\s*(.+)$/i],
  ['cat', /^(kategoria|rodzaj|category|type)\s*[:：]\s*(.+)$/i],
];
const CAT_WORDS = { breakfast: /śniad|sniad|breakfast/i, lunch: /obiad|lunch/i, dinner: /kolac|dinner|supper/i, dessert: /deser|ciast|dessert|cake/i, snack: /przek|snack|appetizer|starter/i, other: /inne|other/i };
const catOf = (s) => Object.keys(CAT_WORDS).find((k) => CAT_WORDS[k].test(s || '')) || null;

function fromJSON(text) {
  let j = JSON.parse(text);
  if (!Array.isArray(j)) j = j.recipes || j.przepisy || [j];
  return j.filter((r) => r && typeof r === 'object').map((r) => {
    const ing = [];
    const pushIng = (list) => (list || []).forEach((x) => {
      if (typeof x === 'string') ing.push(x.trim());
      else if (x && (x.group || x.name || x.grupa)) { ing.push('# ' + (x.group || x.grupa || x.name)); pushIng(x.items || x.ingredients || x.skladniki); }
      else if (x && (x.item || x.amount)) ing.push([x.amount, x.unit, x.item || x.ingredient].filter(Boolean).join(' '));
    });
    pushIng(r.ingredients || r.skladniki || r['składniki']);
    const steps = (r.steps || r.instructions || r.kroki || r.przygotowanie || []);
    return clean({
      title: r.title || r.name || r.nazwa || L('Bez nazwy', 'Untitled'),
      servings: r.servings ?? r.porcje ?? '', time: r.time ?? r.czas ?? '',
      tags: Array.isArray(r.tags || r.tagi) ? (r.tags || r.tagi).join(', ') : r.tags || r.tagi || '',
      source: r.source || r.zrodlo || r['źródło'] || '', cat: catOf(r.category || r.kategoria || r.cat),
      intro: r.description || r.opis || r.intro || '',
      // kroki jako tekst albo obiekty ({ text } / { step } / { instruction })
      ingredients: ing, steps: (Array.isArray(steps) ? steps : String(steps).split('\n')).map((s) => strip(String(s && typeof s === 'object' ? s.text || s.step || s.instruction || s.description || '' : s ?? ''))).filter(Boolean),
      notes: Array.isArray(r.notes || r.notatki) ? (r.notes || r.notatki).join('\n') : r.notes || r.notatki || '',
      shop: [r.shopping, r.shop, r.lista_zakupow, r['lista zakupów']].find(Array.isArray) || [],
    });
  }).filter((r) => r.ingredients.length || r.steps.length); // jak w Markdown: bez składników i kroków to nie przepis
}

function clean(r) {
  return { title: String(r.title).trim(), servings: String(r.servings ?? '').trim(), time: String(r.time ?? '').trim(), tags: String(r.tags || '').trim(),
    source: String(r.source || '').trim(), cat: r.cat || null, intro: String(r.intro || '').trim(),
    ingredients: (r.ingredients || []).filter(Boolean), steps: (r.steps || []).filter(Boolean),
    shop: (r.shop || []).map((x) => String(x).trim()).filter((x) => x && !x.startsWith('# ')), notes: String(r.notes || '').trim() };
}

function fromMarkdown(text) {
  const lines = text.replace(/\r/g, '').split('\n');
  const chunks = [];
  let cur = null;
  for (const line of lines) {
    if (/^#\s+/.test(line)) { cur = { title: line.replace(/^#\s+/, '').trim(), body: [] }; chunks.push(cur); }
    else if (cur) cur.body.push(line);
    else if (line.trim()) { cur = { title: line.replace(/^[#*_\s]+|[*_\s]+$/g, ''), body: [] }; chunks.push(cur); }
  }
  return chunks.map(({ title, body }) => {
    const r = { title: title.replace(/^\*+|\*+$/g, ''), ingredients: [], steps: [], shop: [], intro: [], notes: [] };
    let sec = 'intro';
    for (const raw of body) {
      const line = raw.trimEnd();
      const t = line.trim().replace(/^\*\*(.+?)\*\*/, '$1');
      if (!t || /^(-{3,}|\*{3,}|_{3,})$/.test(t)) continue;
      const h = t.match(/^#{2,}\s*(.+)$/);
      if (h) {
        const name = h[1].replace(/[:*]/g, '').trim();
        // „###” w składnikach/krokach to zawsze grupa albo etap (np. „### Przygotowanie składników (10 min)”),
        // nawet gdy nazwa przypomina nagłówek sekcji; sekcje zmienia tylko „##”.
        if (/^###/.test(t) && (sec === 'ingredients' || sec === 'steps' || sec === 'shop')) { r[sec].push('# ' + name); continue; }
        const found = SECTION.find(([, re]) => re.test(name));
        if (found) { sec = found[0]; continue; }
        if (sec === 'ingredients' && /^###/.test(t)) { r.ingredients.push('# ' + name); continue; }
        if (sec === 'steps' && /^###/.test(t)) { r.steps.push('# ' + name); continue; }
        sec = 'notes'; r.notes.push(name + ':'); continue;
      }
      // "Składniki:" jako zwykła linia zamiast nagłówka
      const plainSec = !isItem(t) && t.length < 40 && t.endsWith(':') && SECTION.find(([, re]) => re.test(t.replace(':', '')));
      if (plainSec) { sec = plainSec[0]; continue; }
      if (sec === 'intro') {
        const m = META.find(([, re]) => re.test(t.replace(/^[-*]\s+/, '')));
        if (m) { const v = t.replace(/^[-*]\s+/, '').match(m[1])[2].trim(); r[m[0]] = m[0] === 'cat' ? catOf(v) : v; continue; }
        r.intro.push(t);
      } else if (sec === 'ingredients') {
        if (!isItem(t) && t.endsWith(':')) r.ingredients.push('# ' + t.slice(0, -1));
        else r.ingredients.push(strip(t));
      } else if (sec === 'steps') r.steps.push(strip(t));
      else if (sec === 'shop') r.shop.push(strip(t));
      else r.notes.push(line.trim());
    }
    return clean({ ...r, intro: r.intro.join('\n'), notes: r.notes.join('\n') });
  }).filter((r) => r.title && (r.ingredients.length || r.steps.length));
}

export function parseRecipes(text) {
  let t = (text || '').trim();
  // blok kodu z czatu, także gdy wklejono razem z tekstem przed/po; kilka bloków = sklejamy
  const fences = [...t.matchAll(/```[a-z]*[ \t]*\r?\n([\s\S]*?)\r?\n```/gi)].map((m) => m[1].trim());
  if (fences.length) t = fences.join('\n\n');
  if (/^[[{]/.test(t)) { try { return fromJSON(t); } catch { /* spróbuj jako markdown */ } }
  return fromMarkdown(t);
}

export function toMarkdown(r) {
  const out = [`# ${r.title}`];
  if (r.servings) out.push(L(`Porcje: ${r.servings}`, `Servings: ${r.servings}`));
  if (r.time) out.push(L(`Czas: ${r.time}`, `Time: ${r.time}`));
  if (r.tags) out.push(L(`Tagi: ${r.tags}`, `Tags: ${r.tags}`));
  if (r.cat && RECIPE_CATS[r.cat]) out.push(L(`Kategoria: ${RECIPE_CATS[r.cat].toLowerCase()}`, `Category: ${RECIPE_CATS[r.cat].toLowerCase()}`));
  if (r.source) out.push(L(`Źródło: ${r.source}`, `Source: ${r.source}`));
  if (r.intro) out.push('', r.intro);
  if (r.ingredients?.length) out.push('', L('## Składniki', '## Ingredients'), ...r.ingredients.map((x) => (x.startsWith('# ') ? `### ${x.slice(2)}` : `- ${x}`)));
  if (r.shop?.length) out.push('', L('## Lista zakupów', '## Shopping list'), ...r.shop.map((x) => `- ${x}`));
  if (r.steps?.length) { let n = 0; out.push('', L('## Przygotowanie', '## Method'), ...r.steps.map((x) => (x.startsWith('# ') ? ((n = 0), `### ${x.slice(2)}`) : `${++n}. ${x}`))); } // każdy etap numerowany od 1 (jak w formacie importu)
  if (r.notes) out.push('', L('## Notatki', '## Notes'), r.notes);
  return out.join('\n') + '\n';
}

export const allToMarkdown = (list) => list.map(toMarkdown).join('\n---\n\n');

// Tekst z pola formularza (jedna pozycja na linię, "# " = grupa) <-> tablica
export const linesToList = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => (/^#{1,3}\s*/.test(x) ? '# ' + x.replace(/^#{1,3}\s*/, '') : strip(x) || x));
export const listToLines = (l) => (l || []).join('\n');

export const sameRecipe = (a, b) => norm(a) === norm(b);
