// Logika finansów bez zależności od przeglądarki: kategorie, sumy miesiąca, odbiorcy i sprawdzanie, czy coś nie gra.
// Używa jej aplikacja (fincats.js, finance.js) i konektor Claude'a: kopia trafia do Edge Function mcp skryptem sync-finlogic.sh w prywatnym repo notatek.
// Nie importuj tu niczego z DOM-em ani i18n: teksty przez parametr lang ('pl' | 'en').

// [klucz, emoji, PL, EN, kolor]
export const GROUPS = [
  ['food', '🍽', 'Jedzenie', 'Food', '#22c55e'],
  ['home', '🏠', 'Dom', 'Home', '#6366f1'],
  ['transport', '🚗', 'Transport', 'Transport', '#14b8a6'],
  ['health', '💊', 'Zdrowie i uroda', 'Health & beauty', '#ef4444'],
  ['fun', '🎉', 'Rozrywka i hobby', 'Fun & hobbies', '#ec4899'],
  ['shop', '🛍', 'Zakupy osobiste', 'Personal shopping', '#f5a524'],
  ['travel', '✈️', 'Podróże', 'Travel', '#06b6d4'],
  ['subs', '📺', 'Subskrypcje', 'Subscriptions', '#a855f7'],
];
// [klucz, grupa, emoji, PL, EN]
export const OUT = [
  ['daily', 'food', '🛒', 'Zakupy spożywcze', 'Groceries'],
  ['restaurants', 'food', '🍽', 'Restauracje, bary i inne', 'Restaurants, bars & other'],
  ['delivery', 'food', '🛵', 'Jedzenie z dowozem', 'Food delivery'],
  ['rent', 'home', '🔑', 'Czynsz / rata', 'Rent / mortgage'],
  ['utilities', 'home', '💡', 'Media (prąd, gaz, woda)', 'Utilities'],
  ['internet', 'home', '📶', 'Internet i telefon', 'Internet & phone'],
  ['furnish', 'home', '🛋', 'Wyposażenie i naprawy', 'Furnishing & repairs'],
  ['cleaning', 'home', '🧴', 'Chemia i artykuły domowe', 'Household supplies'],
  ['fuel', 'transport', '⛽', 'Paliwo', 'Fuel'],
  ['transit', 'transport', '🚆', 'Komunikacja (MPK, PKP)', 'Public transport'],
  ['taxi', 'transport', '🚕', 'Taxi i przejazdy', 'Taxi & rides'],
  ['car', 'transport', '🚗', 'Samochód (serwis, parking)', 'Car (service, parking)'],
  ['pharmacy', 'health', '💊', 'Apteka', 'Pharmacy'],
  ['doctor', 'health', '🩺', 'Lekarz i badania', 'Doctor & tests'],
  ['cosmetics', 'health', '🧼', 'Higiena i kosmetyki', 'Hygiene & cosmetics'],
  ['hair', 'health', '💇', 'Fryzjer i uroda', 'Hair & beauty'],
  ['outings', 'fun', '🎟', 'Wyjścia (kino, koncerty)', 'Outings (cinema, gigs)'],
  ['hobby', 'fun', '🃏', 'Hobby', 'Hobbies'],
  ['games', 'fun', '🎮', 'Gry i aplikacje', 'Games & apps'],
  ['books', 'fun', '📚', 'Książki', 'Books'],
  ['sport', 'fun', '🏃', 'Sport', 'Sport'],
  ['clothes', 'shop', '👕', 'Ubrania i buty', 'Clothes & shoes'],
  ['electronics', 'shop', '💻', 'Elektronika', 'Electronics'],
  ['gifts', 'shop', '🎁', 'Prezenty', 'Gifts'],
  ['other', 'shop', '📦', 'Inne zakupy', 'Other shopping'],
  ['lodging', 'travel', '🛏', 'Noclegi', 'Lodging'],
  ['tickets', 'travel', '🎫', 'Bilety (samolot, pociąg)', 'Tickets (plane, train)'],
  ['trip', 'travel', '🧳', 'Wydatki na wyjeździe', 'Spending on trips'],
  ['subs', 'subs', '📺', 'Subskrypcje', 'Subscriptions'],
];
// Poza wydatkami (nie liczą się do sum wydatków/przychodów)
export const SPECIAL = [
  ['transfer', '🔁', 'Przelew własny / oszczędności', 'Own transfer / savings', '#64748b'],
  ['friends', '🤝', 'Rozliczenia ze znajomymi', 'Settling up with friends', '#94a3b8'],
];
export const IN = [
  ['salary', '💼', 'Wynagrodzenie', 'Salary', '#22c55e'], ['bonus', '⭐', 'Premia', 'Bonus', '#84cc16'], ['side', '🧰', 'Zlecenia / freelance', 'Side income', '#14b8a6'],
  ['refund', '↩️', 'Zwroty', 'Refunds', '#0ea5e9'], ['sale', '🏷', 'Sprzedaż (Vinted, OLX)', 'Sales', '#f5a524'], ['gift_in', '🎁', 'Prezenty', 'Gifts', '#ec4899'],
  ['interest', '📈', 'Odsetki i dywidendy', 'Interest & dividends', '#6366f1'], ['other_in', '📦', 'Inne', 'Other', '#94a3b8'],
];
// stare klucze z pierwszej wersji modułu
export const ALIAS = { cafes: 'restaurants', cooking: 'daily', alcohol: 'daily', food: 'daily', eat: 'restaurants', home: 'rent', bills: 'utilities', health: 'pharmacy', fun: 'outings', house: 'furnish', travel: 'trip', edu: 'other' };
export const canon = (k) => ALIAS[k] || k;
export const isSpecial = (key) => SPECIAL.some((x) => x[0] === canon(key));
// Wpływ z kategorią wydatku = zwrot (np. znajomy oddał za obiad): liczy się jako ujemny wydatek w tej kategorii
export const isPayback = (x) => x.type === 'in' && OUT.some((c) => c[0] === canon(x.cat));
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l');

