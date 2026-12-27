// Widok "Magia karciana": sesje ćwiczeń + biblioteka trików/ruchów z linkami.

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { barChart } from '../charts.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, pills, bindPills, emptyState } from '../ui.js';
import { today, addDays, weekStart, esc, itemTitle, num, sum, fmtMinutes, cap, MONTHS, MONTHS_SHORT, dm } from '../util.js';
import { L, plural, locale } from '../i18n.js';

// Nazwy jak w środowisku magików: trick = efekt dla widza, sleight = technika (pass, double lift),
// flourish = pokaz zręczności (cuts, spring), routine = kilka efektów w ciągu, theory = teoria / książki.
const CATS = { trick: 'Trick', move: 'Sleight', flourish: 'Flourish', routine: 'Routine', theory: 'Theory' };
const CATS_PL = {
  get trick() { return L('efekt dla widza', 'an effect for the audience'); },
  get move() { return L('technika, np. pass, double lift', 'a technique, e.g. pass, double lift'); },
  get flourish() { return L('pokaz zręczności, np. cuty', 'a display of skill, e.g. cuts'); },
  get routine() { return L('kilka efektów w ciągu', 'several effects in a row'); },
  get theory() { return L('książki, zasady, psychologia', 'books, principles, psychology'); },
};
const STATUS = {
  get want() { return L('Chcę się nauczyć', 'Want to learn'); },
  get learning() { return L('Uczę się', 'Learning'); },
  get mastered() { return L('Opanowane', 'Mastered'); },
  get performing() { return L('Pokazuję', 'Performing'); },
};
const STATUS_COLOR = { want: '#94a3b8', learning: '#f5a524', mastered: '#22c55e', performing: '#e11d48' };

