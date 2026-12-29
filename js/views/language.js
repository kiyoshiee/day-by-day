// Widok "Język": dziennik nauki (Anki zrobione? ile minut, co robiłem), słówko dnia,
// własna baza trudniejszych słówek z powtórkami (system pudełek Leitnera), mapa roku.
//
// Rekordy:  lang:YYYY-MM-DD -> { date, anki, minutes, acts: [...], note }
//           word:<id>       -> { word, tr, note, box (0-5), due, added, lang }
// Ustawienia modułu: settings.langCfg = { code: 'es', name: '', goal: 15 }

import * as db from '../db.js';
import * as M from '../model.js';
import { barChart, yearHeatmap } from '../charts.js';
import { icon, ico, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, itemTitle, num, sum, fmtMinutes, parseISO, dm } from '../util.js';
import { L, plural, locale } from '../i18n.js';
import { ES_WORDS as ES_MORE } from '../data/es-words.js';

const LANGS = {
  es: ['Hiszpański', 'Spanish', '🇪🇸'], fr: ['Francuski', 'French', '🇫🇷'], de: ['Niemiecki', 'German', '🇩🇪'], it: ['Włoski', 'Italian', '🇮🇹'],
  pt: ['Portugalski', 'Portuguese', '🇵🇹'], en: ['Angielski', 'English', '🇬🇧'], ja: ['Japoński', 'Japanese', '🇯🇵'], other: ['Inny', 'Other', '🌍'],
};
const ACTS = () => ({ anki: 'Anki', lesson: L('Lekcja', 'Lesson'), app: L('Aplikacja', 'App'), podcast: 'Podcast', reading: L('Czytanie', 'Reading'),
  watching: L('Film / serial', 'Film / series'), speaking: L('Rozmowa', 'Speaking'), writing: L('Pisanie', 'Writing'), grammar: L('Gramatyka', 'Grammar') });
const BOX_DAYS = [1, 2, 4, 8, 16, 32];
const BOX_LABEL = () => [L('nowe', 'new'), L('uczę się', 'learning'), L('uczę się', 'learning'), L('prawie', 'almost'), L('prawie', 'almost'), L('znam', 'known')];

const cfg = () => ({ code: 'es', name: '', goal: 15, ...(M.settings().langCfg || {}) });
const langName = (c = cfg()) => (c.code === 'other' && c.name ? c.name : L(LANGS[c.code]?.[0] || 'Język', LANGS[c.code]?.[1] || 'Language'));
const dayRec = (d) => db.get(`lang:${d}`)?.data || { date: d, anki: false, minutes: null, acts: [], note: '' };
const studied = (x) => !!(x && (x.anki || Number(x.minutes) > 0 || x.acts?.length));

