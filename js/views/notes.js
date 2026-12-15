// Widok „Notatki”: szybkie myśli i dłuższe notatki. Etykiety = #słowa w tekście (jak w Zadaniach),
// przypinanie, szukanie, proste formatowanie (**pogrubienie**, *kursywa*, # nagłówek, - lista, - [ ] do zrobienia),
// autozapis, zamiana w zadanie albo zakupy. Wygląd: lista po lewej, otwarta notatka jak kartka z zeszytu po prawej
// (na telefonie: lista albo kartka – ?n=<id> | new).
// Rekord: note:<id> → { title, body, pinned, created, updated }

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { icon, toast, confirmBox, deletedToast } from '../ui.js';
import { today, esc, dm } from '../util.js';
import { L } from '../i18n.js';

// --- etykiety i formatowanie ---
const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]{1,30})/gu;
const TAGS_ONLY = /^(#[\p{L}\p{N}_-]{1,30}\s*)+$/u;
export const noteTags = (n) => [...new Set([...`${n.title || ''}\n${n.body || ''}`.matchAll(TAG_RE)].map((m) => m[2].toLowerCase()))];
const noteTitle = (n) => (n.title || '').trim() || (n.body || '').trim().split('\n')[0].replace(/^[#\-*\s[\]x]+/i, '').slice(0, 80) || L('Bez tytułu', 'Untitled');

function inline(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>')
    .replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
    .replace(TAG_RE, '$1<span class="nt-tag">#$2</span>');
}
// Tekst → HTML. Pola „- [ ]” dostają numer linii, żeby dało się je odhaczać na karcie.
export function renderBody(body = "", maxLines = Infinity, skip = 0) {
  const out = []; let list = null, shown = 0;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  const lines = body.split('\n');
  for (let i = skip; i < lines.length && shown < maxLines; i++) {
    const ln = lines[i], t = ln.trim();
    const cb = /^[-*]\s\[( |x)\]\s?(.*)$/i.exec(t), li = /^[-*•]\s+(.*)$/.exec(t), h = /^#{1,3}\s+(.*)$/.exec(t);
    if (!t) { close(); continue; }
    if (TAGS_ONLY.test(t)) continue; // linia z samymi etykietami – widać je jako plakietki
    shown++;
    if (cb) { if (list !== 'ul class="nt-checks"') { close(); out.push('<ul class="nt-checks">'); list = 'ul class="nt-checks"'; } out.push(`<li class="${cb[1] !== ' ' ? 'on' : ''}"><button type="button" class="nt-cb" data-line="${i}" aria-label="${L('Odhacz', 'Tick')}">${cb[1] !== ' ' ? icon('check', 12) : ''}</button><span>${inline(cb[2])}</span></li>`); continue; }
    if (li) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(li[1])}</li>`); continue; }
    close();
    out.push(h ? `<h4>${inline(h[1])}</h4>` : `<p>${inline(ln)}</p>`);
  }
  close();
  return out.join('').replace(/<\/ul class="nt-checks">/g, '</ul>');
}
const toggleLine = (body, i) => body.split('\n').map((l, j) => (j !== i ? l : l.replace(/\[( |x)\]/i, (_, c) => (c === ' ' ? '[x]' : '[ ]')))).join('\n');

// --- pasek formatowania ---
const TOOLS = [['b', 'B', L('Pogrubienie', 'Bold')], ['i', 'I', L('Kursywa', 'Italic')], ['h', 'H', L('Nagłówek', 'Heading')], ['ul', '•', L('Lista', 'List')], ['cb', '☐', L('Do zrobienia', 'To-do')]];
function applyTool(ta, k) {
  const { selectionStart: s, selectionEnd: e, value: v } = ta;
  if (k === 'b' || k === 'i') {
    const m = k === 'b' ? '**' : '*', sel = v.slice(s, e) || L('tekst', 'text');
    ta.setRangeText(`${m}${sel}${m}`, s, e, 'end'); ta.setSelectionRange(s + m.length, s + m.length + sel.length);
  } else {
    const pre = { h: '# ', ul: '- ', cb: '- [ ] ' }[k];
    const ls = v.lastIndexOf('\n', s - 1) + 1, le = v.indexOf('\n', e) < 0 ? v.length : v.indexOf('\n', e);
    const block = v.slice(ls, le).split('\n').map((l) => (l.startsWith(pre) ? l.slice(pre.length) : pre + l.replace(/^(#{1,3} |- \[[ x]\] |- )/i, ''))).join('\n');
    ta.setRangeText(block, ls, le, 'end');
  }
  ta.focus(); ta.dispatchEvent(new Event('input'));
}

const notes = () => db.list('note').filter((r) => (r.data.title || r.data.body || '').trim());
const sortNotes = (a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || (b.data.updated || '').localeCompare(a.data.updated || '');
const wide = () => window.matchMedia('(min-width: 820px)').matches;
const preview = (n) => { const ls = (n.body || '').split('\n').map((l) => l.replace(/^([-*•]\s(\[[ x]\]\s)?|#{1,3}\s)/i, '').replace(/\*+/g, '').trim()).filter((l) => l && !TAGS_ONLY.test(l)); return ((n.title || '').trim() ? ls[0] : ls[1]) || ''; };
// kolor etykiety stały dla nazwy (pastelowe „karteczki”)
const TAG_COL = ['#7cb7ff', '#f59ac0', '#6fd6b0', '#f5c26b', '#b79cff', '#ff9f80'];
const tagCol = (t) => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TAG_COL[h % TAG_COL.length]; };
const pill = (t) => `<span class="nb-pill" style="--tc:${tagCol(t)}">${esc(t)}</span>`;
const fmtFull = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString(document.documentElement.lang === 'pl' ? 'pl-PL' : 'en-GB', { day: 'numeric', month: wide() ? 'long' : 'short', year: 'numeric' })} · ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const link = (p, extra = {}) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ tag: p.tag, q: p.q, ...extra })) if (v) u.set(k, v); return `#/notatki${u.toString() ? '?' + u : ''}`; };

function row(r, on, p) {
  const n = r.data, tags = noteTags(n);
  return `<a class="nb-row${on ? ' on' : ''}" href="${link(p, { n: r.id })}" data-id="${r.id}">
    <span class="nb-row-t">${n.pinned ? `<span class="nb-pin">${icon('pin', 13)}</span>` : ''}<b>${esc(noteTitle(n))}</b></span>
    <span class="nb-row-p">${esc(preview(n)) || '&nbsp;'}</span>
    <span class="nb-row-m">${tags.slice(0, 3).map(pill).join('')}<small>${dm((n.updated || n.created || new Date().toISOString()).slice(0, 10))}</small></span>
  </a>`;
}

// Kartka z zeszytu: data, tytuł, etykiety, treść (podgląd z ptaszkami albo pisanie)
function pageHtml(rid, n, editing) {
  const tags = noteTags(n), empty = !(n.title || '').trim() && !(n.body || '').trim();
  return `<div class="nb-paper${editing ? ' editing' : ''}">
    <div class="nb-top"><small>${n.updated || n.created ? fmtFull(n.updated || n.created) : L('Nowa kartka', 'New page')}</small>
      <span class="nb-acts">
        <button type="button" class="nb-ic${n.pinned ? ' on' : ''}" data-pin title="${n.pinned ? L('Odepnij', 'Unpin') : L('Przypnij', 'Pin')}" aria-label="${n.pinned ? L('Odepnij', 'Unpin') : L('Przypnij', 'Pin')}">${icon('pin', 16)}</button>
        <button type="button" class="nb-ic" data-to="task" title="${L('Na zadanie', 'To task')}" aria-label="${L('Na zadanie', 'To task')}" ${empty ? 'disabled' : ''}>${icon('tasks', 16)}</button>
        <button type="button" class="nb-ic" data-to="shop" title="${L('Na zakupy', 'To shopping')}" aria-label="${L('Na zakupy', 'To shopping')}" ${empty ? 'disabled' : ''}>${icon('cart', 16)}</button>
        <button type="button" class="nb-ic" data-del title="${L('Usuń', 'Delete')}" aria-label="${L('Usuń notatkę', 'Delete note')}" ${rid ? '' : 'disabled'}>${icon('trash', 16)}</button>
      </span></div>
    <textarea class="nb-title" name="title" rows="1" placeholder="${L('Tytuł', 'Title')}" autocomplete="off">${esc(n.title || '')}</textarea>
    <div class="nb-tags">${tags.map(pill).join('')}<button type="button" class="nb-addtag" data-addtag>+ ${L('etykieta', 'tag')}</button><input class="nb-tagin" hidden placeholder="${L('etykieta + Enter', 'tag + Enter')}" autocomplete="off"></div>
    ${editing ? `<div class="nb-bar">${TOOLS.map(([k, l, t]) => `<button type="button" class="nt-tool" data-tool="${k}" title="${t}" aria-label="${t}">${l}</button>`).join('')}<button type="button" class="nb-done" data-view>${L('Gotowe', 'Done')}</button></div>
      <textarea class="nb-text" name="body" placeholder="${L('Pisz… (#etykieta, - lista, - [ ] do zrobienia)', 'Write… (#tag, - list, - [ ] to-do)')}">${esc(n.body || '')}</textarea>`
      : `<div class="nb-view" data-edit title="${L('Kliknij, żeby pisać', 'Click to write')}">${(n.body || '').trim() ? renderBody(n.body) : `<p class="muted">${L('Kliknij, żeby pisać…', 'Click to write…')}</p>`}</div>`}
  </div>`;
}

export function render(p = {}) {
  const q = (p.q || '').trim().toLowerCase(), tag = (p.tag || '').toLowerCase();
  const all = notes().sort(sortNotes);
  const tagCount = {}; for (const r of all) for (const t of noteTags(r.data)) tagCount[t] = (tagCount[t] || 0) + 1;
  const list = all.filter((r) => (!tag || noteTags(r.data).includes(tag)) && (!q || `${r.data.title || ''}\n${r.data.body || ''}`.toLowerCase().includes(q)));
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const selId = p.n === 'new' ? 'new' : (p.n && db.get(p.n) ? p.n : (wide() ? list[0]?.id || 'new' : null));
  const open = !!p.n;
  return `<header class="page-head"><div><p class="eyebrow">${L('Głowa', 'Mind')}</p><h1>${esc(pageTitle('notatki', L('Notatki', 'Notes')))}</h1><p class="muted nb-sub">${L('Pomysły, listy i wszystko, co chcesz zachować.', 'Ideas, lists and anything you want to keep.')}</p></div>
      <a class="btn" href="${link(p, { n: 'new' })}">${icon('plus', 18)}<span>${L('Nowa notatka', 'New note')}</span></a></header>
    <form class="nt-quick" data-quick><span>${icon('edit', 16)}</span><input name="t" placeholder="${L('Złap myśl – dopracujesz później', 'Catch a thought – edit it later')}" autocomplete="off" aria-label="${L('Szybka notatka', 'Quick note')}"></form>
    <div class="nb${open ? ' has-open' : ''}">
      <aside class="nb-list">
        <label class="nt-search">${icon('search', 16)}<input type="search" name="q" value="${esc(p.q || '')}" placeholder="${L('Szukaj w notatkach', 'Search notes')}" aria-label="${L('Szukaj', 'Search')}"></label>
        ${tags.length ? `<div class="nb-filter"><a href="${link({ q: p.q })}" class="${tag ? '' : 'on'}">${L('Wszystkie', 'All')}</a>${tags.map(([t, c]) => `<a href="${link({ q: p.q }, { tag: t })}" class="${t === tag ? 'on' : ''}" style="--tc:${tagCol(t)}">${esc(t)} <small>${c}</small></a>`).join('')}</div>` : ''}
        <div class="nb-rows">${!all.length ? `<p class="muted nb-none">${L('Pusto. Wpisz myśl w polu wyżej albo zacznij nową notatkę.', 'Empty. Type a thought above or start a new note.')}</p>`
          : !list.length ? `<p class="muted nb-none">${L('Nic nie pasuje.', 'Nothing matches.')}</p>` : list.map((r) => row(r, r.id === selId, p)).join('')}</div>
      </aside>
      <section class="nb-page">${open ? `<a class="nb-back" href="${link(p)}">${icon('left', 16)} ${L('Wszystkie notatki', 'All notes')}</a>` : ''}<div class="nb-paper-wrap" data-page="${selId || ''}"></div></section>
    </div>`;
}

let onLeave = null;
export function mount(el, p, ctx) {
  const rerender = () => ctx.rerender();
  // --- kartka ---
  const wrap = el.querySelector('.nb-paper-wrap'), selId = wrap?.dataset.page;
  if (wrap && selId) {
    let rid = selId === 'new' ? null : selId;
    const data = rid ? { ...db.get(rid).data } : { title: '', body: p.tag ? `#${p.tag} ` : '', pinned: false, created: '' };
    let editing = !rid || !(data.body || '').trim(), timer = null;
    const saved = () => { const r = el.querySelector(`.nb-row[data-id="${rid}"]`); if (r) { r.querySelector('.nb-row-t b').textContent = noteTitle(data); r.querySelector('.nb-row-p').innerHTML = esc(preview(data)) || '&nbsp;'; } };
    const save = () => {
      clearTimeout(timer); timer = null;
      if (!rid && !(data.title || '').trim() && !(data.body || '').trim()) return;
      if (!data.created) data.created = new Date().toISOString();
      data.updated = new Date().toISOString();
      const first = !rid;
      const rec = db.save('note', { ...data }, rid || undefined); // zapis do pamięci jest natychmiastowy
      return rec.then((r) => { if (first) { rid = r.id; history.replaceState(history.state, '', link(p, { n: rid })); } saved(); });
    };
    const flush = () => { if (timer) save(); };
    if (onLeave) window.removeEventListener('hashchange', onLeave);
    onLeave = () => { flush(); window.removeEventListener('hashchange', onLeave); onLeave = null; };
    window.addEventListener('hashchange', onLeave);
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.nb-row, .nb-back, .nb-filter a, .btn')) flush(); }, true);
    const paint = (focus) => {
      wrap.innerHTML = pageHtml(rid, data, editing);
      const ti = wrap.querySelector('.nb-title'), ta = wrap.querySelector('.nb-text');
      const growT = () => { ti.style.height = 'auto'; ti.style.height = ti.scrollHeight + 'px'; };
      requestAnimationFrame(growT);
      const changed = () => { data.title = ti.value.replace(/\n/g, ' '); if (ta) data.body = ta.value; clearTimeout(timer); timer = setTimeout(save, 600); if (ta) grow(ta); growT(); };
      ti.addEventListener('input', changed); ti.addEventListener('blur', flush);
      ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!editing) { editing = true; paint('end'); } else ta?.focus(); } });
      if (ta) {
        grow(ta);
        ta.addEventListener('input', changed); ta.addEventListener('blur', flush);
        ta.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' || e.shiftKey) return;
          const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1, mm = /^(- \[[ x]\] |- )(.*)$/i.exec(ta.value.slice(ls, s));
          if (!mm) return;
          e.preventDefault();
          if (!mm[2].trim()) ta.setRangeText('', ls, s, 'end'); else ta.setRangeText('\n' + mm[1].replace(/\[x\]/i, '[ ]'), s, ta.selectionEnd, 'end');
          ta.dispatchEvent(new Event('input'));
        });
        if (focus === 'end') { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      }
      if (focus === 'title') ti.focus();
    };
    const grow = (ta) => { ta.style.height = 'auto'; ta.style.height = Math.max(ta.scrollHeight, 336) + 'px'; };
    paint(!rid && (p.n === 'new') ? (data.body ? 'end' : 'title') : null);
    wrap.addEventListener('click', async (e) => {
      const cb = e.target.closest('.nt-cb');
      if (cb) { data.body = toggleLine(data.body || '', Number(cb.dataset.line)); await save(); paint(); return; }
      if (e.target.closest('a')) return;
      const t = e.target.closest('button, [data-edit]'); if (!t) return;
      if (t.dataset.tool) { applyTool(wrap.querySelector('.nb-text'), t.dataset.tool); return; }
      if (t.hasAttribute('data-edit')) { editing = true; paint('end'); return; }
      if (t.hasAttribute('data-view')) { flush(); editing = false; paint(); return; }
      if (t.hasAttribute('data-pin')) { data.pinned = !data.pinned; await save(); if (rid) rerender(); else paint(); return; }
      if (t.hasAttribute('data-addtag')) { t.hidden = true; const i = wrap.querySelector('.nb-tagin'); i.hidden = false; i.focus(); return; }
      if (t.hasAttribute('data-del')) {
        if (!rid || !confirmBox(L('Usunąć tę notatkę?', 'Delete this note?'))) return;
        clearTimeout(timer); await db.remove(rid); deletedToast(); location.hash = link(p); return;
      }
      if (t.dataset.to) { flush(); if (await convert(data, t.dataset.to)) { clearTimeout(timer); if (rid) await db.remove(rid); location.hash = link(p); } }
    });
    wrap.addEventListener('keydown', async (e) => {
      const i = e.target.closest('.nb-tagin'); if (!i) return;
      if (e.key === 'Escape') { paint(); return; }
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const t = i.value.trim().replace(/^#/, '').replace(/\s+/g, '-');
      if (t && !noteTags(data).includes(t.toLowerCase())) { data.body = `${(data.body || '').replace(/\s+$/, '')}${(data.body || '').trim() ? (/(^|\s)#[^\s#]+$/.test((data.body || '').trim()) ? ' ' : '\n') : ''}#${t}`; await save(); }
      paint();
    });
  }
  // --- szybka myśl ---
  const qf = el.querySelector('[data-quick]');
  qf?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = qf.t.value.trim(); if (!v) return;
    const now = new Date().toISOString();
    await db.save('note', { title: '', body: p.tag && !noteTags({ body: v }).includes(p.tag) ? `${v} #${p.tag}` : v, pinned: false, created: now, updated: now });
    toast(L('Zapisano notatkę', 'Note saved')); rerender();
    setTimeout(() => document.querySelector('[data-quick] input')?.focus(), 50);
  });
  // --- szukanie ---
  const sIn = el.querySelector('.nt-search input');
  let st = null;
  sIn?.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(() => { history.replaceState(history.state, '', link({ tag: p.tag, q: sIn.value.trim() }, p.n ? { n: p.n } : {})); p.q = sIn.value.trim(); rerender(); setTimeout(() => { const i = document.querySelector('.nt-search input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250);
  });
}

// Zamiana notatki w zadanie / pozycje zakupów. Zwraca true, gdy coś dodano (notatka wtedy znika).
async function convert(data, to) {
  const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(TAG_RE, '$1').replace(/\s+/g, ' ').replace(/\s([:,.;!?])/g, '$1').trim();
  const raw = (data.body || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const title = plain(data.title || ''), lines = raw.map((l) => plain(l.replace(/^([-*•]\s(\[[ x]\]\s)?|#{1,3}\s)/i, ''))).filter(Boolean);
  if (!title && !lines.length) return false;
  if (to === 'task') {
    const { parseQuick } = await import('./tasks.js');
    const q = parseQuick(title || lines[0]);
    const rest = (title ? raw : raw.slice(1)).join('\n');
    await db.save('task', { title: q.title || title || lines[0], due: q.due || null, done: false, prio: q.prio, list: q.list || noteTags(data)[0] || null, note: rest, created: today() });
    toast(L('Przeniesiono do Zadań', 'Moved to Tasks'));
    return true;
  }
  const { addItems } = await import('./shopping.js');
  // jeśli jest lista – tylko jej nieodhaczone punkty; inaczej każda linia (bez nagłówków „…:”)
  const listed = raw.filter((l) => /^[-*•]\s/.test(l));
  const src = listed.length ? listed.filter((l) => !/^[-*]\s\[x\]/i.test(l)) : raw.filter((l) => !/^#{1,3}\s|:$/.test(l));
  const items = (src.length ? src.map((l) => plain(l.replace(/^[-*•]\s(\[[ x]\]\s)?/i, ''))) : [title]).filter(Boolean);
  if (!items.length) { toast(L('Nie ma czego dodać', 'Nothing to add')); return false; }
  await addItems(items);
  toast(L(`Dodano do zakupów: ${items.length}`, `Added to shopping: ${items.length}`));
  return true;
}
