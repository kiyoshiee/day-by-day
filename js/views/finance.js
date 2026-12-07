// Widok "Finanse": wydatki i przychody (ręcznie), kategorie, budżety, wykresy; podzakładka Inwestycje.
// Rekordy:  tx:<id>     -> { date, type: 'out'|'in', amount, cat, note }
//           asset:<id>  -> { name, kind, value, valueDate, note }       (pozycja inwestycyjna, aktualna wartość)
//           invop:<id>  -> { date, asset, amount, note }                 (wpłata > 0, wypłata < 0)
// Ustawienia: finCfg = { budgets: { cat: kwota }, investGoal: kwota miesięcznie }
import * as db from '../db.js';
import * as M from '../model.js';
import { barChart, lineChart, progressBar } from '../charts.js';
import { icon, openModal, closeModal, toast, pills, bindPills, emptyState } from '../ui.js';
import { today, addDays, esc, num, sum, fmtDate, cap, MONTHS, MONTHS_SHORT, dm } from '../util.js';
import { L, plural, isPL } from '../i18n.js';

// Kategorie: [klucz, emoji, PL, EN, kolor]
const OUT = [['food', '🛒', 'Spożywcze', 'Groceries', '#22c55e'], ['eat', '🍽', 'Restauracje i jedzenie na mieście', 'Eating out', '#f97316'], ['home', '🏠', 'Mieszkanie', 'Housing', '#6366f1'],
  ['bills', '💡', 'Rachunki i media', 'Bills & utilities', '#0ea5e9'], ['transport', '🚗', 'Transport', 'Transport', '#14b8a6'], ['health', '💊', 'Zdrowie', 'Health', '#ef4444'],
  ['fun', '🎉', 'Rozrywka', 'Entertainment', '#ec4899'], ['subs', '📺', 'Subskrypcje', 'Subscriptions', '#a855f7'], ['clothes', '👕', 'Ubrania', 'Clothes', '#f5a524'],
  ['house', '🛋', 'Dom i wyposażenie', 'Home & furniture', '#84cc16'], ['travel', '✈️', 'Podróże', 'Travel', '#06b6d4'], ['sport', '🏃', 'Sport i hobby', 'Sport & hobbies', '#10b981'],
  ['gifts', '🎁', 'Prezenty', 'Gifts', '#e11d48'], ['edu', '📚', 'Edukacja', 'Education', '#3b82f6'], ['other', '📦', 'Inne', 'Other', '#94a3b8']];
const IN = [['salary', '💼', 'Wynagrodzenie', 'Salary', '#22c55e'], ['bonus', '⭐', 'Premia', 'Bonus', '#84cc16'], ['side', '🧰', 'Dodatkowe zlecenia', 'Side income', '#14b8a6'],
  ['refund', '↩️', 'Zwroty', 'Refunds', '#0ea5e9'], ['sale', '🏷', 'Sprzedaż', 'Sales', '#f5a524'], ['gift_in', '🎁', 'Prezenty', 'Gifts', '#ec4899'], ['other_in', '📦', 'Inne', 'Other', '#94a3b8']];
const KINDS = () => ({ etf: 'ETF', stock: L('Akcje', 'Stocks'), bond: L('Obligacje', 'Bonds'), deposit: L('Lokata / konto oszcz.', 'Savings'), crypto: L('Krypto', 'Crypto'), ppk: L('IKE / IKZE / PPK', 'Retirement'), other: L('Inne', 'Other') });
const cats = (type) => (type === 'in' ? IN : OUT);
const catOf = (type, k) => cats(type).find((c) => c[0] === k) || cats(type)[cats(type).length - 1];
const catName = (type, k) => { const c = catOf(type, k); return L(c[2], c[3]); };
const money = (v, dec = 0) => `${Number(v || 0).toLocaleString(isPL() ? 'pl-PL' : 'en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec })} zł`;
const cfg = () => M.settings().finCfg || {};
const txs = () => db.list('tx').map((r) => ({ id: r.id, ...r.data, amount: Number(r.data.amount) || 0 })).filter((x) => x.date);
const monthKey = (d) => d.slice(0, 7);
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const monthLabel = (m) => `${cap(MONTHS[Number(m.slice(5)) - 1])} ${m.slice(0, 4)}`;

