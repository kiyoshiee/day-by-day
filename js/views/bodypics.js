// Zdjęcia sylwetki w „Ciele”: komplety przód / bok / tył z datą i porównanie dwóch dni.
// Rekordy:     bodypic:<data> -> { date, front?, side?, back? }   (ścieżki plików w „body/”, prywatny kubełek jak inne zdjęcia)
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
      const pic = (x) => (x[ang] ? `<img data-blob="${esc(x[ang])}" data-zoomimg alt="${S[ang]}, ${fmtDate(x.date)}">` : `<span class="muted small">${L('Brak zdjęcia z tej strony', 'No photo from this side')}</span>`);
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

function picsForm(ctx, id = null) {
  const x = id ? db.get(id).data : {}, S = SIDES(), fresh = {}, gone = new Set(), urls = [];
  openModal(`<h2>${id ? L('Edytuj zdjęcia', 'Edit photos') : L('Nowe zdjęcia', 'New photos')}</h2><form class="form">
    <div class="bd-slots"></div>
    <label>${L('Kiedy zrobione', 'Taken on')}<input type="date" name="date" value="${x.date || today()}" max="${today()}" required></label>
    <p class="muted small">${L('Najłatwiej porównać zdjęcia zrobione w tym samym miejscu, przy podobnym świetle i z tej samej odległości.', 'Photos are easiest to compare when taken in the same spot, in similar light and from the same distance.')}</p>
    <div class="form-actions">${id ? `<button type="button" class="btn ghost danger" data-del>${icon('trash', 16)} ${L('Usuń', 'Delete')}</button>` : ''}<button class="btn" data-ok>${L('Zapisz', 'Save')}</button></div></form>`, {
    onMount(m) {
      const box = m.querySelector('.bd-slots'), f = m.querySelector('form');
      const draw = () => {
        box.innerHTML = KEYS.map((k) => { const old = !gone.has(k) && x[k], on = fresh[k] || old;
          return `<div class="bd-slot${on ? ' on' : ''}"><label>${fresh[k] ? `<img src="${fresh[k].url}" alt="">` : old ? `<img data-blob="${esc(old)}" alt="">` : icon('camera', 22)}<span>${S[k]}</span><input type="file" accept="image/*" data-side="${k}" aria-label="${S[k]}"></label>${on ? `<button type="button" class="due-x" data-rm="${k}" aria-label="${L('Usuń zdjęcie', 'Remove photo')}: ${S[k]}">${icon('close', 14)}</button>` : ''}</div>`; }).join('');
        hydrateImages(box);
      };
      draw();
      box.addEventListener('change', async (e) => {
        const k = e.target.dataset.side, file = e.target.files?.[0]; if (!file) return;
        try { const blob = await compressImage(file); if (!blob) throw new Error(); const url = URL.createObjectURL(blob); urls.push(url); fresh[k] = { blob, url }; gone.delete(k); draw(); }
        catch { toast(L('Nie udało się odczytać zdjęcia. Wybierz plik JPG albo PNG.', 'Could not read this photo. Choose a JPG or PNG file.')); }
      });
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; delete fresh[b.dataset.rm]; if (x[b.dataset.rm]) gone.add(b.dataset.rm); draw(); });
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
