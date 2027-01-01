// Zdjęcia ubrań: wycięcie tła i rozpoznanie koloru. Wszystko dzieje się w przeglądarce, zdjęcie nigdzie nie wychodzi.
import { compressImage } from './ui.js';
import { mainColors } from './outfits.js';
import { L } from './i18n.js';

const SIDE = 800, MAX = 900 * 1024;

export async function loadPhoto(file) {
  const bmp = await createImageBitmap(/png|webp/.test(file.type) ? file : await compressImage(file, SIDE, 0.92)), k = Math.min(1, SIDE / Math.max(bmp.width, bmp.height)); // PNG i WebP mogą już nie mieć tła
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}

// Wycinanie tła. Tło nie musi być równe (pościel, podłoga): uczymy się kolorów tła z brzegu i kolorów rzeczy ze środka, a potem szukamy najtańszej granicy między nimi (GrabCut na histogramach).
const SMALL = 300;
function lab(d, n) { // jasność, czerwony–zielony, żółty–niebieski → numer przegródki 16×32×32
  const o = new Uint16Array(n), q = (v, k) => Math.max(0, Math.min(k - 1, v | 0));
  const f = new Float32Array(256).map((_, i) => { const c = i / 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; }), g = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const L = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const r = f[d[i * 4]], e = f[d[i * 4 + 1]], b = f[d[i * 4 + 2]];
    const x = g((0.4124 * r + 0.3576 * e + 0.1805 * b) / 0.9505), y = g(0.2126 * r + 0.7152 * e + 0.0722 * b), z = g((0.0193 * r + 0.1192 * e + 0.9505 * b) / 1.089);
    const l = 116 * y - 16, a = 500 * (x - y), c = 200 * (y - z); L[i * 3] = l; L[i * 3 + 1] = a; L[i * 3 + 2] = c;
    o[i] = (q(l / 6.25, 16) << 10) | (q(a / 4 + 16, 32) << 5) | q(c / 4 + 16, 32);
  }
  return { bin: o, L };
}
function soft(h) { // rozmycie histogramu, żeby sąsiednie odcienie też się liczyły
  for (const [st, len] of [[1, 32], [32, 32], [1024, 16]]) {
    const o = new Float32Array(h.length);
    for (let i = 0; i < h.length; i++) { const p = ((i / st) | 0) % len; o[i] = h[i] * 0.5 + (p > 0 ? h[i - st] * 0.25 : 0) + (p < len - 1 ? h[i + st] * 0.25 : 0); }
    h = o;
  }
  return h;
}
// Minimalne cięcie na siatce (Dinic): cs/ct = koszt uznania piksela za tło/rzecz, e[k] = koszt granicy z prawym i dolnym sąsiadem
function minCut(w, h, cs, ct, right, down) {
  const n = w * h, cap = [right.slice(), down.slice(), right.slice(), down.slice()]; // 0 w prawo, 1 w dół, 2 w lewo, 3 w górę (z piksela i)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; cap[2][i] = x ? right[i - 1] : 0; cap[3][i] = y ? down[i - w] : 0; if (x === w - 1) cap[0][i] = 0; if (y === h - 1) cap[1][i] = 0; }
  const D = [1, w, -1, -w], ex = new Float32Array(n), sink = new Float32Array(n);
  for (let i = 0; i < n; i++) { const m = Math.min(cs[i], ct[i]); ex[i] = cs[i] - m; sink[i] = ct[i] - m; }
  const lev = new Int32Array(n), it = new Uint8Array(n), q = new Int32Array(n), path = new Int32Array(n + 1), dir = new Uint8Array(n + 1), E = 1e-4;
  for (;;) {
    lev.fill(-1); it.fill(0); let a = 0, b = 0, hit = false;
    for (let i = 0; i < n; i++) if (ex[i] > E) { lev[i] = 0; q[b++] = i; }
    while (a < b) { const i = q[a++]; if (sink[i] > E) hit = true; for (let k = 0; k < 4; k++) if (cap[k][i] > E) { const j = i + D[k]; if (lev[j] < 0) { lev[j] = lev[i] + 1; q[b++] = j; } } }
    if (!hit) return lev; // ≥ 0 = po stronie rzeczy
    for (let s = 0; s < n; s++) {
      if (lev[s] !== 0) continue;
      let t = 0; path[0] = s;
      while (ex[s] > E) {
        const i = path[t];
        if (sink[i] > E) { let f = Math.min(ex[s], sink[i]); for (let k = 0; k < t; k++) f = Math.min(f, cap[dir[k]][path[k]]); ex[s] -= f; sink[i] -= f; let cut = t; for (let k = t - 1; k >= 0; k--) { cap[dir[k]][path[k]] -= f; cap[(dir[k] + 2) % 4][path[k + 1]] += f; if (cap[dir[k]][path[k]] <= E) cut = k; } t = cut; continue; }
        let go = false;
        for (; it[i] < 4; it[i]++) { const k = it[i]; if (cap[k][i] > E && lev[i + D[k]] === lev[i] + 1) { dir[t] = k; path[++t] = i + D[k]; go = true; break; } }
        if (!go) { if (!t) break; t--; it[path[t]]++; }
      }
    }
  }
}
// Sprzątanie maski: znikają okruchy (poniżej 5% największego kawałka, więc drugi but zostaje) i zarastają dziurki (poniżej 1% rzeczy)
function tidy(fg, w, h) {
  const n = w * h, id = new Int32Array(n), q = new Int32Array(n), parts = [null];
  for (let s = 0; s < n; s++) {
    if (id[s]) continue;
    const v = fg[s], p = { v, size: 0, rim: false }; let a = 0, b = 0; id[s] = parts.length; q[b++] = s;
    while (a < b) { const i = q[a++], x = i % w; if (!x || x === w - 1 || i < w || i >= n - w) p.rim = true; for (const j of [x ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && !id[j] && fg[j] === v) { id[j] = parts.length; q[b++] = j; } }
    p.size = b; parts.push(p);
  }
  const max = parts.reduce((m, p) => (p?.v ? Math.max(m, p.size) : m), 0);
  for (let i = 0; i < n; i++) { const p = parts[id[i]]; if (p.v && p.size < max * 0.05) fg[i] = 0; else if (!p.v && !p.rim && p.size < max * 0.01) fg[i] = 1; }
}
// → { fg (1 = rzecz), w, h } w małym rozmiarze; `bias` > 0 usuwa więcej. null, gdy rzecz ma te same kolory co tło
function segment(img, bias = 0) {
  const W = img.width, H = img.height, k = Math.min(1, SMALL / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), n = w * h;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(toCanvas(img), 0, 0, w, h);
  const { bin, L } = lab(g.getImageData(0, 0, w, h).data, n);
  const right = new Float32Array(n), down = new Float32Array(n), d2 = (i, j) => (L[i * 3] - L[j * 3]) ** 2 + (L[i * 3 + 1] - L[j * 3 + 1]) ** 2 + (L[i * 3 + 2] - L[j * 3 + 2]) ** 2;
  let sum = 0; for (let i = 0; i < n - w; i++) sum += d2(i, i + w) + ((i + 1) % w ? d2(i, i + 1) : 0);
  const beta = n / sum; for (let i = 0; i < n; i++) { if ((i + 1) % w) right[i] = 1 + 24 * Math.exp(-beta * d2(i, i + 1)); if (i < n - w) down[i] = 1 + 24 * Math.exp(-beta * d2(i, i + w)); }
  // im dalej od środka, tym bardziej tło; sam brzeg prawie na pewno
  const edge = new Float32Array(n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) edge[y * w + x] = Math.min(x, w - 1 - x, y, h - 1 - y) / Math.min(w, h);
  let fg = new Uint8Array(n), same = 0; const cs = new Float32Array(n), ct = new Float32Array(n);
  for (let r = 0; r < 6; r++) {
    let hb = new Float32Array(16384), hf = new Float32Array(16384), nb = 0, nf = 0;
    for (let i = 0; i < n; i++) { const isF = r ? fg[i] : edge[i] > 0.25, isB = r ? !fg[i] : edge[i] < 0.06; if (isF) { hf[bin[i]]++; nf++; } else if (isB) { hb[bin[i]]++; nb++; } }
    if (!nf || !nb) return null; hb = soft(hb); hf = soft(hf);
    same = 0; for (let b = 0; b < hb.length; b++) same += Math.sqrt(hb[b] / nb * hf[b] / nf); // 1 = te same kolory po obu stronach granicy
    for (let i = 0; i < n; i++) {
      const u = Math.log((hf[bin[i]] / nf + 2e-5) / (hb[bin[i]] / nb + 2e-5)) - bias + (edge[i] < 0.03 ? -2 : edge[i] > 0.3 ? 0.5 : 0);
      cs[i] = u > 0 ? u * 4 : 0; ct[i] = u < 0 ? -u * 4 : 0;
    }
    const lev = minCut(w, h, cs, ct, right, down), now = new Uint8Array(n); let diff = 0;
    for (let i = 0; i < n; i++) { now[i] = lev[i] >= 0 ? 1 : 0; if (now[i] !== fg[i]) diff++; } fg = now; if (r && diff < n * 0.001) break;
  }
  if (same > 0.9) return null;
  tidy(fg, w, h); return { fg, w, h };
}

export const hasAlpha = (img) => { let n = 0; for (let i = 3; i < img.data.length; i += 4) if (img.data[i] < 128) n++; return n > img.data.length / 4 * 0.03; };
export function rotate(img) { const c = document.createElement('canvas'); c.width = img.height; c.height = img.width; const g = c.getContext('2d', { willReadFrequently: true }); g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(toCanvas(img), 0, 0); return g.getImageData(0, 0, c.width, c.height); }

// Zwraca nowy obraz z przezroczystością, przycięty do rzeczy, albo null, gdy to się nie udało. Zdjęcie już bez tła tylko przycina.
export function cutOut(img, tol = 34) {
  const { width: w, height: h } = img, out = new ImageData(new Uint8ClampedArray(img.data), w, h);
  if (!hasAlpha(img)) {
    const m = segment(img, (tol - 34) / 12); if (!m) return null;
    const left = m.fg.reduce((a, v) => a + v, 0) / m.fg.length; if (left < 0.03 || left > 0.95) return null; // zjadło wszystko albo nic
    const small = new ImageData(m.w, m.h); for (let i = 0; i < m.fg.length; i++) small.data[i * 4 + 3] = m.fg[i] * 255;
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
    g.filter = `blur(${(w / m.w * 0.7).toFixed(2)}px)`; g.drawImage(toCanvas(small), 0, 0, w, h); const a = g.getImageData(0, 0, w, h).data;
    for (let i = 3; i < a.length; i += 4) out.data[i] = Math.max(0, Math.min(255, (a[i] - 140) * 3)); // próg lekko do środka: bez obwódki z tła
  }
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (out.data[(y * w + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 <= x0 || y1 <= y0) return null;
  const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04), o = document.createElement('canvas'); o.width = x1 - x0 + 2 * m; o.height = y1 - y0 + 2 * m;
  const g = o.getContext('2d', { willReadFrequently: true }); g.drawImage(toCanvas(out), m - x0, m - y0);
  return g.getImageData(0, 0, o.width, o.height);
}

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
  if (!cut) { const g = c.getContext('2d'); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); return { blob: await blobOf(c, 'image/jpeg', 0.84), ext: 'jpg' }; }
  for (let i = 0; i < 5; i++) {
    const b = await blobOf(c, 'image/webp', 0.86);
    if (b && b.size <= MAX) return { blob: b, ext: b.type === 'image/webp' ? 'webp' : 'png' };
    const s = document.createElement('canvas'); s.width = Math.round(c.width * 0.75); s.height = Math.round(c.height * 0.75);
    s.getContext('2d').drawImage(c, 0, 0, s.width, s.height); c = s;
  }
  throw new Error(L('Nie udało się zapisać zdjęcia', 'Could not save the photo'));
}
