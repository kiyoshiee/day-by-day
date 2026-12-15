// Trasy treningów z eksportu Stravy (folder activities/: .gpx, .tcx, .fit, też .gz) albo prosto z pliku ZIP.
// Plik jest czytany w przeglądarce i od razu zapominany – zapisujemy tylko wyniki:
//   be: { '1': 262, '5': 1420, … } – najszybszy odcinek danego dystansu (s) w trakcie treningu,
//   poly: uproszczona trasa (zakodowana jak w Google Maps, ok. 1–2 KB), trk: wersja obliczeń.

export const TRK_VER = 3; // 2: czas w ruchu; 3: dziury w zapisie (rozładowany telefon) się nie liczą

// ---------- rozpakowywanie ----------
const gunzip = async (buf) => new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const inflateRaw = async (buf) => new Uint8Array(await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());

// ZIP: spis plików z katalogu centralnego; pojedynczy plik czytamy dopiero, gdy jest potrzebny.
export async function zipEntries(file) {
  const tailLen = Math.min(file.size, 66000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let eocd = -1;
  for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip');
  let count = tail.getUint16(eocd + 10, true), cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
  if (cdOff === 0xffffffff || count === 0xffff) { // ZIP64
    const loc = eocd - 20;
    if (loc >= 0 && tail.getUint32(loc, true) === 0x07064b50) {
      const z64 = new DataView(await file.slice(Number(tail.getBigUint64(loc + 8, true)), Number(tail.getBigUint64(loc + 8, true)) + 56).arrayBuffer());
      count = Number(z64.getBigUint64(32, true)); cdSize = Number(z64.getBigUint64(40, true)); cdOff = Number(z64.getBigUint64(48, true));
    }
  }
  const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
  const dec = new TextDecoder();
  const out = [];
  for (let p = 0, n = 0; n < count && p + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(p, true) !== 0x02014b50) break;
    const method = cd.getUint16(p + 10, true);
    let csize = cd.getUint32(p + 20, true), off = cd.getUint32(p + 42, true);
    const nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true);
    const name = dec.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nl)).replace(/\\/g, '/'); // niektóre programy zapisują ścieżki z \
    if (csize === 0xffffffff || off === 0xffffffff) { // rozszerzenie ZIP64 z prawdziwymi rozmiarami
      let q = p + 46 + nl; const end = q + xl;
      while (q + 4 <= end) {
        const id = cd.getUint16(q, true), sz = cd.getUint16(q + 2, true);
        if (id === 1) { let r = q + 4; if (cd.getUint32(p + 24, true) === 0xffffffff) r += 8; if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(r, true)); r += 8; } if (off === 0xffffffff) off = Number(cd.getBigUint64(r, true)); }
        q += 4 + sz;
      }
    }
    out.push({
      name, size: csize,
      async read() {
        const lh = new DataView(await file.slice(off, off + 30).arrayBuffer());
        const start = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const raw = new Uint8Array(await file.slice(start, start + csize).arrayBuffer());
        return method === 0 ? raw : inflateRaw(raw);
      },
    });
    p += 46 + nl + xl + cl;
  }
  return out;
}

// ---------- czytanie formatów ----------
// punkty: { t: sekundy unix, lat, lon, d?: dystans z urządzenia w metrach }
const txt = (u8) => new TextDecoder().decode(u8);

