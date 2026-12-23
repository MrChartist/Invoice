/**
 * Text formats Indian banks hand out besides CSV: an HTML table or SpreadsheetML XML named `.xls`, OFX (SGML and
 * XML) and QIF. Each reader returns rows of strings for the CSV-based importers. Every scan moves forward only,
 * so malformed input cannot loop. The content is untrusted: it is never put in the DOM.
 */
import { MAX_TABLE_CELLS, MAX_TABLE_COLUMNS, TableLimitError, tooManyCellsMessage, tooWideMessage } from './csv';
import { StatementFileError } from './statement-file';
import { decodeEntities, formatNumber, scanXml } from './xlsx';

const pad2 = (n: number) => String(n).padStart(2, '0');
const squash = (s: string) => s.replace(/[\s\u00a0]+/g, ' ').trim();
const MANY = 'This file holds more than one bank account. Download one account at a time.';

/** Collects non-blank rows (trailing blanks trimmed) under the shared table caps. */
function collector() {
  const rows: string[][] = [];
  let cells = 0;
  return {
    rows,
    push(row: string[]) {
      let w = row.length;
      while (w > 0 && !row[w - 1]) w--;
      if (w === 0) return;
      if (w > MAX_TABLE_COLUMNS) throw new TableLimitError(tooWideMessage(w));
      cells += w;
      if (cells > MAX_TABLE_CELLS) throw new TableLimitError(tooManyCellsMessage());
      rows.push(Array.from({ length: w }, (_, i) => row[i] ?? ''));
    },
  };
}

/* ───────────────────────── HTML ───────────────────────── */

interface OpenTable {
  row: string[] | null;
  /** Column covered by a rowspan → last row (1-based) it covers. */
  spans: Map<number, number>;
  /** Text of the open cell, or null between cells. */
  cell: string | null;
  col: number;
  /** Rows opened so far. */
  at: number;
}

const attrNumber = (tag: string, name: string): number => {
  const m = new RegExp(`\\s${name}\\s*=\\s*["']?\\s*(\\d{1,6})`, 'i').exec(tag);
  return m ? Math.min(Math.max(+m[1], 1), MAX_TABLE_COLUMNS) : 1;
};

/** Index of the `>` ending the tag at `lt`; a `>` inside a quoted attribute value does not count. */
function tagEnd(html: string, lt: number): number {
  for (let i = lt + 1; i < html.length; i++) {
    const c = html[i];
    if (c === '>') return i;
    if ((c === '"' || c === "'") && /=\s*$/.test(html.slice(Math.max(lt, i - 4), i))) {
      const end = html.slice(i + 1, i + 4096).indexOf(c); // bounded: a stray quote is just a character
      if (end >= 0) i += end + 1;
    }
  }
  return -1;
}

/**
 * Rows of every table in document order (statements often repeat the table per page, and put the account details
 * in tables of their own). Nested layout tables keep their own rows; missing `</td>` / `</tr>` are tolerated.
 */
export function htmlRows(html: string): string[][] {
  const out = collector();
  const stack: OpenTable[] = [];
  let made = 0;
  const top = () => stack[stack.length - 1] as OpenTable | undefined;

  const openRow = (t: OpenTable) => {
    t.row = [];
    t.at++;
  };
  const endCell = (t: OpenTable) => {
    if (t.cell === null || !t.row) return;
    t.row[t.col] = squash(t.cell);
    t.cell = null;
  };
  const endRow = (t: OpenTable) => {
    endCell(t);
    if (t.row) out.push(t.row);
    t.row = null;
  };
  const startCell = (t: OpenTable, tag: string) => {
    endCell(t);
    if (!t.row) openRow(t);
    const row = t.row!;
    const before = row.length;
    // Blank cells under a rowspan from an earlier row keep the later columns in place.
    while ((t.spans.get(row.length) ?? 0) >= t.at) row.push('');
    t.col = row.length;
    t.cell = '';
    const colspan = attrNumber(tag, 'colspan');
    const rowspan = attrNumber(tag, 'rowspan');
    if (t.col + colspan > MAX_TABLE_COLUMNS) throw new TableLimitError(tooWideMessage(t.col + colspan));
    made += t.col - before + colspan; // blank spans are trimmed later, so count them here
    if (made > MAX_TABLE_CELLS) throw new TableLimitError(tooManyCellsMessage());
    for (let i = 0; i < colspan; i++) {
      if (rowspan > 1) t.spans.set(row.length, t.at + rowspan - 1);
      row.push('');
    }
  };

  let i = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    const t = top();
    const text = html.slice(i, lt < 0 ? html.length : lt);
    if (t && t.cell !== null && text) t.cell += decodeEntities(text.replace(/&nbsp;?/gi, ' '));
    if (lt < 0) break;
    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    if (!/[a-z/!?]/i.test(html[lt + 1] ?? '')) {
      if (t && t.cell !== null) t.cell += '<';
      i = lt + 1;
      continue;
    }
    const gt = tagEnd(html, lt);
    if (gt < 0) break;
    const tag = html.slice(lt, gt);
    i = gt + 1;
    const m = /^<(\/?)([a-z0-9:]+)/i.exec(tag);
    if (!m) continue;
    const close = m[1] === '/';
    const name = m[2].toLowerCase();
    if (!close && (name === 'script' || name === 'style' || name === 'title')) {
      const re = new RegExp(`</${name}`, 'gi');
      re.lastIndex = i;
      const end = re.exec(html);
      if (!end) break;
      i = end.index;
    } else if (name === 'table') {
      if (!close) {
        if (stack.length >= 100) throw new StatementFileError('unreadable', 'Could not read that file.');
        stack.push({ row: null, spans: new Map(), cell: null, col: 0, at: 0 });
      } else if (t) {
        endRow(t);
        stack.pop();
      }
    } else if (!t) continue;
    else if (name === 'tr') {
      endRow(t);
      if (!close) openRow(t);
    } else if (name === 'td' || name === 'th') {
      if (close) endCell(t);
      else startCell(t, tag);
    } else if (t.cell !== null && /^(br|p|div|li)$/.test(name)) t.cell += ' ';
  }
  while (stack.length) endRow(stack.pop()!);
  return out.rows;
}

