/**
 * "Paste an order": reads the text of a WhatsApp order (or rows copied from a sheet) into lines, and matches each
 * line to the shop's own items. Pure: no storage, no DOM. The dialog (`components/orders/PasteOrderDialog.tsx`) shows
 * the result for review; nothing here adds a line to a bill.
 *
 *  - `parseOrder(text)`   → `{ raw, qty, unit?, rate?, name }` per line. A quantity is looked for in this order: "x 3" /
 *    "qty 3", a counted unit ("2 bags"), a bare number at either end ("2 atta 10kg"), then a weight or volume ("5 kg
 *    sugar"). What is not the quantity stays in the name, so the pack size in "atta 10kg" is never the quantity when
 *    another one exists. Lines that can be read two ways say so (`note: 'unsure'`) and carry the other readings.
 *  - `makeOrderMatcher(items)` → sure / check / none per line. Two items that fit about equally well are never
 *    decided here: the line is "check", has no item, and lists the choices.
 *
 * Hindi: Devanagari words are spelled out in Latin letters (`latin`), so one table of units and everyday words serves
 * "किलो", "kilo" and "kg", and "साबुन" finds "Sabun" or "Soap".
 */
import type { InvoiceItem } from '../types/invoice';
import type { StockItem } from './inventory';
import { num, round2 } from './invoice-calc';
import { codeKey, findByShortCode } from './scan';
import { fold } from './search';
import { typoScore } from './smart-find';
import { unitChoices } from './units';

/** Longest text and most lines read in one go; the rest is reported as cut, never dropped in silence. */
export const MAX_CHARS = 40000;
export const MAX_LINES = 200;
const MAX_PART = 160;

export interface OrderReading {
  qty: number;
  unit?: string;
  name: string;
}
export interface OrderLine extends OrderReading {
  /** The words of the message this line came from. */
  raw: string;
  /** The rate typed in the message (per unit as typed). */
  rate?: number;
  /** `noqty`: no quantity in the text (1 is assumed). `unsure`: the numbers can be read in more than one way. */
  note?: 'noqty' | 'unsure';
  /** Other ways to read the same words, best first. */
  alts?: OrderReading[];
}
export interface ParsedOrder {
  lines: OrderLine[];
  /** Greetings, totals, phone numbers and links that were not read as items. */
  skipped: string[];
  /** The text was longer than what is read in one go. */
  cut: boolean;
}

/* ── Letters and digits ──────────────────────────────────────── */

const CONS = 'k kh g gh n ch chh j jh n t th d dh n t th d dh n n p f b bh m y r r l l l v sh sh s h'.split(' ');
const VOWEL = 'a a i i u u ri l e e e ai o o o au'.split(' ');
const MATRA = 'a i i u u ri ri e e e ai o o o au'.split(' ');

/** Devanagari spelled in Latin letters, the unspoken "a" left out (सरसों → sarson); other text is returned as it is. */
export function latin(text: string): string {
  return text.normalize('NFC').replace(/[\u0900-\u0965\u0970-\u097f]+/g, (word) => {
    /** One entry per letter: its consonant and vowel; `null` is the inherent "a", still to be decided. */
    const s: { c: string; v: string | null }[] = [];
    for (const ch of word) {
      const p = ch.charCodeAt(0);
      const last = s[s.length - 1];
      if (p >= 0x915 && p <= 0x939) s.push({ c: CONS[p - 0x915], v: null });
      else if (p >= 0x905 && p <= 0x914) s.push({ c: '', v: VOWEL[p - 0x905] });
      else if (p >= 0x93e && p <= 0x94c && last) last.v = MATRA[p - 0x93e];
      else if (p === 0x94d && last) last.v = '';
      else if (p === 0x93c && last) last.c = last.c === 'j' ? 'z' : last.c === 'd' || last.c === 'dh' ? 'r' : last.c;
      else if (p === 0x901 || p === 0x902) s.push({ c: 'n', v: '' });
    }
    for (let i = s.length - 1; i >= 0; i--) {
      if (s[i].v !== null) continue;
      const next = s[i + 1];
      s[i].v = i > 0 && (!next || (next.c !== '' && !!next.v && s[i - 1].v !== '')) ? '' : 'a';
    }
    return s.map((x) => x.c + x.v).join('');
  });
}

/** Spelling key: "Cheeni" = "chini", "Aata" = "atta", "Chawal" = "chaval", "Soaps" = "soap". */
function sound(word: string): string {
  let w = fold(latin(word));
  if (/\d/.test(w)) return w;
  w = w.replace(/aa/g, 'a').replace(/ee|ii/g, 'i').replace(/oo|uu/g, 'u').replace(/w/g, 'v').replace(/ph/g, 'f').replace(/z/g, 'j').replace(/ck/g, 'k').replace(/ay$/, 'ai').replace(/(\p{L})\1+/gu, '$1');
  return w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w;
}

