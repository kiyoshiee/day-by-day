// Pogoda przy każdym dniu – z darmowego Open-Meteo (bez klucza i bez konta).
// Miejsce: raz wybrane miasto (settings.weather = { name, lat, lon }); wysyłamy tylko jego współrzędne.
// Dane trzymamy lokalnie w przeglądarce (localStorage dpd.weather) – zawsze da się je pobrać jeszcze raz.
// Dzień: [kod pogody WMO, max °C, min °C, opad mm, godziny słońca]
import * as db from './db.js';
import * as M from './model.js';
import { today, addDays } from './util.js';
import { L, isPL, placeLang } from './i18n.js';
import { ico } from './ui.js';

const KEY = 'dpd.weather';
let locMemo = { raw: 0, v: null }; // jak w urlopie: ustawienia czytamy raz na ich wersję
// miejsce bez poprawnych współrzędnych (np. uszkodzone ustawienia) traktujemy jak brak miejsca
const validLoc = (w) => (w && Number.isFinite(Number(w.lat)) && Number.isFinite(Number(w.lon)) ? { ...w, lat: Number(w.lat), lon: Number(w.lon) } : null);
// Miasto pogody: własne z Ustawień, a bez niego dom z Podróży. weather === false = pogoda wyłączona.
function pickLoc() {
  const s = M.settings();
  if (s.weather === false) return null;
  const own = validLoc(s.weather); if (own) return { ...own, src: 'own' };
  const h = validLoc(s.travel?.home); return h ? { name: h.name, lat: h.lat, lon: h.lon, src: 'home' } : null;
}
const loc = () => { const raw = db.get('settings'); if (raw !== locMemo.raw) locMemo = { raw, v: pickLoc() }; return locMemo.v; };
export const placeSource = () => (M.settings().weather === false ? 'off' : loc()?.src || null);
let memo = null;
const locKey = (l) => (l ? `${l.lat.toFixed(2)},${l.lon.toFixed(2)}` : '');
function store() {
  const k = locKey(loc());
  if (memo && memo.loc === k) return memo;
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s && s.loc === k) return (memo = s); } catch { /* brak */ }
  return (memo = { loc: k, days: {}, recentAt: 0, from: null });
}
function persist(s) { memo = s; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* pełna pamięć – trudno */ } }

export const weatherOn = () => !!loc();
export const weatherDays = () => store().days;
export const weatherOf = (d) => store().days[d] || null;

// Kody WMO → [ikona (nazwa w rejestrze ui.js), PL, EN, grupa do porównań]
export function wInfo(code) {
  const c = Number(code);
  if (c === 0) return ['today', 'słonecznie', 'sunny', 'sun'];
  if (c <= 2) return ['cloudSun', 'częściowo słonecznie', 'partly sunny', 'sun'];
  if (c === 3) return ['cloud', 'pochmurno', 'cloudy', 'cloud'];
  if (c === 45 || c === 48) return ['fog', 'mgła', 'fog', 'cloud'];
  if (c >= 51 && c <= 57) return ['drizzle', 'mżawka', 'drizzle', 'rain'];
  if ((c >= 61 && c <= 67) || (c >= 80 && c <= 82)) return ['rain', 'deszcz', 'rain', 'rain'];
  if ((c >= 71 && c <= 77) || c === 85 || c === 86) return ['snow', 'śnieg', 'snow', 'snow'];
  if (c >= 95) return ['storm', 'burza', 'storm', 'rain'];
  return ['thermo', '', '', 'cloud'];
}
export function weatherChip(d) {
  const w = weatherOf(d); if (!w) return '';
  const [e, pl, en] = wInfo(w[0]);
  const rain = Math.round((Number(w[3]) || 0) * 10) / 10;
  const lo = w[2] === null || w[2] === undefined ? '' : `<small>/${Math.round(w[2])}°</small>`;
  return `<span class="wx-chip" title="${[placeName(), isPL() ? pl : en, rain ? `${String(rain).replace('.', isPL() ? ',' : '.')} mm` : ''].filter(Boolean).join(' · ')}">${ico(e)} ${Math.round(w[1])}°${lo}</span>`;
}

