/**
 * Read-only reader for the old binary `.xls` (Excel 97-2003: BIFF8 records in an OLE2 container), just enough to
 * get the cell values of a bank statement: no formulas are evaluated (cached results are used), no styles beyond
 * "is this a date". Built for untrusted files: every sector chain, record walk and table size is capped, and any
 * inconsistency ends in one readable error, never partial rows.
 * Cell text follows xlsx.ts: plain numbers, dates as `YYYY-MM-DD`, errors as ''.
 */
import { MAX_TABLE_CELLS, TableLimitError, tooManyCellsMessage } from './csv';
import { SAVE_AS, StatementFileError } from './statement-file';
import { BUILTIN_DATE_FMTS, excelSerialToDay, formatNumber, isDateFormatCode } from './xlsx';

const fail = (why: string) => new StatementFileError('xls', `${why} ${SAVE_AS}`);
const damaged = () => fail('This Excel file is damaged or incomplete.');
const locked = () => fail('This Excel file is password-protected.');
const old = () => fail('This Excel file is in an old format (before Excel 97).');

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/* ───────────────────────── OLE2 container ───────────────────────── */

const FREE = 0xfffffffa; // this and above: end-of-chain, free, FAT and DIFAT markers

interface DirEntry {
  name: string;
  type: number;
  left: number;
  right: number;
  child: number;
  start: number;
  size: number;
}

/** The `Workbook` stream of an .xls container. */
function workbookStream(file: Uint8Array): Uint8Array {
  if (file.length < 512) throw damaged();
  const dv = viewOf(file);
  const shift = dv.getUint16(30, true);
  const miniShift = dv.getUint16(32, true);
  if ((shift !== 9 && shift !== 12) || miniShift !== 6) throw damaged();
  const size = 1 << shift;
  const total = Math.ceil(file.length / size); // no valid chain is longer than this
  const sector = (n: number): Uint8Array => {
    const at = (n + 1) * size;
    if (at >= file.length) throw damaged();
    return file.subarray(at, at + size); // the last sector may be cut short by some writers
  };

  // FAT sectors: 109 listed in the header, the rest in the DIFAT chain.
  const fatSectors: number[] = [];
  for (let i = 0; i < 109; i++) {
    const s = dv.getUint32(76 + i * 4, true);
    if (s < FREE) fatSectors.push(s);
  }
  let difat = dv.getUint32(68, true);
  for (let guard = 0; difat < FREE; guard++) {
    if (guard > total) throw damaged();
    const s = viewOf(sector(difat));
    if (s.byteLength < size) throw damaged();
    for (let i = 0; i < size - 4; i += 4) {
      const v = s.getUint32(i, true);
      if (v < FREE) fatSectors.push(v);
    }
    if (fatSectors.length > total) throw damaged();
    difat = s.getUint32(size - 4, true);
  }

  const table = (sectors: number[]): Uint32Array => {
    const out = new Uint32Array((sectors.length * size) / 4).fill(0xffffffff);
    sectors.forEach((n, k) => {
      const s = viewOf(sector(n));
      for (let i = 0; i + 4 <= s.byteLength; i += 4) out[(k * size + i) / 4] = s.getUint32(i, true);
    });
    return out;
  };
  const chain = (start: number, links: Uint32Array): number[] => {
    const out: number[] = [];
    for (let s = start; s < FREE; s = links[s]) {
      if (s >= links.length || out.length > links.length) throw damaged(); // out of range, or a loop
      out.push(s);
    }
    return out;
  };
  const join = (parts: Uint8Array[], length: number): Uint8Array => {
    const out = new Uint8Array(length);
    let at = 0;
    for (const p of parts) {
      if (at >= length) break;
      const take = p.subarray(0, length - at);
      out.set(take, at);
      at += take.length;
    }
    if (at < length) throw damaged();
    return out;
  };

  const fat = table(fatSectors);
  const dirSectors = chain(dv.getUint32(48, true), fat).map(sector);
  const dir: DirEntry[] = [];
  for (const s of dirSectors) {
    const d = viewOf(s);
    for (let p = 0; p + 128 <= s.length; p += 128) {
      const len = Math.min(Math.max(d.getUint16(p + 64, true) - 2, 0), 62);
      dir.push({
        name: new TextDecoder('utf-16le').decode(s.subarray(p, p + len)).toLowerCase(),
        type: s[p + 66],
        left: d.getUint32(p + 68, true),
        right: d.getUint32(p + 72, true),
        child: d.getUint32(p + 76, true),
        start: d.getUint32(p + 116, true),
        size: d.getUint32(p + 120, true),
      });
    }
  }
  const root = dir[0];
  if (!root || root.type !== 5) throw damaged();
  // Only the root's own streams: an embedded workbook lives in a sub-storage under the same name.
  const seen = new Set<number>();
  const todo = [root.child];
  const top: DirEntry[] = [];
  while (todo.length) {
    const n = todo.pop()!;
    if (n >= dir.length || seen.has(n)) continue;
    seen.add(n);
    if (dir[n].type === 2) top.push(dir[n]);
    todo.push(dir[n].left, dir[n].right);
  }
  const named = (name: string) => top.find((e) => e.name === name) ?? dir.find((e) => e.type === 2 && e.name === name);
  if (named('encryptedpackage')) throw locked(); // a password-protected .xlsx
  const wb = named('workbook');
  if (!wb) throw named('book') ? old() : fail('This is not an Excel workbook.');
  if (wb.size > file.length) throw damaged();

  if (wb.size >= dv.getUint32(56, true)) {
    return join(chain(wb.start, fat).map(sector), wb.size);
  }
  // Small streams sit in 64-byte pieces inside the root entry's stream.
  const mini = chain(root.start, fat).map(sector);
  const miniFat = table(chain(dv.getUint32(60, true), fat));
  const pieces = chain(wb.start, miniFat).map((n) => {
    const s = mini[Math.floor((n * 64) / size)];
    const at = (n * 64) % size;
    if (!s || at >= s.length) throw damaged();
    return s.subarray(at, at + 64);
  });
  return join(pieces, wb.size);
}

