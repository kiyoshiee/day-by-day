// Widok "Bieganie": dziennik biegów, rekordy, wykresy, import ze Stravy (activities.csv).

import * as db from '../db.js';
import { barChart, lineChart } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, num, fmtNum, fmtDuration, parseDuration, fmtPace, fmtMinutes, sum, parseCSV, iso, pad, MONTHS_SHORT } from '../util.js';

const TYPES = { easy: 'Spokojny', long: 'Długi', tempo: 'Tempo', interval: 'Interwały', race: 'Zawody', trail: 'Trail' };
const FEEL = { 1: 'ciężko', 2: 'słabo', 3: 'ok', 4: 'dobrze', 5: 'lekko' };
const DISTANCES = [[5, '5 km'], [10, '10 km'], [21.0975, 'Półmaraton'], [42.195, 'Maraton']];

const pace = (r) => (r.km > 0 && r.sec > 0 ? r.sec / r.km : null);

function records(runs) {
  const out = [];
  const longest = [...runs].sort((a, b) => b.km - a.km)[0];
  if (longest) out.push({ label: 'Najdłuższy bieg', value: `${fmtNum(longest.km, 2)} km`, run: longest });
  const fast = runs.filter((r) => r.km >= 3 && pace(r)).sort((a, b) => pace(a) - pace(b))[0];
  if (fast) out.push({ label: 'Najszybsze tempo (≥ 3 km)', value: fmtPace(pace(fast)), run: fast });
  for (const [dist, label] of DISTANCES) {
    const cand = runs.filter((r) => r.km >= dist * 0.985 && pace(r)).sort((a, b) => pace(a) - pace(b))[0];
    if (cand) out.push({ label, value: fmtDuration(pace(cand) * dist), run: cand, est: Math.abs(cand.km - dist) > 0.3 });
  }
  return out;
}

