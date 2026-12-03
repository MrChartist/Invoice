/**
 * Loop 10 batch 2b (exports lane): GST / statutory export defects found in review, each guarded here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconMonthly } from '../src/lib/gst-recon-monthly.ts';
import { gstinChecksumChar } from '../src/lib/gstin.ts';

const g = (first14: string) => first14 + gstinChecksumChar(first14);
const FILER = g('27AAAAA0000A1Z');
const SUPPLIER = g('27CCCCC2222C1Z');

test('monthly recon: a supplier credit note reduces the books ITC as it reduces 3B 4C (books callback is gross)', () => {
  const bill = { id: 'b1', bill_date: '2025-04-04', vendor_name: 'Paper Co', vendor_gstin: SUPPLIER, taxable: 10000, cgst: 900, sgst: 900, itc_eligible: true };
  const note = { id: 'n1', kind: 'SUPPLIER_CN', note_number: 'DN/FY25-26/0001', date: '2025-04-20', vendor_name: 'Paper Co', vendor_gstin: SUPPLIER,
    taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, itc_eligible: true, lines: [], reason: 'DISCOUNT', goods_returned: false } as any;
  // A note the bill claimed no ITC on reverses nothing.
  const noItc = { ...note, id: 'n2', itc_eligible: false, cgst: 9, sgst: 9, total: 118 };
  const rows = reconMonthly([], [bill], {
    fyStart: 2025, gstin: FILER, filerStateCode: '27', upTo: '2025-05-31',
    purchaseNotes: [note, noItc],
    // As the GST page passes it: books `gstSummary` ITC, gross of supplier notes (9C splits them out).
    books: (from) => ({ tax: 0, itc: from === '2025-04-01' ? 1800 : 0 }),
  });
  assert.equal(rows[0].itc3b, 1620);
  assert.equal(rows[0].itcBooks, 1620);
  assert.equal(rows[0].ok, true);
  assert.equal(rows[1].itcBooks, 0);
});
