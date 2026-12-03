/**
 * RFC-4180 CSV reader / writer — pure, dependency-free, no browser APIs.
 *
 * Handles what real accounting exports throw at it: UTF-8 BOM, CRLF / CR / LF
 * line ends, quoted fields with embedded delimiters, quotes and newlines,
 * `;` and tab and `|` delimiters (auto-detected), ragged rows, blank lines and
 * Excel's "force text" wrapper (`="0123"`) used to protect leading zeros.
 */

export type Delimiter = ',' | ';' | '\t' | '|';

/**
 * Size caps for anything parsed into a table (CSV here, .xlsx in xlsx.ts). A small file can describe a
 * huge grid (a 4,000-column header over thousands of one-cell rows, or one cell in column XFD on every
 * row); padding that grid out would freeze or crash the tab. Real imports are far below both caps.
 */
export const MAX_TABLE_COLUMNS = 1000;
export const MAX_TABLE_CELLS = 5_000_000;

/** A file whose table would be too wide or too large to import. The message is shown to the user. */
export class TableLimitError extends Error {
  readonly code = 'TABLE_LIMIT';
  constructor(message: string) {
    super(message);
    this.name = 'TableLimitError';
  }
}

export const tooWideMessage = (columns: number): string =>
  `This file has ${columns.toLocaleString('en-IN')} columns; up to ${MAX_TABLE_COLUMNS.toLocaleString('en-IN')} can be imported. Delete the unused columns and try again.`;
export const tooManyCellsMessage = (): string =>
  `This file is too large to import (more than ${MAX_TABLE_CELLS.toLocaleString('en-IN')} cells). Split it into smaller files and try again.`;
const CANDIDATES: Delimiter[] = [',', ';', '\t', '|'];

export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/** Excel writes `="0123"` (or `"=""0123"""`) to keep leading zeros — unwrap it. */
export function unwrapExcelText(value: string): string {
  const m = /^="([\s\S]*)"$/.exec(value.trim());
  return m ? m[1].replace(/""/g, '"') : value;
}

/**
 * Low-level scan. Returns raw rows; every cell is still untrimmed. `strays` (delimiter detection) collects the
 * index of each row where a quote sits inside an unquoted field, which a file written with this delimiter never has.
 */
function scan(text: string, delimiter: string, maxRows = Infinity, strays?: Set<number>): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let fieldStart = true; // a quote only opens a quoted field at the very start
  let i = 0;
  let cells = 0;
  const n = text.length;

  const endField = () => {
    if (++cells > MAX_TABLE_CELLS) throw new TableLimitError(tooManyCellsMessage());
    row.push(field);
    field = '';
    fieldStart = true;
  };
  const endRow = () => {
    endField();
    rows.push(row);
    row = [];
  };

  while (i < n) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += ch;
      i++;
      continue;
    }
    if (ch === '"' && fieldStart) {
      inQuotes = true;
      fieldStart = false;
      i++;
      continue;
    }
    if (ch === '"') strays?.add(rows.length);
    if (ch === delimiter) {
      endField();
      i++;
      continue;
    }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      i++;
      endRow();
      if (rows.length >= maxRows) return rows;
      continue;
    }
    field += ch;
    fieldStart = false;
    i++;
  }
  // Last record without a trailing newline.
  if (field !== '' || row.length > 0 || inQuotes) endRow();
  return rows;
}

/**
 * Pick the delimiter whose column count is the most consistent over the first
 * rows. Falls back to a comma.
 */