export function render(p) {
  const runs = db.list('run').map((r) => ({ id: r.id, ...r.data, km: Number(r.data.km) || 0, sec: Number(r.data.sec) || 0 }))
    .sort((a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')));
  const t = today();
  const year = t.slice(0, 4), month = t.slice(0, 7);
  const yr = runs.filter((r) => r.date.startsWith(year));
  const mo = runs.filter((r) => r.date.startsWith(month));
  const ws = weekStart(t);
  const weeks = [...Array(16)].map((_, i) => addDays(ws, -7 * (15 - i)));
  const weekKm = weeks.map((w) => sum(runs.filter((r) => r.date >= w && r.date <= addDays(w, 6)).map((r) => r.km)));
  const monthsKm = [...Array(12)].map((_, i) => sum(yr.filter((r) => Number(r.date.slice(5, 7)) === i + 1).map((r) => r.km)));
  const recent = runs.filter((r) => pace(r) && r.km >= 2).slice(0, 30).reverse();
  const avgPace = yr.length && sum(yr.map((r) => r.km)) ? sum(yr.map((r) => r.sec)) / sum(yr.map((r) => r.km)) : null;
  const recs = records(runs);

  return `<header class="page-head"><div><p class="eyebrow">Aktywność</p><h1>Bieganie</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="import">${icon('upload', 18)} Import ze Stravy</button><button class="btn" data-action="add">${icon('plus', 18)} Dodaj bieg</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${year}</small><strong>${fmtNum(sum(yr.map((r) => r.km)), 0)} <span class="unit-s">km</span></strong><span class="muted small">${yr.length} biegów</span></div>
    <div class="card kpi"><small>Ten miesiąc</small><strong>${fmtNum(sum(mo.map((r) => r.km)), 1)} <span class="unit-s">km</span></strong><span class="muted small">${mo.length} biegów</span></div>
    <div class="card kpi"><small>Średnie tempo (${year})</small><strong class="kpi-txt">${avgPace ? fmtPace(avgPace) : '–'}</strong></div>
    <div class="card kpi"><small>Łącznie</small><strong>${fmtNum(sum(runs.map((r) => r.km)), 0)} <span class="unit-s">km</span></strong><span class="muted small">${fmtMinutes(sum(runs.map((r) => r.sec)) / 60)} biegu</span></div>
  </div>
  <div class="grid-2">
    <div class="card"><h3>Kilometry tygodniowo</h3>${barChart({ values: weekKm.map((v) => Math.round(v * 10) / 10), labels: weeks.map((w) => `${Number(w.slice(8))}.${w.slice(5, 7)}`), color: '#22c55e', fmt: (v) => fmtNum(v, 0), height: 170, highlightLast: true, labelEvery: 3 })}</div>
    <div class="card"><h3>Tempo ostatnich biegów</h3>${recent.length > 1 ? lineChart({ series: [{ values: recent.map((r) => Math.round(pace(r))), color: '#22c55e', area: false }], labels: recent.map((r) => `${Number(r.date.slice(8))}.${r.date.slice(5, 7)}`), height: 170, showDots: true, labelEvery: 6, yMin: Math.min(...recent.map(pace)) * 0.95, yMax: Math.max(...recent.map(pace)) * 1.03, yFmt: (v) => fmtDuration(v) }) + '<p class="muted small">niżej = szybciej</p>' : '<p class="muted">Za mało danych.</p>'}</div>
  </div>
  <section><h2 class="section-title">${icon('trophy', 20)} Rekordy</h2>
    ${recs.length ? `<div class="grid-4 recs">${recs.map((r) => `<button class="card rec" data-action="open" data-id="${r.run.id}"><small>${r.label}</small><strong>${r.value}${r.est ? '<sup title="szacunek z tempa dłuższego biegu">*</sup>' : ''}</strong><span class="muted small">${fmtDate(r.run.date)}</span></button>`).join('')}</div>
    <p class="muted small">* szacunek z tempa całego, dłuższego biegu (Strava w eksporcie nie podaje najlepszych odcinków).</p>` : `<div class="card">${emptyState('Rekordy pojawią się po pierwszych biegach.')}</div>`}
  </section>
  <div class="grid-2">
    <section class="card"><h3>Kilometry w ${year}</h3>${barChart({ values: monthsKm.map((v) => Math.round(v)), labels: MONTHS_SHORT, color: '#22c55e', fmt: (v) => v, height: 160 })}</section>
    <section class="card"><h3>Ostatnie biegi</h3>
    ${runs.length ? `<ul class="run-list">${runs.slice(0, 60).map((r) => `<li><button data-action="open" data-id="${r.id}">
      <span class="run-date">${Number(r.date.slice(8))}<small>${MONTHS_SHORT[Number(r.date.slice(5, 7)) - 1]}</small></span>
      <span class="run-main"><span><b>${fmtNum(r.km, 2)} km</b> · ${fmtDuration(r.sec)} · ${fmtPace(pace(r))}</span><small class="muted">${esc([r.name, TYPES[r.type], r.route].filter(Boolean).join(' · '))}</small></span>
      ${r.link ? `<span class="muted">${icon('link', 16)}</span>` : ''}</button></li>`).join('')}</ul>` : emptyState('Brak biegów. Dodaj pierwszy albo zaimportuj historię ze Stravy.')}
    </section>
  </div>`;
}

function runForm(r = {}, ctx) {
  const isNew = !r.id;
  openModal(`<h2>${isNew ? 'Nowy bieg' : 'Bieg'}</h2><form class="form">
    <div class="row2"><label>Data<input type="date" name="date" value="${r.date || today()}" required></label>
    <label>Godzina<input type="time" name="time" value="${r.time || ''}"></label></div>
    <div class="row2"><label>Dystans (km)<input name="km" inputmode="decimal" value="${r.km ? String(r.km).replace('.', ',') : ''}" required placeholder="5,2"></label>
    <label>Czas<input name="sec" value="${r.sec ? fmtDuration(r.sec) : ''}" required placeholder="27:45 lub 1:02:10"></label></div>
    <p class="muted small pace-preview"></p>
    <label>Nazwa<input name="name" value="${esc(r.name || '')}" placeholder="np. Poranny bieg"></label>
    <label>Trasa<input name="route" value="${esc(r.route || '')}" placeholder="np. pętla nad rzeką"></label>
    <label>Rodzaj</label>${pills('type', TYPES, r.type)}
    <label>Jak się biegło</label>${pills('feel', FEEL, r.feel)}
    <label>Link do Stravy<input name="link" type="url" value="${esc(r.link || '')}" placeholder="https://www.strava.com/activities/…"></label>
    <label>Notatka<textarea name="note" rows="2">${esc(r.note || '')}</textarea></label>
    <div class="form-actions">${isNew ? '' : `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button>`}<button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      bindPills(m);
      const f = m.querySelector('form');
      const upd = () => { const km = num(f.km.value), s = parseDuration(f.sec.value); m.querySelector('.pace-preview').textContent = km && s ? `Tempo: ${fmtPace(s / km)}` : ''; };
      f.km.oninput = f.sec.oninput = upd; upd();
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const km = num(d.km), sec = parseDuration(d.sec);
        if (!km || !sec) { toast('Podaj dystans i czas'); return; }
        await db.save('run', { ...(r.id ? db.get(r.id).data : {}), date: d.date, time: d.time, km, sec, name: d.name.trim(), route: d.route.trim(), type: d.type, feel: d.feel ? Number(d.feel) : null, link: d.link.trim(), note: d.note.trim() }, r.id || null);
        closeModal(); ctx.rerender(); toast('Zapisano bieg');
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm('Usunąć ten bieg?')) { await db.remove(r.id); closeModal(); ctx.rerender(); } });
    },
  });
}

// ---------- Import Strava ----------
const PL_MONTHS = { sty: 0, lut: 1, mar: 2, kwi: 3, maj: 4, cze: 5, lip: 6, sie: 7, wrz: 8, paź: 9, paz: 9, lis: 10, gru: 11 };
function parseStravaDate(s) {
  let d = new Date(s);
  if (isNaN(d)) {
    const m = s.match(/(\d{1,2})\s+([a-ząćęłńóśźż]+)\.?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})/i);
    if (m && PL_MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) d = new Date(Date.UTC(+m[3], PL_MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1], +m[4], +m[5]));
  } else if (!/Z|[+-]\d\d:?\d\d$/.test(s)) {
    // Strava zapisuje czas w UTC
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()));
  }
  return isNaN(d) ? null : d;
}

function importStrava(text) {
  const rows = parseCSV(text.replace(/^﻿/, ''));
  const head = rows.shift().map((h) => h.trim());
  const col = (name) => head.indexOf(name);
  const iId = col('Activity ID'), iDate = col('Activity Date'), iName = col('Activity Name'), iType = col('Activity Type'),
    iDist = col('Distance'), iMove = col('Moving Time'), iEl = col('Elapsed Time'), iDesc = col('Activity Description');
  if (iDate < 0 || iDist < 0) throw new Error('To nie wygląda na activities.csv ze Stravy');
  const items = [];
  let skipped = 0;
  for (const r of rows) {
    if (iType >= 0 && !/run|bieg/i.test(r[iType] || '')) { skipped++; continue; }
    const dt = parseStravaDate(r[iDate] || '');
    let km = num(r[iDist]);
    if (!dt || !km) { skipped++; continue; }
    if (km > 300) km = km / 1000; // metry
    const sec = num(r[iMove]) || num(r[iEl]);
    const id = r[iId] ? `run:strava-${r[iId]}` : null;
    const existing = id && db.get(id);
    items.push({
      kind: 'run', id,
      data: { ...(existing?.data || {}), date: iso(dt), time: `${pad(dt.getHours())}:${pad(dt.getMinutes())}`, km: Math.round(km * 100) / 100, sec: Math.round(sec || 0),
        name: r[iName] || existing?.data?.name || '', note: existing?.data?.note || r[iDesc] || '', link: r[iId] ? `https://www.strava.com/activities/${r[iId]}` : '', source: 'strava', type: existing?.data?.type || (/trail/i.test(r[iType]) ? 'trail' : '') },
    });
  }
  return { items, skipped };
}