/* ───────────────────────── SpreadsheetML 2003 XML ───────────────────────── */

/** First worksheet with data. */
export function sheetXmlRows(xml: string): string[][] {
  let out = collector();
  let found: string[][] | null = null;
  let row: string[] = [];
  let col = 0;
  let next = 0;
  let type = '';
  let value: string | null = null;
  scanXml(xml, {
    open(name, a, self) {
      if (found) return;
      if (name === 'Row') {
        row = [];
        col = 0;
      } else if (name === 'Cell') {
        const at = Number(a.Index);
        if (at > col + 1) col = Math.floor(at) - 1;
        if (!(col < MAX_TABLE_COLUMNS)) throw new TableLimitError(tooWideMessage(col + 1));
        const merge = Number(a.MergeAcross);
        // Where the next cell goes; this one is written at `col` when it closes.
        row.length = Math.max(row.length, col + 1);
        next = col + 1 + (merge > 0 ? Math.floor(merge) : 0);
      } else if (name === 'Data' && !self) {
        type = a.Type ?? 'String';
        value = '';
      }
    },
    close(name) {
      if (found) return;
      if (name === 'Data' && value !== null) {
        const v = value.trim();
        row[col] = type === 'Number' ? formatNumber(v)
          : type === 'DateTime' ? (/^\d{4}-\d{2}-\d{2}/.exec(v)?.[0] ?? v)
          : type === 'Boolean' ? (v === '1' ? 'TRUE' : 'FALSE')
          : type === 'Error' ? '' : squash(v);
        value = null;
      } else if (name === 'Cell') col = next;
      else if (name === 'Row') out.push(row);
      else if (name === 'Worksheet') {
        if (out.rows.length) found = out.rows;
        out = collector();
      }
    },
    text(t) {
      if (value !== null) value += t;
    },
  });
  return found ?? out.rows;
}

/* ───────────────────────── OFX ───────────────────────── */

const HEADER = ['Date', 'Narration', 'Ref No', 'Debit', 'Credit', 'Balance'];

/** `20260401`, `20260331183000[0:GMT]` → the Indian calendar day (only an explicit zone moves the time). */
export function ofxDay(raw: string): string {
  const m = /^(\d{4})(\d{2})(\d{2})(?:(\d{2})(\d{2}))?[^[]*(?:\[([+-]?\d{1,2}(?:\.\d+)?))?/.exec(raw.trim());
  if (!m) return '';
  const zone = m[6] === undefined ? 5.5 : Number(m[6]);
  const shift = m[4] === undefined || (zone >= 5.3 && zone <= 5.5) ? 0 : 5.5 - zone;
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)));
  if (day.getUTCMonth() !== +m[2] - 1) return '';
  day.setTime(day.getTime() + shift * 3600000);
  return `${day.getUTCFullYear()}-${pad2(day.getUTCMonth() + 1)}-${pad2(day.getUTCDate())}`;
}

const DEBIT_TYPES = new Set(['DEBIT', 'DIRECTDEBIT', 'CHECK', 'PAYMENT', 'ATM', 'POS', 'CASH', 'FEE', 'SRVCHG']);

/** Signed amount → [debit, credit] cells. */
function sides(amount: string, debit: boolean): [string, string] {
  const abs = amount.trim().replace(/^[-+]/, '');
  return debit ? [abs, ''] : ['', abs];
}

