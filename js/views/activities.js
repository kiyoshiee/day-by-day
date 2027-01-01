// Widok "Aktywności": wszystko poza bieganiem i rowerem (kajak, squash, siłownia, spacer…),
// wpisywane ręcznie albo z importu Stravy (activities.csv rozdziela się automatycznie).
//
// Rekordy: act:<id> -> { date, time, sport, name, sec, km, elev, note, link, source }

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { barChart } from '../charts.js';
import { icon, ico, openModal, closeModal, formData, savedToast, deletedToast, emptyState, pickYear, yearChips } from '../ui.js';
import { today, fmtDate, esc, num, sum, fmtDuration, parseDuration, fmtMinutes, MONTHS_SHORT, MONTHS, cap } from '../util.js';
import { L, plural, locale } from '../i18n.js';
import { stravaImportModal } from './sport.js';
import { stravaBadge } from '../imports.js';

// Typ ze Stravy (po angielsku albo po polsku) -> [emoji, PL, EN, kolor]
const SPORTS = {
  kayaking: ['🛶', 'Kajak', 'Kayaking', '#0891b2'], canoeing: ['🛶', 'Kanadyjka', 'Canoeing', '#0891b2'], rowing: ['🚣', 'Wioślarstwo', 'Rowing', '#0e7490'],
  standuppaddling: ['🏄', 'SUP', 'Stand up paddling', '#06b6d4'], surfing: ['🏄', 'Surfing', 'Surfing', '#06b6d4'], kitesurf: ['🪁', 'Kitesurfing', 'Kitesurfing', '#06b6d4'], windsurf: ['🏄', 'Windsurfing', 'Windsurfing', '#06b6d4'],
  swim: ['🏊', 'Pływanie', 'Swimming', '#2563eb'], squash: ['🎾', 'Squash', 'Squash', '#e11d48'], tennis: ['🎾', 'Tenis', 'Tennis', '#84cc16'],
  badminton: ['🏸', 'Badminton', 'Badminton', '#a855f7'], tabletennis: ['🏓', 'Ping-pong', 'Table tennis', '#f97316'], pickleball: ['🏓', 'Pickleball', 'Pickleball', '#f97316'],
  padel: ['🎾', 'Padel', 'Padel', '#e11d48'], racquetball: ['🎾', 'Racquetball', 'Racquetball', '#e11d48'],
  walk: ['🚶', 'Spacer', 'Walk', '#64748b'], hike: ['🥾', 'Wędrówka', 'Hike', '#92400e'], workout: ['💪', 'Trening', 'Workout', '#ef4444'],
  weighttraining: ['🏋️', 'Siłownia', 'Weight training', '#dc2626'], crossfit: ['🏋️', 'CrossFit', 'CrossFit', '#dc2626'], hiit: ['🔥', 'HIIT', 'HIIT', '#f97316'],
  yoga: ['🧘', 'Joga', 'Yoga', '#14b8a6'], pilates: ['🧘', 'Pilates', 'Pilates', '#14b8a6'], elliptical: ['⚙️', 'Orbitrek', 'Elliptical', '#64748b'], stairstepper: ['🪜', 'Schody', 'Stair stepper', '#64748b'],
  alpineski: ['⛷️', 'Narty', 'Alpine skiing', '#38bdf8'], backcountryski: ['⛷️', 'Skitury', 'Backcountry skiing', '#38bdf8'], nordicski: ['⛷️', 'Biegówki', 'Nordic skiing', '#38bdf8'],
  snowboard: ['🏂', 'Snowboard', 'Snowboard', '#38bdf8'], iceskate: ['⛸️', 'Łyżwy', 'Ice skating', '#7dd3fc'], inlineskate: ['🛼', 'Rolki', 'Inline skating', '#a855f7'],
  rockclimbing: ['🧗', 'Wspinaczka', 'Climbing', '#b45309'], climbing: ['🧗', 'Wspinaczka', 'Climbing', '#b45309'], soccer: ['⚽', 'Piłka nożna', 'Football', '#16a34a'],
  basketball: ['🏀', 'Koszykówka', 'Basketball', '#ea580c'], volleyball: ['🏐', 'Siatkówka', 'Volleyball', '#eab308'], golf: ['⛳', 'Golf', 'Golf', '#16a34a'],
  skateboard: ['🛹', 'Deskorolka', 'Skateboard', '#64748b'], sail: ['⛵', 'Żeglarstwo', 'Sailing', '#0284c7'], dance: ['💃', 'Taniec', 'Dance', '#ec4899'],
  boxing: ['🥊', 'Boks', 'Boxing', '#dc2626'], martialarts: ['🥋', 'Sztuki walki', 'Martial arts', '#dc2626'], other: ['🏅', 'Inne', 'Other', '#64748b'],
};
// Ikony liniowe dyscyplin (emoji w SPORTS zostają dla kart „Twój rok”)
const SI = {
  kayaking: 'paddle', canoeing: 'paddle', rowing: 'paddle', standuppaddling: 'wave', surfing: 'wave', kitesurf: 'wave', windsurf: 'wave',
  swim: 'swim', squash: 'racket', tennis: 'racket', badminton: 'racket', tabletennis: 'racket', pickleball: 'racket', padel: 'racket', racquetball: 'racket',
  walk: 'walk', hike: 'mountain', workout: 'bolt', weighttraining: 'dumbbell', crossfit: 'dumbbell', hiit: 'flame', yoga: 'yoga', pilates: 'yoga',
  elliptical: 'act', stairstepper: 'stairs', alpineski: 'snow', backcountryski: 'snow', nordicski: 'snow', snowboard: 'snow', iceskate: 'skate', inlineskate: 'skate',
  rockclimbing: 'mountain', climbing: 'mountain', soccer: 'ball', basketball: 'bball', volleyball: 'bball', golf: 'golf', skateboard: 'skateboard', sail: 'sail',
  dance: 'music', boxing: 'glove', martialarts: 'glove', other: 'act',
};
// Polskie nazwy z eksportu Stravy -> klucz
const PL_ALIASES = { 'jazda na rolkach': 'inlineskate', kanadyjka: 'kayaking', 'jazda na nartach': 'alpineski', 'narciarstwo biegowe': 'nordicski', 'deska z wiosłem': 'standuppaddling', kajakarstwo: 'kayaking', spacer: 'walk', wędrówka: 'hike', wedrowka: 'hike', pływanie: 'swim', plywanie: 'swim', trening: 'workout', 'trening siłowy': 'weighttraining', joga: 'yoga', narciarstwo: 'alpineski', wioślarstwo: 'rowing', łyżwiarstwo: 'iceskate', wspinaczka: 'rockclimbing', tenis: 'tennis', siatkówka: 'volleyball', koszykówka: 'basketball', 'piłka nożna': 'soccer', żeglarstwo: 'sail' };
function keyOf(s) {
  const raw = (s || '').trim().toLowerCase();
  if (PL_ALIASES[raw]) return PL_ALIASES[raw];
  const k = raw.replace(/[\s_-]+/g, '');
  if (k === 'canoeing' || k === 'canoe') return 'kayaking'; // kanadyjka = kajak (bez rozróżniania)
  if (SPORTS[k]) return k;
  if (SPORTS[k.replace(/ing$/, '')]) return k.replace(/ing$/, '');
  return k || 'other';
}
// emoji = ikona SVG (do HTML), emo = emoji (karty „Twój rok”, tekst)
const info = (s) => { const k = keyOf(s); const x = SPORTS[k]; return x ? { k, emoji: ico(SI[k] || 'act'), emo: x[0], label: L(x[1], x[2]), color: x[3] } : { k, emoji: ico('act'), emo: '🏅', label: s || L('Inne', 'Other'), color: '#64748b' }; };
// Strava w CSV zapisuje nowsze dyscypliny (Squash, Padel…) jako ogólny "Workout"/"Trening".
// Dla takich wpisów zgadujemy dyscyplinę z nazwy aktywności.
const NAME_HINTS = [[/squash/i, 'Squash'], [/padel/i, 'Padel'], [/badminton/i, 'Badminton'], [/ping.?pong|tenis stołowy|table tennis/i, 'Table tennis'], [/tenis|tennis/i, 'Tennis'],
  [/siłown|silown|gym|ciężar/i, 'Weight training'], [/joga|yoga/i, 'Yoga'], [/pilates/i, 'Pilates'], [/crossfit/i, 'CrossFit'], [/wspin|ściank|scianka|boulder|climb/i, 'Climbing'],
  [/basen|pływ|plyw|swim/i, 'Swimming'], [/kajak|kayak/i, 'Kayaking'], [/\bsup\b/i, 'Stand up paddling'], [/rolk|inline/i, 'Inline skating'], [/łyżw|lyzw|skating/i, 'Ice skating'],
  [/piłk|pilk|football|soccer/i, 'Football'], [/kosz|basket/i, 'Basketball'], [/siatk|volley/i, 'Volleyball'], [/golf/i, 'Golf'], [/boks|boxing/i, 'Boxing'], [/taniec|tańc|dance/i, 'Dance']];