/** Any script's digits as 0-9 (१० → 10), one character for one character. */
const asciiDigits = (s: string) => s.replace(/[^\0-\x7f]/g, (ch) => {
  const c = ch.charCodeAt(0);
  if (ch.length === 1 && /\p{Nd}/u.test(ch)) return String(c >= 0xff10 && c <= 0xff19 ? c - 0xff10 : (c & 0xf) >= 6 && c < 0xe00 ? (c & 0xf) - 6 : c & 0xf);
  return ch;
});

/* ── Units ───────────────────────────────────────────────────── */

/** Weight in grams, volume in millilitres, length in millimetres. */
const MEASURE: Record<string, { dim: string; f: number }> = {
  KG: { dim: 'g', f: 1000 }, GM: { dim: 'g', f: 1 }, QTL: { dim: 'g', f: 1e5 }, TON: { dim: 'g', f: 1e6 },
  LTR: { dim: 'ml', f: 1000 }, ML: { dim: 'ml', f: 1 }, MTR: { dim: 'mm', f: 1000 }, FT: { dim: 'ft', f: 1 },
};
/** Units that all mean "one of it". */
const EACH = new Set(['PCS', 'PKT', 'BTL', 'JAR', 'POUCH', 'CAN']);
const UNIT_WORDS: Record<string, string> = {
  KG: 'kg kgs kilo kilos kilogram kilograms kgm', GM: 'g gm gms gram grams grm grms', QTL: 'qtl quintal quintals kvintal', TON: 'ton tons tonne tonnes mt',
  LTR: 'l lt ltr ltrs lit litre litres liter liters litar', ML: 'ml mls', MTR: 'm mtr mtrs meter meters metre metres mitar', FT: 'ft feet foot fut',
  PCS: 'pcs pc piece pieces pis nos no nag nag number unit units', PKT: 'pkt pkts packet packets paket paiket pack packs pk', BTL: 'btl btls bottle bottles botal botl',
  JAR: 'jar jars', POUCH: 'pouch pouches pauch', CAN: 'can cans tin tins', DOZ: 'dozen dozens doz dz dzn darjan darzan', BOX: 'box boxes bx dibba dabba dibbe dabbe',
  BAG: 'bag bags bori boriya bora katta katte sack sacks', CTN: 'carton cartons ctn ctns peti petti', CASE: 'case cases', STRIP: 'strip strips patta patte', SET: 'set sets',
  PAIR: 'pair pairs jodi joda', ROLL: 'roll rolls', BUNDLE: 'bundle bundles bdl bandal', TRAY: 'tray trays', CRATE: 'crate crates', REAM: 'ream reams',
};
const UNIT = new Map(Object.entries(UNIT_WORDS).flatMap(([code, words]) => words.split(' ').map((w) => [w, code] as const)));

/** The unit a word stands for ("kilo", "किलो", "KGS" → "KG"), or undefined. */
export function unitCode(word: string | undefined): string | undefined {
  const w = fold(latin(word ?? '')).replace(/\.+$/, '').trim();
  return UNIT.get(w);
}

/* ── Reading the text ────────────────────────────────────────── */

const words = (s: string) => new Set(s.split(' '));
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, half: 0.5, quarter: 0.25,
  ek: 1, do: 2, teen: 3, tin: 3, char: 4, chaar: 4, panch: 5, paanch: 5, chhah: 6, chhe: 6, saat: 7, sat: 7, aath: 8, ath: 8, nau: 9, das: 10,
  aadha: 0.5, adha: 0.5, aadhi: 0.5, adhi: 0.5, pav: 0.25, paav: 0.25, dedh: 1.5, dhai: 2.5, dhaai: 2.5,
};
/** Words around an item that are not part of it. */
const POLITE = words('please pls plz plzz kindly send sent need needed want give add also and aur of the chahiye chahie chaiye bhejna bhejo bhej bhijwa bhijva dena dedo dena bhai bhaiya bhaiyaa ji sir madam mujhe hame humko hamko i we me us wala wali');
const TAIL_ONLY = words('do de dijiye dijie');
const CHAT = words('hi hii hello hey dear good morning evening afternoon night namaste namaskar thanks thank thankyou you u ok okay order list items item today tomorrow urgent my is are for from home delivery deliver kal aaj subah sham jaldi asap this following below here it shop par pe ghar');
const LABEL = words('qty quantity matra');
const CUR = '(?:\\brs\\.?|\\binr\\b|\\u20b9|\\u0930\\u0941[\\u0900-\\u0963]*\\.?)';
const NUM = '(\\d{1,7}(?:\\.\\d{1,4})?)';
const TAIL = '(?:\\s*/-)?(?:\\s*(?:/|\\bper\\b)\\s*[\\p{L}\\p{M}]+|\\s*\\beach\\b)?';
const RATES = [
  new RegExp(`(?:@|\\b(?:rate|price|bhav)\\b\\s*[:=-]?)\\s*${CUR}?\\s*${NUM}(?:\\s*${CUR})?${TAIL}`, 'iu'),
  new RegExp(`${CUR}\\s*${NUM}${TAIL}`, 'iu'),
  new RegExp(`(?<![\\d.])${NUM}\\s*(?:/-|\\brs\\b\\.?|\\brupees?\\b|\\u20b9|\\u0930\\u0941[\\u0900-\\u0963]*\\.?)${TAIL}`, 'iu'),
];
const AMOUNT = new RegExp(`=\\s*${CUR}?\\s*${NUM}\\s*(?:/-)?\\s*$`, 'iu');

