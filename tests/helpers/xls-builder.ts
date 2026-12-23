/** Tiny .xls writer for tests: BIFF8 records and the OLE2 container around them. */

export const bytes = (...parts: (Uint8Array | number[])[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
export const u16 = (n: number) => [n & 255, (n >> 8) & 255];
export const u32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
export const f64 = (n: number) => [...new Uint8Array(new Float64Array([n]).buffer)];
export const rec = (type: number, ...data: (Uint8Array | number[])[]) => {
  const d = bytes(...data);
  return bytes(u16(type), u16(d.length), d);
};
const isWide = (s: string) => [...s].some((c) => c.charCodeAt(0) > 255);
const chars = (s: string, wide: boolean) => [...Array(s.length).keys()].flatMap((i) => (wide ? u16(s.charCodeAt(i)) : [s.charCodeAt(i)]));
export const xlStr = (s: string) => [...u16(s.length), isWide(s) ? 1 : 0, ...chars(s, isWide(s))];

/** SST record cut into CONTINUE records of at most `max` bytes, inside strings when needed. */
export function sst(strings: { text: string; runs?: number; ext?: number }[], max = 8224): Uint8Array {
  const recs: number[][] = [[...u32(strings.length), ...u32(strings.length)]];
  const cur = () => recs[recs.length - 1];
  for (const s of strings) {
    const wide = isWide(s.text);
    const flags = (wide ? 1 : 0) | (s.runs ? 8 : 0) | (s.ext ? 4 : 0);
    const head = [...u16(s.text.length), flags, ...(s.runs ? u16(s.runs) : []), ...(s.ext ? u32(s.ext) : [])];
    if (cur().length + head.length > max) recs.push([]);
    cur().push(...head);
    for (const ch of s.text) {
      const b = chars(ch, wide);
      if (cur().length + b.length > max) recs.push([wide ? 1 : 0]);
      cur().push(...b);
    }
    for (let i = 0; i < (s.runs ?? 0) * 4 + (s.ext ?? 0); i++) {
      if (cur().length + 1 > max) recs.push([]);
      cur().push(0xee);
    }
  }
  return bytes(...recs.map((r, i) => rec(i ? 0x3c : 0xfc, r)));
}

export const bof = (kind: number, version = 0x600) => rec(0x809, u16(version), u16(kind), u32(0), u32(0), u32(0));
export const eof = rec(0x0a);
export const pos = (row: number, col: number, xf = 0) => [...u16(row), ...u16(col), ...u16(xf)];
export const cell = {
  sst: (r: number, c: number, i: number) => rec(0xfd, pos(r, c), u32(i)),
  label: (r: number, c: number, s: string) => rec(0x204, pos(r, c), xlStr(s)),
  number: (r: number, c: number, n: number, xf = 0) => rec(0x203, pos(r, c, xf), f64(n)),
  rk: (r: number, c: number, rk: number, xf = 0) => rec(0x27e, pos(r, c, xf), u32(rk)),
  mulrk: (r: number, c: number, rks: number[], xf = 0) =>
    rec(0xbd, u16(r), u16(c), rks.flatMap((k) => [...u16(xf), ...u32(k)]), u16(c + rks.length - 1)),
  formula: (r: number, c: number, value: number[], xf = 0) => rec(0x06, pos(r, c, xf), value, u16(0), u32(0), u16(0)),
  string: (s: string) => rec(0x207, xlStr(s)),
};
/** RK encodings. */
export const rkInt = (n: number, cents = false) => ((n << 2) | 2 | (cents ? 1 : 0)) >>> 0;
export const rkFloat = (n: number, cents = false) => {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, n);
  return ((dv.getInt32(0) & ~3) | (cents ? 1 : 0)) >>> 0;
};

export interface SheetDef {
  cells: Uint8Array[];
  hidden?: boolean;
}
/** Workbook stream. `xfs` lists the number-format id of each XF. */
export function workbook(sheets: SheetDef[], opts: { globals?: Uint8Array[]; xfs?: number[]; formats?: [number, string][] } = {}): Uint8Array {
  const pre = [
    bof(5),
    ...(opts.formats ?? []).map(([id, code]) => rec(0x41e, u16(id), xlStr(code))),
    ...(opts.xfs ?? [0]).map((id) => rec(0xe0, u16(0), u16(id), new Array(16).fill(0))),
  ];
  const post = [...(opts.globals ?? []), eof];
  const bodies = sheets.map((s) => bytes(bof(0x10), ...s.cells, eof));
  const names = sheets.map((_, i) => `S${i + 1}`);
  const bsSize = names.reduce((n, x) => n + 4 + 8 + x.length, 0);
  let at = bytes(...pre).length + bsSize + bytes(...post).length;
  const bound = sheets.map((s, i) => {
    const r = rec(0x85, u32(at), [s.hidden ? 1 : 0, 0, names[i].length, 0], chars(names[i], false));
    at += bodies[i].length;
    return r;
  });
  return bytes(...pre, ...bound, ...post, ...bodies);
}

const END = 0xfffffffe;
const FREE = 0xffffffff;

/** OLE2 container with one stream (in the mini stream when under 4096 bytes). */
export function cfb(stream: Uint8Array, name = 'Workbook', shift: 9 | 12 = 9): Uint8Array {
  const size = 1 << shift;
  const mini = stream.length < 4096;
  const sectorsOf = (n: number) => Math.ceil(n / size);
  const fat: number[] = [];
  const body: Uint8Array[] = [];
  const add = (data: Uint8Array): number => {
    const n = sectorsOf(data.length);
    const start = fat.length;
    for (let i = 0; i < n; i++) fat.push(i === n - 1 ? END : start + i + 1);
    body.push(bytes(data, new Uint8Array(n * size - data.length)));
    return n ? start : END;
  };
  const start = add(stream);
  let miniFat = END;
  if (mini) {
    const n = Math.ceil(stream.length / 64);
    miniFat = add(bytes(Array.from({ length: n }, (_, i) => u32(i === n - 1 ? END : i + 1)).flat(), new Array((size - ((n * 4) % size)) % size).fill(255)));
  }
  const entry = (nm: string, type: number, child: number, st: number, len: number) => {
    const e = new Uint8Array(128);
    const w = chars(nm, true);
    e.set(w);
    e.set(u16(w.length + 2), 64);
    e[66] = type;
    e.set([...u32(FREE), ...u32(FREE), ...u32(child)], 68);
    e.set([...u32(st), ...u32(len)], 116);
    return e;
  };
  const dir = add(bytes(entry('Root Entry', 5, 1, mini ? start : END, mini ? stream.length : 0), entry(name, 2, FREE, mini ? 0 : start, stream.length)));
  // FAT and DIFAT sectors go last and must describe themselves.
  const perFat = size / 4;
  let nFat = 1;
  let nDifat = 0;
  for (;;) {
    nDifat = nFat > 109 ? Math.ceil((nFat - 109) / (perFat - 1)) : 0;
    const need = Math.ceil((fat.length + nFat + nDifat) / perFat);
    if (need <= nFat) break;
    nFat = need;
  }
  const fatStart = fat.length;
  const difStart = fatStart + nFat;
  for (let i = 0; i < nFat; i++) fat.push(0xfffffffd);
  for (let i = 0; i < nDifat; i++) fat.push(0xfffffffc);
  while (fat.length % perFat) fat.push(FREE);
  const ids = Array.from({ length: nFat }, (_, i) => fatStart + i);
  const dif = Array.from({ length: nDifat }, (_, k) => {
    const part = ids.slice(109 + k * (perFat - 1), 109 + (k + 1) * (perFat - 1));
    while (part.length < perFat - 1) part.push(FREE);
    return [...part, k === nDifat - 1 ? END : difStart + k + 1].flatMap(u32);
  });
  const head = new Uint8Array(size);
  head.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  head.set([...u16(0x3e), ...u16(shift === 9 ? 3 : 4), 0xfe, 0xff, ...u16(shift), ...u16(6)], 24);
  head.set([...u32(nFat), ...u32(dir), ...u32(0), ...u32(4096), ...u32(miniFat), ...u32(mini ? 1 : 0), ...u32(nDifat ? difStart : END), ...u32(nDifat)], 44);
  head.set(Array.from({ length: 109 }, (_, i) => u32(ids[i] ?? FREE)).flat(), 76);
  return bytes(head, ...body, new Uint8Array(new Uint32Array(fat).buffer), ...dif);
}