// Słówko dnia: z wbudowanej listy (hiszpański) albo z Twojej bazy.
// [hiszpański, angielski, polski]
const ES_BASE = [
  ['aprovechar', 'to make the most of', 'wykorzystać'], ['desarrollar', 'to develop', 'rozwijać'], ['lograr', 'to achieve', 'osiągnąć'],
  ['conseguir', 'to get; to manage to', 'zdobyć; zdołać'], ['soler', 'to usually (do)', 'mieć zwyczaj'], ['acostumbrarse a', 'to get used to', 'przyzwyczaić się do'],
  ['darse cuenta de', 'to realise', 'zdać sobie sprawę z'], ['echar de menos', 'to miss (someone)', 'tęsknić za'], ['hacer falta', 'to be needed', 'być potrzebnym'],
  ['tener ganas de', 'to feel like', 'mieć ochotę na'], ['quedar con', 'to meet up with', 'umówić się z'], ['quedarse', 'to stay', 'zostać'],
  ['dejar de', 'to stop (doing)', 'przestać'], ['volver a', 'to (do) again', 'zrobić ponownie'], ['llevar a cabo', 'to carry out', 'przeprowadzić'],
  ['ponerse de acuerdo', 'to agree', 'dojść do porozumienia'], ['tener en cuenta', 'to take into account', 'wziąć pod uwagę'], ['sin embargo', 'however', 'jednak'],
  ['a pesar de', 'despite', 'pomimo'], ['en cambio', 'on the other hand', 'natomiast'], ['por lo tanto', 'therefore', 'dlatego'],
  ['aunque', 'although', 'chociaż'], ['mientras', 'while', 'podczas gdy'], ['de repente', 'suddenly', 'nagle'],
  ['a menudo', 'often', 'często'], ['apenas', 'hardly, barely', 'ledwo'], ['todavía', 'still; yet', 'wciąż; jeszcze'],
  ['enseguida', 'right away', 'od razu'], ['madrugar', 'to get up early', 'wcześnie wstawać'], ['la sobremesa', 'chatting at the table after a meal', 'rozmowa przy stole po posiłku'],
  ['el desafío', 'challenge', 'wyzwanie'], ['la herramienta', 'tool', 'narzędzie'], ['el ambiente', 'atmosphere', 'atmosfera'],
  ['el entorno', 'surroundings', 'otoczenie'], ['el éxito', 'success', 'sukces'], ['el fracaso', 'failure', 'porażka'],
  ['la meta', 'goal; finish line', 'cel; meta'], ['el esfuerzo', 'effort', 'wysiłek'], ['la costumbre', 'habit, custom', 'zwyczaj'],
  ['el sueño', 'dream; sleep', 'sen; marzenie'], ['la vergüenza', 'embarrassment, shame', 'wstyd'], ['el orgullo', 'pride', 'duma'],
  ['la sabiduría', 'wisdom', 'mądrość'], ['el conocimiento', 'knowledge', 'wiedza'], ['la amistad', 'friendship', 'przyjaźń'],
  ['el recuerdo', 'memory; souvenir', 'wspomnienie; pamiątka'], ['la huella', 'footprint, trace', 'ślad'], ['el paisaje', 'landscape', 'krajobraz'],
  ['el camino', 'path, way', 'droga, ścieżka'], ['la orilla', 'shore, riverbank', 'brzeg'], ['el bosque', 'forest', 'las'],
  ['la cueva', 'cave', 'jaskinia'], ['el tesoro', 'treasure', 'skarb'], ['la pista', 'clue; track', 'wskazówka; trop'],
  ['escondido', 'hidden', 'ukryty'], ['buscar', 'to look for', 'szukać'], ['encontrar', 'to find', 'znaleźć'],
  ['la baraja', 'deck of cards', 'talia kart'], ['el truco', 'trick', 'sztuczka'], ['el sabor', 'flavour', 'smak'],
  ['la receta', 'recipe', 'przepis'], ['hornear', 'to bake', 'piec'], ['la sartén', 'frying pan', 'patelnia'],
  ['probar', 'to try; to taste', 'spróbować'], ['el entrenamiento', 'training', 'trening'], ['agotado', 'exhausted', 'wyczerpany'],
  ['la cuesta', 'slope, hill', 'wzniesienie, podjazd'], ['el ritmo', 'pace, rhythm', 'tempo, rytm'], ['el casco', 'helmet', 'kask'],
  ['el atardecer', 'sunset', 'zachód słońca'], ['el amanecer', 'dawn', 'świt'], ['el sueldo', 'salary', 'pensja'],
  ['la cita', 'appointment; date', 'spotkanie; randka'], ['el plazo', 'deadline, term', 'termin'], ['disfrutar', 'to enjoy', 'cieszyć się, delektować się'],
  ['agradecer', 'to be grateful for', 'być wdzięcznym za'], ['mejorar', 'to improve', 'poprawić, ulepszyć'], ['equivocarse', 'to be wrong, make a mistake', 'pomylić się'],
  ['arrepentirse de', 'to regret', 'żałować'], ['atreverse a', 'to dare to', 'odważyć się'], ['destacar', 'to stand out', 'wyróżniać się'],
  ['ahorrar', 'to save (money, time)', 'oszczędzać'], ['gastar', 'to spend', 'wydawać'], ['alquilar', 'to rent', 'wynająć'],
  ['mudarse', 'to move house', 'przeprowadzić się'], ['sencillo', 'simple', 'prosty'], ['amable', 'kind', 'uprzejmy, miły'],
  ['terco', 'stubborn', 'uparty'], ['hondo', 'deep', 'głęboki'], ['el ruido', 'noise', 'hałas'],
  ['la temporada', 'season, period', 'sezon'], ['la pantalla', 'screen', 'ekran'], ['desconectar', 'to unplug, unwind', 'odłączyć się, odpocząć'],
  ['el lío', 'mess, trouble', 'bałagan, kłopot'], ['¡qué guay!', 'how cool!', 'super!'], ['tener prisa', 'to be in a hurry', 'spieszyć się'],
  ['estar harto de', 'to be fed up with', 'mieć dość'], ['merecer la pena', 'to be worth it', 'być wartym zachodu'], ['echar una mano', 'to lend a hand', 'pomóc'],
  ['ponerse las pilas', 'to get one’s act together', 'wziąć się w garść'], ['estar en las nubes', 'to daydream', 'bujać w obłokach'], ['costar un ojo de la cara', 'to cost an arm and a leg', 'kosztować majątek'],
  ['la madrugada', 'early morning (small hours)', 'wczesny ranek, nad ranem'], ['el atasco', 'traffic jam', 'korek'], ['el ordenador', 'computer (Spain)', 'komputer'],
  ['el enlace', 'link', 'link, łącze'], ['la beca', 'scholarship, grant', 'stypendium'], ['el reto', 'challenge', 'wyzwanie'],
  ['sostener', 'to hold; to support', 'trzymać; podtrzymywać'], ['averiguar', 'to find out', 'dowiedzieć się, ustalić'], ['aguantar', 'to put up with, endure', 'wytrzymać'],
  ['el olvido', 'oblivion; forgetting', 'zapomnienie'], ['la ilusión', 'excitement, hope', 'nadzieja, radosne oczekiwanie'], ['el estreno', 'premiere, debut', 'premiera'],
];
// Lista bazowa + duża lista z js/data/es-words.js (bez duplikatów)
const ES_WORDS = (() => { const seen = new Set(); return [...ES_MORE, ...ES_BASE].filter((w) => { const k = w[0].toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }); })();

