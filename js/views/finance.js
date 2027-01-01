// Widok "Finanse": wydatki i przychody, kategorie w grupach, budżety, wykresy; import z banku (CSV) i ze zdjęcia paragonu
// trafia do „Oczekujących”, gdzie zatwierdzasz kategorie; podzakładka Inwestycje.
// Rekordy:  tx:<id>     -> { date, type: 'out'|'in', amount, cat, note, h?, src?, rcpt? }
//           txp:<hash>  -> { date, type, amount, desc, cat (propozycja), by: 'rule'|'auto'|'', src: 'bank'|'receipt', h, covered? }
//           asset:<id>  -> { name, kind, value, valueDate, note }       (pozycja inwestycyjna, aktualna wartość)
//           invop:<id>  -> { date, asset, amount, note }                 (wpłata > 0, wypłata < 0)
// Ustawienia: finCfg = { budgets: { grupa: kwota }, investGoal, rules: { klucz: kategoria }, rejected: [hash] }
import * as db from '../db.js';
import * as M from '../model.js';
import { barChart, lineChart, progressBar } from '../charts.js';
import { icon, ico, openModal, closeModal, toast, savedToast, deletedToast, pills, bindPills, emptyState, todayBtn } from '../ui.js';
import { today, esc, itemTitle, num, sum, fmtNum, fmtDate, fmtDow, cap, pad, MONTHS, MONTHS_SHORT, DOW_SHORT, dm } from '../util.js';
import { L, plural, isPL } from '../i18n.js';
import { GROUPS, OUT, catInfo, catSelect, fcIcon, syncCatPick, isSpecial, isPayback, forcedCat, canon } from '../fincats.js';
import { markImported, importBadge } from '../imports.js';
import * as FI from '../finimport.js';
import { subsCard, bindSubs } from '../subs.js';
import { payee, payKey, commonName, findIssues } from '../finlogic.js';
import { subs as subList } from '../subs.js';
import { shortName } from '../stats.js';

