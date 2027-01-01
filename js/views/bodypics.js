// Zdjęcia sylwetki w „Ciele”: komplety przód / bok / tył z datą i porównanie dwóch dni.
// Rekordy:     bodypic:<data> -> { date, front?, side?, back?, fit?: { front: { z, x, y }, … } }   (ścieżki plików w „body/”, prywatny kubełek jak inne zdjęcia)
// Ustawienia:  body.photoEvery = co ile miesięcy przypomnieć (0 = wcale, domyślnie 3), body.photoFrom = od kiedy liczyć po zamknięciu przypomnienia
// Zdjęć nigdy nie ma w samej zakładce ani na „Dziś”: widać tylko daty, a zdjęcia wczytują się po otwarciu okna.
import * as db from '../db.js';
import * as M from '../model.js';
import { icon, openModal, closeModal, formData, toast, savedToast, deletedToast, hydrateImages, compressImage } from '../ui.js';
import { today, fmtDate, esc, uid, fmtNum, parseISO, iso, MONTHS_SHORT } from '../util.js';
import { L, plural } from '../i18n.js';
import { bindZoomImg } from './travel.js';

const SIDES = () => ({ front: L('Przód', 'Front'), side: L('Bok', 'Side'), back: L('Tył', 'Back') });
const KEYS = ['front', 'side', 'back'];
const EVERY = () => ({ 1: L('co miesiąc', 'every month'), 3: L('co 3 miesiące', 'every 3 months'), 6: L('co pół roku', 'every 6 months'), 0: L('wcale', 'never') });
const cfg = () => M.settings().body || {};
const every = () => Number(cfg().photoEvery ?? 3);
const save = (patch) => db.saveSettings({ ...M.settings(), body: { ...cfg(), ...patch } });
export const sets = () => db.list('bodypic').map((r) => ({ id: r.id, ...r.data })).filter((x) => x.date && KEYS.some((k) => x[k])).sort((a, b) => a.date.localeCompare(b.date));

const shortDate = (d) => `${Number(d.slice(8))} ${MONTHS_SHORT[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`; // mieści się w wąskiej liście
const addMonths = (d, n) => { const x = parseISO(d), last = new Date(x.getFullYear(), x.getMonth() + n + 1, 0).getDate(); return iso(new Date(x.getFullYear(), x.getMonth() + n, Math.min(x.getDate(), last))); };
// Kiedy następne zdjęcia (null = bez przypomnienia albo nie ma jeszcze pierwszych)
function nextDate(list = sets()) {
  const last = list.at(-1)?.date, n = every(); if (!last || !n) return null;
  const from = cfg().photoFrom > last ? cfg().photoFrom : last;
  return addMonths(from, n);
}

export function picsCard() {
  const list = sets(), next = nextDate(list), S = SIDES();
  const add = `<button class="btn ghost sm" data-action="pic-add">${icon('plus', 16)} ${L('Dodaj zdjęcia', 'Add photos')}</button>`;
  if (!list.length) return `<section class="card bd-pics"><h3>${L('Zdjęcia sylwetki', 'Body photos')}</h3>
    <p class="muted small">${L('Zrób zdjęcie z przodu, z boku i z tyłu, a za kilka miesięcy porównasz je z nowymi. W tej zakładce widać tylko daty.', 'Take a photo from the front, side and back, then compare it with new ones in a few months. This tab only shows the dates.')}</p><div class="bd-acts">${add}</div></section>`;
  const SHOWN = 4;
  return `<section class="card bd-pics"><div class="row-between"><h3>${L('Zdjęcia sylwetki', 'Body photos')}</h3>${add}</div>
    <ul class="bd-rows">${list.slice().reverse().map((x, i) => `<li${i >= SHOWN ? ' hidden' : ''}><button data-action="pic-open" data-id="${x.id}"><b>${fmtDate(x.date)}</b><span class="muted">${KEYS.filter((k) => x[k]).map((k) => S[k].toLowerCase()).join(', ')}</span>${icon('right', 16)}</button></li>`).join('')}</ul>
    <div class="bd-acts">${list.length > 1 ? `<button class="btn sm" data-action="pic-compare">${L('Porównaj', 'Compare')}</button>` : ''}${list.length > SHOWN ? `<button type="button" class="btn ghost sm" data-pics-all>${L('Pokaż wszystkie', 'Show all')}</button>` : ''}</div>
    <label class="bd-every small muted"><span>${next ? (next <= today() ? L('Czas na nowe zdjęcia. Przypominaj', 'Time for new photos. Remind me') : L(`Następne ${fmtDate(next)}. Przypominaj`, `Next on ${fmtDate(next)}. Remind me`)) : L('Przypominaj o nowych', 'Remind me to take new ones')}</span>
      <select data-pic-every>${Object.entries(EVERY()).sort((a, b) => (Number(a[0]) || 99) - (Number(b[0]) || 99)).map(([k, l]) => `<option value="${k}"${Number(k) === every() ? ' selected' : ''}>${l}</option>`).join('')}</select></label></section>`;
}

