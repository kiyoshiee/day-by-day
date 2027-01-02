// Muzyka z ListenBrainz (darmowy odpowiednik Last.fm, zapisuje odsłuchy ze Spotify): dzienne podsumowania (music:YYYY-MM-DD → { date, plays, tracks[top 8], pick?, pickedAt?, rating?, ratedAt? }),
// piosenka dnia (losowa spośród słuchanych tego dnia – stała, raz wylosowana; albo wybrana ręcznie) i jej ocena 1–10.
// Konfiguracja w ustawieniach: musicCfg { user, syncedTo (unix s), syncedAt, dayStart?, ds? }.
// dayStart = godzina, o której zaczyna się nowy dzień (słuchanie przed nią liczy się do poprzedniego); ds = według której policzono zapisane dni.
import * as db from './db.js';
import * as M from './model.js';
import { L, plural } from './i18n.js';
import { iso, esc, addDays } from './util.js';
import { icon } from './ui.js';

export const cfg = () => M.settings().musicCfg || {};
export const dayStart = () => Number(cfg().dayStart) || 0;
const dayOfTs = (ms, h = dayStart()) => { const dt = new Date(ms), d = iso(dt); return dt.getHours() < h ? addDays(d, -1) : d; };
const startOf = (d, h = dayStart()) => { const dt = new Date(`${d}T00:00:00`); dt.setHours(h); return Math.floor(dt / 1000); };
export const musicToday = () => dayOfTs(Date.now());
const rawRec = (d) => db.get(`music:${d}`)?.data || null; // zapis bez łączenia (do ponownego zapisu)
export const dayRec = (d) => { const r = db.get(`music:${d}`)?.data; return r ? { ...r, tracks: mergeSongs(r.tracks) } : null; };
// Piosenka dnia: wybrana ręcznie, inaczej najczęściej słuchana
// Wybrana: liczba odsłuchań z bieżącego zapisu dnia, nie z chwili wyboru (spoza 8 najczęstszych: pick.c, przeliczane przy pobieraniu)
export const songOf = (r) => { if (!r) return null; const all = mergeSongs(r.tracks); return r.pick ? { ...r.pick, n: all.find((x) => sameSong(x, r.pick))?.n || r.pick.c } : all[0] || null; };

// Wybrana inna niż ta, która sama wyszłaby na pierwsze miejsce (przy remisie wybór też się liczy)
export const isPicked = (r) => { if (!r?.pick) return false; const [a, b] = mergeSongs(r.tracks); return !(a && sameSong(a, r.pick) && (a.n || 0) > (b?.n || 0)); };

const recountPick = (old, all) => (old?.pick ? { pick: { ...old.pick, c: all.find((x) => sameSong(x, old.pick))?.n || 0 } } : {});

export const ready = () => !!cfg().user;

