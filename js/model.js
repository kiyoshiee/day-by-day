// Logika nawyków: domyślna konfiguracja, liczenie "zrobione / nie", procenty.

import * as db from './db.js';
import { addDays, parseISO, dowMon, weekStart, today, sum } from './util.js';
import { L, locale, isPL, plural, withLang } from './i18n.js';
import { STAGE } from './outfits.js';

export const PALETTE = ['#7c6cf2', '#4f8ff7', '#2ec4b6', '#22c55e', '#f5a524', '#fb7a3c', '#ef4444', '#ec4899', '#a855f7', '#14b8a6', '#38bdf8', '#e11d48'];

// type: check (ptaszek) | number (więcej = lepiej, cel) | limit (mniej = lepiej, limit) | auto (liczone z modułu)
// perWeek: puste = codziennie; liczba = cel X razy w tygodniu (nie obniża dziennego %)
// Moduły (zakładki), które można wyłączyć w ustawieniach.
// Teksty są dwujęzyczne (gettery wołają L() przy każdym odczycie, więc zmiana języka działa od razu).
const mod = (plL, enL, plD, enD) => ({ get label() { return L(plL, enL); }, get desc() { return L(plD, enD); } });
export const MODULES = {
  cele: mod('Cele', 'Goals', 'plan na rok i to, jak idzie z tygodnia na tydzień, karta planu na Dziś', 'your plan for the year, week by week, and the plan card on Today'),
  bieganie: mod('Bieganie', 'Running', 'dziennik biegów, rekordy, import ze Stravy', 'run log, records, Strava import'),
  rower: mod('Rower', 'Cycling', 'dziennik jazd, prędkość, przewyższenia, import ze Stravy', 'ride log, speed, elevation, Strava import'),
  aktywnosci: mod('Aktywności', 'Activities', 'kajak, squash, siłownia i wszystko inne ze Stravy', 'kayak, squash, gym and everything else from Strava'),
  cialo: mod('Ciało', 'Body', 'waga, obwody, zdjęcia sylwetki, BMI', 'weight, measurements, body photos, BMI'),
  magia: mod('Magia karciana', 'Card magic', 'sesje ćwiczeń, biblioteka: tricks, sleights, flourishes', 'practice sessions, library: tricks, sleights, flourishes'),
  ...(STAGE ? { szafa: mod('Szafa', 'Wardrobe', 'zdjęcia ubrań i zestawy pod pogodę', 'photos of your clothes and outfits for the weather') } : {}),
  kuchnia: mod('Kuchnia', 'Kitchen', 'dania ze zdjęciami i ocenami, książka przepisów', 'dishes with photos and ratings, recipe book'),
  zadania: mod('Zadania', 'Tasks', 'lista zadań z terminami', 'to-do list with due dates'),
  zakupy: mod('Zakupy', 'Shopping', 'lista zakupów, dyktowanie, składniki z przepisów', 'shopping list, dictation, ingredients from recipes'),
  notatki: mod('Notatki', 'Notes', 'szybkie myśli i notatki, etykiety, przypinanie, szukanie', 'quick thoughts and notes, tags, pinning, search'),
  ludzie: mod('Ludzie', 'People', 'urodziny i pomysły na prezent', 'birthdays and gift ideas'),
  kalendarz: mod('Kalendarz', 'Calendar', 'wydarzenia, połączenie z Kalendarzem Google albo pliki .ics', 'events, Google Calendar connection or .ics files'),
  jezyk: mod('Język', 'Language', 'Anki i nauka każdego dnia, słówka, powtórki, słówko dnia', 'daily Anki and study log, word bank, reviews, word of the day'),
  geo: mod('Geocaching', 'Geocaching', 'wyjścia, znalezione skrytki, ulubione (FP), zdjęcia, kamienie milowe', 'outings, finds, favourites (FP), photos, milestones'),
  podroze: mod('Podróże', 'Travel', 'miasta i kraje na mapie świata, statystyki, ciekawostki', 'cities and countries on a world map, stats, fun facts'),
  finanse: mod('Finanse', 'Finances', 'wydatki i przychody, kategorie, budżety, inwestycje', 'expenses and income, categories, budgets, investments'),
  muzyka: mod('Muzyka', 'Music', 'ze Spotify przez ListenBrainz: piosenka dnia z oceną, mapa słuchania, statystyki', 'from Spotify via ListenBrainz: song of the day with ratings, listening map, stats'),
  sekunda: mod('Wspominki', 'Memories', 'zdjęcie z każdego dnia, „tego dnia kiedyś”, podsumowanie roku, import z filmu', 'a photo for every day, “on this day”, year in review, import from a video'),
};
const SOURCE_MODULE = { run: 'bieganie', ride: 'rower', act: 'aktywnosci', gym: 'aktywnosci', magic: 'magia', meal: 'kuchnia', lang: 'jezyk', geo: 'geo' };
export const habitModule = (h) => h.module || (h.type === 'auto' ? SOURCE_MODULE[h.source] : null);

