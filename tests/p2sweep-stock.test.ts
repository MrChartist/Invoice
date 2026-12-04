/**
 * LOOP §7 P2 sweep, stock: a bill line made from a GRN may be typed in another unit (boxes on the GRN, pieces on the
 * bill, `unit_factor`). Billed quantity is counted in base units and shown back in the GRN line's own unit.
 */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billedByGrnLine, grnStatus } from '../src/lib/receipt-notes.ts';
import type { PurchaseRecord, ReceiptNote } from '../src/types/purchases.ts';

const grn = (unit_factor?: number): ReceiptNote => ({
  id: 'g', kind: 'GRN', number: 'GRN/1', date: '2026-04-01', vendor_name: 'A',
  lines: [{ id: 'gl1', name: 'Pens', quantity: 10, rate: 120, tax_rate: 0, unit: 'BOX', ...(unit_factor ? { unit_factor } : {}) }],
}) as ReceiptNote;
const bill = (quantity: number, unit_factor?: number, extra: object = {}) => ({
  id: `b${quantity}`, number: 'B', date: '2026-04-02', vendor_name: 'A', status: 'unpaid',
  lines: [{ id: 'l', name: 'Pens', quantity, rate: 10, tax_rate: 0, grn_line_id: 'gl1', ...(unit_factor ? { unit_factor } : {}), ...extra }],
}) as unknown as PurchaseRecord;

test('billedByGrnLine counts base units (quantity × unit factor; free units too)', () => {
  assert.equal(billedByGrnLine([bill(24, 1)]).get('gl1'), 24);
  assert.equal(billedByGrnLine([bill(2, 12)]).get('gl1'), 24);
  assert.equal(billedByGrnLine([bill(2, 12, { free_qty: 1 })]).get('gl1'), 36);
});

test('grnStatus: 10 boxes of 12 received, 60 pieces billed = 5 boxes billed, 5 pending (not 0)', () => {
  const st = grnStatus(grn(12), [bill(60)], []);
  assert.equal(st.lines[0].billed, 5);
  assert.equal(st.lines[0].pending, 5);
  assert.equal(st.state, 'Partly billed');
  assert.equal(st.pendingValue, 600);
  // all 120 pieces billed
  assert.equal(grnStatus(grn(12), [bill(120)], []).state, 'Billed');
  // the same unit on both (the common case) is unchanged
  const same = grnStatus(grn(), [bill(4)], []);
  assert.deepEqual([same.lines[0].billed, same.lines[0].pending, same.state], [4, 6, 'Partly billed']);
  // GRN in boxes, bill in boxes (both carry the factor)
  assert.equal(grnStatus(grn(12), [bill(10, 12)], []).state, 'Billed');
});