// ListenBrainz: publiczne API, do odczytu wystarczy nazwa użytkownika (bez klucza).
const LB = 'https://api.listenbrainz.org/1';
// ListenBrainz ogranicza liczbę zapytań; odpowiedź „za dużo zapytań” przychodzi bez nagłówków CORS, więc przeglądarka
// widzi ją jako „Failed to fetch”. Dlatego: zapytania po kolei, pauza, gdy limit się kończy, i ponowienie po błędzie sieci.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let queue = Promise.resolve(), waitUntil = 0;
export function api(path, params = {}) {
  const run = async () => {
    const q = new URLSearchParams(params).toString();
    for (let attempt = 0; ; attempt++) {
      const wait = waitUntil - Date.now(); if (wait > 0) await sleep(wait);
      let r;
      try { r = await fetch(`${LB}${path}${q ? '?' + q : ''}`); }
      catch (err) { if (attempt < 5) { await sleep(3000 * (attempt + 1)); continue; } throw new Error(L('brak połączenia z ListenBrainz (spróbuj za chwilę)', 'can’t reach ListenBrainz (try again in a moment)')); }
      const left = Number(r.headers.get('X-RateLimit-Remaining')), reset = Number(r.headers.get('X-RateLimit-Reset-In'));
      if (Number.isFinite(left) && left <= 2 && reset) waitUntil = Date.now() + (reset + 1) * 1000;
      if (r.status === 429 && attempt < 5) { waitUntil = Date.now() + ((reset || 10) + 1) * 1000; continue; }
      if (r.status === 204) return null; // statystyki jeszcze nie policzone
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `ListenBrainz ${r.status}`);
      return j;
    }
  };
  const p = queue.then(run, run);
  queue = p.catch(() => {});
  return p;
}
const user = () => encodeURIComponent(cfg().user);
export const listenCount = async () => (await api(`/user/${user()}/listen-count`))?.payload?.count ?? 0;
// Top wykonawcy / utwory: range = week | month | year | all_time
export async function top(kind, range, count = 8) {
  const j = await api(`/stats/user/${user()}/${kind}`, { range, count });
  return j?.payload?.[kind] || [];
}
// okładka: miniatura 250 px z Cover Art Archive (bez caa_id adres /front-250 potrafi zwrócić pełny, ogromny plik)
const img = (m) => { const id = m?.mbid_mapping?.caa_release_mbid, c = m?.mbid_mapping?.caa_id; return id && c ? `https://archive.org/download/mbid-${id}/mbid-${id}-${c}_thumb250.jpg` : ''; };

// To samo odsłuchanie potrafi przyjść dwa razy: z Last.fm (z godziną początku utworu) i prosto ze Spotify (z godziną końca).
// Zostaje to ze Spotify (pełna lista wykonawców), a z Last.fm tylko te, których Spotify nie podał.
function dedupe(ls) {
  const lastfm = (l) => /last\.?fm/i.test(l.track_metadata?.additional_info?.submission_client || '');
  const direct = new Map(), drop = new Set(), used = new Set(), byTime = [...ls].sort((a, b) => a.listened_at - b.listened_at);
  const keys = (l) => songKeys({ a: l.track_metadata?.artist_name || '', t: l.track_metadata?.track_name || '' });
  for (const l of byTime) if (!lastfm(l)) for (const k of keys(l)) direct.set(k, [...(direct.get(k) || []), l]);
  for (const l of byTime) {
    if (!lastfm(l)) continue;
    const t = Number(l.listened_at);
    const twin = keys(l).flatMap((k) => direct.get(k) || []).filter((x) => !used.has(x) && x.listened_at >= t - 120 && x.listened_at <= t + 2400).sort((a, b) => a.listened_at - b.listened_at)[0];
    if (twin) { used.add(twin); drop.add(l); if (!img(twin.track_metadata) && img(l.track_metadata)) twin.track_metadata.mbid_mapping = l.track_metadata.mbid_mapping; } // okładka bywa tylko przy tym z Last.fm
  }
  return ls.filter((l) => !drop.has(l));
}

