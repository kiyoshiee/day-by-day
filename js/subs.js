// Subskrypcje i stałe opłaty (ręczna lista – bez zgadywania z transakcji).
// Rekordy: sub:<id> -> { name, amount, cycle: 'w'|'m'|'q'|'y', next (data najbliższego obciążenia), paused?, note?, remind? (pasek na „Dziś”, domyślnie nie), hideFor? (termin, dla którego pasek zamknięto) }
// Data „next” sama przesuwa się o okres, gdy minie – nie trzeba nic klikać po każdej płatności.
import * as db from './db.js';
import * as M from './model.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills } from './ui.js';
import { today, addDays, esc, num, sum, fmtDate, parseISO } from './util.js';
import { L, plural, isPL } from './i18n.js';
import { money, shortName } from './stats.js';
import { catInfo, canon } from './fincats.js';

const CYCLES = () => ({ w: L('co tydzień', 'weekly'), m: L('co miesiąc', 'monthly'), q: L('co kwartał', 'quarterly'), y: L('co rok', 'yearly') });
const PER_MONTH = { w: 52 / 12, m: 1, q: 1 / 3, y: 1 / 12 };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
// Kolejny termin po dacie d (miesiące liczone od dnia startu, np. 31 → ostatni dzień krótszego miesiąca)
function step(d, cycle, anchorDay) {
  if (cycle === 'w') return addDays(d, 7);
  const n = cycle === 'm' ? 1 : cycle === 'q' ? 3 : 12;
  const x = parseISO(d), y = x.getFullYear(), m = x.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return iso(new Date(y, m, Math.min(anchorDay, last)));
}
export function nextDue(s, from = today()) {
  if (!s.next) return null;
  let d = s.next; const anchor = s.day || Number(s.next.slice(8));
  for (let i = 0; d < from && i < 600; i++) d = step(d, s.cycle || 'm', anchor);
  return d;
}
export const subs = () => db.list('sub').map((r) => ({ id: r.id, ...r.data, amount: Number(r.data.amount) || 0 })).filter((s) => s.name);
export const monthly = (s) => s.amount * (PER_MONTH[s.cycle] || 1);
// Odhaczanie: „zapłacone” dotyczy najbliższego terminu; gdy termin minie, następny jest znowu do zapłacenia
export const isPaid = (s, due = nextDue(s)) => !!due && s.paidFor === due;
// Ile stałych opłat zostało do zapłacenia od dziś do końca miesiąca (bez odhaczonych)
export function unpaidToMonthEnd(t = today()) {
  const end = `${t.slice(0, 7)}-31`; let total = 0;
  for (const s of subs().filter((x) => !x.paused)) { let d = nextDue(s, t); const anchor = s.day || Number(String(s.next).slice(8)); let first = true; while (d && d <= end) { if (!(first && isPaid(s, d))) total += s.amount; first = false; d = step(d, s.cycle || 'm', anchor); } }
  return total;
}
const daysTo = (d) => Math.round((parseISO(d) - parseISO(today())) / 864e5);
const whenLabel = (n) => (n === 0 ? L('dziś', 'today') : n === 1 ? L('jutro', 'tomorrow') : L(`za ${n} ${plural(n, 'dzień', 'dni', 'dni')}`, `in ${n} days`));