// Domyślne nazwy nawyków w obu językach – jeśli nazwa nie była zmieniana, wyświetla się w bieżącym języku.
const HABIT_NAMES = {
  medytacja: ['Medytacja', 'Meditation'], czytanie: ['Czytanie', 'Reading'], witaminy: ['Witaminy', 'Vitamins'],
  telefon: ['Czas ekranowy', 'Screen time'], 'bez-telefonu-w-lozku': ['Bez telefonu w łóżku', 'No phone in bed'], sen: ['Sen', 'Sleep'],
  rozciaganie: ['Rozciąganie', 'Stretching'], sekunda: ['Migawka dnia', 'Daily snapshot', 'Sekunda dnia nagrana', 'Second of the day recorded', 'Daily snippet'], bieganie: ['Bieganie', 'Running'],
  rower: ['Rower', 'Cycling'], magia: ['Magia karciana', 'Card magic'], gotowanie: ['Gotowanie', 'Cooking'], woda: ['Woda', 'Water'],
  jezyk: ['Nauka języka', 'Language study'], geo: ['Geocaching', 'Geocaching'],
};
// Zmiana/reset nazwy zakładki: nawyk modułu, który nosił starą nazwę zakładki, wraca do nazwy domyślnej
// (a settings() i tak pokaże nową nazwę zakładki, jeśli jest) – inaczej zostałby z zapisaną starą nazwą.
export const retitleModuleHabits = (s, k, oldName) => (s.habits || []).map((h) => (habitModule(h) === k && oldName && h.name === oldName && HABIT_NAMES[h.id] ? { ...h, name: L(HABIT_NAMES[h.id][0], HABIT_NAMES[h.id][1]) } : h));
const HABIT_UNITS = { 'str.': 'pages' };

export const DEFAULT_SETTINGS = {
  v: 3,
  theme: 'auto',
  lang: /^pl\b/i.test(navigator.language || '') ? 'pl' : 'en', // nowa osoba: język przeglądarki
  // Start nowej osoby: najczęstsze zakładki włączone; niszowe (magia, geocaching, język)
  // wyłączone – włącza się je w karcie „Zacznij” albo w Ustawieniach. Nawyk modułu jest włączony tylko z modułem.
  modules: { ...Object.fromEntries(Object.keys(MODULES).map((k) => [k, true])), magia: false, geo: false, jezyk: false, szafa: false },
  habits: [
    { id: 'sen', name: 'Sen', type: 'number', unit: 'h', goal: 7.5, color: '#a855f7', active: true },
    { id: 'woda', name: 'Woda', type: 'check', color: '#38bdf8', active: true },
    { id: 'czytanie', name: 'Czytanie', type: 'number', unit: 'str.', goal: 10, color: '#7c6cf2', active: true },
    { id: 'medytacja', name: 'Medytacja', type: 'number', unit: 'min', goal: 10, color: '#4f8ff7', active: true },
    { id: 'telefon', name: 'Czas ekranowy', type: 'limit', unit: 'min', goal: 120, color: '#ef4444', active: true },
    { id: 'rozciaganie', name: 'Rozciąganie', type: 'check', color: '#ec4899', active: false },
    { id: 'witaminy', name: 'Witaminy', type: 'check', color: '#2ec4b6', active: false },
    { id: 'bez-telefonu-w-lozku', name: 'Bez telefonu w łóżku', type: 'check', color: '#14b8a6', active: false },
    { id: 'bieganie', name: 'Bieganie', type: 'auto', source: 'run', unit: 'km', perWeek: 2, color: '#22c55e', active: true },
    { id: 'rower', name: 'Rower', type: 'auto', source: 'ride', unit: 'km', perWeek: 1, color: '#0ea5e9', active: true },
    { id: 'gotowanie', name: 'Gotowanie', type: 'auto', source: 'meal', perWeek: 3, color: '#fb7a3c', active: true },
    { id: 'sekunda', name: 'Migawka dnia', type: 'check', module: 'sekunda', color: '#e11d48', active: false },
    { id: 'jezyk', name: 'Nauka języka', type: 'auto', source: 'lang', unit: 'min', color: '#e879f9', active: false },
    { id: 'magia', name: 'Magia karciana', type: 'auto', source: 'magic', unit: 'min', color: '#f5a524', active: false },
    { id: 'geo', name: 'Geocaching', type: 'auto', source: 'geo', perWeek: 1, color: '#84cc16', active: false },
  ],
};

