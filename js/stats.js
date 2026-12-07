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
