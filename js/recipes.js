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

export const RECIPE_CATS = { breakfast: 'Śniadanie', lunch: 'Obiad', dinner: 'Kolacja', dessert: 'Deser', snack: 'Przekąska', other: 'Inne' };

export const CHAT_PROMPT = `Wyeksportuj przepis(y) z tej rozmowy jako jeden plik Markdown (.md) w DOKŁADNIE takim formacie, bez żadnego tekstu przed ani po:

# Nazwa przepisu
Porcje: 2
Czas: 30 min
Tagi: tag1, tag2
Kategoria: obiad
Źródło: czat

Jedno-dwa zdania opisu (opcjonalnie).

## Składniki
### Nazwa grupy (tylko jeśli są grupy, np. Sos)
- ilość + składnik
- ilość + składnik

## Przygotowanie
1. Krok pierwszy.
2. Krok drugi.

## Notatki
Wskazówki, zamienniki, na co uważać.

Zasady: każdy kolejny przepis zaczyna się od nowej linii "# Nazwa". Jeden składnik na linię, jeden krok na numer. Kategoria to jedno z: śniadanie, obiad, kolacja, deser, przekąska, inne. Liczby po polsku (przecinek), jednostki: g, kg, ml, l, łyżka, łyżeczka, szt.`;

const norm = (s) => (s || '').trim().toLowerCase();
const strip = (s) => s.replace(/^\s*(?:[-*•–]|\d+[.)])\s+/, '').trim();
const isItem = (s) => /^\s*(?:[-*•–]|\d+[.)])\s+/.test(s);

const SECTION = [
  ['ingredients', /^(składniki|skladniki|ingredients|potrzebne|lista zakupów)/i],
  ['steps', /^(przygotowanie|sposób|sposob|kroki|instrukcj|wykonanie|steps|method|directions|instructions|przepis)/i],
  ['notes', /^(notatki|uwagi|wskazówki|wskazowki|tips|notes|porady|podanie|serwowanie)/i],
];
const META = [
  ['servings', /^(porcje|porcji|ilość porcji|servings|serves|yield)\s*[:：]\s*(.+)$/i],
  ['time', /^(czas|czas przygotowania|time|total time)\s*[:：]\s*(.+)$/i],
  ['tags', /^(tagi|tags|etykiety)\s*[:：]\s*(.+)$/i],
  ['source', /^(źródło|zrodlo|source|link)\s*[:：]\s*(.+)$/i],
  ['cat', /^(kategoria|rodzaj|category)\s*[:：]\s*(.+)$/i],
];
const CAT_WORDS = { breakfast: /śniad|sniad|breakfast/i, lunch: /obiad|lunch/i, dinner: /kolac|dinner|supper/i, dessert: /deser|ciast|dessert/i, snack: /przek|snack/i, other: /inne|other/i };
const catOf = (s) => Object.keys(CAT_WORDS).find((k) => CAT_WORDS[k].test(s || '')) || null;

function fromJSON(text) {
  let j = JSON.parse(text);
  if (!Array.isArray(j)) j = j.recipes || j.przepisy || [j];
  return j.map((r) => {
    const ing = [];
    const pushIng = (list) => (list || []).forEach((x) => {
      if (typeof x === 'string') ing.push(x.trim());
      else if (x && (x.group || x.name || x.grupa)) { ing.push('# ' + (x.group || x.grupa || x.name)); pushIng(x.items || x.ingredients || x.skladniki); }
      else if (x && (x.item || x.amount)) ing.push([x.amount, x.unit, x.item || x.ingredient].filter(Boolean).join(' '));
    });
    pushIng(r.ingredients || r.skladniki || r['składniki']);
    const steps = (r.steps || r.instructions || r.kroki || r.przygotowanie || []);
    return clean({
      title: r.title || r.name || r.nazwa || 'Bez nazwy',
      servings: r.servings ?? r.porcje ?? '', time: r.time ?? r.czas ?? '',
      tags: Array.isArray(r.tags || r.tagi) ? (r.tags || r.tagi).join(', ') : r.tags || r.tagi || '',
      source: r.source || r.zrodlo || r['źródło'] || '', cat: catOf(r.category || r.kategoria || r.cat),
      intro: r.description || r.opis || r.intro || '',
      ingredients: ing, steps: (Array.isArray(steps) ? steps : String(steps).split('\n')).map((s) => strip(String(s))).filter(Boolean),
      notes: Array.isArray(r.notes || r.notatki) ? (r.notes || r.notatki).join('\n') : r.notes || r.notatki || '',
    });
  });
}

function clean(r) {
  return { title: String(r.title).trim(), servings: String(r.servings ?? '').trim(), time: String(r.time ?? '').trim(), tags: String(r.tags || '').trim(),
    source: String(r.source || '').trim(), cat: r.cat || null, intro: String(r.intro || '').trim(),
    ingredients: (r.ingredients || []).filter(Boolean), steps: (r.steps || []).filter(Boolean), notes: String(r.notes || '').trim() };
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
    const r = { title: title.replace(/^\*+|\*+$/g, ''), ingredients: [], steps: [], intro: [], notes: [] };
    let sec = 'intro';
    for (const raw of body) {
      const line = raw.trimEnd();
      const t = line.trim().replace(/^\*\*(.+?)\*\*/, '$1');
      if (!t || /^(-{3,}|\*{3,}|_{3,})$/.test(t)) continue;
      const h = t.match(/^#{2,}\s*(.+)$/);
      if (h) {
        const name = h[1].replace(/[:*]/g, '').trim();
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
      else r.notes.push(line.trim());
    }
    return clean({ ...r, intro: r.intro.join('\n'), notes: r.notes.join('\n') });
  }).filter((r) => r.title && (r.ingredients.length || r.steps.length));
}

export function parseRecipes(text) {
  let t = (text || '').trim();
  const fence = t.match(/^```[a-z]*\n([\s\S]*?)\n```$/i);
  if (fence) t = fence[1].trim();
  if (/^[[{]/.test(t)) { try { return fromJSON(t); } catch { /* spróbuj jako markdown */ } }
  return fromMarkdown(t);
}

export function toMarkdown(r) {
  const out = [`# ${r.title}`];
  if (r.servings) out.push(`Porcje: ${r.servings}`);
  if (r.time) out.push(`Czas: ${r.time}`);
  if (r.tags) out.push(`Tagi: ${r.tags}`);
  if (r.cat && RECIPE_CATS[r.cat]) out.push(`Kategoria: ${RECIPE_CATS[r.cat].toLowerCase()}`);
  if (r.source) out.push(`Źródło: ${r.source}`);
  if (r.intro) out.push('', r.intro);
  if (r.ingredients?.length) out.push('', '## Składniki', ...r.ingredients.map((x) => (x.startsWith('# ') ? `### ${x.slice(2)}` : `- ${x}`)));
  if (r.steps?.length) { let n = 0; out.push('', '## Przygotowanie', ...r.steps.map((x) => (x.startsWith('# ') ? `### ${x.slice(2)}` : `${++n}. ${x}`))); }
  if (r.notes) out.push('', '## Notatki', r.notes);
  return out.join('\n') + '\n';
}

export const allToMarkdown = (list) => list.map(toMarkdown).join('\n---\n\n');

// Tekst z pola formularza (jedna pozycja na linię, "# " = grupa) <-> tablica
export const linesToList = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => (/^#{1,3}\s*/.test(x) ? '# ' + x.replace(/^#{1,3}\s*/, '') : strip(x) || x));
export const listToLines = (l) => (l || []).join('\n');

export const sameRecipe = (a, b) => norm(a) === norm(b);
