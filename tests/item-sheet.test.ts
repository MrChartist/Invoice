/** "Edit as a sheet": one row per item name over two tables, checks, paste, save, undo (src/lib/item-sheet.ts). */
import { resetStorage } from './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createViaStore, installSettings } from './helpers/world.ts';
import { localDb } from '../src/lib/localDb.ts';
import { blankStockItem, stockDb } from '../src/lib/inventory.ts';
import { todayInput } from '../src/lib/utils.ts';
import { UNITS } from '../src/types/invoice.ts';
import { isAccessDeniedError, setActorProvider } from '../src/lib/access.ts';
import { setTable } from '../src/lib/storage.ts';
import {
  cleanCell, filterSheet, loadSheet, pasteBlock, putCell, saveSheet, sheetErrors, undoSheetSave, type Drafts, type SheetField,
} from '../src/lib/item-sheet.ts';

const U = [...UNITS];
const today = todayInput();
const row = (name: string) => loadSheet().find((r) => r.values.name === name)!;
const typed = (cells: [string, SheetField, string][]): Drafts => cells.reduce<Drafts>((d, [n, f, v]) => putCell(d, row(n), f, v, U), {});
const errs = (d: Drafts) => sheetErrors(loadSheet(), d, U, today);
const stock = (name: string) => stockDb.items().find((i) => i.name === name);
const cat = (name: string) => localDb.items.getAll().find((i) => i.name === name);

beforeEach(() => {
  resetStorage();
  installSettings();
  stockDb.saveItem(blankStockItem({ id: 's1', name: 'Soap', hsn: '3401', unit: 'NOS', sale_rate: 40, tax_rate: 18, reorder_level: 5, standard_costs: [{ from: '2024-04-01', rate: 30 }] }));
  stockDb.saveItem(blankStockItem({ id: 's2', name: 'Oil', unit: 'LTR', track_stock: false }));
  localDb.items.upsertMany([
    { name: 'soap', type: 'Product', hsn: '3401', unit: 'NOS', rate: 42, tax_rate: 18, barcode: '890' },
    { name: 'Repair', type: 'Service', hsn: '', unit: 'HRS', rate: 500 },
  ] as never);
});

test('one row per name: stock and list matched, list-only items too, the rate bills use is shown', () => {
  const rows = loadSheet();
  assert.deepEqual(rows.map((r) => r.values.name), ['Oil', 'Repair', 'Soap']);
  assert.equal(row('Soap').values.sale, '42');
  assert.equal(row('Soap').differs.sale, '40');
  assert.equal(row('Soap').values.cost, '30');
  assert.deepEqual(row('Repair').lock, { cost: 'notStock', low: 'notStock' });
  assert.deepEqual(row('Oil').lock, { low: 'notTracked' });
});

test('typed and pasted values are tidied', () => {
  assert.equal(cleanCell('sale', '₹1,25,000.50'), '125000.5');
  assert.equal(cleanCell('sale', 'Rs. 12'), '12');
  assert.equal(cleanCell('tax', ' 18 %'), '18');
  assert.equal(cleanCell('hsn', '8517 13 00'), '85171300');
  assert.equal(cleanCell('unit', 'kg.', U), 'KG');
  assert.equal(cleanCell('sale', 'abc'), 'abc');
});

test('errors name the cell and only stop their own row', () => {
  const d = typed([['Soap', 'hsn', '34011'], ['Soap', 'tax', '17'], ['Oil', 'sale', '-3'], ['Oil', 'unit', 'bucket'], ['Repair', 'tax', '18']]);
  assert.deepEqual(errs(d), { 's:s1': { hsn: 'hsnDigits', tax: 'gstSlab' }, 's:s2': { sale: 'negative', unit: 'unitUnknown' } });
  const res = saveSheet(d);
  assert.equal(res.cells, 1);
  assert.equal(cat('Repair')?.tax_rate, 18);
  assert.equal(stock('Soap')?.hsn, '3401');
});

test('names stay unique: a clash stops the row, a swap is fine, a blocked row keeps its old name taken', () => {
  assert.equal(errs(typed([['Oil', 'name', 'REPAIR']]))['s:s2'].name, 'nameTwice');
  assert.deepEqual(errs(typed([['Oil', 'name', 'Soap'], ['Soap', 'name', 'Oil']])), {});
  const d = typed([['Oil', 'name', 'Soap'], ['Soap', 'name', 'Oil'], ['Soap', 'tax', '17']]);
  assert.equal(errs(d)['s:s2'].name, 'nameTwice');
  assert.equal(errs(typed([['Oil', 'name', ' ']]))['s:s2'].name, 'nameBlank');
});