export const SOURCES = {
  get run() { return L('Bieganie (z modułu)', 'Running (from module)'); }, get ride() { return L('Rower (z modułu)', 'Cycling (from module)'); },
  get magic() { return L('Magia (z sesji)', 'Magic (from sessions)'); }, get meal() { return L('Gotowanie (z kuchni)', 'Cooking (from kitchen)'); },
  get lang() { return L('Język (z dziennika nauki)', 'Language (from study log)'); }, get act() { return L('Aktywności (minuty)', 'Activities (minutes)'); }, get gym() { return L('Trening siłowy (z planu)', 'Strength workout (from plan)'); }, get geo() { return L('Geocaching (znalezione)', 'Geocaching (finds)'); },
};
export const TYPES = {
  get check() { return L('Ptaszek', 'Checkbox'); }, get number() { return L('Liczba z celem', 'Number with goal'); },
  get limit() { return L('Limit (mniej = lepiej)', 'Limit (less is better)'); }, get auto() { return L('Automatycznie z modułu', 'Automatic from module'); },
};

// Ustawienia + migracje starszych zapisów (v2: Rower, v3: Język i Geocaching).
export function settings() {
  // Brak własnych ustawień = start od układu opublikowanego przez właściciela (jeśli jest).
  const { theme: _t, lang: _l, tv: _v, ...tpl } = db.template() || {};
  const s = db.getSettings({ ...DEFAULT_SETTINGS, ...tpl });
  // Kto ma już własne ustawienia, a w zapisie brak jakiegoś modułu, ma go włączonego jak dawniej (wyłączone są tylko u nowych osób)
  const allOn = { ...Object.fromEntries(Object.keys(MODULES).map((k) => [k, true])), szafa: false }; // Szafa: każdy włącza ją sam
  s.modules = { ...(db.get('settings')?.data ? allOn : DEFAULT_SETTINGS.modules), ...(s.modules || {}) };
  if (!Array.isArray(s.habits)) s.habits = structuredClone(DEFAULT_SETTINGS.habits); // uszkodzony zapis – bez wywracania widoków
  const raw = db.get('settings')?.data;
  if (raw && (raw.v || 1) < 2) {
    let habits = s.habits.map((h) => (h.id === 'sekunda' && !h.module ? { ...h, module: 'sekunda' } : h));
    if (!habits.some((h) => h.source === 'ride')) {
      const rower = DEFAULT_SETTINGS.habits.find((h) => h.id === 'rower');
      const i = habits.findIndex((h) => h.source === 'run');
      habits = i >= 0 ? [...habits.slice(0, i + 1), rower, ...habits.slice(i + 1)] : [...habits, rower];
    }
    s.habits = habits; s.v = 2;
  }
  if (raw && (s.v || 1) < 3) {
    let habits = [...s.habits];
    const def = (id) => DEFAULT_SETTINGS.habits.find((h) => h.id === id);
    // Jeśli był już ręczny nawyk "Anki", automatyczny dodajemy wyłączony, żeby się nie dublował.
    if (!habits.some((h) => h.source === 'lang')) {
      const hasAnki = habits.some((h) => /anki|hiszp|spanish|język|jezyk/i.test(h.name));
      const i = habits.findIndex((h) => h.source === 'magic');
      const hj = { ...def('jezyk'), active: !hasAnki };
      habits = i >= 0 ? [...habits.slice(0, i + 1), hj, ...habits.slice(i + 1)] : [...habits, hj];
    }
    if (!habits.some((h) => h.source === 'geo')) habits.push(def('geo'));
    s.habits = habits; s.v = 3;
  }
  // Nazwy domyślnych nawyków w bieżącym języku (tylko jeśli nie były zmieniane).
  s.habits = s.habits.map((h) => {
    const n = HABIT_NAMES[h.id];
    const unit = h.unit === 'str.' || h.unit === 'pages' ? L('str.', 'pages') : h.unit;
    // Nawyk z modułu z niezmienioną nazwą nosi nazwę zakładki, jeśli ją zmieniono (np. Magia → „Cardistry”).
    const tabName = h.type === 'auto' ? customName(habitModule(h), s) : '';
    return n && n.includes(h.name) ? { ...h, name: tabName || L(n[0], n[1]), unit } : { ...h, unit };
  });
  return s;
}
export const moduleOn = (key, s = settings()) => !key || s.modules[key] !== false;

