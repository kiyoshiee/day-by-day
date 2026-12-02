// Widok "Muzyka": Last.fm – piosenka dnia z oceną, mapa słuchania, statystyki, top wykonawcy/utwory, ocenione piosenki.
import * as db from '../db.js';
import * as M from '../model.js';
import * as MU from '../music.js';
import { yearHeatmap } from '../charts.js';
import { icon, openModal, closeModal, toast } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, sum } from '../util.js';
import { L, plural } from '../i18n.js';

const plays = (n) => `${n.toLocaleString()} ${plural(n, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}`;
const PERIODS = () => [['7day', L('7 dni', '7 days')], ['1month', L('Miesiąc', 'Month')], ['12month', L('Rok', 'Year')], ['overall', L('Zawsze', 'All time')]];

export function render(p) {
  const t = today();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  const head = `<header class="page-head"><div><p class="eyebrow">Last.fm</p><h1>${esc(M.pageTitle('muzyka', L('Muzyka', 'Music')))}</h1></div>
    <div class="head-actions">${MU.ready() ? `<button class="btn ghost" data-action="sync">${icon('sync', 18)} ${L('Odśwież', 'Refresh')}</button>` : ''}<button class="btn ghost" data-action="cfg">${icon('settings', 18)} Last.fm</button></div></header>`;
  if (!MU.ready()) return head + setupCard();
  const recs = db.list('music').map((r) => r.data).filter((r) => r.date).sort((a, b) => b.date.localeCompare(a.date));
  const byDate = Object.fromEntries(recs.map((r) => [r.date, r]));
  const sumFrom = (from) => sum(recs.filter((r) => r.date >= from).map((r) => r.plays || 0));
  const y = Number(p.y) || Number(t.slice(0, 4));
  const yearPlays = recs.filter((r) => r.date.startsWith(String(y))).map((r) => r.plays || 0);
  const maxP = Math.max(1, ...yearPlays);
  const years = [...new Set(recs.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const rated = recs.filter((r) => r.rating && MU.songOf(r)).sort((a, b) => b.rating - a.rating || b.date.localeCompare(a.date)).slice(0, 30);
  const r = byDate[d];
  const syncedAt = MU.cfg().syncedAt;
  return `${head}
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Dziś', 'Today')}</small><strong>${(byDate[t]?.plays || 0).toLocaleString()}</strong><span class="muted small">${L('odsłuchań', 'plays')}</span></div>
    <div class="card kpi"><small>${L('Ten tydzień', 'This week')}</small><strong>${sumFrom(weekStart(t)).toLocaleString()}</strong><span class="muted small">${L('odsłuchań', 'plays')}</span></div>
    <div class="card kpi"><small>${L('Ten rok', 'This year')}</small><strong>${sumFrom(`${t.slice(0, 4)}-01-01`).toLocaleString()}</strong><span class="muted small">${recs.filter((x) => x.date.startsWith(t.slice(0, 4)) && x.plays).length} ${L('dni z muzyką', 'days with music')}</span></div>
    <div class="card kpi"><small>${L('Łącznie', 'All time')}</small><strong>${sum(recs.map((x) => x.plays || 0)).toLocaleString()}</strong><span class="muted small">${syncedAt ? `${L('odświeżono', 'updated')} ${new Date(syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span></div>
  </div>
  <div class="grid-2 mu-top">
    <div class="stack">
      <div class="mu-daynav"><a class="icon-btn" href="#/muzyka?d=${addDays(d, -1)}">${icon('left')}</a><b>${d === t ? L('Dziś', 'Today') : fmtDate(d)}</b><a class="icon-btn${d >= t ? ' disabled' : ''}" href="#/muzyka?d=${addDays(d, 1)}">${icon('right')}</a></div>
      ${MU.songCard(d)}
      ${r?.tracks?.length > 1 ? `<section class="card"><h3>${L('Tego dnia słuchane', 'Played that day')}</h3><ul class="mu-list">${r.tracks.map((s, i) => `<li>${MU.coverHtml(s, 38)}<span class="mu-meta"><b>${esc(s.t)}</b><small class="muted">${esc(s.a)} · ${s.n}×</small></span><button class="btn ghost sm" data-pick="${i}">${L('Piosenka dnia', 'Song of the day')}</button></li>`).join('')}</ul></section>` : ''}
    </div>
    <section class="card"><div class="row-between"><h3>${L('Najczęściej', 'Top')}</h3><div class="seg sm" data-period>${PERIODS().map(([k, l], i) => `<a href="#" data-per="${k}" class="${i === 0 ? 'on' : ''}">${l}</a>`).join('')}</div></div>
      <div data-top><p class="muted small">${L('Wczytuję…', 'Loading…')}</p></div></section>
  </div>
  <section class="panel-dark heat-wrap"><div class="heat-head"><h3>${L('Mapa słuchania', 'Listening map')} ${y}</h3>${years.length > 1 ? `<div class="year-chips">${years.map((yy) => `<a class="chip sm${Number(yy) === y ? ' on' : ''}" href="#/muzyka?y=${yy}">${yy}</a>`).join('')}</div>` : ''}</div>
    ${yearHeatmap(y, (dd) => { const n = byDate[dd]?.plays || 0; return n ? Math.max(0.2, Math.min(1, n / maxP)) : 0; }, { color: '#e11d48', onClickAttr: 'mu-day', titleFn: (dd) => `${fmtDate(dd)}: ${byDate[dd]?.plays || 0}${MU.songOf(byDate[dd]) ? ' · ' + MU.songOf(byDate[dd]).t : ''}` })}</section>
  <section class="card"><h3>${L('Ocenione piosenki dnia', 'Rated songs of the day')} <span class="muted">${rated.length}</span></h3>
    ${rated.length ? `<ul class="mu-list mu-rated">${rated.map((x) => { const s = MU.songOf(x); return `<li><a href="#/muzyka?d=${x.date}">${MU.coverHtml(s, 38)}<span class="mu-meta"><b>${esc(s.t)}</b><small class="muted">${esc(s.a)} · ${fmtDate(x.date)}</small></span><span class="mu-rt">${'★'.repeat(x.rating)}</span></a></li>`; }).join('')}</ul>`
      : `<p class="muted small">${L('Oceniaj piosenkę dnia gwiazdkami – tu zbierze się lista ulubionych.', 'Rate the song of the day with stars – your favourites collect here.')}</p>`}</section>`;
}

function setupCard() {
  return `<section class="card"><h2>${icon('music', 20)} ${L('Połącz Last.fm', 'Connect Last.fm')}</h2>
    <ol class="steps">
      <li>${L('Na <a href="https://www.last.fm/settings/applications" target="_blank" rel="noopener">last.fm → Ustawienia → Aplikacje</a> połącz Spotify (scrobblowanie) – od tej chwili Last.fm zapisuje, czego słuchasz.', 'On <a href="https://www.last.fm/settings/applications" target="_blank" rel="noopener">last.fm → Settings → Applications</a> connect Spotify (scrobbling) – from then on Last.fm records what you play.')}</li>
      <li>${L('Utwórz klucz API: <a href="https://www.last.fm/api/account/create" target="_blank" rel="noopener">last.fm/api/account/create</a> (nazwa dowolna, pola „Callback” nie trzeba wypełniać). Skopiuj „API key”.', 'Create an API key: <a href="https://www.last.fm/api/account/create" target="_blank" rel="noopener">last.fm/api/account/create</a> (any name, “Callback” can stay empty). Copy the “API key”.')}</li>
      <li>${L('Kliknij „Last.fm” powyżej, wpisz nazwę użytkownika i klucz. Pierwsze pobranie całej historii może potrwać kilka minut.', 'Click “Last.fm” above, enter your username and the key. The first download of your whole history can take a few minutes.')}</li>
    </ol></section>`;
}

function cfgModal(ctx) {
  const c = MU.cfg();
  openModal(`<h2>Last.fm</h2><form class="form">
    <label>${L('Nazwa użytkownika', 'Username')}<input name="user" value="${esc(c.user || '')}" required autocomplete="off"></label>
    <label>API key<input name="key" value="${esc(c.key || '')}" required autocomplete="off" spellcheck="false"></label>
    <p class="muted small">${L('To publiczny klucz do odczytu (nie hasło). „Shared secret” nie jest potrzebny – nie wpisuj go.', 'This is a public read-only key (not a password). The “Shared secret” isn’t needed – don’t enter it.')}</p>
    <div class="form-actions">${c.user ? `<button type="button" class="btn ghost danger" data-off>${L('Odłącz', 'Disconnect')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('[data-off]')?.addEventListener('click', async () => { await db.saveSettings({ ...M.settings(), musicCfg: null }); closeModal(); ctx.rerender(); });
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const f = e.target.elements, user = f.user.value.trim(), key = f.key.value.trim();
        const same = c.user === user;
        await db.saveSettings({ ...M.settings(), musicCfg: { user, key, syncedTo: same ? c.syncedTo || 0 : 0 } });
        try { await MU.api('user.getinfo'); } catch (err) { toast(L(`Last.fm: ${err.message}`, `Last.fm: ${err.message}`), 6000); return; }
        closeModal(); runSync(ctx);
      };
    },
  });
}

async function runSync(ctx) {
  const t = toast(L('Pobieram z Last.fm…', 'Fetching from Last.fm…'), 600000);
  try {
    const n = await MU.sync((pg, pages) => { if (t?.querySelector) t.textContent = L(`Pobieram z Last.fm… ${pg}/${pages}`, `Fetching from Last.fm… ${pg}/${pages}`); });
    t?.remove?.(); toast(L(`Gotowe: zaktualizowano dni: ${n}`, `Done: ${n} days updated`));
  } catch (err) { t?.remove?.(); toast(`Last.fm: ${err.message}`, 6000); }
  ctx.rerender();
}

const topCache = {};
async function loadTop(el, per) {
  const box = el.querySelector('[data-top]'); if (!box) return;
  try {
    const key = per;
    if (!topCache[key]) {
      const [a, t] = await Promise.all([MU.api('user.gettopartists', { period: per, limit: 8 }), MU.api('user.gettoptracks', { period: per, limit: 8 })]);
      topCache[key] = { a: a.topartists?.artist || [], t: t.toptracks?.track || [] };
    }
    const { a, t } = topCache[key];
    const max = (l) => Math.max(1, ...l.map((x) => Number(x.playcount) || 0));
    const row = (name, sub, n, m) => `<li><span class="mu-meta"><b>${esc(name)}</b>${sub ? `<small class="muted">${esc(sub)}</small>` : ''}</span><span class="mu-bar"><span style="width:${Math.round((n / m) * 100)}%"></span></span><small class="mu-n">${Number(n).toLocaleString()}</small></li>`;
    box.innerHTML = `<h4 class="mu-h">${L('Wykonawcy', 'Artists')}</h4><ul class="mu-top-list">${a.map((x) => row(x.name, '', x.playcount, max(a))).join('') || `<li class="muted small">–</li>`}</ul>
      <h4 class="mu-h">${L('Utwory', 'Tracks')}</h4><ul class="mu-top-list">${t.map((x) => row(x.name, x.artist?.name, x.playcount, max(t))).join('') || `<li class="muted small">–</li>`}</ul>`;
  } catch (err) { box.innerHTML = `<p class="small late">Last.fm: ${esc(err.message)}</p>`; }
}

export function mount(el, p, ctx) {
  const t = today();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  if (MU.ready()) {
    loadTop(el, '7day');
    MU.syncIfStale().then((n) => { if (n) ctx.rerender(); });
  }
  MU.bindRating(el, () => ctx.rerender());
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-action],[data-per],[data-pick]'); if (!a) return;
    if (a.dataset.per) {
      e.preventDefault();
      a.parentElement.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x === a));
      el.querySelector('[data-top]').innerHTML = `<p class="muted small">${L('Wczytuję…', 'Loading…')}</p>`;
      loadTop(el, a.dataset.per);
    } else if (a.dataset.pick) {
      const s = MU.dayRec(d)?.tracks?.[Number(a.dataset.pick)];
      if (s) { await MU.pick(d, s); ctx.rerender(); }
    } else if (a.dataset.action === 'cfg') cfgModal(ctx);
    else if (a.dataset.action === 'sync') runSync(ctx);
    else if (a.dataset.action === 'mu-day') ctx.go('muzyka', { d: a.dataset.date });
  });
}