/** "[12/05/26, 10:14 am] Ramesh: " and the Android export's "12/05/26, 10:14 - Ramesh: ". */
const STAMP = /^\[?\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4},?\s+\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:[ap]\.?\s?m\.?)?\s*(?:\]|-)\s*/i;
const SENDER = /^[^:]{1,60}:(?:\s+|$)/;
const NOISE = /https?:\/\/|www\.|end-to-end encrypted|media omitted|message was deleted|image omitted|^(?:grand |sub ?)?total\b|^amount\b|^balance\b|^gst\b|^(?:address|phone|mobile|contact)\b/i;

const isNum = (w: string) => /^(?:\d{1,6}(?:\.\d{1,3})?|\.\d{1,3})$/.test(w) && !/^0\d/.test(w);
const okQty = (n: number) => n > 0 && n <= 99999;

interface Cand {
  at: number;
  len: number;
  qty: number;
  unit?: string;
  /** 1 "x 3" / "qty 3" · 2 counted unit · 3 bare number at an end · 4 weight / volume · 5 a number word at the start. */
  rank: number;
}

/** Spaces out what is typed together and writes fractions as decimals. */
function tidy(raw: string): string {
  return raw
    .replace(/\*([^*\n]+)\*/g, '$1')
    .replace(/[\p{Extended_Pictographic}\u20e3\ufe0f]/gu, (c) => (/\d/.test(c) ? c : ' '))
    .replace(/(\d)?\s?\u00bd/g, (_, d) => ` ${d ?? 0}.5`).replace(/(\d)?\s?\u00bc/g, (_, d) => ` ${d ?? 0}.25`).replace(/(\d)?\s?\u00be/g, (_, d) => ` ${d ?? 0}.75`)
    .replace(/(?<![\d/.])(?:(\d{1,3})\s+)?(1\/2|1\/4|3\/4)(?![\d/])/g, (_, a, f) => ` ${num(a) + (f === '1/2' ? 0.5 : f === '1/4' ? 0.25 : 0.75)} `)
    .replace(/(?<![\d,])\d{1,3}(?:,\d{2,3})*,\d{3}(?![\d,])/g, (n) => n.replace(/,/g, ''))
    .replace(/[\u00d7\u2715\u2716*]/g, ' x ')
    .replace(/[\u2010-\u2015\u2212~|]/g, ' - ').replace(/[()[\]{}"\u201c\u201d_<>\u2192]/g, ' ')
    .replace(/([\p{L}\p{M}]{3,})\s*-\s*(?=\d)/gu, '$1 - ').replace(/([:=])/g, ' $1 ');
}

/** Pulls the rate out of the words: `[text without it, rate]`. "10 rs wala biscuit" keeps its price: it names a pack. */
function takeRate(text: string): [string, number | undefined] {
  for (const re of RATES) {
    const m = re.exec(text);
    if (!m) continue;
    const rest = text.slice(m.index + m[0].length);
    if (/^\s*(?:wal[aei]\b|\u0935\u093e\u0932)/i.test(rest)) continue;
    const rate = num(m[1]);
    return [`${text.slice(0, m.index)} ${rest}`, rate > 0 ? rate : undefined];
  }
  return [text, undefined];
}

function candidates(w: string[]): Cand[] {
  const out: Cand[] = [];
  const last = w.length - 1;
  const sep = (i: number) => w[i] === '-' || w[i] === ':' || w[i] === '=';
  for (let i = 0; i < w.length; i++) {
    const cur = w[i];
    const glued = /^(\d{1,6}(?:\.\d{1,3})?|\.\d{1,3})([\p{L}\p{M}.]+)$/u.exec(cur);
    const next = unitCode(w[i + 1]);
    const push = (len: number, qty: number, unit: string | undefined, rank: number) => {
      if (!okQty(qty)) return;
      out.push({ at: i, len, qty, ...(unit ? { unit } : {}), rank });
      i += len - 1;
    };
    if (glued) {
      const u = unitCode(glued[2]);
      if (u) push(1, num(glued[1]), u, MEASURE[u] ? 4 : 2);
      else if (glued[2].toLowerCase() === 'x') push(1, num(glued[1]), undefined, 1);
    } else if (/^x\d{1,5}$/i.test(cur)) push(1, num(cur.slice(1)), undefined, 1);
    else if (isNum(cur)) {
      const labelled = LABEL.has(fold(latin(w[i - 1] ?? ''))) || (sep(i - 1) && LABEL.has(fold(latin(w[i - 2] ?? ''))));
      if (next) push(2, num(cur), next, labelled ? 1 : MEASURE[next] ? 4 : 2);
      else if (labelled) push(1, num(cur), undefined, 1);
      // A bare number inside the name ("basmati 1121 rice") belongs to the name.
      else if (i === 0 || i === last || sep(i - 1) || sep(i + 1) || /^x$/i.test(w[i - 1] ?? '') || /^x$/i.test(w[i + 1] ?? '')) push(1, num(cur), undefined, 3);
    } else {
      const n = NUMBER_WORDS[fold(latin(cur))];
      if (n && next) push(2, n, next, MEASURE[next] ? 4 : 2);
      else if (n && i === 0 && last > 0 && n !== 0.25) push(1, n, undefined, 5);
    }
  }
  // "1L x 3" is three of a 1 L pack; "5 x 200g" is five of a 200 g pack; "4 x 6" is a size, not a quantity.
  for (let i = 0; i < w.length; i++) {
    if (!/^x$/i.test(w[i])) continue;
    const a = out.find((c) => c.at + c.len === i);
    const b = out.find((c) => c.at === i + 1);
    const drop = (c?: Cand) => c && out.splice(out.indexOf(c), 1);
    const size = (c: Cand) => !!c.unit && !!MEASURE[c.unit];
    if (a && b) {
      if (size(a) && !size(b)) b.rank = 1;
      else if (size(b) && !a.unit) a.rank = 1;
      else if (!a.unit && !b.unit) { drop(a); drop(b); }
      else if (a.unit && !b.unit) drop(b);
    } else if (b) b.rank = 1;
    else if (a && !a.unit) a.rank = 1;
  }
  return out;
}

/** The words left once the quantity is taken out. */
function nameWithout(w: string[], c?: Cand): string {
  const keep = w.map((x, i) => {
    if (c && i >= c.at && i < c.at + c.len) return '';
    if (x === '-' || x === ':' || x === '=') return '';
    if (/^x$/i.test(x) && c && (i === c.at - 1 || i === c.at + c.len)) return '';
    if (LABEL.has(fold(latin(x)))) return '';
    return x;
  }).filter(Boolean);
  const loose = (x: string, tail: boolean) => { const k = fold(latin(x)); return POLITE.has(k) || (tail && TAIL_ONLY.has(k)); };
  while (keep.length > 1 && loose(keep[0], false)) keep.shift();
  while (keep.length > 1 && loose(keep[keep.length - 1], true)) keep.pop();
  if (keep.length === 1 && loose(keep[0], true)) return '';
  return keep.join(' ');
}

interface Draft extends OrderLine { chat?: boolean }

function parsePart(raw: string): Draft {
  let text = asciiDigits(raw).slice(0, MAX_PART);
  text = tidy(text);
  let rate: number | undefined;
  [text, rate] = takeRate(text);
  let amt = rate === undefined ? AMOUNT.exec(text) : null;
  const split = (t: string) => t.replace(/(\d(?:kgs?|gms?|g|ml|ltr|l))x(?=\d)/gi, '$1 x ').replace(/(\d)x(?=\d+(?:\.\d+)?(?:kgs?|gms?|g|ml|ltr|l)\b)/gi, '$1 x ')
    .split(/\s+/).map((x) => x.replace(/^(?:[,;!?'.]+(?!\d))+|[,;!?'.]+$/g, '')).filter(Boolean);
  let w = split(amt ? text.slice(0, amt.index) : text);
  let c = candidates(w);
  if (amt && !c.length) { // "sugar = 5": the "=" was only a separator
    c = candidates(w = split(text));
    amt = null;
  }
  const measured = c.find((x) => x.rank === 4);
  c.sort((a, b) => a.rank - b.rank);
  let unsure = c.length > 1 && c[0].rank === c[1].rank;
  if (measured && c[0].rank === 3 && c[0].qty >= 100) {
    // "1121 basmati 5kg": the big bare number is more likely a grade than a quantity.
    c = [measured, ...c.filter((x) => x !== measured)];
    unsure = true;
  }
  if (c[0]?.rank === 5 || (c[0]?.rank === 3 && c[0].qty >= 1000)) unsure = true; // "do soap"; "rice 1200" may be a price
  const best = c[0];
  const name = nameWithout(w, best);
  if (amt && best && rate === undefined) rate = round2(num(amt[1]) / best.qty) || undefined;
  const alts = c.slice(1, 4).map((x) => ({ qty: x.qty, ...(x.unit ? { unit: x.unit } : {}), name: nameWithout(w, x) })).filter((x) => x.name);
  // Words only ("7 up", "five star"): the whole line may be the name.
  if (best && best.rank >= 3 && !measured && name) alts.push({ qty: 1, name: nameWithout(w) });
  const chat = !best && w.every((x) => { const k = fold(latin(x)); return CHAT.has(k) || POLITE.has(k) || TAIL_ONLY.has(k) || /^[^\p{L}\p{N}]+$/u.test(k); });
  return {
    raw: raw.trim(), qty: best?.qty ?? 1, name,
    ...(best?.unit ? { unit: best.unit } : {}), ...(rate ? { rate } : {}),
    ...(!best ? { note: 'noqty' as const } : unsure ? { note: 'unsure' as const } : {}),
    ...(alts.length ? { alts } : {}), ...(chat ? { chat } : {}),
  };
}

/** Comma, semicolon or "and" separated items on one line. A comma inside a number ("1,200") does not split. */
function parts(line: string): string[] {
  const ascii = asciiDigits(line);
  const out: string[] = [];
  let from = 0;
  for (let i = 0; i < ascii.length; i++) {
    if (!',;\u060c\u3001'.includes(ascii[i])) continue;
    if (ascii[i] === ',' && /\d$/.test(ascii.slice(Math.max(0, i - 1), i)) && /^(?:\d{2},)*\d{3}(?!\d)/.test(ascii.slice(i + 1, i + 14))) continue;
    out.push(line.slice(from, i));
    from = i + 1;
  }
  out.push(line.slice(from));
  return out.flatMap((p) => {
    const bits = p.length > 2000 ? [p] : p.split(/\s+(?:and|aur|&|\+|\u0914\u0930)\s+/i);
    return bits.length > 1 && bits.every((b) => { const d = parsePart(b); return d.name && !d.note; }) ? bits : [p];
  });
}

const HEAD: Record<string, string> = {
  item: 'name', items: 'name', name: 'name', product: 'name', particulars: 'name', description: 'name', 'item name': 'name', 'product name': 'name',
  qty: 'qty', quantity: 'qty', nos: 'qty', unit: 'unit', uom: 'unit', rate: 'rate', price: 'rate', 'unit price': 'rate',
};
const cellNum = (c: string) => {
  const t = asciiDigits(c).replace(new RegExp(CUR, 'giu'), '').replace(/[,\s]|\/-/g, '');
  return /^\d{1,9}(?:\.\d+)?$/.test(t) ? num(t) : NaN;
};

/** A row copied from a sheet: name, qty, rate (or the order of its heading row). The name cell is kept as it is. */
function parseRow(cells: string[], cols: string[] | null): Draft {
  const raw = cells.join(' ').replace(/\s+/g, ' ').trim();
  const nameAt = cols ? cols.indexOf('name') : cells.findIndex((c) => c && Number.isNaN(cellNum(c)));
  const name = (cells[nameAt] ?? '').slice(0, MAX_PART);
  let q = cols ? cols.indexOf('qty') : -1;
  let r = cols ? cols.indexOf('rate') : -1;
  let u = cols ? cols.indexOf('unit') : -1;
  const read = (c: string | undefined): { qty: number; unit?: string } | null => {
    const t = (c ?? '').trim();
    const n = cellNum(t);
    if (!Number.isNaN(n)) return okQty(n) ? { qty: n } : null;
    const w = tidy(asciiDigits(t)).split(/\s+/).filter(Boolean);
    const d = candidates(w)[0];
    return d && d.len === w.length ? { qty: d.qty, unit: d.unit } : null;
  };
  if (!cols) {
    const after = cells.map((_, i) => i).filter((i) => i > nameAt && cells[i]);
    const nums = after.filter((i) => read(cells[i]));
    q = nums[0] ?? cells.findIndex((c, i) => i < nameAt && !!read(c));
    r = nums.length ? after.find((i) => i > q && !Number.isNaN(cellNum(cells[i]))) ?? -1 : -1;
    u = after.find((i) => unitCode(cells[i])) ?? -1;
  }
  const qty = read(cells[q]);
  if (!qty) return { ...parsePart(name), raw };
  const unit = qty.unit ?? unitCode(cells[u]);
  const rate = cellNum(cells[r] ?? '');
  return { raw, qty: qty.qty, name, ...(unit ? { unit } : {}), ...(rate > 0 ? { rate } : {}) };
}

/** Reads a pasted order. Never throws; anything that is not an item is listed in `skipped`. */
export function parseOrder(input: string): ParsedOrder {
  const all = String(input ?? '');
  const text = all.slice(0, MAX_CHARS).replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]|(?![\t\n\r])\p{Cc}/gu, '').replace(/[\u00a0\u2000-\u200a\u202f\u3000]/g, ' ');
  const lines: Draft[] = [];
  const skipped: string[] = [];
  let cut = all.length > MAX_CHARS;
  let cols: string[] | null = null;
  let expect = 1; // the next number of a numbered list
  const rows = text.split(/\r\n|\r|\n/);
  // "1 sugar 5 kg / 2 atta 3 pkt / 3 soap 10": a list numbered without dots, when every line also has a quantity.
  const bare = rows.map((l) => /^\s*(\d{1,3})\s+(?=\S)(.*)$/.exec(asciiDigits(l))).filter((m) => !!m);
  const plainList = bare.length >= 3 && bare.length === rows.filter((l) => l.trim()).length && bare.every((m, i) => Number(m![1]) === i + 1 && !unitCode(m![2].split(/\s/)[0]) && candidates(tidy(m![2]).split(/\s+/).filter(Boolean)).length > 0);

  for (const full of rows) {
    if (lines.length >= MAX_LINES) { cut ||= !!full.trim(); continue; }
    let row = full;
    const stamp = STAMP.exec(asciiDigits(row));
    if (stamp) {
      row = row.slice(stamp[0].length);
      const who = SENDER.exec(row);
      if (!who) { if (row.trim()) skipped.push(row.trim()); continue; } // "Messages are end-to-end encrypted"
      row = row.slice(who[0].length);
    }
    if (!row.trim()) { cols = null; continue; }
    if (NOISE.test(row.trim()) || /^[+\d][\d\s().-]{8,}$/.test(asciiDigits(row).trim())) { skipped.push(row.trim().slice(0, 80)); continue; }
    if (row.includes('\t')) {
      const cells = row.split('\t').map((c) => c.trim());
      const head = cells.map((c) => HEAD[c.toLowerCase().replace(/[.:]/g, '').trim()] ?? '');
      if (head.includes('name') && (head.includes('qty') || head.includes('rate'))) { cols = head; continue; }
      if (cells.filter(Boolean).length > 1) {
        // A serial number in front of the name is not a quantity when one follows it.
        if (!cols && Number(asciiDigits(cells[0])) === expect && cells.slice(2).some((c) => !Number.isNaN(cellNum(c)))) { cells.shift(); expect++; }
        const d = parseRow(cells, cols);
        if (d.name) lines.push(d);
        else skipped.push(d.raw);
        continue;
      }
      row = cells.join(' ');
    }
    let line = row.trim().replace(/^(?:[-\u2010-\u2015*\u2022\u00b7\u25aa\u25ab\u25cf\u25cb\u25e6\u2023\u2043\u27a4\u25ba\u2713\u2714\u2705>]+\s*)(?!$)/, (b) => (/^\*\S/.test(row.trim()) && /^\*[^*]+\*/.test(row.trim()) ? b : ''));
    const n = /^[([]?(\d{1,3})(?:\ufe0f?\u20e3|[.)\]](?!\d))\s*(?=\S)/.exec(asciiDigits(line)) ?? (plainList ? /^(\d{1,3})\s+/.exec(asciiDigits(line)) : null);
    const dash = n ? null : /^(\d{1,3})\s*[-:]\s+(?=\S)/.exec(asciiDigits(line));
    if (n) { line = line.slice(n[0].length); expect = Number(n[1]) + 1; }
    else if (dash && Number(dash[1]) === expect && !parsePart(line.slice(dash[0].length)).note) { line = line.slice(dash[0].length); expect++; }
    for (const p of parts(line)) {
      if (!p.trim()) continue;
      if (lines.length >= MAX_LINES) { cut = true; break; }
      const d = parsePart(p);
      const prev = lines[lines.length - 1];
      if (d.chat || !/[\p{L}\p{N}]/u.test(p)) skipped.push(d.raw);
      else if (!d.name && !d.note && prev?.note === 'noqty') {
        // "Sugar" and then "5 kg" on its own: one item.
        delete prev.note;
        Object.assign(prev, { qty: d.qty, raw: `${prev.raw} ${d.raw}`, ...(d.unit ? { unit: d.unit } : {}), ...(d.rate ? { rate: d.rate } : {}) });
      } else if (!d.name) skipped.push(d.raw);
      else lines.push(d);
    }
  }
  return { lines, skipped: skipped.filter(Boolean), cut };
}

/* ── Matching ────────────────────────────────────────────────── */

export type OrderState = 'sure' | 'check' | 'none';
/** Why a line needs a look: several items fit, the name only nearly fits, no quantity, two readings, another unit, a pack size. */
export type OrderReason = 'choose' | 'name' | 'noqty' | 'unsure' | 'unit' | 'pack';

export interface ResolvedQty {
  /** Quantity in the item's own unit. */
  qty: number;
  /** The typed rate, per the item's own unit. */
  rate?: number;
  reason?: 'unit' | 'pack';
}
export interface OrderMatch extends ResolvedQty {
  line: OrderLine;
  state: OrderState;
  /** Set only when one item stands out. */
  item?: InvoiceItem;
  /** The items that fit about equally well (state "check"), best first. */
  choices: InvoiceItem[];
  reasons: OrderReason[];
}

/** Everyday words that mean the same thing; the first one stands for the group. */
const SAME = `soap sabun saban|sugar chini shakar|rice chaval|salt namak|oil tel|milk dudh|tea chai|turmeric haldi|chilli mirch mirchi|coriander dhaniya dhania
|cumin jira|potato alu|onion pyaj kanda|tomato tamatar|garlic lahsun|ginger adrak|egg anda ande|curd dahi|butter makhan|jaggery gud gur|mustard sarson sarso
|groundnut mungfali peanut|semolina suji rava|biscuit biskut|wheat gehu gehun|broom jhadu|matchbox machis|gram chana|paper kagaz`;
const CANON = new Map(SAME.replace(/\n/g, '').split('|').flatMap((g) => { const w = g.split(' ').map(sound); return w.map((x) => [x, w[0]] as const); }));
const FILLER = words('of the and with ka ki ke for');

interface Tokens { text: string[]; sizes: { dim: string; v: number }[] }

/** Words and pack sizes of a name: "Atta 10 kg" → atta + 10000 g. */
function tokenize(name: string): Tokens {
  const sizes: Tokens['sizes'] = [];
  const s = fold(latin(asciiDigits(name))).replace(/(\d+(?:\.\d+)?)\s*([a-z]+)\b/g, (m, n, u) => {
    const x = MEASURE[unitCode(u) ?? ''];
    if (!x) return m;
    sizes.push({ dim: x.dim, v: round2(Number(n) * x.f) });
    return ' ';
  });
  const text = [...new Set(s.split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w)).map((w) => { const k = sound(w); return CANON.get(k) ?? k; }))];
  return { text, sizes };
}

