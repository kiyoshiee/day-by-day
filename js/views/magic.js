// Widok "Magia karciana": sesje ćwiczeń + biblioteka trików/ruchów z linkami.

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { barChart } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, pills, bindPills, emptyState } from '../ui.js';
import { today, addDays, weekStart, fmtDate, esc, num, sum, fmtMinutes } from '../util.js';

// Nazwy jak w środowisku magików: trick = efekt dla widza, sleight = technika (pass, double lift),
// flourish = pokaz zręczności (cuts, spring), routine = kilka efektów w ciągu, theory = teoria / książki.
const CATS = { trick: 'Trick', move: 'Sleight', flourish: 'Flourish', routine: 'Routine', theory: 'Theory' };
const CATS_PL = { trick: 'efekt dla widza', move: 'technika, np. pass, double lift', flourish: 'pokaz zręczności, np. cuty', routine: 'kilka efektów w ciągu', theory: 'książki, zasady, psychologia' };
const STATUS = { want: 'Chcę się nauczyć', learning: 'Uczę się', mastered: 'Opanowane', performing: 'Pokazuję' };
const STATUS_COLOR = { want: '#94a3b8', learning: '#f5a524', mastered: '#22c55e', performing: '#e11d48' };

const links = (text) => (text || '').split(/\s+/).filter((l) => /^https?:\/\//.test(l));
const host = (u) => { try { return new URL(u).hostname.replace('www.', ''); } catch { return u; } };

export function render(p) {
  const tab = p.tab === 'triki' ? 'triki' : 'sesje';
  const sessions = db.list('magic').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const tricks = db.list('trick').sort((a, b) => a.data.name.localeCompare(b.data.name, 'pl'));
  const t = today();
  const ws = weekStart(t);
  const weeks = [...Array(12)].map((_, i) => addDays(ws, -7 * (11 - i)));
  const weekMin = weeks.map((w) => sum(sessions.filter((s) => s.data.date >= w && s.data.date <= addDays(w, 6)).map((s) => Number(s.data.minutes) || 0)));
  const monthMin = sum(sessions.filter((s) => s.data.date.startsWith(t.slice(0, 7))).map((s) => Number(s.data.minutes) || 0));
  const yearMin = sum(sessions.filter((s) => s.data.date.startsWith(t.slice(0, 4))).map((s) => Number(s.data.minutes) || 0));
  const counts = Object.fromEntries(Object.keys(STATUS).map((k) => [k, tricks.filter((x) => x.data.status === k).length]));
  const filter = p.s && STATUS[p.s] ? p.s : '';
  const cat = p.c && CATS[p.c] ? p.c : '';
  const qs = (o) => new URLSearchParams(Object.entries({ tab: 'triki', s: filter, c: cat, ...o }).filter(([, v]) => v)).toString();
  const trickById = Object.fromEntries(tricks.map((x) => [x.id, x]));

  const sessionsHtml = sessions.length ? `<ul class="session-list">${sessions.slice(0, 80).map((s) => `<li><button data-action="session" data-id="${s.id}">
      <span class="run-date">${Number(s.data.date.slice(8))}<small>${fmtDate(s.data.date, false).split(' ')[1].slice(0, 3)}</small></span>
      <span class="run-main"><span><b>${fmtMinutes(Number(s.data.minutes) || 0)}</b>${(s.data.tricks || []).length ? ' · ' + (s.data.tricks || []).map((id) => esc(trickById[id]?.data.name || '')).filter(Boolean).join(', ') : ''}</span>
      <small class="muted">${esc((s.data.learned || '').slice(0, 140))}</small></span></button></li>`).join('')}</ul>`
    : emptyState('Zapisz pierwszą sesję: ile ćwiczyłeś i czego się nauczyłeś.');

  const trickList = tricks.filter((x) => (!filter || x.data.status === filter) && (!cat || (x.data.cat || 'trick') === cat));
  const catCount = (k) => tricks.filter((x) => (x.data.cat || 'trick') === k).length;
  const tricksHtml = `<div class="chips">
      <a class="chip${!filter ? ' on' : ''}" href="#/magia?${qs({ s: '' })}">Wszystkie <b>${tricks.length}</b></a>
      ${Object.entries(STATUS).map(([k, l]) => `<a class="chip${filter === k ? ' on' : ''}" style="--c:${STATUS_COLOR[k]}" href="#/magia?${qs({ s: k })}"><span class="dot"></span>${l} <b>${counts[k]}</b></a>`).join('')}
    </div>
    <div class="chips cat-chips">
      <a class="chip sm${!cat ? ' on' : ''}" href="#/magia?${qs({ c: '' })}">Każdy rodzaj</a>
      ${Object.entries(CATS).map(([k, l]) => `<a class="chip sm${cat === k ? ' on' : ''}" href="#/magia?${qs({ c: k })}" title="${esc(CATS_PL[k])}">${l} <b>${catCount(k)}</b></a>`).join('')}
    </div>
    ${trickList.length ? `<div class="trick-grid">${trickList.map((x) => `<button class="card trick" data-action="trick" data-id="${x.id}" style="--c:${STATUS_COLOR[x.data.status] || '#94a3b8'}">
      <span class="trick-status"><span class="dot"></span>${STATUS[x.data.status] || ''}</span>
      <b>${esc(x.data.name)}</b>
      <small class="muted">${esc([CATS[x.data.cat], x.data.source].filter(Boolean).join(' · '))}</small>
      ${x.data.notes ? `<span class="trick-notes">${esc(x.data.notes.slice(0, 120))}</span>` : ''}
      <span class="trick-foot">${links(x.data.links).map((l) => `<span class="link-tag">${icon('link', 12)} ${esc(host(l))}</span>`).join('')}${x.data.performed ? `<span class="link-tag">pokazany ${x.data.performed}×</span>` : ''}</span>
    </button>`).join('')}</div>` : emptyState(tricks.length ? 'Nic nie pasuje do filtra.' : 'Dodaj tricks, sleights i flourishes, których się uczysz, z linkami do filmów i źródeł.')}`;

  return `<header class="page-head"><div><p class="eyebrow">Pasja</p><h1>${esc(pageTitle('magia', 'Magia karciana'))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="new-trick">${icon('plus', 18)} Do biblioteki</button><button class="btn" data-action="new-session">${icon('plus', 18)} Sesja</button></div></header>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>Ten miesiąc</small><strong class="kpi-txt">${fmtMinutes(monthMin)}</strong></div>
    <div class="card kpi"><small>Ten rok</small><strong class="kpi-txt">${fmtMinutes(yearMin)}</strong><span class="muted small">${sessions.filter((s) => s.data.date.startsWith(t.slice(0, 4))).length} sesji</span></div>
    <div class="card kpi"><small>Uczę się</small><strong>${counts.learning}</strong></div>
    <div class="card kpi"><small>Opanowane i pokazywane</small><strong>${counts.mastered + counts.performing}</strong></div>
  </div>
  <div class="card"><h3>Minuty ćwiczeń tygodniowo</h3>${barChart({ values: weekMin, labels: weeks.map((w) => `${Number(w.slice(8))}.${w.slice(5, 7)}`), color: '#f5a524', height: 150, highlightLast: true, labelEvery: 2 })}</div>
  <div class="seg block"><a href="#/magia" class="${tab === 'sesje' ? 'on' : ''}">Sesje</a><a href="#/magia?tab=triki" class="${tab === 'triki' ? 'on' : ''}">Biblioteka</a></div>
  ${tab === 'sesje' ? `<section class="card">${sessionsHtml}</section>` : tricksHtml}`;
}

function sessionForm(s = {}, ctx) {
  const tricks = db.list('trick').filter((x) => x.data.status !== 'want' || (s.tricks || []).includes(x.id)).sort((a, b) => a.data.name.localeCompare(b.data.name, 'pl'));
  const sel = new Set(s.tricks || []);
  openModal(`<h2>${s.id ? 'Sesja' : 'Nowa sesja'}</h2><form class="form">
    <div class="row2"><label>Data<input type="date" name="date" value="${s.date || today()}" required></label>
    <label>Ile minut<input name="minutes" inputmode="numeric" value="${s.minutes || ''}" required placeholder="30"></label></div>
    ${tricks.length ? `<label>Co ćwiczyłem</label><div class="check-pills">${tricks.map((x) => `<label class="pill${sel.has(x.id) ? ' on' : ''}"><input type="checkbox" name="tricks" value="${x.id}"${sel.has(x.id) ? ' checked' : ''} hidden>${esc(x.data.name)}</label>`).join('')}</div>` : ''}
    <label>Czego się nauczyłem / co poszło<textarea name="learned" rows="3" placeholder="np. pass wreszcie czysty z prawej strony, popracować nad kątami">${esc(s.learned || '')}</textarea></label>
    <label>Linki (filmy, źródła), oddziel spacją<input name="links" value="${esc(s.links || '')}" placeholder="https://…"></label>
    <div class="form-actions">${s.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button>` : ''}<button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      m.querySelectorAll('.check-pills input').forEach((c) => (c.onchange = () => c.parentElement.classList.toggle('on', c.checked)));
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target); const d = formData(e.target);
        const minutes = num(d.minutes);
        if (!minutes) { toast('Podaj liczbę minut'); return; }
        await db.save('magic', { date: d.date, minutes, tricks: fd.getAll('tricks'), learned: d.learned.trim(), links: d.links.trim() }, s.id || null);
        closeModal(); ctx.rerender(); toast('Zapisano sesję');
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm('Usunąć sesję?')) { await db.remove(s.id); closeModal(); ctx.rerender(); } });
    },
  });
}

