// Import historii geocachingu z Pocket Query "My Finds" (geocaching.com, Premium).
// Przyjmuje plik .zip prosto z geocaching.com albo rozpakowany .gpx.

// Typ z GPX -> klucz w aplikacji
const TYPE_MAP = [
  [/locationless|reverse/i, 'locationless'], [/tradi/i, 'trad'], [/multi/i, 'multi'], [/unknown|mystery|puzzle/i, 'mystery'], [/letter/i, 'letter'], [/wherigo/i, 'wherigo'],
  [/earth/i, 'earth'], [/virtual|webcam/i, 'virtual'], [/event|cito|trash/i, 'event'], [/lab/i, 'lab'],
];
export const typeKey = (s) => (TYPE_MAP.find(([re]) => re.test(s || '')) || [null, 'other'])[1];
const FOUND = /^(found it|attended|webcam photo taken)$/i;

// Minimalny czytnik ZIP (tylko to, co jest w paczkach z geocaching.com: deflate albo bez kompresji).
export async function unzip(buf, want = /\.gpx$/i) {
  const v = new DataView(buf);
  let eocd = -1;
  for (let i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 70000); i--) if (v.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('zip');
  const count = v.getUint16(eocd + 10, true);
  let p = v.getUint32(eocd + 16, true);
  const out = [];
  for (let n = 0; n < count; n++) {
    const method = v.getUint16(p + 10, true), csize = v.getUint32(p + 20, true);
    const nameLen = v.getUint16(p + 28, true), extraLen = v.getUint16(p + 30, true), commLen = v.getUint16(p + 32, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buf, p + 46, nameLen));
    p += 46 + nameLen + extraLen + commLen;
    if (!want.test(name)) continue;
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = new Uint8Array(buf, start, csize);
    let text;
    if (method === 0) text = new TextDecoder().decode(data);
    else if (method === 8) text = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    else continue;
    out.push({ name, text });
  }
  return out;
}

export async function readGpxFiles(fileList) {
  const texts = [];
  for (const f of fileList) {
    if (/\.zip$/i.test(f.name)) texts.push(...(await unzip(await f.arrayBuffer())));
    else texts.push({ name: f.name, text: await f.text() });
  }
  // "-wpts.gpx" to dodatkowe punkty (parkingi itp.), nie skrytki
  return texts.filter((t) => !/-wpts\.gpx$/i.test(t.name));
}

const q = (el, tag) => el.getElementsByTagNameNS('*', tag)[0]?.textContent?.trim() || '';

// Data wpisu z geocaching.com: zapis w UTC (np. „2024-11-30T01:55:16Z”), a serwis liczy dzień wpisu
// według czasu na Pacyfiku (USA) – ten wpis to na stronie 29 listopada. Przeliczamy tak samo.
// Daty bez strefy (np. „2012-06-10T00:00:00”) bierzemy dosłownie.
const PT = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
export function logDate(s) {
  if (!s) return '';
  if (!/T\d\d:\d\d.*(Z|[+-]\d\d:?\d\d)$/.test(s)) return s.slice(0, 10);
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s.slice(0, 10) : PT.format(d);
}
const noneless = (s) => (/^none$/i.test(s) ? '' : s); // „None” = brak województwa w pliku

export function parseFinds(texts) {
  const caches = [];
  const finderCount = {};
  for (const { text } of texts) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('gpx');
    for (const w of doc.getElementsByTagName('wpt')) {
      const gc = q(w, 'name').toUpperCase();
      if (!/^GC[0-9A-Z]+$/.test(gc)) continue;
      const logs = [...w.getElementsByTagNameNS('*', 'log')].map((l) => ({ type: q(l, 'type'), date: logDate(q(l, 'date')), finder: q(l, 'finder') }));
      logs.filter((l) => FOUND.test(l.type)).forEach((l) => { finderCount[l.finder] = (finderCount[l.finder] || 0) + 1; });
      caches.push({
        gc, name: q(w, 'urlname') || q(w, 'name'), type: typeKey(q(w, 'type')), typeRaw: q(w, 'type'),
        d: Number(q(w, 'difficulty')) || null, t: Number(q(w, 'terrain')) || null, size: q(w, 'container'),
        country: q(w, 'country'), state: noneless(q(w, 'state')), owner: q(w, 'placed_by'),
        lat: Number(w.getAttribute('lat')), lon: Number(w.getAttribute('lon')), placed: q(w, 'time').slice(0, 10), logs,
      });
    }
  }
  // Właściciel pliku = najczęstszy autor wpisów "Found it" (My Finds zawiera Twoje logi)
  const me = Object.entries(finderCount).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  let noDate = 0;
  const finds = [];
  const seen = new Set();
  for (const c of caches) {
    if (seen.has(c.gc)) continue;
    seen.add(c.gc);
    const mine = c.logs.filter((l) => FOUND.test(l.type) && (!me || l.finder === me)).sort((a, b) => a.date.localeCompare(b.date))[0];
    if (!mine?.date) { noDate++; continue; }
    const { logs, typeRaw, ...rest } = c;
    finds.push({ ...rest, date: mine.date });
  }
  finds.sort((a, b) => a.date.localeCompare(b.date));
  return { finds, me, noDate };
}

// Dane skrytek bez filtrowania po logach (np. Pocket Query "I own" z Twoimi skrytkami).
// Zwraca też podsumowanie logów z pliku (PQ zawiera tylko kilka ostatnich wpisów).
export function parseCaches(texts) {
  const out = [];
  for (const { text } of texts) {
    const doc = new DOMParser().parseFromString(text, 'application/xml');
    if (doc.querySelector('parsererror')) throw new Error('gpx');
    for (const w of doc.getElementsByTagName('wpt')) {
      const gc = q(w, 'name').toUpperCase();
      if (!/^GC[0-9A-Z]+$/.test(gc)) continue;
      const cache = w.getElementsByTagNameNS('*', 'cache')[0];
      const logs = [...w.getElementsByTagNameNS('*', 'log')].map((l) => ({ type: q(l, 'type'), date: logDate(q(l, 'date')) }));
      const found = logs.filter((l) => FOUND.test(l.type)).map((l) => l.date).sort();
      const maint = logs.filter((l) => /owner maintenance/i.test(l.type)).map((l) => l.date).sort();
      out.push({
        gc, name: q(w, 'urlname') || q(w, 'name'), type: typeKey(q(w, 'type')), d: Number(q(w, 'difficulty')) || null, t: Number(q(w, 'terrain')) || null,
        size: q(w, 'container'), place: [noneless(q(w, 'state')), q(w, 'country')].filter(Boolean).join(', '), lat: Number(w.getAttribute('lat')), lon: Number(w.getAttribute('lon')),
        placed: q(w, 'time').slice(0, 10), status: cache?.getAttribute('archived') === 'True' ? 'archived' : cache?.getAttribute('available') === 'False' ? 'disabled' : 'active',
        lastFound: found[found.length - 1] || null, lastMaint: maint[maint.length - 1] || null,
      });
    }
  }
  return out;
}