/** The line's quantity in the item's own unit; `reason` when the units do not simply agree. */
export function resolveQty(line: OrderReading & { rate?: number }, item: Pick<InvoiceItem, 'name' | 'unit'>, stock?: Pick<StockItem, 'unit' | 'alt_units'>): ResolvedQty {
  const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
  const rate = line.rate;
  const done = (qty: number, reason?: ResolvedQty['reason'], per = 1): ResolvedQty => ({
    // The rate keeps four decimals, so 60 pieces of a ₹1,000 box of 30 still come to ₹2,000.
    qty: r3(qty), ...(rate ? { rate: per === 1 ? rate : Math.round((rate / per) * 1e4) / 1e4 } : {}), ...(reason ? { reason } : {}),
  });
  const base = unitCode(item.unit) ?? 'PCS';
  const bm = MEASURE[base];
  const sizes = tokenize(item.name).sizes;
  if (!line.unit) {
    // "2 atta 10kg" against loose atta sold by the kg: 20 kg.
    const typed = bm && !sizes.length ? tokenize(line.name).sizes.find((s) => s.dim === bm.dim) : undefined;
    return typed ? done((line.qty * typed.v) / bm.f, 'pack') : done(line.qty);
  }
  if (line.unit === base) return done(line.qty);
  const alt = stock ? unitChoices(stock).slice(1).find((a) => unitCode(a.unit) === line.unit) : undefined;
  if (alt && unitCode(stock!.unit) === unitCode(item.unit)) return done(line.qty * alt.factor, undefined, alt.factor);
  const lm = MEASURE[line.unit];
  if (lm && bm && lm.dim === bm.dim) return done((line.qty * lm.f) / bm.f);
  if (line.unit === 'DOZ' && EACH.has(base)) return done(line.qty * 12, undefined, 12);
  if (EACH.has(line.unit) && EACH.has(base)) return done(line.qty);
  const pack = lm && !bm ? sizes.find((s) => s.dim === lm.dim) : undefined;
  if (pack) {
    const packs = (line.qty * lm.f) / pack.v;
    if (packs >= 1 && Math.abs(packs - Math.round(packs)) < 1e-6) return done(Math.round(packs), 'pack');
  }
  return done(line.qty, 'unit');
}