export function render(p) {
  const tab = p.tab === 'inwestycje' ? 'inwestycje' : p.tab === 'lista' ? 'lista' : 'przeglad';
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Pieniądze', 'Money')}</p><h1>${esc(M.pageTitle('finanse', L('Finanse', 'Finances')))}</h1></div>
    <div class="head-actions">${tab === 'inwestycje'
      ? `<button class="btn ghost" data-action="new-asset">${icon('plus', 18)} ${L('Pozycja', 'Holding')}</button><button class="btn" data-action="new-invop">${icon('plus', 18)} ${L('Wpłata', 'Contribution')}</button>`
      : `<button class="btn ghost" data-action="add-in">${icon('plus', 18)} ${L('Przychód', 'Income')}</button><button class="btn" data-action="add-out">${icon('plus', 18)} ${L('Wydatek', 'Expense')}</button>`}</div></header>
  <div class="seg block"><a href="#/finanse?tab=przeglad" class="${tab === 'przeglad' ? 'on' : ''}">${L('Przegląd', 'Overview')}</a><a href="#/finanse?tab=lista" class="${tab === 'lista' ? 'on' : ''}">${L('Transakcje', 'Transactions')}</a><a href="#/finanse?tab=inwestycje" class="${tab === 'inwestycje' ? 'on' : ''}">${L('Inwestycje', 'Investments')}</a></div>`;
  const fab = `<button class="fab fin-fab" data-action="${tab === 'inwestycje' ? 'new-invop' : 'add-out'}" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 22)}<span>${tab === 'inwestycje' ? L('Wpłata', 'Contribution') : L('Wydatek', 'Expense')}</span></button>`;
  return head + (tab === 'inwestycje' ? investTab() : tab === 'lista' ? listTab(p) : overviewTab(p)) + fab;
}

// ---------- Przegląd miesiąca ----------
function overviewTab(p) {
  const t = today();
  const m = /^\d{4}-\d{2}$/.test(p.m || '') ? p.m : t.slice(0, 7);
  const all = txs();
  if (!all.length) return `<div class="card">${emptyState(L('Zapisuj wydatki i przychody – tu zobaczysz, na co idą pieniądze, bilans miesiąca, budżety i trendy.', 'Log expenses and income – here you’ll see where the money goes, the monthly balance, budgets and trends.'), `<button class="btn" data-action="add-out">${icon('plus', 18)} ${L('Pierwszy wydatek', 'First expense')}</button>`)}</div>`;
  const cur = all.filter((x) => monthKey(x.date) === m), prev = all.filter((x) => monthKey(x.date) === shiftMonth(m, -1));
  const tot = (list, type) => sum(list.filter((x) => x.type === type).map((x) => x.amount));
  const inc = tot(cur, 'in'), out = tot(cur, 'out'), bal = inc - out, pOut = tot(prev, 'out');
  const rate = inc ? Math.round((bal / inc) * 100) : null;
  const daysIn = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
  const isCur = m === t.slice(0, 7), dayNow = isCur ? Number(t.slice(8)) : daysIn;
  const perDay = out / Math.max(1, dayNow), forecast = isCur ? perDay * daysIn : out;
  // kategorie wydatków z budżetami
  const budgets = cfg().budgets || {};
  const byCat = OUT.map((c) => ({ c, v: sum(cur.filter((x) => x.type === 'out' && x.cat === c[0]).map((x) => x.amount)), b: Number(budgets[c[0]]) || 0 })).filter((x) => x.v || x.b).sort((a, b) => b.v - a.v);
  const maxCat = Math.max(1, ...byCat.map((x) => Math.max(x.v, x.b)));
  // wydatki dzienne w miesiącu
  const days = [...Array(daysIn)].map((_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const daily = days.map((d) => (d > t ? 0 : Math.round(sum(cur.filter((x) => x.type === 'out' && x.date === d).map((x) => x.amount)))));
  // 12 miesięcy: przychody vs wydatki
  const ms = [...Array(12)].map((_, i) => shiftMonth(m, i - 11));
  const mIn = ms.map((k) => Math.round(tot(all.filter((x) => monthKey(x.date) === k), 'in'))), mOut = ms.map((k) => Math.round(tot(all.filter((x) => monthKey(x.date) === k), 'out')));
  const big = cur.filter((x) => x.type === 'out').sort((a, b) => b.amount - a.amount).slice(0, 5);
  const delta = pOut ? Math.round(((out - pOut) / pOut) * 100) : null;
  return `<div class="toolbar fin-month"><a class="icon-btn" href="#/finanse?tab=przeglad&m=${shiftMonth(m, -1)}">${icon('left')}</a><h2 class="month-title">${monthLabel(m)}</h2><a class="icon-btn${m >= t.slice(0, 7) ? ' disabled' : ''}" href="#/finanse?tab=przeglad&m=${shiftMonth(m, 1)}">${icon('right')}</a></div>
  <div class="grid-4 kpis">
    <div class="card kpi fin-in"><small>${L('Przychody', 'Income')}</small><strong>${money(inc)}</strong><span class="muted small">${cur.filter((x) => x.type === 'in').length} ${L('wpływów', 'entries')}</span></div>
    <div class="card kpi fin-out"><small>${L('Wydatki', 'Expenses')}</small><strong>${money(out)}</strong><span class="muted small">${delta === null ? '&nbsp;' : `<span class="${delta > 0 ? 'late' : 'ok-txt'}">${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span> ${L('vs poprzedni miesiąc', 'vs last month')}`}</span></div>
    <div class="card kpi"><small>${L('Bilans', 'Balance')}</small><strong class="${bal < 0 ? 'neg' : 'pos'}">${bal < 0 ? '−' : '+'}${money(Math.abs(bal))}</strong><span class="muted small">${rate === null ? '&nbsp;' : L(`oszczędzasz ${rate}% przychodów`, `saving ${rate}% of income`)}</span></div>
    <div class="card kpi"><small>${isCur ? L('Prognoza wydatków', 'Spending forecast') : L('Średnio dziennie', 'Per day')}</small><strong>${money(isCur ? forecast : perDay)}</strong><span class="muted small">${isCur ? L(`${money(perDay)} dziennie`, `${money(perDay)} a day`) : '&nbsp;'}</span></div>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><div class="row-between"><h3>${L('Na co idą pieniądze', 'Where the money goes')}</h3><button class="link-btn small" data-action="budgets">${L('Budżety', 'Budgets')}</button></div>
      ${byCat.length ? `<ul class="fin-cats">${byCat.map(({ c, v, b }) => `<li style="--c:${c[4]}"><span class="fc-ic">${c[1]}</span><span class="fc-main"><span class="row-between"><b>${esc(L(c[2], c[3]))}</b><span class="fc-v">${money(v)}${b ? ` <small class="muted">/ ${money(b)}</small>` : ''}</span></span>
        <span class="fc-bar"><span style="width:${Math.round((v / maxCat) * 100)}%"></span>${b ? `<i style="left:${Math.min(100, Math.round((b / maxCat) * 100))}%"></i>` : ''}</span>${b && v > b ? `<small class="late">${L(`ponad budżet o ${money(v - b)}`, `${money(v - b)} over budget`)}</small>` : ''}</span></li>`).join('')}</ul>` : `<p class="muted small">${L('Brak wydatków w tym miesiącu.', 'No expenses this month.')}</p>`}
    </section>
    <div class="stack">
      <section class="card"><h3>${L('Wydatki dzień po dniu', 'Spending day by day')}</h3>${barChart({ values: daily, labels: days.map((d) => String(Number(d.slice(8)))), color: '#ef4444', fmt: (v) => (v ? Math.round(v) : ''), height: 150, labelEvery: 5, tips: daily.map((v, i) => `${dm(days[i])}: ${money(v)}`) })}</section>
      <section class="card"><h3>${L('Największe wydatki', 'Biggest expenses')}</h3>${big.length ? `<ul class="fin-list">${big.map(txRow).join('')}</ul>` : `<p class="muted small">–</p>`}</section>
    </div>
  </div>
  <section class="card"><div class="row-between"><h3>${L('Ostatnie 12 miesięcy', 'Last 12 months')}</h3><span class="legend"><i style="--c:#22c55e"></i>${L('przychody', 'income')} <i style="--c:#ef4444"></i>${L('wydatki', 'expenses')}</span></div>
    ${lineChart({ series: [{ values: mIn, color: '#22c55e', area: true }, { values: mOut, color: '#ef4444', area: true }], labels: ms.map((k) => MONTHS_SHORT[Number(k.slice(5)) - 1]), height: 180, showDots: true, labelEvery: 1, yFmt: (v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : v), tips: ms.map((k, i) => `${monthLabel(k)}: +${money(mIn[i])} / −${money(mOut[i])}`) })}
  </section>`;
}

const txRow = (x) => { const c = catOf(x.type, x.cat); return `<li><button data-action="edit-tx" data-id="${x.id}"><span class="fl-ic" style="--c:${c[4]}">${c[1]}</span><span class="fl-main"><b>${esc(x.note || L(c[2], c[3]))}</b><small class="muted">${esc(L(c[2], c[3]))} · ${fmtDate(x.date, false)}</small></span><b class="fl-amt ${x.type}">${x.type === 'in' ? '+' : '−'}${money(x.amount, 2)}</b></button></li>`; };

// ---------- Lista transakcji ----------
function listTab(p) {
  const q = (p.q || '').trim().toLowerCase(), ty = p.ty || '', c = p.c || '';
  const all = txs().sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  const list = all.filter((x) => (!ty || x.type === ty) && (!c || x.cat === c) && (!q || (x.note || '').toLowerCase().includes(q) || catName(x.type, x.cat).toLowerCase().includes(q)));
  const groups = [];
  for (const x of list) { const k = monthKey(x.date); const g = groups[groups.length - 1]; if (g && g.k === k) g.list.push(x); else groups.push({ k, list: [x] }); }
  const href = (o) => '#/finanse?' + new URLSearchParams(Object.entries({ tab: 'lista', ty, c, q: p.q, ...o }).filter(([, v]) => v)).toString();
  const usedCats = [...new Set(all.filter((x) => !ty || x.type === ty).map((x) => `${x.type}:${x.cat}`))];
  return `<div class="filter-bar"><div class="chips"><a class="chip${!ty ? ' on' : ''}" href="${href({ ty: '', c: '' })}">${L('Wszystko', 'All')}</a><a class="chip${ty === 'out' ? ' on' : ''}" href="${href({ ty: 'out', c: '' })}">${L('Wydatki', 'Expenses')}</a><a class="chip${ty === 'in' ? ' on' : ''}" href="${href({ ty: 'in', c: '' })}">${L('Przychody', 'Income')}</a></div>
    <input class="search" type="search" placeholder="${L('Szukaj w opisach…', 'Search notes…')}" value="${esc(p.q || '')}" data-action="search"></div>
  ${usedCats.length > 1 ? `<div class="chips cat-chips">${usedCats.map((k) => { const [t, cc] = k.split(':'); const cat = catOf(t, cc); return `<a class="chip sm${c === cc ? ' on' : ''}" href="${href({ c: c === cc ? '' : cc })}">${cat[1]} ${esc(L(cat[2], cat[3]))}</a>`; }).join('')}</div>` : ''}
  ${groups.length ? groups.map((g, i) => { const o = sum(g.list.filter((x) => x.type === 'out').map((x) => x.amount)), n = sum(g.list.filter((x) => x.type === 'in').map((x) => x.amount)); return `<details class="month-group"${i < 2 || q || c ? ' open' : ''}><summary><b>${monthLabel(g.k)}</b><span class="muted small">${n ? `<span class="ok-txt">+${money(n)}</span> · ` : ''}<span class="late">−${money(o)}</span></span></summary><ul class="fin-list">${g.list.map(txRow).join('')}</ul></details>`; }).join('')
    : `<div class="card">${emptyState(all.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Jeszcze nic tu nie ma – dodaj pierwszy wydatek albo przychód.', 'Nothing here yet – add your first expense or income.'))}</div>`}`;
}

// ---------- Inwestycje ----------
function investTab() {
  const assets = db.list('asset').map((r) => ({ id: r.id, ...r.data, value: Number(r.data.value) || 0 }));
  const ops = db.list('invop').map((r) => ({ id: r.id, ...r.data, amount: Number(r.data.amount) || 0 })).sort((a, b) => b.date.localeCompare(a.date));
  if (!assets.length) return `<div class="card">${emptyState(L('Dodaj pozycje (np. ETF na świat, obligacje, lokata), wpisuj wpłaty i co jakiś czas aktualną wartość – zobaczysz zysk, podział portfela i postęp planu.', 'Add holdings (e.g. world ETF, bonds, savings), log contributions and update the value now and then – you’ll see profit, allocation and plan progress.'), `<button class="btn" data-action="new-asset">${icon('plus', 18)} ${L('Pierwsza pozycja', 'First holding')}</button>`)}</div>`;
  const invested = (id) => sum(ops.filter((o) => o.asset === id).map((o) => o.amount));
  const rows = assets.map((a) => ({ ...a, inv: invested(a.id) })).map((a) => ({ ...a, gain: a.value - a.inv })).sort((a, b) => b.value - a.value);
  const totV = sum(rows.map((a) => a.value)), totI = sum(rows.map((a) => a.inv)), gain = totV - totI;
  const t = today(), m = t.slice(0, 7), goal = Number(cfg().investGoal) || 0;
  const thisMonth = sum(ops.filter((o) => o.date.startsWith(m) && o.amount > 0).map((o) => o.amount));
  const ms = [...Array(12)].map((_, i) => shiftMonth(m, i - 11)), mC = ms.map((k) => Math.round(sum(ops.filter((o) => o.date.startsWith(k)).map((o) => o.amount))));
  const COLORS = ['#6366f1', '#22c55e', '#f5a524', '#0ea5e9', '#ec4899', '#14b8a6', '#a855f7', '#ef4444'];
  return `<div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Wartość portfela', 'Portfolio value')}</small><strong>${money(totV)}</strong><span class="muted small">${rows.length} ${plural(rows.length, 'pozycja', 'pozycje', 'pozycji', ['holding', 'holdings'])}</span></div>
    <div class="card kpi"><small>${L('Wpłacone', 'Contributed')}</small><strong>${money(totI)}</strong><span class="muted small">&nbsp;</span></div>
    <div class="card kpi"><small>${L('Zysk / strata', 'Gain / loss')}</small><strong class="${gain < 0 ? 'neg' : 'pos'}">${gain < 0 ? '−' : '+'}${money(Math.abs(gain))}</strong><span class="muted small">${totI ? `${gain < 0 ? '' : '+'}${(Math.round((gain / totI) * 1000) / 10).toLocaleString()}%` : '&nbsp;'}</span></div>
    <div class="card kpi"><small>${L('Ten miesiąc', 'This month')}</small><strong>${money(thisMonth)}</strong>${goal ? progressBar(Math.min(1, thisMonth / goal), '#22c55e') : ''}<span class="muted small">${goal ? L(`plan: ${money(goal)} miesięcznie`, `plan: ${money(goal)} a month`) : `<button class="link-btn" data-action="invest-goal">${L('ustaw plan miesięczny', 'set a monthly plan')}</button>`}</span></div>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><div class="row-between"><h3>${L('Podział portfela', 'Allocation')}</h3>${goal ? `<button class="link-btn small" data-action="invest-goal">${L('Plan', 'Plan')}</button>` : ''}</div>
      <div class="alloc-bar">${rows.map((a, i) => `<span style="width:${totV ? (a.value / totV) * 100 : 0}%;background:${COLORS[i % COLORS.length]}" title="${esc(a.name)}"></span>`).join('')}</div>
      <ul class="fin-assets">${rows.map((a, i) => `<li><button data-action="edit-asset" data-id="${a.id}"><i style="background:${COLORS[i % COLORS.length]}"></i><span class="fl-main"><b>${esc(a.name)}</b><small class="muted">${esc(KINDS()[a.kind] || '')}${a.valueDate ? ` · ${L('wycena', 'valued')} ${fmtDate(a.valueDate, false)}` : ''}</small></span>
        <span class="fa-num"><b>${money(a.value)}</b><small class="${a.gain < 0 ? 'neg' : 'pos'}">${a.gain < 0 ? '−' : '+'}${money(Math.abs(a.gain))}${a.inv ? ` (${(Math.round((a.gain / a.inv) * 1000) / 10).toLocaleString()}%)` : ''}</small></span><span class="fa-pct">${totV ? Math.round((a.value / totV) * 100) : 0}%</span></button></li>`).join('')}</ul>
      <p class="muted small">${L('Kliknij pozycję, żeby zaktualizować jej wartość.', 'Click a holding to update its value.')}</p></section>
    <div class="stack">
      <section class="card"><h3>${L('Wpłaty miesięcznie', 'Monthly contributions')}</h3>${barChart({ values: mC, labels: ms.map((k) => MONTHS_SHORT[Number(k.slice(5)) - 1]), color: '#6366f1', fmt: (v) => (v ? (v >= 1000 ? `${Math.round(v / 100) / 10}k` : v) : ''), height: 150, highlightLast: true, tips: ms.map((k, i) => `${monthLabel(k)}: ${money(mC[i])}`) })}</section>
      <section class="card"><h3>${L('Ostatnie operacje', 'Recent operations')}</h3>${ops.length ? `<ul class="fin-list">${ops.slice(0, 8).map((o) => `<li><button data-action="edit-invop" data-id="${o.id}"><span class="fl-ic" style="--c:#6366f1">${o.amount >= 0 ? '⬆' : '⬇'}</span><span class="fl-main"><b>${esc(assets.find((a) => a.id === o.asset)?.name || '–')}</b><small class="muted">${fmtDate(o.date, false)}${o.note ? ` · ${esc(o.note)}` : ''}</small></span><b class="fl-amt ${o.amount >= 0 ? 'in' : 'out'}">${o.amount >= 0 ? '+' : '−'}${money(Math.abs(o.amount), 2)}</b></button></li>`).join('')}</ul>` : `<p class="muted small">${L('Brak wpłat.', 'No contributions yet.')}</p>`}</section>
    </div>
  </div>`;
}

// ---------- Formularze ----------
export function txForm(x = {}, ctx) {
  let type = x.type || 'out';
  const catPills = (t, v) => `<div class="pills fin-catpills"><input type="hidden" name="cat" value="${esc(v || '')}">${cats(t).map((c) => `<button type="button" class="pill${v === c[0] ? ' on' : ''}" data-pill="cat" data-value="${c[0]}">${c[1]} ${esc(L(c[2], c[3]))}</button>`).join('')}</div>`;
  openModal(`<h2>${x.id ? L('Transakcja', 'Transaction') : type === 'in' ? L('Nowy przychód', 'New income') : L('Nowy wydatek', 'New expense')}</h2><form class="form">
    ${pills('type', { out: L('Wydatek', 'Expense'), in: L('Przychód', 'Income') }, type, { toggleable: false })}
    <div class="row2"><label>${L('Kwota (zł)', 'Amount (zł)')}<input name="amount" inputmode="decimal" value="${x.amount ? String(x.amount).replace('.', isPL() ? ',' : '.') : ''}" placeholder="${L('np. 42,50', 'e.g. 42.50')}" required autofocus></label>
    <label>${L('Data', 'Date')}<input type="date" name="date" value="${x.date || today()}" required></label></div>
    <label>${L('Kategoria', 'Category')}</label><div data-cats>${catPills(type, x.cat || (type === 'in' ? 'salary' : ''))}</div>
    <label>${L('Opis', 'Note')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. Biedronka, czynsz, kino', 'e.g. supermarket, rent, cinema')}"></label>
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      m.addEventListener('click', (e) => { const b = e.target.closest('[data-pill="type"]'); if (!b || b.dataset.value === type) return; type = b.dataset.value; m.querySelector('[data-cats]').innerHTML = catPills(type, type === 'in' ? 'salary' : ''); m.querySelector('h2').textContent = type === 'in' ? L('Nowy przychód', 'New income') : L('Nowy wydatek', 'New expense'); });
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target.elements, amount = num(f.amount.value);
        if (!(amount > 0)) { toast(L('Podaj kwotę większą od zera', 'Enter an amount above zero')); return; }
        await db.save('tx', { ...x, id: undefined, type, amount, date: f.date.value, cat: f.cat.value || (type === 'in' ? 'other_in' : 'other'), note: f.note.value.trim(), created: x.created || Date.now() }, x.id || null);
        closeModal(); ctx.rerender(); toast(L('Zapisano', 'Saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć tę transakcję?', 'Delete this transaction?'))) return; await db.remove(x.id); closeModal(); ctx.rerender(); toast(L('Usunięto', 'Deleted')); });
    },
  });
}