// Pasek na „Dziś”, gdy minął wybrany czas. X = przypomnij dopiero za kolejny okres
export function picsDueHtml(d = today()) {
  if (d !== today() || !M.moduleOn('cialo')) return '';
  const next = nextDate(); if (!next || next > d) return '';
  return `<div class="subs-due due-body"><a href="#/cialo">${icon('camera', 16)}<span>${L('Czas na nowe zdjęcia sylwetki', 'Time for new body photos')}</span></a><button type="button" class="due-x" data-action="pic-later" aria-label="${L('Zamknij przypomnienie', 'Dismiss reminder')}" title="${L('Zamknij przypomnienie', 'Dismiss reminder')}">${icon('close', 16)}</button></div>`;
}
export async function picsLater() { await save({ photoFrom: today() }); toast(L(`Następne przypomnienie ${fmtDate(nextDate())}`, `Next reminder on ${fmtDate(nextDate())}`)); }

// Pomiar najbliższy zdjęciom (do 7 dni): { kg, waist }
const near = (d, key) => db.list('body').map((r) => r.data).filter((x) => Number(x[key]) && Math.abs(parseISO(x.date) - parseISO(d)) <= 7 * 864e5)
  .sort((a, b) => Math.abs(parseISO(a.date) - parseISO(d)) - Math.abs(parseISO(b.date) - parseISO(d)))[0]?.[key] ?? null;
const diff = (a, b, key, unit, name) => { const x = near(a, key), y = near(b, key); if (x === null || y === null) return ''; const v = Math.round((y - x) * 10) / 10; return `${name} ${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmtNum(Math.abs(v), 1)} ${unit}`; };
function between(a, b) {
  const n = Math.round((parseISO(b) - parseISO(a)) / 864e5), mo = Math.round(n / 30.44);
  return n < 60 ? `${n} ${plural(n, 'dzień', 'dni', 'dni', ['day', 'days'])}` : `${mo} ${plural(mo, 'miesiąc', 'miesiące', 'miesięcy', ['month', 'months'])}`;
}

