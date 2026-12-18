// Wspólne liczenie statystyk dla podsumowań (tydzień w skrócie, mapa roku, „Twój rok”).
import * as db from './db.js';
import { sum } from './util.js';
import { isPL } from './i18n.js';
import { canon, isSpecial, isPayback, catInfo, GROUPS } from './fincats.js';

export const money = (v, dec = 0) => `${Number(v || 0).toLocaleString(isPL() ? 'pl-PL' : 'en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec })} zł`;

// Transakcje w okresie [a, b] jako „wydatki netto”: bez przelewów własnych i rozliczeń ze znajomymi,
// zwrot od znajomego z kategorią wydatku pomniejsza wydatek.
export function outsBetween(a, b) {
  return db.list('tx').map((r) => ({ ...r.data, cat: canon(r.data.cat), amount: Number(r.data.amount) || 0 }))
    .filter((x) => x.date && x.date >= a && x.date <= b && !isSpecial(x.cat))
    .map((x) => (isPayback(x) ? { ...x, type: 'out', amount: -x.amount } : x))
    .filter((x) => x.type === 'out');
}
export const spendBetween = (a, b) => sum(outsBetween(a, b).map((x) => x.amount));
export const hasFinance = () => db.list('tx').length > 0;

// Grupa (np. Jedzenie), na którą poszło najwięcej w okresie
export function topGroup(a, b) {
  const by = {};
  for (const x of outsBetween(a, b)) { const c = catInfo('out', x.cat); (by[c.group] ||= { key: c.group, name: c.groupName, emoji: c.groupEmoji, color: c.color, amount: 0 }).amount += x.amount; }
  const top = Object.values(by).sort((p, q) => q.amount - p.amount)[0];
  return top && top.amount > 0 ? top : null;
}
// Kategoria (np. Restauracje), na którą poszło najwięcej
export function topCat(a, b) {
  const by = {};
  for (const x of outsBetween(a, b)) { const c = catInfo('out', x.cat); (by[c.key] ||= { ...c, amount: 0, n: 0 }).amount += x.amount; by[c.key].n++; }
  const top = Object.values(by).sort((p, q) => q.amount - p.amount)[0];
  return top && top.amount > 0 ? top : null;
}
export { GROUPS };