/* ───────────────────────── BIFF8 records ───────────────────────── */

const R = {
  FORMULA: 0x06, EOF: 0x0a, DATEMODE: 0x22, FILEPASS: 0x2f, CONTINUE: 0x3c, BOUNDSHEET: 0x85, MULRK: 0xbd,
  RSTRING: 0xd6, XF: 0xe0, SST: 0xfc, LABELSST: 0xfd, NUMBER: 0x203, LABEL: 0x204, BOOLERR: 0x205, STRING: 0x207,
  RK: 0x27e, FORMAT: 0x41e, BOF: 0x809,
} as const;

/** Reads across a record and its CONTINUE records. Character data repeats its flag byte after each break. */
class Cursor {
  private seg = 0;
  private pos: number;
  private readonly b: Uint8Array;
  private readonly segs: readonly (readonly [number, number])[];
  constructor(b: Uint8Array, segs: readonly (readonly [number, number])[], skip = 0) {
    this.b = b;
    this.segs = segs;
    this.pos = segs[0][0];
    this.skip(skip);
  }
  private settle(): void {
    while (this.pos >= this.segs[this.seg][1]) {
      if (this.seg + 1 >= this.segs.length) throw damaged();
      this.pos = this.segs[++this.seg][0];
    }
  }
  u8(): number {
    this.settle();
    return this.b[this.pos++];
  }
  u16(): number {
    return this.u8() | (this.u8() << 8);
  }
  u32(): number {
    return (this.u16() | (this.u16() << 16)) >>> 0;
  }
  skip(n: number): void {
    while (n > 0) {
      this.settle();
      const step = Math.min(n, this.segs[this.seg][1] - this.pos);
      this.pos += step;
      n -= step;
    }
  }
  /** `cch` characters, `flags` bit 0 set = two bytes each. */
  chars(cch: number, flags: number): string {
    let wide = (flags & 1) !== 0;
    let out = '';
    while (cch > 0) {
      let end = this.segs[this.seg][1];
      if (end - this.pos < (wide ? 2 : 1)) {
        if (this.seg + 1 >= this.segs.length) throw damaged();
        this.pos = this.segs[++this.seg][0];
        end = this.segs[this.seg][1];
        if (this.pos >= end) continue;
        wide = (this.b[this.pos++] & 1) !== 0;
      }
      for (; cch > 0 && end - this.pos >= (wide ? 2 : 1); cch--) {
        out += String.fromCharCode(wide ? this.b[this.pos] | (this.b[this.pos + 1] << 8) : this.b[this.pos]);
        this.pos += wide ? 2 : 1;
      }
    }
    return out;
  }
  /** Unicode string with a 16-bit length; rich-text runs and phonetic data are skipped. */
  text(): string {
    const cch = this.u16();
    const flags = this.u8();
    const runs = flags & 8 ? this.u16() : 0;
    const ext = flags & 4 ? this.u32() : 0;
    const s = this.chars(cch, flags);
    this.skip(runs * 4 + ext);
    return s;
  }
}