function parseGPX(s) {
  const pts = [];
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g;
  let m;
  while ((m = re.exec(s))) {
    const lat = /lat="([^"]+)"/.exec(m[1]), lon = /lon="([^"]+)"/.exec(m[1]), tm = /<time>([^<]+)<\/time>/.exec(m[2]);
    if (!lat || !lon || !tm) continue;
    pts.push({ t: Date.parse(tm[1]) / 1000, lat: Number(lat[1]), lon: Number(lon[1]) });
  }
  return pts;
}
function parseTCX(s) {
  const pts = [];
  const re = /<Trackpoint>([\s\S]*?)<\/Trackpoint>/g;
  let m;
  while ((m = re.exec(s))) {
    const b = m[1], g = (tag) => { const x = new RegExp(`<${tag}>([^<]+)</${tag}>`).exec(b); return x ? x[1] : null; };
    const tm = g('Time'); if (!tm) continue;
    const la = g('LatitudeDegrees'), lo = g('LongitudeDegrees'), d = g('DistanceMeters');
    pts.push({ t: Date.parse(tm) / 1000, lat: la ? Number(la) : null, lon: lo ? Number(lo) : null, d: d ? Number(d) : null });
  }
  return pts;
}
// FIT (binarny format zegarków): wiadomości „record” (nr 20): czas, położenie, dystans
function parseFIT(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const hs = u8[0];
  if (txt(u8.subarray(8, 12)) !== '.FIT') throw new Error('fit');
  const end = Math.min(u8.length, hs + dv.getUint32(4, true));
  const defs = {}, pts = [];
  let p = hs, lastT = 0;
  const FIT_EPOCH = 631065600;
  while (p < end) {
    const h = u8[p++];
    if (h & 0x80) { // skompresowany znacznik czasu
      const def = defs[(h >> 5) & 3]; if (!def) break;
      const off = h & 31; let t = (lastT & ~31) + off; if (off < (lastT & 31)) t += 32; lastT = t;
      p = readData(def, p, t);
      continue;
    }
    const local = h & 15;
    if (h & 0x40) { // definicja
      const big = u8[p + 1] === 1, gnum = big ? dv.getUint16(p + 2) : dv.getUint16(p + 2, true), nf = u8[p + 4];
      p += 5;
      const fields = [];
      for (let i = 0; i < nf; i++) { fields.push({ num: u8[p], size: u8[p + 1], base: u8[p + 2] }); p += 3; }
      let devSize = 0;
      if (h & 0x20) { const nd = u8[p++]; for (let i = 0; i < nd; i++) { devSize += u8[p + 1]; p += 3; } }
      defs[local] = { big, gnum, fields, devSize };
    } else {
      const def = defs[local]; if (!def) break;
      p = readData(def, p, null);
    }
  }
  function readData(def, q, ct) {
    if (def.gnum !== 20) return q + def.fields.reduce((a, f) => a + f.size, 0) + def.devSize;
    const le = !def.big;
    let t = ct, lat = null, lon = null, d = null;
    for (const f of def.fields) {
      if (f.size === 4) {
        if (f.num === 253) { const v = dv.getUint32(q, le); if (v !== 0xffffffff) { t = v; lastT = v; } }
        else if (f.num === 0) { const v = dv.getInt32(q, le); if (v !== 0x7fffffff) lat = v * (180 / 2 ** 31); }
        else if (f.num === 1) { const v = dv.getInt32(q, le); if (v !== 0x7fffffff) lon = v * (180 / 2 ** 31); }
        else if (f.num === 5) { const v = dv.getUint32(q, le); if (v !== 0xffffffff) d = v / 100; }
      }
      q += f.size;
    }
    if (t != null) pts.push({ t: t + FIT_EPOCH, lat, lon, d });
    return q + def.devSize;
  }
  return pts;
}

export async function parseTrack(name, bytes) {
  let n = name.toLowerCase(), u8 = bytes;
  if (n.endsWith('.gz')) { u8 = await gunzip(u8); n = n.slice(0, -3); }
  if (n.endsWith('.gpx')) return parseGPX(txt(u8));
  if (n.endsWith('.tcx')) return parseTCX(txt(u8).trim());
  if (n.endsWith('.fit')) return parseFIT(u8);
  return [];
}

// ---------- obliczenia ----------
const R = 6371008.8, rad = Math.PI / 180;
const hav = (a, b) => { const dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad; const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };

// Dystans i CZAS W RUCHU narastająco (postoje – wolniej niż minV m/s – nie liczą się do czasu, jak „czas ruchu” w Stravie).
// Dziury w zapisie (np. rozładowany telefon: prosta linia do miejsca końca) i skoki GPS – krok dłuższy niż 400 m
// trwający ponad 30 s albo szybszy niż maxV m/s – nie dodają ani dystansu, ani czasu, więc żaden odcinek nie „przeskoczy” przez dziurę.
function cumulative(pts, maxV, minV) {
  const ok = pts.filter((p) => Number.isFinite(p.t)).sort((a, b) => a.t - b.t);
  const useDev = ok.filter((p) => p.d != null).length > ok.length * 0.8;
  const t = [], c = [];
  let acc = 0, mov = 0, prev = null;
  for (const p of ok) {
    if (useDev ? p.d == null : p.lat == null || p.lon == null) continue;
    if (prev) {
      const dt = p.t - prev.t;
      if (dt <= 0) continue;
      const dd = useDev ? Math.max(0, p.d - prev.d) : hav(prev, p), v = dd / dt;
      prev = p;
      if ((dd > 400 && dt > 30) || v > maxV) continue; // dziura w zapisie albo skok GPS – pomijamy
      acc += dd;
      if (v >= minV) mov += dt; // w ruchu
    } else prev = p;
    if (t.length && mov === t[t.length - 1]) { c[c.length - 1] = acc; continue; }
    t.push(mov); c.push(acc);
  }
  return { t, c };
}

// Najszybszy odcinek długości D metrów (z interpolacją na końcu odcinka); null, gdy trening krótszy.
function bestFor(t, c, D) {
  if (!c.length || c[c.length - 1] - c[0] < D * 0.999) return null;
  let best = Infinity, j = 0;
  for (let i = 0; i < c.length; i++) {
    const target = c[i] + D;
    if (j < i) j = i;
    while (j < c.length && c[j] < target) j++;
    if (j >= c.length) break;
    const span = c[j] - c[j - 1], f = span > 0 ? (target - c[j - 1]) / span : 1;
    const te = t[j - 1] + f * (t[j] - t[j - 1]);
    if (te - t[i] < best) best = te - t[i];
  }
  return Number.isFinite(best) ? Math.round(best) : null;
}