// Mem: posty obrazkowe z subredditów przez publiczne API meme-api.com
// (Reddit od 2023 blokuje bezpośrednie zapytania z przeglądarki). API nie podaje daty posta, ale numery postów
// Reddit nadaje po kolei (ok. 1,43 mln dziennie), więc wiek liczymy od numeru świeżego posta z r/memes.
// Mem dnia = najwyżej oceniony post z ostatniej doby, którego jeszcze nie było. „Losuj” zapisuje wylosowany mem
// do końca dnia. Pokazane memy pamiętamy (na tym urządzeniu), więc nie wracają w kolejne dni.
const MEME_SUBS = { es: 'yo_elvr, SpanishMeme, memesESP', fr: 'rance', de: 'ich_iel' };
const memeSubs = (c = cfg()) => (c.memeSubs ?? MEME_SUBS[c.code] ?? '').split(/[\s,]+/).map((s) => s.replace(/^r\//, '')).filter(Boolean);
const IDS_PER_DAY = 1.43e6;
const postId = (link) => parseInt(String(link || '').split('/').pop(), 36) || 0;
const lsGet = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* pełny storage */ } };
const SEEN_KEY = 'dpd.meme.seen', CUR_KEY = 'dpd.meme.cur', DAY_KEY = 'dpd.meme.day';
const seenSet = () => new Set(lsGet(SEEN_KEY, []));
const markSeen = (url) => { const a = lsGet(SEEN_KEY, []).filter((u) => u !== url); a.push(url); lsSet(SEEN_KEY, a.slice(-2000)); };

async function memePool(force = false) {
  const subs = memeSubs();
  if (!subs.length) return null;
  const key = `dpd.meme.v3.${today()}.${subs.join('+')}`;
  let pool = force ? null : lsGet(key, null);
  if (pool) return pool;
  const fetchJ = async (s, n) => { try { const r = await fetch(`https://meme-api.com/gimme/${encodeURIComponent(s)}/${n}`); return r.ok ? await r.json() : null; } catch { return null; } };
  const [ref, ...lists] = await Promise.all([fetchJ('memes', 5), ...subs.map((s) => fetchJ(s, 50))]);
  const now = Math.max(0, ...(ref?.memes || []).map((m) => postId(m.postLink)));
  const old = force ? lsGet(key, null)?.memes || [] : [];
  const byUrl = new Map(old.map((m) => [m.url, m]));
  for (const j of lists) for (const m of j?.memes || []) {
    if (m.nsfw || !/\.(jpe?g|png|gif|webp)$/i.test(m.url)) continue;
    byUrl.set(m.url, { title: m.title, url: m.url, img: m.preview?.[Math.min(3, m.preview.length - 1)] || m.url, link: m.postLink, sub: m.subreddit, ups: m.ups, id: postId(m.postLink) });
  }
  pool = { now: now || lsGet(key, null)?.now || 0, memes: [...byUrl.values()] };
  try { Object.keys(localStorage).filter((k) => /^dpd\.meme\.v[23]\./.test(k)).forEach((k) => localStorage.removeItem(k)); } catch { /* brak */ }
  lsSet(key, pool);
  return pool;
}
const memeAge = (pool, m) => (pool.now && m.id ? Math.max(0, (pool.now - m.id) / IDS_PER_DAY) : null);

