// Wspólny widok dla sportów dystansowych: Bieganie i Rower.
// Dziennik treningów, rekordy, wykresy, import ze Stravy (activities.csv – biegi i jazdy naraz).

import * as db from '../db.js';
import * as strava from '../strava.js';
import { barChart, lineChart } from '../charts.js';
import { icon, openModal, closeModal, toast, pills, bindPills, emptyState, formData } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, num, fmtNum, fmtDuration, parseDuration, fmtPace, fmtMinutes, sum, parseCSV, iso, pad, MONTHS_SHORT } from '../util.js';

const FEEL = { 1: 'ciężko', 2: 'słabo', 3: 'ok', 4: 'dobrze', 5: 'lekko' };

export const SPORTS = {
  run: {
    kind: 'run', route: 'bieganie', title: 'Bieganie', noun: 'bieg', nounPl: 'biegów', addLabel: 'Dodaj bieg', newTitle: 'Nowy bieg',
    color: '#22c55e', speed: 'pace', fastMinKm: 3, namePh: 'np. Poranny bieg', routePh: 'np. pętla nad rzeką',
    types: { easy: 'Spokojny', long: 'Długi', tempo: 'Tempo', interval: 'Interwały', race: 'Zawody', trail: 'Trail' },
    distances: [[5, '5 km'], [10, '10 km'], [21.0975, 'Półmaraton'], [42.195, 'Maraton']],
  },
  ride: {
    kind: 'ride', route: 'rower', title: 'Rower', noun: 'jazda', nounPl: 'jazd', addLabel: 'Dodaj jazdę', newTitle: 'Nowa jazda',
    color: '#0ea5e9', speed: 'kmh', fastMinKm: 10, namePh: 'np. Popołudniowa jazda', routePh: 'np. Wisła do Tyńca i z powrotem',
    types: { road: 'Szosa', gravel: 'Gravel', mtb: 'MTB', city: 'Miasto / dojazd', trainer: 'Trenażer', ebike: 'E-bike' },
    distances: [[20, '20 km'], [40, '40 km'], [100, '100 km']],
  },
};

const pace = (r) => (r.km > 0 && r.sec > 0 ? r.sec / r.km : null);
const kmh = (r) => (r.km > 0 && r.sec > 0 ? r.km / (r.sec / 3600) : null);
const fmtKmh = (v) => (v ? `${fmtNum(v, 1)} km/h` : '–');

function records(cfg, items) {
  const out = [];
  const longest = [...items].sort((a, b) => b.km - a.km)[0];
  if (longest) out.push({ label: cfg.kind === 'run' ? 'Najdłuższy bieg' : 'Najdłuższa jazda', value: `${fmtNum(longest.km, cfg.kind === 'run' ? 2 : 1)} km`, item: longest });
  const cand = items.filter((r) => r.km >= cfg.fastMinKm && pace(r));
  const fast = cand.sort((a, b) => pace(a) - pace(b))[0];
  if (fast) out.push(cfg.speed === 'pace'
    ? { label: `Najszybsze tempo (≥ ${cfg.fastMinKm} km)`, value: fmtPace(pace(fast)), item: fast }
    : { label: `Najwyższa średnia (≥ ${cfg.fastMinKm} km)`, value: fmtKmh(kmh(fast)), item: fast });
  const climb = [...items].filter((r) => r.elev).sort((a, b) => b.elev - a.elev)[0];
  if (climb) out.push({ label: 'Największe przewyższenie', value: `${fmtNum(climb.elev, 0)} m`, item: climb });
  for (const [dist, label] of cfg.distances) {
    const c = items.filter((r) => r.km >= dist * 0.985 && pace(r)).sort((a, b) => pace(a) - pace(b))[0];
    if (c) out.push({ label, value: fmtDuration(pace(c) * dist), item: c, est: Math.abs(c.km - dist) > dist * 0.03 });
  }
  return out;
}