// Pobiera odsłuchy od początku dnia ostatniej synchronizacji (albo całą historię), idąc od najnowszych wstecz,
// i przelicza te dni od nowa (ocena i ręczny wybór zostają).
let running = null;
export function sync(onProgress) {
  if (!ready()) return Promise.resolve(0);
  if (running) return running;
  running = (async () => {
    const c = cfg();
    let from = 0;
    // zmieniona godzina początku dnia: całą historię z ListenBrainz dzielimy na dni od nowa; was[godzina][dzień] = odsłuchy według godziny, z którą dzień był liczony
    const h = dayStart(), moved = !!c.syncedTo && (c.ds || 0) !== h, was = Object.fromEntries(db.list('music').map((r) => [r.data.ds || 0, {}]));
    // v7: bez powtórek z Last.fm, z liczbą odsłuchań wybranej piosenki – jednorazowo pobieramy całą historię jeszcze raz (oceny i wybory zostają)
    if (c.syncedTo && c.v === 7 && !moved) from = startOf(dayOfTs(c.syncedTo * 1000, h), h);
    const days = {}, heard = [];
    let maxUts = c.syncedTo || 0, maxTs = Math.floor(Date.now() / 1000) + 60, page = 0, got = 0;
    for (;;) {
      const j = await api(`/user/${user()}/listens`, { count: 1000, max_ts: maxTs });
      const ls = j?.payload?.listens || [];
      if (!ls.length) break;
      let oldest = maxTs, stop = false;
      for (const l of ls) {
        const uts = Number(l.listened_at); if (!uts) continue;
        oldest = Math.min(oldest, uts);
        heard.push(l);
        if (uts < from) { stop = true; continue; }
        maxUts = Math.max(maxUts, uts);
        if (!from) for (const x in was) { const o = dayOfTs(uts * 1000, Number(x)); was[x][o] = (was[x][o] || 0) + 1; }
      }
      got += ls.length; onProgress?.(++page, got);
      if (stop || oldest >= maxTs) break;
      maxTs = oldest;
    }
    for (const l of dedupe(heard)) {
      const uts = Number(l.listened_at); if (uts < from) continue;
      const m = l.track_metadata || {};
      const d = dayOfTs(uts * 1000, h);
      const day = (days[d] ||= { plays: 0, map: {}, arts: {} });
      day.plays++;
      const a = m.artist_name || '', n = m.track_name || '';
      for (const ar of splitArtists(a)) day.arts[ar] = (day.arts[ar] || 0) + 1; // wszyscy wykonawcy dnia (nie tylko z 8 najczęstszych utworów)
      const k = `${a}\u0000${n}`;
      const e = (day.map[k] ||= { a, t: n, n: 0, img: img(m), url: spUrl(m) }); e.n++; if (!e.url) e.url = spUrl(m);
      if (!e.img) e.img = img(m);
    }
    // do oceny: utwór jeszcze nieoceniony (patrz pickRnd); gdy wszystkie z tego dnia już oceniono – nic
    const used = ratedKeys(), ratedAt = ratedDates(), credits = creditMap(Object.values(days).flatMap((v) => Object.values(v.map)));
    // dzień, w którym jest więcej odsłuchań, niż zna ListenBrainz, pochodzi z importu ze Spotify – zostaje bez zmian
    const known = (d) => was[rawRec(d)?.ds || 0]?.[d] || 0, imported = (d) => !from && (rawRec(d)?.plays || 0) > known(d);
    const items = Object.entries(days).filter(([d]) => !imported(d)).sort(([a], [b]) => a.localeCompare(b)).map(([d, v]) => {
      const old = dayRec(d) || {};
      const all = mergeSongs(creditDay(v, credits)), tracks = all.slice(0, 8);
      return { kind: 'music', id: `music:${d}`, data: { ...old, ...recountPick(old, all), date: d, plays: v.plays, tracks, arts: topArts(v.arts), rnd: pickRnd(d, old, all, used, ratedAt), ds: h } };
    });
    for (const d of new Set(Object.values(was).flatMap((x) => Object.keys(x)))) if (!days[d] && rawRec(d) && known(d) && !imported(d)) items.push(emptied(d, h));
    for (let i = 0; i < items.length; i += 400) await db.saveMany(items.slice(i, i + 400));
    await db.saveSettings({ ...M.settings(), musicCfg: { ...cfg(), syncedTo: maxUts, syncedAt: Date.now(), v: 7, ds: h } });
    return items.length;
  })().finally(() => { running = null; });
  return running;
}
// Dzień, z którego wszystkie odsłuchy przeszły na poprzedni (ocena i ręczny wybór zostają)
const emptied = (d, h) => { const o = rawRec(d); return { kind: 'music', id: `music:${d}`, data: { ...o, plays: 0, tracks: [], arts: {}, rnd: o.rating ? o.rnd : null, ds: h } }; };
// Automatycznie najwyżej co 20 minut (np. przy wejściu na „Dziś”)
export const syncIfStale = () => (ready() && (Date.now() - (cfg().syncedAt || 0) > 20 * 60000 || (cfg().ds || 0) !== dayStart()) ? sync().catch(() => 0) : Promise.resolve(0));