// Podgląd jednego dnia albo porównanie dwóch (b)
function viewer(ctx, aId, bId = null) {
  let a = aId, b = bId, ang = null;
  openModal('<div class="bd-view"></div>', { wide: !!bId, onMount(m) {
    const box = m.querySelector('.bd-view');
    bindZoomImg(m);
    const draw = () => {
      const all = sets(), A = all.find((x) => x.id === a), B = b && all.find((x) => x.id === b), S = SIDES();
      const has = KEYS.filter((k) => A[k] || B?.[k]), both = KEYS.filter((k) => A[k] && B?.[k]);
      if (!ang || !has.includes(ang)) ang = (B && both[0]) || has[0];
      const pic = (x) => (x[ang] ? `<img data-blob="${esc(x[ang])}"${fitAttr(x.fit?.[ang])} data-zoomimg alt="${S[ang]}, ${fmtDate(x.date)}">` : `<span class="muted small">${L('Brak zdjęcia z tej strony', 'No photo from this side')}</span>`);
      const pick = (x, k) => `<select data-pick="${k}" aria-label="${k === 'a' ? L('Pierwszy dzień', 'First day') : L('Drugi dzień', 'Second day')}">${all.map((s) => `<option value="${s.id}"${s.id === x.id ? ' selected' : ''}>${shortDate(s.date)}</option>`).join('')}</select>`;
      const kgOf = (x) => { const v = near(x.date, 'kg'); return v ? `<span class="muted small">${fmtNum(v, 1)} kg</span>` : ''; };
      const lo = B && (A.date <= B.date ? A : B), hi = B && (lo === A ? B : A);
      const facts = B && A.id !== B.id ? [L(`${between(lo.date, hi.date)} różnicy`, `${between(lo.date, hi.date)} apart`), diff(lo.date, hi.date, 'kg', 'kg', L('waga', 'weight')), diff(lo.date, hi.date, 'waist', 'cm', L('pas', 'waist'))].filter(Boolean).join(' · ') : '';
      box.innerHTML = `<h2>${B ? L('Porównanie', 'Comparison') : fmtDate(A.date)}</h2>
        ${has.length > 1 ? `<div class="seg sm bd-ang">${has.map((k) => `<button type="button" data-ang="${k}" class="${k === ang ? 'on' : ''}" aria-pressed="${k === ang}">${S[k]}</button>`).join('')}</div>` : ''}
        <div class="bd-duo${B ? ' two' : ''}"><figure><div class="bd-ph">${pic(A)}</div><figcaption>${B ? pick(A, 'a') : ''}${kgOf(A)}</figcaption></figure>${B ? `<figure><div class="bd-ph">${pic(B)}</div><figcaption>${pick(B, 'b')}${kgOf(B)}</figcaption></figure>` : ''}</div>
        ${facts ? `<p class="bd-facts">${facts}</p>` : ''}
        ${B ? '' : `<div class="form-actions"><button type="button" class="btn ghost" data-edit>${icon('edit', 16)} ${L('Edytuj', 'Edit')}</button>${all.length > 1 ? `<button type="button" class="btn" data-cmp>${L('Porównaj', 'Compare')}</button>` : ''}</div>`}`;
      hydrateImages(box);
    };
    draw();
    box.onchange = (e) => { const k = e.target.dataset.pick; if (k === 'a') a = e.target.value; else if (k === 'b') b = e.target.value; draw(); };
    box.addEventListener('click', (e) => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.ang) { ang = t.dataset.ang; draw(); }
      else if ('edit' in t.dataset) picsForm(ctx, a);
      // do porównania: najstarszy dzień, a gdy to on jest otwarty, najnowszy
      else if ('cmp' in t.dataset) { const all = sets(); if (all[0].id === a) viewer(ctx, a, all.at(-1).id); else viewer(ctx, all[0].id, a); }
    });
  } });
}

// Kadr zdjęcia w ramce 2:3, w ułamkach ramki: z = szerokość zdjęcia, x/y = jego środek. Plik zostaje cały, zapisujemy tylko ustawienie.
const fitAttr = (fit) => (fit ? ` class="fit" style="width:${(fit.z * 100).toFixed(2)}%;left:${(fit.x * 100).toFixed(2)}%;top:${(fit.y * 100).toFixed(2)}%"` : '');
// Punkty wspólne dla każdej sylwetki (bez obrysu ciała: dopasowanie do obrysu ukrywałoby zmiany w szerokości)
const GUIDE = (() => { const p = '<ellipse cx="100" cy="42" rx="14" ry="18"/><path d="M100 64V282M50 282H150" /><path d="M93 42H107M100 35V49"/>'; return `<svg viewBox="0 0 200 300" aria-hidden="true"><g class="g-sh">${p}</g><g class="g-ln">${p}</g></svg>`; })();