// Zakładki: domyślne nazwy (można je zmienić w ustawieniach) i kolejność.
export const TABS = {
  get dzis() { return L('Dziś', 'Today'); }, get nawyki() { return L('Nawyki', 'Habits'); }, get cele() { return L('Cele', 'Goals'); }, get bieganie() { return L('Bieganie', 'Running'); },
  get rower() { return L('Rower', 'Cycling'); }, get aktywnosci() { return L('Aktywności', 'Activities'); }, get magia() { return L('Magia', 'Magic'); }, get kuchnia() { return L('Kuchnia', 'Kitchen'); },
  get zadania() { return L('Zadania', 'Tasks'); }, get kalendarz() { return L('Kalendarz', 'Calendar'); }, get zakupy() { return L('Zakupy', 'Shopping'); }, get notatki() { return L('Notatki', 'Notes'); }, get jezyk() { return L('Język', 'Language'); }, get geo() { return 'Geocaching'; },
  get podroze() { return L('Podróże', 'Travel'); },
  get finanse() { return L('Finanse', 'Finances'); },
  get ludzie() { return L('Ludzie', 'People'); },
  get muzyka() { return L('Muzyka', 'Music'); },
  get sekunda() { return L('Wspominki', 'Memories'); },
  get szafa() { return L('Szafa', 'Wardrobe'); },
};
if (!STAGE) delete TABS.szafa;
// Dawne domyślne nazwy Migawek – zapisane w ustawieniach traktujemy jak „brak własnej nazwy”
const DEFAULT_NAMES = { sekunda: ['daily snippets', 'snapshots', 'migawki', 'sekunda', 'wspominki', 'memories'] };
// Własna nazwa zakładki; pusta albo równa domyślnej (w którymkolwiek języku) = domyślna, zależna od języka
export const customName = (k, s = settings()) => {
  const n = (s.names?.[k] || '').trim(), low = n.toLowerCase();
  if (!n || (DEFAULT_NAMES[k] || []).includes(low)) return '';
  const def = [withLang('pl', () => TABS[k]), withLang('en', () => TABS[k])].map((x) => String(x || '').toLowerCase());
  return def.includes(low) ? '' : n;
};
export const tabName = (k, s = settings()) => customName(k, s) || TABS[k] || k;
// Tytuł strony: własna nazwa, jeśli ustawiona, inaczej domyślny (dłuższy) tytuł widoku.
export const pageTitle = (k, fallback, s = settings()) => customName(k, s) || (DEFAULT_NAMES[k] ? TABS[k] : fallback);
export const tabOrder = (s = settings()) => {
  const o = (s.order || []).filter((k) => TABS[k]);
  // Nowe zakładki (których nie ma w zapisanej kolejności) wstawiamy za ich domyślnym poprzednikiem
  const def = Object.keys(TABS);
  for (const k of def) {
    if (o.includes(k)) continue;
    const prev = def.slice(0, def.indexOf(k)).reverse().find((x) => o.includes(x));
    o.splice(prev ? o.indexOf(prev) + 1 : o.length, 0, k);
  }
  return o;
};
// Kategorie menu (stałe). W obrębie kategorii obowiązuje kolejność z Ustawień; zakładka spoza listy trafia do ostatniej.
export const NAV_GROUPS = () => [
  { id: 'day', label: L('Na co dzień', 'Everyday'), keys: ['dzis', 'kalendarz', 'zadania', 'zakupy', 'notatki'] },
  { id: 'me', label: L('Rozwój i ruch', 'Growth & movement'), keys: ['cele', 'nawyki', 'aktywnosci', 'bieganie', 'rower', 'cialo', 'jezyk', 'magia'] },
  { id: 'life', label: L('Dom i życie', 'Home & life'), keys: ['kuchnia', 'szafa', 'finanse', 'muzyka'] },
  { id: 'world', label: L('Świat i wspomnienia', 'World & memories'), keys: ['sekunda', 'podroze', 'geo', 'ludzie'] },
];
export const navGroupOf = (k) => { const g = NAV_GROUPS(); const i = g.findIndex((x) => x.keys.includes(k)); return i < 0 ? g.length - 1 : i; };
// Kolejność zakładek pogrupowana kategoriami (sortowanie stabilne – w kategorii zostaje kolejność użytkownika)
export const groupedTabOrder = (s = settings()) => tabOrder(s).map((k, i) => [k, i]).sort((a, b) => navGroupOf(a[0]) - navGroupOf(b[0]) || a[1] - b[1]).map(([k]) => k);
export const activeHabits = () => { const s = settings(); return s.habits.filter((h) => h.active && moduleOn(habitModule(h), s)); };

