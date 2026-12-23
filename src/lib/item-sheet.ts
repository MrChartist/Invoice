/**
 * "Edit as a sheet" (Items & stock, Settings → Items): the rules behind the grid. Pure except `loadSheet`, `saveSheet`
 * and `undoSheetSave`.
 *
 * One row per item NAME. Stock items (`stock_items`) and the item list bills pick from (`items_catalog`) are two tables
 * matched by name, so a row carries both sides and a change is written to every side the item has:
 *   - a cell shows what bills use: the item list's value, else the stock item's; `differs` marks two unequal values;
 *   - a new name goes to both sides (the stock side keeps the old name as an alias, as the item form does);
 *   - the purchase rate is the stock item's standard cost: a change adds an entry dated today, older ones stay;
 *   - invoices are snapshots and are never read or written here.
 */
import type { InvoiceItem } from '../types/invoice';
import { audit } from './audit';
import { BULK_DETAIL } from './audit-edits';
import { listCatalog, updateCatalogRows } from './catalog';
import { hsnCompatible, stockDb, TABLES, type StockItem } from './inventory';
import { num, round2 } from './invoice-calc';
import { listRateOn } from './price-list';
import { cleanPriceList, rateOn } from './stock-query';
import { KEYS } from './storage';
import { withTablesRollback } from './table-txn';
import { rateInSlabs } from './tax-rules';
import { unitsDb, unitSymbols, validateAltUnits } from './units';
import { todayInput } from './utils';

export const SHEET_FIELDS = ['name', 'hsn', 'tax', 'unit', 'sale', 'cost', 'low'] as const;
export type SheetField = (typeof SHEET_FIELDS)[number];
export type SheetError = 'nameBlank' | 'nameTwice' | 'hsnDigits' | 'gstSlab' | 'unitUnknown' | 'unitAlt' | 'notNumber' | 'negative' | 'costBlank';
export type SheetLock = 'mrpLess' | 'notStock' | 'notTracked';

export interface SheetRow {
  key: string;
  stock?: StockItem;
  cat?: InvoiceItem;
  values: Record<SheetField, string>;
  /** Fields where the stock item and the item list hold different values: the stock item's value as text. */
  differs: Partial<Record<SheetField, string>>;
  lock: Partial<Record<SheetField, SheetLock>>;
  /** A dated selling price list sets the rate on bills today, whatever the sale rate says. */
  listPrice?: number;
}
export type RowDraft = Partial<Record<SheetField, string>>;
/** Typed values by row key. A field is present only when it changes something. */
export type Drafts = Readonly<Record<string, RowDraft>>;
export type RowErrors = Partial<Record<SheetField, SheetError>>;

const norm = (s: unknown) => String(s ?? '').trim().toLowerCase();
const text = (n: unknown) => (num(n) > 0 ? String(round2(num(n))) : '');
const taxText = (n: unknown) => (typeof n === 'number' && Number.isFinite(n) ? String(n) : '');
const catKey = (c: InvoiceItem) => `c:${c.id || `n:${norm(c.name)}`}`;