const links = (text) => (text || '').split(/\s+/).filter((l) => /^https?:\/\//.test(l));
const host = (u) => { try { return new URL(u).hostname.replace('www.', ''); } catch { return u; } };

let monthRows = () => ''; // sesje miesiąca rysują się dopiero po jego otwarciu (jest ich ponad tysiąc)
export function render(p) {
  const tab = p.tab === 'triki' ? 'triki' : 'sesje';
  const sessions = db.list('magic').sort((a, b) => b.data.date.localeCompare(a.data.date));
  const tricks = db.list('trick').sort((a, b) => (a.data.name || '').localeCompare(b.data.name || '', locale()));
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

  // Wszystkie sesje, pogrupowane: rok → miesiąc (zwijany, domyślnie zwinięty), z sumą minut.
  monthRows = (k) => byMonth.find((g) => g.k === k)?.list.map(sessRow).join('') || '';
  const sessRow = (s) => { const names = (s.data.tricks || []).map((id) => esc(trickById[id]?.data.name || '')).filter(Boolean); return `<li><button data-action="session" data-id="${s.id}">
      <span class="run-date">${Number(s.data.date.slice(8))}<small>${MONTHS_SHORT[Number(s.data.date.slice(5, 7)) - 1]}</small></span>
      <span class="run-main"><span><b>${fmtMinutes(Number(s.data.minutes) || 0)}</b>${names.length ? ' · ' + names.join(', ') : ''}</span>
      <small class="muted">${esc((s.data.learned || '').slice(0, 140))}</small></span></button></li>`; };
  const byMonth = [];
  for (const s of sessions) { const k = s.data.date.slice(0, 7); const g = byMonth[byMonth.length - 1]; if (g && g.k === k) g.list.push(s); else byMonth.push({ k, list: [s] }); }
  const minOf = (list) => sum(list.map((s) => Number(s.data.minutes) || 0));
  const sessionsHtml = sessions.length ? `${byMonth.map((g, i) => {
      const y = g.k.slice(0, 4), newYear = i === 0 || byMonth[i - 1].k.slice(0, 4) !== y;
      const yearList = sessions.filter((s) => s.data.date.startsWith(y));
      return `${newYear ? `${i ? '</details>' : ''}<details class="month-group ms-yr"${i ? '' : ' open'}><summary><b>${y}</b><span class="muted small">${yearList.length} ${plural(yearList.length, 'sesja', 'sesje', 'sesji', ['session', 'sessions'])} · ${fmtMinutes(minOf(yearList))}</span></summary>` : ''}
      <details class="ms-month" data-k="${g.k}"><summary><b>${cap(MONTHS[Number(g.k.slice(5)) - 1])}</b><span class="muted small">${g.list.length} ${plural(g.list.length, 'sesja', 'sesje', 'sesji', ['session', 'sessions'])} · ${fmtMinutes(minOf(g.list))}</span></summary>
        <ul class="session-list"></ul></details>`;
    }).join('')}</details>`
    : emptyState(L('Brak sesji.', 'No sessions yet.'), `<button class="btn" data-action="new-session">${icon('plus', 18)} ${L('Dodaj sesję', 'Add session')}</button>`);

  const trickList = tricks.filter((x) => (!filter || x.data.status === filter) && (!cat || (x.data.cat || 'trick') === cat));
  const catCount = (k) => tricks.filter((x) => (x.data.cat || 'trick') === k).length;
  const tricksHtml = `<div class="chips">
      <a class="chip${!filter ? ' on' : ''}" href="#/magia?${qs({ s: '' })}">${L('Wszystkie', 'All')} <b>${tricks.length}</b></a>
      ${Object.entries(STATUS).map(([k, l]) => `<a class="chip${filter === k ? ' on' : ''}" style="--c:${STATUS_COLOR[k]}" href="#/magia?${qs({ s: k })}"><span class="dot"></span>${l} <b>${counts[k]}</b></a>`).join('')}
    </div>
    <div class="chips cat-chips">
      <a class="chip sm${!cat ? ' on' : ''}" href="#/magia?${qs({ c: '' })}">${L('Każdy rodzaj', 'Any kind')}</a>
      ${Object.entries(CATS).map(([k, l]) => `<a class="chip sm${cat === k ? ' on' : ''}" href="#/magia?${qs({ c: k })}" title="${esc(CATS_PL[k])}">${l} <b>${catCount(k)}</b></a>`).join('')}
    </div>
    ${trickList.length ? `<div class="trick-grid">${trickList.map((x) => `<button class="card trick" data-action="trick" data-id="${x.id}" style="--c:${STATUS_COLOR[x.data.status] || '#94a3b8'}">
      <span class="trick-status"><span class="dot"></span>${STATUS[x.data.status] || ''}</span>
      <b>${esc(x.data.name)}</b>
      <small class="muted">${esc([CATS[x.data.cat], x.data.source].filter(Boolean).join(' · '))}</small>
      ${x.data.notes ? `<span class="trick-notes">${esc(x.data.notes.slice(0, 120))}</span>` : ''}
      <span class="trick-foot">${links(x.data.links).map((l) => `<span class="link-tag">${icon('link', 12)} ${esc(host(l))}</span>`).join('')}${x.data.performed ? `<span class="link-tag">${L(`pokazany ${x.data.performed}×`, `performed ${x.data.performed}×`)}</span>` : ''}</span>
    </button>`).join('')}</div>` : `<div class="card">${emptyState(tricks.length ? L('Nic nie pasuje do filtra.', 'Nothing matches this filter.') : L('Na razie pusto. Dodaj pierwszy trick, technikę albo flourish, najlepiej z linkiem do filmu.', 'Nothing here yet. Add your first trick, move or flourish, ideally with a link to a video.'), tricks.length ? '' : `<button class="btn" data-action="new-trick">${icon('plus', 18)} ${L('Dodaj do biblioteki', 'Add to library')}</button>`)}</div>`}`;

  return `<header class="page-head"><div><p class="eyebrow">${L('Pasja', 'Hobby')}</p><h1>${esc(pageTitle('magia', L('Magia karciana', 'Card magic')))}</h1></div>
    <div class="head-actions"><button class="btn ghost" data-action="new-trick">${icon('plus', 18)} ${L('Dodaj do biblioteki', 'Add to library')}</button><button class="btn" data-action="new-session">${icon('plus', 18)} ${L('Dodaj sesję', 'Add session')}</button></div></header>
  <div class="seg block"><a href="#/magia?tab=sesje" class="${tab === 'sesje' ? 'on' : ''}">${L('Sesje', 'Sessions')}</a><a href="#/magia?tab=triki" class="${tab === 'triki' ? 'on' : ''}">${L('Biblioteka', 'Library')}</a></div>
  <div class="grid-4 kpis">
    <div class="card kpi"><small>${L('Ten miesiąc', 'This month')}</small><strong class="kpi-txt">${fmtMinutes(monthMin)}</strong><span class="muted small">${((n) => `${n} ${plural(n, 'sesja', 'sesje', 'sesji', ['session', 'sessions'])}`)(sessions.filter((s) => s.data.date.startsWith(t.slice(0, 7))).length)}</span></div>
    <div class="card kpi"><small>${L('Ten rok', 'This year')}</small><strong class="kpi-txt">${fmtMinutes(yearMin)}</strong><span class="muted small">${((n) => `${n} ${plural(n, 'sesja', 'sesje', 'sesji', ['session', 'sessions'])}`)(sessions.filter((s) => s.data.date.startsWith(t.slice(0, 4))).length)}</span></div>
    <div class="card kpi"><small>${L('Uczę się', 'Learning')}</small><strong>${counts.learning}</strong><span class="muted small">${L(`${counts.want} na liście do nauki`, `${counts.want} on the to-learn list`)}</span></div>
    <div class="card kpi"><small>${L('Opanowane i pokazywane', 'Mastered and performing')}</small><strong>${counts.mastered + counts.performing}</strong></div>
  </div>
  <div class="card"><h3>${L('Minuty ćwiczeń tygodniowo', 'Practice minutes per week')}</h3>${barChart({ values: weekMin, labels: weeks.map((w) => dm(w)), color: '#f5a524', height: 150, highlightLast: true, labelEvery: 2 })}</div>
  ${tab === 'sesje' ? `<section class="card">${sessionsHtml}</section>` : tricksHtml}
  <button class="fab" data-action="new-session" aria-label="${L('Dodaj sesję', 'Add session')}">${icon('plus', 22)}<span>${L('Sesja', 'Session')}</span></button>`;
}

export function sessionForm(s = {}, ctx) {
  const tricks = db.list('trick').filter((x) => x.data.status !== 'want' || (s.tricks || []).includes(x.id)).sort((a, b) => (a.data.name || '').localeCompare(b.data.name || '', locale()));
  const sel = new Set(s.tricks || []);
  openModal(`<h2>${s.id ? L('Edytuj sesję', 'Edit session') : L('Nowa sesja', 'New session')}</h2><form class="form">
    <div class="row2"><label>${L('Data', 'Date')}<input type="date" name="date" value="${s.date || today()}" required></label>
    <label>${L('Ile minut', 'Minutes')}<input name="minutes" inputmode="numeric" enterkeyhint="done" value="${s.minutes || ''}" required placeholder="30"${s.id ? '' : ' autofocus'}></label></div>
    ${tricks.length ? `<label>${L('Co było ćwiczone', 'Practised')}</label><div class="check-pills">${tricks.map((x) => `<label class="pill${sel.has(x.id) ? ' on' : ''}"><input type="checkbox" name="tricks" value="${x.id}"${sel.has(x.id) ? ' checked' : ''} hidden>${esc(x.data.name)}</label>`).join('')}</div>` : ''}
    <label>${L('Notatki', 'Notes')}<textarea name="learned" rows="3" placeholder="${L('np. pass wreszcie czysty z prawej strony, popracować nad kątami', 'e.g. pass finally clean from the right, work on angles')}">${esc(s.learned || '')}</textarea></label>
    <label>${L('Linki (filmy, źródła), oddziel spacją', 'Links (videos, sources), separated by spaces')}<input name="links" value="${esc(s.links || '')}" placeholder="https://…"></label>
    <div class="form-actions">${s.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
  </form>`, {
    onMount(m) {
      m.querySelectorAll('.check-pills input').forEach((c) => (c.onchange = () => c.parentElement.classList.toggle('on', c.checked)));
      m.querySelector('form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target); const d = formData(e.target);
        const minutes = num(d.minutes);
        if (!minutes) { toast(L('Podaj liczbę minut', 'Enter the number of minutes')); return; }
        await db.save('magic', { date: d.date, minutes, tricks: fd.getAll('tricks'), learned: d.learned.trim(), links: d.links.trim() }, s.id || null);
        closeModal(); ctx.rerender(); savedToast(L('Zapisano sesję', 'Session saved'));
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć tę sesję?', 'Delete this session?'))) { await db.remove(s.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

function trickForm(x = {}, ctx) {
  const sessions = x.id ? db.list('magic').filter((s) => (s.data.tricks || []).includes(x.id)) : [];
  openModal(`<h2>${x.id ? itemTitle(x.name, L('Edytuj pozycję', 'Edit entry')) : L('Nowa pozycja w bibliotece', 'New library entry')}</h2><form class="form">
    <label>${L('Nazwa', 'Name')}<input name="name" value="${esc(x.name || '')}" required placeholder="${L('np. Classic Pass, Ambitious Card, Sybil', 'e.g. Classic Pass, Ambitious Card, Sybil')}"></label>
    <label>${L('Rodzaj', 'Type')}</label>${pills('cat', CATS, x.cat || 'trick', { toggleable: false })}
    <p class="muted small cat-hint"></p>
    <label>Status</label>${pills('status', STATUS, x.status || 'learning', { toggleable: false })}
    <label>${L('Źródło / autor', 'Source / author')}<input name="source" value="${esc(x.source || '')}" placeholder="${L('np. Card College t.1, Dai Vernon, YouTube', 'e.g. Card College vol. 1, Dai Vernon, YouTube')}"></label>
    <label>${L('Linki (filmy, tutoriale), jeden pod drugim', 'Links (videos, tutorials), one per line')}<textarea name="links" rows="3" placeholder="https://youtube.com/…">${esc(x.links || '')}</textarea></label>
    <label>${L('Notatki (kroki, na co uważać, patter)', 'Notes (steps, pitfalls, patter)')}<textarea name="notes" rows="4" placeholder="${L('np. sekwencja, przygotowanie talii, puenta', 'e.g. sequence, deck setup, punchline')}">${esc(x.notes || '')}</textarea></label>
    ${x.id ? `<div class="row-between perf"><span>${L('Pokazany publiczności:', 'Performed for an audience:')} <b data-perf>${x.performed || 0}</b>×</span><button type="button" class="btn ghost sm" data-plus>${L('+1 pokaz', '+1 show')}</button></div>
    ${sessions.length ? `<p class="muted small">${L(`Ćwiczony w ${sessions.length} ${sessions.length === 1 ? 'sesji' : 'sesjach'}, łącznie ${fmtMinutes(sum(sessions.map((s) => Number(s.data.minutes) || 0)))} (cały czas sesji).`, `Practised in ${sessions.length} ${plural(sessions.length, '', '', '', ['session', 'sessions'])}, ${fmtMinutes(sum(sessions.map((s) => Number(s.data.minutes) || 0)))} in total (full session time).`)}</p>` : ''}` : ''}
    <input type="hidden" name="performed" value="${x.performed || 0}">
    ${links(x.links).length ? `<div class="link-row">${links(x.links).map((l) => `<a href="${esc(l)}" target="_blank" rel="noopener" class="link-tag">${icon('link', 12)} ${esc(host(l))}</a>`).join('')}</div>` : ''}
    <div class="form-actions">${x.id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn">${L('Zapisz', 'Save')}</button></div>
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
        const prev = (x.id && db.get(x.id)?.data) || {};
        const mastered = (d.status === 'mastered' || d.status === 'performing') && !prev.masteredOn ? today() : prev.masteredOn || null;
        await db.save('trick', { ...prev, name: d.name.trim(), cat: d.cat, status: d.status, source: d.source.trim(), links: d.links.trim(), notes: d.notes.trim(), performed: Number(d.performed) || 0, added: prev.added || today(), masteredOn: mastered }, x.id || null);
        closeModal(); ctx.rerender(); savedToast();
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => { if (confirm(L('Usunąć tę pozycję z biblioteki?', 'Delete this entry from the library?'))) { await db.remove(x.id); closeModal(); ctx.rerender(); deletedToast(); } });
    },
  });
}

export function mount(el, p, ctx) {
  if (p.add) { history.replaceState(null, '', '#/magia'); sessionForm({ date: p.d || today() }, ctx); }
  el.addEventListener('toggle', (e) => { const m = e.target, ul = m.matches?.('.ms-month[open]') && m.querySelector('ul'); if (ul && !ul.children.length) ul.innerHTML = monthRows(m.dataset.k); }, true);
  el.addEventListener('click', (e) => {
    const t = e.target.closest('[data-action]');
    if (!t) return;
    const a = t.dataset.action;
    if (a === 'new-session') sessionForm({}, ctx);
    else if (a === 'new-trick') trickForm({}, ctx);
    else if (a === 'session') { const r = db.get(t.dataset.id); if (r) sessionForm({ id: r.id, ...r.data }, ctx); else ctx.rerender(); }
    else if (a === 'trick') { const r = db.get(t.dataset.id); if (r) trickForm({ id: r.id, ...r.data }, ctx); else ctx.rerender(); }
  });
}