// Odbiorcy: łączenie wariantów nazwy po pierwszym słowie („IKEA RETAIL”, „IKEA KRAKOW” → IKEA)
export const GENERIC = /^(sklep|restauracja|bar|pub|cafe|kawiarnia|apteka|stacja|przelew|platnosc|zakup|the|www|pizzeria|piekarnia|kebab|hotel|salon|studio|centrum|firma|pan|pani)$/;
export const payee = (x) => (x.note || '').split(' · ')[0].trim();
export const payKey = (name) => { const w = fold(name).replace(/[^a-z0-9& ]+/g, ' ').split(/\s+/).filter((s) => s.length > 1 && !/^\d+$/.test(s)); if (!w.length) return ''; return GENERIC.test(w[0]) && w[1] ? `${w[0]} ${w[1]}` : w[0]; };
// nazwa grupy = wspólny początek nazw (IKEA RETAIL + IKEA KRAKOW → IKEA)
export const commonName = (names) => { const ws = names.map((s) => s.replace(/\s+\d{2,}.*$/, '').split(/\s+/)); const out = []; for (let i = 0; i < ws[0].length; i++) { if (ws.every((w) => w[i] && fold(w[i]) === fold(ws[0][i]))) out.push(ws[0][i]); else break; } return (out.join(' ') || ws[0].slice(0, 2).join(' ')).slice(0, 40); };

// ---------- Wspólne liczenie ----------
const T = (lang) => (pl, en) => (lang === 'en' ? en : pl);
const r2 = (v) => Math.round(v * 100) / 100;
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((new Date(`${a}T12:00:00Z`) - new Date(`${b}T12:00:00Z`)) / 864e5);
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };
export const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
// rekord transakcji → postać do liczenia (kanoniczna kategoria, liczba)
export const normTx = (x) => ({ ...x, cat: canon(x.cat), amount: Number(x.amount) || 0 });
// do sum nie liczą się przelewy własne i rozliczenia ze znajomymi; zwrot od znajomego = ujemny wydatek
export const isReal = (x) => !isSpecial(x.cat);
export const netTx = (x) => (isPayback(x) ? { ...x, type: 'out', amount: -x.amount, payback: true } : x);
export function catName(type, key, lang = 'pl') {
  const t = T(lang); key = canon(key);
  const s = SPECIAL.find((x) => x[0] === key); if (s) return { name: t(s[2], s[3]), group: 'special', groupName: t('Poza wydatkami', 'Excluded from spending') };
  if (type === 'in' && !OUT.some((x) => x[0] === key)) { const c = IN.find((x) => x[0] === key) || IN[IN.length - 1]; return { name: t(c[2], c[3]), group: 'in', groupName: t('Przychody', 'Income') }; }
  const c = OUT.find((x) => x[0] === key) || OUT.find((x) => x[0] === 'other'); const g = GROUPS.find((x) => x[0] === c[1]) || GROUPS[5];
  return { name: t(c[3], c[4]), group: g[0], groupName: t(g[2], g[3]) };
}
export function payeeTotals(list, n = 6) {
  const merch = new Map();
  for (const x of list) { if (x.amount <= 0) continue; const name = payee(x) || x.cat; const k = payKey(name) || name; const e = merch.get(k) || { names: [], n: 0, v: 0, cat: x.cat }; e.names.push(name); e.n++; e.v += x.amount; merch.set(k, e); }
  return [...merch.values()].map((e) => ({ name: commonName(e.names), n: e.n, v: r2(e.v), cat: e.cat })).sort((a, b) => b.v - a.v).slice(0, n);
}

