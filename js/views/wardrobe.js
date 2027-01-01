// Szafa: katalog ubrań ze zdjęciami, zestawy pod pogodę i okazję, zapis noszenia, wnioski, inspiracje.
// Reguły dobierania i opis rekordów: js/outfits.js (tam też STAGE, czyli ile z tego widać). Obróbka zdjęć: js/clothimg.js.
import * as db from '../db.js';
import * as M from '../model.js';
import * as O from '../outfits.js';
import * as I from '../clothimg.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, emptyState, hydrateImages, compressImage, pills, bindPills } from '../ui.js';
import { today, addDays, esc, num, fmtDate, fmtNum, uid } from '../util.js';
import { weatherOf, weatherOn, syncWeather, wInfo } from '../weather.js';
import { L, isPL, plural } from '../i18n.js';
import { upcoming } from './calendar.js';

// ---------- słownik ----------
const CAT = () => ({ top: L('Góra', 'Top'), layer: L('Warstwa', 'Layer'), bottom: L('Dół', 'Bottom'), full: L('Sukienka lub kombinezon', 'Dress or jumpsuit'), shoes: L('Buty', 'Shoes'), outer: L('Okrycie', 'Outerwear'), extra: L('Dodatek', 'Accessory') });
const CATS_PL = () => ({ top: L('Góry', 'Tops'), layer: L('Warstwy', 'Layers'), bottom: L('Doły', 'Bottoms'), full: L('Sukienki', 'Dresses'), shoes: L('Buty', 'Shoes'), outer: L('Okrycia', 'Outerwear'), extra: L('Dodatki', 'Accessories') });
// Rodzaj: [nazwa, rodzaj gramatyczny do koloru w nazwie: y „sweter czarny”, a „bluza czarna”, e „jeansy czarne”]
const TYPE = () => ({
  tee: [L('T-shirt', 'T-shirt'), 'y'], long: [L('Longsleeve', 'Long sleeve'), 'y'], polo: [L('Koszulka polo', 'Polo shirt'), 'a'], shirt: [L('Koszula', 'Shirt'), 'a'], dshirt: [L('Koszula elegancka', 'Dress shirt'), 'a'], under: [L('Podkoszulek', 'Undershirt'), 'y'],
  tank: [L('Koszulka bez rękawów', 'Tank top'), 'a'], tneck: [L('Golf', 'Turtleneck'), 'y'], blouse: [L('Bluzka', 'Blouse'), 'a'], crop: [L('Krótki top', 'Crop top'), 'y'], tunic: [L('Tunika', 'Tunic'), 'a'],
  hoodie: [L('Bluza przez głowę', 'Hoodie or sweatshirt'), 'a'], zip: [L('Bluza rozpinana', 'Zip-up hoodie'), 'a'], sweater: [L('Sweter', 'Sweater'), 'y'], cardigan: [L('Kardigan', 'Cardigan'), 'y'], blazer: [L('Marynarka', 'Blazer'), 'a'],
  over: [L('Koszula wierzchnia', 'Overshirt'), 'a'], fleece: [L('Polar', 'Fleece'), 'y'], vest: [L('Bezrękawnik', 'Gilet'), 'y'], waist: [L('Kamizelka od garnituru', 'Waistcoat'), 'a'],
  jeans: [L('Jeansy', 'Jeans'), 'e'], chinos: [L('Chinosy', 'Chinos'), 'e'], joggers: [L('Dresy', 'Joggers'), 'e'], cargo: [L('Bojówki', 'Cargo trousers'), 'e'], dress: [L('Eleganckie spodnie', 'Dress trousers'), 'e'], shorts: [L('Krótkie spodnie', 'Shorts'), 'e'],
  wide: [L('Szerokie spodnie', 'Wide-leg trousers'), 'e'], leggings: [L('Legginsy', 'Leggings'), 'e'], mini: [L('Spódnica mini', 'Mini skirt'), 'a'], midi: [L('Spódnica midi', 'Midi skirt'), 'a'], maxi: [L('Spódnica maxi', 'Maxi skirt'), 'a'],
  dmini: [L('Sukienka mini', 'Mini dress'), 'a'], dmidi: [L('Sukienka midi', 'Midi dress'), 'a'], dmaxi: [L('Sukienka maxi', 'Maxi dress'), 'a'], jump: [L('Kombinezon', 'Jumpsuit'), 'y'], gown: [L('Suknia wieczorowa', 'Evening gown'), 'a'],
  sneakers: [L('Sneakersy', 'Sneakers'), 'e'], sport: [L('Buty sportowe', 'Running shoes'), 'e'], boots: [L('Buty za kostkę', 'Boots'), 'e'], formal: [L('Eleganckie buty', 'Dress shoes'), 'e'], sandals: [L('Sandały', 'Sandals'), 'e'],
  chelsea: [L('Sztyblety lub botki', 'Chelsea or ankle boots'), 'e'], loafers: [L('Mokasyny', 'Loafers'), 'e'], tall: [L('Kozaki', 'Knee-high boots'), 'e'], heels: [L('Czółenka lub szpilki', 'Heels'), 'e'], flats: [L('Baleriny', 'Ballet flats'), 'e'], hsand: [L('Sandały na obcasie', 'Heeled sandals'), 'e'], snow: [L('Śniegowce', 'Snow boots'), 'e'], flip: [L('Klapki', 'Flip-flops'), 'e'],
  jacket: [L('Kurtka', 'Jacket'), 'a'], parka: [L('Kurtka zimowa', 'Winter jacket'), 'a'], rain: [L('Kurtka od deszczu', 'Rain jacket'), 'a'], coat: [L('Płaszcz', 'Coat'), 'y'],
  denim: [L('Kurtka dżinsowa', 'Denim jacket'), 'a'], leather: [L('Kurtka skórzana', 'Leather jacket'), 'a'], bomber: [L('Bomberka', 'Bomber jacket'), 'a'], puffer: [L('Kurtka puchowa', 'Puffer jacket'), 'a'], trench: [L('Trencz', 'Trench coat'), 'y'],
});
const OCC = () => ({ day: L('Na co dzień', 'Everyday'), work: L('Praca', 'Work'), out: L('Wyjście', 'Going out'), sport: L('Sport', 'Sport') });
const WARM = () => ({ 1: L('Lekkie', 'Light'), 2: L('Średnie', 'Medium'), 3: L('Ciepłe', 'Warm') });
const FIT = () => ({ slim: L('Dopasowany', 'Slim'), reg: L('Zwykły', 'Regular'), loose: L('Luźny', 'Loose') });
const HEEL = () => ({ flat: L('Bez obcasa', 'No heel'), low: L('Niski', 'Low'), high: L('Wysoki', 'High') });
const FITS = ['top', 'layer', 'bottom']; // przy tych rzeczach krój zmienia, co do nich pasuje
// Pytamy o ubrania, nie o osobę
const KIND = () => ({ m: L('Męskie', 'Men’s'), w: L('Damskie', 'Women’s'), all: L('Jedne i drugie', 'Both') });
const kind = () => { const k = M.settings().szafa; O.setWardrobe(k); return KIND()[k] ? k : ''; };
const STATE = () => ({ ok: L('W szafie', 'In wardrobe'), wash: L('W praniu', 'In the wash'), off: L('Odłożone', 'Put away') });
const COLOR = () => ({ black: L('czarny', 'black'), white: L('biały', 'white'), grey: L('szary', 'grey'), beige: L('beżowy', 'beige'), brown: L('brązowy', 'brown'), navy: L('granatowy', 'navy'), denim: L('dżinsowy', 'denim'), red: L('czerwony', 'red'), burgundy: L('bordowy', 'burgundy'), pink: L('różowy', 'pink'), orange: L('pomarańczowy', 'orange'), yellow: L('żółty', 'yellow'), green: L('zielony', 'green'), olive: L('oliwkowy', 'olive'), blue: L('niebieski', 'blue'), sky: L('błękitny', 'light blue'), purple: L('fioletowy', 'purple'), multi: L('wzór', 'pattern') });
const TEMPS = () => [['-5', L('Mróz', 'Freezing')], ['6', L('Chłodno', 'Chilly')], ['13', L('Umiarkowanie', 'Mild')], ['20', L('Ciepło', 'Warm')], ['28', L('Upał', 'Hot')]];
const CAT_ICON = { extra: 'umbrella' };