// limit 20 s: wolny serwis nie może wisieć w nieskończoność
async function fetchRange(url) {
  const r = await fetch(url, AbortSignal.timeout ? { signal: AbortSignal.timeout(20000) } : {}); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json(), dd = j.daily; if (!dd?.time) return {};
  const out = {};
  dd.time.forEach((t, i) => { if (dd.weather_code[i] === null || dd.temperature_2m_max[i] === null) return; out[t] = [dd.weather_code[i], dd.temperature_2m_max[i], dd.temperature_2m_min[i], dd.precipitation_sum[i] ?? 0, Math.round(((dd.sunshine_duration?.[i] || 0) / 3600) * 10) / 10]; });
  return out;
}
const DAILY = 'daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,sunshine_duration&timezone=auto';
let busy = null, failedAt = 0; // po błędzie (offline, limit) odczekujemy 20 min
// Ostatnie ~3 miesiące (co najwyżej raz na 3 h) + jednorazowo cała historia od pierwszego wpisu w aplikacji
export function syncWeather({ history = false } = {}) {
  const l = loc(); if (!l || Date.now() - failedAt < 20 * 60e3) return Promise.resolve(false);
  if (busy) { // historia nie może przepaść przez trwające pobieranie
    const cur = busy;
    return history ? cur.then(() => { if (busy === cur) busy = null; return syncWeather({ history }); }) : cur;
  }
  // Uwaga: gdy nic nie trzeba pobierać, funkcja async kończy się od razu (przed przypisaniem busy),
  // więc zerujemy busy dopiero po przypisaniu – inaczej zostawał „wiszący” i wnioski kręciły się w kółko (zawieszenie).
  const p = (async () => {
    const s = store(); let changed = false;
    try {
      if (Date.now() - s.recentAt > 3 * 3600e3) {
        Object.assign(s.days, await fetchRange(`https://api.open-meteo.com/v1/forecast?latitude=${l.lat}&longitude=${l.lon}&past_days=92&forecast_days=1&${DAILY}`));
        s.recentAt = Date.now(); changed = true;
      }
      if (history) {
        const first = db.list('day').map((r) => r.data.date).filter(Boolean).sort()[0];
        const want = first && /^\d{4}-\d{2}-\d{2}$/.test(first) && first >= "1950-01-01" && first < addDays(today(), -85) ? first : null;
        if (want && (!s.from || s.from > want)) {
          const end = s.from ? addDays(s.from, -1) : addDays(today(), -85);
          Object.assign(s.days, await fetchRange(`https://archive-api.open-meteo.com/v1/archive?latitude=${l.lat}&longitude=${l.lon}&start_date=${want}&end_date=${end}&${DAILY}`));
          s.from = want; changed = true;
        }
      }
    } catch { failedAt = Date.now(); /* offline albo serwis niedostępny – spróbujemy później */ }
    if (changed) persist(s);
    return changed;
  })();
  busy = p;
  p.then(() => { if (busy === p) busy = null; });
  return p;
}

// Wyszukanie miasta (Open-Meteo geocoding)
export async function findPlace(q) {
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=${placeLang()}&format=json`, AbortSignal.timeout ? { signal: AbortSignal.timeout(15000) } : {});
  if (!r.ok) throw new Error('geo');
  const j = await r.json();
  return (j.results || []).map((x) => ({ name: x.name, region: [x.admin1, x.country].filter(Boolean).join(', '), lat: Math.round(x.latitude * 100) / 100, lon: Math.round(x.longitude * 100) / 100 }));
}
export async function setPlace(p) {
  await db.saveSettings({ ...M.settings(), weather: p ? { name: p.name, lat: p.lat, lon: p.lon } : null });
  memo = null; try { localStorage.removeItem(KEY); } catch { /* brak */ }
}
export async function setWeatherMode(mode) {
  await db.saveSettings({ ...M.settings(), weather: mode === 'off' ? false : null });
  memo = null; try { localStorage.removeItem(KEY); } catch { /* brak */ }
}
export const placeName = () => loc()?.name || '';
export const weatherLabel = () => L('Pogoda', 'Weather');
