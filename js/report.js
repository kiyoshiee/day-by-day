// „Zgłoś problem”: ostatni dział Ustawień. Zgłoszenia trafiają do tabeli app_reports (funkcja report_problem),
// a czyta je tylko właściciel w Adminie (supabase/schema.sql, sekcja 9).

import * as db from './db.js';
import { icon, toast } from './ui.js';
import { esc } from './util.js';
import { L } from './i18n.js';
import { inApk, installed } from './start.js';
import { versionName } from './update.js';

// Ostatni błąd aplikacji i ostatnia zakładka: same nazwy techniczne, bez treści wpisów i bez parametrów adresu
const ERR = 'dpd.lastErr';
const route = () => (location.hash.replace(/^#\/?/, '').split('?')[0] || 'dzis').slice(0, 30);
let lastRoute = route();
const place = (e, stack) => ((String(stack || '').match(/[\w-]+\.js(?:\?[^:]*)?:\d+/) || [])[0] || (e?.filename ? `${e.filename.split('/').pop()}:${e.lineno}` : '')).slice(0, 60);
const keep = (err, e) => {
  if (!err) return;
  try { localStorage.setItem(ERR, JSON.stringify({ m: `${err.name || 'Error'}: ${err.message || err}`.slice(0, 160), p: place(e, err.stack), r: route(), at: new Date().toISOString() })); } catch { /* brak miejsca */ }
};
addEventListener('error', (e) => keep(e.error || (e.message ? { name: 'Error', message: e.message } : null), e));
addEventListener('unhandledrejection', (e) => keep(e.reason, null));
addEventListener('hashchange', () => { if (route() !== 'ustawienia') lastRoute = route(); });

let site = '';
export const siteVersion = async () => {
  if (site) return site;
  try { site = (await caches.keys()).map((k) => k.match(/^dpd-v(\d+)$/)?.[1]).filter(Boolean).sort((a, b) => b - a)[0] || ''; } catch { /* brak */ }
  return site;
};

async function info() {
  let err = null; try { err = JSON.parse(localStorage.getItem(ERR)); } catch { /* brak */ }
  if (err && Date.now() - new Date(err.at) > 7 * 864e5) err = null;
  const v = await siteVersion();
  return {
    version: [v ? `v${v}` : '', inApk() ? `Android ${versionName()}`.trim() : installed() ? L('z ikony', 'from its icon') : L('w przeglądarce', 'in the browser')].filter(Boolean).join(', '),
    device: navigator.userAgent.slice(0, 300),
    screen: `${innerWidth}×${innerHeight}`,
    lang: document.documentElement.lang,
    tab: lastRoute,
    ...(err ? { error: `${err.m}${err.p ? ` (${err.p})` : ''}, ${err.r}, ${err.at.slice(0, 16).replace('T', ' ')} UTC` } : {}),
  };
}
const LABELS = () => ({ version: L('Aplikacja', 'App'), device: L('Urządzenie', 'Device'), screen: L('Ekran', 'Screen'), lang: L('Język', 'Language'), tab: L('Ostatnia zakładka', 'Last tab'), error: L('Ostatni błąd', 'Last error') });
export const infoHtml = (i) => `<dl class="rep-info">${Object.entries(LABELS()).filter(([k]) => i?.[k]).map(([k, l]) => `<dt>${l}</dt><dd>${esc(String(i[k]))}</dd>`).join('')}</dl>`;

const draft = { msg: '', contact: '' }; // przerysowanie strony nie gubi tekstu
export function reportHtml() {
  const u = db.sync.user;
  return `<section class="card"><form class="form" data-report data-draft>
    <label>${L('Co nie działa?', 'What isn’t working?')}<textarea name="msg" rows="5" maxlength="2000" required placeholder="${L('np. Klikam Zakupy w menu i wraca mnie na Dziś', 'e.g. I tap Shopping in the menu and it takes me back to Today')}">${esc(draft.msg)}</textarea></label>
    ${u ? '' : `<label>${L('E-mail, jeśli chcesz odpowiedź', 'Email, if you’d like a reply')}<input name="contact" type="email" maxlength="200" autocomplete="email" placeholder="${L('np. ola@poczta.pl', 'e.g. sam@mail.com')}" value="${esc(draft.contact)}"></label>`}
    <div class="form-actions"><button type="button" class="btn ghost" data-report-copy hidden>${L('Skopiuj treść', 'Copy the text')}</button><button class="btn">${L('Wyślij zgłoszenie', 'Send report')}</button></div>
  </form></section>
  <section class="card"><h3>${L('Co jeszcze wyślemy', 'What else we’ll send')}</h3>
    <p class="muted small">${u ? L(`Twój adres ${esc(u.email)} i dane poniżej. Wpisów z aplikacji nie wysyłamy.`, `Your address ${esc(u.email)} and the details below. We don’t send your entries.`) : L('Dane poniżej. Wpisów z aplikacji nie wysyłamy.', 'The details below. We don’t send your entries.')}</p>
    <div data-report-info></div></section>`;
}
export function bindReport(el, ctx) {
  const f = el.querySelector('[data-report]');
  if (!f) return;
  const copy = f.querySelector('[data-report-copy]'), btn = f.querySelector('.btn:not(.ghost)');
  info().then((i) => { const box = el.querySelector('[data-report-info]'); if (box) box.innerHTML = infoHtml(i); });
  f.addEventListener('input', (e) => { draft[e.target.name] = e.target.value; });
  copy.onclick = async () => {
    const i = await info();
    try { await navigator.clipboard.writeText(`${draft.msg}\n\n${Object.entries(LABELS()).filter(([k]) => i[k]).map(([k, l]) => `${l}: ${i[k]}`).join('\n')}`); toast(L('Skopiowano', 'Copied')); } catch { toast(L('Nie udało się skopiować', 'Couldn’t copy')); }
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    if (!draft.msg.trim()) { f.msg.focus(); return; }
    btn.disabled = true;
    try {
      await db.rpc('report_problem', { p_msg: draft.msg.trim(), p_contact: draft.contact.trim() || null, p_info: await info() });
      draft.msg = ''; draft.contact = '';
      toast(L('Wysłano. Dzięki za zgłoszenie!', 'Sent. Thanks for letting us know!'), 4000);
      ctx.rerender();
    } catch (err) {
      btn.disabled = false; copy.hidden = false;
      toast(/limit/.test(err.message) ? L('Dużo zgłoszeń jak na jeden dzień. Spróbuj jutro.', 'That’s a lot of reports for one day. Try again tomorrow.')
        : !navigator.onLine ? L('Nie masz internetu. Tekst zostaje, wyślij go później.', 'You’re offline. Your text stays here, send it later.')
          : L('Nie udało się wysłać. Tekst zostaje, możesz go też skopiować.', 'Couldn’t send it. Your text stays here, and you can copy it too.'), 6000);
    }
  };
}

// ---------- Admin ----------
export const reports = { rows: null, err: '' };
export const openReports = () => (reports.rows || []).filter((r) => !r.done).length;
export async function loadReports() {
  try { reports.rows = await db.rpc('admin_reports'); reports.err = ''; }
  catch (e) { reports.rows = null; reports.err = /admin_reports|schema cache|function/i.test(e.message) ? L('Najpierw uruchom w Supabase SQL z pliku supabase/schema.sql, sekcja 9.', 'First run the SQL from supabase/schema.sql, section 9, in Supabase.') : e.message; }
}
export function reportsHtml() {
  if (!reports.rows) return `<div class="card"><p class="${reports.err ? 'late' : 'muted small'}">${reports.err ? esc(reports.err) : L('Wczytywanie…', 'Loading…')}</p></div>`;
  if (!reports.rows.length) return `<div class="card"><p class="muted">${L('Nie ma jeszcze żadnych zgłoszeń.', 'No reports yet.')}</p></div>`;
  const when = (t) => new Date(t).toLocaleString(document.documentElement.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return reports.rows.map((r) => `<section class="card rep-card${r.done ? ' done' : ''}">
    <div class="rep-h"><b>${esc(r.email || L('Bez konta', 'No account'))}</b><small class="muted">${when(r.created_at)}</small></div>
    <p>${esc(r.message)}</p>${infoHtml(r.info)}
    <div class="form-actions left"><button type="button" class="btn ghost sm" data-rep-done="${r.id}" data-v="${r.done ? '' : '1'}">${r.done ? L('Otwórz ponownie', 'Reopen') : `${icon('check', 16)} ${L('Załatwione', 'Done')}`}</button></div></section>`).join('');
}
export const setReportDone = (id, done) => db.rpc('admin_report_done', { rid: id, val: done });