interface Rec {
  type: number;
  /** Data of the record itself. */
  at: number;
  len: number;
  segs: [number, number][];
}

/** RK: a number packed in 30 bits, as an integer or the top of a double, optionally times 100. */
export function decodeRk(rk: number): number {
  let n: number;
  if (rk & 2) n = rk >> 2;
  else {
    const dv = new DataView(new ArrayBuffer(8));
    dv.setInt32(0, rk & ~3);
    n = dv.getFloat64(0);
  }
  return rk & 1 ? n / 100 : n;
}

function parseWorkbook(b: Uint8Array): string[][] {
  const dv = viewOf(b);
  let budget = 10_000_000; // records walked over the whole file: overlapping sheets cannot multiply the work
  /** Substream at `start`: calls `on` for each record up to its EOF; nested substreams (charts) are skipped. */
  const walk = (start: number, on: (r: Rec) => void): void => {
    let p = start;
    let depth = 0;
    for (;;) {
      if (p + 4 > b.length || --budget < 0) throw damaged();
      const type = dv.getUint16(p, true);
      const len = dv.getUint16(p + 2, true);
      const at = p + 4;
      p = at + len;
      if (p > b.length) throw damaged();
      if (depth === 0 && type !== R.BOF) throw damaged();
      if (type === R.BOF) {
        if (++depth === 1 && (len < 4 || dv.getUint16(at, true) !== 0x600)) throw old();
        continue;
      }
      if (type === R.EOF) {
        if (--depth === 0) return;
        continue;
      }
      if (depth > 1) continue;
      const segs: [number, number][] = [[at, p]];
      while (p + 4 <= b.length && dv.getUint16(p, true) === R.CONTINUE) {
        const end = p + 4 + dv.getUint16(p + 2, true);
        if (end > b.length || --budget < 0) throw damaged();
        segs.push([p + 4, end]);
        p = end;
      }
      on({ type, at, len, segs });
    }
  };

  let date1904 = false;
  const sst: string[] = [];
  const formats = new Map<number, string>();
  const xfs: number[] = [];
  const sheets: { at: number; hidden: boolean }[] = [];
  walk(0, (r) => {
    switch (r.type) {
      case R.FILEPASS:
        throw locked();
      case R.DATEMODE:
        date1904 = dv.getUint16(r.at, true) === 1;
        break;
      case R.FORMAT:
        formats.set(dv.getUint16(r.at, true), new Cursor(b, r.segs, 2).text());
        break;
      case R.XF:
        xfs.push(dv.getUint16(r.at + 2, true));
        break;
      case R.BOUNDSHEET:
        if (b[r.at + 5] === 0 && sheets.length < 256) sheets.push({ at: dv.getUint32(r.at, true), hidden: (b[r.at + 4] & 3) !== 0 });
        break;
      case R.SST: {
        const c = new Cursor(b, r.segs, 4);
        for (let left = c.u32(); left > 0; left--) sst.push(c.text());
        break;
      }
    }
  });
  const isDate = xfs.map((id) => {
    const code = formats.get(id);
    return code === undefined ? BUILTIN_DATE_FMTS.has(id) : isDateFormatCode(code);
  });

  const readSheet = (start: number): string[][] => {
    const rows = new Map<number, string[]>();
    let cells = 0;
    let awaiting: [number, number] | null = null; // formula whose text result follows in a STRING record
    const put = (row: number, col: number, text: string) => {
      if (col > 255) throw damaged(); // the format stops at column IV
      if (text === '') return;
      let r = rows.get(row);
      if (!r) rows.set(row, (r = []));
      cells += Math.max(0, col + 1 - r.length);
      if (cells > MAX_TABLE_CELLS) throw new TableLimitError(tooManyCellsMessage());
      while (r.length <= col) r.push('');
      r[col] = text;
    };
    const number = (xf: number, n: number) => (isDate[xf] && excelSerialToDay(n, date1904)) || formatNumber(String(n));
    walk(start, (r) => {
      if (r.type === R.STRING) {
        if (awaiting) put(awaiting[0], awaiting[1], new Cursor(b, r.segs).text());
        awaiting = null;
        return;
      }
      const cell = (min: number): [number, number, number] => {
        if (r.len < min) throw damaged();
        return [dv.getUint16(r.at, true), dv.getUint16(r.at + 2, true), dv.getUint16(r.at + 4, true)];
      };
      switch (r.type) {
        case R.LABELSST: {
          const [row, col] = cell(10);
          const s = sst[dv.getUint32(r.at + 6, true)];
          if (s === undefined) throw damaged();
          put(row, col, s);
          break;
        }
        case R.LABEL:
        case R.RSTRING: {
          const [row, col] = cell(9);
          put(row, col, new Cursor(b, r.segs, 6).text());
          break;
        }
        case R.NUMBER: {
          const [row, col, xf] = cell(14);
          put(row, col, number(xf, dv.getFloat64(r.at + 6, true)));
          break;
        }
        case R.RK: {
          const [row, col, xf] = cell(10);
          put(row, col, number(xf, decodeRk(dv.getInt32(r.at + 6, true))));
          break;
        }
        case R.MULRK: {
          const [row, first] = cell(12);
          for (let i = 0; 4 + (i + 1) * 6 <= r.len - 2; i++) {
            const at = r.at + 4 + i * 6;
            put(row, first + i, number(dv.getUint16(at, true), decodeRk(dv.getInt32(at + 2, true))));
          }
          break;
        }
        case R.BOOLERR: {
          const [row, col] = cell(8);
          if (b[r.at + 7] === 0) put(row, col, b[r.at + 6] ? 'TRUE' : 'FALSE');
          break;
        }
        case R.FORMULA: {
          const [row, col, xf] = cell(14);
          awaiting = null;
          if (dv.getUint16(r.at + 12, true) !== 0xffff) put(row, col, number(xf, dv.getFloat64(r.at + 6, true)));
          else if (b[r.at + 6] === 0) awaiting = [row, col];
          else if (b[r.at + 6] === 1) put(row, col, b[r.at + 8] ? 'TRUE' : 'FALSE');
          break;
        }
      }
    });
    return [...rows.entries()].sort((x, y) => x[0] - y[0]).map(([, r]) => r);
  };

  // First sheet with data, visible ones first.
  for (const s of [...sheets.filter((x) => !x.hidden), ...sheets.filter((x) => x.hidden)]) {
    const rows = readSheet(s.at);
    if (rows.length) return rows;
  }
  throw new StatementFileError('unreadable', 'That workbook is empty.');
}

/** Rows of the first sheet with data. Throws `StatementFileError` or `TableLimitError`, nothing else. */
export function readXls(file: Uint8Array): string[][] {
  try {
    return parseWorkbook(file[0] === 0xd0 ? workbookStream(file) : file);
  } catch (err) {
    // e.g. a RangeError from reading past the end of a short record
    throw err instanceof StatementFileError || err instanceof TableLimitError ? err : damaged();
  }
}