function trickForm(x = {}, ctx) {
  const sessions = x.id ? db.list('magic').filter((s) => (s.data.tricks || []).includes(x.id)) : [];
  openModal(`<h2>${x.id ? esc(x.name) : 'Nowa pozycja w bibliotece'}</h2><form class="form">
    <label>Nazwa<input name="name" value="${esc(x.name || '')}" required placeholder="np. Classic Pass, Ambitious Card, Sybil"></label>
    <label>Rodzaj</label>${pills('cat', CATS, x.cat || 'trick', { toggleable: false })}
    <p class="muted small cat-hint"></p>
    <label>Status</label>${pills('status', STATUS, x.status || 'learning', { toggleable: false })}
    <label>Źródło / autor<input name="source" value="${esc(x.source || '')}" placeholder="np. Card College t.1, Dai Vernon, YouTube"></label>
    <label>Linki (filmy, tutoriale), jeden pod drugim<textarea name="links" rows="3" placeholder="https://youtube.com/…">${esc(x.links || '')}</textarea></label>
    <label>Notatki (kroki, na co uważać, patter)<textarea name="notes" rows="4">${esc(x.notes || '')}</textarea></label>
    ${x.id ? `<div class="row-between perf"><span>Pokazany publiczności: <b data-perf>${x.performed || 0}</b>×</span><button type="button" class="btn ghost sm" data-plus>+1 pokaz</button></div>
    <p class="muted small">Ćwiczony w ${sessions.length} sesjach, łącznie ${fmtMinutes(sum(sessions.map((s) => Number(s.data.minutes) || 0)))} (cały czas sesji).</p>` : ''}
    <input type="hidden" name="performed" value="${x.performed || 0}">
    ${links(x.links).length ? `<div class="link-row">${links(x.links).map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener" class="link-tag">${icon('link', 12)} ${esc(host(l))}</a>`).join('')}</div>` : ''}
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} Usuń</button>` : ''}<button class="btn">Zapisz</button></div>
  </form>`, {
    onMount(m) {
      bindPills(m);
      const f = m.querySelector('form');
      const hint = () => { m.querySelector('.cat-hint').textContent = CATS_PL[f.cat.value] || ''; };
      m.addEventListener('click', (e) => { if (e.target.closest('[data-pill="cat"]')) hint(); });
      hint();
      m.querySelector('[data-plus]')?.addEventListener('click', () => { f.performed.value = Number(f.performed.value) + 1; m.querySelector('[data-perf]').textContent = f.performed.value; });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = formData(f);
        const prev = x.id ? db.get(x.id).data : {};
        const mastered = (d.status === 'mastered' || d.status === 'performing') && !prev.masteredOn ? today() : prev.masteredOn || null;
        await db.save('trick', { ...prev, name: d.name.trim(), cat: d.cat, status: d.status, source: d.source.trim(), links: d.links.trim(), notes: d.notes.trim(), performed: Number(d.performed) || 0, added: prev.added || today(), masteredOn: mastered }, x.id || null);
        closeModal(); ctx.rerender();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm('Usunąć z biblioteki?')) { await db.remove(x.id); closeModal(); ctx.rerender(); } });
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { sessionForm({ date: p.d || today() }, ctx); history.replaceState(null, '', '#/magia'); }
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'new-session') sessionForm({}, ctx);
    else if (a === 'new-trick') trickForm({}, ctx);
    else if (a === 'session') { const r = db.get(t.dataset.id); sessionForm({ id: r.id, ...r.data }, ctx); }
    else if (a === 'trick') { const r = db.get(t.dataset.id); trickForm({ id: r.id, ...r.data }, ctx); }
  });
}