export function buildSheetRows(stock: readonly StockItem[], catalogue: readonly InvoiceItem[], today: string): SheetRow[] {
  const byName = new Map<string, InvoiceItem>();
  for (const c of catalogue) if (norm(c?.name) && !byName.has(norm(c.name))) byName.set(norm(c.name), c);
  const used = new Set<InvoiceItem>();
  const rows: SheetRow[] = [];
  for (const s of stock) {
    if (!s?.id) continue;
    let cat = byName.get(norm(s.name));
    if (cat && used.has(cat)) cat = undefined; // two stock items of one name: the first one owns the list entry
    if (cat) used.add(cat);
    const own: Partial<Record<SheetField, string>> = { hsn: s.hsn ?? '', tax: taxText(s.tax_rate), unit: s.unit || 'NOS', sale: text(s.sale_rate) };
    const list: Partial<Record<SheetField, string>> = cat ? { hsn: cat.hsn ?? '', tax: taxText(cat.tax_rate), unit: cat.unit || 'NOS', sale: text(cat.rate) } : {};
    const differs: SheetRow['differs'] = {};
    if (cat) for (const f of ['hsn', 'tax', 'unit', 'sale'] as const) if (own[f] !== list[f]) differs[f] = own[f];
    const shown = (f: SheetField) => list[f] || own[f] || '';
    const listPrice = listRateOn(s.selling_prices, today);
    rows.push({
      key: `s:${s.id}`, stock: s, ...(cat ? { cat } : {}), differs,
      values: { name: s.name, hsn: shown('hsn'), tax: shown('tax'), unit: shown('unit'), sale: shown('sale'), cost: text(rateOn(s.standard_costs, today)), low: text(s.reorder_level) },
      lock: { ...(num(cat?.mrp_less_percent) > 0 ? { sale: 'mrpLess' as const } : {}), ...(s.track_stock ? {} : { low: 'notTracked' as const }) },
      ...(listPrice !== undefined ? { listPrice } : {}),
    });
  }
  for (const c of catalogue) {
    if (!norm(c?.name) || used.has(c)) continue;
    rows.push({
      key: catKey(c), cat: c, differs: {},
      values: { name: c.name, hsn: c.hsn ?? '', tax: taxText(c.tax_rate), unit: c.unit || 'NOS', sale: text(c.rate), cost: '', low: '' },
      lock: { cost: 'notStock', low: 'notStock', ...(num(c.mrp_less_percent) > 0 ? { sale: 'mrpLess' as const } : {}) },
    });
  }
  return rows.sort((a, b) => a.values.name.localeCompare(b.values.name));
}

/* ── Typing and pasting ───────────────────────────────────────── */

const NUMBER = /^-?(\d+\.?\d*|\.\d+)$/;

/** A typed or pasted cell as it will be kept: "₹1,250.00" → "1250", "18 %" → "18", "8517 13 00" → "85171300", "kg." → "KG". */
export function cleanCell(field: SheetField, raw: string, units: readonly string[] = []): string {
  const v = raw.replace(/\s+/g, ' ').trim();
  if (field === 'name') return v;
  if (field === 'hsn') {
    const digits = v.replace(/[\s.]/g, '');
    return /^\d*$/.test(digits) ? digits : v;
  }
  if (field === 'unit') return units.find((u) => norm(u) === norm(v.replace(/\.$/, ''))) ?? v;
  const n = v.replace(/^(₹|rs\.?|inr)\s*/i, '').replace(/[,\s]/g, '').replace(/%$/, '');
  if (!NUMBER.test(n)) return v;
  const value = field === 'tax' ? Number(n) : round2(Number(n));
  return field !== 'tax' && value === 0 ? (field === 'cost' ? '0' : '') : String(value);
}

export type CellEdit = readonly [row: SheetRow, field: SheetField, raw: string];

/**
 * `drafts` with cells set (one copy, however many cells). Locked cells are left alone. Typing the saved value back clears
 * the change, unless the two tables disagree on it. Returns `drafts` itself when nothing changed.
 */
export function putCells(drafts: Drafts, edits: readonly CellEdit[], units: readonly string[]): Drafts {
  let next: Record<string, RowDraft> | null = null;
  for (const [row, field, raw] of edits) {
    if (row.lock[field]) continue;
    const value = cleanCell(field, raw, units);
    const cur: RowDraft = (next ?? drafts)[row.key] ?? {};
    const same = value === row.values[field] && row.differs[field] === undefined;
    if (cur[field] === (same ? undefined : value)) continue;
    next ??= { ...drafts };
    const { [field]: _was, ...rest } = cur;
    const draft: RowDraft = same ? rest : { ...cur, [field]: value };
    if (Object.keys(draft).length) next[row.key] = draft;
    else delete next[row.key];
  }
  return next ?? drafts;
}

export const putCell = (drafts: Drafts, row: SheetRow, field: SheetField, raw: string, units: readonly string[]): Drafts => putCells(drafts, [[row, field, raw]], units);