function budgetsModal(ctx) {
  const b = cfg().budgets || {};
  openModal(`<h2>${L('Budżety miesięczne', 'Monthly budgets')}</h2><form class="form fin-budgets">
    <p class="muted small">${L('Ile chcesz najwyżej wydawać miesięcznie w danej kategorii. Puste = bez budżetu.', 'The most you want to spend per month in each category. Empty = no budget.')}</p>
    ${OUT.map((c) => `<label class="fb-row"><span>${c[1]} ${esc(L(c[2], c[3]))}</span><input name="${c[0]}" inputmode="decimal" value="${b[c[0]] || ''}" placeholder="–"></label>`).join('')}
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const budgets = Object.fromEntries(OUT.map((c) => [c[0], num(e.target.elements[c[0]].value) || 0]).filter(([, v]) => v > 0));
        await db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), budgets } }); closeModal(); ctx.rerender(); toast(L('Zapisano budżety', 'Budgets saved'));
      };
    },
  });
}

function assetForm(a = {}, ctx) {
  openModal(`<h2>${a.id ? esc(a.name) : L('Nowa pozycja', 'New holding')}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(a.name || '')}" required placeholder="${L('np. ETF MSCI World, obligacje EDO', 'e.g. MSCI World ETF, bonds')}"></label>
    <label>${L('Rodzaj', 'Type')}</label>${pills('kind', KINDS(), a.kind || 'etf', { toggleable: false })}
    <div class="row2"><label>${L('Aktualna wartość (zł)', 'Current value (zł)')}<input name="value" inputmode="decimal" value="${a.value ?? ''}" placeholder="0"></label>
    <label>${L('Stan na dzień', 'As of')}<input type="date" name="valueDate" value="${a.valueDate || today()}"></label></div>
    ${a.id ? '' : `<label>${L('Ile już wpłacone (zł, opcjonalnie)', 'Already contributed (zł, optional)')}<input name="start" inputmode="decimal" placeholder="0"></label>`}
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(a.note || '')}"></label>
    <div class="form-actions">${a.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target.elements;
        const rec = await db.save('asset', { name: f.name.value.trim(), kind: f.kind.value, value: num(f.value.value) || 0, valueDate: f.valueDate.value || today(), note: f.note.value.trim() }, a.id || null);
        const start = num(f.start?.value);
        if (!a.id && start > 0) await db.save('invop', { date: f.valueDate.value || today(), asset: rec.id, amount: start, note: L('stan początkowy', 'starting balance') });
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć pozycję razem z jej wpłatami?', 'Delete this holding with its contributions?'))) return; for (const o of db.list('invop').filter((o) => o.data.asset === a.id)) await db.remove(o.id); await db.remove(a.id); closeModal(); ctx.rerender(); });
    },
  });
}