// Automat: płatności, które powtarzają się co miesiąc u tego samego odbiorcy, mniej więcej w tej samej kwocie
// (co najmniej 3 miesiące z rzędu, raz w miesiącu, ostatnia nie dawniej niż 45 dni temu). Odrzucone: settings.subsIgnore.
const keyOfName = (n) => String(n || '').toLowerCase().trim();
// shortName jest kosztowny (marki, normalizacja) – liczymy go raz na rekord transakcji
const nameCache = new WeakMap();
const txName = (r) => { let n = nameCache.get(r); if (n === undefined) { n = shortName(r.data.note, !!r.data.src).name; nameCache.set(r, n); } return n; };
function detected(have) {
  const ignore = new Set(M.settings().subsIgnore || []);
  const from = addDays(today(), -400), groups = new Map();
  for (const r of db.list('tx')) {
    const x = r.data; if (x.type !== 'out' || !x.date || x.date < from || !(Number(x.amount) > 0)) continue;
    const name = txName(r), k = keyOfName(name); if (!k || have.has(k) || ignore.has(k)) continue;
    (groups.get(k) || groups.set(k, { name, list: [] }).get(k)).list.push({ date: x.date, amount: Number(x.amount) });
  }
  const out = [];
  for (const [k, g] of groups) {
    const list = g.list.sort((a, b) => a.date.localeCompare(b.date));
    if (list.length < 3 || list[list.length - 1].date < addDays(today(), -45)) continue;
    const months = new Set(list.map((x) => x.date.slice(0, 7)));
    if (list.length > months.size + 1) continue; // kilka razy w miesiącu = zwykłe zakupy, nie abonament
    const tail = list.slice(-4), gaps = tail.slice(1).map((x, i) => Math.round((parseISO(x.date) - parseISO(tail[i].date)) / 864e5));
    if (!gaps.every((d) => d >= 25 && d <= 36)) continue;
    const amts = tail.map((x) => x.amount).sort((a, b) => a - b), med = amts[Math.floor(amts.length / 2)];
    if (!tail.every((x) => Math.abs(x.amount - med) <= Math.max(2, med * 0.15))) continue;
    const last = tail[tail.length - 1], before = tail[tail.length - 2];
    out.push({ key: k, name: g.name, amount: last.amount, date: last.date, n: list.length, auto: true, changed: Math.abs(last.amount - before.amount) >= 0.5 ? before.amount : null });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
// Kwota ostatniego obciążenia dla zapisanej subskrypcji (gdy różni się od wpisanej – np. podwyżka ceny)
function lastCharge(s) {
  const k = keyOfName(s.name); let best = null;
  for (const r of db.list('tx')) { const x = r.data; if (x.type !== 'out' || !x.date) continue; if (keyOfName(txName(r)) !== k) continue; if (!best || x.date > best.date) best = { date: x.date, amount: Number(x.amount) }; }
  return best && best.date >= addDays(today(), -60) && Math.abs(best.amount - s.amount) >= 0.5 ? best : null;
}

// Propozycje z transakcji w kategorii „Subskrypcje” z ostatnich 4 miesięcy (tylko do podpowiedzi przy dodawaniu)
function suggestions() {
  const have = new Set(subs().map((s) => s.name.toLowerCase()));
  const from = addDays(today(), -120), by = new Map();
  for (const r of db.list('tx')) {
    const x = r.data; if (x.type !== 'out' || !x.date || x.date < from || canon(x.cat) !== 'subs') continue;
    const name = txName(r); if (!name || have.has(name.toLowerCase())) continue;
    const e = by.get(name.toLowerCase()) || { name, amount: Number(x.amount) || 0, date: x.date };
    if (x.date > e.date) { e.amount = Number(x.amount) || 0; e.date = x.date; }
    by.set(name.toLowerCase(), e);
  }
  const cat = [...by.values()].sort((a, b) => b.date.localeCompare(a.date));
  const seen = new Set(cat.map((x) => keyOfName(x.name)));
  return [...detected(have).filter((x) => !seen.has(x.key)), ...cat].slice(0, 6);
}

export function subsCard() {
  const list = subs().map((s) => ({ ...s, due: nextDue(s) })).sort((a, b) => (!!a.paused - !!b.paused) || (a.due || '9').localeCompare(b.due || '9'));
  const act = list.filter((s) => !s.paused);
  const pm = sum(act.map(monthly));
  const soon = act.filter((s) => s.due && daysTo(s.due) <= 7);
  const sug = suggestions();
  return `<section class="card subs-card"><div class="row-between"><h3>${icon('repeat', 18)} ${L('Subskrypcje i stałe opłaty', 'Subscriptions and fixed bills')}</h3><button class="btn ghost sm" data-action="sub-new">${icon('plus', 16)} ${L('Dodaj', 'Add')}</button></div>
    ${list.length ? `<div class="subs-sum"><div><small>${L('Miesięcznie', 'Per month')}</small><b>${money(pm)}</b></div><div><small>${L('Rocznie', 'Per year')}</small><b>${money(pm * 12)}</b></div><div><small>${L('W ciągu 7 dni', 'Next 7 days')}</small><b>${soon.length ? money(sum(soon.map((s) => s.amount))) : '–'}</b></div></div>
    <ul class="subs-list">${list.map((s) => { const n = s.due ? daysTo(s.due) : null, paid = isPaid(s); return `<li class="${s.paused ? 'paused' : ''}${paid ? ' paid' : ''}">${s.paused || !s.due ? '<span class="tick-sp"></span>' : `<button class="tick sm${paid ? ' on' : ''}" data-action="sub-paid" data-id="${s.id}" title="${paid ? L('Zapłacone – kliknij, żeby cofnąć', 'Paid – click to undo') : L(`Oznacz jako zapłacone (${fmtDate(s.due, false)})`, `Mark as paid (${fmtDate(s.due, false)})`)}">${icon('check', 13)}</button>`}<button data-action="sub-edit" data-id="${s.id}">
      <span class="sl-main"><b>${esc(s.name)}</b><small class="muted">${esc(CYCLES()[s.cycle] || '')}${s.paused ? ` · ${L('wstrzymana', 'paused')}` : s.due ? (paid ? ` · ✓ ${L('zapłacone', 'paid')} (${fmtDate(s.due, false)})` : ` · ${L('następna', 'next')} ${fmtDate(s.due, false)}`) : ''}</small></span>
      ${(() => { const lc = !s.paused && lastCharge(s); return lc ? `<span class="sl-chg" title="${L(`Ostatnie obciążenie ${fmtDate(lc.date, false)}`, `Last charge ${fmtDate(lc.date, false)}`)}">${L("ostatnio", "last")} ${money(lc.amount, lc.amount % 1 ? 2 : 0)}</span>` : ""; })()}${!s.paused && !paid && n !== null && n <= 7 ? `<span class="sl-soon">${whenLabel(n)}</span>` : ''}<b class="sl-amt">${money(s.amount, s.amount % 1 ? 2 : 0)}</b></button>${s.paused ? '<span class="sub-bell"></span>' : `<button class="sub-bell${s.remind ? ' on' : ''}" data-action="sub-bell" data-id="${s.id}" aria-pressed="${!!s.remind}" aria-label="${L('Przypominaj o płatności', 'Remind me about this payment')}: ${esc(s.name)}" title="${s.remind ? L('Przypomnienie na „Dziś” włączone', 'Reminder on Today is on') : L('Przypominaj na „Dziś”', 'Remind me on Today')}">${icon('bell', 16)}</button>`}</li>`; }).join('')}</ul>`
    : `<p class="muted small">${L('Netflix, Spotify, siłownia, telefon, ubezpieczenie… Wpisz je raz, a zobaczysz, ile kosztują w miesiąc i w rok oraz co niedługo się odnowi.', 'Netflix, Spotify, gym, phone, insurance… Add them once and see what they cost per month and per year, and what renews soon.')}</p>`}
    ${sug.length ? `<p class="small subs-sug-lbl">${sug.some((x) => x.auto) ? L('Wyglądają na stałe płatności (z Twoich transakcji) – dodać?', 'These look like recurring payments (from your transactions) – add them?') : L('Z Twoich transakcji w kategorii Subskrypcje:', 'From your transactions in Subscriptions:')}</p><div class="chips subs-sug">${sug.map((x) => `<span class="sub-sug"><button class="chip sm" data-action="sub-new" data-name="${esc(x.name)}" data-amount="${x.amount}" data-date="${x.date}" title="${x.auto ? L(`${x.n}× co miesiąc, ostatnio ${fmtDate(x.date, false)}`, `${x.n}× monthly, last ${fmtDate(x.date, false)}`) : ''}">+ ${esc(x.name)} <b>${money(x.amount, x.amount % 1 ? 2 : 0)}</b>${x.changed !== null && x.changed !== undefined ? ` <small class="sub-chg">${L('było', 'was')} ${money(x.changed, x.changed % 1 ? 2 : 0)}</small>` : ''}</button>${x.auto ? `<button class="sub-x" data-action="sub-ignore" data-key="${esc(x.key)}" title="${L('To nie jest stała płatność', 'Not a recurring payment')}" aria-label="${L('Ukryj', 'Hide')}">×</button>` : ''}</span>`).join('')}</div>` : ''}
  </section>`;
}

export function subForm(s = {}, ctx) {
  // z transakcji: następny termin = data ostatniej płatności + miesiąc
  const next = s.next || (s.last ? step(s.last, 'm', Number(s.last.slice(8))) : today());
  openModal(`<h2>${s.id ? esc(s.name) : L('Nowa subskrypcja', 'New subscription')}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" required value="${esc(s.name || '')}" placeholder="${L('np. Netflix, siłownia, telefon', 'e.g. Netflix, gym, phone')}"></label>
    <div class="row2"><label>${L('Kwota (zł)', 'Amount (zł)')}<input name="amount" inputmode="decimal" required value="${s.amount == null || s.amount === '' ? '' : isPL() ? String(s.amount).replace('.', ',') : s.amount}"></label>
      <label>${L('Najbliższa płatność', 'Next payment')}<input type="date" name="next" value="${nextDue({ ...s, next }) || next}" required></label></div>
    <label>${L('Jak często', 'How often')}</label>${pills('cycle', CYCLES(), s.cycle || 'm', { toggleable: false })}
    <label>${L('Notatka', 'Note')}<input name="note" value="${esc(s.note || '')}" placeholder="${L('np. plan rodzinny, do wypowiedzenia w marcu', 'e.g. family plan, cancel in March')}"></label>
    <label class="inline"><input type="checkbox" name="remind"${s.remind ? ' checked' : ''}> ${L('Przypominaj na „Dziś” od 2 dni przed płatnością', 'Remind me on Today from 2 days before the payment')}</label>
    ${s.id ? `<label class="inline"><input type="checkbox" name="paused"${s.paused ? ' checked' : ''}> ${L('Wstrzymana (nie liczy się do sum)', 'Paused (not counted in totals)')}</label>` : ''}
    <div class="form-actions">${s.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      bindPills(m);
      const f = m.querySelector('form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f), a = num(d.amount);
        // data bez zmian → zostaje pierwotny dzień rozliczenia (np. 31.), inaczej nowa kotwica
        const keep = s.id && s.next && d.next === nextDue(s);
        const next = keep ? s.next : d.next, day = keep ? (s.day || Number(s.next.slice(8))) : Number(d.next.slice(8));
        if (!a || a <= 0) { toast(L('Podaj kwotę', 'Enter the amount')); return; }
        await db.save('sub', { ...(s.id ? db.get(s.id)?.data : {}), name: d.name.trim(), amount: Math.round(a * 100) / 100, cycle: d.cycle || "m", next, day, note: d.note.trim(), paused: !!d.paused, remind: !!d.remind }, s.id || null);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć tę subskrypcję?', 'Delete this subscription?'))) { await db.remove(s.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

// Ekran Dziś: co odnawia się dziś / jutro / pojutrze (tylko płatności z włączonym przypomnieniem, bez zamkniętych)
export function subsDueHtml(d = today()) {
  if (d !== today() || !M.moduleOn('finanse')) return '';
  const due = subs().filter((s) => !s.paused && s.remind).map((s) => ({ ...s, due: nextDue(s) })).filter((s) => s.due && daysTo(s.due) <= 2 && !isPaid(s, s.due) && s.hideFor !== s.due).sort((a, b) => a.due.localeCompare(b.due));
  if (!due.length) return '';
  return `<div class="subs-due"><a href="#/finanse?tab=przeglad&sub=1">${icon('repeat', 16)}<span>${due.map((s) => `<b>${esc(s.name)}</b> ${money(s.amount, s.amount % 1 ? 2 : 0)} · ${whenLabel(daysTo(s.due))}`).join('<span class="sep">·</span>')}</span></a><button type="button" class="due-x" data-action="subs-hide" data-ids="${due.map((s) => s.id).join(' ')}" aria-label="${L('Zamknij przypomnienie', 'Dismiss reminder')}" title="${L('Zamknij przypomnienie', 'Dismiss reminder')}">${icon('close', 16)}</button></div>`;
}
// X na pasku: ukrywa tylko ten termin, następna płatność przypomni się znowu
export async function hideDue(ids) {
  for (const id of ids) { const r = db.get(id); if (r) await db.save('sub', { ...r.data, hideFor: nextDue(r.data) }, id); }
}

export function bindSubs(el, ctx) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action="sub-new"],[data-action="sub-edit"],[data-action="sub-ignore"],[data-action="sub-paid"],[data-action="sub-bell"]'); if (!t) return;
    if (t.dataset.action === 'sub-bell') { const r = db.get(t.dataset.id); if (!r) return; const on = !r.data.remind; db.save('sub', { ...r.data, remind: on, hideFor: null }, r.id).then(() => { ctx.rerender(); toast(on ? L(`Przypomnę na „Dziś” 2 dni wcześniej: ${r.data.name}`, `You'll see it on Today 2 days before: ${r.data.name}`) : L(`Bez przypomnienia: ${r.data.name}`, `No reminder: ${r.data.name}`)); }); return; }
    if (t.dataset.action === 'sub-paid') { const r = db.get(t.dataset.id); if (!r) return; const s = { ...r.data }, due = nextDue(s); db.save('sub', { ...r.data, paidFor: isPaid(s, due) ? null : due }, r.id).then(() => { ctx.rerender(); if (!isPaid(s, due)) toast(L('Zapłacone ✓', 'Paid ✓')); }); return; }
    if (t.dataset.action === 'sub-ignore') { db.saveSettings({ ...M.settings(), subsIgnore: [...new Set([...(M.settings().subsIgnore || []), t.dataset.key])] }).then(() => ctx.rerender()); return; }
    if (t.dataset.action === 'sub-edit') { const r = db.get(t.dataset.id); if (r) subForm({ id: r.id, ...r.data }, ctx); return; }
    subForm(t.dataset.name ? { name: t.dataset.name, amount: Number(t.dataset.amount) || '', last: t.dataset.date } : {}, ctx);
  });
}