export function dropCell(drafts: Drafts, key: string, field: SheetField): Drafts {
  if (drafts[key]?.[field] === undefined) return drafts;
  const { [field]: _gone, ...rest } = drafts[key];
  const { [key]: _row, ...others } = drafts;
  return Object.keys(rest).length ? { ...drafts, [key]: rest } : others;
}

export const cellText = (row: SheetRow, drafts: Drafts, field: SheetField): string => drafts[row.key]?.[field] ?? row.values[field];

/**
 * Put a copied block on the grid with its top-left corner at (`r`, `c`). Cells outside the sheet and locked cells are
 * counted in `skipped`.
 */
export function pasteBlock(drafts: Drafts, rows: readonly SheetRow[], r: number, c: number, block: readonly (readonly string[])[], units: readonly string[]): { drafts: Drafts; put: number; skipped: number } {
  const edits: CellEdit[] = [];
  let skipped = 0;
  block.forEach((line, i) => line.forEach((value, j) => {
    const row = rows[r + i];
    const field = SHEET_FIELDS[c + j];
    if (!row || !field || row.lock[field]) {
      if (value.trim()) skipped++;
      return;
    }
    edits.push([row, field, value]);
  }));
  return { drafts: putCells(drafts, edits, units), put: edits.length, skipped };
}

/* ── Checks ───────────────────────────────────────────────────── */

function cellError(row: SheetRow, field: SheetField, v: string, units: readonly string[], today: string): SheetError | null {
  if (field === 'name') return v ? null : 'nameBlank';
  if (field === 'hsn') return !v || /^(\d{4}|\d{6}|\d{8})$/.test(v) ? null : 'hsnDigits'; // the portal takes 4, 6 or 8
  if (field === 'unit') {
    if (!units.some((u) => u === v) && v !== row.values.unit) return 'unitUnknown';
    return row.stock?.alt_units?.length && validateAltUnits(row.stock.alt_units, v) ? 'unitAlt' : null;
  }
  if (field === 'tax') {
    if (!v) return null;
    return NUMBER.test(v) && rateInSlabs(Number(v), today) ? null : 'gstSlab';
  }
  if (!v) return field === 'cost' ? 'costBlank' : null;
  if (!NUMBER.test(v)) return 'notNumber';
  return Number(v) < 0 ? 'negative' : null;
}

/** What stops each changed row from being saved. A row that is not changed is never reported. */
export function sheetErrors(rows: readonly SheetRow[], drafts: Drafts, units: readonly string[], today: string): Record<string, RowErrors> {
  const out: Record<string, RowErrors> = {};
  const changed = rows.filter((r) => drafts[r.key]);
  for (const row of changed) {
    for (const [f, v] of Object.entries(drafts[row.key]) as [SheetField, string][]) {
      const e = cellError(row, f, v, units, today);
      if (e) out[row.key] = { ...out[row.key], [f]: e };
    }
  }
  const renamed = changed.filter((r) => drafts[r.key].name !== undefined && norm(drafts[r.key].name) !== norm(r.values.name));
  // A row held back keeps its old name, which may clash with a name another row wants: repeat until nothing changes.
  for (let again = renamed.length > 0; again;) {
    again = false;
    const count = new Map<string, number>();
    for (const r of rows) {
      const n = norm(out[r.key] ? r.values.name : cellText(r, drafts, 'name'));
      count.set(n, (count.get(n) ?? 0) + 1);
    }
    // Two passes, so both rows of a pair that ask for the same name are marked.
    const clash = renamed.filter((r) => !out[r.key] && (count.get(norm(drafts[r.key].name)) ?? 0) > 1);
    for (const r of clash) {
      out[r.key] = { name: 'nameTwice' };
      again = true;
    }
  }
  return out;
}

export type SheetFilter = 'all' | 'missing' | 'noHsn' | 'noTax' | 'noSale' | 'differs' | 'changed' | 'errors';