const rows = (kind) => db.list(kind).map((r) => O.clean[kind]({ ...r.data, id: r.id }));
const clothes = () => rows('cloth').filter((x) => x.photo || x.name || x.cat);
const wears = () => rows('wear').filter((x) => x.date);
const outfits = () => rows('outfit');
const END = { top: 'a', layer: 'a', shoes: 'e', outer: 'e' }; // „Góra (czarna)”, „Buty (czarne)”
const inEnd = (c, e) => (isPL() && e && e !== 'y' ? c.replace(/([kg])i$/, e === 'e' ? '$1ie' : '$1a').replace(/[yi]$/, e) : c);
const nameOf = (x) => { if (x.name) return x.name; const t = TYPE()[x.type], c = (x.colors || []).map((k) => COLOR()[k]).filter(Boolean).map((k) => inEnd(k, t ? t[1] : END[x.cat])).join(L(' i ', ' and ')); return `${t?.[0] || CAT()[x.cat] || L('Nowa rzecz', 'New item')}${c ? ` (${c})` : ''}`; };
const nItems = (n) => `${n} ${L(plural(n, 'rzecz', 'rzeczy', 'rzeczy'), n === 1 ? 'item' : 'items')}`;
const pic = (x, cls = '') => `<span class="sz-pic ${cls}">${icon(CAT_ICON[x?.cat] || 'shirt', 24)}${x?.photo ? `<img data-blob="${esc(x.photo)}" alt="">` : ''}${x?.back && !cls ? `<span class="sz-back"><img data-blob="${esc(x.back)}" alt="${L('Tył', 'Back')}"></span>` : ''}</span>`;
const swatch = (c) => `<i class="sz-dot" style="background:${O.COLORS[c]?.[0] || 'var(--track)'}"></i>`;
const safeLink = (u) => (/^https:\/\//i.test(u || '') ? u : '');

const TABS = () => [['zestawy', L('Zestawy', 'Outfits'), 2], ['ubrania', L('Ubrania', 'Clothes'), 1], ['inspiracje', L('Inspiracje', 'Ideas'), 4], ['wnioski', L('Wnioski', 'Insights'), 3]].filter(([, , s]) => O.STAGE >= s);
const EXTRA = ['pranie', 'pakowanie']; // widoki bez własnej zakładki
const viewOf = (p) => { if (EXTRA.includes(p.v) && O.STAGE >= 5 && clothes().length) return p.v; const t = TABS().map(([k]) => k); return t.includes(p.v) ? p.v : t.includes('zestawy') && clothes().some((x) => !x.todo) ? 'zestawy' : 'ubrania'; };

// ---------- zestawy ----------
// Propozycje liczymy raz na te same ustawienia i ubrania, więc zapisanie zestawu ich nie przestawia; `edits` trzyma ręczne podmiany
const S = { seed: 0, skip: [], when: '', sig: '', res: null, edits: {} };
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d)) && new Date(`${d}T12:00:00Z`).toISOString().startsWith(d);
function situation(p) {
  const date = isDay(p.d) && p.d >= today() && O.STAGE >= 5 ? p.d : p.day === '1' ? addDays(today(), 1) : today(), w = weatherOf(date), manual = TEMPS().some(([v]) => v === p.t);
  const auto = !manual && !!w;
  return { date, w, auto, temp: auto ? O.feels(w[1], w[2]) : manual ? Number(p.t) : 13, rain: auto ? Number(w[3]) >= O.RULES.rainMm : p.rain === '1', occ: O.OCCS.includes(p.occ) ? p.occ : '', start: p.od || '' };
}
function proposals(p) {
  const s = situation(p), all = clothes(), sets = outfits(), past = wears().filter((w) => w.date < s.date), sig = JSON.stringify([kind(), s.date, Math.round(s.temp), s.rain, s.occ, s.start, S.seed, sets.filter((o) => o.no).map((o) => o.id), all.map((x) => [x.id, x.cat, x.type, x.print, x.fit, x.heel, x.colors, x.warm, x.occ, x.rain, x.state, x.todo]), past.map((w) => [w.date, w.items])]);
  const when = JSON.stringify([s.date, Math.round(s.temp), s.rain, s.occ, s.start]); if (when !== S.when) { S.when = when; S.skip = []; } // inny dzień albo okazja: lista od początku
  if (sig !== S.sig) { S.sig = sig; S.edits = {}; S.res = O.suggest({ clothes: all, outfits: sets, wears: past, ...s, seed: S.seed, skip: S.skip }); if (S.skip.includes(S.res.list[0]?.key)) S.skip = []; }
  const now = (items) => items.map((i) => all.find((x) => x.id === (i.id || i))).filter(Boolean);
  return { s, missing: S.res.missing, list: S.res.list.map((o, i) => (S.edits[i] ? { ...o, items: now(S.edits[i]), how: O.howOf(now(S.edits[i]), o.how), why: [], gap: [], tip: '' } : { ...o, items: now(o.items) })) };
}
const setKey = (ids) => [...ids].sort().join('|');
const collage = (items, { act = '' } = {}) => `<div class="sz-collage n${Math.min(items.length, 6)}">${items.map((x) => (act ? `<button type="button" data-action="${act}" data-id="${x.id}" aria-label="${L('Wymień', 'Swap')}: ${esc(nameOf(x))}" title="${esc(nameOf(x))}">${pic(x)}</button>` : `<span title="${esc(nameOf(x))}">${pic(x)}</span>`)).join('')}</div>`;
const WHY = () => ({ rain: L('Na deszcz', 'Rain-ready'), liked: L('Lubisz to połączenie', 'You like this combo'), forgotten: L('Dawno nienoszone', 'Not worn in a while') });
// Jak to nosić i dlaczego do siebie pasuje
const TIP = () => ({
  calmtee: L('Gładka koszulka uspokaja wzór na koszuli.', 'The plain tee calms the pattern on the shirt.'), pattern: L('Koszula ma wzór, więc reszta jest spokojna.', 'The shirt has a pattern, so the rest is plain.'),
  print: L('Jest nadruk, więc reszta jest spokojna.', 'There is a print, so the rest is plain.'), echo: L('Buty powtarzają kolor z góry.', 'The shoes repeat a colour from the top.'),
  accent: L('Jeden kolor jest mocniejszy, a reszta jest spokojna.', 'One colour is stronger and the rest is neutral.'), contrast: L('Góra wyraźnie odcina się od dołu.', 'The top stands out clearly from the bottom.'),
  patdress: L('Sukienka ma wzór, więc reszta jest spokojna.', 'The dress has a pattern, so the rest is plain.'), patlow: L('Dół ma wzór, więc góra jest spokojna.', 'The bottom has a pattern, so the top is plain.'),
  suit: L('Góra i dół mają ten sam kolor, więc wyglądają jak komplet.', 'The top and bottom share a colour, so they look like a set.'),
  loosetop: L('Góra jest luźna, więc dół jest wąski.', 'The top is loose, so the bottom is slim.'), looselow: L('Dół jest szeroki, więc góra jest dopasowana.', 'The bottom is wide, so the top is fitted.'),
});
const LEGS = () => ({ thin: L('Do tego załóż rajstopy.', 'Add tights.'), thick: L('Jest zimno, więc załóż grube rajstopy.', 'It’s cold, so add thick tights.') });
function wearHtml({ items, how, tip, legs }) {
  const b = items.find((x) => x.cat === 'top' && O.isBase(x)), w = b ? O.shown(items, how)(b) : 1, low = items.find((x) => x.cat === 'bottom'), tuck = low && !['shorts', 'leggings'].includes(O.typeOf(low));
  const t = how === 'open' ? L('Noś koszulę rozpiętą, żeby było widać koszulkę.', 'Wear the shirt open so the tee shows.') : [how === 'in' ? (tuck ? (O.isSkirt(low) ? L('Zapnij koszulę i wpuść ją w spódnicę.', 'Button the shirt and tuck it into the skirt.') : L('Zapnij koszulę i wpuść ją w spodnie.', 'Button the shirt and tuck it in.')) : L('Zapnij koszulę.', 'Button the shirt.')) : '', b && w < 0.5 ? L('Koszulka pod spodem może być inna.', 'Any other tee works underneath.') : ''].filter(Boolean).join(' ');
  return t || LEGS()[legs] || TIP()[tip] ? `<p class="muted small sz-how">${[t, LEGS()[legs], TIP()[tip]].filter(Boolean).join(' ')}</p>` : '';
}
const GAP = () => ({ layer: L('Przyda się coś na wierzch, np. bluza.', 'You may want an extra layer, like a hoodie.'), outer: L('Nie masz okrycia na taką pogodę.', 'You have no outerwear for this weather.') });