// Mem na dziś: zapisany wybór z dzisiaj albo nowy mem dnia
async function currentMeme() {
  const cur = lsGet(CUR_KEY, null);
  if (cur?.date === today() && cur.meme) return cur;
  return pickMeme('day');
}
async function pickMeme(mode) {
  const dayRec = lsGet(DAY_KEY, null);
  if (mode === 'day' && dayRec?.date === today() && dayRec.meme) { lsSet(CUR_KEY, dayRec); return dayRec; } // mem dnia jest jeden na dzień
  const seen = seenSet();
  let pool = await memePool();
  if (!pool) return null;
  let fresh = pool.memes.filter((m) => !seen.has(m.url));
  if (!fresh.length) { pool = await memePool(true); fresh = (pool?.memes || []).filter((m) => !seen.has(m.url)); }
  if (!fresh.length) return null;
  let meme;
  if (mode === 'day') {
    const recent = fresh.filter((m) => { const a = memeAge(pool, m); return a !== null && a <= 1.5; });
    meme = (recent.length ? recent.sort((a, b) => b.ups - a.ups) : fresh.sort((a, b) => b.id - a.id))[0];
  } else meme = fresh[Math.floor(Math.random() * fresh.length)];
  const rec = { date: today(), mode, meme: { ...meme, age: memeAge(pool, meme) } };
  markSeen(meme.url); lsSet(CUR_KEY, rec); if (mode === 'day') lsSet(DAY_KEY, rec);
  return rec;
}

const dayNum = (d) => Math.floor(parseISO(d).getTime() / 864e5);
function wordOfDay(d, shift = 0) {
  const c = cfg();
  const mine = db.list('word').sort((a, b) => a.id.localeCompare(b.id));
  const at = (x, n) => ((x % n) + n) % n; // zawsze 0…n-1 (także przy ujemnym przesunięciu z adresu)
  if (c.code === 'es') { const w = ES_WORDS[at(dayNum(d) * 7 + shift, ES_WORDS.length)]; return { word: w[0], tr: L(w[2], w[1]), ex: w[3] || '', builtin: true }; }
  if (!mine.length) return null;
  const w = mine[at(dayNum(d) + shift, mine.length)].data;
  return { word: w.word || '', tr: w.tr || '', builtin: false };
}

function streak() {
  let d = today(), n = 0;
  if (!studied(dayRec(d))) d = addDays(d, -1);
  while (studied(dayRec(d))) { n++; d = addDays(d, -1); }
  return n;
}

