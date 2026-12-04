/**
 * Loop 10 batch 2b, lane `stock`: defects found in the stock engine and its readers.
 *
 *  S1 a kit line left unselected (optional / alternative) still issued the kit's components;
 *  S2 issue checks demanded serials / a batch for an unselected optional line (blocked the invoice);
 *  S3 the shortfall warning counted unselected lines and agency lots;
 *  S4 a GRN line billed as paid + free units stayed "Partly billed" (free units pending, offered again for
 *     billing or rejection although the bill already brought them into stock);
 *  S5 bill checks counted serials per line unit and matched the line by name only (not the picked item).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeStock, shortfallsFromPositions, type InvoiceLike, type StockItem } from '../src/lib/inventory.ts';
import { billTrackingIssues, docTrackingIssues } from '../src/lib/stock-tracking.ts';
import { grnStatus, rejectionLinesFromGrn } from '../src/lib/receipt-notes.ts';
import { stockAgeing } from '../src/lib/stock-reports.ts';
import { saleLimitGate } from '../src/lib/pharma-gate.ts';
import type { Bom } from '../src/types/manufacturing.ts';
import type { InvoiceItem } from '../src/types/invoice.ts';
import type { PurchaseRecord, ReceiptNote } from '../src/types/purchases.ts';

const item = (over: Partial<StockItem>): StockItem => ({
  id: 'x', name: 'X', unit: 'NOS', track_stock: true, opening_qty: 0, opening_rate: 0, reorder_level: 0, ...over,
});
const line = (over: Partial<InvoiceItem>): InvoiceItem => ({ id: 'l1', name: 'X', type: 'product', quantity: 1, rate: 100, amount: 100, ...over });
const sale = (items: InvoiceItem[], over: Partial<InvoiceLike> = {}): InvoiceLike => ({
  id: 'inv1', doc_type: 'TAX_INVOICE', status: 'Sent', issue_date: '2026-06-10', invoice_number: 'INV/1', items, ...over,
} as InvoiceLike);

test('S1: an unselected optional kit line issues no components', () => {
  const bolt = item({ id: 'bolt', name: 'Bolt', opening_qty: 10, opening_rate: 5 });
  const kit = item({ id: 'kit', name: 'Bolt kit', track_stock: false, kit: true });
  const bom: Bom = { id: 'b1', item_id: 'kit', name: 'Std', batch_qty: 1, components: [{ id: 'c1', item_id: 'bolt', qty: 2 }] } as Bom;
  const inv = sale([line({ name: 'Bolt kit', quantity: 3, optional: true, selected: false })]);
  const pos = computeStock({ items: [bolt, kit], moves: [], invoices: [inv], kitBoms: [bom] });
  assert.equal(pos.find((p) => p.item.id === 'bolt')?.qty, 10);
  // A selected optional line is supplied: 3 kits × 2 bolts leave.
  const sel = sale([line({ name: 'Bolt kit', quantity: 3, optional: true, selected: true })]);
  const pos2 = computeStock({ items: [bolt, kit], moves: [], invoices: [sel], kitBoms: [bom] });
  assert.equal(pos2.find((p) => p.item.id === 'bolt')?.qty, 4);
});

test('S2: issue checks skip an unselected optional / alternative line', () => {
  const phone = item({ id: 'ph', name: 'Phone', track_serials: true, opening_qty: 2, opening_serials: ['A1', 'A2'] });
  const syrup = item({ id: 'sy', name: 'Syrup', track_batches: true });
  const doc = sale([
    line({ id: 'p', name: 'Phone', quantity: 1, optional: true, selected: false }),
    line({ id: 's', name: 'Syrup', quantity: 1, alt_group: 'A', selected: false }),
  ]);
  const input = {
    items: [phone, syrup], moves: [], invoices: [],
    purchases: [{ id: 'b', kind: 'PURCHASE', vendor_name: 'V', bill_number: 'B1', date: '2026-04-02', category: 'Purchases', lines: [{ id: 'bl', name: 'Syrup', quantity: 5, rate: 10, tax_rate: 0, batch_no: 'S1' }], taxable: 50, cgst: 0, sgst: 0, igst: 0, itc_eligible: false, total: 50, amount_paid: 0 } as PurchaseRecord],
  };
  const issues = docTrackingIssues(doc as Parameters<typeof docTrackingIssues>[0], input);
  assert.deepEqual(issues.errors, []);
});

test('S3: the shortfall warning leaves out unselected lines and agency lots', () => {
  const rice = item({ id: 'r', name: 'Rice', opening_qty: 1, opening_rate: 40 });
  const pos = computeStock({ items: [rice], moves: [], invoices: [] });
  const doc = { items: [
    line({ name: 'Rice', quantity: 5, optional: true, selected: false }),
    line({ id: 'l2', name: 'Rice', quantity: 5, arrival_id: 'ar1' } as Partial<InvoiceItem>),
  ] };
  assert.deepEqual(shortfallsFromPositions(doc, pos), []);
});

test('S4: a GRN line billed as paid + free is fully billed', () => {
  const grn: ReceiptNote = {
    id: 'g', kind: 'GRN', number: 'GRN/1', date: '2026-05-01', vendor_name: 'V',
    lines: [{ id: 'gl', name: 'Soap', quantity: 11, rate: 20, tax_rate: 18 }],
  } as ReceiptNote;
  const bill = {
    id: 'b', kind: 'PURCHASE', vendor_name: 'V', bill_number: 'B1', date: '2026-05-02', category: 'Purchases',
    lines: [{ id: 'bl', name: 'Soap', quantity: 10, free_qty: 1, rate: 22, tax_rate: 18, grn_line_id: 'gl' }],
    taxable: 220, cgst: 0, sgst: 0, igst: 0, itc_eligible: true, total: 260, amount_paid: 0,
  } as PurchaseRecord;
  const st = grnStatus(grn, [bill], [grn]);
  assert.equal(st.state, 'Billed');
  assert.equal(st.lines[0].billed, 11);
  assert.equal(st.pendingValue, 0);
  assert.deepEqual(rejectionLinesFromGrn(grn, [bill], [grn]), []);
});

test('S5: bill checks count serials in base units and match the picked item first', () => {
  const tv = item({ id: 'tv', name: 'TV 43', track_serials: true, track_batches: false });
  const input = { items: [tv], moves: [], invoices: [] };
  // 1 BOX of 2 = 2 serials.
  const ok = billTrackingIssues([{ name: 'TV 43', quantity: 1, unit_factor: 2, serials: ['S1', 'S2'] }], input);
  assert.deepEqual(ok, []);
  // A renamed line text still names the picked item: its serials are checked.
  const renamed = billTrackingIssues([{ name: 'Television 43 inch', item_id: 'tv', quantity: 2, serials: ['S1'] }], input);
  assert.equal(renamed.length, 1);
});

test('S7: an unselected optional line from an expiry godown does not block the sale', () => {
  const issues = saleLimitGate({ errors: [], expired: [], warnings: [] }, {
    doc_type: 'TAX_INVOICE',
    items: [{ name: 'Syrup', quantity: 1, godown_id: 'exp', optional: true, selected: false }],
  }, { nonSaleable: new Set(['exp']), godownName: () => 'Expiry', settings: { enabled: false } as never });
  assert.deepEqual(issues.errors, []);
});

test('S6: stock ageing after a sale before receipt holds only the closing quantity', () => {
  const soap = item({ id: 's', name: 'Soap' });
  const inv = sale([line({ name: 'Soap', quantity: 4 })], { issue_date: '2026-04-05' });
  const bill = {
    id: 'b', kind: 'PURCHASE', vendor_name: 'V', bill_number: 'B1', date: '2026-04-10', category: 'Purchases',
    lines: [{ id: 'bl', name: 'Soap', quantity: 10, rate: 20, tax_rate: 0 }],
    taxable: 200, cgst: 0, sgst: 0, igst: 0, itc_eligible: false, total: 200, amount_paid: 0,
  } as PurchaseRecord;
  const pos = computeStock({ items: [soap], moves: [], invoices: [inv], purchases: [bill] });
  assert.equal(pos[0].qty, 6);
  const [row] = stockAgeing(pos, '2026-04-20', [30]);
  assert.equal(row.qty.reduce((s, q) => s + q, 0), 6);
});
