// Widok "Muzyka": ListenBrainz – piosenka dnia z oceną, mapa słuchania, statystyki, top wykonawcy/utwory, ocenione piosenki.
import * as db from '../db.js';
import * as M from '../model.js';
import * as MU from '../music.js';
import { yearHeatmap, barChart } from '../charts.js';
import { icon, openModal, closeModal, toast } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, sum } from '../util.js';
import { L, plural } from '../i18n.js';

const plays = (n) => `${n.toLocaleString()} ${plural(n, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}`;
const PERIODS = () => [['week', L('Tydzień', 'Week')], ['month', L('Miesiąc', 'Month')], ['year', L('Rok', 'Year')], ['all_time', L('Zawsze', 'All time')]];

export function render(p) {
  const t = today();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  const head = `<header class="page-head"><div><p class="eyebrow">ListenBrainz</p><h1>${esc(M.pageTitle('muzyka', L('Muzyka', 'Music')))}</h1></div>
    <div class="head-actions">${MU.ready() ? `<button class="btn ghost" data-action="sync">${icon('sync', 18)} ${L('Odśwież', 'Refresh')}</button>` : ''}<button class="btn ghost" data-action="cfg">${icon('settings', 18)} ListenBrainz</button></div></header>`;
  if (!MU.ready()) return head + setupCard();
  const recs = db.list('music').map((r) => r.data).filter((r) => r.date).sort((a, b) => b.date.localeCompare(a.date));
  const byDate = Object.fromEntries(recs.map((r) => [r.date, r]));
  const sumFrom = (from) => sum(recs.filter((r) => r.date >= from).map((r) => r.plays || 0));
  const y = Number(p.y) || Number(t.slice(0, 4));
  const yearPlays = recs.filter((r) => r.date.startsWith(String(y))).map((r) => r.plays || 0);
  const maxP = Math.max(1, ...yearPlays);
  const years = [...new Set(recs.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const rsort = p.rs === 'date' ? 'date' : 'score';
  const rated = recs.filter((r) => r.rating && MU.rateOf(r)).sort((a, b) => (rsort === 'score' ? b.rating - a.rating : 0) || b.date.localeCompare(a.date));
  const dist = [...Array(10)].map((_, i) => rated.filter((r) => r.rating === i + 1).length);
  const r = byDate[d];
  const syncedAt = MU.cfg().syncedAt;
  return `${head}
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Dziś', 'Today')}</small><strong>${(byDate[t]?.plays || 0).toLocaleString()}</strong><span class="muted small">${L('odsłuchań', 'plays')}</span></div>
    <div class="card kpi"><small>${L('Ten tydzień', 'This week')}</small><strong>${sumFrom(weekStart(t)).toLocaleString()}</strong><span class="muted small">${L('odsłuchań', 'plays')}</span></div>
    <div class="card kpi"><small>${L('Ten rok', 'This year')}</small><strong>${sumFrom(`${t.slice(0, 4)}-01-01`).toLocaleString()}</strong><span class="muted small">${((n) => `${n} ${plural(n, "dzień z muzyką", "dni z muzyką", "dni z muzyką", ["day with music", "days with music"])}`)(recs.filter((x) => x.date.startsWith(t.slice(0, 4)) && x.plays).length)}</span></div>
    <div class="card kpi"><small>${L('Łącznie', 'All time')}</small><strong>${sum(recs.map((x) => x.plays || 0)).toLocaleString()}</strong><span class="muted small">${syncedAt ? `${L('odświeżono', 'updated')} ${new Date(syncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</span></div>
  </div>
  <div class="grid-2 mu-top">
    <div class="stack">
      <div class="mu-daynav"><a class="icon-btn" href="#/muzyka?d=${addDays(d, -1)}">${icon('left')}</a><span class="mu-dpick"><b>${d === t ? L('Dziś', 'Today') : fmtDate(d)}</b><label class="icon-btn date-pick" aria-label="${L('Wybierz dzień', 'Pick a day')}">${icon('calendar', 18)}<input type="date" value="${d}" max="${t}" data-mu-date></label></span><a class="icon-btn${d >= t ? ' disabled' : ''}" href="#/muzyka?d=${addDays(d, 1)}">${icon('right')}</a></div>
      ${MU.songCard(d)}
      ${r?.tracks?.length > 1 ? `<details class="card mu-played"><summary><h3>${L('Tego dnia słuchane', 'Played that day')} <span class="muted">${r.tracks.length}</span></h3></summary><ul class="mu-list">${r.tracks.map((s, i) => `<li>${MU.coverHtml(s, 38)}<span class="mu-meta"><b>${esc(s.t)}</b><small class="muted">${esc(s.a)}</small></span>${MU.spotifyHtml(s)}<small class="mu-cnt">${s.n}×</small><button class="btn ghost sm" data-pick="${i}">${L('Piosenka dnia', 'Song of the day')}</button></li>`).join('')}</ul></details>` : ''}
    </div>
    <section class="card"><div class="row-between"><h3>${L('Najczęściej', 'Top')}</h3><div class="seg sm" data-period>${PERIODS().map(([k, l], i) => `<a href="#" data-per="${k}" class="${i === 0 ? 'on' : ''}">${l}</a>`).join('')}</div></div>
      <div data-top><p class="muted small">${L('Wczytuję…', 'Loading…')}</p></div></section>
  </div>
  <section class="panel-dark heat-wrap"><div class="heat-head"><h3>${L('Mapa słuchania', 'Listening map')} ${y}</h3>${years.length > 1 ? `<div class="year-chips">${years.map((yy) => `<a class="chip sm${Number(yy) === y ? ' on' : ''}" href="#/muzyka?y=${yy}">${yy}</a>`).join('')}</div>` : ''}</div>
    ${yearHeatmap(y, (dd) => { const n = byDate[dd]?.plays || 0; return n ? Math.max(0.2, Math.min(1, n / maxP)) : 0; }, { color: '#e11d48', onClickAttr: 'mu-day', titleFn: (dd) => `${fmtDate(dd)}: ${byDate[dd]?.plays || 0}${MU.songOf(byDate[dd]) ? ' · ' + MU.songOf(byDate[dd]).t : ''}` })}</section>
  <section class="card mu-rated-card"><div class="row-between"><h3>${L('Ocenione piosenki', 'Rated songs')} <span class="muted">${rated.length}</span></h3>${rated.length > 1 ? `<div class="seg sm" data-rsort>${[['score', L('Ocena', 'Score')], ['date', L('Data', 'Date')]].map(([k, l]) => `<a href="#/muzyka?${new URLSearchParams({ ...(p.d ? { d: p.d } : {}), rs: k })}" class="${rsort === k ? 'on' : ''}">${l}</a>`).join('')}</div>` : ''}</div>
    ${rated.length ? `<div class="mu-rated-grid"><div><h4 class="mu-h">${L('Rozkład ocen', 'Score distribution')}</h4>${barChart({ values: dist, labels: dist.map((_, i) => String(i + 1)), color: '#e11d48', fmt: (v) => (v ? v : ''), height: 150, tips: dist.map((v, i) => `${i + 1}/10: ${v}`) })}
        <p class="muted small">${L('Średnia', 'Average')}: <b>${(sum(rated.map((x) => x.rating)) / rated.length).toFixed(1)}</b>/10</p></div>
      <div class="adm-table-wrap"><table class="adm-table mu-table"><thead><tr><th>${L('Data', 'Date')}</th><th>${L('Utwór', 'Track')}</th><th>${L('Wykonawca', 'Artist')}</th><th>${L('Ocena', 'Score')}</th></tr></thead><tbody>
        ${rated.map((x) => { const s = MU.rateOf(x); return `<tr data-go="${x.date}"><td>${fmtDate(x.date)}</td><td><b>${esc(s.t)}</b></td><td class="muted">${esc(s.a)}</td><td><span class="mu-badge" style="--s:${x.rating}">${x.rating}</span></td></tr>`; }).join('')}
      </tbody></table></div></div>`
      : `<p class="muted small">${L('Codziennie losuje się jedna piosenka z tego dnia do oceny w skali 1–10 – tu zbierze się tabela i rozkład ocen.', 'Every day a random song from that day comes up for a 1–10 rating – a table and the score distribution will collect here.')}</p>`}</section>`;
}

function setupCard() {
  const A = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  return `<section class="card"><h2>${icon('music', 20)} ${L('Połącz ListenBrainz', 'Connect ListenBrainz')}</h2>
    <p class="muted small">${L('ListenBrainz to darmowy, otwarty odpowiednik Last.fm. Zapisuje, czego słuchasz na Spotify, a ta zakładka robi z tego piosenkę dnia, mapę i statystyki. Klucz API nie jest potrzebny.', 'ListenBrainz is a free, open alternative to Last.fm. It records what you play on Spotify, and this tab turns it into a song of the day, a map and stats. No API key needed.')}</p>
    <ol class="steps">
      <li>${L(`Załóż konto na ${A('https://listenbrainz.org/login/', 'listenbrainz.org')} (logowanie przez MusicBrainz – „Create account”, potem potwierdź e-mail).`, `Create an account at ${A('https://listenbrainz.org/login/', 'listenbrainz.org')} (sign-in goes through MusicBrainz – “Create account”, then confirm the email).`)}</li>
      <li>${L(`Wejdź w ${A('https://listenbrainz.org/settings/music-services/details/', 'Settings → Connect services')} i przy Spotify wybierz <b>Record listening history</b>, potem zaloguj się do Spotify. Od teraz każdy utwór zapisze się sam.`, `Go to ${A('https://listenbrainz.org/settings/music-services/details/', 'Settings → Connect services')} and for Spotify choose <b>Record listening history</b>, then sign in to Spotify. From now on every track is saved automatically.`)}</li>
      <li>${L(`Starsza historia (opcjonalnie): ${A('https://listenbrainz.org/settings/import/', 'Settings → Import')} – z Last.fm (wystarczy nazwa użytkownika) albo z pliku z danymi Spotify („Extended streaming history” z ustawień prywatności Spotify).`, `Older history (optional): ${A('https://listenbrainz.org/settings/import/', 'Settings → Import')} – from Last.fm (just the username) or from your Spotify data file (“Extended streaming history” from Spotify’s privacy settings).`)}</li>
      <li>${L('Kliknij „ListenBrainz” powyżej i wpisz swoją nazwę użytkownika. Pierwsze pobranie całej historii może potrwać kilka minut.', 'Click “ListenBrainz” above and enter your username. The first download of your whole history can take a few minutes.')}</li>
    </ol>
    <p class="muted small">${L('Spotify wysyła do ListenBrainz utwory z kilkuminutowym opóźnieniem. Statystyki „Najczęściej” ListenBrainz liczy raz na dobę.', 'Spotify sends tracks to ListenBrainz with a few minutes’ delay. The “Top” stats are computed by ListenBrainz once a day.')}</p></section>`;
}

function cfgModal(ctx) {
  const c = MU.cfg();
  openModal(`<h2>ListenBrainz</h2><form class="form">
    <label>${L('Nazwa użytkownika ListenBrainz', 'ListenBrainz username')}<input name="user" value="${esc(c.user || '')}" required autocomplete="off" spellcheck="false" placeholder="${L('np. jan_kowalski', 'e.g. jane_doe')}"></label>
    <p class="muted small">${L('Wystarczy nazwa – odsłuchy na ListenBrainz są publiczne, więc hasło ani klucz nie są potrzebne.', 'The username is enough – listens on ListenBrainz are public, so no password or key is needed.')}</p>
    <div class="form-actions">${c.user ? `<button type="button" class="btn ghost danger" data-off>${L('Odłącz', 'Disconnect')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('[data-off]')?.addEventListener('click', async () => { await db.saveSettings({ ...M.settings(), musicCfg: null }); closeModal(); ctx.rerender(); });
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const user = e.target.elements.user.value.trim().replace(/^.*listenbrainz\.org\/user\//, '').replace(/\/.*$/, '');
        const prev = M.settings().musicCfg;
        await db.saveSettings({ ...M.settings(), musicCfg: { user, syncedTo: c.user === user ? c.syncedTo || 0 : 0, v: c.user === user ? c.v : 0 } });
        try { await MU.listenCount(); }
        catch (err) { await db.saveSettings({ ...M.settings(), musicCfg: prev }); toast(L(`Nie znalazłem użytkownika „${user}” na ListenBrainz.`, `Couldn’t find user “${user}” on ListenBrainz.`), 6000); return; }
        closeModal(); runSync(ctx);
      };
    },
  });
}

async function runSync(ctx) {
  const t = toast(L('Pobieram z ListenBrainz…', 'Fetching from ListenBrainz…'), 600000);
  try {
    const n = await MU.sync((pg, got) => { if (t) t.textContent = L(`Pobieram z ListenBrainz… ${got.toLocaleString()} odsłuchań`, `Fetching from ListenBrainz… ${got.toLocaleString()} listens`); });
    t?.remove?.(); toast(L(`Gotowe: zaktualizowano dni: ${n}`, `Done: ${n} days updated`));
  } catch (err) { t?.remove?.(); toast(`ListenBrainz: ${err.message}`, 6000); }
  ctx.rerender();
}

const topCache = {};
async function loadTop(el, per) {
  const box = el.querySelector('[data-top]'); if (!box) return;
  try {
    const key = per;
    if (!topCache[key]) {
      const [a, t] = await Promise.all([MU.top('artists', per), MU.top('recordings', per)]);
      topCache[key] = { a: a.map((x) => ({ name: x.artist_name, playcount: x.listen_count })), t: t.map((x) => ({ name: x.track_name, artist: { name: x.artist_name }, playcount: x.listen_count })) };
    }
    const { a, t } = topCache[key];
    if (!a.length && !t.length) { box.innerHTML = `<p class="muted small">${L('ListenBrainz liczy statystyki raz na dobę – pojawią się tu najpóźniej jutro.', 'ListenBrainz computes stats once a day – they’ll show up here by tomorrow.')}</p>`; return; } const max = (l) => Math.max(1, ...l.map((x) => Number(x.playcount) || 0));
    const row = (name, sub, n, m) => `<li><span class="mu-meta"><b>${esc(name)}</b>${sub ? `<small class="muted">${esc(sub)}</small>` : ''}</span><span class="mu-bar"><span style="width:${Math.round((n / m) * 100)}%"></span></span><small class="mu-n">${Number(n).toLocaleString()}</small></li>`;
    box.innerHTML = `<h4 class="mu-h">${L('Wykonawcy', 'Artists')}</h4><ul class="mu-top-list">${a.map((x) => row(x.name, '', x.playcount, max(a))).join('') || `<li class="muted small">–</li>`}</ul>
      <h4 class="mu-h">${L('Utwory', 'Tracks')}</h4><ul class="mu-top-list">${t.map((x) => row(x.name, x.artist?.name, x.playcount, max(t))).join('') || `<li class="muted small">–</li>`}</ul>`;
  } catch (err) { box.innerHTML = `<p class="small late">ListenBrainz: ${esc(err.message)}</p>`; }
}

export function mount(el, p, ctx) {
  const t = today();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  if (MU.ready()) {
    loadTop(el, 'week');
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
  el.addEventListener('change', (e) => { if (e.target.matches('[data-mu-date]') && e.target.value) ctx.go('muzyka', { d: e.target.value }); });
  el.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-go]'); if (tr) ctx.go('muzyka', { d: tr.dataset.go });
  });
}