// Krótka nazwa z opisu z banku: „BIEDRONKA NR 1234 KRAKOW UL. DLUGA” → „Biedronka”; reszta → rest (druga linia).
// Opisy wpisane ręcznie (bez src) zostają w całości.
const LEGAL = /^(sp\.?|s\.?a\.?|sp\.?j\.?|o\.?o\.?|sp\.k\.?|spolka|spółka|ltd\.?|gmbh|inc\.?|llc)$/i;
const STOP = /^(nr|ul\.?|al\.?|k\.?|pl\.?|os\.?|www\..*|https?:.*)$/i;
const BRANDS = [[/biedronk/, 'Biedronka'], [/\blidl\b/, 'Lidl'], [/zabk/, 'Żabka'], [/kaufland/, 'Kaufland'], [/auchan/, 'Auchan'], [/carrefour/, 'Carrefour'],
  [/\bnetto\b/, 'Netto'], [/\baldi\b/, 'Aldi'], [/\bdino\b/, 'Dino'], [/stokrotk/, 'Stokrotka'], [/lewiatan/, 'Lewiatan'], [/\bpolo ?market/, 'Polomarket'], [/intermarche/, 'Intermarché'],
  [/rossmann/, 'Rossmann'], [/\bhebe\b/, 'Hebe'], [/super-?pharm/, 'Super-Pharm'], [/\bdm ?drogerie/, 'dm'], [/pepco/, 'Pepco'], [/\baction\b/, 'Action'], [/\bikea\b/, 'IKEA'],
  [/castorama/, 'Castorama'], [/leroy/, 'Leroy Merlin'], [/\bobi\b/, 'OBI'], [/media ?markt/, 'MediaMarkt'], [/media ?expert/, 'Media Expert'], [/\brtv ?euro/, 'RTV Euro AGD'],
  [/decathlon/, 'Decathlon'], [/empik/, 'Empik'], [/\bh ?& ?m\b|hennes/, 'H&M'], [/zalando/, 'Zalando'], [/allegro/, 'Allegro'], [/amazon/, 'Amazon'], [/aliexpress/, 'AliExpress'],
  [/\borlen\b/, 'Orlen'], [/\bshell\b/, 'Shell'], [/\bbp\b/, 'BP'], [/circle ?k/, 'Circle K'], [/\bmol\b/, 'MOL'], [/\bmoya\b/, 'Moya'], [/\bamic\b/, 'Amic'],
  [/mcdonald/, 'McDonald’s'], [/\bkfc\b/, 'KFC'], [/burger ?king/, 'Burger King'], [/starbucks/, 'Starbucks'], [/costa ?coffee/, 'Costa Coffee'], [/pyszne/, 'Pyszne.pl'], [/glovo/, 'Glovo'], [/\bwolt\b/, 'Wolt'],
  [/\buber\b/, 'Uber'], [/\bbolt\b/, 'Bolt'], [/jakdojade/, 'Jakdojade'], [/\bpkp\b|intercity/, 'PKP'], [/netflix/, 'Netflix'], [/spotify/, 'Spotify'], [/youtube/, 'YouTube'], [/apple\.com|itunes/, 'Apple'],
  [/disney/, 'Disney+'], [/\bhbo\b|\bmax\.com/, 'Max'], [/\bvinted\b/, 'Vinted'], [/\bolx\b/, 'OLX'], [/inpost|paczkomat/, 'InPost'], [/apteka\s+gemini|\bgemini\b/, 'Gemini'], [/\bdoz\b/, 'DOZ']];
export function brandOf(text) {
  const f = String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');
  const b = BRANDS.find(([re]) => re.test(f));
  return b ? b[1] : null;
}
// Techniczne dopiski z wyciągu (sposób płatności, numery telefonów/rachunków) – na liście tylko zaśmiecają;
// pełny opis zostaje w podpowiedzi i w oknie transakcji
const BANK_NOISE = /przelew|telefon od|na telefon|płatność (kartą|web|blik)|kod mobilny|blik|nr rach|rachunek|\d{6,}/i;
const bankRest = (segs) => segs.filter((s) => !BANK_NOISE.test(s)).join(' · ');

export function shortName(note, fromBank = true) {
  const segs = String(note || '').split(' · ').map((s) => s.trim()).filter(Boolean);
  if (!segs.length) return { name: '', rest: '' };
  if (!fromBank) return { name: segs[0], rest: segs.slice(1).join(' · ') };
  // znane marki wygrywają z nazwą spółki („JMP S.A. BIEDRONKA 123” → „Biedronka”)
  const brand = brandOf(segs[0]);
  if (brand) return { name: brand, rest: bankRest(segs.slice(1)) };
  const all = segs[0].split(/\s+/), words = [];
  for (const w of all) {
    if (STOP.test(w) || (/\d/.test(w) && w.replace(/\D/g, '').length >= 2 && words.length) || (LEGAL.test(w) && words.length)) break;
    words.push(w);
    if (words.length >= 4) break;
  }
  const shout = segs[0] === segs[0].toUpperCase() && /[A-ZĄĆĘŁŃÓŚŹŻ]{3}/.test(segs[0]);
  let name = words.join(' ').replace(/[,;:*/-]+$/, '');
  if (shout) name = name.split(' ').map((w) => (w.length <= 3 && !/^(sp|nr|ul|na|za|do|od|i|w|z)$/i.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ');
  if (!name) return { name: segs[0], rest: bankRest(segs.slice(1)) };
  return { name, rest: bankRest(segs.slice(1)) };
}