function sportOf(a) {
  if (['workout', 'other', ''].includes(keyOf(a.sport))) { const hit = NAME_HINTS.find(([re]) => re.test(a.name || '')); if (hit) return hit[1]; }
  return a.sport;
}
const infoA = (a) => info(sportOf(a));
export { infoA as sportInfo }; // też dla „Twój rok”
const mins = (a) => (Number(a.sec) || 0) / 60;
const timeOr = (m, other) => (m ? fmtMinutes(m) : other); // treningi bez czasu: bez „0 min”

export function render(p) {
  const every = db.list('act').map((r) => ({ id: r.id, ...r.data })).sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const t = today();
  const yp = pickYear(p, every.map((a) => a.date));
  const all = every.filter((a) => yp.inSel(a.date));
  const isCur = yp.sel === t.slice(0, 4);
  const sel = p.s || '';
  const list = all.filter((a) => !sel || infoA(a).k === sel);
  const month = every.filter((a) => a.date.startsWith(t.slice(0, 7)));
  const year = all; // wybrany rok (albo wszystkie)
  const bySport = Object.values(all.reduce((m, a) => { const i = infoA(a); (m[i.k] ||= { ...i, n: 0, min: 0, km: 0, last: '' }); m[i.k].n++; m[i.k].min += mins(a); m[i.k].km += Number(a.km) || 0; if (a.date > m[i.k].last) m[i.k].last = a.date; return m; }, {})).sort((a, b) => b.min - a.min || b.n - a.n);
  // Wykres: bieżący rok -> ostatnie 12 miesięcy; inny rok -> jego miesiące; wszystkie lata -> lata
  const months = yp.sel === 'all' ? [...yp.years].reverse()
    : isCur ? [...Array(12)].map((_, i) => { const d = new Date(Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1 - (11 - i), 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })
      : [...Array(12)].map((_, i) => `${yp.sel}-${String(i + 1).padStart(2, '0')}`);
  const perMonth = months.map((m) => Math.round(sum(list.filter((a) => a.date.startsWith(m)).map(mins)) / 6) / 10);
  const selLabel = yp.sel === 'all' ? L('Wszystkie lata', 'All years') : yp.sel;
  const maxMin = bySport[0]?.min || 1;

  return `<header class="page-head"><div><p class="eyebrow">${L('Ruch poza bieganiem i rowerem', 'Beyond running and cycling')}</p><h1>${esc(pageTitle('aktywnosci', L('Aktywności', 'Activities')))}</h1></div>
    <div class="head-actions">${stravaBadge()}<button class="btn ghost" data-action="import">${icon('upload', 18)} ${L('Import ze Stravy', 'Import from Strava')}</button><button class="btn" data-action="add">${icon('plus', 18)} ${L('Dodaj aktywność', 'Add activity')}</button></div></header>
  ${every.length ? yearChips('aktywnosci', yp.years, yp.sel, { s: sel }) : ''}
  <div class="grid-4 kpis">
    ${isCur ? `<div class="card kpi"><small>${L('Ten miesiąc', 'This month')}</small><strong>${month.length}</strong><span class="muted small">${timeOr(sum(month.map(mins)), '')}</span></div>`
      : `<div class="card kpi"><small>${L('Najdłuższa', 'Longest')}</small><strong class="kpi-txt">${all.length ? fmtMinutes(Math.max(...all.map(mins))) : '–'}</strong></div>`}
    <div class="card kpi"><small>${selLabel}</small><strong class="kpi-txt">${fmtMinutes(sum(year.map(mins)))}</strong><span class="muted small">${year.length} ${plural(year.length, 'aktywność', 'aktywności', 'aktywności', ['activity', 'activities'])}</span></div>
    <div class="card kpi"><small>${L('Dyscypliny', 'Sports')}</small><strong>${bySport.length}</strong><span class="muted small">${bySport.slice(0, 4).map((s) => s.emoji).join(' ')}</span></div>
    <div class="card kpi"><small>${L('Ostatnio', 'Latest')}</small><strong class="kpi-txt">${all[0] ? `${infoA(all[0]).emoji} ${esc(infoA(all[0]).label)}` : '–'}</strong><span class="muted small">${all[0] ? fmtDate(all[0].date) : ''}</span></div>
  </div>
  ${bySport.length ? `<div class="chips"><a class="chip${!sel ? ' on' : ''}" href="#/aktywnosci?y=${yp.sel}">${L('Wszystkie', 'All')} <b>${all.length}</b></a>
    ${bySport.map((s) => `<a class="chip${sel === s.k ? ' on' : ''}" href="#/aktywnosci?s=${encodeURIComponent(s.k)}&y=${yp.sel}">${s.emoji} ${esc(s.label)} <b>${s.n}</b></a>`).join('')}</div>` : ''}
  ${all.length ? `<div class="grid-2">
    <div class="card"><h3>${yp.sel === 'all' ? L('Godziny rocznie', 'Hours per year') : L('Godziny miesięcznie', 'Hours per month')}${sel ? ` · ${esc(info(sel).label)}` : ''}</h3>${barChart({ values: perMonth, labels: months.map((m) => (m.length === 4 ? m : MONTHS_SHORT[Number(m.slice(5)) - 1])), color: sel ? info(sel).color : '#0891b2', height: 150, highlightLast: isCur || yp.sel === 'all' })}</div>
    <div class="card"><h3>${L('Dyscypliny', 'Sports')}</h3><ul class="hbars">${bySport.map((s) => `<li><span>${s.emoji} ${esc(s.label)}</span><span class="hbar"><span style="width:${Math.max(2, (s.min / maxMin) * 100)}%;background:${s.color}"></span></span><b>${timeOr(s.min, `${s.n}×`)}</b></li>`).join('')}</ul></div>
  </div>` : ''}
  <section class="card">${list.length ? `<ul class="session-list">${list.slice(0, 150).map((a, k, arr) => { const i = infoA(a); const m = a.date.slice(0, 7); const g = k === 0 || arr[k - 1].date.slice(0, 7) !== m ? arr.filter((x) => x.date.startsWith(m)) : null; return `${g ? `<li class="run-month"><span>${cap(MONTHS[Number(m.slice(5)) - 1])}${m.slice(0, 4) !== t.slice(0, 4) ? ` ${m.slice(0, 4)}` : ''}</span><small>${[timeOr(sum(g.map(mins)), ''), `${g.length} ${plural(g.length, 'aktywność', 'aktywności', 'aktywności', ['activity', 'activities'])}`].filter(Boolean).join(' · ')}</small></li>` : ''}<li><button data-action="open" data-id="${a.id}">
      <span class="run-date">${Number(a.date.slice(8))}<small>${MONTHS_SHORT[Number(a.date.slice(5, 7)) - 1]}${a.date.slice(0, 4) !== t.slice(0, 4) ? ` ’${a.date.slice(2, 4)}` : ''}</small></span>
      <span class="act-emoji" style="--c:${i.color}">${i.emoji}</span>
      <span class="run-main"><span><b>${esc(i.label)}</b>${a.sec ? ` · ${fmtDuration(a.sec)}` : ''}${a.km ? ` · ${Number(a.km).toLocaleString(locale(), { maximumFractionDigits: 1 })} km` : ''}</span><small class="muted">${esc([a.name, a.note].filter(Boolean).join(' · ').slice(0, 140))}</small></span></button></li>`; }).join('')}</ul>`
    : every.length ? emptyState(yp.sel === 'all' ? L('Nie ma takich aktywności.', 'No such activities.') : L(`W ${yp.sel} nie ma jeszcze aktywności.`, `No activities in ${yp.sel} yet.`), `<a class="btn ghost" href="#/aktywnosci?y=all">${L('Zobacz wszystkie lata', 'See all years')}</a>`)
    : emptyState(L('Kajak, squash, siłownia, spacer… Dodaj je ręcznie albo wczytaj plik ze Stravy. Biegi i rower same trafią do swoich zakładek.', 'Kayak, squash, gym, walks… Add them by hand or load your Strava file. Runs and rides go to their own tabs.'), `<div class="form-actions"><button class="btn ghost" data-action="import">${icon('upload', 16)} ${L('Import ze Stravy', 'Import from Strava')}</button><button class="btn" data-action="add">${icon('plus', 16)} ${L('Dodaj aktywność', 'Add activity')}</button></div>`)}</section>`;
}

function form(a = {}, ctx) {
  const known = [...new Set([...db.list('act').map((r) => infoA(r.data).label), ...Object.values(SPORTS).map((x) => L(x[1], x[2]))])];
  const cur = a.sport ? infoA(a).label : '';
  openModal(`<h2>${a.id ? `${infoA(a).emoji} ${esc(cur)}` : L('Nowa aktywność', 'New activity')}</h2><form class="form">
    <label>${L('Dyscyplina', 'Sport')}<input name="sport" value="${esc(cur)}" list="act-sports" required placeholder="${L('np. Kajak, Squash', 'e.g. Kayaking, Squash')}"><datalist id="act-sports">${known.map((k) => `<option value="${esc(k)}">`).join('')}</datalist></label>
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${a.date || today()}" required></label><label>${L('Godzina', 'Time')}<input type="time" name="time" value="${a.time || ''}"></label></div>
    <div class="row2"><label>${L('Czas trwania', 'Duration')}<input name="dur" value="${a.sec ? fmtDuration(a.sec) : ''}" placeholder="${L('np. 1:15:00 albo 45', 'e.g. 1:15:00 or 45')}"></label><label>${L('Dystans (km, opcjonalnie)', 'Distance (km, optional)')}<input name="km" inputmode="decimal" value="${a.km || ''}" placeholder="${L('np. 5,2', 'e.g. 5.2')}"></label></div>
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(a.name || '')}" placeholder="${L('np. Spływ Krutynią', 'e.g. River trip')}"></label>
    <label>${L('Notatka', 'Note')}<textarea name="note" rows="3" placeholder="${L('Jak poszło, z kim, wynik…', 'How it went, with whom, score…')}">${esc(a.note || '')}</textarea></label>
    ${a.link ? `<a class="link-tag" href="${esc(a.link)}" target="_blank" rel="noopener">${icon('link', 12)} Strava</a>` : ''}
    <div class="form-actions">${a.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(e.target);
        // Wybrana polska/angielska nazwa wraca do klucza (np. "Kajak" -> "Kayaking"), własne zostają jak są
        const hit = Object.entries(SPORTS).find(([, x]) => [x[1], x[2]].some((n) => n.toLowerCase() === d.sport.trim().toLowerCase()));
        const sport = hit ? hit[1][2] : d.sport.trim();
        await db.save('act', { ...(a.id ? db.get(a.id).data : {}), sport, date: d.date, time: d.time, sec: parseDuration(d.dur) || 0, km: num(d.km), name: d.name.trim(), note: d.note.trim() }, a.id || null);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć tę aktywność?', 'Delete this activity?'))) { await db.remove(a.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { history.replaceState(null, '', '#/aktywnosci'); form({ date: p.d || today() }, ctx); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'add') form({}, ctx);
    else if (a === 'import') stravaImportModal(ctx);
    else if (a === 'open') { const r = db.get(t.dataset.id); if (r) form({ id: r.id, ...r.data }, ctx); }
  });
}
export { form as actForm }; // formularz otwierany też z „Dziś”