function importModal(ctx) {
  openModal(`<h2>Import ze Stravy</h2>
  <ol class="steps">
    <li>Na komputerze wejdź na strava.com → <b>Ustawienia</b> → <b>Moje konto</b> → <b>Pobierz lub usuń konto</b> → <b>Poproś o archiwum</b>.</li>
    <li>Strava wyśle maila z linkiem do pliku ZIP (zwykle w kilka minut).</li>
    <li>Rozpakuj go i wybierz tutaj plik <code>activities.csv</code>.</li>
  </ol>
  <p class="muted small">Importuję tylko biegi. Ponowny import niczego nie dubluje, tylko aktualizuje.</p>
  <label class="btn file-btn">${icon('upload', 18)} Wybierz activities.csv<input type="file" accept=".csv,text/csv" hidden></label>
  <p class="import-result"></p>`, {
    onMount(m) {
      m.querySelector('input[type=file]').onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        try {
          const { items, skipped } = importStrava(await file.text());
          await db.saveMany(items);
          m.querySelector('.import-result').innerHTML = `<b>Zaimportowano ${items.length} biegów.</b> <span class="muted">(pominięto ${skipped} innych aktywności)</span>`;
          ctx.rerender();
        } catch (err) { m.querySelector('.import-result').textContent = err.message; }
      };
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { runForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/bieganie'); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    if (t.dataset.action === 'add') runForm({}, ctx);
    else if (t.dataset.action === 'import') importModal(ctx);
    else if (t.dataset.action === 'open') { const r = db.get(t.dataset.id); runForm({ id: r.id, ...r.data }, ctx); }
  });
}