export function ofxRows(input: string): string[][] {
  // CDATA first (OFX 2), then one forward pass over `<TAG>value`; SGML files leave the closing tags out.
  const text = input.split('<![CDATA[').map((part, i) => {
    const end = i ? part.indexOf(']]>') : -1;
    return end < 0 ? part : part.slice(0, end).replace(/&/g, '&amp;').replace(/</g, '&lt;') + part.slice(end + 3);
  }).join('');
  const txns: Record<string, string>[] = [];
  const accounts = new Set<string>();
  let account = '';
  let cur: Record<string, string> | null = null;
  const re = /<(\/?)([A-Za-z0-9._]+)[^<>]*>([^<]*)/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const name = m[2].toUpperCase();
    if (name === 'STMTTRN') {
      if (m[1]) cur = null;
      else {
        txns.push((cur = {}));
        accounts.add(account);
      }
    } else if (m[1]) continue;
    else if (name === 'BANKTRANLIST') cur = null;
    else if (cur) {
      // First value wins: a transaction may nest the other party's account block.
      cur[name] ??= squash(decodeEntities(m[3]));
    } else if (name === 'STMTRS' || name === 'CCSTMTRS') account = `#${m.index}`;
    else if (name === 'ACCTID') account = squash(m[3]);
  }
  if (accounts.size > 1) throw new StatementFileError('many', MANY);
  if (txns.length === 0) return [];
  // The sign decides. A file with no negative amount at all leaves the direction to the type.
  const signed = txns.some((t) => /^-/.test(t.TRNAMT ?? ''));
  const out = collector();
  out.push(HEADER);
  for (const t of txns) {
    const amount = t.TRNAMT ?? '';
    const name = t.NAME ?? '';
    const memo = t.MEMO ?? '';
    const narration = !memo || name.includes(memo) ? name : memo.includes(name) ? memo : `${name} ${memo}`;
    const debit = signed ? amount.startsWith('-') : DEBIT_TYPES.has((t.TRNTYPE ?? '').toUpperCase());
    out.push([ofxDay(t.DTPOSTED ?? ''), narration || (t.TRNTYPE ?? ''), t.CHECKNUM || t.REFNUM || '', ...sides(amount, debit)]);
  }
  return out.rows;
}

/* ───────────────────────── QIF ───────────────────────── */

/**
 * QIF does not say whether `4/5/26` is day or month first. The whole file is read one way: month-first only when
 * more dates demand it (second number over 12) than day-first; otherwise day-first, as Indian banks write.
 */
function qifDay(raw: string, monthFirst: boolean): string {
  const p = raw.replace(/\s/g, '').split(/[-/.']/);
  if (p.length !== 3 || !p.every((x) => /^\d{1,4}$/.test(x))) return raw.trim(); // 01-Apr-2026: read by the mapper
  const [a, b, c] = p.map(Number);
  if (p[0].length === 4) return `${a}-${pad2(b)}-${pad2(c)}`;
  const year = p[2].length >= 4 ? c : c < 70 || raw.includes("'") ? 2000 + c : 1900 + c;
  return monthFirst ? `${year}-${pad2(a)}-${pad2(b)}` : `${year}-${pad2(b)}-${pad2(a)}`;
}

export function qifRows(text: string): string[][] {
  const recs: Record<string, string>[] = [];
  const accounts = new Set<string>();
  let account = '';
  let section = '';
  let rec: Record<string, string> = {};
  const flush = () => {
    if (section === 'account') account = rec.N ?? account;
    else if (section === 'txn' && rec.D && (rec.T || rec.U)) {
      recs.push(rec);
      accounts.add(account);
    }
    rec = {};
  };
  for (const line of text.split(/\r\n|\r|\n/)) {
    const s = line.trim();
    if (!s) continue;
    if (s[0] === '!') {
      flush();
      if (/^!Account/i.test(s)) section = 'account';
      else if (/^!Type:/i.test(s)) section = /^!Type:\s*(Bank|Cash|CCard|Oth)/i.test(s) ? 'txn' : 'other';
    } else if (s[0] === '^') flush();
    else rec[s[0]] ??= s.slice(1).trim();
  }
  flush();
  if (accounts.size > 1) throw new StatementFileError('many', MANY);
  if (recs.length === 0) return [];
  let vote = 0;
  for (const r of recs) {
    const m = /^\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})\s*[-/.']/.exec(r.D);
    if (m) vote += (+m[2] > 12 ? 1 : 0) - (+m[1] > 12 ? 1 : 0);
  }
  const out = collector();
  out.push(HEADER);
  for (const r of recs) {
    const amount = r.T || r.U;
    const day = qifDay(r.D, vote > 0);
    const payee = squash(r.P ?? '');
    const memo = squash(r.M ?? '');
    // Quicken's first record: a balance, not money received.
    if (/^opening balance$/i.test(payee)) out.push([day, payee, '', '', '', amount]);
    else out.push([day, squash(payee.includes(memo) ? payee : `${payee} ${memo}`), r.N ?? '', ...sides(amount, amount.startsWith('-'))]);
  }
  return out.rows;
}