function stravaButton() {
  if (!strava.configured() || !db.sync.user) return '';
  const st = strava.cachedStatus();
  return st?.connected
    ? `<button class="btn ghost strava" data-action="strava-sync" title="Pobierz nowe treningi ze Stravy">${icon('sync', 18)} Strava</button>`
    : `<button class="btn strava" data-action="strava-connect">${icon('link', 18)} Połącz ze Stravą</button>`;
}

const speedText = (cfg, r) => (cfg.speed === 'pace' ? fmtPace(pace(r)) : fmtKmh(kmh(r)));

export function makeSport(cfg) {
  function render() {
    const items = db.list(cfg.kind).map((r) => ({ id: r.id, ...r.data, km: Number(r.data.km) || 0, sec: Number(r.data.sec) || 0, elev: Number(r.data.elev) || 0 }))
      .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
    const t = today();
    const year = t.slice(0, 4), month = t.slice(0, 7);
    const yr = items.filter((r) => r.date.startsWith(year));
    const mo = items.filter((r) => r.date.startsWith(month));
    const ws = weekStart(t);
    const weeks = [...Array(16)].map((_, i) => addDays(ws, -7 * (15 - i)));
    const weekKm = weeks.map((w) => sum(items.filter((r) => r.date >= w && r.date <= addDays(w, 6)).map((r) => r.km)));
    const monthsKm = [...Array(12)].map((_, i) => sum(yr.filter((r) => Number(r.date.slice(5, 7)) === i + 1).map((r) => r.km)));
    const recent = items.filter((r) => pace(r) && r.km >= 2).slice(0, 30).reverse();
    const yrKm = sum(yr.map((r) => r.km)), yrSec = sum(yr.map((r) => r.sec));
    const avgSpeed = yrKm && yrSec ? (cfg.speed === 'pace' ? fmtPace(yrSec / yrKm) : fmtKmh(yrKm / (yrSec / 3600))) : '–';
    const recs = records(cfg, items);
    const speedVals = recent.map((r) => (cfg.speed === 'pace' ? Math.round(pace(r)) : Math.round(kmh(r) * 10) / 10));

    return `<header class="page-head"><div><p class="eyebrow">Aktywność</p><h1>${cfg.title}</h1></div>
      <div class="head-actions">${stravaButton()}<button class="btn ghost" data-action="import" title="Import z pliku activities.csv">${icon('upload', 18)} ${strava.configured() ? 'Plik CSV' : 'Import ze Stravy'}</button><button class="btn" data-action="add">${icon('plus', 18)} ${cfg.addLabel}</button></div></header>
    <div class="grid-4 kpis">
      <div class="card kpi"><small>${year}</small><strong>${fmtNum(yrKm, 0)} <span class="unit-s">km</span></strong><span class="muted small">${yr.length} ${cfg.nounPl}</span></div>
      <div class="card kpi"><small>Ten miesiąc</small><strong>${fmtNum(sum(mo.map((r) => r.km)), 1)} <span class="unit-s">km</span></strong><span class="muted small">${mo.length} ${cfg.nounPl}</span></div>
      <div class="card kpi"><small>${cfg.speed === 'pace' ? 'Średnie tempo' : 'Średnia prędkość'} (${year})</small><strong class="kpi-txt">${avgSpeed}</strong>${yr.some((r) => r.elev) ? `<span class="muted small">${fmtNum(sum(yr.map((r) => r.elev)), 0)} m w górę</span>` : ''}</div>
      <div class="card kpi"><small>Łącznie</small><strong>${fmtNum(sum(items.map((r) => r.km)), 0)} <span class="unit-s">km</span></strong><span class="muted small">${fmtMinutes(sum(items.map((r) => r.sec)) / 60)} w ruchu</span></div>
    </div>
    <div class="grid-2">
      <div class="card"><h3>Kilometry tygodniowo</h3>${barChart({ values: weekKm.map((v) => Math.round(v * 10) / 10), labels: weeks.map((w) => `${Number(w.slice(8))}.${w.slice(5, 7)}`), color: cfg.color, fmt: (v) => fmtNum(v, 0), height: 170, highlightLast: true, labelEvery: 3 })}</div>
      <div class="card"><h3>${cfg.speed === 'pace' ? 'Tempo' : 'Średnia prędkość'} ostatnich treningów</h3>${recent.length > 1 ? lineChart({ series: [{ values: speedVals, color: cfg.color }], labels: recent.map((r) => `${Number(r.date.slice(8))}.${r.date.slice(5, 7)}`), height: 170, showDots: true, labelEvery: 6, yMin: Math.min(...speedVals) * 0.95, yMax: Math.max(...speedVals) * 1.03, yFmt: (v) => (cfg.speed === 'pace' ? fmtDuration(v) : fmtNum(v, 0)) }) + `<p class="muted small">${cfg.speed === 'pace' ? 'niżej = szybciej' : 'km/h, wyżej = szybciej'}</p>` : '<p class="muted">Za mało danych.</p>'}</div>
    </div>
    <section><h2 class="section-title">${icon('trophy', 20)} Rekordy</h2>
      ${recs.length ? `<div class="grid-4 recs">${recs.map((r) => `<button class="card rec" data-action="open" data-id="${r.item.id}"><small>${r.label}</small><strong>${r.value}${r.est ? '<sup title="szacunek z tempa dłuższego treningu">*</sup>' : ''}</strong><span class="muted small">${fmtDate(r.item.date)}</span></button>`).join('')}</div>
      ${recs.some((r) => r.est) ? '<p class="muted small">* szacunek ze średniej całego, dłuższego treningu (Strava w eksporcie nie podaje najlepszych odcinków).</p>' : ''}` : `<div class="card">${emptyState('Rekordy pojawią się po pierwszych treningach.')}</div>`}
    </section>
    <div class="grid-2">
      <section class="card"><h3>Kilometry w ${year}</h3>${barChart({ values: monthsKm.map((v) => Math.round(v)), labels: MONTHS_SHORT, color: cfg.color, fmt: (v) => v, height: 160 })}</section>
      <section class="card"><h3>Ostatnie</h3>
      ${items.length ? `<ul class="run-list">${items.slice(0, 80).map((r) => `<li><button data-action="open" data-id="${r.id}">
        <span class="run-date">${Number(r.date.slice(8))}<small>${MONTHS_SHORT[Number(r.date.slice(5, 7)) - 1]}</small></span>
        <span class="run-main"><span><b>${fmtNum(r.km, cfg.kind === 'run' ? 2 : 1)} km</b> · ${fmtDuration(r.sec)} · ${speedText(cfg, r)}${r.elev ? ` · ↗ ${fmtNum(r.elev, 0)} m` : ''}</span><small class="muted">${esc([r.name, cfg.types[r.type], r.route].filter(Boolean).join(' · '))}</small></span>
        ${r.link ? `<span class="muted">${icon('link', 16)}</span>` : ''}</button></li>`).join('')}</ul>` : emptyState(`Pusto. Dodaj pierwszy trening albo zaimportuj historię ze Stravy.`)}
      </section>
    </div>`;
  }

  function form(r = {}, ctx) {
    const isNew = !r.id;
    openModal(`<h2>${isNew ? cfg.newTitle : cfg.title}</h2><form class="form">
      <div class="row2"><label>Data<input type="date" name="date" value="${r.date || today()}" required></label>
      <label>Godzina<input type="time" name="time" value="${r.time || ''}"></label></div>
      <div class="row2"><label>Dystans (km)<input name="km" inputmode="decimal" value="${r.km ? String(r.km).replace('.', ',') : ''}" required placeholder="${cfg.kind === 'run' ? '5,2' : '42,5'}"></label>
      <label>Czas<input name="sec" value="${r.sec ? fmtDuration(r.sec) : ''}" required placeholder="${cfg.kind === 'run' ? '27:45' : '1:35:00'}"></label></div>
      <p class="muted small pace-preview"></p>
      <div class="row2"><label>Przewyższenie (m)<input name="elev" inputmode="numeric" value="${r.elev || ''}" placeholder="opcjonalnie"></label>
      <label>Nazwa<input name="name" value="${esc(r.name || '')}" placeholder="${esc(cfg.namePh)}"></label></div>
      <label>Trasa<input name="route" value="${esc(r.route || '')}" placeholder="${esc(cfg.routePh)}"></label>
      <label>Rodzaj</label>${pills('type', cfg.types, r.type)}
      <label>Jak się jechało / biegło</label>${pills('feel', FEEL, r.feel)}
      <label>Link do Stravy<input name="link" type="url" value="${esc(r.link || '')}" placeholder="https://www.strava.com/activities/…"></label>
      <label>Notatka<textarea name="note" rows="2">${esc(r.note || '')}</textarea></label>
      <div class="form-actions">${isNew ? '' : `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button>`}<button class="btn">Zapisz</button></div>
    </form>`, {
      onMount(m) {
        bindPills(m);
        const f = m.querySelector('form');
        const upd = () => { const km = num(f.km.value), s = parseDuration(f.sec.value); m.querySelector('.pace-preview').textContent = km && s ? (cfg.speed === 'pace' ? `Tempo: ${fmtPace(s / km)}` : `Średnia: ${fmtKmh(km / (s / 3600))}`) : ''; };
        f.km.oninput = f.sec.oninput = upd; upd();
        f.onsubmit = async (e) => {
          e.preventDefault();
          const d = formData(f);
          const km = num(d.km), sec = parseDuration(d.sec);
          if (!km || !sec) { toast('Podaj dystans i czas'); return; }
          await db.save(cfg.kind, { ...(r.id ? db.get(r.id).data : {}), date: d.date, time: d.time, km, sec, elev: num(d.elev), name: d.name.trim(), route: d.route.trim(), type: d.type, feel: d.feel ? Number(d.feel) : null, link: d.link.trim(), note: d.note.trim() }, r.id || null);
          closeModal(); ctx.rerender(); toast('Zapisano');
        };
        m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm('Usunąć ten trening?')) { await db.remove(r.id); closeModal(); ctx.rerender(); } });
      },
    });
  }

  function mount(el, p, ctx) {
    if (p.add) { form({ date: p.d || today() }, ctx); history.replaceState(null, '', `#/${cfg.route}`); }
    el.addEventListener('click', (e) => {
      const t = e.target.closest('[data-action]');
      if (!t) return;
      if (t.dataset.action === 'add') form({}, ctx);
      else if (t.dataset.action === 'import') importModal(ctx);
      else if (t.dataset.action === 'strava-connect') strava.connect();
      else if (t.dataset.action === 'strava-sync') {
        t.disabled = true; t.textContent = 'Pobieram…';
        strava.sync().then((r) => { toast(r.added ? `Strava: ${r.added} nowych treningów` : 'Strava: wszystko aktualne'); ctx.rerender(); })
          .catch((err) => { toast(err.message, 6000); ctx.rerender(); });
      }
      else if (t.dataset.action === 'open') { const r = db.get(t.dataset.id); form({ id: r.id, ...r.data }, ctx); }
    });
  }
  return { render, mount };
}

