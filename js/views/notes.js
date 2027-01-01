// Widok „Notatki”: lista po lewej, otwarta notatka jak dokument (formatowanie na żywo, jak w edytorze tekstu).
// Rekord: note:<id> → { title, html, body, tags, pinned, created, updated, inbox? }
//  - inbox: myśl z „Złap myśl” wpisana razem z innymi (kilka zdań/linii naraz) – czeka w karcie „Do posortowania”
//  - html: treść z formatowaniem (oczyszczona, tylko bezpieczne znaczniki)
//  - body: ta sama treść jako zwykły tekst („- [ ] ”, „- ”, „# ”) – do szukania, podglądu, etykiet i zamiany w zadanie/zakupy
//  - tags: etykiety dodane przyciskiem; do tego liczą się #słowa w tekście
// Starsze notatki (tylko body w formacie z gwiazdkami) zamieniają się na html przy pierwszym otwarciu.
// Na telefonie: lista albo dokument (?n=<id>|new).

import * as db from '../db.js';
import { pageTitle } from '../model.js';
import { icon, toast, confirmBox, deletedToast, dragSort, dragHandle } from '../ui.js';
import { today, esc, dm, addDays } from '../util.js';
import { L } from '../i18n.js';

// --- etykiety ---
const TAG_RE = /(^|\s)#([\p{L}\p{N}_-]{1,30})/gu;
const TAGS_ONLY = /^(#[\p{L}\p{N}_-]{1,30}\s*)+$/u;
export const noteTags = (n) => [...new Set([...(n.tags || []), ...[...`${n.title || ''}\n${n.body || ''}`.matchAll(TAG_RE)].map((m) => m[2])].map((t) => t.toLowerCase()))];
const noteTitle = (n) => (n.title || '').trim() || (n.body || '').trim().split('\n')[0].replace(/^[#\-*\s[\]x]+/i, '').slice(0, 80) || L('Bez tytułu', 'Untitled');
const TAG_COL = ['#7cb7ff', '#f59ac0', '#6fd6b0', '#f5c26b', '#b79cff', '#ff9f80'];
const tagCol = (t) => { let h = 0; for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0; return TAG_COL[h % TAG_COL.length]; };
const pill = (t, x = false) => `<span class="nb-pill" style="--tc:${tagCol(t)}">${esc(t)}${x ? `<button type="button" data-untag="${esc(t)}" aria-label="${L('Usuń etykietę', 'Remove tag')}">×</button>` : ''}</span>`;

// --- html: czyszczenie, tekst, stary format ---
const OK = new Set(['P', 'H1', 'H2', 'H3', 'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'UL', 'OL', 'LI', 'BR', 'A', 'DIV', 'BLOCKQUOTE']);
export function clean(html) {
  const src = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html').body.firstChild;
  const root = document.createElement('div');
  const walk = (node, out) => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) { out.appendChild(document.createTextNode(c.textContent)); continue; }
      if (c.nodeType !== 1 || c.tagName === 'SCRIPT' || c.tagName === 'STYLE') continue;
      if (!OK.has(c.tagName)) { walk(c, out); continue; }
      const n = document.createElement(c.tagName === 'DIV' ? 'p' : c.tagName === 'STRONG' ? 'b' : c.tagName === 'EM' ? 'i' : c.tagName === 'STRIKE' ? 's' : c.tagName.toLowerCase());
      if (c.tagName === 'A') { const h = c.getAttribute('href') || ''; if (/^https?:\/\//i.test(h)) { n.setAttribute('href', h); n.setAttribute('target', '_blank'); n.setAttribute('rel', 'noopener'); } }
      if (c.tagName === 'UL' && c.classList.contains('chk')) n.className = 'chk';
      if (c.tagName === 'LI' && c.hasAttribute('data-done')) n.setAttribute('data-done', '');
      walk(c, n); out.appendChild(n);
    }
  };
  walk(src, root);
  return root.innerHTML;
}
// html → zwykły tekst (linie w umownym formacie)
export function toText(html) {
  const d = document.createElement('div'); d.innerHTML = html || '';
  const lines = [], txt = (n) => n.textContent.replace(/\s+/g, ' ').trim();
  const walk = (n) => {
    for (const c of [...n.childNodes]) {
      if (c.nodeType === 3) { if (c.textContent.trim()) lines.push(c.textContent.trim()); continue; }
      if (c.nodeType !== 1) continue;
      const t = c.tagName;
      if (t === 'UL' || t === 'OL') { for (const li of c.children) lines.push((c.classList.contains('chk') ? (li.hasAttribute('data-done') ? '- [x] ' : '- [ ] ') : '- ') + txt(li)); }
      else if (/^H[1-3]$/.test(t)) lines.push('# ' + txt(c));
      else if (c.querySelector?.('ul,ol,p,h1,h2,h3,div')) walk(c);
      else if (t !== 'BR') lines.push(txt(c));
    }
  };
  walk(d);
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
// stary format (gwiazdki, „- [ ]”) → html
function mdToHtml(body = '') {
  const inl = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, '$1<i>$2</i>').replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
  const out = []; let list = null;
  const close = () => { if (list) { out.push('</ul>'); list = null; } };
  for (const ln of body.split('\n')) {
    const t = ln.trim(), cb = /^[-*]\s\[( |x)\]\s?(.*)$/i.exec(t), li = /^[-*•]\s+(.*)$/.exec(t), h = /^#{1,3}\s+(.*)$/.exec(t);
    if (!t) { close(); continue; }
    if (TAGS_ONLY.test(t)) continue; // same etykiety → plakietki (n.tags)
    if (cb) { if (list !== 'chk') { close(); out.push('<ul class="chk">'); list = 'chk'; } out.push(`<li${cb[1] !== ' ' ? ' data-done' : ''}>${inl(cb[2])}</li>`); continue; }
    if (li) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inl(li[1])}</li>`); continue; }
    close(); out.push(h ? `<h2>${inl(h[1])}</h2>` : `<p>${inl(ln)}</p>`);
  }
  close();
  return clean(out.join(''));
}
const htmlOf = (n) => (n.html != null ? clean(n.html) : mdToHtml(n.body || ''));

const notes = () => db.list('note').filter((r) => (r.data.title || r.data.body || '').trim() || (r.data.tags || []).length);
export const noteList = () => notes().sort(sortNotes).map((r) => ({ id: r.id, name: noteTitle(r.data), body: noteStart(r.data) })); // widżet na Androidzie
// pierwsze linijki pod tytułem, bez znaczników; bez tytułu pierwsza linijka jest już nagłówkiem
const noteStart = (n) => { const ls = (n.body || '').split('\n').filter((l) => l.trim() && !TAGS_ONLY.test(l.trim())); return ls.slice((n.title || '').trim() ? 0 : 1).slice(0, 6).map((l) => l.trim().replace(/^[-*]\s\[ \]\s?/, '☐ ').replace(/^[-*]\s\[x\]\s?/i, '☑ ').replace(/^[-*]\s/, '• ').replace(/^#{1,3}\s/, '').replace(/\*\*/g, '')).join('\n').slice(0, 300); };
// przypięte, potem własna kolejność (pole order po przeciągnięciu); nowe notatki bez niej trafiają na górę
const sortNotes = (a, b) => (b.data.pinned ? 1 : 0) - (a.data.pinned ? 1 : 0) || (a.data.order ?? -1) - (b.data.order ?? -1) || (b.data.updated || '').localeCompare(a.data.updated || '');
const wide = () => window.matchMedia('(min-width: 820px)').matches;
const preview = (n) => { const ls = (n.body || '').split('\n').map((l) => l.replace(/^([-*•]\s(\[[ x]\]\s)?|#{1,3}\s)/i, '').replace(/\*+/g, '').trim()).filter((l) => l && !TAGS_ONLY.test(l)); return ((n.title || '').trim() ? ls[0] : ls[1]) || ''; };
const fmtWhen = (iso) => { const d = new Date(iso); return `${dm(iso.slice(0, 10))} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const link = (p, extra = {}) => { const u = new URLSearchParams(); for (const [k, v] of Object.entries({ tag: p.tag, q: p.q, ...extra })) if (v) u.set(k, v); return `#/notatki${u.toString() ? '?' + u : ''}`; };

let tagsOpen = false; // lista etykiet jest domyślnie schowana, pokazuje ją przycisk przy szukaniu
function row(r, on, p) {
  const n = r.data, tags = noteTags(n);
  return `<a class="nb-row${on ? ' on' : ''}" href="${link(p, { n: r.id })}" data-id="${r.id}" draggable="false">${dragHandle()}
    <span class="nb-row-t">${n.pinned ? `<span class="nb-pin">${icon('pin', 13)}</span>` : ''}<b>${esc(noteTitle(n))}</b><small>${dm((n.updated || n.created || new Date().toISOString()).slice(0, 10))}</small></span>
    <span class="nb-row-p">${esc(preview(n)) || '&nbsp;'}</span>
    ${tags.length ? `<span class="nb-row-m">${tags.slice(0, 3).map((t) => `<span style="--tc:${tagCol(t)}">${esc(t)}</span>`).join('')}</span>` : ''}
  </a>`;
}

// --- pasek formatowania ---
const TB = () => [
  [['p', L('Tekst', 'Text'), 'Aa'], ['h1', L('Nagłówek', 'Heading'), 'H1'], ['h2', L('Podtytuł', 'Subheading'), 'H2']],
  [['bold', L('Pogrubienie (Ctrl+B)', 'Bold (Ctrl+B)'), '<b>B</b>'], ['italic', L('Kursywa (Ctrl+I)', 'Italic (Ctrl+I)'), '<i>I</i>'], ['underline', L('Podkreślenie (Ctrl+U)', 'Underline (Ctrl+U)'), '<u>U</u>'], ['strikeThrough', L('Przekreślenie', 'Strikethrough'), '<s>S</s>']],
  [['ul', L('Lista', 'List'), '•≡'], ['ol', L('Lista numerowana', 'Numbered list'), '1.'], ['chk', L('Lista do odhaczania', 'Checklist'), '<span class="nd-chk"></span>']],
  [['link', L('Link', 'Link'), icon('link', 15)]],
];
function docHtml(rid, n) {
  const empty = !(n.title || '').trim() && !(n.body || '').trim();
  const ic = (attr, ico, t, dis = false, on = false) => `<button type="button" class="nd-ic${on ? ' on' : ''}" ${attr} title="${t}" aria-label="${t}" ${dis ? 'disabled' : ''}>${icon(ico, 16)}</button>`;
  return `<div class="nd">
    <div class="nd-bar">
      ${TB().map((g) => `<span class="nd-grp">${g.map(([k, t, l]) => `<button type="button" class="nd-b" data-cmd="${k}" title="${t}" aria-label="${t}">${l}</button>`).join('')}</span>`).join('')}
      <span class="nd-grp nd-right">
        ${ic('data-pin', 'pin', n.pinned ? L('Odepnij', 'Unpin') : L('Przypnij', 'Pin'), false, n.pinned)}
        ${ic('data-to="task"', 'tasks', L('Zrób z tego zadanie', 'Turn into a task'), empty)}
        ${ic('data-to="shop"', 'cart', L('Dodaj do zakupów', 'Add to shopping'), empty)}
        ${ic('data-del', 'trash', L('Usuń notatkę', 'Delete note'), !rid)}
      </span>
    </div>
    <div class="nd-page">
      <textarea class="nd-title" rows="1" placeholder="${L('Bez tytułu', 'Untitled')}" aria-label="${L('Tytuł notatki', 'Note title')}" autocomplete="off">${esc(n.title || '')}</textarea>
      <div class="nd-meta"><small class="muted nd-when">${n.updated ? L(`Zmieniono ${fmtWhen(n.updated)}`, `Edited ${fmtWhen(n.updated)}`) : L('Nowa notatka', 'New note')}</small>
        ${noteTags(n).map((t) => pill(t, (n.tags || []).includes(t))).join('')}
        <button type="button" class="nb-addtag" data-addtag>+ ${L('etykieta', 'tag')}</button><form class="nb-tagf" hidden><input class="nb-tagin" placeholder="${L('etykieta', 'tag')}" aria-label="${L('Nowa etykieta', 'New tag')}" autocomplete="off" autocapitalize="none" enterkeyhint="done" maxlength="30"><button class="nb-tagok" aria-label="${L('Dodaj etykietę', 'Add tag')}">${icon('check', 16)}</button></form></div>
      <div class="nd-body" contenteditable="true" spellcheck="true" data-ph="${L('Zacznij pisać…', 'Start writing…')}">${htmlOf(n)}</div>
    </div>
  </div>`;
}

// Karta „Do posortowania”: myśli wpisane naraz; każdą można zamienić w zadanie (dziś / jutro / bez daty) albo zostawić jako notatkę
function inboxCard(all) {
  const box = all.filter((r) => r.data.inbox).sort((a, b) => (a.data.created || '').localeCompare(b.data.created || ''));
  if (!box.length) return '';
  const b = (id, to, t) => `<button type="button" class="btn ghost sm" data-sort="${to}" data-id="${id}">${t}</button>`;
  return `<section class="card nt-inbox"><h3>${L('Do posortowania', 'To sort')} <small class="muted">${box.length}</small></h3><ul>${box.map((r) => `<li><span>${esc(noteTitle(r.data))}</span><span class="nt-inbox-acts">${b(r.id, 'today', L('Dziś', 'Today'))}${b(r.id, 'tomorrow', L('Jutro', 'Tomorrow'))}${b(r.id, 'task', L('Zadanie', 'Task'))}${b(r.id, 'keep', L('Notatka', 'Note'))}</span></li>`).join('')}</ul></section>`;
}

// Kilka myśli naraz: nowe linie i końce zdań (kropka, ?, ! przed wielką literą – „ok. 17” zostaje w całości). Bez (?<=…): Safari przed iOS 16.4 tego nie zna i nie uruchomiłaby się cała aplikacja
const splitThoughts = (v) => v.replace(/([.!?…])\s+(?=\p{Lu})/gu, '$1\n').split(/\n+/).map((x) => x.trim().replace(/(^|[^.])\.$/, '$1').trim()).filter(Boolean);

export function render(p = {}) {
  const q = (p.q || '').trim().toLowerCase(), tag = (p.tag || '').toLowerCase();
  const all = notes().sort(sortNotes);
  const tagCount = {}; for (const r of all) for (const t of noteTags(r.data)) tagCount[t] = (tagCount[t] || 0) + 1;
  const pages = q || tag ? all : all.filter((r) => !r.data.inbox); // myśli z „Do posortowania” nie powtarzają się na liście stron
  const list = pages.filter((r) => (!tag || noteTags(r.data).includes(tag)) && (!q || `${r.data.title || ''}\n${r.data.body || ''}`.toLowerCase().includes(q)));
  const tags = Object.entries(tagCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const selId = p.n === 'new' ? 'new' : (p.n && db.get(p.n) ? p.n : (wide() ? list[0]?.id || 'new' : null));
  const open = !!p.n;
  return `<header class="page-head"><div><p class="eyebrow">${L('Głowa', 'Mind')}</p><h1>${esc(pageTitle('notatki', L('Notatki', 'Notes')))}</h1></div></header>
    <form class="nt-quick" data-quick><span>${icon('edit', 16)}</span><textarea name="t" rows="1" placeholder="${L('Złap myśl albo kilka naraz', 'Catch a thought or several')}" autocomplete="off" aria-label="${L('Szybka notatka', 'Quick note')}"></textarea></form>
    <p class="muted small nt-hint">${L('Kilka myśli naraz: rozdziel kropką albo nową linią (Shift+Enter). Dyktowanie: Win + H na komputerze albo mikrofon na klawiaturze telefonu.', 'Several thoughts at once: separate them with a full stop or a new line (Shift+Enter). To dictate: Win + H on a computer or the mic on your phone keyboard.')}</p>
    ${inboxCard(all)}
    <div class="nb${open ? ' has-open' : ''}">
      <aside class="nb-list card">
        <div class="nb-list-h"><h3>${L('Strony', 'Pages')} <small class="muted">${pages.length || ''}</small></h3><a class="nd-new" href="${link(p, { n: 'new' })}" title="${L('Nowa notatka', 'New note')}" aria-label="${L('Nowa notatka', 'New note')}">${icon('plus', 18)}</a></div>
        <div class="nb-find"><label class="nt-search">${icon('search', 16)}<input type="search" name="q" value="${esc(p.q || '')}" placeholder="${L('Szukaj', 'Search')}" aria-label="${L('Szukaj w notatkach', 'Search notes')}"></label>${tags.length ? `<button type="button" class="nb-tags" data-tags aria-expanded="${tagsOpen}" aria-controls="nb-filter" title="${L('Etykiety', 'Tags')}" aria-label="${L('Filtruj po etykiecie', 'Filter by tag')}">${icon('tag', 16)}</button>` : ''}</div>
        ${tag ? `<a class="nb-active" href="${link({ q: p.q })}" style="--tc:${tagCol(tag)}" aria-label="${L(`Usuń filtr: ${esc(tag)}`, `Clear filter: ${esc(tag)}`)}">${esc(tag)} ${icon('close', 12)}</a>` : ''}
        ${tags.length ? `<div class="nb-filter" id="nb-filter"${tagsOpen ? '' : ' hidden'}><a href="${link({ q: p.q })}" class="${tag ? '' : 'on'}">${L('Wszystkie', 'All')}</a>${tags.map(([t, c]) => `<a href="${link({ q: p.q }, { tag: t })}" class="${t === tag ? 'on' : ''}" style="--tc:${tagCol(t)}">${esc(t)} <small>${c}</small></a>`).join('')}</div>` : ''}
        <div class="nb-rows">${selId === 'new' ? `<a class="nb-row on" href="${link(p, { n: 'new' })}"><span class="nb-row-t"><b>${L('Nowa notatka', 'New note')}</b></span><span class="nb-row-p">&nbsp;</span></a>` : ''}${!pages.length ? (selId === 'new' ? '' : `<p class="muted nb-none">${L('Pusto. Wpisz myśl w polu wyżej albo kliknij +.', 'Empty. Type a thought above or click +.')}</p>`)
          : !list.length ? `<p class="muted nb-none">${L('Nic nie pasuje.', 'Nothing matches.')}</p>` : list.map((r) => row(r, r.id === selId, p)).join('')}</div>
      </aside>
      <section class="nb-page">${open ? `<a class="nb-back" href="${link(p)}">${icon('left', 16)} ${L('Wszystkie notatki', 'All notes')}</a>` : ''}<div class="nb-doc" data-page="${selId || ''}"></div>${open ? `<button type="button" class="fab nd-save" data-save>${icon('check', 22)}<span>${L('Zapisz', 'Save')}</span></button>` : ''}</section>
    </div>`;
}

let onLeave = null, onSel = null;
export function mount(el, p, ctx) {
  const rerender = () => ctx.rerender();
  const wrap = el.querySelector('.nb-doc'), selId = wrap?.dataset.page;
  if (onSel) { document.removeEventListener('selectionchange', onSel); onSel = null; }
  if (wrap && selId) {
    let rid = selId === 'new' ? null : selId;
    const data = rid ? { ...db.get(rid).data } : { title: '', html: '', body: '', tags: p.tag ? [p.tag] : [], pinned: false, created: '' };
    if (data.html == null) { // stary format → html (zapisze się przy pierwszej zmianie); linie z samymi #etykietami → plakietki
      const lineTags = (data.body || '').split('\n').filter((l) => TAGS_ONLY.test(l.trim())).flatMap((l) => [...l.matchAll(TAG_RE)].map((m) => m[2].toLowerCase()));
      data.tags = [...new Set([...(data.tags || []), ...lineTags])];
      data.html = htmlOf(data);
    }
    let timer = null;
    const rowEl = () => el.querySelector(`.nb-row[data-id="${rid}"]`) || el.querySelector('.nb-row.on');
    const save = () => {
      clearTimeout(timer); timer = null;
      if (!rid && !(data.title || '').trim() && !(data.body || '').trim()) return;
      if (!data.created) data.created = new Date().toISOString();
      data.updated = new Date().toISOString();
      const first = !rid;
      return db.save('note', { ...data, order: rid ? db.get(rid)?.data.order : undefined }, rid || undefined).then((r) => {
        if (first) { rid = r.id; history.replaceState(history.state, '', link(p, { n: rid })); }
        const re = rowEl(); if (re) { re.dataset.id = rid; re.querySelector('.nb-row-t b').textContent = noteTitle(data); re.querySelector('.nb-row-p').innerHTML = esc(preview(data)) || '&nbsp;'; }
        const w = wrap.querySelector('.nd-when'); if (w) w.textContent = L(`Zapisano ${fmtWhen(data.updated)}`, `Saved ${fmtWhen(data.updated)}`);
        wrap.querySelectorAll('[data-to]').forEach((b) => { b.disabled = !(data.title || '').trim() && !(data.body || '').trim(); });
        wrap.querySelector('[data-del]').disabled = false;
      });
    };
    const flush = () => { if (timer) save(); };
    if (onLeave) window.removeEventListener('hashchange', onLeave);
    onLeave = () => { flush(); window.removeEventListener('hashchange', onLeave); onLeave = null; if (onSel) { document.removeEventListener('selectionchange', onSel); onSel = null; } };
    window.addEventListener('hashchange', onLeave);
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('.nb-row, .nb-back, .nb-filter a, .nd-new')) flush(); }, true);

    let ti, ed, lastRange = null;
    const later = () => { clearTimeout(timer); timer = setTimeout(save, 600); };
    const fromEditor = () => { data.html = clean(ed.innerHTML); data.body = toText(data.html); later(); };
    const growT = () => { ti.style.height = 'auto'; ti.style.height = ti.scrollHeight + 'px'; };
    const paintMeta = () => { const m = wrap.querySelector('.nd-meta'); m.querySelectorAll('.nb-pill').forEach((x) => x.remove()); m.querySelector('.nd-when').insertAdjacentHTML('afterend', noteTags(data).map((t) => pill(t, (data.tags || []).includes(t))).join('')); };
    const paint = () => {
      wrap.innerHTML = docHtml(rid, data);
      ti = wrap.querySelector('.nd-title'); ed = wrap.querySelector('.nd-body');
      requestAnimationFrame(growT);
      ti.addEventListener('input', () => { data.title = ti.value.replace(/\n/g, ' '); growT(); later(); });
      ti.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } });
      ti.addEventListener('blur', flush);
      ed.addEventListener('focus', () => { try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch { /* brak */ } });
      ed.addEventListener('input', fromEditor);
      ed.addEventListener('blur', flush);
      // nowa pozycja listy do odhaczania nie dziedziczy „zrobione”
      ed.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') setTimeout(() => { const li = curLi(); if (li?.parentElement?.classList.contains('chk') && !li.textContent.trim()) li.removeAttribute('data-done'); }, 0);
      });
      // wklejanie: tylko bezpieczne formatowanie
      ed.addEventListener('paste', (e) => {
        const h = e.clipboardData?.getData('text/html'), t = e.clipboardData?.getData('text/plain');
        e.preventDefault();
        if (h) document.execCommand('insertHTML', false, clean(h)); else if (t) document.execCommand('insertText', false, t);
      });
    };
    const curLi = () => { const s = getSelection(); let n = s.rangeCount ? s.getRangeAt(0).startContainer : null; while (n && n !== ed) { if (n.nodeName === 'LI') return n; n = n.parentNode; } return null; };
    const curList = () => curLi()?.parentElement || null;
    paint();
    if (!rid && p.n === 'new') setTimeout(() => ti.focus(), 30);

    // stan przycisków (pogrubienie itp.) zależnie od miejsca kursora
    onSel = () => {
      if (!ed?.isConnected || !ed.contains(getSelection().anchorNode)) return;
      lastRange = getSelection().getRangeAt(0).cloneRange();
      for (const c of ['bold', 'italic', 'underline', 'strikeThrough']) wrap.querySelector(`[data-cmd="${c}"]`)?.classList.toggle('on', document.queryCommandState(c));
      const blk = String(document.queryCommandValue('formatBlock') || '').toLowerCase(), ul = curList();
      for (const k of ['p', 'h1', 'h2']) wrap.querySelector(`[data-cmd="${k}"]`)?.classList.toggle('on', blk === k);
      wrap.querySelector('[data-cmd="ul"]')?.classList.toggle('on', ul?.nodeName === 'UL' && !ul.classList.contains('chk'));
      wrap.querySelector('[data-cmd="ol"]')?.classList.toggle('on', ul?.nodeName === 'OL');
      wrap.querySelector('[data-cmd="chk"]')?.classList.toggle('on', !!ul?.classList.contains('chk'));
    };
    document.addEventListener('selectionchange', onSel);

    // przyciski paska nie zabierają zaznaczenia z tekstu
    wrap.addEventListener('mousedown', (e) => { if (e.target.closest('[data-cmd]')) e.preventDefault(); });
    wrap.addEventListener('click', async (e) => {
      // odhaczanie: klik w kwadracik przed pozycją listy
      const li = e.target.closest('.nd-body ul.chk > li');
      if (li && e.clientX - li.getBoundingClientRect().left < 28) { e.preventDefault(); li.toggleAttribute('data-done'); fromEditor(); return; }
      const a = e.target.closest('.nd-body a[href]');
      if (a && (e.ctrlKey || e.metaKey)) { window.open(a.href, '_blank', 'noopener'); return; }
      const t = e.target.closest('button'); if (!t) return;
      const cmd = t.dataset.cmd;
      if (cmd) {
        if (!ed.contains(getSelection().anchorNode)) { ed.focus(); let r = lastRange && ed.contains(lastRange.startContainer) ? lastRange : null; if (!r) { r = document.createRange(); r.selectNodeContents(ed); r.collapse(false); } getSelection().removeAllRanges(); getSelection().addRange(r); }
        if (cmd === 'p' || cmd === 'h1' || cmd === 'h2') document.execCommand('formatBlock', false, cmd === 'p' ? 'p' : cmd);
        else if (cmd === 'ul') { const l = curList(); if (l?.classList.contains('chk')) l.classList.remove('chk'); else document.execCommand('insertUnorderedList'); }
        else if (cmd === 'ol') document.execCommand('insertOrderedList');
        else if (cmd === 'chk') { let l = curList(); if (l?.classList.contains('chk')) document.execCommand('insertUnorderedList'); else { if (!l || l.nodeName !== 'UL') { document.execCommand('insertUnorderedList'); l = curList(); } l?.classList.add('chk'); } }
        else if (cmd === 'link') { const url = window.prompt(L('Adres linku (https://…)', 'Link address (https://…)'), 'https://'); if (url && /^https?:\/\/\S+/i.test(url)) { if (getSelection().isCollapsed) document.execCommand('insertHTML', false, `<a href="${esc(url)}">${esc(url)}</a>`); else document.execCommand('createLink', false, url); } }
        else document.execCommand(cmd);
        fromEditor(); onSel(); return;
      }
      if (t.hasAttribute('data-pin')) { data.pinned = !data.pinned; await save(); rerender(); return; }
      if (t.hasAttribute('data-addtag')) { t.hidden = true; wrap.querySelector('.nb-tagf').hidden = false; wrap.querySelector('.nb-tagin').focus(); return; }
      if (t.dataset.untag) { data.tags = (data.tags || []).filter((x) => x !== t.dataset.untag); paintMeta(); await save(); return; }
      if (t.hasAttribute('data-del')) {
        if (!rid || !confirmBox(L('Usunąć tę notatkę?', 'Delete this note?'))) return;
        clearTimeout(timer); await db.remove(rid); deletedToast(); location.hash = link(p); return;
      }
      if (t.dataset.to) { flush(); if (await convert(data, t.dataset.to)) { clearTimeout(timer); if (rid) await db.remove(rid); location.hash = link(p); } }
    });
    // Etykieta zapisuje się Enterem, przyciskiem i po wyjściu z pola: klawiatury na telefonie zamiast Entera często tylko przechodzą dalej
    const addTag = async () => {
      const f = wrap.querySelector('.nb-tagf'); if (!f || f.hidden) return;
      const i = f.querySelector('input'), t = i.value.trim().replace(/^#/, '').replace(/[^\p{L}\p{N}_\s-]/gu, '').trim().replace(/\s+/g, '-').toLowerCase();
      f.hidden = true; i.value = ''; wrap.querySelector('[data-addtag]').hidden = false;
      if (t && !noteTags(data).includes(t)) { data.tags = [...(data.tags || []), t]; paintMeta(); if (rid || (data.title || data.body || '').trim()) await save(); }
    };
    wrap.addEventListener('submit', (e) => { if (e.target.closest('.nb-tagf')) { e.preventDefault(); addTag(); } });
    wrap.addEventListener('keydown', (e) => { const i = e.target.closest('.nb-tagin'); if (i && e.key === 'Escape') { i.value = ''; addTag(); } });
    wrap.addEventListener('focusout', (e) => { const f = e.target.closest?.('.nb-tagf'); if (f && !f.contains(e.relatedTarget)) addTag(); });
    // Przycisk na telefonie: zapisuje i wraca do listy
    const sv = el.querySelector('[data-save]');
    sv?.addEventListener('mousedown', (e) => e.preventDefault()); // klawiatura chowa się dopiero po kliknięciu
    sv?.addEventListener('click', async () => {
      await addTag();
      const some = rid || (data.title || data.body || '').trim();
      if (some) { if (timer || !rid) await save(); toast(L('Zapisano', 'Saved')); }
      location.hash = link(p);
    });
  }
  // --- własna kolejność ---
  const rows = el.querySelector('.nb-rows');
  if (rows) dragSort(rows, async (ids) => {
    // przy filtrze układamy tylko widoczne notatki, na miejscach, które już zajmują
    const all = notes().sort(sortNotes).map((r) => r.id), vis = new Set(ids), next = [...ids];
    const changed = all.map((id) => (vis.has(id) ? next.shift() : id)).map((id, i) => ({ r: db.get(id), i })).filter(({ r, i }) => r.data.order !== i).map(({ r, i }) => ({ kind: 'note', id: r.id, data: { ...r.data, order: i } }));
    if (changed.length) await db.saveMany(changed);
    rerender();
  });
  // --- szybka myśl ---
  const qf = el.querySelector('[data-quick]');
  qf?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const parts = splitThoughts(qf.t.value); if (!parts.length) return;
    const t0 = Date.now(), many = parts.length > 1;
    // kolejne milisekundy – karta „Do posortowania” trzyma kolejność wpisania
    for (const [i, v] of parts.entries()) { const now = new Date(t0 + i).toISOString(); await db.save('note', { title: '', html: `<p>${esc(v)}</p>`, body: v, tags: p.tag ? [p.tag] : [], pinned: false, created: now, updated: now, ...(many ? { inbox: true } : {}) }); }
    toast(many ? L(`Zapisano ${parts.length} myśli – posortuj je`, `Saved ${parts.length} thoughts – sort them`) : L('Zapisano notatkę', 'Note saved')); rerender();
    setTimeout(() => document.querySelector('[data-quick] input')?.focus(), 50);
  });
  // Enter zapisuje, Shift+Enter = nowa linia; pole rośnie z tekstem
  qf?.t.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); qf.requestSubmit(); } });
  qf?.t.addEventListener('input', () => { qf.t.style.height = 'auto'; qf.t.style.height = `${qf.t.scrollHeight}px`; });
  // --- do posortowania ---
  el.querySelector('.nt-inbox')?.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    const r = db.get(b.dataset.id); if (!r) return;
    const to = b.dataset.sort;
    if (to === 'keep') { await db.save('note', { ...r.data, inbox: false }, r.id); toast(L('Zostaje w notatkach', 'Kept in notes')); }
    else if (await convert(r.data, 'task', to === 'today' ? today() : to === 'tomorrow' ? addDays(today(), 1) : null)) await db.remove(r.id);
    rerender();
  });
  // --- szukanie ---
  el.querySelector('[data-tags]')?.addEventListener('click', (e) => { tagsOpen = !tagsOpen; e.currentTarget.setAttribute('aria-expanded', tagsOpen); el.querySelector('.nb-filter').hidden = !tagsOpen; });
  el.querySelector('.nb-filter')?.addEventListener('click', (e) => { if (e.target.closest('a')) tagsOpen = false; }); // po wyborze znów widać listę
  const sIn = el.querySelector('.nt-search input');
  let st = null;
  sIn?.addEventListener('input', () => {
    clearTimeout(st);
    st = setTimeout(() => { history.replaceState(history.state, '', link({ tag: p.tag, q: sIn.value.trim() }, p.n ? { n: p.n } : {})); p.q = sIn.value.trim(); rerender(); setTimeout(() => { const i = document.querySelector('.nt-search input'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 0); }, 250);
  });
}

// Zamiana notatki w zadanie / pozycje zakupów. Zwraca true, gdy coś dodano (notatka wtedy znika).
async function convert(data, to, due = null) {
  const plain = (s) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1').replace(TAG_RE, '$1').replace(/\s+/g, ' ').replace(/\s([:,.;!?])/g, '$1').trim();
  const raw = (data.body || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const title = plain(data.title || ''), lines = raw.map((l) => plain(l.replace(/^([-*•]\s(\[[ x]\]\s)?|#{1,3}\s)/i, ''))).filter(Boolean);
  if (!title && !lines.length) return false;
  if (to === 'task') {
    const { parseQuick } = await import('./tasks.js');
    const q = parseQuick(title || lines[0]);
    const rest = (title ? raw : raw.slice(1)).join('\n');
    await db.save('task', { title: q.title || title || lines[0], due: due || q.due || null, done: false, prio: q.prio, list: q.list || noteTags(data)[0] || null, note: rest, created: today() });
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
