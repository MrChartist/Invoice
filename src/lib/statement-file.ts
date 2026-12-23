/**
 * "Drop whatever your bank gave you": tells what a file really is from its bytes (never its extension) and
 * returns CSV text for the existing importers. A real CSV / TXT comes back untouched. Loaded on demand; the
 * parser for each format is a further lazy chunk (`xlsx.ts`, `xls.ts`, `statement-text.ts`).
 */
import { parseCsvDetailed, writeCsv } from './csv';

/** `xls`: locked / old / damaged workbook. `many`: several accounts in one file. */
export type StatementFileCode = 'pdf' | 'xls' | 'many' | 'unreadable';

/** A file we recognise but cannot import. The message is plain English meant for the user. */
export class StatementFileError extends Error {
  readonly code: StatementFileCode;
  constructor(code: StatementFileCode, message: string) {
    super(message);
    this.name = 'StatementFileError';
    this.code = code;
  }
}

export const SAVE_AS = 'Open it and save it as Excel .xlsx or CSV, then choose that file.';

export type FileKind = 'pdf' | 'xls' | 'oldxls' | 'zip' | 'sheetxml' | 'html' | 'ofx' | 'qif' | 'text' | 'binary';

const startsWith = (b: Uint8Array, sig: readonly number[]) => sig.every((v, i) => b[i] === v);

/** UTF-16 (BOM, or every other byte zero as in ASCII text) else UTF-8, the same decoding as `File.text()`. */
export function decodeText(b: Uint8Array): string {
  if (startsWith(b, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(b);
  if (startsWith(b, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(b);
  const n = Math.min(b.length & ~1, 200);
  let odd = 0;
  let even = 0;
  for (let i = 0; i < n; i += 2) {
    if (b[i] === 0) even++;
    if (b[i + 1] === 0) odd++;
  }
  if (n >= 8 && odd > n * 0.4 && even === 0) return new TextDecoder('utf-16le').decode(b);
  return new TextDecoder('utf-8').decode(b);
}

/** What the text really holds. `name` only settles markup that does not start with a tag. */
export function sniffText(text: string, name = ''): FileKind {
  if (text.slice(0, 4096).includes('\0')) return 'binary';
  const head = text.slice(0, 4096).trimStart();
  if (/^(OFXHEADER|<)/i.test(head) && /^OFXHEADER|<OFX[\s>]/i.test(head)) return 'ofx';
  if (/^!(Type|Account|Option|Clear)\b/i.test(head)) return 'qif';
  if (/^MIME-Version:/i.test(head)) return 'oldxls'; // Excel "web archive"
  if (head[0] === '<' && /<(\w+:)?Workbook[\s>]/.test(head)) return 'sheetxml';
  if (head[0] === '<' || (/\.(xls|html?)$/i.test(name) && /<table[\s>]/i.test(text))) return 'html';
  return 'text';
}

export function sniffBytes(b: Uint8Array): FileKind | null {
  if (startsWith(b, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return 'xls';
  if (startsWith(b, [0x50, 0x4b, 0x03, 0x04])) return 'zip';
  // A bare BIFF stream (BOF record, no container): Excel 2 to 4, or 5 to 8 from old generators.
  if (b[0] === 0x09 && [0, 2, 4, 8].includes(b[1]) && b[2] >= 4 && b[2] <= 16 && b[3] === 0) return b[1] === 8 ? 'xls' : 'oldxls';
  let i = startsWith(b, [0xef, 0xbb, 0xbf]) ? 3 : 0;
  while (i < 1024 && (b[i] === 0x20 || (b[i] >= 9 && b[i] <= 13))) i++;
  return startsWith(b.subarray(i, i + 5), [0x25, 0x50, 0x44, 0x46, 0x2d]) ? 'pdf' : null;
}

/** File bytes → CSV text for `parseBankStatement` / `parseTable`. Throws a readable `StatementFileError`. */
export async function readStatementFile(input: ArrayBuffer | Uint8Array, name = ''): Promise<string> {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  const raw = sniffBytes(bytes);
  if (raw === 'zip') return (await import('./xlsx')).xlsxToCsv(bytes);
  if (raw === 'xls') return writeCsv((await import('./xls')).readXls(bytes));

  let text = raw ? '' : decodeText(bytes);
  const kind = raw ?? sniffText(text, name);
  if (kind === 'pdf') {
    throw new StatementFileError('pdf', 'This is a PDF, which cannot be read reliably. Download the statement as Excel or CSV from net banking and choose that file.');
  }
  if (kind === 'oldxls') throw new StatementFileError('xls', `This Excel file is in an old format. ${SAVE_AS}`);
  if (kind === 'binary') throw new StatementFileError('unreadable', 'Could not read that file.');
  if (kind === 'text') {
    // A tab-separated ".xls": the extension promises columns, so do not let the delimiter be guessed.
    if (/\.xls$/i.test(name) && /^(?:[^\t\r\n]*\t){3}/m.test(text)) return writeCsv(parseCsvDetailed(text, { delimiter: '\t' }).rows);
    return text;
  }
  // Older bank servers write Windows-1252 without saying so.
  if (text.includes('�')) text = new TextDecoder('windows-1252').decode(bytes);
  const t = await import('./statement-text');
  const rows = kind === 'ofx' ? t.ofxRows(text) : kind === 'qif' ? t.qifRows(text) : kind === 'sheetxml' ? t.sheetXmlRows(text) : t.htmlRows(text);
  if (rows.length === 0) throw new StatementFileError('unreadable', 'No table was found in that file.');
  return writeCsv(rows);
}