// Czas ekranowy, który wpisuje telefon. Czy telefon go zbiera, wie on sam (localStorage); konto pamięta to dla pozostałych urządzeń.
export const selfScreen = (h) => h.id === 'telefon' && (!!settings().screenAuto || localStorage.getItem('dpd.native.screen') === '1');
// Kolejność na „Dziś” i na widżecie: to, co uzupełnia się samo, na końcu codziennych. W Ustawieniach zostaje własna kolejność.
export const selfLast = (list) => [...list.filter((h) => !selfScreen(h)), ...list.filter(selfScreen)];

// Indeksy modułów po dacie (budowane raz na render).
export function buildIndex() {
  const byDate = (kind, valFn) => {
    const m = {};
    for (const r of db.list(kind)) { const d = r.data.date; if (d) m[d] = (m[d] || 0) + valFn(r.data); }
    return m;
  };
  return {
    run: byDate('run', (d) => Number(d.km) || 0.0001),
    ride: byDate('ride', (d) => Number(d.km) || 0.0001),
    magic: byDate('magic', (d) => Number(d.minutes) || 1),
    meal: byDate('meal', () => 1),
    // dzień nauki: minuty, a gdy ich brak – 1 za Anki albo dowolną zaznaczoną aktywność (np. import z Loop)
    lang: byDate('lang', (d) => Number(d.minutes) || (d.anki || d.acts?.length ? 0.0001 : 0)), // 0.0001 = zrobione, bez doliczania minut
    act: byDate('act', (d) => (Number(d.sec) || 0) / 60 || 1),
    gym: (() => { const m = {}; for (const r of db.list('act')) if (r.data.plan && r.data.date) m[r.data.date] = (m[r.data.date] || 0) + 1; return m; })(),
    geo: geoByDate(),
  };
}

// Geocaching: znalezione na dzień. Łączy ręczne wyjścia i zaimportowane znaleziska (GPX);
// gdy ten sam dzień jest w obu, bierze większą liczbę (żeby nie liczyć podwójnie).
export function geoByDate() {
  const out = {}, imported = {};
  for (const r of db.list('geo')) { const d = r.data.date; if (d) out[d] = (out[d] || 0) + (Number(r.data.finds) || 0); }
  for (const r of db.list('find')) { const d = r.data.date; if (d) imported[d] = (imported[d] || 0) + 1; }
  for (const [d, n] of Object.entries(imported)) out[d] = Math.max(out[d] || 0, n);
  for (const d of Object.keys(out)) if (!out[d]) out[d] = 0.0001; // wyjście bez znalezienia też się liczy jako dzień
  return out;
}

// Pół-gwiazdki: 3.5 -> "3,5" (po polsku) / "3.5"
export const fmtRating = (r) => (r ? (isPL() ? String(r).replace('.', ',') : String(r)) : '');

export function habitValue(habit, date, idx) {
  if (habit.type === 'auto') return idx[habit.source]?.[date] ?? null;
  const v = db.getDay(date).h?.[habit.id];
  return v === undefined ? null : v;
}