test('a save writes both tables, keeps the rest of each row, and undo puts everything back', () => {
  const before = JSON.stringify([stockDb.items(), localDb.items.getAll()]);
  const res = saveSheet(typed([['Soap', 'name', 'Bath soap'], ['Soap', 'sale', '45'], ['Soap', 'hsn', '34011110'], ['Soap', 'cost', '33'], ['Soap', 'low', '12'], ['Oil', 'tax', '5']]));
  assert.deepEqual([res.cells, res.items], [6, 2]);
  const s = stock('Bath soap')!;
  assert.deepEqual([s.id, s.sale_rate, s.hsn, s.reorder_level, s.aliases], ['s1', 45, '34011110', 12, ['Soap']]);
  assert.deepEqual(s.standard_costs, [{ from: '2024-04-01', rate: 30 }, { from: today, rate: 33 }]);
  const c = cat('Bath soap')!;
  assert.deepEqual([c.rate, c.hsn, c.barcode], [45, '34011110', '890']);
  assert.equal(localDb.items.getAll().length, 2, 'a stock-only item gets no new list entry');
  undoSheetSave(res.undo);
  assert.deepEqual(JSON.parse(JSON.stringify([stockDb.items(), localDb.items.getAll()])), JSON.parse(before));
});

test('typing the saved value back is no change, unless the two tables disagree', () => {
  assert.deepEqual(typed([['Soap', 'tax', '18%']]), {});
  const d = typed([['Soap', 'sale', '42']]);
  saveSheet(d);
  assert.equal(stock('Soap')?.sale_rate, 42);
  assert.deepEqual(row('Soap').differs, {});
});

test('clearing HSN and GST leaves the item without them', () => {
  saveSheet(typed([['Soap', 'hsn', ''], ['Soap', 'tax', '']]));
  assert.equal('hsn' in stock('Soap')!, false);
  assert.equal('tax_rate' in cat('soap')!, false);
  assert.deepEqual(filterSheet(loadSheet(), {}, {}, '', 'noHsn').length, 3);
});

test('a pasted block fills from the chosen cell and leaves locked cells and overflow out', () => {
  const rows = loadSheet(); // Oil, Repair, Soap
  const r = pasteBlock({}, rows, 1, 5, [['100', '3'], ['31', '7'], ['9', '9']], U);
  assert.deepEqual(r.drafts, { 's:s1': { cost: '31', low: '7' } });
  assert.deepEqual([r.put, r.skipped], [2, 4]);
});

test('MRP-less items keep their computed rate', () => {
  setTable('items_catalog', localDb.items.getAll().map((i) => (i.name === 'soap' ? { ...i, mrp: 50, mrp_less_percent: 10, rate: 45 } : i)));
  assert.deepEqual(typed([['Soap', 'sale', '99']]), {});
});

test('a saved invoice is not touched', () => {
  createViaStore({ date: '2026-06-10', due: '2026-06-24', lines: [{ qty: 1, rate: 42, name: 'Soap', hsn: '3401', tax: 18 }] });
  const before = JSON.stringify(localDb.invoices.getAll());
  saveSheet(typed([['Soap', 'name', 'Bath soap'], ['Soap', 'sale', '99'], ['Soap', 'tax', '5']]));
  assert.equal(JSON.stringify(localDb.invoices.getAll()), before);
});

test('a viewer cannot save the sheet, and nothing is half written', () => {
  const d = typed([['Soap', 'sale', '99']]);
  setActorProvider(() => ({ id: 'u2', name: 'Asha', role: 'viewer' }));
  try {
    assert.throws(() => saveSheet(d), isAccessDeniedError);
  } finally {
    setActorProvider(null);
  }
  assert.equal(stock('Soap')?.sale_rate, 40);
});

test('2,000 items: load, check and save are quick', () => {
  setTable('stock_items', Array.from({ length: 2000 }, (_, i) => blankStockItem({ id: `x${i}`, name: `Item ${i}` })));
  let d: Drafts = {};
  const rows = loadSheet();
  const t0 = performance.now();
  d = pasteBlock(d, rows, 0, 1, rows.map(() => ['3401', '18']), U).drafts;
  assert.deepEqual(sheetErrors(rows, d, U, today), {});
  assert.equal(saveSheet(d).items, 2001); // 2,000 stock items and Repair (the soap entry already holds these values)
  assert.ok(performance.now() - t0 < 3000);
});