const KINDS = () => ({ etf: 'ETF', stock: L('Akcje', 'Stocks'), bond: L('Obligacje', 'Bonds'), deposit: L('Lokata / konto oszcz.', 'Savings'), crypto: L('Krypto', 'Crypto'), ppk: L('IKE / IKZE / PPK', 'Retirement'), other: L('Inne', 'Other') });
const money = (v, dec = 0) => `${Number(v || 0).toLocaleString(isPL() ? 'pl-PL' : 'en-GB', { minimumFractionDigits: dec, maximumFractionDigits: dec })} zł`;
const cfg = () => M.settings().finCfg || {};
const txs = () => db.list('tx').map((r) => ({ id: r.id, ...r.data, cat: canon(r.data.cat), amount: Number(r.data.amount) || 0 })).filter((x) => x.date);
// do sum wydatków/przychodów nie liczą się przelewy własne i rozliczenia ze znajomymi
const real = (x) => !isSpecial(x.cat);
// zwrot od znajomego z kategorią wydatku = ujemny wydatek w tej kategorii (obiad 100, znajomy oddał 50 → wydane 50)
const net = (x) => (isPayback(x) ? { ...x, type: 'out', amount: -x.amount, payback: true } : x);
const monthKey = (d) => d.slice(0, 7);
const shiftMonth = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(y, mo - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
const partPct = (v, tot) => { const p = tot ? (v / tot) * 100 : 0; return p > 0 && p < 1 ? L('poniżej 1% całości', 'under 1% of total') : L(`${Math.round(p)}% całości`, `${Math.round(p)}% of total`); };
const monthLabel = (m) => `${cap(MONTHS[Number(m.slice(5)) - 1])} ${m.slice(0, 4)}`;

// Znacznik „Ostatni import” przy przycisku „Z banku” + do którego dnia są dane z banku
function bankBadge() {
  const ds = [...db.list('tx'), ...db.list('txp')].filter((r) => r.data.src === 'bank').map((r) => r.data.date).sort();
  if (!ds.length && !M.settings().imports?.bank) return '';
  const last = ds[ds.length - 1];
  if (!M.settings().imports?.bank) return `<span class="imp-badge">${L('Dane z banku do', 'Bank data until')} ${fmtDate(last, false)}</span>`;
  return importBadge('bank', true).replace('</span>', last ? ` · ${L('dane do', 'data until')} ${fmtDate(last, false)}</span>` : '</span>');
}
export function render(p) {
  const tab = ['inwestycje', 'lista', 'oczekujace', 'rok'].includes(p.tab) ? p.tab : 'przeglad';
  const pend = db.list('txp').length;
  const head = `<header class="page-head"><div><p class="eyebrow">${L('Pieniądze', 'Money')}</p><h1>${esc(M.pageTitle('finanse', L('Finanse', 'Finances')))}</h1></div>
    <div class="head-actions">${tab === 'inwestycje'
      ? `<button class="btn ghost" data-action="new-asset">${icon('plus', 18)} ${L('Pozycja', 'Holding')}</button><button class="btn fin-hd-add" data-action="new-invop">${icon('plus', 18)} ${L('Wpłata', 'Contribution')}</button>`
      : `${bankBadge()}<button class="btn ghost" data-action="import-bank">${icon('upload', 18)} ${L('Z banku', 'From bank')}</button><button class="btn ghost" data-action="import-receipt">${icon('camera', 18)} ${L('Paragon', 'Receipt')}</button><button class="btn ghost fin-hd-add" data-action="add-in">${icon('plus', 18)} ${L('Przychód', 'Income')}</button><button class="btn fin-hd-add" data-action="add-out">${icon('plus', 18)} ${L('Wydatek', 'Expense')}</button>`}</div></header>
  <div class="seg block"><a href="#/finanse?tab=przeglad" class="${tab === 'przeglad' ? 'on' : ''}">${L('Przegląd', 'Overview')}</a><a href="#/finanse?tab=rok" class="${tab === 'rok' ? 'on' : ''}">${L('Rok', 'Year')}</a><a href="#/finanse?tab=lista" class="${tab === 'lista' ? 'on' : ''}">${L('Transakcje', 'Transactions')}</a><a href="#/finanse?tab=oczekujace" class="${tab === 'oczekujace' ? 'on' : ''}">${L('Oczekujące', 'Pending')}${pend ? ` <span class="seg-n">${pend}</span>` : ''}</a><a href="#/finanse?tab=inwestycje" class="${tab === 'inwestycje' ? 'on' : ''}">${L('Inwestycje', 'Investments')}</a></div>`;
  const fab = tab === 'oczekujace' ? '' : `<button class="fab fin-fab" data-action="${tab === 'inwestycje' ? 'new-invop' : 'add-out'}" aria-label="${L('Dodaj', 'Add')}">${icon('plus', 22)}<span>${tab === 'inwestycje' ? L('Wpłata', 'Contribution') : L('Wydatek', 'Expense')}</span></button>`;
  const body = tab === 'inwestycje' ? investTab() : tab === 'lista' ? listTab(p) : tab === 'oczekujace' ? pendingTab(p) : tab === 'rok' ? yearTab(p) : overviewTab(p);
  return head + (pend && tab !== 'oczekujace' ? `<a class="fin-pend-banner" href="#/finanse?tab=oczekujace">${icon('alert', 16)} ${L(`${pend} ${plural(pend, 'pozycja czeka', 'pozycje czekają', 'pozycji czeka')} na zatwierdzenie`, `${pend} ${pend === 1 ? 'item is' : 'items are'} waiting for review`)} →</a>` : '') + body + fab;
}

// Wykres kołowy (pierścień) z podziałem wydatków; items: [{ v, c, label, emoji }]
function ringChart(items, total, key, withLegend = true) {
  if (items.length > 6) { const rest = items.slice(5); items = [...items.slice(0, 5), { v: rest.reduce((a, x) => a + x.v, 0), c: 'var(--muted-2)', label: L(`Pozostałe (${rest.length})`, `Other (${rest.length})`), emoji: ico('more') }]; }
  const R = 54, C = 2 * Math.PI * R, sum0 = items.reduce((a, x) => a + x.v, 0) || 1; let off = 0;
  const segs = items.map((x, i) => { const len = (x.v / sum0) * C, gap = items.length > 1 ? Math.min(2, len / 3) : 0; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${x.c}" stroke-width="20" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}" data-ri="${i}"><title>${esc(x.label)}: ${money(x.v)} (${Math.round((x.v / sum0) * 100)}%)</title></circle>`; off += len; return s; }).join('');
  const legend = items.map((x, i) => `<li data-ri="${i}"><i style="--c:${x.c}"></i><span class="rl-n"><span>${x.emoji} ${esc(x.label)}</span><small class="muted">${money(x.v)}</small></span><b>${Math.round((x.v / sum0) * 100)}%</b></li>`).join('');
  return `<div class="ring-wrap${withLegend ? '' : ' solo'}" data-ring="${key}"><svg viewBox="0 0 140 140" class="ring"><g transform="rotate(-90 70 70)"><circle r="${R}" cx="70" cy="70" fill="none" stroke="var(--track)" stroke-width="20"/>${segs}</g><text x="70" y="66" text-anchor="middle" class="ring-v">${money(total)}</text><text x="70" y="84" text-anchor="middle" class="ring-s">${L('wydatki', 'spent')}</text></svg>${withLegend ? `<ul class="ring-legend">${legend}</ul>` : ''}</div>`;
}
// Odbiorcy: łączenie wariantów nazwy po pierwszym słowie („IKEA RETAIL”, „IKEA KRAKOW” → IKEA)
// nazwa grupy = wspólny początek nazw (IKEA RETAIL + IKEA KRAKOW → IKEA)
function topPayees(list, n = 6) {
  const merch = new Map();
  for (const x of list) { if (x.amount <= 0) continue; const name = payee(x) || catInfo('out', x.cat).name; const k = payKey(name) || name; const e = merch.get(k) || { names: [], n: 0, v: 0, emoji: catInfo('out', x.cat).emoji }; e.names.push(name); e.n++; e.v += x.amount; merch.set(k, e); }
  return [...merch.values()].map((e) => ({ ...e, name: shortName(commonName(e.names)).name || commonName(e.names) })).sort((a, b) => b.v - a.v).slice(0, n);
}
// ---------- Zestawienie roczne ----------
function yearTab(p) {
  const t = today(), all = txs().map(net);
  const years = [...new Set(all.map((x) => x.date.slice(0, 4)))].sort();
  const y = /^\d{4}$/.test(p.y || '') ? p.y : t.slice(0, 4);
  const nav = `<div class="toolbar fin-month"><a class="icon-btn${years.length && y <= years[0] ? ' disabled' : ''}" href="#/finanse?tab=rok&y=${Number(y) - 1}" aria-label="${L('Poprzedni rok', 'Previous year')}">${icon('left')}</a><h2 class="month-title">${y}</h2><a class="icon-btn${y >= t.slice(0, 4) ? ' disabled' : ''}" href="#/finanse?tab=rok&y=${Number(y) + 1}" aria-label="${L('Następny rok', 'Next year')}">${icon('right')}</a>${todayBtn('#/finanse?tab=rok', y === today().slice(0, 4))}<a class="btn ghost sm yr-link" href="#/migawki?tab=podsumowanie&y=${y}">${L(`Twój ${y}`, `Your ${y}`)}</a></div>`;
  const yr = all.filter((x) => x.date.startsWith(y) && real(x));
  if (!yr.length) return `${nav}<div class="card">${emptyState(L('Brak transakcji w tym roku.', 'No transactions this year.'))}</div>`;
  const outs = yr.filter((x) => x.type === 'out'), ins = yr.filter((x) => x.type === 'in');
  const out = sum(outs.map((x) => x.amount)), inc = sum(ins.map((x) => x.amount)), bal = inc - out;
  const rate = inc ? Math.round((bal / inc) * 100) : null;
  const months = [...Array(12)].map((_, i) => `${y}-${String(i + 1).padStart(2, '0')}`);
  const mOut = months.map((k) => Math.round(sum(outs.filter((x) => monthKey(x.date) === k).map((x) => x.amount))));
  const mIn = months.map((k) => Math.round(sum(ins.filter((x) => monthKey(x.date) === k).map((x) => x.amount))));
  const active = months.filter((k, i) => k <= t.slice(0, 7) && (mOut[i] || mIn[i]));
  const nAct = Math.max(1, active.length), avgOut = out / nAct;
  const idx = months.map((k, i) => i).filter((i) => mOut[i] > 0);
  const hi = idx.length ? idx.reduce((a, i) => (mOut[i] > mOut[a] ? i : a), idx[0]) : -1;
  // najtańszy tylko spośród zamkniętych miesięcy (bieżący jeszcze trwa)
  const idxC = idx.filter((i) => months[i] !== t.slice(0, 7)), lo = idxC.length ? idxC.reduce((a, i) => (mOut[i] < mOut[a] ? i : a), idxC[0]) : -1;
  // grupy i kategorie w roku
  const gs = GROUPS.map((g) => { const l = outs.filter((x) => catInfo('out', x.cat).group === g[0]); return { g, v: Math.max(0, sum(l.map((x) => x.amount))), cats: OUT.filter((c) => c[1] === g[0]).map((c) => ({ c, v: sum(l.filter((x) => x.cat === c[0]).map((x) => x.amount)) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v) }; }).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const ring = ringChart(gs.map(({ g, v }) => ({ v, c: g[4], label: L(g[2], g[3]), emoji: fcIcon(g[0]) })), out, 'y', false);
  const cats = gs.flatMap(({ g, cats: cs }) => cs.map((x) => ({ ...x, g }))).sort((a, b) => b.v - a.v).slice(0, 8);
  const maxC = Math.max(1, ...cats.map((x) => x.v));
  const payees = topPayees(outs, 8);
  const big = outs.filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5);
  const prevY = all.filter((x) => x.date.startsWith(String(Number(y) - 1)) && real(x) && x.type === 'out' && (y !== t.slice(0, 4) || x.date.slice(5) <= t.slice(5))), pOut = sum(prevY.map((x) => x.amount));
  const dY = pOut ? Math.round(((out - pOut) / pOut) * 100) : null;
  const MS = MONTHS_SHORT.map((s) => cap(s));
  return `${nav}
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Przychody', 'Income')}</small><strong>${money(inc)}</strong><span class="muted small">${L(`średnio ${money(inc / nAct)} / mies.`, `avg ${money(inc / nAct)} / mo`)}</span></div>
    <div class="card kpi"><small>${L('Wydatki', 'Expenses')}</small><strong>${money(out)}</strong><span class="muted small">${dY === null ? L(`średnio ${money(avgOut)} / mies.`, `avg ${money(avgOut)} / mo`) : `<span class="${dY > 0 ? 'late' : 'ok-txt'}">${dY > 0 ? '▲' : '▼'} ${Math.abs(dY)}%</span> ${y === t.slice(0, 4) ? L(`vs ten sam okres ${Number(y) - 1}`, `vs same period in ${Number(y) - 1}`) : `vs ${Number(y) - 1}`}`}</span></div>
    <div class="card kpi"><small>${L('Zaoszczędzone', 'Saved')}</small><strong class="${bal < 0 ? 'neg' : 'pos'}">${bal < 0 ? '−' : '+'}${money(Math.abs(bal))}</strong><span class="muted small">${rate === null || rate < 0 ? '&nbsp;' : L(`${rate}% przychodów`, `${rate}% of income`)}</span></div>
    <div class="card kpi"><small>${L('Najdroższy miesiąc', 'Most expensive month')}</small><strong class="kpi-sm">${hi >= 0 ? `${MS[hi]} <span class="muted">${money(mOut[hi])}</span>` : '–'}</strong><span class="muted small">${lo >= 0 && lo !== hi ? L(`najtańszy: ${MS[lo]} ${money(mOut[lo])}`, `cheapest: ${MS[lo]} ${money(mOut[lo])}`) : '&nbsp;'}</span></div>
  </div>
  <section class="card"><div class="row-between"><h3>${L('Miesiąc po miesiącu', 'Month by month')}</h3><span class="legend"><i style="--c:#22c55e"></i>${L('przychody', 'income')} <i style="--c:#ef4444"></i>${L('wydatki', 'expenses')}</span></div>
    <div class="yr-bars">${months.map((k, i) => { const mx = Math.max(1, ...mOut, ...mIn); return `<div class="yb-col${k === t.slice(0, 7) ? ' cur' : ''}" data-tip="${esc(`${monthLabel(k)}\n${L('Przychody', 'Income')}: ${money(mIn[i])}\n${L('Wydatki', 'Expenses')}: ${money(mOut[i])}`)}"><div class="yb-pair"><i class="in" style="height:${Math.round((mIn[i] / mx) * 100)}%"></i><i class="out" style="height:${Math.round((mOut[i] / mx) * 100)}%"></i></div><small>${MS[i]}</small></div>`; }).join('')}</div>
  </section>
  <div class="grid-2 fin-grid">
    <section class="card"><h3>${L('Na co poszło w tym roku', 'Where it went this year')}</h3>${gs.length ? `${ring}
      <ul class="yr-groups">${gs.map(({ g, v }) => `<li><span class="yg-n"><i style="--c:${g[4]}"></i>${esc(L(g[2], g[3]))} <small class="muted">${Math.round((v / Math.max(1, out)) * 100)}%</small></span><b>${money(v)}</b><small class="muted">${money(v / nAct)} / ${L('mies.', 'mo')}</small></li>`).join('')}</ul>` : `<p class="muted small">${L('Brak wydatków w tym roku.', 'No expenses this year.')}</p>`}</section>
    <section class="card"><h3>${L('Największe kategorie', 'Top categories')}</h3>
      ${cats.length ? `<ul class="fc-sub yr-cats">${cats.map(({ c, g, v }) => `<li><span>${fcIcon(c[0])} ${esc(L(c[3], c[4]))}</span><span class="fc-subbar"><span style="width:${Math.round((v / maxC) * 100)}%;background:${g[4]}"></span></span><b>${money(v)}</b></li>`).join('')}</ul>` : `<p class="muted small">–</p>`}</section>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><h3>${L('Gdzie płacisz najwięcej', 'Where you pay the most')}</h3>${payees.length ? `<ul class="fin-rank">${payees.map((e) => `<li><span class="fr-ic">${e.emoji}</span><span class="fr-n">${esc(e.name)}<small class="muted">${e.n}× ${L('w roku', 'this year')}</small></span><b>${money(e.v)}</b></li>`).join('')}</ul>` : `<p class="muted small">–</p>`}</section>
    <section class="card"><h3>${L('Największe pojedyncze wydatki', 'Biggest single expenses')}</h3>${big.length ? `<ul class="fin-list">${big.map((x) => txRow(x, true)).join('')}</ul>` : `<p class="muted small">–</p>`}</section>
  </div>`;
}

// ---------- Przegląd miesiąca ----------
function overviewTab(p) {
  const t = today();
  const m = /^\d{4}-\d{2}$/.test(p.m || '') ? p.m : t.slice(0, 7);
  const all = txs().map(net);
  if (!all.length) return `<div class="card">${emptyState(L('Dodaj wydatek albo wczytaj historię z banku. Zobaczysz, na co idą pieniądze, jak wypada miesiąc i czy mieścisz się w budżecie.', 'Add an expense or load your bank history. You’ll see where your money goes, how the month looks and whether you’re within budget.'), `<button class="btn ghost" data-action="import-bank">${icon('upload', 18)} ${L('Import z banku', 'Bank import')}</button><button class="btn" data-action="add-out">${icon('plus', 18)} ${L('Pierwszy wydatek', 'First expense')}</button>`)}</div>${subsCard()}`;
  const cur = all.filter((x) => monthKey(x.date) === m && real(x));
  const tot = (list, type) => sum(list.filter((x) => x.type === type).map((x) => x.amount));
  const inc = tot(cur, 'in'), out = tot(cur, 'out'), bal = inc - out;
  const rate = inc ? Math.round((bal / inc) * 100) : null;
  const daysIn = new Date(Number(m.slice(0, 4)), Number(m.slice(5)), 0).getDate();
  const isCur = m === t.slice(0, 7), dayNow = isCur ? Number(t.slice(8)) : daysIn;
  const perDay = out / Math.max(1, dayNow), forecast = isCur ? perDay * daysIn : out;
  // grupy wydatków (z budżetami), po kliknięciu – kategorie w grupie
  const budgets = cfg().budgets || {};
  const outs = cur.filter((x) => x.type === 'out');
  const groups = GROUPS.map((g) => {
    const list = outs.filter((x) => catInfo('out', x.cat).group === g[0]);
    const cats = OUT.filter((c) => c[1] === g[0]).map((c) => ({ c, v: sum(list.filter((x) => x.cat === c[0]).map((x) => x.amount)) })).filter((x) => x.v).sort((a, b) => b.v - a.v);
    return { g, v: sum(list.map((x) => x.amount)), b: Number(budgets[g[0]]) || 0, cats };
  }).filter((x) => x.v || x.b).sort((a, b) => b.v - a.v);
  const maxG = Math.max(1, ...groups.map((x) => Math.max(x.v, x.b)));
  const days = [...Array(daysIn)].map((_, i) => `${m}-${String(i + 1).padStart(2, '0')}`);
  const daily = days.map((d) => (d > t ? 0 : Math.max(0, Math.round(sum(outs.filter((x) => x.date === d).map((x) => x.amount))))));
  const ms = [...Array(12)].map((_, i) => shiftMonth(m, i - 11));
  const mIn = ms.map((k) => Math.round(tot(all.filter((x) => monthKey(x.date) === k && real(x)), 'in'))), mOut = ms.map((k) => Math.round(tot(all.filter((x) => monthKey(x.date) === k && real(x)), 'out')));
  const cut0 = mIn.findIndex((v, i) => v || mOut[i]), cut = cut0 < 0 ? 0 : Math.min(cut0, 9), ms2 = ms.slice(cut), mIn2 = mIn.slice(cut), mOut2 = mOut.slice(cut);
  const big = outs.filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 5);
  // --- tempo: suma wydatków narastająco w tym i poprzednim miesiącu ---
  const pm = shiftMonth(m, -1), pDays = new Date(Number(pm.slice(0, 4)), Number(pm.slice(5)), 0).getDate();
  const prevOuts = all.filter((x) => monthKey(x.date) === pm && real(x) && x.type === 'out');
  let acc = 0, accP = 0;
  const cum = days.map((d) => (d > t ? null : Math.round((acc += sum(outs.filter((x) => x.date === d).map((x) => x.amount))))));
  const cumP = days.map((_, i) => (i < pDays ? Math.round((accP += sum(prevOuts.filter((x) => Number(x.date.slice(8)) === i + 1).map((x) => x.amount)))) : null));
  const todayIdx = isCur ? dayNow - 1 : daysIn - 1, paceDiff = (cum[todayIdx] ?? 0) - (cumP[Math.min(todayIdx, pDays - 1)] ?? 0);
  // --- 6 miesięcy według grup (słupki skumulowane) ---
  const m6 = [...Array(6)].map((_, i) => shiftMonth(m, i - 5));
  const stack = m6.map((k) => { const l = all.filter((x) => monthKey(x.date) === k && real(x) && x.type === 'out'); return { k, parts: GROUPS.map((g) => ({ g, v: Math.max(0, sum(l.filter((x) => catInfo('out', x.cat).group === g[0]).map((x) => x.amount))) })).filter((x) => x.v > 0) }; });
  const maxStack = Math.max(1, ...stack.map((s) => sum(s.parts.map((p) => p.v))));
  // --- gdzie płacisz najwięcej: odbiorcy łączeni po pierwszym słowie („IKEA RETAIL”, „IKEA KRAKOW” → IKEA) ---
  const topMerch = topPayees(outs);
  // --- zmiany w kategoriach względem poprzedniego miesiąca ---
  const catSum = (list) => { const o = {}; for (const x of list) o[x.cat] = (o[x.cat] || 0) + x.amount; return o; };
  // bieżący miesiąc porównujemy z tymi samymi dniami poprzedniego
  const pDay = isCur ? Math.min(dayNow, pDays) : pDays, prevSame = prevOuts.filter((x) => Number(x.date.slice(8)) <= pDay);
  const vs = isCur && pDay < pDays ? `vs ${pDay > 1 ? '1–' : ''}${fmtDate(`${pm}-${pad(pDay)}`, false)}` : L('vs poprzedni miesiąc', 'vs last month');
  const cNow = catSum(outs), cPrev = catSum(isCur && !outs.length ? [] : prevSame);
  const changes = [...new Set([...Object.keys(cNow), ...Object.keys(cPrev)])].map((k) => ({ k, now: cNow[k] || 0, prev: cPrev[k] || 0, d: (cNow[k] || 0) - (cPrev[k] || 0) })).filter((x) => Math.abs(x.d) >= 20).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 5);
  // --- dni tygodnia: średnie wydatki w danym dniu tygodnia z 3 ostatnich miesięcy ---
  const m3 = [m, shiftMonth(m, -1), shiftMonth(m, -2)], wd = [0, 0, 0, 0, 0, 0, 0], wdN = [0, 0, 0, 0, 0, 0, 0];
  for (const k of m3) { const dIn = new Date(Number(k.slice(0, 4)), Number(k.slice(5)), 0).getDate(); for (let i = 1; i <= dIn; i++) { const d = `${k}-${String(i).padStart(2, '0')}`; if (d > t) break; const w = (new Date(Number(k.slice(0, 4)), Number(k.slice(5)) - 1, i).getDay() + 6) % 7; wdN[w]++; } }
  for (const x of all) if (m3.includes(monthKey(x.date)) && x.type === 'out' && real(x) && x.date <= t) { const [y, mo, dd] = x.date.split('-').map(Number); wd[(new Date(y, mo - 1, dd).getDay() + 6) % 7] += x.amount; }
  const wdAvg = wd.map((v, i) => (wdN[i] ? Math.round(v / wdN[i]) : 0)), wdTop = wdAvg.indexOf(Math.max(...wdAvg));
  const pOut = sum(prevSame.map((x) => x.amount)), delta = pOut > 0 && (!isCur || outs.length) ? Math.round(((out - pOut) / pOut) * 100) : null;
  return `<div class="toolbar fin-month"><a class="icon-btn" href="#/finanse?tab=przeglad&m=${shiftMonth(m, -1)}" aria-label="${L('Poprzedni miesiąc', 'Previous month')}">${icon('left')}</a><h2 class="month-title">${monthLabel(m)}</h2><a class="icon-btn${m >= t.slice(0, 7) ? ' disabled' : ''}" href="#/finanse?tab=przeglad&m=${shiftMonth(m, 1)}" aria-label="${L('Następny miesiąc', 'Next month')}">${icon('right')}</a>${todayBtn('#/finanse?tab=przeglad', m === today().slice(0, 7))}</div>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Przychody', 'Income')}</small><strong>${money(inc)}</strong><span class="muted small">${(() => { const n = cur.filter((x) => x.type === 'in').length; return L(`${n} ${plural(n, 'wpływ', 'wpływy', 'wpływów')}`, `${n} ${n === 1 ? 'entry' : 'entries'}`); })()}</span></div>
    <div class="card kpi"><small>${L('Wydatki', 'Expenses')}</small><strong>${money(out)}</strong><span class="muted small">${delta === null ? '&nbsp;' : `<span class="${delta > 0 ? 'late' : 'ok-txt'}">${delta > 0 ? '▲' : '▼'} ${Math.abs(delta)}%</span> ${vs}`}</span></div>
    <div class="card kpi"><small>${L('Bilans', 'Balance')}</small><strong class="${bal < 0 ? 'neg' : 'pos'}">${bal < 0 ? '−' : '+'}${money(Math.abs(bal))}</strong><span class="muted small">${rate === null || rate < 0 ? '&nbsp;' : L(`oszczędzasz ${rate}% przychodów`, `saving ${rate}% of income`)}</span></div>
    <div class="card kpi"><small>${isCur ? L('Prognoza wydatków', 'Spending forecast') : L('Średnio dziennie', 'Daily average')}</small><strong>${money(isCur ? forecast : perDay)}</strong><span class="muted small">${isCur ? L(`${money(perDay)} dziennie`, `${money(perDay)} a day`) : '&nbsp;'}</span></div>
  </div>
  ${isCur ? issuesCard() : ''}
  <div class="grid-2 fin-grid">
    <section class="card"><div class="row-between"><h3>${L('Na co idą pieniądze', 'Where the money goes')}</h3><button class="link-btn small" data-action="budgets">${L('Budżety', 'Budgets')}</button></div>
    ${groups.some((x) => x.v > 0) ? (() => {
      const gs = groups.filter((x) => x.v > 0);
      const byGroup = gs.map(({ g, v }) => ({ v, c: g[4], label: L(g[2], g[3]), emoji: fcIcon(g[0]) }));
      const byCat = gs.flatMap(({ g, cats }) => cats.filter((x) => x.v > 0).map(({ c, v }, i) => ({ v, c: `color-mix(in srgb, ${g[4]} ${Math.max(35, 100 - i * 22)}%, var(--card))`, label: L(c[3], c[4]), emoji: fcIcon(c[0]) }))).sort((a, b) => b.v - a.v);
      const tot = gs.reduce((a, x) => a + x.v, 0);
      return `<div class="ring-card"><div class="pills sm ring-tabs"><button class="pill on" data-ringtab="g">${L('Grupy', 'Groups')}</button><button class="pill" data-ringtab="c">${L('Kategorie', 'Categories')}</button></div>${ringChart(byGroup, tot, 'g', false)}${ringChart(byCat, tot, 'c').replace('class="ring-wrap"', 'class="ring-wrap" hidden')}`;
    })() : '<div class="ring-card">'}
      ${groups.length ? `<ul class="fin-cats" data-ring="g">${groups.map(({ g, v, b, cats }) => `<li style="--c:${g[4]}"><details><summary><span class="fc-ic">${fcIcon(g[0])}</span><span class="fc-main"><span class="row-between"><b>${esc(L(g[2], g[3]))}</b><span class="fc-v">${v > 0 && out > 0 ? `<small class="muted">${Math.round((v / out) * 100)}%</small> ` : ''}${money(v)}${b ? ` <small class="muted">/ ${money(b)}</small>` : ''}</span></span>
        <span class="fc-bar"><span style="width:${Math.round((v / maxG) * 100)}%"></span>${b ? `<i style="left:${Math.min(100, Math.round((b / maxG) * 100))}%"></i>` : ''}</span>${b && v > b ? `<small class="late">${L(`ponad budżet o ${money(v - b)}`, `${money(v - b)} over budget`)}</small>` : ''}</span></summary>
        ${cats.length ? `<ul class="fc-sub">${cats.map(({ c, v: cv }) => `<li><span>${fcIcon(c[0])} ${esc(L(c[3], c[4]))}</span><span class="fc-subbar"><span style="width:${Math.round((cv / Math.max(1, v)) * 100)}%"></span></span><b>${money(cv)}</b></li>`).join('')}</ul>` : ''}</details></li>`).join('')}</ul>` : `<p class="muted small">${L('Brak wydatków w tym miesiącu.', 'No expenses this month.')}</p>`}</div>
    </section>
    <div class="stack">
      <section class="card"><h3>${L('Wydatki dzień po dniu', 'Spending day by day')}</h3>${barChart({ values: daily, labels: days.map((d) => String(Number(d.slice(8)))), color: '#ef4444', fmt: (v) => (v ? Math.round(v) : ''), height: 150, labelEvery: 5, tips: daily.map((v, i) => `${dm(days[i])}: ${money(v)}`) })}</section>
      <section class="card" data-tops><div class="row-between"><h3>${L('Gdzie płacisz najwięcej', 'Where you pay the most')}</h3><div class="pills sm"><button class="pill on" data-top="m" aria-pressed="true">${L('Miejsca', 'Places')}</button><button class="pill" data-top="t" aria-pressed="false">${L('Transakcje', 'Transactions')}</button></div></div>
        <div data-top-list="m">${topMerch.length ? `<ul class="fin-rank">${topMerch.map((e) => `<li><span class="fr-ic">${e.emoji}</span><span class="fr-n">${esc(e.name)}<small class="muted">${e.n}× ${L('w tym miesiącu', 'this month')}</small></span><b>${money(e.v)}</b></li>`).join('')}</ul>` : `<p class="muted small">–</p>`}</div><div data-top-list="t" hidden>${big.length ? `<ul class="fin-list">${big.map((x) => txRow(x, true)).join('')}</ul>` : '<p class="muted small">–</p>'}</div></section>
    </div>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><div class="row-between"><h3>${L('Tempo wydatków', 'Spending pace')}</h3><span class="legend"><i style="--c:#ef4444"></i>${L('ten miesiąc', 'this month')} <i style="--c:#94a3b8"></i>${L('poprzedni', 'last month')}</span></div>
      ${lineChart({ series: [{ values: cum, color: '#ef4444', area: true }, { values: cumP, color: '#94a3b8', dash: true }], labels: days.map((d) => String(Number(d.slice(8)))), height: 160, labelEvery: 5, yFmt: (v) => (v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : v), tips: days.map((d, i) => `${dm(d)}: ${money(cum[i] ?? 0)} · ${L('poprz.', 'prev.')} ${money(cumP[i] ?? 0)}`) })}
      <p class="muted small fin-note">${cum[todayIdx] == null || (isCur && !outs.length) ? '' : paceDiff > 0 ? L(`Do tego dnia wydatki są o <b class="late">${money(paceDiff)} wyższe</b> niż w poprzednim miesiącu.`, `By this day you spent <b class="late">${money(paceDiff)} more</b> than last month.`) : L(`Do tego dnia wydatki są o <b class="ok-txt">${money(-paceDiff)} niższe</b> niż w poprzednim miesiącu.`, `By this day you spent <b class="ok-txt">${money(-paceDiff)} less</b> than last month.`)}</p></section>
    <section class="card"><h3>${L('Ostatnie 6 miesięcy według grup', 'Last 6 months by group')}</h3>
      <div class="stack-bars">${stack.map((s) => { const tot = sum(s.parts.map((p) => p.v)); return `<div class="sb-col${s.k === m ? ' cur' : ''}" data-tip="${esc([`${monthLabel(s.k)}: ${money(tot)}`, ...[...s.parts].sort((a, b) => b.v - a.v).map((p) => `${L(p.g[2], p.g[3])}: ${money(p.v)}`)].join('\n'))}"><span class="sb-v">${tot ? (tot >= 1000 ? `${fmtNum(tot / 1000, 1)}k` : Math.round(tot)) : ''}</span><div class="sb-bar" style="--h:${(tot / maxStack).toFixed(3)}">${s.parts.map((p) => `<i style="flex:${p.v};background:${p.g[4]}" data-tip="${esc(`${L(p.g[2], p.g[3])}: ${money(p.v)}\n${partPct(p.v, tot)} · ${monthLabel(s.k)}`)}"></i>`).join('')}</div><small>${MONTHS_SHORT[Number(s.k.slice(5)) - 1]}</small></div>`; }).join('')}</div>
      <div class="legend sb-legend">${GROUPS.filter((g) => stack.some((s) => s.parts.some((p) => p.g === g))).map((g) => `<span><i style="--c:${g[4]}"></i>${esc(L(g[2], g[3]))}</span>`).join('')}</div></section>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><h3>${L('Co się zmieniło', 'What changed')} ${vs}</h3>${changes.length ? `<ul class="fin-rank">${changes.map((x) => { const c = catInfo('out', x.k); return `<li><span class="fr-ic">${c.emoji}</span><span class="fr-n">${esc(c.name)}<small class="muted">${money(x.prev)} → ${money(x.now)}</small></span><b class="${x.d > 0 ? 'late' : 'ok-txt'}">${x.d > 0 ? '▲ +' : '▼ −'}${money(Math.abs(x.d))}</b></li>`; }).join('')}</ul>` : `<p class="muted small">${L('Bez dużych zmian.', 'No big changes.')}</p>`}</section>
    <section class="card"><h3>${L('Dni tygodnia', 'Days of the week')}</h3><p class="muted small fin-sub">${L('średnie wydatki z 3 miesięcy', 'average spending, last 3 months')}</p>${barChart({ values: wdAvg, labels: L(DOW_SHORT, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']), color: '#f97316', fmt: (v) => (v ? Math.round(v) : ''), height: 120, labelEvery: 1, tips: wdAvg.map((v, i) => `${L(DOW_SHORT, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])[i]}: ${money(v)}`) })}
        ${Math.max(...wdAvg) > 0 ? `<p class="muted small fin-note">${L(`Najwięcej wydajesz <b>${L(['w poniedziałki', 'we wtorki', 'w środy', 'w czwartki', 'w piątki', 'w soboty', 'w niedziele'][wdTop], ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][wdTop])}</b> – średnio ${money(wdAvg[wdTop])} dziennie w ostatnich 3 miesiącach.`, `You spend the most on <b>${L(['poniedziałki', 'wtorki', 'środy', 'czwartki', 'piątki', 'soboty', 'niedziele'][wdTop], ['Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays', 'Sundays'][wdTop])}</b> – ${money(wdAvg[wdTop])} a day on average over the last 3 months.`)}</p>` : ''}</section>
  </div>
  <section class="card"><div class="row-between"><h3>${L('Przychody i wydatki', 'Income and expenses')}</h3><span class="legend"><i style="--c:#22c55e"></i>${L('przychody', 'income')} <i style="--c:#ef4444"></i>${L('wydatki', 'expenses')}</span></div>
    ${lineChart({ series: [{ values: mIn2, color: '#22c55e', area: true }, { values: mOut2, color: '#ef4444', area: true }], labels: ms2.map((k) => MONTHS_SHORT[Number(k.slice(5)) - 1]), height: 180, showDots: true, labelEvery: 1, yFmt: (v) => (v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : v), tips: ms2.map((k, i) => `${monthLabel(k)}: +${money(mIn2[i])} / −${money(mOut2[i])}`) })}
  </section>
  ${subsCard()}`;
}

const txRow = (x, withDate = false) => {
  const c = catInfo(x.type, x.cat), sn = shortName(x.note, !!x.src);
  return `<li><button data-action="edit-tx" data-id="${x.id}" title="${esc(x.note || c.name)}"><span class="fl-ic" style="--c:${c.color}">${c.emoji}</span><span class="fl-main"><b>${esc(sn.name || c.name)}</b><small class="muted">${esc(c.name)}${isPayback(x) ? ` · ${ico('undo')} ${L('zwrot', 'paid back')}` : ''}${withDate ? ` · ${fmtDate(x.date, false)}` : ''}${sn.rest ? ` · ${esc(sn.rest)}` : ''}</small></span><b class="fl-amt ${c.special ? 'sp' : x.type}">${x.type === 'in' ? '+' : '−'}${money(x.amount, 2)}</b></button></li>`;
};
// Miesiąc: pasek podziału wydatków na grupy + dni z sumą dnia
function monthBody(g) {
  const outs = g.list.filter(real).map(net).filter((x) => x.type === 'out');
  const tot = sum(outs.map((x) => x.amount));
  const byG = GROUPS.map((gr) => ({ g: gr, v: sum(outs.filter((x) => catInfo('out', x.cat).group === gr[0]).map((x) => x.amount)) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
  const bar = tot > 0 && byG.length ? `<div class="fl-split"><div class="fl-bar">${byG.map((x) => `<i style="flex:${x.v};background:${x.g[4]}" data-tip="${esc(`${L(x.g[2], x.g[3])}: ${money(x.v)}\n${partPct(x.v, tot)}`)}"></i>`).join('')}</div>
    <div class="fl-legend">${byG.slice(0, 4).map((x) => `<span><i style="background:${x.g[4]}"></i>${fcIcon(x.g[0])} ${esc(L(x.g[2], x.g[3]))} <b>${Math.round((x.v / tot) * 100)}%</b></span>`).join('')}</div></div>` : '';
  const days = []; for (const x of g.list) { const d = days[days.length - 1]; if (d && d.d === x.date) d.list.push(x); else days.push({ d: x.date, list: [x] }); }
  return `${bar}<ul class="fin-list">${days.map((d) => { const o = sum(d.list.filter(real).map(net).filter((x) => x.type === 'out').map((x) => x.amount)); return `<li class="fl-day"><span>${cap(fmtDow(d.d))}, ${Number(d.d.slice(8))} ${MONTHS_SHORT[Number(d.d.slice(5, 7)) - 1]}</span>${o > 0 && d.list.length > 1 ? `<span class="fl-dsum">−${money(o, o % 1 ? 2 : 0)}</span>` : ''}</li>${d.list.map((x) => txRow(x)).join('')}`; }).join('')}</ul>`;
}

// ---------- Lista transakcji ----------
function listTab(p) {
  const q = (p.q || '').trim().toLowerCase(), ty = p.ty || '', c = p.c || '', cs = c ? c.split(',') : []; // kilka kategorii naraz: c=a,b
  const all = txs().sort((a, b) => b.date.localeCompare(a.date) || (b.created || 0) - (a.created || 0));
  const list = all.filter((x) => (!ty || x.type === ty) && (!cs.length || cs.includes(x.cat)) && (!q || (x.note || '').toLowerCase().includes(q) || catInfo(x.type, x.cat).name.toLowerCase().includes(q)));
  const groups = [];
  for (const x of list) { const k = monthKey(x.date); const g = groups[groups.length - 1]; if (g && g.k === k) g.list.push(x); else groups.push({ k, list: [x] }); }
  const href = (o) => '#/finanse?' + new URLSearchParams(Object.entries({ tab: 'lista', ty, c, q: p.q, ...o }).filter(([, v]) => v)).toString();
  const catN = {}; for (const x of all) catN[x.cat] = (catN[x.cat] || 0) + 1;
  const usedCats = [...new Map(all.filter((x) => !ty || x.type === ty).map((x) => [x.cat, `${isPayback(x) ? 'out' : x.type}:${x.cat}`])).values()].sort((a, b) => catN[b.split(':')[1]] - catN[a.split(':')[1]]); // najczęstsze najpierw; jedna kategoria = jeden chip (zwrot od znajomego nie dubluje „Restauracji”)
  return `<div class="filter-bar"><div class="chips"><a class="chip${!ty ? ' on' : ''}" href="${href({ ty: '', c: '' })}">${L('Wszystko', 'All')}</a><a class="chip${ty === 'out' ? ' on' : ''}" href="${href({ ty: 'out', c: '' })}">${L('Wydatki', 'Expenses')}</a><a class="chip${ty === 'in' ? ' on' : ''}" href="${href({ ty: 'in', c: '' })}">${L('Przychody', 'Income')}</a></div>
    <input class="search" type="search" placeholder="${L('Szukaj w opisach…', 'Search descriptions…')}" aria-label="${L('Szukaj w opisach', 'Search descriptions')}" value="${esc(p.q || '')}" data-action="search"></div>
  ${usedCats.length > 1 ? `<div class="cat-panel"><span class="cat-lbl">${L('Kategorie', 'Categories')}</span><div class="chips cat-chips">${usedCats.map((k) => { const [t, cc] = k.split(':'); const ci = catInfo(t, cc); const on = cs.includes(cc), nx = on ? cs.filter((y) => y !== cc) : [...cs, cc]; return `<a class="chip sm${on ? ' on' : ''}" href="${href({ c: nx.join(',') })}">${ci.emoji} ${esc(ci.name)}</a>`; }).join('')}${cs.length ? `<a class="cat-clear" href="${href({ c: '' })}">✕ ${L('Wyczyść', 'Clear')}${cs.length > 1 ? ` (${cs.length})` : ''}</a>` : ''}</div></div>` : ''}
  ${groups.length ? groups.map((g, i) => { const r = g.list.filter(real).map(net), o = sum(r.filter((x) => x.type === 'out').map((x) => x.amount)), n = sum(r.filter((x) => x.type === 'in').map((x) => x.amount)); return `<details class="month-group"${i === 0 || q || c ? ' open' : ''}><summary><b>${monthLabel(g.k)}</b><small class="muted fl-n">${g.list.length}</small><span class="muted small">${n ? `<span class="ok-txt">+${money(n)}</span>` : ""}${n && o > 0 ? " · " : ""}${o > 0 ? `<span class="late">−${money(o)}</span>` : ""}</span></summary>${monthBody(g)}</details>`; }).join('')
    : `<div class="card">${emptyState(all.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Na razie pusto. Dodaj pierwszy wydatek albo wczytaj historię z banku.', 'Nothing here yet. Add your first expense or load your bank history.'))}</div>`}`;
}

// ---------- Oczekujące: propozycje z importów do zatwierdzenia ----------
function pendingTab(p) {
  const f = p.f || '';
  const all = db.list('txp').map((r) => ({ id: r.id, ...r.data })).sort((a, b) => b.date.localeCompare(a.date));
  if (!all.length) return `<div class="card">${emptyState(L('Nic nie czeka. Wczytaj plik CSV z banku albo zrób zdjęcie paragonu, a pozycje pojawią się tu z podpowiedzianą kategorią.', 'Nothing waiting. Load a CSV from your bank or take a photo of a receipt, and the items will show up here with a suggested category.'), `<button class="btn ghost" data-action="import-receipt">${icon('camera', 18)} ${L('Paragon', 'Receipt')}</button><button class="btn" data-action="import-bank">${icon('upload', 18)} ${L('Import z banku', 'Bank import')}</button>`)}</div>`;
  const list = all.filter((x) => (f === 'none' ? !x.cat : f === 'sug' ? x.cat : f === 'cov' ? x.covered : true));
  const n = { none: all.filter((x) => !x.cat).length, sug: all.filter((x) => x.cat).length, cov: all.filter((x) => x.covered).length };
  const chip = (k, l, c) => `<a class="chip sm${f === k ? ' on' : ''}" href="#/finanse?tab=oczekujace${k ? `&f=${k}` : ''}">${l} <b>${c}</b></a>`;
  return `<div class="pend-head card">
      <p class="muted small">${L('Sprawdź propozycje: zmień kategorię, gdzie trzeba, zaznacz pozycje i zatwierdź. Bez kategorii nie da się zatwierdzić.', 'Check the suggestions: change categories where needed, select items and approve. Items without a category can’t be approved.')}</p>
      <div class="chips">${chip('', L('Wszystkie', 'All'), all.length)}${chip('sug', L('Z propozycją', 'Suggested'), n.sug)}${chip('none', L('Bez kategorii', 'No category'), n.none)}${n.cov ? chip('cov', L('Już z paragonu', 'Covered by a receipt'), n.cov) : ''}</div>
      <div class="pend-bulk"><label class="inline"><input type="checkbox" data-pall> ${L('Zaznacz wszystkie', 'Select all')}</label><span class="muted small" data-pcount>0</span>
        ${catSelect('out', '', 'data-pbulkcat class="pend-sel"')}<button class="btn ghost sm" data-paction="setcat">${L('Ustaw kategorię', 'Set category')}</button>
        <button class="btn ghost sm danger" data-paction="reject">${L('Odrzuć', 'Reject')}</button><button class="btn sm" data-paction="approve">${icon('check', 16)} ${L('Zatwierdź', 'Approve')}</button></div>
    </div>
    <ul class="pend-list">${list.map((x) => `<li class="pend-row${x.covered ? ' covered' : ''}" data-pid="${x.id}">
      <input type="checkbox" data-pcheck aria-label="${L('Zaznacz', 'Select')}">
      <span class="pr-main"><b>${esc(x.desc || '–')}</b><small class="muted">${fmtDate(x.date, true)} · ${x.src === 'receipt' ? `${ico('receipt')} ${L('paragon', 'receipt')}` : `${ico('bank')} ${L('bank', 'bank')}`}${x.by === 'rule' ? ` · ${L('Twoja reguła', 'your rule')}` : x.by === 'auto' ? ` · ${L('propozycja', 'suggestion')}` : ''}${x.covered ? ` · <span class="late">${L('ta kwota jest już rozpisana z paragonu – raczej odrzuć', 'already itemised from a receipt – probably reject')}</span>` : ''}</small></span>
      <b class="pr-amt ${x.type}">${x.type === 'in' ? '+' : '−'}${money(x.amount, 2)}</b>
      ${catSelect(x.type, x.cat, `data-pcat class="pend-sel"`)}
      <span class="pr-btns"><button class="icon-btn sm" data-psplit title="${L('Podziel na kategorie', 'Split across categories')}" aria-label="${L('Podziel na kategorie', 'Split across categories')}">${icon('split', 15)}</button><button class="icon-btn sm" data-pone="reject" title="${L('Odrzuć', 'Reject')}" aria-label="${L('Odrzuć', 'Reject')}">${icon('close', 15)}</button><button class="icon-btn sm ok" data-pone="approve" title="${L('Zatwierdź', 'Approve')}" aria-label="${L('Zatwierdź', 'Approve')}" ${x.cat ? '' : 'disabled'}>${icon('check', 15)}</button></span>
    </li>`).join('')}</ul>${list.length ? '' : `<div class="card">${emptyState(L('Nic nie pasuje do filtra.', 'Nothing matches this filter.'))}</div>`}`;
}
function bindPending(el, ctx) {
  const box = el.querySelector('.pend-list'); if (!box) return;
  const checked = () => [...el.querySelectorAll('[data-pcheck]:checked')].map((c) => c.closest('[data-pid]').dataset.pid);
  const upd = () => { const n = checked().length; el.querySelector('[data-pcount]').textContent = L(`zaznaczone: ${n}`, `selected: ${n}`); };
  upd();
  el.querySelector('[data-pall]').onchange = (e) => { el.querySelectorAll('[data-pcheck]').forEach((c) => (c.checked = e.target.checked)); upd(); };
  box.addEventListener('change', async (e) => {
    if (e.target.matches('[data-pcheck]')) return upd();
    if (e.target.matches('[data-pcat]')) {
      const id = e.target.closest('[data-pid]').dataset.pid, r = db.get(id); const cat = e.target.value;
      await db.save('txp', { ...r.data, cat, by: cat ? 'you' : '' }, id);
      e.target.closest('[data-pid]').querySelector('[data-pone="approve"]').disabled = !cat;
    }
  });
  // klik w wiersz z tym samym opisem: zaznacz wszystkie podobne (np. całą Biedronkę)
  box.addEventListener('dblclick', (e) => { const row = e.target.closest('[data-pid]'); if (!row || e.target.closest('select,button,input')) return; const k = row.querySelector('.pr-main b').textContent.split(' · ')[0].toLowerCase().slice(0, 18); el.querySelectorAll('[data-pid]').forEach((r) => { if (r.querySelector('.pr-main b').textContent.toLowerCase().startsWith(k)) r.querySelector('[data-pcheck]').checked = true; }); upd(); });
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-psplit]'); if (b) splitModal(b.closest('[data-pid]').dataset.pid, ctx); });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pone]'); if (!b) return;
    const id = b.closest('[data-pid]').dataset.pid;
    if (b.dataset.pone === 'approve') await FI.approve([id]); else await FI.reject([id]);
    ctx.rerender();
  });
  el.querySelector('.pend-bulk').addEventListener('click', async (e) => {
    const b = e.target.closest('[data-paction]'); if (!b) return;
    const ids = checked(); if (!ids.length) { toast(L('Najpierw zaznacz pozycje', 'Select some items first')); return; }
    if (b.dataset.paction === 'setcat') {
      const cat = el.querySelector('[data-pbulkcat]').value; if (!cat) { toast(L('Wybierz kategorię', 'Pick a category')); return; }
      const outCat = OUT.some((c) => c[0] === canon(cat)); let skip = 0;
      for (const id of ids) {
        const r = db.get(id); if (r.data.type === 'in' && outCat) { skip++; continue; } // pensja nie może stać się „zwrotem” za zakupy
        await db.save('txp', { ...r.data, cat, by: 'you' }, id);
        const row = el.querySelector(`[data-pid="${id}"]`), s = row?.querySelector('[data-pcat]');
        if (s) { s.value = cat; syncCatPick(s); row.querySelector('[data-pone="approve"]').disabled = false; }
      }
      toast(L(`Ustawiono kategorię: ${ids.length - skip}`, `Category set: ${ids.length - skip}`) + (skip ? L(` · pominięto przychody: ${skip}`, ` · skipped income: ${skip}`) : ''), 4000);
    } else if (b.dataset.paction === 'approve') {
      const n = await FI.approve(ids), miss = ids.length - n;
      ctx.rerender(); toast(L(`Zatwierdzono: ${n}${miss ? ` (bez kategorii pominięto: ${miss})` : ''}`, `Approved: ${n}${miss ? ` (skipped without a category: ${miss})` : ''}`), 3500);
    } else if (b.dataset.paction === 'reject') {
      if (!confirm(L(`Odrzucić ${ids.length} ${plural(ids.length, 'pozycję', 'pozycje', 'pozycji')}? Nie wrócą przy kolejnym imporcie.`, `Reject ${ids.length} ${ids.length === 1 ? 'item' : 'items'}? They won’t come back on the next import.`))) return;
      await FI.reject(ids); ctx.rerender();
    }
  });
}

// ---------- Dzielenie transakcji (np. Biedronka 184 zł = 150 zł spożywcze + 34 zł chemia) ----------
// Działa dla oczekujących (txp) i zapisanych (tx). Pierwsza część dostaje resztę kwoty, żeby suma zawsze się zgadzała.
function splitModal(id, ctx, done) {
  const r = db.get(id); if (!r) return;
  const kind = id.split(':')[0], d = r.data, total = Number(d.amount) || 0, type = d.type || 'out';
  const desc = kind === 'txp' ? d.desc : d.note;
  const partRow = (cat = '', amount = '') => `<li class="sp-row">${catSelect(type, cat, 'data-spcat')}<input data-spamt inputmode="decimal" placeholder="0,00" value="${amount}"><button type="button" class="icon-btn sm" data-sprm title="${L('Usuń część', 'Remove part')}" aria-label="${L('Usuń część', 'Remove part')}">${icon('close', 14)}</button></li>`;
  openModal(`<h2>${L('Podziel transakcję', 'Split transaction')}</h2>
    <p class="sp-head"><b>${esc(desc || '')}</b><span>${fmtDate(d.date, false)} · <b>${money(total, 2)}</b></span></p>
    <p class="muted small">${L('Rozbij kwotę na kilka kategorii, np. zakupy w markecie: jedzenie + chemia. Pierwsza część dostaje to, co zostanie.', 'Split the amount across categories, e.g. a supermarket trip: food + household. The first part gets whatever is left.')}</p>
    <ul class="sp-list"><li class="sp-row sp-first">${catSelect(type, d.cat, 'data-spcat')}<span class="sp-rest" data-sprest></span><span></span></li>${partRow()}</ul>
    <button type="button" class="link-btn small" data-spadd>+ ${L('Dodaj część', 'Add part')}</button>
    <div class="form-actions"><button class="btn" data-spsave>${L('Podziel', 'Split')}</button></div>`, {
    onMount(m) {
      const parts = () => [...m.querySelectorAll('.sp-row:not(.sp-first)')].map((li) => ({ cat: li.querySelector('[data-spcat]').value, amount: num(li.querySelector('[data-spamt]').value) || 0 }));
      const upd = () => { const rest = Math.round((total - sum(parts().map((p) => p.amount))) * 100) / 100; const el = m.querySelector('[data-sprest]'); el.textContent = money(rest, 2); el.classList.toggle('late', rest <= 0); return rest; };
      upd();
      m.addEventListener('input', (e) => { if (e.target.matches('[data-spamt]')) upd(); });
      m.addEventListener('click', (e) => {
        if (e.target.closest('[data-spadd]')) { m.querySelector('.sp-list').insertAdjacentHTML('beforeend', partRow()); m.querySelector('.sp-row:last-child [data-spamt]').focus(); }
        else if (e.target.closest('[data-sprm]')) { e.target.closest('.sp-row').remove(); upd(); }
      });
      m.querySelector('[data-spsave]').onclick = async () => {
        const rest = upd(), ps = parts().filter((p) => p.amount > 0), firstCat = m.querySelector('.sp-first [data-spcat]').value;
        if (!ps.length) { toast(L('Wpisz kwotę co najmniej jednej części', 'Enter an amount for at least one part')); return; }
        if (rest <= 0) { toast(L('Części są większe niż cała kwota', 'The parts add up to more than the total')); return; }
        if (kind === 'tx' && (!firstCat || ps.some((p) => !p.cat))) { toast(L('Wybierz kategorię dla każdej części', 'Pick a category for every part')); return; }
        const all = [{ cat: firstCat, amount: rest }, ...ps], base = d.h || id.split(':')[1], orig = d.orig || d.h || null;
        const items = all.map((p, i) => {
          const h = `${base}~${Date.now().toString(36)}${i}`;
          const data = { ...d, amount: p.amount, cat: p.cat, h, orig, split: base };
          if (kind === 'txp') data.by = p.cat ? 'you' : '';
          return { kind, id: `${kind}:${h}`, data };
        });
        await db.saveMany(items); await db.remove(id);
        closeModal(); toast(L(`Podzielono na ${all.length} części`, `Split into ${all.length} parts`)); done ? done() : ctx.rerender();
      };
    },
  });
}

// ---------- Okna importu ----------
function bankModal(ctx) {
  openModal(`<h2>${L('Import z banku', 'Bank import')}</h2>
  <ol class="steps">
    <li>${L('W serwisie banku (PKO: iPKO → <b>Historia</b>) wybierz okres i pobierz historię jako <b>CSV</b>.', 'In your bank (PKO: iPKO → <b>History</b>) pick the period and download it as <b>CSV</b>.')}</li>
    <li>${L('Wybierz tu ten plik. Rozpoznawane: PKO BP, mBank, ING, Revolut; w innych bankach kolumny zwykle wykrywają się same.', 'Pick that file here. Recognised: PKO BP, mBank, ING, Revolut; other banks’ columns are usually detected too.')}</li>
  </ol>
  <p class="muted small">${ico('lock')} ${L('Plik czyta tylko Twoja przeglądarka, nigdzie go nie wysyłamy. Zapisuje się data, kwota i opis każdej operacji, bez numerów kont i kart.', 'Only your browser reads the file, we don’t send it anywhere. It saves the date, amount and description of each transaction, without account or card numbers.')}</p>
  <label class="btn file-btn">${icon('upload', 18)} ${L('Wybierz plik CSV', 'Choose CSV file')}<input type="file" accept=".csv,text/csv,.txt" hidden></label>
  <div data-bprev></div>`, {
    wide: true,
    onMount(m) {
      m.querySelector('input[type=file]').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        let parsed; try { parsed = await FI.readBankFile(file); } catch { toast(L('Nie udało się odczytać pliku – potrzebny CSV z banku', 'Could not read the file – a bank CSV is needed'), 4000); return; }
        const box = m.querySelector('[data-bprev]');
        const sel = (name, v) => `<select data-col="${name}"><option value="-1">–</option>${parsed.head.map((h, i) => `<option value="${i}"${v === i ? ' selected' : ''}>${esc(h || L(`kolumna ${i + 1}`, `column ${i + 1}`))}</option>`).join('')}</select>`;
        const chips = parsed.head.map((h, i) => (i === parsed.map.date || i === parsed.map.amount) ? '' : `<label class="chip-check"><input type="checkbox" data-dcol value="${i}"${parsed.map.desc.includes(i) ? ' checked' : ''}><span>${esc(h || L(`kolumna ${i + 1}`, `column ${i + 1}`))}</span></label>`).join('');
        const getMap = () => ({ date: Number(box.querySelector('[data-col=date]').value), amount: Number(box.querySelector('[data-col=amount]').value), desc: [...box.querySelectorAll('[data-dcol]:checked')].map((c) => Number(c.value)) });
        const preview = () => { const mp = getMap(); box.querySelector('.bank-sample').innerHTML = parsed.rows.slice(0, 4).map((r) => `<li><span>${FI.parseDate(r[mp.date]) || '?'}</span><b>${((v) => (v === null ? '? zł' : money(v, 2)))(FI.parseAmount(r[mp.amount]))}</b><span>${esc(FI.cleanDesc(mp.desc.map((i) => r[i])) || '–')}</span></li>`).join(''); };
        box.innerHTML = `<p class="bank-ok">${parsed.bank ? `✓ ${L('Rozpoznano format', 'Recognised format')}: <b>${parsed.bank}</b> · ` : ''}${L(`wierszy: ${parsed.rows.length}`, `rows: ${parsed.rows.length}`)}</p>
          <details class="bank-cols"${parsed.bank ? '' : ' open'}><summary>${parsed.bank ? L('Kolumny – ustawione automatycznie, zwykle nie trzeba nic zmieniać', 'Columns – set automatically, usually nothing to change') : L('Wskaż kolumny', 'Point out the columns')}</summary>
          <div class="row2 bank-map"><label>${L('Data', 'Date')}${sel('date', parsed.map.date)}</label><label>${L('Kwota', 'Amount')}${sel('amount', parsed.map.amount)}</label></div>
          <p class="small bank-lbl">${L('Z czego składać opis (zaznacz kolumny z nazwą sklepu, odbiorcy i tytułem):', 'What to build the description from (tick the columns with the shop, recipient and title):')}</p>
          <div class="chip-checks">${chips}</div></details>
          <p class="muted small bank-lbl">${L('Podgląd – tak zapiszą się opisy:', 'Preview – descriptions will be saved like this:')}</p><ul class="small bank-sample"></ul>
          <div class="form-actions"><button class="btn" data-bgo>${L('Dodaj do oczekujących', 'Add to pending')}</button></div>`;
        preview(); box.onchange = preview;
        box.querySelector('[data-bgo]').onclick = async () => {
          const map = getMap();
          if (map.date < 0 || map.amount < 0) { toast(L('Wskaż kolumny daty i kwoty', 'Pick the date and amount columns')); return; }
          const r = await FI.bankToPending(parsed, map); await markImported('bank');
          closeModal(); ctx.go('finanse', { tab: 'oczekujace' });
          toast(L(`Dodano do oczekujących: ${r.added}${r.dup ? ` · już były: ${r.dup}` : ''}${r.skipped ? ` · pominięte: ${r.skipped}` : ''}`, `Added to pending: ${r.added}${r.dup ? ` · already there: ${r.dup}` : ''}${r.skipped ? ` · skipped: ${r.skipped}` : ''}`), 4500);
        };
      };
    },
  });
}
function receiptModal(ctx) {
  openModal(`<h2>${L('Paragon ze zdjęcia', 'Receipt from a photo')}</h2>
  <p class="muted small">${L('Zdjęcie płasko leżącego paragonu, z bliska, w dobrym świetle. Tekst jest odczytywany w przeglądarce; wynik trafia do „Oczekujących”.', 'A close, well-lit photo of the receipt lying flat. Text is read in your browser; results go to “Pending”.')}</p>
  <label class="btn file-btn">${icon('camera', 18)} ${L('Zrób zdjęcie / wybierz', 'Take / choose a photo')}<input type="file" accept="image/*" capture="environment" hidden></label>
  <div data-rprev></div>`, {
    wide: true,
    onMount(m) {
      m.querySelector('input[type=file]').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        const box = m.querySelector('[data-rprev]');
        box.innerHTML = `<p class="small">${L('Odczytywanie paragonu… (za pierwszym razem pobierany jest moduł OCR, kilka MB)', 'Reading the receipt… (the OCR module, a few MB, is downloaded the first time)')} <b data-rp>0%</b></p>`;
        try {
          const text = await FI.ocrReceipt(file, (pr) => { const el = box.querySelector('[data-rp]'); if (el) el.textContent = `${Math.round(pr * 100)}%`; });
          const rc = FI.parseReceipt(text);
          const sumItems = Math.round(rc.items.reduce((s, x) => s + x.amount, 0) * 100) / 100;
          box.innerHTML = `<div class="row3"><label>${L('Sklep', 'Shop')}<input data-rshop value="${esc(rc.shop)}"></label><label>${L('Data', 'Date')}<input type="date" data-rdate value="${rc.date || today()}"></label><label>${L('Suma', 'Total')}<input data-rtotal inputmode="decimal" value="${rc.total ?? sumItems}"></label></div>
            ${rc.items.length ? `<p class="small">${L(`Rozpoznane pozycje: ${rc.items.length}`, `Items found: ${rc.items.length}`)} · ${L('suma pozycji', 'items total')} ${money(sumItems, 2)}${rc.total && Math.abs(rc.total - sumItems) > 0.05 ? ` <span class="late">(${L('różni się od sumy paragonu – sprawdź w Oczekujących', 'differs from the receipt total – check in Pending')})</span>` : ''}</p>
              <ul class="small bank-sample">${rc.items.map((x) => `<li>${esc(x.name)} – ${money(x.amount, 2)}</li>`).join('')}</ul>`
              : `<p class="small late">${L('Nie udało się rozpoznać pozycji – zostanie dodana jedna pozycja z sumą paragonu.', 'Couldn’t recognise the items – one item with the receipt total will be added.')}</p>`}
            <details class="small"><summary class="muted">${L('Odczytany tekst', 'Recognised text')}</summary><pre class="ocr-text">${esc(text)}</pre></details>
            <div class="form-actions"><button class="btn" data-rgo>${L('Dodaj do oczekujących', 'Add to pending')}</button></div>`;
          box.querySelector('[data-rgo]').onclick = async () => {
            rc.shop = box.querySelector('[data-rshop]').value.trim(); rc.date = box.querySelector('[data-rdate]').value || today(); rc.total = num(box.querySelector('[data-rtotal]').value) || sumItems;
            const n = await FI.receiptToPending(rc);
            closeModal(); ctx.go('finanse', { tab: 'oczekujace' }); toast(L(`Dodano do oczekujących: ${n}`, `Added to pending: ${n}`));
          };
        } catch (err) { box.innerHTML = `<p class="small late">${esc(err.message)}</p>`; }
      };
    },
  });
}

// ---------- Inwestycje ----------
function investTab() {
  const assets = db.list('asset').map((r) => ({ id: r.id, ...r.data, value: Number(r.data.value) || 0 }));
  const ops = db.list('invop').map((r) => ({ id: r.id, ...r.data, amount: Number(r.data.amount) || 0 })).sort((a, b) => b.date.localeCompare(a.date));
  if (!assets.length) return `<div class="card">${emptyState(L('Dodaj swoje inwestycje (np. ETF, obligacje, lokatę) i wpisuj wpłaty. Raz na jakiś czas zaktualizuj wartość, a zobaczysz zysk, podział i jak idzie plan.', 'Add your investments (e.g. an ETF, bonds, a deposit) and log what you pay in. Update the value now and then to see your gain, the split and how the plan is going.'), `<button class="btn" data-action="new-asset">${icon('plus', 18)} ${L('Pierwsza pozycja', 'First holding')}</button>`)}</div>`;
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
    <div class="card kpi"><small>${L('Zysk / strata', 'Gain / loss')}</small><strong class="${gain < 0 ? 'neg' : 'pos'}">${gain < 0 ? '−' : '+'}${money(Math.abs(gain))}</strong><span class="muted small">${totI ? `${gain < 0 ? '−' : '+'}${fmtNum(Math.abs(gain / totI) * 100, 1)}%` : '&nbsp;'}</span></div>
    <div class="card kpi"><small>${L('Ten miesiąc', 'This month')}</small><strong>${money(thisMonth)}</strong>${goal ? progressBar(Math.min(1, thisMonth / goal), '#22c55e') : ''}<span class="muted small">${goal ? L(`plan: ${money(goal)} miesięcznie`, `plan: ${money(goal)} a month`) : `<button class="link-btn" data-action="invest-goal">${L('ustaw plan miesięczny', 'set a monthly plan')}</button>`}</span></div>
  </div>
  <div class="grid-2 fin-grid">
    <section class="card"><div class="row-between"><h3>${L('Podział portfela', 'Allocation')}</h3>${goal ? `<button class="link-btn small" data-action="invest-goal">${L('Plan', 'Plan')}</button>` : ''}</div>
      <div class="alloc-bar">${rows.map((a, i) => `<span style="width:${totV ? (a.value / totV) * 100 : 0}%;background:${COLORS[i % COLORS.length]}" data-tip="${esc(`${a.name}: ${money(a.value)}\n${partPct(a.value, totV)}`)}"></span>`).join('')}</div>
      <ul class="fin-assets">${rows.map((a, i) => `<li><button data-action="edit-asset" data-id="${a.id}"><i style="background:${COLORS[i % COLORS.length]}"></i><span class="fl-main"><b>${esc(a.name)}</b><small class="muted">${esc(KINDS()[a.kind] || '')}${a.valueDate ? ` · ${L('wycena', 'valued')} ${fmtDate(a.valueDate, false)}` : ''}</small></span>
        <span class="fa-num"><b>${money(a.value)}</b><small class="${a.gain < 0 ? 'neg' : 'pos'}">${a.gain < 0 ? '−' : '+'}${money(Math.abs(a.gain))}${a.inv ? ` (${a.gain < 0 ? '−' : '+'}${fmtNum(Math.abs(a.gain / a.inv) * 100, 1)}%)` : ''}</small></span><span class="fa-pct">${totV ? Math.round((a.value / totV) * 100) : 0}%</span></button></li>`).join('')}</ul></section>
    <div class="stack">
      <section class="card"><h3>${L('Wpłaty miesięcznie', 'Monthly contributions')}</h3>${barChart({ values: mC, labels: ms.map((k) => MONTHS_SHORT[Number(k.slice(5)) - 1]), color: '#6366f1', fmt: (v) => (v ? (v >= 1000 ? `${fmtNum(v / 1000, 1)}k` : v) : ''), height: 150, highlightLast: true, tips: ms.map((k, i) => `${monthLabel(k)}: ${money(mC[i])}`) })}</section>
      <section class="card"><h3>${L('Ostatnie operacje', 'Recent operations')}</h3>${ops.length ? `<ul class="fin-list">${ops.slice(0, 8).map((o) => `<li><button data-action="edit-invop" data-id="${o.id}"><span class="fl-ic" style="--c:#6366f1">${o.amount >= 0 ? ico('upload') : ico('download')}</span><span class="fl-main"><b>${esc(assets.find((a) => a.id === o.asset)?.name || '–')}</b><small class="muted">${fmtDate(o.date, false)}${o.note ? ` · ${esc(o.note)}` : ''}</small></span><b class="fl-amt ${o.amount >= 0 ? 'in' : 'out'}">${o.amount >= 0 ? '+' : '−'}${money(Math.abs(o.amount), 2)}</b></button></li>`).join('')}</ul>` : `<p class="muted small">${L('Brak wpłat.', 'No contributions yet.')}</p>`}</section>
    </div>
  </div>`;
}


// ---------- Formularze ----------
export function txForm(x = {}, ctx) {
  let type = x.type || 'out';
  openModal(`<h2>${x.id ? itemTitle(shortName(x.note, !!x.src).name, L('Edytuj transakcję', 'Edit transaction')) : type === 'in' ? L('Nowy przychód', 'New income') : L('Nowy wydatek', 'New expense')}</h2><form class="form">
    ${pills('type', { out: L('Wydatek', 'Expense'), in: L('Przychód', 'Income') }, type, { toggleable: false })}
    <div class="row2"><label>${L('Kwota (zł)', 'Amount (zł)')}<input name="amount" inputmode="decimal" value="${x.amount ? String(x.amount).replace('.', isPL() ? ',' : '.') : ''}" placeholder="${L('np. 42,50', 'e.g. 42.50')}" required autofocus></label>
    <label>${L('Data', 'Date')}<input type="date" name="date" value="${x.date || today()}" required></label></div>
    <label>${L('Kategoria', 'Category')}<span data-cats>${catSelect(type, x.cat || (type === 'in' ? 'salary' : ''), 'name="cat" required')}</span></label>
    <label>${L('Opis', 'Description')}<input name="note" value="${esc(x.note || '')}" placeholder="${L('np. Biedronka, czynsz, kino', 'e.g. supermarket, rent, cinema')}"></label>
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button><button type="button" class="btn ghost" data-split>${icon('split', 16)} ${L('Podziel', 'Split')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      m.addEventListener('click', (e) => { const b = e.target.closest('[data-pill="type"]'); if (!b || b.dataset.value === type) return; type = b.dataset.value; m.querySelector('[data-cats]').innerHTML = catSelect(type, type === 'in' ? 'salary' : '', 'name="cat" required'); if (!x.id) m.querySelector('h2').textContent = type === 'in' ? L('Nowy przychód', 'New income') : L('Nowy wydatek', 'New expense'); });
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target.elements, amount = num(f.amount.value);
        if (!(amount > 0)) { toast(L('Podaj kwotę większą od zera', 'Enter an amount above zero')); return; }
        const { id, ...rest } = x;
        await db.save('tx', { ...rest, type, amount, date: f.date.value, cat: f.cat.value, note: f.note.value.trim(), created: x.created || Date.now() }, id || null);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-split]')?.addEventListener('click', () => { closeModal(); splitModal(x.id, ctx); });
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć tę transakcję?', 'Delete this transaction?'))) return; await db.remove(x.id); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}

function budgetsModal(ctx) {
  const b = cfg().budgets || {};
  openModal(`<h2>${L('Budżety miesięczne', 'Monthly budgets')}</h2><form class="form fin-budgets">
    <p class="muted small">${L('Ile chcesz najwyżej wydawać miesięcznie w danej grupie. Puste = bez budżetu.', 'The most you want to spend per month in each group. Empty = no budget.')}</p>
    ${GROUPS.map((g) => `<label class="fb-row"><span>${fcIcon(g[0])} ${esc(L(g[2], g[3]))}</span><input name="${g[0]}" inputmode="decimal" value="${b[g[0]] || ''}" placeholder="–"></label>`).join('')}
    <div class="form-actions"><button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const budgets = Object.fromEntries(GROUPS.map((g) => [g[0], num(e.target.elements[g[0]].value) || 0]).filter(([, v]) => v > 0));
        await db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), budgets } }); closeModal(); ctx.rerender(); toast(L('Zapisano budżety', 'Budgets saved'));
      };
    },
  });
}