function missingHtml(missing) {
  const line = ({ cat, why }) => { const c = CATS_PL()[cat].toLowerCase(); return `<li><b>${CATS_PL()[cat]}</b><span>${why === 'none' ? L('nie masz jeszcze żadnych', 'none added yet') : why === 'occ' ? L('żadne nie są oznaczone na tę okazję', 'none marked for this occasion') : L('żadne nie pasują do tej pogody', 'none suit this weather')}</span><a class="btn ghost sm" href="#/szafa?v=ubrania&cat=${cat}" aria-label="${L('Zobacz', 'See')}: ${c}">${L('Zobacz', 'See')}</a></li>`; };
  return `<section class="card"><h3>${L('Do zestawu czegoś brakuje', 'Something is missing for an outfit')}</h3><ul class="sz-miss">${missing.map(line).join('')}</ul></section>`;
}
function outfitsHtml(p) {
  const all = clothes(), { s, list, missing } = proposals(p), worn = wears().find((w) => w.id === `wear:${s.date}`), byId = (ids) => ids.map((id) => all.find((x) => x.id === id)).filter(Boolean);
  const first = s.start && all.find((x) => x.id === s.start && !x.todo && x.state === 'ok'), savedKeys = new Set(outfits().filter((o) => !o.no).map((o) => setKey(o.items))), tomorrow = s.date === addDays(today(), 1), other = !tomorrow && s.date !== today();
  const q = (o) => { const n = { v: 'zestawy', d: other ? s.date : '', day: p.day, occ: p.occ, t: p.t, rain: p.rain, od: p.od, ...o }; return `#/szafa?${new URLSearchParams(Object.entries(n).filter(([, v]) => v)).toString()}`; };
  const wTxt = s.w ? `${Math.round(s.w[1])}°${s.w[2] === null || s.w[2] === undefined ? '' : ` / ${Math.round(s.w[2])}°`}, ${wInfo(s.w[0])[isPL() ? 1 : 2]}` : '';
  const saved = outfits().filter((o) => !o.no && byId(o.items).length);
  const hist = wears().filter((w) => w.date <= today()).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  const wearBtn = (attrs) => `<button class="btn sm" data-action="wear" ${attrs}>${other ? L(`Założę to ${fmtDate(s.date, false)}`, `Wear it on ${fmtDate(s.date, false)}`) : tomorrow ? L('Założę to jutro', 'Wear it tomorrow') : L('Noszę to dziś', 'Wearing it today')}</button>`;
  return `<section class="card sz-ctl">
      <div class="row-between"><div class="seg sm"><a href="${q({ day: '', d: '' })}"${tomorrow || other ? '' : ' class="on" aria-current="true"'}>${L('Dziś', 'Today')}</a><a href="${q({ day: '1', d: '' })}"${tomorrow ? ' class="on" aria-current="true"' : ''}>${L('Jutro', 'Tomorrow')}</a>${other ? `<a href="${q({})}" class="on" aria-current="true">${fmtDate(s.date, false)}</a>` : ''}</div>
        <label class="sz-temp"><span>${L('Pogoda', 'Weather')}</span><select data-temp>${s.w ? `<option value="">${esc(wTxt)}</option>` : `<option value="">${L('Wybierz', 'Choose')}</option>`}${TEMPS().map(([v, l]) => `<option value="${v}"${p.t === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="chips" role="group" aria-label="${L('Okazja', 'Occasion')}"><a class="chip${s.occ ? '' : ' on'}" href="${q({ occ: '' })}">${L('Każda okazja', 'Any occasion')}</a>${O.OCCS.map((o) => `<a class="chip${s.occ === o ? ' on' : ''}" href="${q({ occ: o })}">${OCC()[o]}</a>`).join('')}${s.auto ? '' : `<a class="chip${s.rain ? ' on' : ''}" href="${q({ rain: s.rain ? '' : '1' })}">${ico('rain')} ${L('Pada', 'Raining')}</a>`}</div>
      ${first ? `<div class="sz-first">${pic(first, 'xs')}<span>${L('Zaczynam od', 'Starting from')}: <b>${esc(nameOf(first))}</b></span><a class="btn ghost sm" href="${q({ od: '' })}">${L('Dowolna rzecz', 'Any item')}</a></div>` : ''}
      ${s.w || p.t ? '' : `<p class="muted small">${weatherOn() ? L('Nie mam jeszcze prognozy, więc dobieram na ok. 13°.', 'No forecast yet, so I’m assuming about 13°.') : L('Ustaw miasto w Ustawieniach, a pogoda wpisze się sama.', 'Set your city in Settings and the weather fills in by itself.')}</p>`}
    </section>
    ${O.STAGE >= 5 ? eventsHtml() : ''}
    ${worn ? `<section class="card sz-worn"><div class="row-between"><h3>${other ? L(`Na ${fmtDate(s.date, false)}`, `For ${fmtDate(s.date, false)}`) : tomorrow ? L('Na jutro', 'For tomorrow') : L('Dziś na sobie', 'Wearing today')}</h3><button class="btn ghost sm" data-action="unwear" data-id="wear:${s.date}">${L('Cofnij', 'Undo')}</button></div><div class="sz-strip">${byId(worn.items).map((x) => pic(x, 'sm')).join('')}</div></section>` : ''}
    ${missing.length ? missingHtml(missing) : !list.length ? `<section class="card"><h3>${L('Propozycje', 'Suggestions')}</h3><p class="muted small">${L('Wszystkie pasujące połączenia są oznaczone jako „nie łącz”.', 'Every matching combo is marked “don’t pair”.')}</p><button class="btn ghost sm" data-action="unblock">${L('Przywróć odrzucone', 'Bring them back')}</button></section>` : `<section><div class="row-between sz-h"><h3>${L('Propozycje', 'Suggestions')}</h3><button class="btn ghost sm" data-action="more">${icon('repeat', 16)} ${L('Pokaż inne', 'Show others')}</button></div>
      <div class="sz-sets">${list.map((o, i) => `<article class="card sz-set" data-i="${i}">${collage(o.items, { act: 'swap' })}<p class="sz-names">${o.items.map((x) => esc(nameOf(x))).join(' · ')}</p>${wearHtml(o)}
        ${o.why.length || o.gap?.length ? `<div class="sz-notes">${o.why.map((w) => `<span class="link-tag">${WHY()[w]}</span>`).join('')}${(o.gap || []).map((g) => `<p class="muted small">${GAP()[g]}</p>`).join('')}</div>` : ''}
        <div class="sz-acts">${wearBtn(`data-i="${i}"`)}<button class="icon-btn${savedKeys.has(setKey(o.items.map((x) => x.id))) ? ' sz-on' : ''}" data-action="fav" data-i="${i}" aria-pressed="${savedKeys.has(setKey(o.items.map((x) => x.id)))}" title="${L('Zapisz zestaw', 'Save outfit')}" aria-label="${L('Zapisz zestaw', 'Save outfit')}">${icon('heart', 18)}</button><button class="icon-btn" data-action="never" data-i="${i}" title="${L('Nie łącz tych rzeczy', 'Don’t pair these')}" aria-label="${L('Nie łącz tych rzeczy', 'Don’t pair these')}">${icon('close', 18)}</button></div></article>`).join('')}</div>
      <p class="muted small sz-tip">${L('Dotknij rzeczy w zestawie, żeby ją wymienić.', 'Tap an item to swap it.')}</p></section>`}
    <section class="card"><div class="row-between"><h3>${L('Zapisane zestawy', 'Saved outfits')}</h3><button class="btn ghost sm" data-action="compose">${icon('plus', 16)} ${L('Złóż własny', 'Build your own')}</button></div>
      ${saved.length ? `<ul class="sz-saved">${saved.map((o) => { const it = byId(o.items), gone = o.items.length - it.length; return `<li><div class="sz-strip">${it.map((x) => pic(x, 'sm')).join('')}</div><div class="sz-sinfo">${o.by === 'claude' ? `<span class="link-tag">${L('od Claude’a', 'from Claude')}</span>` : ''}${o.note ? `<p>${esc(o.note)}</p>` : ''}${gone ? `<p class="muted small">${L(`Rzeczy usunięte z szafy: ${gone}.`, `Items removed from the wardrobe: ${gone}.`)}</p>` : ''}<div class="sz-acts">${wearBtn(`data-outfit="${o.id}"`)}<button class="icon-btn" data-action="delset" data-id="${o.id}" title="${L('Usuń zestaw', 'Delete outfit')}" aria-label="${L('Usuń zestaw', 'Delete outfit')}">${icon('trash', 16)}</button></div></div></li>`; }).join('')}</ul>` : `<p class="muted small">${L('Zapisz propozycję sercem albo złóż zestaw z własnych rzeczy.', 'Save a suggestion with the heart or build an outfit yourself.')}</p>`}</section>
    ${hist.length ? `<section class="card"><h3>${L('Ostatnio noszone', 'Recently worn')}</h3><ul class="sz-hist">${hist.map((w) => `<li><b>${fmtDate(w.date, false)}</b><div class="sz-strip">${byId(w.items).map((x) => pic(x, 'xs')).join('')}</div><button class="icon-btn sm" data-action="unwear" data-id="${w.id}" title="${L('Usuń wpis', 'Delete entry')}" aria-label="${L('Usuń wpis', 'Delete entry')}: ${fmtDate(w.date, false)}">${icon('trash', 14)}</button></li>`).join('')}</ul></section>` : ''}`;
}

// ---------- wydarzenia, pranie, pakowanie (etap 5) ----------
const DAYS = (n) => `${n} ${L(plural(n, 'dzień', 'dni', 'dni'), n === 1 ? 'day' : 'days')}`;
const url = (o) => `#/szafa?${new URLSearchParams(Object.entries(o).filter(([, v]) => v)).toString()}`;
const spanOf = (e) => (isDay(e.end) && e.end > e.date ? Math.round((Date.parse(e.end) - Date.parse(e.date)) / 864e5) + 1 : 1);
// Trzy najbliższe wydarzenia z 7 dni: na jeden dzień dobieramy strój, na kilka dni pakowanie
function eventsHtml() {
  const t = today(), list = upcoming().filter((e) => isDay(e.date) && e.date >= t && e.date < addDays(t, 7)).slice(0, 3);
  const row = (e) => { const n = spanOf(e), o = O.guessOcc(e.title); return `<li><span><b>${esc(e.title)}</b><small>${e.date === t ? L('dziś', 'today') : e.date === addDays(t, 1) ? L('jutro', 'tomorrow') : fmtDate(e.date, false)}${n > 1 ? ` · ${DAYS(n)}` : e.time ? ` · ${esc(e.time)}` : ''}</small></span><a class="btn ghost sm" href="${n > 1 ? url({ v: 'pakowanie', d: e.date, n: Math.min(14, n) }) : url({ v: 'zestawy', d: e.date, occ: o })}">${n > 1 ? L('Spakuj się', 'Pack for it') : db.get(`wear:${e.date}`) ? L('Zobacz strój', 'See outfit') : L('Dobierz strój', 'Pick an outfit')}</a></li>`; };
  return `<section class="card"><div class="row-between"><h3>${L('Najbliższe wydarzenia', 'Coming up')}</h3><a class="btn ghost sm" href="${url({ v: 'pakowanie' })}">${icon('bag', 16)} ${L('Spakuj się', 'Pack a bag')}</a></div>${list.length ? `<ul class="sz-ev">${list.map(row).join('')}</ul>` : `<p class="muted small">${L('W kalendarzu nic nie ma na najbliższe 7 dni.', 'Nothing in your calendar for the next 7 days.')}</p>`}</section>`;
}
const tickRow = (x, { act, on, txt = '', rm = false }) => `<li class="sz-tick"><button type="button" class="tick sm${on ? ' on' : ''}" data-action="${act}" data-id="${x.id}" aria-pressed="${!!on}" aria-label="${esc(nameOf(x))}">${icon('check', 14)}</button>${pic(x, 'xs')}<span><b>${esc(nameOf(x))}</b>${txt ? `<small>${txt}</small>` : ''}</span>${rm ? `<button type="button" class="icon-btn sm" data-action="packrm" data-id="${x.id}" title="${L('Nie biorę', 'Leave it')}" aria-label="${L('Nie biorę', 'Leave it')}: ${esc(nameOf(x))}">${icon('close', 14)}</button>` : ''}</li>`;

const W = { off: new Set() }; // odznaczone na liście do prania
function washHtml() {
  const all = clothes(), due = O.laundry(all, wears(), today()), inWash = all.filter((x) => !x.todo && x.state === 'wash'), n = due.filter((r) => !W.off.has(r.x.id)).length;
  return `<section class="card"><h3>${L('Do prania', 'To wash')}</h3>${due.length ? `<ul class="sz-ticks">${due.map((r) => tickRow(r.x, { act: 'washpick', on: !W.off.has(r.x.id), txt: L(`na sobie ${r.n}× od ostatniego prania`, `worn ${r.n}× since the last wash`) })).join('')}</ul><div class="form-actions"><button class="btn" data-action="washgo"${n ? '' : ' disabled'}>${L(`Wrzuć do prania (${n})`, `Put in the wash (${n})`)}</button></div>` : `<p class="muted small">${L('Nic nie czeka. Lista liczy się z tego, co zapisujesz jako noszone.', 'Nothing waiting. The list is based on what you log as worn.')}</p>`}</section>
    ${inWash.length ? `<section class="card"><h3>${L('W praniu', 'In the wash')}</h3><p class="muted small">${L('Tych rzeczy nie ma teraz w propozycjach.', 'These are left out of suggestions for now.')}</p><ul class="sz-ticks">${inWash.map((x) => `<li class="sz-tick">${pic(x, 'xs')}<span><b>${esc(nameOf(x))}</b></span><button type="button" class="btn ghost sm" data-action="washone" data-id="${x.id}" aria-label="${L('Wyprane', 'Washed')}: ${esc(nameOf(x))}">${L('Wyprane', 'Washed')}</button></li>`).join('')}</ul>${inWash.length > 1 ? `<div class="form-actions"><button class="btn" data-action="washall">${L('Wszystko wyprane', 'All washed')}</button></div>` : ''}</section>` : ''}`;
}

const packed = () => { const r = db.get('pack:now'); return r ? O.clean.pack(r.data) : null; };
function packSet(p) {
  const days = Math.min(14, Math.max(1, Math.round(Number(p.n)) || 3)), date = isDay(p.d) ? p.d : today(), w = weatherOf(today());
  const manual = TEMPS().some(([v]) => v === p.t), guess = w ? O.feels(w[1], w[2]) : 13, t = manual ? p.t : TEMPS().map(([v]) => v).sort((a, b) => Math.abs(a - guess) - Math.abs(b - guess))[0];
  return { days, date, t, temp: Number(t), rain: p.rain === '1', occ: O.OCCS.includes(p.occ) ? p.occ : '' };
}
function packHtml(p) {
  const all = clothes(), saved = packed();
  if (saved && !p.n) {
    const items = saved.items.map((id) => all.find((x) => x.id === id)).filter(Boolean), done = items.filter((x) => saved.done.includes(x.id)).length;
    return `<section class="card"><div class="row-between"><h3>${L(`Lista na ${DAYS(saved.days)}`, `List for ${DAYS(saved.days)}`)}</h3><span class="muted small">${L(`spakowane ${done} z ${items.length}`, `${done} of ${items.length} packed`)}</span></div>
      <ul class="sz-ticks">${items.map((x) => tickRow(x, { act: 'packtick', on: saved.done.includes(x.id), txt: x.state === 'wash' ? L('w praniu', 'in the wash') : '', rm: true })).join('')}</ul>
      <p class="muted small">${under(saved.days)}</p>
      <div class="form-actions"><button class="btn ghost" data-action="packend">${L('Usuń listę', 'Delete list')}</button><button class="btn" data-action="packadd">${icon('plus', 16)} ${L('Dodaj rzecz', 'Add an item')}</button></div></section>`;
  }
  const s = packSet(p), r = O.pack({ clothes: all, wears: wears(), ...s }), q = (o) => url({ v: 'pakowanie', n: s.days, d: p.d, t: p.t, rain: p.rain, occ: p.occ, ...o });
  const miss = r.missing.map((m) => `<li><b>${CATS_PL()[m.cat]}</b><span>${m.have ? L(`pasuje ${m.have}, a przydałoby się ${m.need}`, `${m.have} suitable, ${m.need} would be better`) : L('nic nie pasuje do tej pogody i okazji', 'nothing suits this weather and occasion')}</span></li>`).join('');
  return `<section class="card sz-ctl"><h3>${L('Spakuj się na wyjazd', 'Pack for a trip')}</h3>
      <div class="sz-pset"><label>${L('Na ile dni', 'How many days')}<select data-pack="n">${[...Array(14)].map((_, i) => `<option value="${i + 1}"${s.days === i + 1 ? ' selected' : ''}>${DAYS(i + 1)}</option>`).join('')}</select></label><label>${L('Pogoda na miejscu', 'Weather there')}<select data-pack="t">${TEMPS().map(([v, l]) => `<option value="${v}"${s.t === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label></div>
      <div class="chips" role="group" aria-label="${L('Okazja', 'Occasion')}"><a class="chip${s.occ ? '' : ' on'}" href="${q({ occ: '' })}">${L('Każda okazja', 'Any occasion')}</a>${O.OCCS.map((o) => `<a class="chip${s.occ === o ? ' on' : ''}" href="${q({ occ: o })}">${OCC()[o]}</a>`).join('')}<a class="chip${s.rain ? ' on' : ''}" href="${q({ rain: s.rain ? '' : '1' })}">${ico('rain')} ${L('Pada', 'Raining')}</a></div></section>
    ${miss ? `<section class="card"><h3>${L('Może zabraknąć', 'You may run short')}</h3><ul class="sz-miss">${miss}</ul></section>` : ''}
    ${r.items.length ? `<section class="card"><div class="row-between"><h3>${L('Do walizki', 'For your bag')}</h3><span class="muted small">${nItems(r.items.length)}</span></div><div class="sz-grid pick">${r.items.map((x) => `<span class="sz-item">${pic(x)}<span class="sz-cap"><b>${esc(nameOf(x))}</b>${x.state === 'wash' ? `<small>${L('w praniu', 'in the wash')}</small>` : ''}</span></span>`).join('')}</div><p class="muted small sz-tip">${under(s.days)}</p><div class="form-actions"><button class="btn" data-action="packsave">${L('Zapisz listę do odhaczania', 'Save as a checklist')}</button></div></section>
    <section class="card"><h3>${L('Strój na każdy dzień', 'An outfit for each day')}</h3><ul class="sz-hist">${r.plan.map((d, i) => `<li><b>${L('Dzień', 'Day')} ${i + 1}</b><div class="sz-strip">${d.map((x) => pic(x, 'xs')).join('')}</div></li>`).join('')}</ul></section>` : ''}`;
}
const under = (n) => L(`Dolicz bieliznę i skarpety na ${DAYS(n)}.`, `Add underwear and socks for ${DAYS(n)}.`);
function packAdd(ctx) {
  const cur = packed(); if (!cur) return;
  const rest = clothes().filter((x) => !x.todo && x.state !== 'off' && !cur.items.includes(x.id));
  openModal(`<h2>${L('Dodaj do listy', 'Add to the list')}</h2>${rest.length ? `<div class="sz-grid pick">${rest.sort((a, b) => O.CATS.indexOf(a.cat) - O.CATS.indexOf(b.cat)).map((x) => `<button type="button" class="sz-item" data-to="${x.id}">${pic(x)}<span class="sz-cap"><b>${esc(nameOf(x))}</b></span></button>`).join('')}</div>` : `<p class="muted">${L('Wszystko z szafy jest już na liście.', 'Everything you own is already on the list.')}</p>`}`, { onMount(m) { hydrateImages(m); m.addEventListener('click', async (e) => { const id = e.target.closest('[data-to]')?.dataset.to; if (!id) return; const now = packed(); await db.save('pack', { ...now, items: [...now.items, id] }, 'pack:now'); closeModal(); ctx.rerender(); }); } });
}
// true = obsłużone
async function extraAction(a, id, p, ctx) {
  const upd = (i, o) => db.save('cloth', { ...db.get(i).data, ...o }, i), back = { state: 'ok', washed: today() };
  if (a === 'washpick') { if (W.off.has(id)) W.off.delete(id); else W.off.add(id); }
  else if (a === 'washgo') { const l = O.laundry(clothes(), wears(), today()).filter((r) => !W.off.has(r.x.id)); for (const r of l) await upd(r.x.id, { state: 'wash' }); W.off.clear(); toast(L(`W praniu: ${nItems(l.length)}`, `In the wash: ${nItems(l.length)}`)); }
  else if (a === 'washone') await upd(id, back);
  else if (a === 'washall') { for (const x of clothes().filter((y) => y.state === 'wash')) await upd(x.id, back); toast(L('Wszystko wróciło do szafy', 'Everything is back in the wardrobe')); }
  else if (a === 'packsave') {
    if (packed() && !confirm(L('Masz już zapisaną listę. Zastąpić ją?', 'You already have a saved list. Replace it?'))) return true;
    const s = packSet(p), r = O.pack({ clothes: clothes(), wears: wears(), ...s });
    await db.save('pack', { days: s.days, temp: s.temp, rain: s.rain, occ: s.occ, items: r.items.map((x) => x.id), done: [], created: today() }, 'pack:now'); location.hash = url({ v: 'pakowanie' }); return true;
  } else if (a === 'packtick') { const c = packed(); await db.save('pack', { ...c, done: c.done.includes(id) ? c.done.filter((x) => x !== id) : [...c.done, id] }, 'pack:now'); }
  else if (a === 'packrm') { const c = packed(); await db.save('pack', { ...c, items: c.items.filter((x) => x !== id), done: c.done.filter((x) => x !== id) }, 'pack:now'); }
  else if (a === 'packadd') { packAdd(ctx); return true; }
  else if (a === 'packend') { if (!confirm(L('Usunąć tę listę?', 'Delete this list?'))) return true; await db.remove('pack:now'); }
  else return false;
  ctx.rerender(); return true;
}

// ---------- ubrania ----------
const kindHtml = () => `<section class="card sz-ctl"><h3>${L('Jakie ubrania masz w szafie?', 'What clothes do you own?')}</h3><div class="sz-acts">${Object.entries(KIND()).map(([k, l]) => `<button class="btn ghost" data-action="kind" data-id="${k}">${l}</button>`).join('')}</div><p class="muted small">${L('Od tego zależy lista rodzajów i to, co z czym łączę. Zmienisz to pod listą ubrań.', 'This sets the list of kinds and how items are paired. You can change it below your clothes.')}</p></section>`;
function clothesHtml(p) {
  const all = clothes(), todo = all.filter((x) => x.todo), list = all.filter((x) => !x.todo), q = (cat) => `#/szafa?v=ubrania${cat ? `&cat=${cat}` : ''}`;
  if (!kind()) return kindHtml();
  if (!all.length) return `<div class="card">${emptyState(L('Zrób zdjęcia kilku ubrań na gładkim tle i dodaj je naraz. Kolor rozpozna się sam, a tło zniknie.', 'Take photos of a few clothes on a plain background and add them all at once. The colour is detected and the background removed for you.'), `<button class="btn" data-action="photos">${icon('camera', 18)} ${L('Dodaj zdjęcia', 'Add photos')}</button>`)}</div>`;
  const aside = list.filter((x) => (x.state || 'ok') !== 'ok'), shown = p.cat === 'aside' ? aside : p.cat ? list.filter((x) => x.cat === p.cat) : list;
  const card = (x) => `<button class="sz-item${(x.state || 'ok') !== 'ok' ? ' dim' : ''}" data-action="edit" data-id="${x.id}">${pic(x)}<span class="sz-cap"><b>${esc(nameOf(x))}</b><small>${(x.colors || []).map(swatch).join('')}${(x.state || 'ok') !== 'ok' ? STATE()[x.state] : WARM()[x.warm || 2]}</small></span></button>`;
  const order = (a, b) => O.CATS.indexOf(a.cat) - O.CATS.indexOf(b.cat) || (b.added || '').localeCompare(a.added || '');
  const due = O.STAGE >= 5 ? O.laundry(all, wears(), today()).length : 0, wash = O.STAGE >= 5 ? list.filter((x) => x.state === 'wash').length : 0;
  return `${due || wash ? `<a class="sz-today" href="${url({ v: 'pranie' })}"><span>${[due && L(`Do prania: ${nItems(due)}`, `To wash: ${nItems(due)}`), wash && L(`${due ? 'w' : 'W'} praniu: ${nItems(wash)}`, `${due ? 'in' : 'In'} the wash: ${nItems(wash)}`)].filter(Boolean).join(' · ')}</span>${icon('right', 16)}</a>` : ''}${todo.length ? `<section class="card sz-todo"><div class="sz-strip">${todo.slice(0, 5).map((x) => pic(x, 'sm')).join('')}</div><div><b>${L(`Do opisania: ${nItems(todo.length)}`, `To describe: ${nItems(todo.length)}`)}</b><p class="muted small">${L('Zanim je opiszesz, nie wejdą do zestawów.', 'They won’t appear in outfits until you describe them.')}</p></div><button class="btn sm" data-action="queue">${L('Opisz po kolei', 'Describe them')}</button></section>` : ''}
    ${list.length ? `<div class="chips"><a class="chip${p.cat ? '' : ' on'}" href="${q('')}">${L('Wszystko', 'All')} <b>${list.length}</b></a>${O.CATS.filter((c) => list.some((x) => x.cat === c) || p.cat === c).map((c) => `<a class="chip${p.cat === c ? ' on' : ''}" href="${q(c)}">${CATS_PL()[c]} <b>${list.filter((x) => x.cat === c).length}</b></a>`).join('')}${aside.length ? `<a class="chip${p.cat === 'aside' ? ' on' : ''}" href="${q('aside')}">${L('Pranie i odłożone', 'Wash and put away')} <b>${aside.length}</b></a>` : ''}</div>
    ${shown.length ? `<div class="sz-grid">${[...shown].sort(order).map(card).join('')}</div>` : `<div class="card">${emptyState(L('Nic tu jeszcze nie ma.', 'Nothing here yet.'), `<button class="btn" data-action="photos">${icon('camera', 18)} ${L('Dodaj zdjęcia', 'Add photos')}</button>`)}</div>`}` : ''}
    <label class="sz-temp"><span>${L('Ubrania w szafie', 'Clothes you own')}</span><select data-kind>${Object.entries(KIND()).map(([k, l]) => `<option value="${k}"${k === kind() ? ' selected' : ''}>${l}</option>`).join('')}</select></label>`;
}

const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/*';
function pickFiles(multiple, done) { const i = document.createElement('input'); i.type = 'file'; i.accept = ACCEPT; i.multiple = multiple; i.onchange = () => { if (i.files.length) done([...i.files]); }; i.click(); }
// Kilka zdjęć naraz: każde od razu ląduje w szafie jako „do opisania”, więc przerwanie w połowie niczego nie gubi
async function addPhotos(files, ctx) {
  if (document.querySelector('.sz-busy')) return;
  let ok = 0; const bar = document.createElement('div'); bar.className = 'sz-busy'; bar.setAttribute('role', 'status'); document.body.append(bar);
  for (const [i, f] of files.entries()) {
    bar.innerHTML = `<span>${L(`Zdjęcie ${i + 1} z ${files.length}`, `Photo ${i + 1} of ${files.length}`)}</span><span class="pbar"><span style="width:${((i + 1) / files.length) * 100}%;background:var(--accent)"></span></span>`;
    try {
      const img = await I.loadPhoto(f), cut = I.cutOut(img), { blob, ext } = await I.toFile(cut || img, !!cut), photo = `clothes/${uid()}.${ext}`;
      await db.putBlob(photo, blob);
      let orig = '';
      if (cut && !I.hasAlpha(img)) { const o = await I.toFile(img, false); orig = `clothes/${uid()}.jpg`; await db.putBlob(orig, o.blob); } // do poprawienia wycięcia; znika po opisaniu
      await db.save('cloth', { photo, orig, colors: I.colorsOf(cut || img, !!cut), print: !!cut && O.hasPrint(cut.data), warm: 2, occ: [], state: 'ok', todo: true, added: today(), at: Date.now() }); ok++;
    } catch (e) { console.error(e); }
  }
  bar.remove();
  toast(ok === files.length ? L(`Dodane: ${nItems(ok)}`, `Added: ${nItems(ok)}`) : L(`Dodane: ${ok} z ${files.length}. Reszty nie dało się odczytać.`, `Added ${ok} of ${files.length}. The rest couldn’t be read.`), 4000);
  if (!/^#\/szafa/.test(location.hash)) return; // ktoś przeszedł dalej: nie wyskakujemy z oknem
  ctx.rerender(); if (ok && !document.querySelector('.modal-wrap')) queue(ctx);
}
function queue(ctx) { const next = clothes().filter((x) => x.todo).sort((a, b) => (a.at || 0) - (b.at || 0))[0]; if (next) form(next, ctx, true); else { closeModal(); ctx.rerender(); } }

// `back`: drugie zdjęcie w tym samym oknie, nie zmienia rozpoznanego koloru
function photoField(m, x, sel = '[data-photo]', back = false) {
  const box = m.querySelector(sel); let src = null, out = null, cut = false, tol = 34, dirty = false, timer = 0;
  const show = () => {
    const can = src ? !I.hasAlpha(src) : x.orig || /\.jpg$/.test(x.photo || '');
    box.innerHTML = `<div class="sz-pic big">${icon('shirt', 32)}${out ? '' : x.photo ? `<img data-blob="${esc(x.photo)}" alt="">` : ''}</div><div class="sz-pbtns">
      <button type="button" class="btn ghost sm" data-pick>${icon('camera', 16)} ${x.photo || src ? L('Zmień zdjęcie', 'Change photo') : L('Dodaj zdjęcie', 'Add photo')}</button>
      ${x.photo || src ? `<button type="button" class="btn ghost sm" data-rot>${icon('repeat', 16)} ${L('Obróć', 'Rotate')}</button>` : ''}
      ${can ? `<label class="inline"><input type="checkbox" data-cut${cut ? ' checked' : ''}> ${L('Wytnij tło', 'Remove background')}</label>` : ''}
      ${can && cut ? `<label>${L('Ile tła usunąć', 'How much to remove')}<input type="range" data-tol min="12" max="80" value="${tol}"></label>` : ''}</div>`;
    if (out) box.querySelector('.sz-pic').append(I.toCanvas(out)); else hydrateImages(box);
    box.querySelector('[data-pick]').onclick = () => pickFiles(false, async ([f]) => { try { src = await I.loadPhoto(f); } catch (e) { toast(e.message); return; } dirty = true; cut = true; apply(!back); });
    const t = box.querySelector('[data-rot]'); if (t) t.onclick = () => redo(true);
    const c = box.querySelector('[data-cut]'); if (c) c.onchange = () => { cut = c.checked; redo(); };
    const r = box.querySelector('[data-tol]'); if (r) r.oninput = () => { tol = Number(r.value); clearTimeout(timer); timer = setTimeout(redo, 120); };
  };
  const redo = async (turn = false) => { clearTimeout(timer); timer = 0; try { await source(); } catch { cut = !!x.orig; show(); toast(L('Nie udało się wczytać zdjęcia. Sprawdź internet.', 'Could not load the photo. Check your connection.')); return; } if (turn) src = I.rotate(src); dirty = true; apply(); };
  // wycinamy zawsze z oryginału, nie z już wyciętego
  const source = async () => { if (!src) { const u = await db.getBlobUrl(x.orig || x.photo); src = await I.loadPhoto(await (await fetch(u)).blob()); if (I.hasAlpha(src)) cut = true; } };
  const apply = (colors = false) => {
    const c = cut ? I.cutOut(src, tol) : null;
    if (cut && !c) { cut = false; toast(L('Tło jest zbyt podobne do ubrania. Zostawiam zdjęcie bez zmian.', 'The background is too similar to the item, so the photo stays as it is.'), 4000); }
    out = c || src; show(); if (colors) m.querySelector('form').dispatchEvent(new CustomEvent('sz:colors', { detail: { colors: I.colorsOf(out, !!c), print: !!c && O.hasPrint(c.data) } }));
  };
  cut = !!x.orig; show();
  return async () => {
    if (timer) { clearTimeout(timer); await redo(); } // zapis tuż po ruszeniu suwaka
    if (!dirty) return { photo: x.photo || '', old: x.orig ? [x.orig] : [] };
    const { blob, ext } = await I.toFile(out, cut), photo = `clothes/${uid()}.${ext}`; await db.putBlob(photo, blob);
    return { photo, old: [x.photo, x.orig].filter(Boolean) };
  };
}
const colorPick = (sel) => `<div class="sz-colors">${Object.keys(O.COLORS).map((c) => `<button type="button" class="sz-col${sel.includes(c) ? ' on' : ''}" data-col="${c}" aria-pressed="${sel.includes(c)}" aria-label="${COLOR()[c]}" title="${COLOR()[c]}">${swatch(c)}</button>`).join('')}</div>`;

function form(x = {}, ctx, inQueue = false) {
  let colors = [...(x.colors || [])], took = ''; const todo = clothes().filter((c) => c.todo && c.id !== x.id), left = inQueue ? todo.length + 1 : 0;
  openModal(`<h2>${x.id && !x.todo ? esc(nameOf(x)) : L('Nowa rzecz', 'New item')}</h2><form class="form">
    <div class="sz-photo" data-photo></div>
    <div data-backbox></div>
    <fieldset><legend>${L('Co to jest?', 'What is it?')}</legend>${pills('cat', Object.fromEntries(Object.entries(CAT()).filter(([k]) => k !== 'full' || O.typesFor('full', x.type).length)), x.cat || '', { toggleable: false })}</fieldset>
    <fieldset data-typebox hidden></fieldset>
    <fieldset data-heelbox hidden></fieldset>
    <fieldset data-fit hidden><legend>${L('Jaki krój?', 'What fit?')}</legend>${pills('fit', FIT(), x.fit || 'reg', { toggleable: false })}</fieldset>
    <fieldset><legend>${L('Kolor', 'Colour')} <span class="muted" data-colname></span></legend><div data-colors></div></fieldset>
    <label class="inline" data-print hidden><input type="checkbox" name="print"${x.print ? ' checked' : ''}> ${L('Ma nadruk', 'Has a print')}</label>
    <fieldset><legend>${L('Jak grzeje?', 'How warm is it?')}</legend>${pills('warm', WARM(), x.warm || 2, { toggleable: false })}</fieldset>
    <fieldset><legend>${L('Na jaką okazję?', 'For which occasions?')} <span class="muted">${L('puste = każda', 'none = any')}</span></legend><div class="chip-checks">${O.OCCS.map((o) => `<label class="chip-check"><input type="checkbox" name="occ_${o}"${(x.occ || []).includes(o) ? ' checked' : ''}> ${OCC()[o]}</label>`).join('')}</div></fieldset>
    <label class="inline" data-rain hidden><input type="checkbox" name="rain"${x.rain ? ' checked' : ''}> ${L('Nadaje się na deszcz', 'Good in the rain')}</label>
    ${x.id && !x.todo ? `<fieldset><legend>${L('Gdzie jest teraz?', 'Where is it now?')}</legend>${pills('state', STATE(), x.state || 'ok', { toggleable: false })}</fieldset>` : ''}
    <div class="row2"><label>${L('Nazwa (opcjonalnie)', 'Name (optional)')}<input name="name" value="${esc(x.name || '')}" placeholder="${L('np. ulubiona bluza', 'e.g. favourite hoodie')}"></label>
      <label>${L('Cena (opcjonalnie)', 'Price (optional)')}<input name="price" inputmode="decimal" value="${esc(x.price ?? '')}" placeholder="${L('np. 120', 'e.g. 120')}"></label></div>
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}${O.STAGE >= 2 && x.id && !x.todo && (x.state || 'ok') === 'ok' ? `<a class="btn ghost" href="#/szafa?v=zestawy&od=${encodeURIComponent(x.id)}" data-from>${L('Dobierz do tego resztę', 'Build an outfit around it')}</a>` : ''}<button class="btn">${left > 1 ? L(`Zapisz i następna (${left - 1})`, `Save and next (${left - 1})`) : L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const f = m.querySelector('form'), take = photoField(m, x); let saving = false; bindPills(m);
      const paint = () => { m.querySelector('[data-colors]').innerHTML = colorPick(colors); m.querySelector('[data-colname]').textContent = colors.map((c) => COLOR()[c]).join(L(' i ', ' and ')) || L('wybierz najwyżej dwa', 'pick up to two'); };
      const rain = () => { m.querySelector('[data-rain]').hidden = !['shoes', 'outer'].includes(f.elements.cat.value); };
      // Tył: z telefonu albo jedno ze zdjęć dodanych razem z tym; taka rzecz znika wtedy z listy do opisania
      let takeBack = null;
      const backField = (b, open = false) => {
        const box = m.querySelector('[data-backbox]'), near = todo.filter((c) => c.photo).sort((a, c) => Math.abs((a.at || 0) - (x.at || 0)) - Math.abs((c.at || 0) - (x.at || 0))).slice(0, 4);
        if (b) { box.innerHTML = `<fieldset><legend>${L('Tył', 'Back')}</legend><div class="sz-photo" data-back></div><button type="button" class="btn ghost sm" data-noback>${icon('trash', 16)} ${L('Usuń zdjęcie tyłu', 'Remove back photo')}</button></fieldset>`; takeBack = photoField(m, b, '[data-back]', true); return; }
        takeBack = null;
        box.innerHTML = open && near.length ? `<fieldset><legend>${L('Które zdjęcie pokazuje tył?', 'Which photo shows the back?')}</legend><div class="sz-acts">${near.map((c) => `<button type="button" class="sz-pick" data-useback="${c.id}" aria-label="${L('To jest tył', 'This is the back')}: ${esc(nameOf(c))}">${pic(c, 'sm')}</button>`).join('')}<button type="button" class="btn ghost sm" data-newback>${icon('camera', 16)} ${L('Wybierz inne zdjęcie', 'Choose another photo')}</button></div></fieldset>` : `<button type="button" class="btn ghost sm" data-addback${near.length ? '' : ' data-newback'}>${icon('plus', 16)} ${L('Dodaj zdjęcie tyłu', 'Add a photo of the back')}</button>`; hydrateImages(box);
      };
      const heels = () => {
        const list = O.heelsFor(f.elements.type?.value), box = m.querySelector('[data-heelbox]'), cur = f.elements.heel?.value ?? x.heel ?? '';
        box.hidden = !list.length; box.innerHTML = list.length ? `<legend>${L('Jaki obcas?', 'What heel?')}</legend>${pills('heel', Object.fromEntries(list.map((h) => [h, HEEL()[h]])), list.includes(cur) ? cur : '')}` : '';
      };
      const types = () => {
        const cat = f.elements.cat.value, list = O.typesFor(cat, x.type), box = m.querySelector('[data-typebox]'), cur = f.elements.type?.value || x.type || '';
        box.hidden = !list.length; box.innerHTML = list.length ? `<legend>${L('Jaki rodzaj?', 'What kind?')}</legend>${pills('type', Object.fromEntries(list.map((t) => [t, TYPE()[t][0]])), list.includes(cur) ? cur : '', { toggleable: false })}` : '';
        m.querySelector('[data-print]').hidden = !['top', 'layer', 'bottom', 'full'].includes(cat); m.querySelector('[data-fit]').hidden = !FITS.includes(cat); heels();
      };
      types(); paint(); rain(); backField(x.back ? { photo: x.back } : null);
      f.addEventListener('sz:colors', (e) => { colors = e.detail.colors; f.elements.print.checked = e.detail.print; paint(); });
      m.addEventListener('click', (e) => {
        const c = e.target.closest('[data-col]')?.dataset.col; if (c) { colors = colors.includes(c) ? colors.filter((y) => y !== c) : [...colors, c].slice(-2); paint(); m.querySelector(`[data-col="${c}"]`).focus(); }
        if (e.target.closest('[data-pill="cat"]')) { rain(); types(); }
        if (e.target.closest('[data-pill="type"]')) heels();
        if (e.target.closest('[data-newback]')) { backField({}); m.querySelector('[data-back] [data-pick]').click(); }
        else if (e.target.closest('[data-addback]')) backField(null, true);
        if (e.target.closest('[data-noback]')) { took = ''; backField(null); }
        const u = e.target.closest('[data-useback]')?.dataset.useback; if (u) { const c = todo.find((y) => y.id === u); took = u; backField({ photo: c.photo, orig: c.orig }); }
      });
      f.onsubmit = async (e) => {
        e.preventDefault(); if (saving) return; const d = formData(f);
        if (!d.cat) { toast(L('Zaznacz, co to jest.', 'Choose what it is.')); return; }
        if (O.typesOf(d.cat).length && !d.type) { toast(L('Zaznacz rodzaj, bo od niego zależy, co do czego pasuje.', 'Choose the kind, because it decides what goes with what.')); return; }
        saving = true;
        try {
          const { photo, old } = await take(), b = takeBack ? await takeBack() : { photo: '', old: [] }, price = num(d.price);
          await db.save('cloth', { ...(x.id ? db.get(x.id)?.data : { added: today() }), photo, back: b.photo, orig: '', cat: d.cat, type: d.type || '', print: !!d.print && ['top', 'layer', 'bottom', 'full'].includes(d.cat), fit: FITS.includes(d.cat) && d.fit !== 'reg' ? d.fit : '', heel: d.cat === 'shoes' ? d.heel ?? x.heel ?? '' : '', colors, warm: Number(d.warm) || 2, occ: O.OCCS.filter((o) => d[`occ_${o}`]), rain: !!d.rain && ['shoes', 'outer'].includes(d.cat), name: d.name.trim(), price: price > 0 ? price : null, state: d.state || x.state || 'ok', ...(x.state === 'wash' && d.state === 'ok' ? { washed: today() } : {}), todo: false }, x.id || null);
          if (took) await db.remove(took);
          for (const o of [...old, ...b.old, ...(x.back && x.back !== b.photo ? [x.back] : [])]) await db.deleteBlob(o);
        } catch (err) { saving = false; toast(err?.message || L('Nie udało się zapisać', 'Could not save')); return; }
        if (left > 1) { queue(ctx); return; }
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-from]')?.addEventListener('click', (e) => { e.preventDefault(); const h = e.currentTarget.getAttribute('href'); closeModal(); setTimeout(() => { location.hash = h; }, 60); });
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L('Usunąć tę rzecz z szafy? Jeśli już jej nie nosisz, możesz ją zamiast tego odłożyć.', 'Delete this item? If you just don’t wear it any more, you can put it away instead.'))) return;
        await db.remove(x.id); for (const o of [x.photo, x.orig, x.back].filter(Boolean)) await db.deleteBlob(o);
        if (left > 1) { queue(ctx); return; }
        closeModal(); ctx.rerender(); deletedToast();
      });
    },
  });
}

// ---------- okna zestawów ----------
function swapModal(i, id, p, ctx) {
  const { s, list } = proposals(p), o = list[i], x = o?.items.find((y) => y.id === id); if (!x) return;
  const alt = O.swaps({ clothes: clothes(), items: o.items, how: o.how, cat: x.cat, id, wears: wears().filter((w) => w.date < s.date), ...s });
  const set = (items) => { S.edits[i] = items.map((y) => y.id); closeModal(); ctx.rerender(); };
  openModal(`<h2>${L('Wymień', 'Swap')}: ${esc(nameOf(x))}</h2>${alt.length ? `<div class="sz-grid pick">${alt.map((a) => `<button type="button" class="sz-item${a.off || a.bad ? ' dim' : ''}" data-to="${a.x.id}">${pic(a.x)}<span class="sz-cap"><b>${esc(nameOf(a.x))}</b><small>${a.bad ? L('nie pasuje do reszty', 'doesn’t go with the rest') : a.off ? L('nie na tę pogodę', 'not for this weather') : WARM()[a.x.warm || 2]}</small></span></button>`).join('')}</div>` : `<p class="muted">${L('Nie masz nic innego w tej kategorii.', 'You have nothing else in this category.')}</p>`}
    ${['layer', 'outer', 'extra'].includes(x.cat) || (x.cat === 'top' && o.items.some((y) => y !== x && ['top', 'layer'].includes(y.cat))) ? `<div class="form-actions"><button type="button" class="btn ghost" data-drop>${L('Bez tej rzeczy', 'Leave it out')}</button></div>` : ''}`, {
    onMount(m) {
      hydrateImages(m);
      m.addEventListener('click', (e) => { const t = e.target.closest('[data-to]'); if (t) set(o.items.map((y) => (y.id === id ? alt.find((a) => a.x.id === t.dataset.to).x : y))); else if (e.target.closest('[data-drop]')) set(o.items.filter((y) => y.id !== id)); });
    },
  });
}
// Własny zestaw: najwyżej jedna rzecz z kategorii, a dodatków ile chcesz; koszulę można założyć na koszulkę
function composeModal(ctx, start = []) {
  const all = clothes().filter((x) => !x.todo && x.state !== 'off'); let sel = [...start];
  if (!all.length) { toast(L('Najpierw dodaj ubrania.', 'Add some clothes first.')); return; }
  openModal(`<h2>${L('Złóż zestaw', 'Build an outfit')}</h2><form class="form"><div class="sz-comp">${O.CATS.filter((c) => all.some((x) => x.cat === c)).map((c) => `<fieldset><legend>${CATS_PL()[c]}</legend><div class="sz-grid pick">${all.filter((x) => x.cat === c).map((x) => `<button type="button" class="sz-item${sel.includes(x.id) ? ' on' : ''}" data-p="${x.id}" aria-pressed="${sel.includes(x.id)}" aria-label="${esc(nameOf(x))}">${pic(x)}</button>`).join('')}</div></fieldset>`).join('')}</div>
    <label>${L('Notatka (opcjonalnie)', 'Note (optional)')}<input name="note" placeholder="${L('np. na spotkania', 'e.g. for meetings')}"></label>
    <label>${L('Dzień noszenia', 'Day worn')}<input type="date" name="date" value="${today()}"></label>
    <div class="form-actions"><button type="button" class="btn ghost" data-wear>${L('Zapisz jako noszone', 'Log as worn')}</button><button class="btn">${L('Zapisz zestaw', 'Save outfit')}</button></div></form>`, {
    wide: true,
    onMount(m) {
      hydrateImages(m); const f = m.querySelector('form'), cat = (id) => all.find((x) => x.id === id)?.cat, shirt = (id) => O.isShirt(all.find((x) => x.id === id) || {}), enough = () => { if (sel.length > 1) return true; toast(L('Wybierz co najmniej dwie rzeczy.', 'Pick at least two items.')); return false; };
      m.addEventListener('click', (e) => { const id = e.target.closest('[data-p]')?.dataset.p; if (!id) return; sel = sel.includes(id) ? sel.filter((y) => y !== id) : [...sel.filter((y) => cat(y) !== cat(id) || cat(id) === 'extra' || (cat(id) === 'top' && shirt(y) !== shirt(id))), id]; m.querySelectorAll('[data-p]').forEach((b) => { const on = sel.includes(b.dataset.p); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); });
      f.onsubmit = async (e) => { e.preventDefault(); if (!enough()) return; await db.save('outfit', { items: sel, note: f.elements.note.value.trim(), fav: true, by: 'me', created: today() }); closeModal(); ctx.rerender(); savedToast(L('Zestaw zapisany', 'Outfit saved')); };
      m.querySelector('[data-wear]').onclick = async () => { const d = f.elements.date.value; if (!enough()) return; if (!d) { toast(L('Podaj dzień.', 'Pick a day.')); return; } if (await wear(d, sel)) { closeModal(); ctx.rerender(); } };
    },
  });
}
async function wear(date, items, occ = '') {
  const old = db.get(`wear:${date}`);
  if (old && !confirm(L(`Masz już zapisany strój na ${fmtDate(date, false)}. Zastąpić go?`, `You already logged an outfit for ${fmtDate(date, false)}. Replace it?`))) return false;
  await db.save('wear', { date, items, occ }, `wear:${date}`); toast(L('Zapisane. Te rzeczy przez kilka dni będą niżej w propozycjach.', 'Saved. These will rank lower for a few days.'), 3000); return true;
}

// ---------- wnioski ----------
function insightsHtml() {
  const all = clothes().filter((x) => !x.todo), r = O.insights(all, wears(), today()), b = O.whatToBuy(all), need = O.RULES.insightsFrom, max = Math.max(1, ...r.cats.map((c) => c.n));
  if (!all.length) return `<div class="card">${emptyState(L('Wnioski pojawią się, gdy dodasz ubrania.', 'Insights appear once you add clothes.'), `<a class="btn" href="#/szafa?v=ubrania">${L('Przejdź do ubrań', 'Go to clothes')}</a>`)}</div>`;
  const g = b.gain[0], li = (x, txt) => `<li><button data-action="edit" data-id="${x.id}">${pic(x, 'xs')}<b>${esc(nameOf(x))}</b><span>${txt}</span></button></li>`;
  return `<div class="grid-2"><section class="card"><h3>${L('Co masz w szafie', 'What you own')}</h3><ul class="sz-bars">${r.cats.map((c) => `<li><span>${CATS_PL()[c.cat]}</span><span class="pbar"><span style="width:${(c.n / max) * 100}%;background:var(--mc)"></span></span><b>${c.n}</b></li>`).join('')}</ul></section>
    <section class="card"><h3>${L('Co da najwięcej nowych zestawów', 'What would add the most outfits')}</h3>${g?.plus ? `<p>${L(`Zestawy w pasujących kolorach z tego, co masz: <b>${b.now}</b>. Dojdzie:`, `Outfits in matching colours from what you own: <b>${b.now}</b>. You’d gain:`)}</p><ul class="sz-gain">${b.gain.map((c) => `<li><span>${{ top: L('Jeszcze jedna góra', 'One more top'), bottom: L('Jeszcze jeden dół', 'One more bottom'), shoes: L('Jeszcze jedna para butów', 'One more pair of shoes') }[c.cat]}</span><b>+${c.plus}</b></li>`).join('')}</ul><p class="muted small">${L('Liczone dla rzeczy w spokojnym kolorze, np. szarym.', 'Counted for an item in a neutral colour, like grey.')}</p>` : `<p class="muted small">${L('Dodaj góry, doły i buty, żeby to policzyć.', 'Add tops, bottoms and shoes to work this out.')}</p>`}</section></div>
    ${r.days < need ? `<section class="card"><h3>${L('Co nosisz, a co leży', 'What you wear and what you don’t')}</h3><span class="pbar sz-prog"><span style="width:${(r.days / need) * 100}%;background:var(--mc)"></span></span><p class="muted small">${L(`Zapisane dni: ${r.days} z ${need}. Wcześniej te liczby niewiele by mówiły.`, `Days logged: ${r.days} of ${need}. Before that the numbers wouldn’t mean much.`)}</p></section>`
    : `<div class="grid-2"><section class="card"><h3>${L('Najczęściej noszone', 'Most worn')}</h3><ul class="sz-list">${r.most.slice(0, 6).map((o) => li(o.x, `${o.n}×`)).join('')}</ul></section>
      <section class="card"><h3>${L(`Nienoszone od ${O.RULES.forgotten} dni`, `Not worn for ${O.RULES.forgotten} days`)}</h3>${r.idle.length ? `<ul class="sz-list">${r.idle.slice(0, 6).map((o) => li(o.x, o.last ? L(`ostatnio ${fmtDate(o.last, false)}`, `last ${fmtDate(o.last, false)}`) : L('ani razu', 'never'))).join('')}</ul>${r.idle.length > 6 ? `<p class="muted small">${L(`I jeszcze ${nItems(r.idle.length - 6)}.`, `And ${nItems(r.idle.length - 6)} more.`)}</p>` : ''}` : `<p class="muted small">${L('Nosisz wszystko, co masz.', 'You wear everything you own.')}</p>`}</section></div>
      ${r.cost.length ? `<section class="card"><h3>${L('Koszt jednego założenia', 'Cost per wear')}</h3><ul class="sz-list">${r.cost.slice(0, 6).map((o) => li(o.x, `${fmtNum(o.per, 0)} ${L('zł', 'PLN')}`)).join('')}</ul></section>` : ''}`}`;
}

// ---------- inspiracje ----------
const needTxt = (n) => nameOf({ cat: n.cat, colors: [n.color] });
function ideasHtml() {
  const list = rows('inspo').sort((a, b) => (b.created || '').localeCompare(a.created || '')), all = clothes();
  const head = `<section class="card sz-ask"><div><h3>${L('Poproś Claude’a o pomysły', 'Ask Claude for ideas')}</h3><p class="muted small">${L('Claude z podłączonym Day by Day widzi opisy Twoich ubrań, ale nie zdjęcia.', 'Claude connected to Day by Day sees your clothes’ descriptions, not the photos.')}</p></div><button class="btn ghost sm" data-action="ask">${icon('copy', 16)} ${L('Skopiuj prośbę', 'Copy the request')}</button></section>`;
  if (!list.length) return `${head}<div class="card">${emptyState(L('Dodaj zdjęcie stroju, który Ci się podoba, i zaznacz, co na nim jest. Pokażę najbliższe rzeczy z Twojej szafy.', 'Add a photo of an outfit you like and mark what’s in it. You’ll see the closest items you own.'), `<button class="btn" data-action="idea">${icon('plus', 18)} ${L('Dodaj inspirację', 'Add an idea')}</button>`)}</div>`;
  return `${head}<div class="row-between sz-h"><h3>${L('Twoje inspiracje', 'Your ideas')}</h3><button class="btn sm" data-action="idea">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></div><div class="sz-ideas">${list.map((o) => {
    const r = O.recreate(o.need, all), have = r.filter((x) => x.x).length, link = safeLink(o.link);
    return `<article class="card sz-idea">${o.photo ? `<img class="sz-iphoto" data-blob="${esc(o.photo)}" alt="${L('Inspiracja', 'Idea')}">` : ''}<div class="sz-ibody">${o.by === 'claude' ? `<span class="link-tag">${L('od Claude’a', 'from Claude')}</span>` : ''}${o.note ? `<p>${esc(o.note)}</p>` : ''}${link ? `<a class="link-tag" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${ico('link')} ${L('Zobacz źródło', 'See the source')}</a>` : ''}
      ${r.length ? `<ul class="sz-match">${r.map((n) => `<li>${n.x ? pic(n.x, 'xs') : `<span class="sz-pic xs none">${icon('close', 14)}</span>`}<span>${esc(needTxt(n.need))}<small>${n.x ? (n.exact ? L('masz', 'you have it') : L(`zamiast tego: ${esc(nameOf(n.x))}`, `instead: ${esc(nameOf(n.x))}`)) : L('nie masz nic podobnego', 'nothing similar')}</small></span></li>`).join('')}</ul>` : `<p class="muted small">${L('Zaznacz, co jest na zdjęciu, a dopasuję Twoje rzeczy.', 'Mark what’s in the photo to match your clothes.')}</p>`}
      <div class="sz-acts">${have > 1 ? `<button class="btn sm" data-action="ideaset" data-id="${o.id}">${L('Zapisz jako zestaw', 'Save as outfit')}</button>` : ''}<button class="btn ghost sm" data-action="ideaedit" data-id="${o.id}">${L('Edytuj', 'Edit')}</button></div></div></article>`; }).join('')}</div>`;
}
function ideaForm(x, ctx) {
  let need = (x.need || []).map((n) => ({ ...n })), file = null;
  openModal(`<h2>${x.id ? L('Edytuj inspirację', 'Edit idea') : L('Nowa inspiracja', 'New idea')}</h2><form class="form"><div class="sz-photo"><div class="sz-pic big" data-pv>${icon('camera', 32)}${x.photo ? `<img data-blob="${esc(x.photo)}" alt="">` : ''}</div><div class="sz-pbtns"><button type="button" class="btn ghost sm" data-pick>${icon('camera', 16)} ${x.photo ? L('Zmień zdjęcie', 'Change photo') : L('Dodaj zdjęcie', 'Add photo')}</button></div></div>
    <fieldset><legend>${L('Co jest w tym stroju?', 'What’s in this outfit?')}</legend><div data-need></div><button type="button" class="btn ghost sm" data-more>${icon('plus', 16)} ${L('Dodaj element', 'Add a piece')}</button></fieldset>
    <label>${L('Notatka (opcjonalnie)', 'Note (optional)')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. podoba mi się ta kurtka', 'e.g. I like this jacket')}"></label>
    <label>${L('Link (opcjonalnie)', 'Link (optional)')}<input type="url" name="link" value="${esc(x.link || '')}" placeholder="https://…"></label>
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      hydrateImages(m); const box = m.querySelector('[data-need]'), f = m.querySelector('form'); let saving = false;
      const opt = (o, v) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('');
      const paint = () => { box.innerHTML = need.map((n, i) => `<div class="sz-need"><select data-i="${i}" data-k="cat" aria-label="${L('Rodzaj', 'Type')}">${opt(CAT(), n.cat)}</select><select data-i="${i}" data-k="color" aria-label="${L('Kolor', 'Colour')}">${opt(COLOR(), n.color)}</select><button type="button" class="icon-btn sm" data-rm="${i}" aria-label="${L('Usuń element', 'Remove piece')}">${icon('close', 14)}</button></div>`).join(''); };
      if (!need.length) need = [{ cat: 'top', color: 'white' }, { cat: 'bottom', color: 'black' }, { cat: 'shoes', color: 'white' }]; paint();
      box.onchange = (e) => { const s = e.target; need[s.dataset.i][s.dataset.k] = s.value; };
      box.onclick = (e) => { const i = e.target.closest('[data-rm]')?.dataset.rm; if (i !== undefined) { need.splice(Number(i), 1); paint(); } };
      m.querySelector('[data-more]').onclick = () => { need.push({ cat: O.CATS.find((c) => !need.some((n) => n.cat === c)) || 'extra', color: 'black' }); paint(); };
      m.querySelector('[data-pick]').onclick = () => pickFiles(false, async ([g]) => { try { file = await compressImage(g, 1000); } catch (e) { toast(e.message); return; } const pv = m.querySelector('[data-pv]'); pv.querySelector('img')?.remove(); const i = new Image(); i.className = 'loaded'; i.alt = ''; i.src = URL.createObjectURL(file); pv.append(i); });
      f.onsubmit = async (e) => {
        e.preventDefault(); if (saving) return; saving = true; let photo = x.photo || '';
        try { if (file) { photo = `clothes/${uid()}.jpg`; await db.putBlob(photo, file); } await db.save('inspo', { ...(x.id ? db.get(x.id)?.data : { created: today(), by: 'me' }), photo, need, note: f.elements.note.value.trim(), link: safeLink(f.elements.link.value.trim()) }, x.id || null); if (file && x.photo) await db.deleteBlob(x.photo); } catch (err) { saving = false; toast(err?.message || L('Nie udało się zapisać', 'Could not save')); return; }
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć tę inspirację?', 'Delete this idea?'))) return; await db.remove(x.id); if (x.photo) await db.deleteBlob(x.photo); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}
const ASK = () => L(`Zajrzyj przez konektor Day by Day do mojej szafy (rekordy "cloth", pomiń te ze state innym niż "ok" i z todo). Zaproponuj 3 zestawy na najbliższe dni i zapisz je jako "outfit" z by: "claude" i krótką notatką. Poszukaj też w sieci 3 stylizacji, które da się złożyć z podobnych rzeczy, i zapisz je jako "inspo" z linkiem i listą need. ${kind() === 'w' ? 'To damskie ubrania. ' : kind() === 'm' ? 'To męskie ubrania. ' : ''}Koszuli, polo i bluzki nie dawaj pod bluzę. Pod bluzą i swetrem${kind() === 'w' ? '' : ' oraz koszulą'} zawsze musi być konkretna koszulka albo podkoszulek. Koszula jest zapięta i wpuszczona (how: "in") albo rozpięta na gładkim T-shircie (how: "open"). Poniżej 8° sama koszulka pod kurtką to za mało. Dresów nie łącz z koszulą. Do luźnej góry dobieraj wąski dół i odwrotnie. Jeden mocny kolor i jeden wzór na zestaw. Nie proponuj rzeczy, których nie mam, chyba że napiszesz to wprost.`, `Use the Day by Day connector to look at my wardrobe ("cloth" records, skip those whose state isn't "ok" and those with todo). Suggest 3 outfits for the coming days and save them as "outfit" with by: "claude" and a short note. Also search the web for 3 looks I could build from similar items and save them as "inspo" with a link and a need list. ${kind() === 'w' ? 'These are women’s clothes. ' : kind() === 'm' ? 'These are men’s clothes. ' : ''}Never put a shirt, polo or blouse under a hoodie. Under a hoodie${kind() === 'w' ? ' or sweater' : ', sweater or shirt'} always name a specific tee or undershirt. A shirt is buttoned and tucked in (how: "in") or open over a plain tee (how: "open"). Below 8° a tee alone under a jacket is not enough. Don't pair joggers with a shirt. Pair a loose top with a slim bottom and the other way round. One strong colour and one pattern per outfit. Don't suggest things I don't own unless you say so.`);

// ---------- Dziś ----------
// Jeden pasek: to, co masz na sobie, albo skrót do propozycji
export function outfitTodayHtml(d = today()) {
  if (O.STAGE < 2 || d !== today() || !M.moduleOn('szafa') || !M.MODULES.szafa) return '';
  kind(); const all = clothes(); if (all.filter((x) => !x.todo).length < 3) return '';
  const w = db.get(`wear:${d}`)?.data, items = w ? O.clean.wear(w).items.map((id) => all.find((x) => x.id === id)).filter(Boolean) : proposals({}).list[0]?.items || [];
  if (!items.length) return '';
  return `<a class="sz-today" href="#/szafa?v=zestawy"><span class="sz-strip">${items.slice(0, 5).map((x) => pic(x, 'xs')).join('')}</span><span>${w ? L('Dziś na sobie', 'Wearing today') : L('Propozycja na dziś', 'Today’s suggestion')}</span>${icon('right', 16)}</a>`;
}

// ---------- widok ----------
export function render(p) {
  kind(); const v = viewOf(p), tabs = TABS();
  return `<header class="page-head"><div><p class="eyebrow">${L('Ubrania i zestawy', 'Clothes and outfits')}</p><h1>${esc(M.pageTitle('szafa', L('Szafa', 'Wardrobe')))}</h1></div>
    <div class="head-actions">${clothes().length ? `<button class="btn" data-action="photos">${icon('camera', 18)} ${L('Dodaj zdjęcia', 'Add photos')}</button>` : ''}<button class="btn ghost" data-action="new">${icon('plus', 18)} ${L('Dodaj bez zdjęcia', 'Add without a photo')}</button></div></header>
    ${tabs.length > 1 ? `<nav class="seg block" aria-label="${L('Widok', 'View')}">${tabs.map(([k, l]) => `<a href="#/szafa?v=${k}"${k === ({ pranie: 'ubrania', pakowanie: 'zestawy' }[v] || v) ? ' class="on" aria-current="page"' : ''}>${l}</a>`).join('')}</nav>` : ''}
    ${v === 'pranie' ? washHtml() : v === 'pakowanie' ? packHtml(p) : v === 'zestawy' ? outfitsHtml(p) : v === 'wnioski' ? insightsHtml() : v === 'inspiracje' ? ideasHtml() : clothesHtml(p)}`;
}

export function mount(el, p, ctx) {
  if (viewOf(p) === 'zestawy' && weatherOn()) syncWeather().then((ch) => { if (ch && el.isConnected && !document.querySelector('.modal-wrap')) ctx.rerender(); });
  const sel = el.querySelector('[data-temp]');
  if (sel) sel.onchange = () => { const q = new URLSearchParams(Object.entries({ ...p, v: 'zestawy', t: sel.value }).filter(([, x]) => x)); location.hash = `#/szafa?${q}`; };
  const ks = el.querySelector('[data-kind]'); if (ks) ks.onchange = async () => { await db.saveSettings({ ...M.settings(), szafa: ks.value }); ctx.rerender(); };
  el.querySelectorAll('[data-pack]').forEach((i) => { i.onchange = () => { const s = packSet(p); location.hash = url({ ...p, v: 'pakowanie', n: s.days, [i.dataset.pack]: i.value }); }; });
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action]'); if (!b) return;
    const a = b.dataset.action, id = b.dataset.id, rec = () => { const r = db.get(id); return r && O.clean[r.kind]?.({ ...r.data, id: r.id }); };
    const isSaved = (items) => outfits().some((o) => !o.no && setKey(o.items) === setKey(items));
    const set = () => proposals(p).list[Number(b.dataset.i)]?.items.map((x) => x.id), setHow = () => proposals(p).list[Number(b.dataset.i)]?.how || '';
    if (EXTRA.includes(viewOf(p)) && await extraAction(a, id, p, ctx)) return;
    if (a === 'kind') { await db.saveSettings({ ...M.settings(), szafa: id }); ctx.rerender(); }
    else if (a === 'photos') pickFiles(true, (f) => addPhotos(f, ctx));
    else if (a === 'new') form({}, ctx);
    else if (a === 'queue') queue(ctx);
    else if (a === 'edit') { const x = rec(); if (x) form(x, ctx); }
    else if (a === 'more') { S.seed++; S.skip = [...S.skip, ...S.res.list.map((o) => o.key)]; ctx.rerender(); }
    else if (a === 'swap') swapModal(Number(b.closest('[data-i]').dataset.i), id, p, ctx);
    else if (a === 'compose') composeModal(ctx);
    else if (a === 'wear') { const s = situation(p), items = b.dataset.outfit ? outfits().find((o) => o.id === b.dataset.outfit)?.items.filter((x) => db.get(x)) : set(); if (items?.length && await wear(s.date, items, s.occ)) ctx.rerender(); }
    else if (a === 'unwear' || a === 'delset') { await db.remove(id); ctx.rerender(); deletedToast(); }
    else if (a === 'fav') { const items = set(); if (!items) return; if (isSaved(items)) { toast(L('Ten zestaw jest już zapisany.', 'This outfit is already saved.')); return; } await db.save('outfit', { items, how: setHow(), occ: situation(p).occ, fav: true, by: 'me', created: today() }); ctx.rerender(); toast(L('Zestaw zapisany', 'Outfit saved')); }
    else if (a === 'never') { const items = set(); if (!items || !confirm(items.some((x) => db.get(x)?.data.cat === 'full') ? L('Nie proponować więcej tej sukienki z tymi butami?', 'Stop suggesting this dress with these shoes?') : L('Nie proponować więcej tej góry z tym dołem?', 'Stop suggesting this top with this bottom?'))) return; await db.save('outfit', { items, how: setHow(), no: true, by: 'me', created: today() }); ctx.rerender(); }
    else if (a === 'unblock') { for (const o of outfits().filter((y) => y.no)) await db.remove(o.id); ctx.rerender(); }
    else if (a === 'idea') ideaForm({}, ctx);
    else if (a === 'ideaedit') { const x = rec(); if (x) ideaForm(x, ctx); }
    else if (a === 'ideaset') { const x = rec(); if (!x) return; const items = O.recreate(x.need || [], clothes()).filter((n) => n.x).map((n) => n.x.id); if (isSaved(items)) { toast(L('Ten zestaw jest już zapisany.', 'This outfit is already saved.')); return; } await db.save('outfit', { items, note: x.note || '', fav: true, by: 'me', created: today() }); toast(L('Zestaw zapisany', 'Outfit saved')); }
    else if (a === 'ask') { try { await navigator.clipboard.writeText(ASK()); toast(L('Skopiowane. Wklej to w rozmowie z Claude’em.', 'Copied. Paste it into a chat with Claude.'), 3500); } catch { toast(L('Nie udało się skopiować.', 'Could not copy.')); } }
  });
}
