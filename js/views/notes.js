// Widok „Notatki”: szybkie myśli i dłuższe notatki. Etykiety = #słowa w tekście (jak w Zadaniach),
// przypinanie, szukanie, proste formatowanie (**pogrubienie**, *kursywa*, # nagłówek, - lista, - [ ] do zrobienia),
// autozapis podczas pisania, zamiana notatki w zadanie albo pozycje na liście zakupów.
// Rekord: note:<id> → { title, body, pinned, created, updated }

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { icon, openModal, closeModal, toast, confirmBox, deletedToast, emptyState } from '../ui.js';
import { today, esc, dm } from '../util.js';
import { L } from '../i18n.js';

// --- etykiety i formatowanie ---
const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]{1,30})/gu;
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

const notes = () => db.list('note').filter((r) => (r.data.title || r.data.body || '').trim());
const sortNotes = (a, b) => (b.data.updated || '').localeCompare(a.data.updated || '');

function card(r) {
  const n = r.data, tags = noteTags(n);
  return `<article class="nt-card${n.pinned ? ' pinned' : ''}" data-open="${r.id}" tabindex="0">
    <div class="nt-head"><h3>${esc(noteTitle(n))}</h3>${n.pinned ? `<span class="nt-pin" title="${L('Przypięta', 'Pinned')}">${icon('pin', 14)}</span>` : ''}</div>
    <div class="nt-body">${renderBody(n.body || '', 8, (n.title || '').trim() ? 0 : 1)}</div>
    <div class="nt-foot">${tags.map((t) => `<span class="nt-tag">#${esc(t)}</span>`).join('')}<small>${dm((n.updated || n.created || today()).slice(0, 10))}</small></div>
  </article>`;
}

export function render(p = {}) {
  const q = (p.q || '').trim().toLowerCase(), tag = (p.tag || '').toLowerCase();
  const all = notes().sort(sortNotes);
  const tagCount = {}; for (const r of all) for (const t of noteTags(r.data)) tagCount[t] = (tagCount[t] || 0) + 1;
  const list = all.filter((r) => (!tag || noteTags(r.data).includes(tag)) && (!q || `${r.data.title || ''}\n${r.data.body || ''}`.toLowerCase().includes(q)));
  const pinned = list.filter((r) => r.data.pinned), rest = list.filter((r) => !r.data.pinned);
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const href = (t) => `#/notatki${t ? `?tag=${encodeURIComponent(t)}` : ''}`;
  return `<header class="page-head"><div><p class="eyebrow">${L('Głowa', 'Mind')}</p><h1>${esc(pageTitle('notatki', L('Notatki', 'Notes')))}</h1></div>
      <button class="btn" data-new>${icon('plus', 18)}<span>${L('Nowa notatka', 'New note')}</span></button></header>
    <form class="nt-quick" data-quick><input name="t" placeholder="${L('Złap myśl… (Enter zapisuje, #etykieta)', 'Catch a thought… (Enter saves, #tag)')}" autocomplete="off" aria-label="${L('Szybka notatka', 'Quick note')}"></form>
    ${all.length ? `<div class="nt-tools"><label class="nt-search">${icon('search', 16)}<input type="search" name="q" value="${esc(p.q || '')}" placeholder="${L('Szukaj w notatkach', 'Search notes')}" aria-label="${L('Szukaj', 'Search')}"></label>
      ${tags.length ? `<div class="nt-tags"><a href="${href('')}" class="${tag ? '' : 'on'}">${L('Wszystkie', 'All')} <small>${all.length}</small></a>${tags.map(([t, c]) => `<a href="${href(t)}" class="${t === tag ? 'on' : ''}">#${esc(t)} <small>${c}</small></a>`).join('')}</div>` : ''}</div>` : ''}
    ${!all.length ? emptyState(L('Brak notatek. Wpisz myśl w polu wyżej albo dodaj ją z dowolnej strony przyciskiem „Dodaj”.', 'No notes yet. Type a thought above or add one from any page with “Add”.'))
      : !list.length ? `<p class="muted">${L('Nic nie pasuje.', 'Nothing matches.')}</p>`
      : `${pinned.length ? `<p class="nt-sec">${L('Przypięte', 'Pinned')}</p><div class="nt-grid">${pinned.map(card).join('')}</div>` : ''}
        ${rest.length ? `${pinned.length ? `<p class="nt-sec">${L('Pozostałe', 'Others')}</p>` : ''}<div class="nt-grid">${rest.map(card).join('')}</div>` : ''}`}`;
}

// --- edytor (okno) z autozapisem ---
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

export function openNote(id = null, init = {}) {
  let rid = id, data = id ? { ...db.get(id).data } : { title: '', body: '', pinned: false, created: new Date().toISOString(), ...init };
  let timer = null;
  const save = async () => {
    clearTimeout(timer); timer = null;
    if (!rid && !(data.title || '').trim() && !(data.body || '').trim()) return;
    data.updated = new Date().toISOString();
    const r = await db.save('note', data, rid || undefined); rid ||= r?.id || r;
    m.querySelector('.nt-saved').textContent = L('Zapisano', 'Saved');
  };
  const m = openModal(`<div class="nt-editor">
      <input class="nt-title" name="title" value="${esc(data.title || '')}" placeholder="${L('Tytuł (opcjonalnie)', 'Title (optional)')}" autocomplete="off">
      <div class="nt-bar">${TOOLS.map(([k, l, t]) => `<button type="button" class="nt-tool" data-tool="${k}" title="${t}" aria-label="${t}">${l}</button>`).join('')}<small class="nt-saved muted"></small></div>
      <textarea class="nt-text" name="body" rows="12" placeholder="${L('Pisz… #etykieta dodaje etykietę', 'Write… #tag adds a tag')}">${esc(data.body || '')}</textarea>
      <div class="nt-actions">
        <button type="button" class="btn ghost sm${data.pinned ? ' on' : ''}" data-pin>${icon('pin', 16)}<span>${data.pinned ? L('Odepnij', 'Unpin') : L('Przypnij', 'Pin')}</span></button>
        <button type="button" class="btn ghost sm" data-to="task">${icon('tasks', 16)}<span>${L('Na zadanie', 'To task')}</span></button>
        <button type="button" class="btn ghost sm" data-to="shop">${icon('cart', 16)}<span>${L('Na zakupy', 'To shopping')}</span></button>
        <span class="grow"></span>
        <button type="button" class="icon-btn danger" data-del aria-label="${L('Usuń notatkę', 'Delete note')}" title="${L('Usuń', 'Delete')}">${icon('trash', 18)}</button>
      </div></div>`, { wide: true });
  const ta = m.querySelector('.nt-text'), ti = m.querySelector('.nt-title');
  if (!id) setTimeout(() => (init.body ? ta : ti).focus(), 30);
  const changed = () => { data.title = ti.value; data.body = ta.value; m.querySelector('.nt-saved').textContent = ''; clearTimeout(timer); timer = setTimeout(save, 600); };
  ti.addEventListener('input', changed); ta.addEventListener('input', changed);
  // Enter na liście kontynuuje listę
  ta.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    const s = ta.selectionStart, ls = ta.value.lastIndexOf('\n', s - 1) + 1, line = ta.value.slice(ls, s);
    const mm = /^(- \[[ x]\] |- )(.*)$/i.exec(line);
    if (!mm) return;
    e.preventDefault();
    if (!mm[2].trim()) { ta.setRangeText('', ls, s, 'end'); } else ta.setRangeText('\n' + mm[1].replace(/\[x\]/i, '[ ]'), s, ta.selectionEnd, 'end');
    ta.dispatchEvent(new Event('input'));
  });
  m.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.tool) { applyTool(ta, t.dataset.tool); return; }
    if (t.hasAttribute('data-pin')) { data.pinned = !data.pinned; t.classList.toggle('on', data.pinned); t.querySelector('span').textContent = data.pinned ? L('Odepnij', 'Unpin') : L('Przypnij', 'Pin'); await save(); return; }
    if (t.hasAttribute('data-del')) {
      if (!rid) { closeModal(); return; }
      if (!confirmBox(L('Usunąć tę notatkę?', 'Delete this note?'))) return;
      clearTimeout(timer); await db.remove(rid); closeModal(); deletedToast(); return;
    }
    if (t.dataset.to) await convert(t.dataset.to);
  });
  async function convert(to) {
    const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(TAG_RE, '$1').replace(/\s+/g, ' ').replace(/\s([:,.;!?])/g, '$1').trim();
    const raw = (data.body || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const title = plain(data.title || ''), lines = raw.map((l) => plain(l.replace(/^([-*•]\s(\[[ x]\]\s)?|#{1,3}\s)/i, ''))).filter(Boolean);
    if (!title && !lines.length) return;
    if (to === 'task') {
      const { parseQuick } = await import('./tasks.js');
      const q = parseQuick(title || lines[0]);
      const rest = (title ? raw : raw.slice(1)).join('\n');
      await db.save('task', { title: q.title || title || lines[0], due: q.due || null, done: false, prio: q.prio, list: q.list || noteTags(data)[0] || null, note: rest, created: today() });
      toast(L('Przeniesiono do Zadań', 'Moved to Tasks'));
    } else {
      const { addItems } = await import('./shopping.js');
      // jeśli jest lista – bierzemy tylko jej nieodhaczone punkty; inaczej każdą linię (bez nagłówków „…:”)
      const listed = raw.filter((l) => /^[-*•]\s/.test(l));
      const src = listed.length ? listed.filter((l) => !/^[-*]\s\[x\]/i.test(l)) : raw.filter((l) => !/^#{1,3}\s|:$/.test(l));
      const items = (src.length ? src.map((l) => plain(l.replace(/^[-*•]\s(\[[ x]\]\s)?/i, ''))) : [title]).filter(Boolean);
      if (!items.length) { toast(L('Nie ma czego dodać', 'Nothing to add')); return; }
      await addItems(items);
      toast(L(`Dodano do zakupów: ${items.length}`, `Added to shopping: ${items.length}`));
    }
    clearTimeout(timer);
    if (rid) await db.remove(rid);
    closeModal();
  }
  return m;
}

let onClose = null;
export function mount(el, p, ctx) {
  const rerender = () => ctx.rerender();
  // po zamknięciu edytora odśwież listę (jeden nasłuch, tylko na tej stronie)
  if (onClose) document.removeEventListener('dpd:modalclose', onClose);
  onClose = () => { if (location.hash.startsWith('#/notatki')) rerender(); else { document.removeEventListener('dpd:modalclose', onClose); onClose = null; } };
  document.addEventListener('dpd:modalclose', onClose);
  el.querySelector('[data-new]')?.addEventListener('click', () => openNote(null, { body: p.tag ? `#${p.tag} ` : '' }));
  const qf = el.querySelector('[data-quick]');
  qf?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = qf.t.value.trim(); if (!v) return;
    const now = new Date().toISOString();
    await db.save('note', { title: '', body: p.tag && !noteTags({ body: v }).includes(p.tag) ? `${v} #${p.tag}` : v, pinned: false, created: now, updated: now });
    toast(L('Zapisano notatkę', 'Note saved')); rerender();
    setTimeout(() => document.querySelector('[data-quick] input')?.focus(), 50);
  });
  const sIn = el.querySelector('.nt-search input');
  let st = null;
  sIn?.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(() => { const u = new URLSearchParams(); if (sIn.value.trim()) u.set('q', sIn.value.trim()); if (p.tag) u.set('tag', p.tag); history.replaceState(history.state, '', `#/notatki${u.toString() ? '?' + u : ''}`); p.q = sIn.value; rerender(); setTimeout(() => { const i = document.querySelector('.nt-search input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250);
  });
  el.addEventListener('click', async (e) => {
    const cb = e.target.closest('.nt-cb');
    const c = e.target.closest('[data-open]');
    if (cb && c) { e.stopPropagation(); const r = db.get(c.dataset.open); await db.save('note', { ...r.data, body: toggleLine(r.data.body || '', Number(cb.dataset.line)), updated: new Date().toISOString() }, r.id); rerender(); return; }
    if (e.target.closest('a')) return;
    if (c) openNote(c.dataset.open);
  });
  el.addEventListener('keydown', (e) => { const c = e.target.closest?.('[data-open]'); if (c && e.key === 'Enter') openNote(c.dataset.open); });
}