function assetForm(a = {}, ctx) {
  openModal(`<h2>${a.id ? itemTitle(a.name, L('Edytuj pozycję', 'Edit holding')) : L('Nowa pozycja', 'New holding')}</h2><form class="form">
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
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć pozycję razem z jej wpłatami?', 'Delete this holding with its contributions?'))) return; for (const o of db.list('invop').filter((o) => o.data.asset === a.id)) await db.remove(o.id); await db.remove(a.id); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}

function invopForm(o = {}, ctx) {
  const assets = db.list('asset').sort((x, y) => String(x.data.name || '').localeCompare(String(y.data.name || '')));
  if (!assets.length) { toast(L('Najpierw dodaj pozycję (np. ETF).', 'Add a holding first (e.g. an ETF).')); assetForm({}, ctx); return; }
  openModal(`<h2>${o.id ? itemTitle(o.note || assets.find((a) => a.id === o.asset)?.data.name, L('Edytuj operację', 'Edit operation')) : L('Nowa wpłata', 'New contribution')}</h2><form class="form">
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
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (!confirm(L('Usunąć tę operację?', 'Delete this operation?'))) return; await db.remove(o.id); closeModal(); ctx.rerender(); deletedToast(); });
    },
  });
}


// Jednorazowe porządki po zmianie kategorii: budżety starych grup jedzenia → „Jedzenie”, Uber Eats → dowóz, inny Uber → taxi
let migrating = false;
async function migrateFin(ctx) {
  const c = cfg(); if ((c.v || 0) >= 2 || migrating) return; migrating = true;
  const b = { ...(c.budgets || {}) };
  if (!b.food && (b.groc || b.eatout)) b.food = (Number(b.groc) || 0) + (Number(b.eatout) || 0);
  delete b.groc; delete b.eatout;
  let n = 0;
  for (const r of [...db.list('tx'), ...db.list('txp')]) {
    if (r.data.type !== 'out') continue;
    const fc = forcedCat(`${r.data.note || ''} ${r.data.desc || ''}`);
    if (fc && canon(r.data.cat) !== fc) { await db.save(r.id.split(':')[0], { ...r.data, cat: fc }, r.id); n++; }
  }
  await db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), budgets: b, v: 2 } });
  migrating = false; if (n) ctx.rerender();
}
export function mount(el, p, ctx) {
  bindSubs(el, ctx);
  if (p.sub) { history.replaceState(null, "", location.hash.replace(/[&?]sub=1/, "")); setTimeout(() => el.querySelector(".subs-card")?.scrollIntoView({ block: "start", behavior: "smooth" }), 80); } // po przewinięciu strony na górę przez router
  migrateFin(ctx);
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-top]'); if (!b) return; const c = b.closest('[data-tops]'); c.querySelectorAll('[data-top]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); c.querySelectorAll('[data-top-list]').forEach((x) => { x.hidden = x.dataset.topList !== b.dataset.top; }); });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-ringtab]'); if (!b) return; const card = b.closest('.ring-card'); card.querySelectorAll('[data-ringtab]').forEach((x) => x.classList.toggle('on', x === b)); card.querySelectorAll('[data-ring]').forEach((r) => (r.hidden = r.dataset.ring !== b.dataset.ringtab)); });
  bindPending(el, ctx);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]'); if (!t) return;
    const a = t.dataset.action;
    if (a === 'add-out') txForm({ type: 'out' }, ctx);
    else if (a === 'add-in') txForm({ type: 'in' }, ctx);
    else if (a === 'edit-tx') { const r = db.get(t.dataset.id); if (r) txForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'issue-ok') { const ok = [...new Set([...(cfg().okIssues || []), t.dataset.id])].slice(-300); db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), okIssues: ok } }).then(() => { ctx.rerender(); toast(L('Oznaczone jako w porządku', 'Marked as fine')); }); }
    else if (a === 'budgets') budgetsModal(ctx);
    else if (a === 'import-bank') bankModal(ctx);
    else if (a === 'import-receipt') receiptModal(ctx);
    else if (a === 'new-asset') assetForm({}, ctx);
    else if (a === 'edit-asset') { const r = db.get(t.dataset.id); if (r) assetForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'new-invop') invopForm({}, ctx);
    else if (a === 'edit-invop') { const r = db.get(t.dataset.id); if (r) invopForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'invest-goal') {
      const v = prompt(L('Ile chcesz inwestować miesięcznie (zł)? Puste = bez planu.', 'How much do you want to invest monthly (zł)? Empty = no plan.'), cfg().investGoal || '');
      if (v !== null) db.saveSettings({ ...M.settings(), finCfg: { ...cfg(), investGoal: num(v) || 0 } }).then(() => { ctx.rerender(); savedToast(); });
    }
  });
  const s = el.querySelector('[data-action="search"]');
  const go = () => ctx.go('finanse', { tab: 'lista', ty: p.ty, c: p.c, q: s.value.trim() });
  s?.addEventListener('change', go); s?.addEventListener('search', go);
}