export function render(p) {
  const c = cfg();
  const t = today();
  const d = p.d && /^\d{4}-\d{2}-\d{2}$/.test(p.d) && p.d <= t ? p.d : t;
  const rec = dayRec(d);
  const logs = db.list('lang').map((r) => r.data);
  const words = db.list('word');
  const due = words.filter((w) => (w.data.due || '0') <= t && (w.data.box || 0) < 5);
  const month = logs.filter((x) => x.date.startsWith(t.slice(0, 7)));
  const ankiMonth = month.filter((x) => x.anki).length;
  const minMonth = sum(month.map((x) => Number(x.minutes) || 0));
  const ws = weekStart(t);
  const weeks = [...Array(12)].map((_, i) => addDays(ws, -7 * (11 - i)));
  const weekMin = weeks.map((w) => sum(logs.filter((x) => x.date >= w && x.date <= addDays(w, 6)).map((x) => Number(x.minutes) || 0)));
  const wod = wordOfDay(t, Number(p.w) || 0);
  const inBank = wod && words.some((w) => (w.data.word || '').toLowerCase() === wod.word.toLowerCase());
  const q = (p.q || '').trim().toLowerCase();
  const list = words.filter((w) => !q || (w.data.word || '').toLowerCase().includes(q) || (w.data.tr || '').toLowerCase().includes(q))
    .sort((a, b) => (b.data.added || '').localeCompare(a.data.added || '') || (a.data.word || '').localeCompare(b.data.word || '', locale()));
  const s = streak();
  const acts = ACTS();
  const year = Number(t.slice(0, 4));

  return `<header class="page-head"><div><p class="eyebrow">${L('Nauka języka', 'Language study')}</p><h1>${esc(M.pageTitle('jezyk', langName(c)))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="cfg">${icon('settings', 18)} ${L('Język i cel', 'Language and goal')}</button><button class="btn" data-action="new-word">${icon('plus', 18)} ${L('Dodaj słówko', 'Add word')}</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Seria', 'Streak')}</small><strong>${s}</strong><span class="muted small">${plural(s, 'dzień z rzędu', 'dni z rzędu', 'dni z rzędu', ['day in a row', 'days in a row'])}</span></div>
    <div class="card kpi"><small>${L('Anki w tym miesiącu', 'Anki this month')}</small><strong>${ankiMonth}</strong><span class="muted small">${L(`z ${Number(t.slice(8))} ${Number(t.slice(8)) === 1 ? 'dnia' : 'dni'}`, `of ${Number(t.slice(8))} ${Number(t.slice(8)) === 1 ? 'day' : 'days'}`)}</span></div>
    <div class="card kpi"><small>${L('Minuty w tym miesiącu', 'Minutes this month')}</small><strong class="kpi-txt">${fmtMinutes(minMonth)}</strong></div>
    <div class="card kpi"><small>${L('Moje słówka', 'My words')}</small><strong>${words.length}</strong><span class="muted small">${L(`opanowane: ${words.filter((w) => (w.data.box || 0) >= 5).length}`, `${words.filter((w) => (w.data.box || 0) >= 5).length} mastered`)}</span></div>
  </div>
  <div class="grid-2 lang-top">
    <div class="stack">
    <form class="card lang-log" data-form="log">
      <div class="card-head"><h3>${d === t ? L('Dziś', 'Today') : esc(fmtDate(d))}</h3><input type="date" name="date" value="${d}" max="${t}" class="date-sm" aria-label="${L('Dzień', 'Day')}"></div>
      <label class="anki-toggle${rec.anki ? ' on' : ''}"><input type="checkbox" name="anki" ${rec.anki ? 'checked' : ''} hidden>
        <span class="tick${rec.anki ? ' on' : ''}" style="--c:#e879f9">${icon('check', 20)}</span>
        <span><b>${L('Anki zrobione', 'Anki done')}</b><small class="muted">${L('powtórki na dziś', 'today’s reviews')}</small></span></label>
      <div class="form">
        <label>${L('Ile minut nauki łącznie', 'Total minutes studied')}<input name="minutes" inputmode="numeric" value="${rec.minutes ?? ''}" placeholder="${c.goal ? L(`cel: ${c.goal}`, `goal: ${c.goal}`) : '20'}"></label>
        <label>${L('Rodzaj nauki', 'What you did')}</label>
        <div class="check-pills">${Object.entries(acts).filter(([k]) => k !== 'anki').map(([k, l]) => `<label class="pill${rec.acts?.includes(k) ? ' on' : ''}"><input type="checkbox" name="acts" value="${k}" ${rec.acts?.includes(k) ? 'checked' : ''} hidden>${esc(l)}</label>`).join('')}</div>
        <label>${L('Notatka', 'Note')}<input name="note" value="${esc(rec.note || '')}" placeholder="${L('Co nowego?', 'What did you learn?')}"></label>
      </div>
      ${c.goal ? `<div class="goal-bar"><span style="width:${Math.min(100, Math.round(((Number(rec.minutes) || 0) / c.goal) * 100))}%"></span></div>` : ''}
    </form>
      <section class="card review-card">
        <div class="card-head"><h3>${L('Powtórka', 'Review')}</h3><button class="btn sm" data-action="review" ${due.length ? '' : 'disabled'}>${L('Zacznij', 'Start')} (${due.length})</button></div>
        <p class="muted small">${due.length ? L(`${due.length} ${plural(due.length, 'słówko czeka', 'słówka czekają', 'słówek czeka')} na powtórkę. Znane wracają coraz rzadziej (1, 2, 4, 8, 16 dni).`, `${due.length} ${due.length === 1 ? 'word is' : 'words are'} due. Known words come back less and less often (1, 2, 4, 8, 16 days).`) : L('Nic na dziś.', 'Nothing due today.')}</p>
      </section>
    </div>
    <div class="stack">
      <section class="panel-dark wod">
        <p class="eyebrow">${L('Słówko dnia', 'Word of the day')}</p>
        ${wod ? `<p class="wod-word">${esc(wod.word)}</p><p class="wod-tr">${esc(wod.tr)}</p>${wod.ex ? `<p class="wod-ex">${L('„', '“')}${esc(wod.ex)}”</p>` : ''}
          <div class="form-actions left">${inBank ? `<span class="muted small">✓ ${L('jest w Twoich słówkach', 'in your words')}</span>` : `<button class="btn sm" data-action="wod-add" data-w="${esc(wod.word)}" data-tr="${esc(wod.tr)}" data-ex="${esc(wod.ex || '')}">${icon('plus', 14)} ${L('Do moich słówek', 'Add to my words')}</button>`}
          <a class="btn ghost sm" href="#/jezyk?w=${(Number(p.w) || 0) + 1}${d !== t ? `&d=${d}` : ''}">${L('Następne', 'Next')}</a></div>`
        : `<p class="wod-tr">${L('Słówko dnia pojawi się po dodaniu słówek.', 'The word of the day appears once you add words.')}</p>`}
      </section>
      ${memeSubs(c).length ? `<section class="card meme" data-meme><div class="card-head"><h3 data-meme-title>${L('Mem dnia', 'Meme of the day')}</h3><span class="meme-acts"><button class="btn ghost sm" data-action="meme-day" hidden>${L('Mem dnia', 'Meme of the day')}</button><button class="btn ghost sm" data-action="meme-next">${L('Losuj', 'Shuffle')}</button></span></div><div class="meme-body"><p class="muted small">${L('Ładuję…', 'Loading…')}</p></div></section>` : ''}
      <div class="card"><h3>${L('Minuty tygodniowo', 'Minutes per week')}</h3>${barChart({ values: weekMin, labels: weeks.map((w) => dm(w)), color: '#e879f9', height: 150, highlightLast: true, labelEvery: 2 })}</div>
    </div>
  </div>
  <div class="panel-dark"><div class="heat-head"><h3>${L('Dni nauki', 'Study days')} ${year}</h3></div><div class="heat-wrap">${yearHeatmap(year, (x) => { const r = dayRec(x); return studied(r) ? (r.anki && Number(r.minutes) >= (c.goal || 1) ? 1 : 0.55) : null; }, { color: '#e879f9', onClickAttr: 'day' })}</div>
    <p class="heat-legend" style="--hc:#e879f9"><i style="opacity:.6"></i> ${L('nauka', 'studied')} <i></i> ${L('Anki + cel minut', 'Anki + minute goal')}</p></div>
    <section class="card"><div class="card-head"><h3>${L('Moje słówka', 'My words')} <span class="muted">${words.length}</span></h3><input class="search sm" type="search" placeholder="${L('Szukaj…', 'Search…')}" aria-label="${L('Szukaj słówek', 'Search words')}" value="${esc(p.q || '')}" data-action="search"></div>
      ${list.length ? `<ul class="word-list">${list.slice(0, 60).map((w) => `<li><button data-action="word" data-id="${w.id}"><b>${esc(w.data.word)}</b><span class="muted">${esc(w.data.tr || '')}</span><span class="box b${w.data.box || 0}">${BOX_LABEL()[w.data.box || 0]}</span></button></li>`).join('')}</ul>${list.length > 60 ? `<p class="muted small">${L(`…i ${list.length - 60} więcej – zawęź wyszukiwanie`, `…and ${list.length - 60} more – narrow the search`)}</p>` : ''}`
        : emptyState(words.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Jeszcze nie ma słówek.', 'No words yet.'))}
    </section>
  <button class="fab" data-action="new-word" aria-label="${L('Dodaj słówko', 'Add word')}">${icon('plus', 22)}<span>${L('Słówko', 'Word')}</span></button>`;
}