function invopForm(o = {}, ctx) {
  const assets = db.list('asset').sort((x, y) => x.data.name.localeCompare(y.data.name));
  if (!assets.length) { toast(L('Najpierw dodaj pozycję (np. ETF).', 'Add a holding first (e.g. an ETF).')); assetForm({}, ctx); return; }
  openModal(`<h2>${o.id ? L('Operacja', 'Operation') : L('Wpłata', 'Contribution')}</h2><form class="form">
    <label>${L('Pozycja', 'Holding')}<select name="asset">${assets.map((a) => `<option value="${a.id}"${o.asset === a.id ? ' selected' : ''}>${esc(a.data.name)}</option>`).join('')}</select></label>
    ${pills('dir', { in: L('Wpłata', 'Contribution'), out: L('Wypłata', 'Withdrawal') }, (o.amount ?? 1) < 0 ? 'out' : 'in', { toggleable: false })}
    <div class="row2"><label>${L('Kwota (zł)', 'Amount (zł)')}<input name="amount" inputmode="decimal" value="${o.amount ? Math.abs(o.amount) : ''}" required></label>
    <label>${L('Data', 'Date')}<input type="date" name="date" value="${o.date || today()}" required></label></div>
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(o.note || '')}"></label>
    <div class="form-actions">${o.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault(); const f = e.target.elements, v = num(f.amount.value);
        if (!(v > 0)) { toast(L('Podaj kwotę', 'Enter an amount')); return; }
        await db.save('invop', { date: f.date.value, asset: f.asset.value, amount: f.dir.value === 'out' ? -v : v, note: f.note.value.trim() }, o.id || null);
        closeModal(); ctx.rerender(); toast(L('Zapisano', 'Saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { await db.remove(o.id); closeModal(); ctx.rerender(); });
    },
  });
}

export function mount(el, p, ctx) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    const a = t.dataset.action;
    if (a === 'add-out') txForm({ type: 'out' }, ctx);
    else if (a === 'add-in') txForm({ type: 'in' }, ctx);
    else if (a === 'edit-tx') { const r = db.get(t.dataset.id); txForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'budgets') budgetsModal(ctx);
    else if (a === 'new-asset') assetForm({}, ctx);
    else if (a === 'edit-asset') { const r = db.get(t.dataset.id); assetForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'new-invop') invopForm({}, ctx);
    else if (a === 'edit-invop') { const r = db.get(t.dataset.id); invopForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'invest-goal') {
      const v = prompt(L('Ile chcesz inwestować miesięcznie (zł)? Puste = bez planu.', 'How much do you want to invest monthly (zł)? Empty = no plan.'), cfg().investGoal || '');
      if (v !== null) db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), investGoal: num(v) || 0 } }).then(() => ctx.rerender());
    }
  });
  const s = el.querySelector('[data-action="search"]');
  const go = () => ctx.go('finanse', { tab: 'lista', ty: p.ty, c: p.c, q: s.value.trim() });
  s?.addEventListener('change', go); s?.addEventListener('search', go);
}
