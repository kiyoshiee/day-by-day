// Widok "Muzyka": ListenBrainz – piosenka dnia z oceną, mapa słuchania, statystyki, top wykonawcy/utwory, ocenione piosenki.
import * as db from '../db.js';
import * as M from '../model.js';
import * as MU from '../music.js';
import { yearHeatmap, barChart } from '../charts.js';
import { icon, todayBtn, sortTh, sortableTable, openModal, closeModal, toast, emptyState } from '../ui.js';
import { addDays, weekStart, fmtDate, esc, sum, iso, MONTHS_SHORT } from '../util.js';
import { L, plural, locale } from '../i18n.js';

const plays = (n) => `${n.toLocaleString(locale())} ${plural(n, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}`;
// Ocenione piosenki: po 10 w tabeli, „Pokaż więcej” odsłania kolejne (bez przeładowania widoku)
const PAGE = 10;
const shortDate = (d, t) => new Date(`${d}T12:00`).toLocaleDateString(locale(), { day: 'numeric', month: 'short', ...(d.slice(0, 4) !== t.slice(0, 4) ? { year: '2-digit' } : {}) });
// Najwyżej oceniani wykonawcy: średnia z ocen (każdy współwykonawca liczy się osobno), min. 2 oceny –
// a dopóki takich nie ma co najmniej 3, wszyscy ocenieni
function topArtistsHtml(rated) {
  const by = new Map();
  for (const x of rated) {
    const s = MU.rateOf(x);
    for (const a of new Set(MU.splitArtists(s?.a))) by.set(a, [...(by.get(a) || []), x.rating]);
  }
  let rows = [...by].map(([a, v]) => ({ a, n: v.length, avg: sum(v) / v.length }));
  const min2 = rows.filter((r) => r.n >= 2);
  const strict = min2.length >= 3;
  if (strict) rows = min2;
  rows = rows.sort((x, y) => y.avg - x.avg || y.n - x.n).slice(0, 5);
  if (rows.length < 2) return '';
  return `<h4 class="mu-h mu-h2">${L('Najwyżej oceniani wykonawcy', 'Top-rated artists')}${strict ? ` <small class="muted">${L('min. 2 oceny', '2+ ratings')}</small>` : ''}</h4>
    <ul class="mu-arts">${rows.map((r) => `<li><span class="mu-an" title="${esc(r.a)}">${esc(r.a)}</span><span class="mu-ab"><i style="width:${r.avg * 10}%;--s:${Math.round(r.avg)}"></i></span><b>${r.avg.toFixed(1).replace('.', L(',', '.'))}</b><small class="muted">${r.n}×</small></li>`).join('')}</ul>`;
}
const PERIODS = () => [['week', L('Tydzień', 'Week')], ['month', L('Miesiąc', 'Month')], ['year', L('Rok', 'Year')], ['all_time', L('Od początku', 'All time')]];

// Lista „Tego dnia słuchane”: w zapisie dnia jest 8 najczęstszych utworów, resztę „Pokaż wszystkie” dociąga z ListenBrainz
const playedRow = (s, i, hidden) => `<li${hidden ? ' hidden' : ''}>${MU.coverHtml(s, 38)}<span class="mu-meta"><b>${esc(s.t)}</b><small class="muted">${esc(s.a)}</small></span>${MU.spotifyHtml(s)}<small class="mu-cnt">${s.n}×</small><button class="btn ghost sm" data-pick="${i}">${L('Piosenka dnia', 'Song of the day')}</button></li>`;
const moreThanSaved = (r) => (r.plays || 0) > sum(r.tracks.map((x) => x.n || 0));