// Ustawianie kadru w oknie formularza: przesuwanie, powiększanie dwoma palcami, kółkiem albo suwakiem
async function adjust(host, { k, src, fit, prev }, done) {
  const probe = new Image(); probe.src = src;
  try { await probe.decode(); } catch { toast(L('Nie udało się wczytać zdjęcia', 'Could not load the photo')); done(null); return; }
  const start = { z: Math.min(1, (probe.naturalWidth / probe.naturalHeight) * 1.5), x: 0.5, y: 0.5 }, prevUrl = prev && await db.getBlobUrl(prev.path).catch(() => null);
  let v = { ...(fit || start) };
  host.innerHTML = `<h2>${L('Ustaw kadr', 'Line up the photo')}: ${SIDES()[k].toLowerCase()}</h2>
    <p class="muted small">${L('Przesuń i powiększ zdjęcie tak, żeby głowa była w owalu, a stopy na dolnej linii. Gdy nie widać stóp, wystarczy głowa.', 'Move and zoom the photo until the head is in the oval and the feet are on the bottom line. If the feet are not visible, the head is enough.')}</p>
    <div class="bd-ph bd-frame" tabindex="0" role="group" aria-label="${L('Kadr zdjęcia. Strzałki przesuwają, plus i minus powiększają.', 'Photo frame. Arrows move it, plus and minus zoom.')}">${prevUrl ? `<img src="${prevUrl}" alt="" data-prev hidden${prev.fit ? fitAttr(prev.fit) : ''}>` : ''}<img src="${src}" alt="" class="fit" data-cur draggable="false">${GUIDE}</div>
    <label class="bd-zoom"><span>${L('Powiększenie', 'Zoom')}</span><input type="range" min="${Math.log(0.3)}" max="${Math.log(5)}" step="0.005"></label>
    ${prevUrl ? `<label class="inline"><input type="checkbox" data-over> ${L(`Pokaż pod spodem zdjęcie z ${fmtDate(prev.date)}`, `Show the photo from ${fmtDate(prev.date)} underneath`)}</label>` : ''}
    <div class="form-actions"><button type="button" class="btn ghost" data-reset>${L('Od nowa', 'Start over')}</button><button type="button" class="btn" data-fit-ok>${L('Gotowe', 'Done')}</button></div>`;
  const fr = host.querySelector('.bd-frame'), img = host.querySelector('[data-cur]'), rng = host.querySelector('[type=range]'), lim = (n, a, b) => Math.min(b, Math.max(a, n));
  const paint = () => { v.z = lim(v.z, 0.3, 5); v.x = lim(v.x, -1, 2); v.y = lim(v.y, -1, 2); img.style.width = `${v.z * 100}%`; img.style.left = `${v.x * 100}%`; img.style.top = `${v.y * 100}%`; rng.value = Math.log(v.z); };
  // powiększenie wokół punktu (ułamki ramki), żeby miejsce pod palcem nie uciekało
  const zoom = (z, px = 0.5, py = 0.5) => { z = lim(z, 0.3, 5); const q = z / v.z; v = { z, x: px + (v.x - px) * q, y: py + (v.y - py) * q }; paint(); };
  paint();
  const pts = new Map(), at = (e) => { const r = fr.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
  const pair = () => { const r = fr.getBoundingClientRect(), [a, b] = [...pts.values()]; return { d: Math.hypot((a[0] - b[0]) * r.width, (a[1] - b[1]) * r.height), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
  fr.onpointerdown = (e) => { if (pts.size > 1) return; pts.set(e.pointerId, at(e)); try { fr.setPointerCapture(e.pointerId); } catch { /* brak */ } };
  fr.onpointermove = (e) => {
    const old = pts.get(e.pointerId); if (!old) return;
    const was = pts.size === 2 ? pair() : null, p = at(e); pts.set(e.pointerId, p);
    if (was) { const now = pair(); v.x += now.x - was.x; v.y += now.y - was.y; zoom(v.z * (now.d / (was.d || 1)), now.x, now.y); }
    else { v.x += p[0] - old[0]; v.y += p[1] - old[1]; paint(); }
  };
  fr.onpointerup = fr.onpointercancel = (e) => pts.delete(e.pointerId);
  fr.addEventListener('wheel', (e) => { e.preventDefault(); zoom(v.z * Math.exp(-e.deltaY / 800), ...at(e)); }, { passive: false });
  fr.onkeydown = (e) => {
    const s = 0.01, mv = { ArrowLeft: [-s, 0], ArrowRight: [s, 0], ArrowUp: [0, -s], ArrowDown: [0, s] }[e.key];
    if (mv) { v.x += mv[0]; v.y += mv[1]; paint(); } else if (e.key === '+' || e.key === '=') zoom(v.z * 1.02); else if (e.key === '-') zoom(v.z / 1.02); else return;
    e.preventDefault();
  };
  rng.oninput = () => zoom(Math.exp(Number(rng.value)));
  host.querySelector('[data-over]')?.addEventListener('change', (e) => { host.querySelector('[data-prev]').hidden = !e.target.checked; fr.classList.toggle('over', e.target.checked); });
  host.querySelector('[data-reset]').onclick = () => { v = { ...start }; paint(); };
  host.querySelector('[data-fit-ok]').onclick = () => done(Object.fromEntries(Object.entries(v).map(([n, q]) => [n, Math.round(q * 1e4) / 1e4])));
}

function picsForm(ctx, id = null) {
  const x = id ? db.get(id).data : {}, S = SIDES(), fresh = {}, gone = new Set(), urls = [], fits = { ...x.fit };
  openModal(`<h2>${id ? L('Edytuj zdjęcia', 'Edit photos') : L('Nowe zdjęcia', 'New photos')}</h2><form class="form">
    <div class="bd-slots"></div>
    <p class="muted small" data-hint hidden>${L('Dotknij zdjęcia, żeby poprawić kadr.', 'Tap a photo to adjust how it lines up.')}</p>
    <label>${L('Kiedy zrobione', 'Taken on')}<input type="date" name="date" value="${x.date || today()}" max="${today()}" required></label>
    <p class="muted small">${L('Najłatwiej porównać zdjęcia zrobione w tym samym miejscu, przy podobnym świetle i z tej samej odległości.', 'Photos are easiest to compare when taken in the same spot, in similar light and from the same distance.')}</p>
    <div class="form-actions">${id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn" data-ok>${L('Zapisz', 'Save')}</button></div></form><div class="bd-fit"></div>`, {
    onMount(m) {
      const box = m.querySelector('.bd-slots'), f = m.querySelector('form');
      const draw = () => {
        box.innerHTML = KEYS.map((k) => { const old = !gone.has(k) && x[k], on = fresh[k] || old;
          return `<div class="bd-slot${on ? ' on' : ''}">${on ? `<button type="button" class="bd-pic" data-fit="${k}" aria-label="${L('Ustaw kadr', 'Line up the photo')}: ${S[k]}"><img ${fresh[k] ? `src="${fresh[k].url}"` : `data-blob="${esc(old)}"`}${fitAttr(fits[k])} alt=""><span>${S[k]}</span></button>` : `<label>${icon('camera', 22)}<span>${S[k]}</span><input type="file" accept="image/*" data-side="${k}" aria-label="${S[k]}"></label>`}${on ? `<button type="button" class="due-x" data-rm="${k}" aria-label="${L('Usuń zdjęcie', 'Remove photo')}: ${S[k]}">${icon('close', 14)}</button>` : ''}</div>`; }).join('');
        m.querySelector('[data-hint]').hidden = !box.querySelector('.on');
        hydrateImages(box);
      };
      draw();
      // kadr ustawia się w tym samym oknie, więc wybrane już zdjęcia i data zostają
      const fitOne = async (k) => {
        const src = fresh[k]?.url || await db.getBlobUrl(x[k]).catch(() => null);
        if (!src) { toast(L('Nie udało się wczytać zdjęcia', 'Could not load the photo')); return; }
        const p = sets().filter((s) => s.id !== id && s[k]).at(-1), host = m.querySelector('.bd-fit');
        m.classList.add('fitting');
        await adjust(host, { k, src, fit: fits[k], prev: p && { path: p[k], fit: p.fit?.[k], date: p.date } }, (v) => { if (v) fits[k] = v; host.innerHTML = ''; m.classList.remove('fitting'); draw(); });
        m.scrollTop = 0;
      };
      box.addEventListener('change', async (e) => {
        const k = e.target.dataset.side, file = e.target.files?.[0]; if (!file) return;
        try { const blob = await compressImage(file); if (!blob) throw new Error(); const url = URL.createObjectURL(blob); urls.push(url); fresh[k] = { blob, url }; gone.delete(k); delete fits[k]; draw(); await fitOne(k); }
        catch { toast(L('Nie udało się odczytać zdjęcia. Wybierz plik JPG albo PNG.', 'Could not read this photo. Choose a JPG or PNG file.')); }
      });
      box.addEventListener('click', (e) => { const pic = e.target.closest('[data-fit]'); if (pic) { fitOne(pic.dataset.fit); return; }
        const b = e.target.closest('[data-rm]'); if (!b) return; delete fresh[b.dataset.rm]; delete fits[b.dataset.rm]; if (x[b.dataset.rm]) gone.add(b.dataset.rm); draw(); });
      let busy = false;
      const done = () => { urls.forEach((u) => URL.revokeObjectURL(u)); closeModal(); ctx.rerender(); };
      f.onsubmit = async (e) => {
        e.preventDefault(); if (busy) return;
        const date = formData(f).date, nid = `bodypic:${date}`;
        if (!KEYS.some((k) => fresh[k] || (x[k] && !gone.has(k)))) { toast(L('Dodaj co najmniej jedno zdjęcie', 'Add at least one photo')); return; }
        if (nid !== id && db.get(nid)) { toast(L('Z tego dnia masz już zdjęcia. Otwórz je z listy, żeby coś zmienić.', 'You already have photos from that day. Open them from the list to make changes.'), 4000); return; }
        busy = true;
        try {
          const data = { date }, old = [];
          for (const k of KEYS) {
            if (fresh[k]) { data[k] = `body/${uid()}.jpg`; await db.putBlob(data[k], fresh[k].blob); if (x[k]) old.push(x[k]); }
            else if (x[k]) { if (gone.has(k)) old.push(x[k]); else data[k] = x[k]; }
          }
          data.fit = Object.fromEntries(KEYS.filter((k) => data[k] && fits[k]).map((k) => [k, fits[k]]));
          await db.save('bodypic', data, nid);
          if (id && id !== nid) await db.remove(id);
          for (const p of old) await db.deleteBlob(p); // stare pliki dopiero po zapisie nowych
          done(); savedToast(L('Zapisano zdjęcia', 'Photos saved'));
        } catch { busy = false; toast(L('Nie udało się zapisać zdjęć. Spróbuj jeszcze raz.', 'Could not save the photos. Try again.')); }
      };
      m.querySelector('[data-del]')?.addEventListener('click', async () => {
        if (!confirm(L(`Usunąć zdjęcia z ${fmtDate(x.date)}? Nie da się ich przywrócić.`, `Delete the photos from ${fmtDate(x.date)}? This can't be undone.`))) return;
        await db.remove(id); for (const k of KEYS) if (x[k]) await db.deleteBlob(x[k]);
        done(); deletedToast(L('Usunięto zdjęcia', 'Photos deleted'));
      });
    },
  });
}

// Kliknięcia z zakładki „Ciało”; zwraca true, gdy akcja dotyczyła zdjęć
export function picsAction(t, ctx) {
  const a = t.dataset.action;
  if (a === 'pic-add') picsForm(ctx);
  else if (a === 'pic-open') viewer(ctx, t.dataset.id);
  else if (a === 'pic-compare') { const all = sets(); viewer(ctx, all[0].id, all.at(-1).id); }
  else return false;
  return true;
}
export function bindPics(el, ctx) {
  el.querySelector('[data-pics-all]')?.addEventListener('click', (e) => { el.querySelectorAll('.bd-pics li[hidden]').forEach((li) => { li.hidden = false; }); e.target.remove(); });
  el.querySelector('[data-pic-every]')?.addEventListener('change', async (e) => { await save({ photoEvery: Number(e.target.value) }); ctx.rerender(); savedToast(); });
}