// Podsumowanie miesiąca (te same zasady co w przeglądzie Finansów). txs = rekordy tx (data), m = 'RRRR-MM'.
export function monthSummary(txs, m, { budgets = {}, lang = 'pl', today = null } = {}) {
  const all = txs.map(normTx).filter((x) => x.date);
  const inM = (k) => all.filter((x) => x.date.slice(0, 7) === k && isReal(x)).map(netTx);
  const cur = inM(m), prev = inM(shiftMonth(m, -1));
  const tot = (l, type) => r2(l.filter((x) => x.type === type).reduce((a, x) => a + x.amount, 0));
  const income = tot(cur, 'in'), spent = tot(cur, 'out'), prevSpent = tot(prev, 'out');
  const outs = cur.filter((x) => x.type === 'out');
  const groups = GROUPS.map((g) => {
    const list = outs.filter((x) => catName('out', x.cat, lang).group === g[0]);
    const cats = OUT.filter((c) => c[1] === g[0]).map((c) => { const l = list.filter((x) => x.cat === c[0]); return { cat: c[0], name: catName('out', c[0], lang).name, spent: r2(l.reduce((a, x) => a + x.amount, 0)), n: l.length }; }).filter((c) => c.n).sort((a, b) => b.spent - a.spent);
    return { group: g[0], name: T(lang)(g[2], g[3]), spent: r2(list.reduce((a, x) => a + x.amount, 0)), budget: Number(budgets[g[0]]) || null, cats };
  }).filter((g) => g.spent || g.budget).sort((a, b) => b.spent - a.spent);
  const bank = all.filter((x) => x.src === 'bank').map((x) => x.date).sort();
  return {
    month: m, income, spent, balance: r2(income - spent), prevSpent,
    changePct: prevSpent ? Math.round(((spent - prevSpent) / prevSpent) * 100) : null,
    groups, topPayees: payeeTotals(outs, 6),
    biggest: outs.filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5).map((x) => ({ id: x.id, date: x.date, amount: x.amount, payee: payee(x), category: catName('out', x.cat, lang).name })),
    count: cur.length, bankDataUntil: bank.length ? bank[bank.length - 1] : null, today,
  };
}