/** Row keys for a search and a filter, judged on the values typed so far. */
export function filterSheet(rows: readonly SheetRow[], drafts: Drafts, errors: Record<string, RowErrors>, query: string, filter: SheetFilter): string[] {
  const words = norm(query).split(/\s+/).filter(Boolean);
  return rows.filter((r) => {
    const v = (f: SheetField) => cellText(r, drafts, f);
    const ok = filter === 'noHsn' ? !v('hsn')
      : filter === 'noTax' ? !v('tax')
      : filter === 'noSale' ? !v('sale')
      : filter === 'missing' ? !v('hsn') || !v('tax') || !v('sale')
      : filter === 'differs' ? Object.keys(r.differs).length > 0
      : filter === 'changed' ? !!drafts[r.key]
      : filter === 'errors' ? !!errors[r.key]
      : true;
    if (!ok) return false;
    if (!words.length) return true;
    const hay = norm([v('name'), r.values.name, v('hsn'), r.stock?.sku, r.stock?.barcode, r.cat?.sku, r.cat?.barcode, r.cat?.short_code].filter(Boolean).join(' '));
    return words.every((w) => hay.includes(w));
  }).map((r) => r.key);
}

/** The new HSN no longer matches the old one, so bills with the old code leave this item's stock history. */
export const hsnDetaches = (row: SheetRow, hsn: string): boolean => !!row.stock?.track_stock && !hsnCompatible(hsn, row.stock.hsn);

/* ── Storage ──────────────────────────────────────────────────── */

export const loadSheet = (): SheetRow[] => buildSheetRows(stockDb.items(), listCatalog(), todayInput());
export const sheetUnits = (): string[] => unitSymbols(unitsDb.stored());

/** Set or remove keys on a copy of `row` (undefined removes, so a plain item keeps its plain shape). */
function patched<T extends object>(row: T, patch: Partial<T>): T {
  const next = { ...row, ...patch };
  for (const k of Object.keys(patch) as (keyof T)[]) if (patch[k] === undefined) delete next[k];
  return next;
}

function stockPatch(s: StockItem, d: RowDraft, today: string): Partial<StockItem> {
  const p: Partial<StockItem> = {};
  if (d.name !== undefined) p.name = d.name;
  if (d.hsn !== undefined) p.hsn = d.hsn || undefined;
  if (d.tax !== undefined) p.tax_rate = d.tax === '' ? undefined : Number(d.tax);
  if (d.unit !== undefined) p.unit = d.unit;
  if (d.sale !== undefined) p.sale_rate = d.sale === '' ? undefined : Number(d.sale);
  if (d.low !== undefined) p.reorder_level = Number(d.low) || 0;
  if (d.cost !== undefined) p.standard_costs = cleanPriceList([...(s.standard_costs ?? []).filter((e) => e.from !== today), { from: today, rate: Number(d.cost) }]);
  return p;
}

function catPatch(d: RowDraft): Partial<InvoiceItem> {
  const p: Partial<InvoiceItem> = {};
  if (d.name !== undefined) p.name = d.name;
  if (d.hsn !== undefined) p.hsn = d.hsn;
  if (d.tax !== undefined) p.tax_rate = d.tax === '' ? undefined : Number(d.tax);
  if (d.unit !== undefined) p.unit = d.unit;
  if (d.sale !== undefined) p.rate = Number(d.sale) || 0;
  return p;
}

type Pair<T> = { before: T; after: T };
export interface SheetUndo { stock: Pair<StockItem>[]; cat: Pair<InvoiceItem>[] }
export interface SheetSaveResult {
  /** Changed cells and items written. */
  cells: number;
  items: number;
  /** Row keys written, or gone meanwhile (deleted in another tab): their drafts can be dropped. */
  done: string[];
  gone: number;
  undo: SheetUndo;
}

export const countCells = (drafts: Drafts, keys: readonly string[] = Object.keys(drafts)): number => keys.reduce((n, k) => n + Object.keys(drafts[k] ?? {}).length, 0);

/**
 * Write every changed row that has no error, one write per table, both or neither. The tables are read again and the
 * checks repeated on them, so a change made in another tab is not lost. Rights (`master.edit`), the edit log and sync
 * come with the two table writers.
 */