function wordForm(w = {}, ctx) {
  openModal(`<h2>${w.id ? itemTitle(w.word, L('Edytuj słówko', 'Edit word')) : L('Nowe słówko', 'New word')}</h2><form class="form">
    <label>${esc(langName())}<input name="word" value="${esc(w.word || '')}" required placeholder="${L('słowo albo zwrot', 'word or phrase')}" autocomplete="off"></label>
    <label>${L('Znaczenie', 'Meaning')}<input name="tr" value="${esc(w.tr || '')}" autocomplete="off" placeholder="${L('Tłumaczenie', 'Translation')}"></label>
    <label>${L('Przykład / notatka', 'Example / note')}<textarea name="note" rows="3" placeholder="${L('zdanie, w którym się pojawiło', 'the sentence where you found it')}">${esc(w.note || '')}</textarea></label>
    ${w.id ? `<p class="muted small">${L('Poziom', 'Level')}: ${BOX_LABEL()[w.box || 0]} · ${L('dodane', 'added')} ${w.added ? fmtDate(w.added) : '–'}</p>` : ''}
    <div class="form-actions">${w.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        const prev = (w.id && db.get(w.id)?.data) || { box: 0, due: today(), added: today(), lang: cfg().code };
        await db.save('word', { ...prev, word: d.word.trim(), tr: d.tr.trim(), note: d.note.trim() }, w.id || null);
        closeModal(); ctx.rerender(); savedToast(L('Zapisano słówko', 'Word saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć to słówko?', 'Delete this word?'))) { await db.remove(w.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

function reviewModal(ctx) {
  const t = today();
  const queue = db.list('word').filter((w) => (w.data.due || '0') <= t && (w.data.box || 0) < 5).sort(() => Math.random() - 0.5);
  let i = 0, known = 0, busy = false;
  const draw = (m) => {
    if (i >= queue.length) {
      m.querySelector('.rv').innerHTML = `<p class="rv-word">${ico('check', 40)}</p><p class="center">${L(`Powtórka zakończona. Znane: ${known} z ${queue.length}.`, `Review finished. Known: ${known} of ${queue.length}.`)}</p><div class="form-actions"><button class="btn" data-close>${L('Zamknij', 'Close')}</button></div>`;
      return;
    }
    const w = queue[i].data;
    m.querySelector('.rv').innerHTML = `<p class="muted small center">${i + 1} / ${queue.length}</p>
      <p class="rv-word">${esc(w.word)}</p>
      <div class="rv-back" hidden><p class="rv-tr">${esc(w.tr || '–')}</p>${w.note ? `<p class="muted center">${esc(w.note)}</p>` : ''}</div>
      <div class="form-actions rv-actions"><button class="btn" data-show>${L('Pokaż', 'Show')}</button></div>
      <div class="form-actions rv-actions" data-grade hidden><button class="btn ghost" data-again>${L('Jeszcze nie', 'Not yet')}</button><button class="btn" data-know>${L('Znam', 'Got it')}</button></div>`;
  };
  openModal(`<h2>${L('Powtórka', 'Review')} · ${esc(langName())}</h2><div class="rv"></div>`, {
    onMount(m) {
      draw(m);
      m.addEventListener('click', async (e) => {
        if (e.target.closest('[data-show]')) { m.querySelector('.rv-back').hidden = false; m.querySelector('[data-show]').parentElement.hidden = true; m.querySelector('[data-grade]').hidden = false; return; }
        const good = e.target.closest('[data-know]'), bad = e.target.closest('[data-again]');
        if ((!good && !bad) || busy || i >= queue.length) return;
        busy = true; // podwójne kliknięcie nie ocenia dwa razy / nie przeskakuje słówka
        const r = queue[i];
        const box = good ? Math.min(5, (r.data.box || 0) + 1) : 0;
        if (good) known++;
        try { await db.save('word', { ...r.data, box, due: addDays(t, good ? BOX_DAYS[box] : 1), last: t }, r.id); } finally { busy = false; }
        i++; draw(m);
      });
    },
  });
  const wrap = document.querySelector('.modal-wrap');
  const obs = new MutationObserver(() => { if (!document.body.contains(wrap)) { obs.disconnect(); ctx.rerender(); } });
  obs.observe(document.body, { childList: true });
}

function cfgModal(ctx) {
  const c = cfg();
  openModal(`<h2>${L('Język i cel', 'Language and goal')}</h2><form class="form">
    <label>${L('Którego języka się uczysz?', 'Which language are you learning?')}</label>
    ${pills('code', Object.fromEntries(Object.entries(LANGS).map(([k, v]) => [k, L(v[0], v[1])])), c.code, { toggleable: false })}
    <label>${L('Nazwa (dla „Inny”)', 'Name (for “Other”)')}<input name="name" value="${esc(c.name || '')}" placeholder="${L('np. szwedzki', 'e.g. Swedish')}"></label>
    <label>${L('Dzienny cel w minutach', 'Daily goal in minutes')}<input name="goal" inputmode="numeric" value="${c.goal || ''}" placeholder="${L('np. 15', 'e.g. 15')}"></label>
    <label>${L('Mem: subreddity (po przecinku, puste = wyłączone)', 'Meme: subreddits (comma-separated, empty = off)')}<input name="memeSubs" value="${esc(c.memeSubs ?? MEME_SUBS[c.code] ?? '')}" placeholder="yo_elvr, SpanishMeme"></label>
    <p class="muted small">${L('Wbudowana lista słówek dnia jest tylko dla hiszpańskiego; inne języki korzystają z Twoich słówek.', 'The built-in word-of-the-day list is Spanish only; other languages use your own words.')}</p>
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        await db.saveSettings({ ...M.settings(), langCfg: { code: d.code, name: d.name.trim(), goal: num(d.goal) || 0, memeSubs: d.memeSubs.trim() === (MEME_SUBS[c.code] || '') ? undefined : d.memeSubs.trim() } });
        closeModal(); ctx.rerender(); savedToast();
      };
    },
  });
}