export function isDone(habit, v) {
  if (v === null || v === undefined || v === '' || v === false) return false;
  switch (habit.type) {
    case 'check': return !!v;
    case 'number': if (v === true) return true; // odhaczone bez liczby (np. import z innej aplikacji)
      return habit.goal ? Number(v) >= Number(habit.goal) : Number(v) > 0;
    case 'limit': return Number(v) <= Number(habit.goal);
    case 'auto': return Number(v) > 0;
    default: return !!v;
  }
}

// 0..1 – częściowe wykonanie (do cieniowania kratek)
export function level(habit, v) {
  if (isDone(habit, v)) return 1;
  if (v === null || v === undefined || v === '' || v === false) return 0;
  if (habit.type === 'number' && habit.goal) return Math.min(0.66, Math.max(0.25, Number(v) / Number(habit.goal)));
  if (habit.type === 'limit') return 0.15; // wpisane, ale ponad limit
  return 0;
}

const isDaily = (h) => !h.perWeek;

// Od kiedy nawyk się liczy: pierwszy wpis (albo data dodania nawyku), żeby nowy nawyk
// nie miał 0% przez dni sprzed jego istnienia. Bez wpisów i daty dodania – od dziś.
const startCache = new WeakMap();
export function habitStart(h, idx) {
  let c = startCache.get(idx || startCache);
  if (!c) { c = {}; startCache.set(idx || startCache, c); }
  if (c[h.id] !== undefined) return c[h.id];
  let first = null;
  if (h.type === 'auto') first = Object.keys(idx?.[h.source] || {}).sort()[0] || null;
  else for (const r of db.list('day')) { const v = r.data.h?.[h.id]; const d = r.data.date; if (d && v !== undefined && v !== null && v !== '' && (!first || d < first)) first = d; }
  const cands = [first, h.created].filter(Boolean).sort();
  c['?' + h.id] = !!first; // czy nawyk ma jakikolwiek wpis
  return (c[h.id] = cands[0] || today());
}
// Nawyk bez żadnego wpisu (np. nowy albo nieużywany) – w statystykach „–” zamiast 0%.
export const hasEntries = (h, idx) => { habitStart(h, idx); return startCache.get(idx || startCache)['?' + h.id]; };
export const started = (h, date, idx) => date >= habitStart(h, idx);
// Ten sam trening z dwóch źródeł (Strava, Health Connect, ręcznie): dystans różni się najwyżej o 5% (min. 200 m)
export const sameRun = (a, b) => Math.abs((Number(a.km) || 0) - (Number(b.km) || 0)) <= Math.max(0.2, (Number(a.km) || 0) * 0.05);
// Od kiedy liczy się cel tygodniowy: początek obecnego okresu wpisów. Import dawnych treningów sprzed długiej przerwy
// (ponad 90 dni) nie znaczy, że już wtedy był cel, więc nie pokazujemy „0/2” wstecz.
export function goalStart(h, idx) {
  if (h.type !== 'auto') return habitStart(h, idx);
  const ds = Object.keys(idx?.[h.source] || {}).sort();
  let i = ds.length - 1;
  while (i > 0 && (parseISO(ds[i]) - parseISO(ds[i - 1])) / 86400000 <= 90) i--;
  return [ds[i], h.created].filter(Boolean).sort()[0] || today();
}

