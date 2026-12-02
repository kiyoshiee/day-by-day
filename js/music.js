// Muzyka z Last.fm: dzienne podsumowania (music:YYYY-MM-DD → { date, plays, tracks[top 8], pick?, rating? }),
// piosenka dnia (wybrana ręcznie albo najczęściej słuchana tego dnia) i jej ocena.
// Konfiguracja w ustawieniach: musicCfg { user, key, syncedTo (unix s) }. Klucz API Last.fm jest publiczny (bez sekretu).
import * as db from './db.js';
import * as M from './model.js';
import { L, plural } from './i18n.js';
import { iso, esc } from './util.js';
import { icon } from './ui.js';

export const cfg = () => M.settings().musicCfg || {};
export const ready = () => !!(cfg().user && cfg().key);
export const dayRec = (d) => db.get(`music:${d}`)?.data || null;
// Piosenka dnia: wybrana ręcznie, inaczej najczęściej słuchana
export const songOf = (r) => (r ? r.pick || r.tracks?.[0] || null : null);

export async function api(method, params = {}) {
  const c = cfg();
  const q = new URLSearchParams({ method, user: c.user, api_key: c.key, format: 'json', ...params });
  const r = await fetch(`https://ws.audioscrobbler.com/2.0/?${q}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j.message || `Last.fm ${r.status}`);
  return j;
}
const img = (t) => (t.image || []).map((i) => i['#text']).filter(Boolean).pop() || '';

// Pobiera odsłuchy od początku dnia ostatniej synchronizacji (albo całą historię) i przelicza te dni od nowa.
let running = null;
export function sync(onProgress) {
  if (!ready()) return Promise.resolve(0);
  if (running) return running;
  running = (async () => {
    const c = cfg();
    let from = 0;
    if (c.syncedTo) { const dt = new Date(c.syncedTo * 1000); dt.setHours(0, 0, 0, 0); from = Math.floor(dt / 1000); }
    const days = {};
    let maxUts = c.syncedTo || 0;
    for (let page = 1, pages = 1; page <= pages; page++) {
      const j = await api('user.getrecenttracks', { limit: 200, page, from, extended: 0 });
      const rt = j.recenttracks || {};
      pages = Math.min(Number(rt['@attr']?.totalPages) || 1, 2000);
      for (const t of [].concat(rt.track || [])) {
        const uts = Number(t.date?.uts); if (!uts) continue; // „teraz gra” nie ma daty
        maxUts = Math.max(maxUts, uts);
        const d = iso(new Date(uts * 1000));
        const day = (days[d] ||= { plays: 0, map: {} });
        day.plays++;
        const a = t.artist?.['#text'] || t.artist?.name || '', n = t.name || '';
        const k = `${a}\u0000${n}`;
        (day.map[k] ||= { a, t: n, n: 0, img: img(t) }).n++;
      }
      onProgress?.(page, pages);
    }
    const items = Object.entries(days).map(([d, v]) => {
      const old = dayRec(d) || {};
      const tracks = Object.values(v.map).sort((x, y) => y.n - x.n).slice(0, 8);
      return { kind: 'music', id: `music:${d}`, data: { ...old, date: d, plays: v.plays, tracks } };
    });
    for (let i = 0; i < items.length; i += 400) await db.saveMany(items.slice(i, i + 400));
    await db.saveSettings({ ...M.settings(), musicCfg: { ...cfg(), syncedTo: maxUts, syncedAt: Date.now() } });
    return items.length;
  })().finally(() => { running = null; });
  return running;
}
// Automatycznie najwyżej co 20 minut (np. przy wejściu na „Dziś”)
export const syncIfStale = () => (ready() && Date.now() - (cfg().syncedAt || 0) > 20 * 60000 ? sync().catch(() => 0) : Promise.resolve(0));

export async function rate(d, rating) {
  const r = dayRec(d) || { date: d, plays: 0, tracks: [] };
  await db.save('music', { ...r, rating: r.rating === rating ? null : rating }, `music:${d}`);
}
export async function pick(d, track) {
  const r = dayRec(d) || { date: d, plays: 0, tracks: [] };
  await db.save('music', { ...r, pick: track, rating: null }, `music:${d}`);
}

export const starsHtml = (d, rating) => `<span class="mu-stars" role="group" aria-label="${L('Ocena', 'Rating')}">${[1, 2, 3, 4, 5].map((i) => `<button type="button" class="mu-star${rating >= i ? ' on' : ''}" data-mrate="${i}" data-d="${d}" aria-label="${i}">★</button>`).join('')}</span>`;
export const coverHtml = (s, size = 56) => `<span class="mu-cover" style="width:${size}px;height:${size}px">${s?.img ? `<img src="${esc(s.img)}" alt="" loading="lazy">` : icon('music', Math.round(size / 2.4))}</span>`;
// Karta „Piosenka dnia” (używana na „Dziś” i w zakładce Muzyka)
export function songCard(d, { link = false } = {}) {
  const r = dayRec(d), s = songOf(r);
  const head = `<div class="row-between"><h2>${icon('music', 18)} ${L('Piosenka dnia', 'Song of the day')}</h2>${link ? `<a href="#/muzyka" class="muted small">${L('muzyka', 'music')}</a>` : ''}</div>`;
  if (!ready()) return `<section class="card mu-day">${head}<p class="muted small">${L('Połącz Last.fm w zakładce Muzyka, a piosenka dnia uzupełni się sama.', 'Connect Last.fm in the Music tab and the song of the day fills itself in.')}</p></section>`;
  if (!s) return `<section class="card mu-day">${head}<p class="muted small">${L('Jeszcze nic tego dnia nie słuchane.', 'Nothing played on this day yet.')}</p></section>`;
  return `<section class="card mu-day">${head}<div class="mu-song">${coverHtml(s)}<div class="mu-meta"><b>${esc(s.t)}</b><span class="muted small">${esc(s.a)}${s.n ? ` · ${s.n}×` : ''}</span>${starsHtml(d, r?.rating || 0)}</div></div>
    <p class="muted small mu-foot">${r.pick ? L('wybrana przez Ciebie', 'picked by you') : L('najczęściej słuchana tego dnia', 'most played that day')} · ${r.plays} ${plural(r.plays, 'odsłuch', 'odsłuchy', 'odsłuchań', ['play', 'plays'])}</p></section>`;
}
// Obsługa kliknięć gwiazdek (wspólna dla widoków)
export function bindRating(el, after) {
  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-mrate]'); if (!b) return;
    await rate(b.dataset.d, Number(b.dataset.mrate)); after?.();
  });
}