// ---------- Import Strava (biegi + rower z jednego pliku) ----------
const PL_MONTHS = { sty: 0, lut: 1, mar: 2, kwi: 3, maj: 4, cze: 5, lip: 6, sie: 7, wrz: 8, paź: 9, paz: 9, lis: 10, gru: 11 };
function parseStravaDate(s) {
  let d = new Date(s);
  if (isNaN(d)) {
    const m = s.match(/(\d{1,2})\s+([a-ząćęłńóśźż]+)\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})/i);
    const mi = m && PL_MONTHS[m[2].slice(0, 3).toLowerCase()];
    if (mi !== undefined && m) d = new Date(Date.UTC(+m[3], mi, +m[1], +m[4], +m[5]));
  } else if (!/Z|[+-]\d\d:?\d\d$/.test(s)) {
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds())); // Strava: UTC
  }
  return isNaN(d) ? null : d;
}

export function classifyStrava(type) {
  const t = (type || '').toLowerCase();
  if (/ride|bike|rower|cycl|jazda/.test(t)) {
    const sub = /virtual|wirtual/.test(t) ? 'trainer' : /e-?bike|elektr/.test(t) ? 'ebike' : /gravel/.test(t) ? 'gravel' : /mountain|mtb|górsk/.test(t) ? 'mtb' : '';
    return { kind: 'ride', type: sub };
  }
  if (/run|bieg/.test(t)) return { kind: 'run', type: /trail/.test(t) ? 'trail' : '' };
  return null;
}