// ---------- Czy coś nie gra? (podwójne obciążenia, opłaty banku, nietypowe kwoty, nowi odbiorcy, zapomniane subskrypcje) ----------
const ISSUE_LBL = () => ({ dup: L('Podwójnie?', 'Twice?'), fee: L('Opłata', 'Fee'), new: L('Nowy odbiorca', 'New payee'), big: L('Nietypowa kwota', 'Unusual amount'), sub: L('Subskrypcja', 'Subscription') });
function issuesCard() {
  const list = findIssues(db.list('tx').map((r) => ({ id: r.id, ...r.data })), { today: today(), subs: subList(), ok: cfg().okIssues || [], lang: isPL() ? 'pl' : 'en' });
  if (!list.length) return '';
  const lbl = ISSUE_LBL();
  return `<section class="card fin-issues"><div class="row-between"><h3>${icon('alert', 18)} ${L('Coś nie gra?', 'Anything off?')}</h3><span class="muted small">${L('ostatnie 60 dni', 'last 60 days')}</span></div>
    <ul class="fi-list">${list.slice(0, 8).map((x) => `<li><span class="fi-tag fi-${x.type}">${lbl[x.type]}</span>
      <span class="fi-main"><b>${esc(shortName(x.payee || '', true).name || x.payee || '')}</b><small class="muted">${x.date ? fmtDate(x.date, false) : ''}${x.category ? ` · ${esc(x.category)}` : ''} · ${esc(x.why)}</small></span>
      ${x.amount != null ? `<b class="fi-amt">${money(x.amount, x.amount % 1 ? 2 : 0)}</b>` : ''}
      <span class="fi-acts">${x.txId ? `<button class="btn ghost sm" data-action="edit-tx" data-id="${x.txId}">${L('Pokaż', 'Show')}</button>` : ''}<button class="btn ghost sm" data-action="issue-ok" data-id="${esc(x.id)}">${L('W porządku', 'Fine')}</button></span></li>`).join('')}</ul>
    ${list.length > 8 ? `<p class="muted small">${L(`i jeszcze ${list.length - 8}`, `and ${list.length - 8} more`)}</p>` : ''}</section>`;
}
