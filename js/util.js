// Drobne narzędzia: daty, formatowanie, escapowanie.

export const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => iso(new Date());
export const parseISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (s, n) => { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const daysInMonth = (y, m) => new Date(y, m + 1, 0).getDate(); // m: 0-11
export const daysInYear = (y) => (new Date(y, 1, 29).getMonth() === 1 ? 366 : 365);
export const dowMon = (d) => (d.getDay() + 6) % 7; // 0 = poniedziałek
export const weekStart = (s) => addDays(s, -dowMon(parseISO(s)));
export const monthKey = (s) => s.slice(0, 7);

export const MONTHS = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
export const MONTHS_GEN = ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'];
export const MONTHS_SHORT = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
export const DOW_SHORT = ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'];
export const DOW_FULL = ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'];

// Uwaga: tablice wyżej są podmieniane w miejscu na angielskie/polskie przez i18n.js (setLang).
export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export const fmtDate = (s, withYear = true) => {
  const d = parseISO(s);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]}${withYear ? ' ' + d.getFullYear() : ''}`;
};
const numLocale = () => (document.documentElement.lang === 'pl' ? 'pl-PL' : 'en-GB');
export const fmtDow = (s) => DOW_FULL[dowMon(parseISO(s))];

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Tytuł okna edycji: nazwa pozycji (przycięta, ze znakami ucieczki) albo zapasowy tekst, gdy nazwy brak.
export const itemTitle = (name, fallback, max = 40) => {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim();
  return s ? esc(s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s) : fallback;
};

export const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
};

export const fmtNum = (n, digits = 1) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return '–';
  return n.toLocaleString(numLocale(), { maximumFractionDigits: digits });
};

// Sekundy -> "1:02:03" albo "25:13"
export const fmtDuration = (sec) => {
  if (!sec && sec !== 0) return '–';
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
};

// "1:02:03" | "25:30" | "45" (minuty) -> sekundy
export const parseDuration = (str) => {
  if (str === null || str === undefined) return null;
  str = String(str).trim().replace(',', '.');
  if (!str) return null;
  if (str.includes(':')) {
    const parts = str.split(':').map(Number);
    if (parts.some((p) => !Number.isFinite(p))) return null;
    return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
  }
  const n = Number(str);
  return Number.isFinite(n) ? Math.round(n * 60) : null;
};

// Minuty -> "2 h 15 min"
export const fmtMinutes = (min) => {
  if (min === null || min === undefined || !Number.isFinite(min)) return '–';
  min = Math.round(min);
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
};

// "2h15", "2:15", "135", "2h", "45m", "1,5h" -> minuty
export const parseMinutes = (str) => {
  if (str === null || str === undefined) return null;
  str = String(str).trim().toLowerCase().replace(',', '.').replace(/\s+/g, '');
  if (!str) return null;
  let m;
  if ((m = str.match(/^(\d+):(\d{1,2})$/))) return +m[1] * 60 + +m[2];
  if ((m = str.match(/^(\d+(?:\.\d+)?)h(?:(\d+)(?:m|min)?)?$/))) return Math.round(+m[1] * 60 + (m[2] ? +m[2] : 0));
  if ((m = str.match(/^(\d+(?:\.\d+)?)(?:m|min)?$/))) return Math.round(+m[1]);
  return null;
};

export const fmtPace = (secPerKm) => (secPerKm && Number.isFinite(secPerKm) ? `${fmtDuration(secPerKm)} /km` : '–');

export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const sum = (arr) => arr.reduce((a, b) => a + (b || 0), 0);
export const groupBy = (arr, fn) => arr.reduce((m, x) => { const k = fn(x); (m[k] ||= []).push(x); return m; }, {});
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);

// Prosty parser CSV (cudzysłowy, przecinki i nowe linie w polach).
export function parseCSV(text) {
  text = String(text ?? '');
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // znacznik BOM (Excel) psułby nazwę pierwszej kolumny
  const rows = []; let row = []; let field = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

// Krótka data na osie wykresów: po polsku „2.12”, po angielsku „2 Dec”
const EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dm = (d) => (document.documentElement.lang === 'pl' ? `${Number(d.slice(8, 10))}.${d.slice(5, 7)}` : `${Number(d.slice(8, 10))} ${EN_MON[Number(d.slice(5, 7)) - 1]}`);