// Uproszczenie trasy (Douglas–Peucker) do ok. maxPts punktów i zakodowanie jak w Google Maps
function simplify(pts, maxPts = 160) {
  if (pts.length <= 2) return pts;
  let eps = 0.00003, res = pts;
  const dp = (a, e) => {
    const keep = new Uint8Array(a.length); keep[0] = keep[a.length - 1] = 1;
    const st = [[0, a.length - 1]];
    while (st.length) {
      const [s, en] = st.pop(); let md = 0, mi = -1;
      const A = a[s], B = a[en], dx = B.lon - A.lon, dy = B.lat - A.lat, L2 = dx * dx + dy * dy;
      for (let i = s + 1; i < en; i++) {
        const P = a[i]; let u = L2 ? ((P.lon - A.lon) * dx + (P.lat - A.lat) * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
        const ex = A.lon + u * dx - P.lon, ey = A.lat + u * dy - P.lat, d = ex * ex + ey * ey;
        if (d > md) { md = d; mi = i; }
      }
      if (mi > 0 && md > e * e) { keep[mi] = 1; st.push([s, mi], [mi, en]); }
    }
    return a.filter((_, i) => keep[i]);
  };
  for (let k = 0; k < 12; k++) { res = dp(pts, eps); if (res.length <= maxPts) break; eps *= 1.6; }
  return res;
}
function encodePoly(pts) {
  let out = '', pl = 0, pn = 0;
  const enc = (v) => { v = v < 0 ? ~(v << 1) : v << 1; let s = ''; while (v >= 0x20) { s += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return s + String.fromCharCode(v + 63); };
  for (const p of pts) { const la = Math.round(p.lat * 1e5), lo = Math.round(p.lon * 1e5); out += enc(la - pl) + enc(lo - pn); pl = la; pn = lo; }
  return out;
}
export function decodePoly(s) {
  const pts = []; let i = 0, la = 0, lo = 0;
  const dec = () => { let r = 0, sh = 0, b; do { b = s.charCodeAt(i++) - 63; r |= (b & 0x1f) << sh; sh += 5; } while (b >= 0x20); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < s.length) { la += dec(); lo += dec(); pts.push([la / 1e5, lo / 1e5]); }
  return pts;
}

// Wynik dla jednego treningu: { be, poly } (puste, gdy plik nic nie zawiera)
export function analyze(pts, kind, distancesKm, totalKm) {
  const { t, c } = cumulative(pts, kind === 'run' ? 8 : 25, kind === 'run' ? 1 : 1.5);
  const be = {};
  for (const km of distancesKm) { if (totalKm && km > totalKm * 1.05) continue; const s = bestFor(t, c, km * 1000); if (s) be[String(km)] = s; }
  const geo = pts.filter((p) => p.lat != null && p.lon != null && Math.abs(p.lat) > 0.0001);
  const poly = geo.length > 5 ? encodePoly(simplify(geo)) : '';
  return { be, poly };
}

// Mała mapka trasy jako SVG (bez podkładu mapy – sama linia, start i meta)
export function routeSvg(poly, { w = 320, h = 200, color = 'currentColor', stroke = 3, dots = true } = {}) {
  const p = decodePoly(poly); if (p.length < 2) return '';
  const lat0 = p.reduce((a, x) => a + x[0], 0) / p.length, k = Math.cos(lat0 * rad);
  const xs = p.map((x) => x[1] * k), ys = p.map((x) => -x[0]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const pad = stroke * 2 + (dots ? 4 : 0), sc = Math.min((w - 2 * pad) / (maxX - minX || 1e-9), (h - 2 * pad) / (maxY - minY || 1e-9));
  const ox = (w - (maxX - minX) * sc) / 2, oy = (h - (maxY - minY) * sc) / 2;
  const P = xs.map((x, i) => [((x - minX) * sc + ox).toFixed(1), ((ys[i] - minY) * sc + oy).toFixed(1)]);
  const d = `M${P.map((q) => q.join(',')).join('L')}`;
  return `<svg class="route-svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" aria-hidden="true"><path d="${d}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linejoin="round" stroke-linecap="round"/>${dots ? `<circle cx="${P[0][0]}" cy="${P[0][1]}" r="${stroke + 1.5}" fill="#22c55e" stroke="#fff" stroke-width="1.5"/><circle cx="${P.at(-1)[0]}" cy="${P.at(-1)[1]}" r="${stroke + 1.5}" fill="#ef4444" stroke="#fff" stroke-width="1.5"/>` : ''}</svg>`;
}