export function saveSheet(drafts: Drafts): SheetSaveResult {
  const today = todayInput();
  const rows = loadSheet();
  const errors = sheetErrors(rows, drafts, sheetUnits(), today);
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const write = rows.filter((r) => drafts[r.key] && !errors[r.key]);
  const gone = Object.keys(drafts).filter((k) => !byKey.has(k));
  const undo: SheetUndo = { stock: [], cat: [] };
  const stock = new Map(write.filter((r) => r.stock).map((r) => [r.stock!.id, drafts[r.key]]));
  const cat = new Map(write.filter((r) => r.cat).map((r) => [catKey(r.cat!), drafts[r.key]]));
  const CAT_FIELDS: readonly SheetField[] = ['name', 'hsn', 'tax', 'unit', 'sale'];
  withTablesRollback([TABLES.items, KEYS.items], () => {
    if (stock.size) {
      stockDb.updateItems((s) => {
        const d = stock.get(s.id);
        return d ? patched(s, stockPatch(s, d, today)) : s;
      });
      const after = new Map(stockDb.items().map((s) => [s.id, s]));
      undo.stock = write.flatMap((r) => (r.stock ? [{ before: r.stock, after: after.get(r.stock.id)! }] : []));
    }
    if (cat.size) {
      const seen = new Set<string>();
      updateCatalogRows((c) => {
        const k = catKey(c);
        const d = cat.get(k);
        if (!d || seen.has(k) || !CAT_FIELDS.some((f) => d[f] !== undefined)) return c;
        seen.add(k);
        const next = patched(c, catPatch(d));
        undo.cat.push({ before: c, after: next });
        return next;
      });
    }
  });
  const cells = countCells(drafts, write.map((r) => r.key));
  // Above this many rows the edit log keeps one line per table: say what the line was.
  if (write.length > BULK_DETAIL) logSheet(`Items edited as a sheet: ${cells} changes in ${write.length} items (${fieldCounts(write, drafts)})`);
  return { cells, items: write.length, done: [...write.map((r) => r.key), ...gone], gone: gone.length, undo };
}

const LOG_LABEL: Record<SheetField, string> = { name: 'name', hsn: 'HSN', tax: 'GST %', unit: 'unit', sale: 'sale rate', cost: 'standard cost', low: 'reorder level' };
const fieldCounts = (rows: readonly SheetRow[], drafts: Drafts) =>
  SHEET_FIELDS.map((f) => [LOG_LABEL[f], rows.filter((r) => drafts[r.key][f] !== undefined).length] as const).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(', ');

function logSheet(summary: string): void {
  try {
    audit.record({ entity: 'item', entity_id: 'item_sheet', action: 'update', summary });
  } catch {
    /* logging never breaks a save */
  }
}

/** Put back only the fields the save changed, on the rows as they are now. Returns the number of items restored. */
export function undoSheetSave(undo: SheetUndo): number {
  const back = <T extends object>(now: T, p: Pair<T> | undefined): T => {
    if (!p) return now;
    const patch: Partial<T> = {};
    for (const k of new Set([...Object.keys(p.before), ...Object.keys(p.after)]) as Set<keyof T>) {
      if (JSON.stringify(p.before[k]) !== JSON.stringify(p.after[k])) patch[k] = p.before[k];
    }
    return Object.keys(patch).length ? patched(now, patch) : now;
  };
  const stock = new Map(undo.stock.map((p) => [p.after.id, p]));
  const cat = new Map(undo.cat.map((p) => [catKey(p.after), p]));
  return withTablesRollback([TABLES.items, KEYS.items], () => {
    if (stock.size) stockDb.updateItems((s) => back(s, stock.get(s.id)), { exact: true });
    if (cat.size) updateCatalogRows((c) => back(c, cat.get(catKey(c))));
    const names = new Set([...undo.stock, ...undo.cat].map((p) => norm(p.before.name)));
    if (names.size > BULK_DETAIL) logSheet(`Undid the last sheet save: ${names.size} items put back`);
    return names.size;
  });
}