// mode: brak = co wybrane dziś (albo nowy mem dnia), 'random' = przelosuj, 'day' = wróć do mema dnia
async function showMeme(el, mode) {
  const card = el.querySelector('[data-meme]');
  if (!card) return;
  const box = card.querySelector('.meme-body');
  const btns = card.querySelectorAll('.meme-acts button'); btns.forEach((b) => { b.disabled = true; });
  const rec = await (mode ? pickMeme(mode) : currentMeme());
  if (!box.isConnected) return;
  const m = rec?.meme, isDay = rec?.mode === 'day';
  // przy losowaniu stary mem zostaje, aż nowy się wczyta (najwyżej 5 s) – inaczej karty pod nim skaczą
  if (mode && m) {
    const pre = new Image(); pre.referrerPolicy = 'no-referrer'; pre.src = m.img;
    await Promise.race([pre.decode().catch(() => {}), new Promise((r) => { setTimeout(r, 5000); })]);
    if (!box.isConnected) return;
  }
  btns.forEach((b) => { b.disabled = false; });
  card.querySelector('[data-meme-title]').textContent = isDay ? L('Mem dnia', 'Meme of the day') : L('Losowy mem', 'Random meme');
  card.querySelector('[data-action="meme-day"]').hidden = isDay || !rec;
  const age = m?.age == null ? '' : m.age < 1 ? L(' · z ostatniej doby', ' · from the last day') : ` · ${L(`sprzed ${Math.round(m.age)} ${plural(Math.round(m.age), 'dnia', 'dni', 'dni')}`, `${Math.round(m.age)} ${Math.round(m.age) === 1 ? 'day' : 'days'} old`)}`;
  box.innerHTML = m
    ? `<a href="${esc(m.link)}" target="_blank" rel="noopener" class="meme-link" aria-label="${esc(L('Mem na Reddicie: ', 'Meme on Reddit: ') + m.title)}"><img src="${esc(m.img)}" alt="" loading="lazy" referrerpolicy="no-referrer"></a>
       <p class="small"><b>${esc(m.title)}</b> <span class="muted">· r/${esc(m.sub)}${age}</span></p>`
    : '';
  // brak mema albo obrazek się nie wczytał (blokada, brak internetu) – chowamy całą kartę zamiast samego podpisu
  const img = box.querySelector('img');
  if (!img) { card.hidden = true; return; }
  img.addEventListener('error', () => { card.hidden = true; }, { once: true });
  if (img.complete && !img.naturalWidth) card.hidden = true;
}