export function importStravaCSV(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  const head = rows.shift().map((h) => h.trim());
  const col = (name) => head.indexOf(name);
  const iId = col('Activity ID'), iDate = col('Activity Date'), iName = col('Activity Name'), iType = col('Activity Type'),
    iDist = col('Distance'), iMove = col('Moving Time'), iEl = col('Elapsed Time'), iDesc = col('Activity Description'), iElev = col('Elevation Gain');
  if (iDate < 0 || iDist < 0) throw new Error('To nie wygląda na activities.csv ze Stravy');
  const items = [];
  const counts = { run: 0, ride: 0, skipped: 0 };
  for (const r of rows) {
    const cls = classifyStrava(r[iType]);
    if (!cls) { counts.skipped++; continue; }
    const dt = parseStravaDate(r[iDate] || '');
    let km = num(r[iDist]);
    if (!dt || !km) { counts.skipped++; continue; }
    if (km > 1000) km = km / 1000; // metry
    const sec = num(r[iMove]) || num(r[iEl]);
    const id = r[iId] ? `${cls.kind}:strava-${r[iId]}` : null;
    const existing = id && db.get(id);
    items.push({
      kind: cls.kind, id,
      data: { ...(existing?.data || {}), date: iso(dt), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, km: Math.round(km * 100) / 100, sec: Math.round(sec || 0),
        elev: iElev >= 0 && num(r[iElev]) ? Math.round(num(r[iElev])) : existing?.data?.elev ?? null,
        name: r[iName] || existing?.data?.name || '', note: existing?.data?.note || r[iDesc] || '', link: r[iId] ? `https://www.strava.com/activities/${r[iId]}` : '', source: 'strava', type: existing?.data?.type || cls.type },
    });
    counts[cls.kind]++;
  }
  return { items, counts };
}

