// Eksport wszystkich nawyków w formacie Loop Habit Tracker (jak jego eksport CSV): ZIP z Habits.csv i Checkmarks.csv.
// Checkmarks.csv: Date + kolumna na nawyk, od najnowszego dnia; YES_MANUAL / NO / UNKNOWN (przed pierwszym wpisem),
// nawyki liczbowe jako wartość × 1000 (jak w Loop). Ten plik da się z powrotem wczytać w Ustawieniach → Import nawyków.
import * as M from './model.js';
import { today, addDays } from './util.js';

const q = (s) => (/[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s));
const numeric = (h) => h.type !== 'check';

function cell(h, d, idx, start) {
  if (!start || d < start) return 'UNKNOWN';
  const v = M.habitValue(h, d, idx);
  if (v === null || v === undefined || v === '' || v === false) return numeric(h) ? '0' : 'NO';
  if (v === true) return 'YES_MANUAL'; // odhaczone bez liczby
  if (!numeric(h)) return 'YES_MANUAL';
  return String(Math.round(Number(v) * 1000));
}

export function loopCsv() {
  const idx = M.buildIndex(), habits = M.activeHabits(), t = today();
  const starts = habits.map((h) => M.habitStart(h, idx));
  const first = starts.filter(Boolean).sort()[0] || t;
  const lines = [`Date,${habits.map((h) => q(h.name)).join(',')},`];
  for (let d = t; d >= first; d = addDays(d, -1)) lines.push(`${d},${habits.map((h, i) => cell(h, d, idx, starts[i])).join(',')},`);
  const hab = ['Position,Name,Question,Description,NumRepetitions,Interval,Color'].concat(habits.map((h, i) =>
    [String(i + 1).padStart(3, '0'), q(h.name), '', q(h.unit ? `${h.type === 'limit' ? 'limit' : 'goal'}: ${h.goal || ''} ${h.unit}` : ''), h.perWeek || 1, h.perWeek ? 7 : 1, h.color || ''].join(',')));
  return { checkmarks: lines.join('\n') + '\n', habits: hab.join('\n') + '\n' };
}

// Minimalny ZIP (bez kompresji) – wystarczy dla dwóch plików tekstowych
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {
  const enc = new TextEncoder(), parts = [], central = [];
  let off = 0;
  for (const [name, text] of files) {
    const n = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, n.length, true);
    parts.push(new Uint8Array(h.buffer), n, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    central.push(new Uint8Array(c.buffer), n);
    off += 30 + n.length + data.length;
  }
  const size = central.reduce((s, p) => s + p.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...central, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

export function exportAllHabits() {
  const { checkmarks, habits } = loopCsv();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(zip([['Habits.csv', habits], ['Checkmarks.csv', checkmarks]]));
  a.download = `Loop-Habits-day-by-day-${today()}.zip`;
  document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