export function render(p) {
  const t = MU.musicToday();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  const head = `<header class="page-head"><div><p class="eyebrow">ListenBrainz</p><h1>${esc(M.pageTitle('muzyka', L('Muzyka', 'Music')))}</h1></div>
    <div class="head-actions">${MU.ready() ? `<button class="btn ghost" data-action="sync">${icon('sync', 18)} ${L('Odśwież', 'Refresh')}</button>` : ''}<button class="btn ghost" data-action="spotify-import">${icon('upload', 18)} ${L('Import ze Spotify', 'Import from Spotify')}</button><button class="icon-btn" data-action="cfg" aria-label="${L('Ustawienia ListenBrainz', 'ListenBrainz settings')}" title="${L('Ustawienia ListenBrainz', 'ListenBrainz settings')}">${icon('settings', 18)}</button></div></header>`;
  if (!MU.ready() && !db.list('music').length) return head + setupCard();
  const recs = db.list('music').map((r) => r.data).filter((r) => r.date).sort((a, b) => b.date.localeCompare(a.date));
  const byDate = Object.fromEntries(recs.map((r) => [r.date, r]));
  // Kafelki liczą się dla wybranego dnia: ten dzień, jego tydzień i rok
  const sumIn = (from, to) => sum(recs.filter((r) => r.date >= from && r.date <= to).map((r) => r.plays || 0));
  const w0 = weekStart(d), w1 = addDays(w0, 6), dy = d.slice(0, 4), dayN = byDate[d]?.plays || 0, weekN = sumIn(w0, w1);
  const mon = (x) => MONTHS_SHORT[Number(x.slice(5, 7)) - 1];
  const weekLabel = w0 === weekStart(t) ? L('Ten tydzień', 'This week') : `${Number(w0.slice(8))}${mon(w0) === mon(w1) ? '' : ` ${mon(w0)} `}–${mon(w0) === mon(w1) ? '' : ' '}${Number(w1.slice(8))} ${mon(w1)}`;
  const y = Number(p.y) || Number(p.d || !recs.length || recs[0].date >= dy ? dy : recs[0].date.slice(0, 4)); // w nowym roku bez odsłuchań: ostatni z danymi
  const yearPlays = recs.filter((r) => r.date.startsWith(String(y))).map((r) => r.plays || 0);
  const maxP = Math.max(1, ...yearPlays);
  const years = [...new Set(recs.map((r) => r.date.slice(0, 4)))].sort().reverse();
  const rated = recs.filter((r) => r.rating && MU.rateOf(r)); // kolejność ustawia sortowanie tabeli (klik w nagłówek)
  const dist = [...Array(10)].map((_, i) => rated.filter((r) => r.rating === i + 1).length);
  const r = MU.dayRec(d);
  const syncedAt = MU.cfg().syncedAt;
  return `${head}
  <div class="toolbar mu-daynav"><a class="icon-btn" href="#/muzyka?d=${addDays(d, -1)}" aria-label="${L('Poprzedni dzień', 'Previous day')}">${icon('left')}</a><span class="mu-dpick"><b>${d === t ? L('Dziś', 'Today') : matchMedia('(max-width: 690px)').matches ? `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : fmtDate(d)}</b><label class="icon-btn date-pick" aria-label="${L('Wybierz dzień', 'Pick a day')}">${icon('calendar', 18)}<input type="date" value="${d}" max="${t}" data-mu-date></label></span><a class="icon-btn${d >= t ? ' disabled' : ''}" href="#/muzyka?d=${addDays(d, 1)}" aria-label="${L('Następny dzień', 'Next day')}">${icon('right')}</a>${todayBtn('#/muzyka', d === t)}</div>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${d === t ? L('Dziś', 'Today') : fmtDate(d, false)}</small><strong>${dayN.toLocaleString(locale())}</strong><span class="muted small">${plural(dayN, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}</span></div>
    <div class="card kpi"><small>${weekLabel}</small><strong>${weekN.toLocaleString(locale())}</strong><span class="muted small">${plural(weekN, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}</span></div>
    <div class="card kpi"><small>${dy === t.slice(0, 4) ? L('Ten rok', 'This year') : L(`Rok ${dy}`, `Year ${dy}`)}</small><strong>${sumIn(`${dy}-01-01`, `${dy}-12-31`).toLocaleString(locale())}</strong><span class="muted small">${((n) => `${n} ${plural(n, "dzień z muzyką", "dni z muzyką", "dni z muzyką", ["day with music", "days with music"])}`)(recs.filter((x) => x.date.startsWith(dy) && x.plays).length)}</span></div>
    <div class="card kpi"><small>${L('Łącznie', 'All time')}</small><strong>${sum(recs.map((x) => x.plays || 0)).toLocaleString(locale())}</strong><span class="muted small">${syncedAt ? `${L('odświeżono', 'updated')} ${iso(new Date(syncedAt)) === t ? '' : `${fmtDate(iso(new Date(syncedAt)), false)}, `}${new Date(syncedAt).toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' })}` : ''}</span></div>
  </div>
  <div class="grid-2 mu-top">
    <div class="stack">
      ${MU.songCard(d, { choose: true })}
      ${r?.tracks?.length > 1 ? `<details class="card mu-played"${window.innerWidth > 820 ? ' open' : ''}><summary><h3>${L('Tego dnia słuchane', 'Played that day')} <span class="muted">${plays(r.plays || 0)}</span></h3></summary><ul class="mu-list">${r.tracks.map((s, i) => playedRow(s, i, i >= 5)).join('')}</ul>${r.tracks.length > 5 || moreThanSaved(r) ? `<button type="button" class="btn ghost sm" data-played-all>${L('Pokaż wszystkie', 'Show all')}</button>` : ''}</details>` : ''}
    </div>
    <section class="card tp-card"><div class="row-between"><h3>${L('Najczęściej', 'Top')}</h3><div class="seg sm" data-period>${PERIODS().map(([k, l], i) => `<a href="#" data-per="${k}" class="${i === 0 ? 'on' : ''}">${l}</a>`).join('')}</div></div>
      <div data-top><p class="muted small">${L('Wczytywanie…', 'Loading…')}</p></div></section>
  </div>
  <section class="panel-dark"><div class="heat-head"><h3>${L('Mapa słuchania', 'Listening map')} ${y}</h3>${years.length > 1 ? `<div class="year-chips">${years.map((yy) => `<a class="${Number(yy) === y ? 'on' : ''}" href="#/muzyka?y=${yy}">${yy}</a>`).join('')}</div>` : ''}</div>
    <div class="heat-wrap">${yearHeatmap(y, (dd) => { const n = byDate[dd]?.plays || 0; return n ? Math.max(0.2, Math.min(1, n / maxP)) : 0; }, { color: '#e11d48', onClickAttr: 'mu-day', titleFn: (dd) => `${fmtDate(dd)}: ${byDate[dd]?.plays || 0}${MU.songOf(byDate[dd]) ? ' · ' + MU.songOf(byDate[dd]).t : ''}` })}</div>
    <p class="heat-legend" style="--hc:#e11d48">${L('mniej', 'less')} <i style="opacity:.3"></i><i style="opacity:.55"></i><i style="opacity:.8"></i><i></i> ${L('więcej odsłuchań · dni z muzyką:', 'more plays · days with music:')} <b>${yearPlays.filter(Boolean).length}</b></p></section>
  <section class="card mu-rated-card"><div class="row-between"><h3>${L('Ocenione piosenki', 'Rated songs')} <span class="muted">${rated.length}</span></h3></div>
    ${rated.length ? `<div class="mu-rated-grid"><div><h4 class="mu-h">${L('Rozkład ocen', 'Rating distribution')}</h4>${barChart({ values: dist, labels: dist.map((_, i) => String(i + 1)), color: '#e11d48', fmt: (v) => (v ? v : ''), height: 150, tips: dist.map((v, i) => `${i + 1}/10: ${v}`) })}
        <p class="muted small">${L('Średnia', 'Average')}: <b>${(sum(rated.map((x) => x.rating)) / rated.length).toFixed(1).replace('.', L(',', '.'))}</b>/10</p>${topArtistsHtml(rated)}</div>
      <div class="mu-table-wrap"><table class="adm-table mu-table"><colgroup><col class="mu-c-date"><col class="mu-c-sp"><col><col class="mu-c-score"></colgroup><thead><tr>${sortTh('date', L('Data', 'Date'))}<th></th>${sortTh('track', L('Utwór', 'Track'))}${sortTh('score', L('Ocena', 'Rating'), 'num')}</tr></thead><tbody>
        ${rated.map((x, i) => { const s = MU.rateOf(x); return `<tr data-go="${x.date}" data-s-date="${x.date}" data-s-track="${esc(s.t)}" data-s-score="${x.rating}"${i >= PAGE ? ' hidden' : ''}><td class="mu-date">${shortDate(x.date, t)}</td><td class="mu-sp-td">${MU.spotifyHtml(s)}</td><td class="mu-track"><b title="${esc(s.t)}">${esc(s.t)}</b><small class="muted" title="${esc(s.a)}">${esc(s.a)}</small></td><td><button type="button" class="mu-badge" style="--s:${x.rating}" data-rerate="${x.date}" title="${L('Zmień ocenę', 'Change rating')}">${x.rating}</button></td></tr>`; }).join('')}
      </tbody></table>${rated.length > PAGE ? `<div class="mu-more"><button type="button" class="btn ghost sm" data-mu-more>${L('Pokaż więcej', 'Show more')}</button><small class="muted" data-mu-shown>${PAGE} / ${rated.length}</small></div>` : ''}</div></div>`
      : emptyState(L('Codziennie dostajesz jedną piosenkę z tego dnia do oceny od 1 do 10. Tu zobaczysz wszystkie oceny.', 'Every day you get one song from that day to rate from 1 to 10. All your ratings will be here.'))}</section>`;
}

function setupCard() {
  const A = (href, text) => `<a href="${href}" target="_blank" rel="noopener">${text}</a>`;
  return `<section class="card"><h3>${icon('music', 18)} ${L('Połącz ListenBrainz', 'Connect ListenBrainz')}</h3>
    <p class="muted small">${L('ListenBrainz to darmowy serwis, który zapisuje, czego słuchasz na Spotify. Stąd bierze się piosenka dnia, mapa i statystyki.', 'ListenBrainz is a free service that records what you play on Spotify. That’s where the song of the day, the map and the stats come from.')}</p>
    <ol class="steps">
      <li>${L(`Załóż konto na ${A('https://listenbrainz.org/login/', 'listenbrainz.org')} (logowanie przez MusicBrainz – „Create account”, potem potwierdź e-mail).`, `Create an account at ${A('https://listenbrainz.org/login/', 'listenbrainz.org')} (sign-in goes through MusicBrainz – “Create account”, then confirm the email).`)}</li>
      <li>${L(`Wejdź w ${A('https://listenbrainz.org/settings/music-services/details/', 'Settings → Connect services')} i przy Spotify wybierz <b>Record listening history</b>, potem zaloguj się do Spotify. Od teraz każdy utwór zapisze się sam. <b>Importu z Last.fm nie włączaj</b>, bo każda piosenka zapisze się dwa razy.`, `Go to ${A('https://listenbrainz.org/settings/music-services/details/', 'Settings → Connect services')} and for Spotify choose <b>Record listening history</b>, then sign in to Spotify. From now on every track is saved automatically. <b>Leave the Last.fm import off</b>, or every song will be saved twice.`)}</li>
      <li>${L('Starsza historia (opcjonalnie): „Import ze Spotify” u góry wczytuje plik z rozszerzoną historią odtwarzania Spotify.', 'Older history (optional): “Import from Spotify” at the top reads your Spotify extended streaming history file.')}</li>
      <li>${L('Podaj tu swoją nazwę użytkownika ListenBrainz. Pierwsze pobranie całej historii może potrwać kilka minut.', 'Enter your ListenBrainz username here. The first download of your whole history can take a few minutes.')}</li>
    </ol>
    <div class="form-actions left"><button class="btn" data-action="cfg">${icon('link', 16)} ${L('Połącz ListenBrainz', 'Connect ListenBrainz')}</button></div>
    <p class="muted small">${L('Spotify wysyła do ListenBrainz utwory z kilkuminutowym opóźnieniem. Statystyki „Najczęściej” ListenBrainz liczy raz na dobę.', 'Spotify sends tracks to ListenBrainz with a few minutes’ delay. The “Top” stats are computed by ListenBrainz once a day.')}</p></section>`;
}

function cfgModal(ctx) {
  const c = MU.cfg();
  openModal(`<h2>ListenBrainz</h2><form class="form">
    <label>${L('Nazwa użytkownika ListenBrainz', 'ListenBrainz username')}<input name="user" value="${esc(c.user || '')}" required autocomplete="off" spellcheck="false" placeholder="${L('np. jan_kowalski', 'e.g. jane_doe')}"></label>
    <p class="muted small">${L('Wystarczy nazwa – odsłuchy na ListenBrainz są publiczne, więc hasło ani klucz nie są potrzebne.', 'The username is enough – listens on ListenBrainz are public, so no password or key is needed.')}</p>
    <label>${L('Nowy dzień zaczyna się o', 'A new day starts at')}<select name="dayStart">${[0, 1, 2, 3, 4, 5, 6].map((h) => `<option value="${h}"${MU.dayStart() === h ? ' selected' : ''}>${h}:00</option>`).join('')}</select></label>
    <p class="muted small">${L('Piosenki słuchane przed tą godziną liczą się do poprzedniego dnia.', 'Songs played before this time count towards the previous day.')}</p>
    <p class="muted small">${L('W <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">ustawieniach ListenBrainz</a> zostaw połączone tylko Spotify. Z włączonym importem z Last.fm każda piosenka zapisuje się dwa razy.', 'In <a href="https://listenbrainz.org/settings/music-services/details/" target="_blank" rel="noopener">ListenBrainz settings</a> keep only Spotify connected. With the Last.fm import on, every song is saved twice.')}</p>
    <div class="form-actions">${c.user ? `<button type="button" class="btn ghost danger" data-off>${L('Odłącz', 'Disconnect')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      m.querySelector('[data-off]')?.addEventListener('click', async () => { if (!confirm(L('Odłączyć ListenBrainz? Zapisane dni i oceny zostają.', 'Disconnect ListenBrainz? Saved days and ratings stay.'))) return; await db.saveSettings({ ...M.settings(), musicCfg: null }); closeModal(); ctx.rerender(); toast(L('Odłączono', 'Disconnected')); });
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const user = e.target.elements.user.value.trim().replace(/^.*listenbrainz\.org\/user\//, '').replace(/\/.*$/, '');
        const prev = M.settings().musicCfg;
        await db.saveSettings({ ...M.settings(), musicCfg: { user, syncedTo: c.user === user ? c.syncedTo || 0 : 0, v: c.user === user ? c.v : 0, dayStart: Number(e.target.elements.dayStart.value), ds: c.ds || 0 } });
        try { await MU.listenCount(); }
        catch (err) {
          await db.saveSettings({ ...M.settings(), musicCfg: prev });
          toast(/404|not found|cannot find|doesn.t exist|no such/i.test(err.message) ? L(`Nie ma użytkownika „${user}” na ListenBrainz.`, `Couldn’t find user “${user}” on ListenBrainz.`) : `ListenBrainz: ${err.message}`, 6000); return;
        }
        closeModal(); runSync(ctx);
      };
    },
  });
}

async function runSync(ctx) {
  const t = toast(L('Pobieranie z ListenBrainz…', 'Fetching from ListenBrainz…'), 600000);
  try {
    const n = await MU.sync((pg, got) => { if (t) t.textContent = L(`Pobieranie z ListenBrainz… ${got.toLocaleString(locale())} ${plural(got, 'odsłuch', 'odsłuchy', 'odsłuchań')}`, `Fetching from ListenBrainz… ${got.toLocaleString(locale())} plays`); });
    t?.remove?.(); toast(L(`Gotowe – zaktualizowane dni: ${n}`, `Done – days updated: ${n}`));
  } catch (err) { t?.remove?.(); toast(`ListenBrainz: ${err.message}`, 6000); }
  ctx.rerender();
}

const topCache = {};
// Najczęściej słuchani: z ListenBrainz (dokładne) albo z własnych danych dziennych (np. po imporcie ze Spotify) –
// bierzemy to źródło, które ma więcej odsłuchań w danym okresie.
// Utwory z rankingu: różne zapisy wykonawców tej samej piosenki razem (MU.mergeSongs), 8 pierwszych
const mergeTop = (list) => MU.mergeSongs(list.map((x) => ({ t: x.name, a: x.artist, n: Number(x.playcount) || 0, img: x.img, url: x.url }))).slice(0, 8).map((x) => ({ name: x.t, artist: x.a, playcount: x.n, img: x.img, url: x.url }));
const PERIOD_DAYS = { week: 7, month: 30, year: 365, all_time: 100000 };
function localTop(per) {
  const from = per === 'all_time' ? '' : addDays(MU.musicToday(), -PERIOD_DAYS[per] + 1);
  const A = new Map(), T = new Map(), credits = MU.creditMap();
  for (const r of db.list('music')) {
    const x = r.data; if (!x.date || x.date < from) continue;
    for (const tr of x.tracks || []) {
      const tk = `${tr.a}\u0000${tr.t}`;
      const tt = T.get(tk) || { name: tr.t, artist: tr.a, playcount: 0, img: tr.img || '', url: tr.url || '' }; tt.playcount += tr.n; if (!tt.img && tr.img) tt.img = tr.img; if (!tt.url && tr.url) tt.url = tr.url; T.set(tk, tt);
    }
    // licznik wykonawców dnia: dokładny (nowsze dane, też utwory spoza 8 najczęstszych) albo z zapisanych utworów
    for (const [a, n] of Object.entries(MU.dayArts(x, credits))) { const aa = A.get(a) || { name: a, playcount: 0 }; aa.playcount += n; A.set(a, aa); }
  }
  return { a: mergeArtists([...A.values()]), t: mergeTop([...T.values()]) };
}
const hue = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const initials = (s) => String(s).split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const avatar = (name, size = 40) => { const u = MU.cachedImg('a', name); return `<span class="tp-av" data-art="${esc(name)}" style="--h:${hue(name)};width:${size}px;height:${size}px">${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${esc(initials(name))}</span>`; };
const artistLink = (name) => `<a class="mu-sp" href="${esc(MU.artistSpotifyUrl(name))}" target="_blank" rel="noopener" title="${L('Wykonawca w Spotify', 'Artist on Spotify')}" aria-label="Spotify"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1db954"/><path d="M6.5 9.3c3.6-1.1 7.9-.8 11.1 1M7.2 12.5c3-.9 6.4-.6 9.2.9M7.9 15.5c2.4-.6 4.9-.4 7.1.8" stroke="#000" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg></a>`;
const thumb = (x, size = 40) => { const u = x.img || MU.cachedImg('t', `${x.artist}\u0000${x.name}`) || ''; return `<span class="tp-cover" data-trk="${encodeURIComponent(`${x.artist}\u0000${x.name}`)}" style="--h:${hue(x.name + x.artist)};width:${size}px;height:${size}px">${u ? `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">` : ''}${icon('music', Math.round(size / 2.4))}</span>`; };
// Ten sam wykonawca pod dwoma wpisami (inny identyfikator w ListenBrainz albo inna pisownia) liczy się raz
function mergeArtists(list) {
  const m = new Map();
  for (const x of list) { const k = String(x.name).normalize('NFKC').replace(/\s+/g, ' ').trim().toLowerCase(), o = m.get(k); if (o) o.playcount += Number(x.playcount) || 0; else m.set(k, { ...x, playcount: Number(x.playcount) || 0 }); }
  return [...m.values()].sort((p, q) => q.playcount - p.playcount).slice(0, 8);
}
function topHtml(a, t) {
  const col = (list, isTrack) => {
    if (!list.length) return `<p class="muted small">–</p>`;
    const max = Math.max(1, ...list.map((x) => Number(x.playcount) || 0)), [h, ...rest] = list;
    const sp = (x) => (isTrack ? MU.spotifyHtml({ t: x.name, a: x.artist, url: x.url }) : artistLink(x.name));
    return `<div class="tp-hero" style="--h:${hue(isTrack ? h.name + h.artist : h.name)}">
        <span class="tp-rank1">1</span>${isTrack ? thumb(h, 64) : avatar(h.name, 64)}
        <span class="tp-hmeta"><b>${esc(h.name)}</b>${isTrack ? `<small>${esc(h.artist)}</small>` : ''}<span class="tp-plays">${Number(h.playcount).toLocaleString(locale())} ${plural(Number(h.playcount), 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}</span></span>${sp(h)}</div>
      <ol class="tp-rows">${rest.map((x, i) => `<li style="--w:${Math.max(6, Math.round((x.playcount / max) * 100))}%">
        <span class="tp-rk">${i + 2}</span>${isTrack ? thumb(x, 36) : avatar(x.name, 36)}
        <span class="tp-nm"><b>${esc(x.name)}</b>${isTrack ? `<small>${esc(x.artist)}</small>` : ''}</span>${sp(x)}<span class="tp-ct">${Number(x.playcount).toLocaleString(locale())}</span></li>`).join('')}</ol>`;
  };
  return `<div class="tp-grid"><div><h4 class="mu-h">${L('Wykonawcy', 'Artists')}</h4>${col(a, false)}</div><div><h4 class="mu-h">${L('Utwory', 'Tracks')}</h4>${col(t, true)}</div></div>`;
}
let topReq = 0; // tylko ostatnio wybrany okres może wypełnić kartę (szybkie przełączanie)
async function loadTop(el, per) {
  const box = el.querySelector('[data-top]'); if (!box) return;
  const my = ++topReq;
  let lb = { a: [], t: [] }, err = null;
  if (MU.ready()) {
    try {
      if (!topCache[per]) {
        const [a, t] = await Promise.all([MU.top('artists', per, 16), MU.top('recordings', per, 100)]);
        topCache[per] = { a: mergeArtists(a.map((x) => ({ name: x.artist_name, playcount: x.listen_count }))), t: mergeTop(t.map((x) => ({ name: x.track_name, artist: x.artist_name, playcount: x.listen_count, img: MU.coverUrl(x.caa_release_mbid, x.caa_id) }))) };
      }
      lb = topCache[per];
    } catch (e) { err = e; }
  }
  if (my !== topReq) return;
  const loc = localTop(per);
  const total = (x) => sum(x.t.map((y) => Number(y.playcount) || 0));
  const fromLb = total(lb) >= total(loc) && total(lb) > 0;
  const { a, t } = fromLb ? lb : loc;
  if (!a.length && !t.length) { box.innerHTML = `<p class="muted small">${err ? `ListenBrainz: ${esc(err.message)}` : L('Brak danych w tym okresie. ListenBrainz liczy statystyki raz na dobę.', 'No data for this period yet. ListenBrainz computes stats once a day.')}</p>`; return; }
  box.innerHTML = `<p class="tp-src">${fromLb ? L('dane: ListenBrainz', 'data: ListenBrainz') : L('dane: Twoja historia (import / dzienne podsumowania)', 'data: your history (import / daily summaries)')}</p>${topHtml(a, t)}`;
  // zdjęcia wykonawców i brakujące okładki – dociągnięte w tle, zapamiętane na urządzeniu
  MU.fetchImages(a.map((x) => x.name), t.filter((x) => !x.img).map((x) => ({ a: x.artist, t: x.name }))).then((c) => {
    box.querySelectorAll('[data-art]').forEach((el) => { const u = c.a[el.dataset.art]; if (u && !el.querySelector('img')) el.insertAdjacentHTML('afterbegin', `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">`); });
    box.querySelectorAll('[data-trk]').forEach((el) => { const u = c.t[decodeURIComponent(el.dataset.trk)]; if (u && !el.querySelector('img')) el.insertAdjacentHTML('afterbegin', `<img src="${esc(u)}" alt="" loading="lazy" onerror="this.remove()">`); });
  });
}

// Okno importu historii ze Spotify (instrukcja + wybór plików)
function spotifyImportModal(ctx) {
  const A = (href, text) => `<a href="${href}" target="_blank" rel="noopener"><b>${text}</b></a>`;
  openModal(`<h2>${L('Import historii ze Spotify', 'Import Spotify history')}</h2>
  <ol class="steps">
    <li>${L(`Otwórz ${A('https://www.spotify.com/account/privacy/', 'Spotify → Prywatność konta')} (zaloguj się, jeśli trzeba), zaznacz <b>Rozszerzona historia odtwarzania</b> i poproś o dane.`, `Open ${A('https://www.spotify.com/account/privacy/', 'Spotify → Account privacy')} (sign in if needed), tick <b>Extended streaming history</b> and request your data.`)}</li>
    <li>${L('Spotify wyśle maila z linkiem do pobrania – zwykle po kilku dniach (może potrwać do 30). Pobierz plik ZIP.', 'Spotify emails you a download link – usually within a few days (can take up to 30). Download the ZIP.')}</li>
    <li>${L('Wybierz tutaj ten plik ZIP (albo pliki <code>Streaming_History_Audio_*.json</code> z niego).', 'Pick that ZIP here (or the <code>Streaming_History_Audio_*.json</code> files from it).')}</li>
  </ol>
  <p class="muted small">${L('Liczą się utwory słuchane co najmniej 30 sekund; podcasty są pomijane. Dni, które już są (np. z ListenBrainz), nie dublują się. Import można powtórzyć.', 'Tracks played for at least 30 seconds count; podcasts are skipped. Days already there (e.g. from ListenBrainz) aren’t doubled. You can import again.')}</p>
  <label class="btn file-btn">${icon('upload', 18)} ${L('Wybierz ZIP lub pliki JSON', 'Choose ZIP or JSON files')}<input type="file" accept=".zip,.json,application/zip,application/json" multiple hidden></label>
  <p class="import-result"></p>`, {
    onMount(m) {
      m.querySelector('input[type=file]').onchange = async (e) => {
        const res = m.querySelector('.import-result');
        res.textContent = L('Odczytywanie plików…', 'Reading files…');
        try {
          const files = [];
          for (const f of e.target.files) {
            if (/\.zip$/i.test(f.name)) { const { unzip } = await import('../gpx.js'); files.push(...await unzip(await f.arrayBuffer(), /streaming_?history[^/]*\.json$/i)); }
            else files.push({ name: f.name, text: await f.text() });
          }
          if (!files.length) { res.textContent = L('Nie znaleziono plików historii (Streaming_History…json).', 'No history files found (Streaming_History…json).'); return; }
          const r = await MU.importSpotify(files);
          for (const k of Object.keys(topCache)) delete topCache[k];
          res.innerHTML = r.counted ? L(`<b>Zaimportowano ${r.counted.toLocaleString(locale())} ${plural(r.counted, 'odsłuch', 'odsłuchy', 'odsłuchań')}</b> od ${fmtDate(r.from)} · zaktualizowane dni: ${r.days.toLocaleString(locale())}.`, `<b>Imported ${r.counted.toLocaleString(locale())} ${r.counted === 1 ? 'play' : 'plays'}</b> since ${fmtDate(r.from)} · days updated: ${r.days.toLocaleString(locale())}.`) : L('W tych plikach nie było utworów słuchanych dłużej niż 30 s.', 'These files had no tracks played longer than 30 s.');
          ctx.rerender();
        } catch (err) { res.textContent = err.message === 'zip' ? L('Nie udało się odczytać pliku ZIP. Wybierz ZIP od Spotify albo pliki JSON z niego.', 'Couldn’t read the ZIP file. Choose the ZIP from Spotify or the JSON files from it.') : err.message; }
      };
    },
  });
}

export function mount(el, p, ctx) {
  const t = MU.musicToday();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(p.d || '') && p.d <= t ? p.d : t;
  let played = null; // pełna lista utworów dnia, gdy już pobrana
  loadTop(el, 'week'); // ListenBrainz albo własne dane (np. z importu Spotify)
  if (MU.ready()) {
    MU.syncIfStale().then((n) => { if (n) ctx.rerender(); });
  }
  MU.bindRating(el, () => ctx.rerender());
  el.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-action],[data-per],[data-pick]'); if (!a) return;
    if (a.dataset.per) {
      e.preventDefault();
      a.parentElement.querySelectorAll('a').forEach((x) => x.classList.toggle('on', x === a));
      el.querySelector('[data-top]').innerHTML = `<p class="muted small">${L('Wczytywanie…', 'Loading…')}</p>`;
      loadTop(el, a.dataset.per);
    } else if (a.dataset.pick) {
      const s = (played || MU.dayRec(d)?.tracks)?.[Number(a.dataset.pick)];
      if (s) { await MU.pick(d, s); ctx.rerender(); }
    } else if (a.dataset.action === 'song-choose') chooseSong(d, ctx);
    else if (a.dataset.action === 'cfg') cfgModal(ctx);
    else if (a.dataset.action === 'spotify-import') spotifyImportModal(ctx);
    else if (a.dataset.action === 'sync') runSync(ctx);
    else if (a.dataset.action === 'mu-day') ctx.go('muzyka', { d: a.dataset.date });
  });
  el.addEventListener('change', (e) => { if (e.target.matches('[data-mu-date]') && e.target.value) ctx.go('muzyka', { d: e.target.value }); });
  sortableTable(el.querySelector('.mu-table'), { store: 'dpd.sort.muRated', key: 'date', dir: 'desc' });
  el.querySelector('[data-played-all]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget, ul = el.querySelector('.mu-played .mu-list'), r = MU.dayRec(d), n = (l) => sum(l.map((x) => x.n || 0));
    // długa lista nie rozciąga karty obok: „Piosenka dnia” zostaje przy obecnej wysokości
    const card = el.querySelector('.mu-top .mu-day'); if (card) { card.style.minHeight = `${card.offsetHeight}px`; card.style.alignSelf = 'start'; }
    if (moreThanSaved(r)) {
      btn.disabled = true; btn.textContent = L('Wczytywanie…', 'Loading…');
      const all = await MU.dayTracks(d).catch(() => []);
      if (n(all) > n(r.tracks)) { played = all; ul.innerHTML = all.map((s, i) => playedRow(s, i, false)).join(''); btn.remove(); return; }
      btn.insertAdjacentHTML('beforebegin', `<p class="muted small">${L('Z tego dnia zapisały się tylko najczęściej słuchane piosenki.', 'Only the most played songs were saved for this day.')}</p>`);
    }
    ul.querySelectorAll('li[hidden]').forEach((li) => { li.hidden = false; }); btn.remove();
  });
  el.querySelector('[data-mu-more]')?.addEventListener('click', (e) => {
    const hid = [...el.querySelectorAll('.mu-table tr[hidden]')];
    hid.slice(0, PAGE).forEach((tr) => { tr.hidden = false; });
    const all = el.querySelectorAll('.mu-table tbody tr').length, shown = all - el.querySelectorAll('.mu-table tr[hidden]').length;
    el.querySelector('[data-mu-shown]').textContent = `${shown} / ${all}`;
    if (shown >= all) e.currentTarget.remove();
  });
  el.addEventListener('click', (e) => {
    // ocena w tabeli: okienko ze skalą 1–10 (ta sama liczba drugi raz = usuń ocenę)
    const rb = e.target.closest('[data-rerate]');
    if (rb) {
      const d = rb.dataset.rerate, rec = MU.dayRec(d), s = MU.rateOf(rec);
      openModal(`<h2>${esc(s?.t || L('Ocena', 'Rating'))}</h2><p class="muted small">${esc(s?.a || '')} · ${fmtDate(d)}</p><div class="mu-rerate">${MU.starsHtml(d, rec?.rating || 0)}</div>`, {
        onMount(m) { m.addEventListener('click', async (ev) => { const b = ev.target.closest('[data-mrate]'); if (!b) return; await MU.rate(d, Number(b.dataset.mrate)); closeModal(); ctx.rerender(); }); },
      });
      return;
    }
    if (e.target.closest('a')) return; // Spotify
    const tr = e.target.closest('tr[data-go]');
    if (tr) { ctx.go('muzyka', { d: tr.dataset.go }); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  });
}

// Ręczny wybór piosenki dnia: wszystkie utwory z tego dnia (z ListenBrainz), wyszukiwanie,
// utwory z innych dni albo wpisanie tytułu i wykonawcy.
function chooseSong(d, ctx) {
  const r = MU.dayRec(d);
  let day = r?.tracks || [], loading = MU.ready();
  const known = MU.knownTracks();
  const m = openModal(`<h2>${L('Piosenka dnia', 'Song of the day')} <span class="muted">${fmtDate(d)}</span></h2>
    <label class="mu-search">${icon('search', 16)}<input type="search" placeholder="${L('Szukaj tytułu lub wykonawcy', 'Search title or artist')}" data-q autocomplete="off"></label>
    <div class="mu-choose" data-list></div>
    <details class="mu-manual"><summary>${L('Nie ma na liście? Wpisz ręcznie', 'Not on the list? Type it in')}</summary>
      <form class="form" data-manual><div class="row2"><label>${L('Tytuł', 'Title')}<input name="t" required></label><label>${L('Wykonawca', 'Artist')}<input name="a"></label></div>
      <div class="form-actions"><button class="btn sm">${L('Ustaw jako piosenkę dnia', 'Set as song of the day')}</button></div></form></details>
    ${MU.isPicked(r) ? `<div class="form-actions left"><button class="btn ghost sm" data-reset>${L('Wróć do najczęściej słuchanej', 'Back to most played')}</button></div>` : ''}`);
  const qIn = m.querySelector('[data-q]'), list = m.querySelector('[data-list]');
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const cur = MU.songOf(r);
  const row = (s, i, from) => `<li><button type="button" data-from="${from}" data-i="${i}"${cur && MU.sameSong(cur, s) ? ' class="on"' : ''}>${MU.coverHtml(s, 38)}<span class="mu-meta"><b>${esc(s.t)}</b><small class="muted">${esc(s.a)}</small></span>${s.n ? `<small class="mu-cnt">${s.n}×</small>` : ''}</button></li>`;
  let shownDay = [], shownKnown = [];
  const draw = () => {
    const q = norm(qIn.value.trim());
    const hit = (s) => !q || norm(`${s.t} ${s.a}`).includes(q);
    shownDay = day.filter(hit);
    const inDay = new Set(day.map((s) => `${s.a}\u0000${s.t}`));
    shownKnown = q.length > 1 ? known.filter((s) => hit(s) && !inDay.has(`${s.a}\u0000${s.t}`)).slice(0, 30) : [];
    list.innerHTML = `<h4 class="mu-h">${L('Słuchane tego dnia', 'Played that day')} <span class="muted">${day.length}</span>${loading ? ` <span class="muted small">· ${L('wczytywanie pełnej listy…', 'loading the full list…')}</span>` : ''}</h4>
      ${shownDay.length ? `<ul class="mu-list">${shownDay.map((s, i) => row(s, i, 'day')).join('')}</ul>` : `<p class="muted small">${q ? L('Brak pasujących z tego dnia.', 'No matches from that day.') : L('Brak odsłuchów tego dnia.', 'No plays that day.')}</p>`}
      ${shownKnown.length ? `<h4 class="mu-h">${L('Z innych dni', 'From other days')}</h4><ul class="mu-list">${shownKnown.map((s, i) => row(s, i, 'known')).join('')}</ul>` : ''}`;
  };
  draw();
  qIn.addEventListener('input', draw);
  if (loading) MU.dayTracks(d).then((all) => { if (all.length) day = all; }).catch(() => {}).finally(() => { loading = false; if (m.isConnected) draw(); });
  const choose = async (s) => { await MU.pick(d, s); closeModal(); ctx.rerender(); toast(L(`Piosenka dnia: ${s.t}`, `Song of the day: ${s.t}`)); };
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]'); if (!b) return;
    const s = (b.dataset.from === 'day' ? shownDay : shownKnown)[Number(b.dataset.i)];
    if (s) choose({ a: s.a, t: s.t, n: b.dataset.from === 'day' ? s.n : 0, img: s.img || '', url: s.url || '' });
  });
  m.querySelector('[data-manual]').onsubmit = (e) => { e.preventDefault(); const t = e.target.t.value.trim(), a = e.target.a.value.trim(); if (t) choose({ a, t, n: 0, img: '', url: '' }); };
  m.querySelector('[data-reset]')?.addEventListener('click', async () => { await MU.pick(d, null); closeModal(); ctx.rerender(); });
  setTimeout(() => qIn.focus(), 50);
}