function importModal(ctx) {
  openModal(`<h2>Import ze Stravy</h2>
  <ol class="steps">
    <li>Na komputerze wejdź na strava.com → <b>Ustawienia</b> → <b>Moje konto</b> → <b>Pobierz lub usuń konto</b> → <b>Poproś o archiwum</b>.</li>
    <li>Strava wyśle maila z linkiem do pliku ZIP (zwykle w kilka minut).</li>
    <li>Rozpakuj go i wybierz tutaj plik <code>activities.csv</code>.</li>
  </ol>
  <p class="muted small">Importuję biegi i jazdy rowerem naraz (inne aktywności pomijam). Ponowny import niczego nie dubluje, tylko aktualizuje.</p>
  <label class="btn file-btn">${icon('upload', 18)} Wybierz activities.csv<input type="file" accept=".csv,text/csv" hidden></label>
  <p class="import-result"></p>`, {
    onMount(m) {
      m.querySelector('input[type=file]').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const { items, counts } = importStravaCSV(await file.text());
          await db.saveMany(items);
          m.querySelector('.import-result').innerHTML = `<b>Zaimportowano: ${counts.run} biegów i ${counts.ride} jazd rowerem.</b> <span class="muted">(pominięto ${counts.skipped} innych aktywności)</span>`;
          ctx.rerender();
        } catch (err) { m.querySelector('.import-result').textContent = err.message; }
      };
    },
  });
}