// Każdy zapis przerysowuje całą zakładkę. Wczytaną kartę mema przenosimy do nowego widoku, żeby nie migała.
let memeCard = null, memeKey = '';
function keepMeme(el) {
  const fresh = el.querySelector('[data-meme]'), key = [today(), document.documentElement.lang, ...memeSubs()].join();
  if (fresh && memeKey === key && !memeCard.hidden && memeCard.querySelector('img')) { fresh.replaceWith(memeCard); return; }
  memeCard = fresh; memeKey = fresh ? key : '';
  showMeme(el);
}

export function mount(el, p, ctx) {
  keepMeme(el);
  if (p.addword) { history.replaceState(null, '', '#/jezyk'); wordForm({}, ctx); }
  const f = el.querySelector('[data-form="log"]');
  const save = async () => {
    const fd = new FormData(f);
    const d = fd.get('date') || today();
    const data = { ...dayRec(d), date: d, anki: f.elements.namedItem('anki').checked, minutes: num(fd.get('minutes')), acts: fd.getAll('acts'), note: String(fd.get('note') || '').trim() };
    await db.save('lang', data, `lang:${d}`);
  };
  f.addEventListener('change', async (e) => {
    if (e.target.name === 'date') { ctx.go('jezyk', { d: e.target.value }); return; }
    if (e.target.name === 'anki') { f.querySelector('.anki-toggle').classList.toggle('on', e.target.checked); f.querySelector('.anki-toggle .tick').classList.toggle('on', e.target.checked); }
    if (e.target.name === 'acts') e.target.parentElement.classList.toggle('on', e.target.checked);
    await save();
    if (e.target.name === 'anki' || e.target.name === 'minutes') { ctx.rerender(); savedToast(); }
  });
  f.addEventListener('submit', (e) => e.preventDefault());
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'new-word') wordForm({}, ctx);
    else if (a === 'word') { const r = db.get(t.dataset.id); if (r) wordForm({ id: r.id, ...r.data }, ctx); else ctx.rerender(); }
    else if (a === 'review') reviewModal(ctx);
    else if (a === 'cfg') cfgModal(ctx);
    else if (a === 'day') ctx.go('jezyk', { d: t.dataset.date });
    else if (a === 'meme-next') showMeme(el, 'random'); else if (a === 'meme-day') showMeme(el, 'day');
    else if (a === 'wod-add') {
      await db.save('word', { word: t.dataset.w, tr: t.dataset.tr, note: t.dataset.ex || '', box: 0, due: today(), added: today(), lang: cfg().code });
      toast(L('Dodano do Twoich słówek', 'Added to your words')); ctx.rerender();
    }
  });
  const s = el.querySelector('[data-action="search"]');
  const go = () => ctx.go('jezyk', { q: s.value.trim(), d: p.d });
  s.addEventListener('change', go); s.addEventListener('search', go);
}