export function detectDelimiter(text: string): Delimiter {
  const sample = stripBom(text).slice(0, 64 * 1024);
  let best: Delimiter = ',';
  let bestScore = 0;
  for (const d of CANDIDATES) {
    // Rows this delimiter splits through a quoted cell ("a;b" inside a comma file) do not count for it.
    const strays = new Set<number>();
    const all = scan(sample, d, 25, strays);
    const clean = all.filter((r, i) => !strays.has(i) && r.some((c) => c.trim() !== ''));
    const rows = clean.length ? clean : all.filter((r) => r.some((c) => c.trim() !== ''));
    if (rows.length === 0) continue;
    const counts = new Map<number, number>();
    for (const r of rows) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    let modeLen = 1;
    let modeFreq = 0;
    for (const [len, freq] of counts) {
      if (freq > modeFreq || (freq === modeFreq && len > modeLen)) {
        modeLen = len;
        modeFreq = freq;
      }
    }
    if (modeLen < 2) continue;
    const score = modeFreq * (modeLen - 1) + (modeFreq === rows.length ? 0.5 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export interface ParseOptions {
  delimiter?: Delimiter;
  /** Keep fully blank rows (default false). */
  keepBlankRows?: boolean;
  /** Trim every cell (default true). */
  trim?: boolean;
}

export interface ParsedCsv {
  rows: string[][];
  delimiter: Delimiter;
}

export function parseCsvDetailed(input: string, options: ParseOptions = {}): ParsedCsv {
  const text = stripBom(input ?? '');
  const delimiter = options.delimiter ?? detectDelimiter(text);
  const trim = options.trim !== false;
  let rows = scan(text, delimiter).map((r) =>
    r.map((c) => {
      const unwrapped = unwrapExcelText(c);
      return trim ? unwrapped.trim() : unwrapped;
    }),
  );
  if (!options.keepBlankRows) rows = rows.filter((r) => r.some((c) => c !== ''));
  return { rows, delimiter };
}

export function parseCsv(input: string, options: ParseOptions = {}): string[][] {
  return parseCsvDetailed(input, options).rows;
}

/**
 * Locate the header row. Accounting exports often start with a title block
 * ("Sales Register", company name, period…) — the header is the first row that
 * is at least 60% as wide as the widest row and is mostly non-numeric text.
 */
export function findHeaderRow(rows: string[][]): number {
  const head = rows.slice(0, 30);
  const widest = head.reduce((m, r) => Math.max(m, r.filter((c) => c !== '').length), 0);
  if (widest < 2) return 0;
  for (let i = 0; i < head.length; i++) {
    const filled = head[i].filter((c) => c !== '');
    if (filled.length >= Math.max(2, Math.ceil(widest * 0.6))) {
      const textual = filled.filter((c) => !/^[-+]?[\d.,]+$/.test(c)).length;
      if (textual >= filled.length * 0.8) return i;
    }
  }
  return 0;
}

export interface CsvTable {
  headers: string[];
  rows: string[][];
  delimiter: Delimiter;
  /** 1-based position of the header row among the non-blank rows. */
  headerIndex: number;
}

/**
 * Width of a table after dropping trailing columns that are empty in the header AND every data row,
 * checked against the caps before anything is padded. Shared with `sheetToTable` in xlsx.ts.
 */
export function tableWidth(headerRow: string[], body: string[][]): number {
  // Last non-empty cell of each row: trailing blanks never widen the table.
  const filled = (r: string[]) => {
    let w = r.length;
    while (w > 0 && (r[w - 1] ?? '') === '') w--;
    return w;
  };
  let width = filled(headerRow);
  for (const r of body) width = Math.max(width, filled(r));
  if (width > MAX_TABLE_COLUMNS) throw new TableLimitError(tooWideMessage(width));
  if (width * (body.length + 1) > MAX_TABLE_CELLS) throw new TableLimitError(tooManyCellsMessage());
  return width;
}

/**
 * Parse + locate headers + pad ragged rows to the header width. Throws `TableLimitError` (readable
 * message) for a table wider than MAX_TABLE_COLUMNS or larger than MAX_TABLE_CELLS.
 */
export function parseTable(input: string, options: ParseOptions = {}): CsvTable {
  const { rows, delimiter } = parseCsvDetailed(input, options);
  if (rows.length === 0) return { headers: [], rows: [], delimiter, headerIndex: 0 };
  const hi = findHeaderRow(rows);
  const headerRow = rows[hi];
  const body = rows.slice(hi + 1);
  const width = tableWidth(headerRow, body);
  const headers = Array.from({ length: width }, (_, i) => headerRow[i] || `Column ${i + 1}`);
  const padded = body.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ''));
  return { headers, rows: padded, delimiter, headerIndex: hi + 1 };
}

export interface WriteOptions {
  delimiter?: Delimiter;
  eol?: '\r\n' | '\n';
  /** Prepend a UTF-8 BOM so Excel opens ₹ and Devanagari correctly. */
  bom?: boolean;
}

function quoteCell(value: unknown, delimiter: string): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s === '') return '';
  // Any delimiter `detectDelimiter` tries is quoted, not just the one in use: text read back with
  // auto-detection (an .xlsx turned into CSV, cells like "Flat 1; Wing A; Andheri") must not split on it.
  if (
    s.includes('"') ||
    /[,;\t|]/.test(s) ||
    s.includes(delimiter) ||
    s.includes('\n') ||
    s.includes('\r') ||
    /^\s|\s$/.test(s)
  ) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Upper bound for any file the app reads (backups, statements, 26AS): larger files only hang the tab. */
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;

export function writeCsv(rows: unknown[][], options: WriteOptions = {}): string {
  const delimiter = options.delimiter ?? ',';
  const eol = options.eol ?? '\r\n';
  const body = rows.map((r) => r.map((c) => quoteCell(c, delimiter)).join(delimiter)).join(eol);
  return (options.bom ? '﻿' : '') + body + (rows.length ? eol : '');
}

/* ── Safe CSV *export* cells (single source of truth) ─────────────────────
 * Every export module (books, receivables, inventory, GST, accounting, ledger)
 * serialises through these two functions. They differ from `writeCsv` above in
 * one way: user-entered TEXT is neutralised against spreadsheet formula
 * injection (a client called `=HYPERLINK(...)` must not run when the file is
 * opened in Excel). Numbers are emitted as numbers, so a negative amount like
 * -1250.5 stays numeric and is never turned into text. */

const NUMBERISH = /^[+-]?[\d\s().,-]+$/;

/** Neutralise formula injection in free text without mangling phone numbers / negative figures. */
export function safeText(s: string): string {
  if (/^[=@\t\r]/.test(s)) return `'${s}`;
  if (/^[+-]/.test(s) && !NUMBERISH.test(s)) return `'${s}`;
  return s;
}

/** RFC 4180 cell escaping + formula-injection guard. Numbers pass through untouched. */
export function csvCell(value: unknown): string {
  let text: string;
  if (value === null || value === undefined) text = '';
  else if (typeof value === 'number') text = Number.isFinite(value) ? String(value) : '';
  else text = safeText(String(value));
  return /[",\r\n]|^\s|\s$/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}