export async function rate(d, rating) {
  const r = rawRec(d) || { date: d, plays: 0, tracks: [] };
  if (r.rating === rating && Date.now() - (r.ratedAt || 0) < 1500) return; // podwójne dotknięcie nie zdejmuje oceny
  await db.save('music', { ...r, rating: r.rating === rating ? null : rating, ratedAt: Date.now() }, `music:${d}`);
}
export async function pick(d, track) {
  const r = rawRec(d) || { date: d, plays: 0, tracks: [] };
  await db.save('music', { ...r, pick: track ? { ...track, c: track.n || 0 } : null, pickedAt: Date.now() }, `music:${d}`);
}
// Wszystkie utwory danego dnia prosto z ListenBrainz (w zapisie dnia trzymamy tylko 8 najczęstszych)
export async function dayTracks(d) {
  if (!ready()) return [];
  const start = startOf(d), end = startOf(addDays(d, 1));
  const map = {}, heard = [];
  let maxTs = end + 2400; // zapas na bliźniacze odsłuchanie tuż po końcu dnia
  for (let i = 0; i < 5; i++) {
    const ls = (await api(`/user/${user()}/listens`, { count: 1000, max_ts: maxTs }))?.payload?.listens || [];
    let oldest = maxTs;
    for (const l of ls) { oldest = Math.min(oldest, Number(l.listened_at)); heard.push(l); }
    if (ls.length < 1000 || oldest < start) break;
    maxTs = oldest;
  }
  for (const l of dedupe(heard)) {
    const uts = Number(l.listened_at); if (uts < start || uts >= end) continue;
    const m = l.track_metadata || {}, a = m.artist_name || '', t = m.track_name || '';
    const e = (map[`${a}\u0000${t}`] ||= { a, t, n: 0, img: img(m), url: spUrl(m) }); e.n++;
    if (!e.img) e.img = img(m); if (!e.url) e.url = spUrl(m);
  }
  return mergeSongs(Object.values(map));
}
// Utwory znane z innych dni (do wyszukania piosenki, której tego dnia nie ma w odsłuchach)
export function knownTracks() {
  const map = new Map();
  for (const { data: r } of db.list('music')) for (const s of [...(r.tracks || []), r.pick, r.rnd].filter(Boolean)) {
    const k = tkey(s); if (!map.has(k)) map.set(k, { a: s.a, t: s.t, img: s.img || '', url: s.url || '' });
    else if (!map.get(k).img && s.img) map.get(k).img = s.img;
  }
  return mergeSongs([...map.values()]);
}