// ---------- Czy coś nie gra? ----------
// Zwraca listę podejrzanych pozycji z ostatnich `days` dni. ok = id-y oznaczone jako „w porządku”.
// subs = [{ name, amount, cycle, paused }] z modułu Subskrypcje.
const FEE = /\b(oplata|oplaty|prowizj\w*|odsetki karne|fee|commission|overdraft)\b/;
const CYCLE_DAYS = { w: 7, m: 31, q: 92, y: 366 };
export function findIssues(txs, { today, days = 60, subs = [], ok = [], lang = 'pl' } = {}) {
  const t = T(lang), okSet = new Set(ok), from = addDays(today, -days);
  const all = txs.map(normTx).filter((x) => x.date && x.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  const outs = all.filter((x) => x.type === 'out' && isReal(x) && x.amount > 0);
  const recent = outs.filter((x) => x.date >= from);
  const keyOf = (x) => payKey(payee(x)) || payee(x).toLowerCase();
  const out = [];
  const add = (type, x, why, extra = {}) => { const id = `${type}:${x.id || x.name}`; if (!okSet.has(id) && !out.some((o) => o.id === id)) out.push({ id, type, date: x.date || null, amount: x.amount ?? null, payee: x.id ? payee(x) : x.name, category: x.cat ? catName('out', x.cat, lang).name : null, txId: x.id || null, why, ...extra }); };
  // 1. podwójne obciążenie: ten sam odbiorca i ta sama kwota tego samego dnia (od 100 zł: do 3 dni), bez części podzielonej transakcji
  for (let i = 0; i < recent.length; i++) for (let j = i + 1; j < recent.length; j++) {
    const a = recent[i], b = recent[j]; if (dayDiff(b.date, a.date) > 3) break;
    if (a.amount < 15 || a.amount !== b.amount || keyOf(a) !== keyOf(b) || !keyOf(a)) continue;
    if (a.date !== b.date && a.amount < 100) continue;
    if ((a.split && a.split === b.split) || (a.orig && a.orig === b.orig)) continue;
    add('dup', b, t(`Ta sama kwota u tego samego odbiorcy ${a.date === b.date ? 'tego samego dnia' : dayDiff(b.date, a.date) === 1 ? 'dzień wcześniej' : `${dayDiff(b.date, a.date)} dni wcześniej`}. Podwójne obciążenie?`, `Same amount at the same payee ${a.date === b.date ? 'on the same day' : dayDiff(b.date, a.date) === 1 ? 'a day earlier' : `${dayDiff(b.date, a.date)} days earlier`}. Charged twice?`), { other: a.id });
  }
  // 2. opłaty i prowizje banku
  for (const x of recent) if (FEE.test(fold(x.note))) add('fee', x, t('Wygląda na opłatę albo prowizję banku.', 'Looks like a bank fee or commission.'));
  // 3. kwota dużo wyższa niż zwykle u odbiorcy albo w kategorii; 4. nowy odbiorca z dużą kwotą
  for (const x of recent) {
    if (['rent', 'transfer'].includes(x.cat)) continue;
    const before = outs.filter((y) => y.date < x.date);
    const same = before.filter((y) => keyOf(y) === keyOf(x));
    if (same.length >= 3) { const md = median(same.map((y) => y.amount)), mx = Math.max(...same.map((y) => y.amount)); if (x.amount >= 150 && x.amount >= md * 3 && x.amount > mx * 1.5) add('big', x, t(`Zwykle płacisz tu ok. ${Math.round(md)} zł, teraz ${Math.round(x.amount)} zł.`, `You usually pay about ${Math.round(md)} zł here, now ${Math.round(x.amount)} zł.`)); continue; }
    if (!same.length && keyOf(x) && x.amount >= 300) { add('new', x, t('Pierwsza płatność u tego odbiorcy i to spora kwota.', 'First payment to this payee, and a large one.')); continue; }
    const cat = before.filter((y) => y.cat === x.cat && y.date >= addDays(x.date, -180));
    if (cat.length >= 5) { const md = median(cat.map((y) => y.amount)); if (x.amount >= 300 && x.amount >= md * 3) add('big', x, t(`W tej kategorii zwykle wydajesz ok. ${Math.round(md)} zł naraz, tu ${Math.round(x.amount)} zł.`, `You usually spend about ${Math.round(md)} zł at once in this category, here ${Math.round(x.amount)} zł.`)); }
  }
  // 5. subskrypcja z listy bez płatności od dwóch okresów (zapomniana, przeniesiona albo płacona z innej karty?)
  for (const s of subs) {
    if (s.paused || !s.name) continue;
    const k = payKey(s.name), cd = CYCLE_DAYS[s.cycle || 'm'] || 31;
    const last = outs.filter((y) => keyOf(y) === k || fold(y.note).includes(fold(s.name))).pop();
    const lastBank = all.filter((x) => x.src === 'bank').pop()?.date || today;
    const gap = last ? dayDiff(lastBank, last.date) : null;
    if (last ? gap > cd * 2 + 5 : false) add('sub', { name: s.name, amount: s.amount, date: last.date }, t(`Na liście subskrypcji, ale ostatnia płatność ${gap} dni temu. Nadal jej używasz?`, `On your subscriptions list, but the last payment was ${gap} days ago. Still using it?`));
  }
  const order = { dup: 0, fee: 1, new: 2, big: 3, sub: 4 };
  return out.sort((a, b) => order[a.type] - order[b.type] || String(b.date).localeCompare(String(a.date)));
}
