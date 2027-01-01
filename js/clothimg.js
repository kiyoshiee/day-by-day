// Zdjęcia ubrań: wycięcie jednolitego tła i rozpoznanie koloru. Wszystko dzieje się w przeglądarce, zdjęcie nigdzie nie wychodzi.
import { compressImage } from './ui.js';
import { mainColors } from './outfits.js';
import { L } from './i18n.js';

const SIDE = 800, MAX = 900 * 1024;

export async function loadPhoto(file) {
  const bmp = await createImageBitmap(await compressImage(file, SIDE, 0.92));
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
  return g.getImageData(0, 0, c.width, c.height);
}

// Kolor tła: mediana pikseli z brzegu zdjęcia; `spread` mówi, jak bardzo brzeg jest niejednolity
function border(img) {
  const { data: d, width: w, height: h } = img, px = [];
  const at = (x, y) => { const i = (y * w + x) * 4; px.push([d[i], d[i + 1], d[i + 2]]); };
  for (let x = 0; x < w; x += 4) { at(x, 1); at(x, h - 2); }
  for (let y = 0; y < h; y += 4) { at(1, y); at(w - 2, y); }
  const med = [0, 1, 2].map((k) => px.map((p) => p[k]).sort((a, b) => a - b)[px.length >> 1]);
  const dist = px.map((p) => Math.hypot(p[0] - med[0], p[1] - med[1], p[2] - med[2])).sort((a, b) => a - b);
  return { med, spread: dist[Math.floor(dist.length * 0.8)] };
}

// Po wycięciu zostają małe wyspy tła; zostawiamy tylko kawałki, które mają co najmniej 3% największego (druga z pary butów zostaje)
function dropCrumbs(bg, q, w, h) {
  const id = new Int32Array(w * h), size = [0];
  for (let s = 0; s < w * h; s++) {
    if (bg[s] || id[s]) continue;
    const n = size.length; let head = 0, tail = 0; id[s] = n; q[tail++] = s;
    while (head < tail) { const i = q[head++], x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && !bg[j] && !id[j]) { id[j] = n; q[tail++] = j; } }
    size.push(tail);
  }
  const min = size.reduce((a, b) => Math.max(a, b), 0) * 0.03;
  for (let i = 0; i < w * h; i++) if (id[i] && size[id[i]] < min) bg[i] = 1;
}

// Wycina tło: rozlewa się od brzegów po pikselach podobnych do tła i do sąsiada (łagodny cień też jest tłem).
// Zwraca nowy obraz z przezroczystością, przycięty do rzeczy, albo null, gdy to się nie udało.
export function cutOut(img, tol = 34) {
  const { data: s, width: w, height: h } = img, { med } = border(img);
  const bg = new Uint8Array(w * h), q = new Int32Array(w * h); let head = 0, tail = 0;
  const far = (i) => Math.hypot(s[i * 4] - med[0], s[i * 4 + 1] - med[1], s[i * 4 + 2] - med[2]);
  const step = (i, j) => Math.hypot(s[i * 4] - s[j * 4], s[i * 4 + 1] - s[j * 4 + 1], s[i * 4 + 2] - s[j * 4 + 2]);
  const push = (i) => { if (!bg[i]) { bg[i] = 1; q[tail++] = i; } };
  for (let x = 0; x < w; x++) for (const i of [x, (h - 1) * w + x]) if (far(i) < tol * 1.5) push(i);
  for (let y = 0; y < h; y++) for (const i of [y * w, y * w + w - 1]) if (far(i) < tol * 1.5) push(i);
  while (head < tail) {
    const i = q[head++], x = i % w, y = (i / w) | 0;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
      if (j < 0 || bg[j]) continue;
      const f = far(j); if (f < tol || (f < tol * 2 && step(i, j) < tol / 5)) push(j);
    }
  }
  dropCrumbs(bg, q, w, h);
  const left = bg.reduce((n, v) => n - v, w * h) / (w * h); if (left < 0.04 || left > 0.97) return null; // zjadło wszystko albo nic
  const out = new ImageData(new Uint8ClampedArray(s), w, h); let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (bg[i]) { out.data[i * 4 + 3] = 0; continue; }
    let n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && bg[Y * w + X]) n++; }
    if (n > 6) { out.data[i * 4 + 3] = 0; continue; } // pojedyncze paprochy
    if (n) out.data[i * 4 + 3] = Math.round(255 * (1 - n / 10)); // miękka krawędź
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 <= x0 || y1 <= y0) return null;
  const c = toCanvas(out), m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04), cw = x1 - x0 + 2 * m, ch = y1 - y0 + 2 * m;
  const o = document.createElement('canvas'); o.width = cw; o.height = ch;
  const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(c, m - x0, m - y0);
  return g.getImageData(0, 0, cw, ch);
}
export const evenBackground = (img) => border(img).spread < 40; // tylko wtedy wycinamy bez pytania

export function toCanvas(img) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').putImageData(img, 0, 0); return c; }
// Bez wyciętego tła kolor bierzemy ze środka zdjęcia
export function colorsOf(img, cut) {
  if (cut) return mainColors(img.data);
  const w = img.width, h = img.height; return mainColors(toCanvas(img).getContext('2d').getImageData(w * 0.3 | 0, h * 0.3 | 0, w * 0.4 | 0, h * 0.4 | 0).data);
}

const blobOf = (c, type, q) => new Promise((r) => c.toBlob(r, type, q));
// Zapis: WebP zachowuje przezroczystość. Przeglądarka bez WebP oddaje PNG, więc zmniejszamy, aż zmieści się w limicie.
export async function toFile(img, cut) {
  let c = toCanvas(img);
  if (!cut) return { blob: await blobOf(c, 'image/jpeg', 0.84), ext: 'jpg' };
  for (let i = 0; i < 5; i++) {
    const b = await blobOf(c, 'image/webp', 0.86);
    if (b && b.size <= MAX) return { blob: b, ext: b.type === 'image/webp' ? 'webp' : 'png' };
    const s = document.createElement('canvas'); s.width = Math.round(c.width * 0.75); s.height = Math.round(c.height * 0.75);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); c = s;
  }
  throw new Error(L('Nie udało się zapisać zdjęcia', 'Could not save the photo'));
}