// Urlop: settings.vacations = [{ from, to, habits? }]; habits = id wybranych nawyków, brak = urlop od wszystkich. Dni urlopu nie obniżają procentów i nie przerywają serii
// (zrobiony nawyk w czasie urlopu nadal się liczy na plus).
let vacMemo = { raw: 0, v: [] }; // isOff woła się tysiące razy (rok × nawyki) – liczymy raz na wersję ustawień
export const vacations = () => { const raw = db.get('settings'); if (raw !== vacMemo.raw) vacMemo = { raw, v: (settings().vacations || []).filter((v) => v.from && v.to) }; return vacMemo.v; };
// isOff(d) = urlop od wszystkiego; isOff(d, h) = także urlop od samego tego nawyku
export const isOff = (d, h) => vacations().some((v) => d >= v.from && d <= v.to && (!v.habits || (!!h && v.habits.includes(h.id))));
// to samo dla planu: urlop od nawyku liczonego z modułu ('run', 'gym', 'magic')
export const isOffSrc = (d, src) => isOff(d, settings().habits.find((h) => h.active && h.type === 'auto' && h.source === src));
export const counts = (h, d, idx) => started(h, d, idx) && !isOff(d, h);
// Cel X razy w tygodniu obowiązujący w danym tygodniu: zmiana celu nie przelicza wstecz starych tygodni.
// h.perWeekHist = [{ from: 'YYYY-MM-DD' (poniedziałek), n }] rosnąco; brak = zawsze h.perWeek.
export const perWeekAt = (h, ws) => {
  const hist = h.perWeekHist;
  if (!hist?.length) return h.perWeek;
  let n = hist[0].n;
  for (const e of hist) if (e.from <= ws) n = e.n;
  return n;
};
// Zapis nowego celu tygodniowego: dotychczasowy zostaje dla wcześniejszych tygodni, nowy obowiązuje od `from`
export const withPerWeek = (h, n, from) => {
  if (!h.perWeek || !n || h.perWeek === n) return { ...h, perWeek: n };
  const hist = (h.perWeekHist?.length ? h.perWeekHist : [{ from: '0000-01-01', n: h.perWeek }]).filter((e) => e.from < from);
  return { ...h, perWeek: n, perWeekHist: [...hist, { from, n }] };
};
// Cel tygodniowy pomniejszony o dni urlopu w tym tygodniu (null = cały tydzień wolny)
export function weekTarget(h, ws) {
  const off = [0, 1, 2, 3, 4, 5, 6].filter((i) => isOff(addDays(ws, i), h)).length;
  if (off >= 7) return null;
  const n = Math.min(perWeekAt(h, ws), 7);
  return off ?Math.max(1, Math.round((n * (7 - off)) / 7)) : n;
}

// Dzisiejszy czas ekranowy wpisze się dopiero po końcu dnia, więc do tego czasu nie obniża wyniku (tak samo liczy widżet)
export const pending = (h, d, idx) => { if (d < today() || !selfScreen(h)) return false; const v = habitValue(h, d, idx); return v === null || v === undefined || v === ''; };

// Dzienny wynik: tylko nawyki codzienne, które już wtedy istniały.
export function dayScore(date, idx, habits = activeHabits()) {
  const daily = habits.filter((h) => isDaily(h) && counts(h, date, idx) && !pending(h, date, idx));
  const done = daily.filter((h) => isDone(h, habitValue(h, date, idx))).length;
  return { done, total: daily.length, pct: daily.length ? done / daily.length : 0, any: done > 0, off: isOff(date) || habits.some((h) => isDaily(h) && isOff(date, h)) };
}

// Tydzień (pon–nd) zawierający datę; liczy tylko dni do "dziś".
export function weekScore(date, idx, habits = activeHabits()) {
  const start = weekStart(date);
  const t = today();
  const days = [...Array(7)].map((_, i) => addDays(start, i)).filter((d) => d <= t);
  if (!days.length) return { pct: 0, perHabit: [] };
  const perHabit = habits.map((h) => {
    const hd = days.filter((d) => counts(h, d, idx) && !pending(h, d, idx));
    if (!hd.length) return null;
    const done = hd.filter((d) => isDone(h, habitValue(h, d, idx))).length;
    const target = h.perWeek ? weekTarget(h, start) : hd.length;
    if (!target) return null;
    return { habit: h, done, target, pct: Math.min(1, done / target) };
  }).filter(Boolean);
  return { pct: perHabit.length ? sum(perHabit.map((p) => p.pct)) / perHabit.length : 0, perHabit, days };
}

// Najdłuższa i obecna seria (dni z rzędu) dla nawyku codziennego.
export function streaks(habit, idx, fromDate, toDate) {
  let best = 0, cur = 0;
  for (let d = fromDate; d <= toDate; d = addDays(d, 1)) {
    if (isDone(habit, habitValue(habit, d, idx))) { cur++; best = Math.max(best, cur); } else if (!isOff(d, habit)) cur = 0;
  }
  return { best, current: cur };
}