/** A free-text line in units a bill uses: 500 g → 0.5 KG, 2 dozen → 24 pieces. */
export function freeLine(line: OrderReading & { rate?: number }): { name: string; qty: number; unit?: string; rate?: number } {
  const unit = line.unit === 'GM' ? 'KG' : line.unit === 'ML' ? 'LTR' : line.unit === 'DOZ' ? 'PCS' : line.unit;
  const q = unit ? resolveQty(line, { name: '', unit }) : { qty: line.qty, ...(line.rate ? { rate: line.rate } : {}) };
  return { name: line.name, ...q, ...(unit ? { unit } : {}) };
}

interface Hit { i: number; score: number; strong: boolean; full: boolean; cover: number; packOf: boolean }

/** Reads the items once; the returned function matches one line at a time. */
export function makeOrderMatcher(items: readonly InvoiceItem[], stock: readonly StockItem[] = []): (line: OrderLine) => OrderMatch {
  const rows = items.map((i) => tokenize(i.name ?? ''));
  const where = new Map<string, number[]>();
  rows.forEach((r, i) => { for (const t of r.text) { const at = where.get(t); if (at) at.push(i); else where.set(t, [i]); } });
  const vocab = [...where.keys()];
  const byStock = new Map(stock.map((s) => [s.name.trim().toLowerCase(), s]));
  const codes = new Map<string, InvoiceItem>();
  for (const i of items) for (const c of [i.barcode, i.sku]) if (c && !codes.has(codeKey(c))) codes.set(codeKey(c), i);

  /** Item words close to a typed word, with how close (1 = the same). */
  const near = new Map<string, [string, number][]>();
  const closeTo = (q: string) => {
    let list = near.get(q);
    if (list) return list;
    list = [];
    const digits = /\d/.test(q);
    for (const v of vocab) {
      if (v === q) list.push([v, 1]);
      else if (digits || /\d/.test(v)) continue;
      else if (q.length >= 3 && v.startsWith(q)) list.push([v, 0.85]);
      else if (v.length >= 4 && q.startsWith(v)) list.push([v, 0.75]);
      else if (Math.abs(v.length - q.length) <= 2) { const t = typoScore(q, v); if (t) list.push([v, t / 45]); }
    }
    near.set(q, list);
    return list;
  };

  const rank = (r: OrderReading): Hit[] => {
    const q = tokenize(r.name);
    for (let i = 0; i + 1 < q.text.length; i++) { // "sun flower" → "sunflower"
      const j = q.text[i] + q.text[i + 1];
      if (where.has(j) && !(where.has(q.text[i]) && where.has(q.text[i + 1]))) q.text.splice(i, 2, j);
    }
    if (!q.text.length) return [];
    const got = new Map<number, { sum: number; all: number }>();
    q.text.forEach((t) => {
      const best = new Map<number, number>();
      for (const [v, c] of closeTo(t)) for (const i of where.get(v)!) if (c > (best.get(i) ?? 0)) best.set(i, c);
      for (const [i, c] of best) { const g = got.get(i) ?? { sum: 0, all: 0 }; g.sum += c; if (c === 1) g.all++; got.set(i, g); }
    });
    const m = MEASURE[r.unit ?? ''];
    const hits: Hit[] = [];
    for (const [i, g] of got) {
      const row = rows[i];
      let cover = g.sum / q.text.length;
      let sizeOk = true;
      let clash = false;
      for (const s of q.sizes) {
        if (row.sizes.some((x) => x.dim === s.dim && x.v === s.v)) continue;
        sizeOk = false;
        if (row.sizes.some((x) => x.dim === s.dim)) clash = true;
      }
      if (clash) cover *= 0.8;
      const mine = Math.min(1, g.all / row.text.length);
      const strong = g.all === q.text.length && !clash;
      hits.push({
        i, cover, strong, score: cover * 0.85 + mine * 0.15 - (sizeOk ? 0 : 0.02),
        full: strong && sizeOk && mine === 1 && row.sizes.length === q.sizes.length,
        packOf: !!m && row.sizes.some((x) => x.dim === m.dim && x.v === round2(r.qty * m.f)),
      });
    }
    return hits.sort((a, b) => b.score - a.score || Number(b.packOf) - Number(a.packOf) || a.i - b.i);
  };

  const stockOf = (i: InvoiceItem) => byStock.get(i.name.trim().toLowerCase());

  return (line) => {
    const settle = (item: InvoiceItem, use: OrderLine, reasons: OrderReason[]): OrderMatch => {
      const q = resolveQty(use, item, stockOf(item));
      if (q.reason) reasons.push(q.reason);
      return { line: use, ...q, item, choices: [], reasons, state: reasons.length ? 'check' : 'sure' };
    };
    const noted: OrderReason[] = line.note ? [line.note] : [];
    const code = codes.get(codeKey(line.name)) ?? findByShortCode(line.name, items);
    if (code) return settle(code, line, noted);

    let use = line;
    let hits = rank(line);
    let reread = false;
    if (line.alts && !hits[0]?.strong) {
      for (const a of line.alts) {
        const h = rank(a);
        if (h[0] && h[0].score > (hits[0]?.score ?? 0) + 0.05) {
          use = { raw: line.raw, qty: a.qty, name: a.name, ...(a.unit ? { unit: a.unit } : {}), ...(line.rate ? { rate: line.rate } : {}), note: 'unsure' };
          hits = h;
          reread = true;
        }
      }
    }
    const top = hits[0];
    const reasons: OrderReason[] = reread ? ['unsure'] : noted;
    if (!top || top.cover < 0.55) return { line, qty: line.qty, ...(line.rate ? { rate: line.rate } : {}), state: 'none', choices: [], reasons: noted };
    const full = hits.filter((h) => h.full);
    const alone = full.length === 1 && !hits.some((h) => h.strong && h.packOf && h !== full[0]);
    const rivals = alone ? [] : hits.filter((h) => h !== top && (h.score >= top.score - 0.1 || (top.strong && h.strong)));
    if (rivals.length) return { line: use, qty: use.qty, ...(use.rate ? { rate: use.rate } : {}), state: 'check', choices: [top, ...rivals].slice(0, 6).map((h) => items[h.i]), reasons: ['choose', ...reasons] };
    const pick = alone ? full[0] : top;
    const words = rows[pick.i].text.length;
    const typed = tokenize(use.name);
    const fits = pick.strong && typed.text.length / words >= 0.5 && (!typed.sizes.length || rows[pick.i].sizes.length > 0 || !!MEASURE[unitCode(items[pick.i].unit) ?? '']);
    return settle(items[pick.i], use, fits ? reasons : ['name', ...reasons]);
  };
}

/** Everything that can be sold: the catalogue, then stock items it does not have (as the counter does). */
export function orderSources(catalog: readonly InvoiceItem[], stock: readonly StockItem[]): InvoiceItem[] {
  const names = new Set(catalog.map((i) => i.name.trim().toLowerCase()));
  return [...catalog, ...stock.filter((s) => !names.has(s.name.trim().toLowerCase())).map((s) => ({
    id: s.id, name: s.name, type: 'Product', hsn: s.hsn ?? '', unit: s.unit || 'NOS', quantity: 1, rate: num(s.sale_rate),
    ...(typeof s.tax_rate === 'number' ? { tax_rate: s.tax_rate } : {}), amount: 0, barcode: s.barcode, sku: s.sku,
  }))];
}

/** One confirmed line, as the dialog hands it to the editor or the counter. */
export interface OrderPick {
  /** The picked item; absent for a free-text line (editor only). */
  item?: InvoiceItem;
  name: string;
  qty: number;
  /** Unit of a free-text line. */
  unit?: string;
  /** Set only when the user keeps the rate typed in the message. */
  rate?: number;
}