export const starsHtml = (d, rating) => `<span class="mu-score" role="group" aria-label="${L('Ocena 1–10', 'Rating 1–10')}">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => `<button type="button" class="mu-sc${rating >= i ? ' on' : ''}${rating === i ? ' cur' : ''}" data-mrate="${i}" data-d="${d}" aria-label="${i}">${i}</button>`).join('')}</span>`;
export const coverHtml = (s, size = 56) => `<span class="mu-cover" style="width:${size}px;height:${size}px">${s?.img ? `<img src="${esc(s.img)}" alt="" loading="lazy" onerror="this.remove()">` : icon('music', Math.round(size / 2.4))}</span>`;
// Karta „Piosenka dnia” (używana na „Dziś” i w zakładce Muzyka)
export function songCard(d, { link = false, choose = false } = {}) {
  const r = dayRec(d), s = songOf(r);
  const head = `<div class="row-between"><h3>${icon('music', 18)} ${L('Piosenka dnia', 'Song of the day')}</h3>${link ? `<a href="#/muzyka" class="muted small">${L('muzyka', 'music')}</a>` : ''}</div>`;
  if (!ready() && !r) return `<section class="card mu-day">${head}<p class="muted small">${L('Połącz ListenBrainz w zakładce Muzyka, a piosenka dnia uzupełni się sama.', 'Connect ListenBrainz in the Music tab and the song of the day fills itself in.')}</p></section>`;
  if (!s) return `<section class="card mu-day">${head}<p class="muted small">${L('Jeszcze nic tego dnia nie słuchane.', 'Nothing played on this day yet.')}${choose ? ` <button class="link-btn small" data-action="song-choose">${L('wybierz piosenkę', 'pick a song')}</button>` : ''}</p></section>`;
  const q = rateOf(r); // losowa piosenka z tego dnia – do oceny
  return `<section class="card mu-day">${head}<div class="mu-song">${coverHtml(s)}<div class="mu-meta"><b>${esc(s.t)}</b><span class="muted small">${esc(s.a)}</span></div>${spotifyHtml(s)}</div>
    <p class="muted small mu-foot">${isPicked(r) ? L('wybrana przez Ciebie', 'picked by you') : L('najczęściej słuchana tego dnia', 'most played that day')}${s.n && r.plays ? ` – ${L(`${s.n} z ${r.plays} ${plural(r.plays, 'odsłuchu', 'odsłuchań', 'odsłuchań')}`, `${s.n} of ${r.plays} ${r.plays === 1 ? 'play' : 'plays'}`)}` : ''}${choose ? ` · <button class="link-btn small" data-action="song-choose">${L('zmień', 'change')}</button>` : ''}</p>${q ? `<div class="mu-rate"><h4 class="mu-h">${sameSong(q, s) ? L('Oceń tę piosenkę', 'Rate this song') : L('Oceń też inną piosenkę z tego dnia', 'Also rate another song from this day')}</h4><div class="mu-song">${coverHtml(q, 44)}<div class="mu-meta"><b>${esc(q.t)}</b><span class="muted small">${esc(q.a)}${q.n ? ` · ${q.n}×` : ''}</span></div>${spotifyHtml(q)}</div>${starsHtml(d, r?.rating || 0)}</div>` : ''}</section>`;
}
// Obsługa kliknięć gwiazdek (wspólna dla widoków)
export function bindRating(el, after) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mrate]'); if (!b) return;
    await rate(b.dataset.d, Number(b.dataset.mrate)); after?.();
  });
}
// Piosenka do oceny: losowa spośród słuchanych tego dnia (wylosowana raz przy pobieraniu)
// Nieoceniony dzień nie podsuwa utworu ocenionego już innego dnia (np. po północy słuchana ta sama piosenka).
const tkey = (x) => `${x.a}\u0000${x.t}`;
// Ta sama piosenka = ten sam tytuł i choć jeden wspólny wykonawca („Grant” i „Grant, ellis” to raz podany, raz pominięty współautor)
const songKeys = (x) => splitArtists(x.a).map((a) => `${a}\u0000${x.t}`.toLowerCase());
export const sameSong = (x, y) => tkey(x) === tkey(y) || songKeys(x).some((k) => songKeys(y).includes(k));
// Łączy różne zapisy tej samej piosenki: odsłuchy się sumują, zostaje zapis z pełniejszą listą wykonawców. Od najczęstszych.
export function mergeSongs(list) {
  const byKey = new Map(), out = new Set();
  for (const x of list || []) {
    let g = { ...x, keys: songKeys(x) };
    for (const h of new Set(g.keys.map((k) => byKey.get(k)).filter(Boolean))) {
      const [full, other] = splitArtists(g.a).length > splitArtists(h.a).length ? [g, h] : [h, g];
      out.delete(h);
      g = { ...full, img: full.img || other.img || '', url: full.url || other.url || '', keys: [...new Set([...h.keys, ...g.keys])] };
      if (full.n || other.n) g.n = (full.n || 0) + (other.n || 0);
    }
    out.add(g); g.keys.forEach((k) => byKey.set(k, g));
  }
  return [...out].map(({ keys, ...x }) => x).sort((x, y) => (y.n || 0) - (x.n || 0));
}
const ratedDates = () => {
  const m = new Map();
  for (const { data: r } of db.list('music')) if (r.rating && r.rnd) for (const k of songKeys(r.rnd)) m.set(k, [...(m.get(k) || []), r.date]);
  return m;
};
const ratedKeys = () => new Set(ratedDates().keys());
const ratedElsewhere = (x, d, ratedAt) => songKeys(x).some((k) => (ratedAt.get(k) || []).some((dd) => dd !== d));
export const rateOf = (r) => {
  if (!r?.rnd) return null;
  return r.rating || !ratedElsewhere(r.rnd, r.date, ratedDates()) ? r.rnd : null;
};
// Wybór piosenki do oceny: raz wylosowana zostaje (chyba że oceniono ją innego dnia, a ten dzień jeszcze nie);
// nowa – tylko spośród nieocenionych, najlepiej niewylosowanych jeszcze w tej partii; brak takich = nic do oceny
function pickRnd(d, old, all, used, ratedAt) {
  if (old?.rnd && old.rating) return all.find((x) => sameSong(x, old.rnd)) || old.rnd; // oceniona zostaje (z pełniejszym zapisem wykonawców)
  const keep = old?.rnd && all.find((x) => sameSong(x, old.rnd));
  if (keep && (old.rating || !ratedElsewhere(keep, d, ratedAt))) return keep;
  return drawFrom(all.filter((x) => !ratedElsewhere(x, d, ratedAt)), used);
}
function drawFrom(pool0, used) {
  const fresh = pool0.filter((x) => !songKeys(x).some((k) => used.has(k)));
  const pool = fresh.length ? fresh : pool0;
  const pick = pool[Math.floor(Math.random() * pool.length)] || null;
  if (pick) songKeys(pick).forEach((k) => used.add(k));
  return pick;
}
// Link do Spotify: bezpośredni, jeśli ListenBrainz go zna (odsłuchy ze Spotify), inaczej wyszukiwanie w Spotify
function spUrl(m) { const i = m.additional_info || {}; const u = [i.origin_url, i.spotify_id].find((x) => /open\.spotify\.com\/track\//.test(x || '')); return u || ''; }
export const spotifyLink = (s) => s.url || `https://open.spotify.com/search/${encodeURIComponent(`${s.t} ${s.a}`)}`;
export const spotifyHtml = (s) => `<a class="mu-sp" href="${esc(spotifyLink(s))}" target="_blank" rel="noopener" title="${L('Otwórz w Spotify', 'Open in Spotify')}" aria-label="Spotify"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#1db954"/><path d="M6.5 9.3c3.6-1.1 7.9-.8 11.1 1M7.2 12.5c3-.9 6.4-.6 9.2.9M7.9 15.5c2.4-.6 4.9-.4 7.1.8" stroke="#000" stroke-width="1.6" fill="none" stroke-linecap="round"/></svg></a>`;

// Okładka z Cover Art Archive po identyfikatorach z ListenBrainz (też ze statystyk „Najczęściej”)
export const coverUrl = (mbid, caaId) => (mbid && caaId ? `https://archive.org/download/mbid-${mbid}/mbid-${mbid}-${caaId}_thumb250.jpg` : '');

// ---------- Ręczny import historii ze Spotify ----------
// Pliki z „Extended streaming history” (Streaming_History_Audio_*.json: ts, ms_played, master_metadata_*)
// albo z „Account data” (StreamingHistory_music_*.json: endTime, artistName, trackName, msPlayed – tylko ostatni rok).
// Odsłuch liczy się od 30 sekund (jak w ListenBrainz/Last.fm). Dni łączymy z istniejącymi: zostaje wersja z większą
// liczbą odsłuchań (te same utwory mogły już przyjść przez ListenBrainz), ocena i wybory zostają.
export async function importSpotify(files) {
  const days = {}, h = dayStart();
  // dni policzone wcześniej według innej godziny początku dnia: was[godzina][dzień] = ile odsłuchań z tych plików miały wtedy
  const was = Object.fromEntries([...new Set(db.list('music').map((r) => r.data.ds || 0))].filter((x) => x !== h).map((x) => [x, {}]));
  let rows = 0, counted = 0;
  for (const f of files) {
    let arr; try { arr = JSON.parse(f.text); } catch { continue; }
    if (!Array.isArray(arr)) continue;
    for (const x of arr) {
      rows++;
      const ms = Number(x.ms_played ?? x.msPlayed) || 0;
      const t = x.master_metadata_track_name ?? x.trackName, a = x.master_metadata_album_artist_name ?? x.artistName;
      const ts = x.ts ?? (x.endTime ? `${x.endTime.replace(' ', 'T')}:00Z` : null);
      if (!t || !a || !ts || ms < 30000) continue; // podcasty, pominięte (<30 s)
      const dt = new Date(ts); if (isNaN(dt)) continue;
      const d = dayOfTs(dt, h);
      for (const x in was) { const o = dayOfTs(dt, Number(x)); was[x][o] = (was[x][o] || 0) + 1; }
      const day = (days[d] ||= { plays: 0, map: {}, arts: {} });
      day.plays++; counted++;
      for (const ar of splitArtists(a)) day.arts[ar] = (day.arts[ar] || 0) + 1; // wszyscy wykonawcy dnia (nie tylko z 8 najczęstszych utworów)
      const k = `${a}\u0000${t}`;
      const id = String(x.spotify_track_uri || '').split(':')[2];
      const e = (day.map[k] ||= { a, t, n: 0, img: '', url: id ? `https://open.spotify.com/track/${id}` : '' }); e.n++;
    }
  }
  const used = ratedKeys(), ratedAt = ratedDates(), credits = creditMap(Object.values(days).flatMap((v) => Object.values(v.map)));
  const items = [];
  const recount = (d, old) => { const n = was[old.ds || 0]?.[d]; return !!n && (old.plays || 0) <= n; };
  for (const [d, v] of Object.entries(days).sort(([a], [b]) => a.localeCompare(b))) {
    const old = dayRec(d);
    if (old && (old.plays || 0) >= v.plays && !recount(d, old)) continue; // ten dzień już jest (np. z ListenBrainz) i nie ma tu więcej
    const all = mergeSongs(creditDay(v, credits)), tracks = all.slice(0, 8);
    // okładki z ListenBrainz zostają, jeśli utwór się powtarza
    for (const tr of tracks) { const o = old?.tracks?.find((z) => sameSong(z, tr)); if (o?.img) tr.img = o.img; }
    items.push({ kind: 'music', id: `music:${d}`, data: { ...(old || {}), ...recountPick(old, all), date: d, plays: v.plays, tracks, arts: topArts(v.arts), rnd: pickRnd(d, old, all, used, ratedAt), ds: h } });
  }
  for (const d of new Set(Object.values(was).flatMap((x) => Object.keys(x)))) { const o = rawRec(d); if (!days[d] && o && recount(d, o)) items.push(emptied(d, h)); }
  for (let i = 0; i < items.length; i += 400) await db.saveMany(items.slice(i, i + 400));
  return { rows, counted, days: items.length, from: Object.keys(days).sort()[0] || null };
}

// Wykonawcy z zapisu typu „A, B feat. C” (osobno liczony każdy)
export const splitArtists = (s) => String(s || '').split(/,\s*|\s+&\s+|\s+(?:feat\.?|ft\.?|x)\s+/i).map((x) => x.trim()).filter(Boolean);
// Pominięci współautorzy: gdy ta sama piosenka ma gdzie indziej w historii pełniejszą listę wykonawców („Grant” → „Grant, ellis”),
// jej odsłuchy liczą się też brakującym. Zasada zapisu dnia: wykonawcy wpisani przy utworze są już policzeni w arts.
export function creditMap(extra = []) {
  const m = new Map();
  const add = (x) => { if (!x || splitArtists(x.a).length < 2) return; for (const k of songKeys(x)) if (splitArtists(m.get(k)).length < splitArtists(x.a).length) m.set(k, x.a); };
  for (const { data: r } of db.list('music')) { (r.tracks || []).forEach(add); add(r.pick); add(r.rnd); }
  extra.forEach(add);
  return m;
}
// Pełniejszy zapis wykonawców (musi zawierać wszystkich z obecnego) i lista brakujących
function fuller(x, credits) {
  const own = splitArtists(x.a).map((a) => a.toLowerCase());
  for (const k of songKeys(x)) {
    const full = splitArtists(credits.get(k)), low = full.map((a) => a.toLowerCase());
    if (full.length > own.length && own.every((a) => low.includes(a))) return { a: credits.get(k), miss: full.filter((_, i) => !own.includes(low[i])) };
  }
  return { a: x.a, miss: [] };
}
// Przy pobieraniu: dolicza brakujących do licznika dnia i zwraca utwory z pełnym zapisem
function creditDay(v, credits) {
  return Object.values(v.map).map((x) => { const f = fuller(x, credits); for (const a of f.miss) v.arts[a] = (v.arts[a] || 0) + x.n; return { ...x, a: f.a }; });
}
// Licznik wykonawców zapisanego dnia razem ze współautorami, których poznaliśmy później
export function dayArts(r, credits) {
  const out = { ...(r.arts || {}) }, add = (a, n) => { out[a] = (out[a] || 0) + n; };
  const tr = r.tracks || [];
  if (!r.arts) for (const x of tr) for (const a of splitArtists(x.a)) add(a, x.n);
  const known = r.arts && r.rnd?.n && !tr.some((x) => sameSong(x, r.rnd)) ? [...tr, r.rnd] : tr;
  for (const x of known) for (const a of fuller(x, credits).miss) add(a, x.n);
  return out;
}
// Licznik wykonawców dnia – najwyżej 40 najczęstszych, żeby rekord dnia był mały
const topArts = (m) => Object.fromEntries(Object.entries(m || {}).sort((x, y) => y[1] - x[1]).slice(0, 40));

// ---------- Zdjęcia wykonawców i okładki (Deezer przez funkcję music-img na Supabase), pamiętane na urządzeniu ----------
let imgCache = null;
const loadImgCache = () => { if (!imgCache) { try { imgCache = JSON.parse(localStorage.getItem('dpd.mimg') || '{}'); } catch { imgCache = {}; } imgCache.a ||= {}; imgCache.t ||= {}; } return imgCache; };
export function cachedImg(kind, key) { const c = loadImgCache(); return kind === 'a' ? c.a[key] : c.t[key]; }
let imgOff = false; // funkcja niewdrożona – nie pytamy ponownie w tej sesji
export async function fetchImages(artists = [], tracks = []) {
  const c = loadImgCache();
  const na = artists.filter((n) => !(n in c.a)).slice(0, 20), nt = tracks.filter((x) => !(`${x.a}\u0000${x.t}` in c.t)).slice(0, 20);
  if (imgOff || (!na.length && !nt.length)) return c;
  const { data, status } = await db.callFunction('music-img', { artists: na, tracks: nt }).catch(() => ({ data: null, status: 0 }));
  if (!data || status >= 400) { if (status === 404) imgOff = true; return c; }
  Object.assign(c.a, data.artists || {}); Object.assign(c.t, data.tracks || {});
  try { localStorage.setItem('dpd.mimg', JSON.stringify(c)); } catch { /* pełny storage */ }
  return c;
}
export const artistSpotifyUrl = (name) => `https://open.spotify.com/search/${encodeURIComponent(name)}/artists`;