export function displayValue(habit, v) {
  if (v === null || v === undefined || v === '') return '';
  if (habit.type === 'check') return v ? '✓' : '';
  if (habit.type === 'auto') {
    if ((habit.source === 'run' || habit.source === 'ride') && Number(v) < 0.01) return '✓'; // zaznaczone na „Dziś”, czeka na Stravę
    if (habit.source === 'run' || habit.source === 'ride') return `${Number(v).toLocaleString(locale(), { maximumFractionDigits: 1 })} km`;
    if (habit.source === 'gym') return '✓';
    if (habit.source === 'magic' || habit.source === 'act') return `${Math.round(v)} min`;
    if (habit.source === 'meal') return `${v} ${plural(Number(v), 'danie', 'dania', 'dań', ['dish', 'dishes'])}`;
    if (habit.source === 'lang') return v >= 2 ? `${Math.round(v)} min` : '✓';
    if (habit.source === 'geo') { const n = Math.round(v); return n < 1 ? '✓' : `${n} ${plural(n, 'skrytka', 'skrytki', 'skrytek', ['find', 'finds'])}`; }
  }
  if (v === true) return '✓';
  return `${isPL() ? String(v).replace('.', ',') : String(v)} ${habit.unit || ''}`.trim();
}

export const firstDataDate = () => {
  let min = today();
  for (const r of db.allRecords()) if (r.date && r.date < min && r.kind !== 'frame') min = r.date;
  return min;
};

export { parseISO, dowMon };

// Dni tygodnia (pon–nd) zawierającego datę, tylko do „dziś”.
export const weekOf = (date) => { const s = weekStart(date); const t = today(); return [...Array(7)].map((_, i) => addDays(s, i)).filter((x) => x <= t); };

// Jedno zdanie pod tytułem strony – po co ona jest. Wyłączane w Ustawieniach (settings.pageSubs === false);
// żeby usunąć na stałe: skasować PAGE_SUBS i wywołanie addPageSub w app.js.
export const PAGE_SUBS = {
  get kalendarz() { return L('Twoje wydarzenia i zadania, dzień po dniu.', 'Your events and tasks, day by day.'); },
  get zadania() { return L('Rzeczy do zrobienia, z terminem albo bez.', 'Things to do, with or without a due date.'); },
  get zakupy() { return L('Lista na najbliższe zakupy.', 'The list for your next shop.'); },
  get notatki() { return L('Miejsce na myśli, listy i wszystko, czego nie chcesz zapomnieć.', 'A place for thoughts, lists and anything you don’t want to forget.'); },
  get nawyki() { return L('Odhaczasz codziennie, a tu widzisz, jak idzie w miesiącu i roku.', 'Tick them off daily and see how the month and year are going.'); },
  get cele() { return L('Twój plan na rok i to, jak idzie z tygodnia na tydzień.', 'Your plan for the year and how each week is going.'); },
  get cialo() { return L('Waga, obwody i zdjęcia, żeby było widać zmianę po miesiącach.', 'Weight, measurements and photos that show change over months.'); },
  get aktywnosci() { return L('Treningi ze Stravy i dodane ręcznie, z tempem i rekordami.', 'Workouts from Strava and added by hand, with pace and records.'); },
  get jezyk() { return L('Codzienna nauka i słówka.', 'Daily study and words.'); },
  get magia() { return L('Ćwiczenia z kartami i biblioteka sztuczek.', 'Card practice and your trick library.'); },
  get kuchnia() { return L('Co gotujesz, przepisy i plan posiłków.', 'What you cook, recipes and meal plans.'); },
  get finanse() { return L('Na co idą pieniądze i ile zostało do końca miesiąca.', 'Where your money goes and how much is left this month.'); },
  get szafa() { return L('Twoje ubrania i zestawy pod pogodę.', 'Your clothes and outfits for the weather.'); },
  get ludzie() { return L('Urodziny bliskich i pomysły na prezent.', 'Birthdays and gift ideas.'); },
  get muzyka() { return L('Czego słuchasz i co z tego wychodzi w statystykach.', 'What you listen to and what the stats say about it.'); },
  get sekunda() { return L('Zdjęcie z każdego dnia, wspomnienia sprzed lat i podsumowanie roku.', 'A photo from each day, memories from past years and your year in review.'); },
  get podroze() { return L('Mapa i statystyki Twoich podróży.', 'The map and stats of your travels.'); },
  get geo() { return L('Wyjścia i znalezione skrytki.', 'Outings and caches found.'); },
};
