// Język interfejsu: angielski domyślnie, polski do wyboru w Ustawieniach.
// W kodzie teksty piszemy parami: L('Dodaj', 'Add') -> zwraca wersję dla bieżącego języka.
// Nazwy miesięcy i dni z util.js są podmieniane w miejscu przy zmianie języka.

import { MONTHS, MONTHS_GEN, MONTHS_SHORT, DOW_SHORT, DOW_FULL } from './util.js';

const DATES = {
  pl: {
    MONTHS: ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'],
    MONTHS_GEN: ['stycznia', 'lutego', 'marca', 'kwietnia', 'maja', 'czerwca', 'lipca', 'sierpnia', 'września', 'października', 'listopada', 'grudnia'],
    MONTHS_SHORT: ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'],
    DOW_SHORT: ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'],
    DOW_FULL: ['poniedziałek', 'wtorek', 'środa', 'czwartek', 'piątek', 'sobota', 'niedziela'],
  },
  en: {
    MONTHS: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    MONTHS_GEN: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    MONTHS_SHORT: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    DOW_SHORT: ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'],
    DOW_FULL: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  },
};
const ARRAYS = { MONTHS, MONTHS_GEN, MONTHS_SHORT, DOW_SHORT, DOW_FULL };

let lang = null; // ustawiane przez setLang() niżej
export const getLang = () => lang;
export const isPL = () => lang === 'pl';
export const L = (pl, en) => (lang === 'pl' ? pl : en);
// Wynik fn w podanym języku (np. obie domyślne nazwy zakładki), bez zmiany języka aplikacji
export const withLang = (l, fn) => { const prev = lang; lang = l; try { return fn(); } finally { lang = prev; } };
export const locale = () => (lang === 'pl' ? 'pl-PL' : 'en-GB');
export const APP_NAME = () => 'Day by day'; // jedna nazwa w obu językach

export function setLang(l) {
  l = l === 'pl' ? 'pl' : 'en';
  if (l === lang) return false;
  lang = l;
  for (const [k, arr] of Object.entries(ARRAYS)) arr.splice(0, arr.length, ...DATES[l][k]);
  document.documentElement.lang = l;
  document.title = APP_NAME();
  document.querySelectorAll('.logo').forEach((el) => {
    el.innerHTML = `<span class="logo-mark"></span>${el.classList.contains('sm') ? 'day by day.' : 'day<br>by day.'}`;
  });
  return true;
}
setLang('en');

// Polska odmiana: plural(5, 'bieg', 'biegi', 'biegów') ; po angielsku podaj en: [one, many]
export function plural(n, one, few, many, en) {
  if (lang !== 'pl') return en ? (Math.abs(n) === 1 ? en[0] : en[1]) : one;
  const a = Math.abs(n) % 100, b = a % 10;
  if (n === 1) return one;
  if (b >= 2 && b <= 4 && !(a >= 12 && a <= 14)) return few;
  return many;
}

// Język nazw miejsc (wyszukiwarki miast): język przeglądarki, nie interfejsu –
// osoba z angielskim interfejsem w Polsce chce „Poznań”, nie „Poznan”.
export const placeLang = () => ((typeof navigator !== 'undefined' && (navigator.languages?.[0] || navigator.language)) || lang || 'en').slice(0, 2).toLowerCase();
