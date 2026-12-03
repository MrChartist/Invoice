/**
 * Loop 10 batch 2b (exports lane): GST / statutory export defects found in review, each guarded here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconMonthly } from '../src/lib/gst-recon-monthly.ts';
import { buildGstReport, toUqc, type ReportPeriod } from '../src/lib/gst-reports.ts';
import { mapUnitToUqc } from '../src/lib/einvoice.ts';
import { gstinChecksumChar } from '../src/lib/gstin.ts';

const g = (first14: string) => first14 + gstinChecksumChar(first14);
const FILER = g('27AAAAA0000A1Z');
const SUPPLIER = g('27CCCCC2222C1Z');
const PERIOD: ReportPeriod = { kind: 'month', fyStart: 2025, month: 4 };

let seq = 0;
const line = (name: string, qty: number, rate: number, tax: number, hsn = '8471', unit = 'NOS') =>
  ({ id: `l${++seq}`, name, type: 'goods', hsn, unit, quantity: qty, rate, tax_rate: tax, amount: qty * rate });
const doc = (over: Record<string, unknown>) =>
  ({
    id: `d${++seq}`, invoice_number: `INV/FY25-26/${String(seq).padStart(4, '0')}`, doc_type: 'TAX_INVOICE', issue_date: '2025-04-05',
    status: 'Sent', currency: 'INR', client: { name: 'Buyer' }, sender: { companyGstin: FILER, stateCode: '27' }, items: [],
    gst_mode: 'CGST_SGST', place_of_supply: '27', reverse_charge: false, discount_type: 'PERCENT', discount_rate: 0, tax_rate: 0,
    shipping: 0, other_charges: 0, round_off_enabled: false, amount_paid: 0, ...over,
  }) as any;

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

test('HSN summary: a goods unit the e-Invoice / e-Way send as a UQC is that UQC in Table 12 too, not OTH', () => {
  for (const u of ['G', 'GM', 'GRAM', 'TON', 'TONNE', 'QTL', 'DOZ', 'BAG', 'PAIR', 'PACK', 'ROLL', 'ML', 'LITRE', 'L', 'M', 'SQM', 'CTN', 'UNIT', 'PIECE', 'KILOGRAM', 'MTS', 'BTL', 'CBM']) {
    assert.equal(toUqc(u, '1001'), mapUnitToUqc(u), u);
  }
  // Unchanged: empty unit, unknown unit, time units, SAC.
  assert.equal(toUqc('', '1001'), 'NOS');
  assert.equal(toUqc('CRT', '1001'), 'OTH');
  assert.equal(toUqc('HRS', '1001'), 'OTH');
  assert.equal(toUqc('TON', '998314'), 'NA');
  const r = buildGstReport([doc({ items: [line('Cement', 2, 5000, 28, '2523', 'Tonne')] })], [], { period: PERIOD, gstin: FILER });
  assert.deepEqual(r.gstr1.hsn.map((h) => [h.uqc, h.qty]), [['TON', 2]]);
});

test('HSN summary: a value-only credit note (no goods back) lowers the value, not the quantity', () => {
  const sale = doc({ id: 's1', items: [line('Rice', 100, 50, 5, '1006', 'KGS')] });
  const discount = doc({ id: 'c1', doc_type: 'CREDIT_NOTE', invoice_number: 'CN/FY25-26/0001', goods_returned: false, items: [line('Rice', 100, 2, 5, '1006', 'KGS')] });
  const ret = doc({ id: 'c2', doc_type: 'CREDIT_NOTE', invoice_number: 'CN/FY25-26/0002', goods_returned: true, items: [line('Rice', 10, 50, 5, '1006', 'KGS')] });
  const r = buildGstReport([sale, discount, ret], [], { period: PERIOD, gstin: FILER });
  assert.deepEqual(r.gstr1.hsn.map((h) => [h.uqc, h.qty, h.taxable]), [['KGS', 90, 4300]]);
  // A note made from the "Discount" reason (no flag stored) is value-only as well.
  const legacy = doc({ id: 'c3', doc_type: 'CREDIT_NOTE', invoice_number: 'CN/FY25-26/0003', items: [line('Rice', 100, 2, 5, '1006', 'KGS')] });
  const links = [{ from_id: 's1', to_id: 'c3', relation: 'credit_note', reason: 'Discount' }] as any;
  const r2 = buildGstReport([sale, legacy], [], { period: PERIOD, gstin: FILER, links });
  assert.deepEqual(r2.gstr1.hsn.map((h) => [h.qty, h.taxable]), [[100, 4800]]);
});

test('GSTR-1: a live credit note against a cancelled invoice is flagged (its GST would be reversed twice)', () => {
  const sale = doc({ id: 'x1', status: 'Cancelled', items: [line('Desk', 1, 1000, 18)] });
  const note = doc({ id: 'x2', doc_type: 'CREDIT_NOTE', invoice_number: 'CN/FY25-26/0009', items: [line('Desk', 1, 1000, 18)] });
  const links = [{ from_id: 'x1', to_id: 'x2', relation: 'credit_note' }] as any;
  const r = buildGstReport([sale, note], [], { period: PERIOD, gstin: FILER, links });
  const hit = r.issues.find((i) => i.code === 'NOTE_ON_CANCELLED');
  assert.ok(hit, 'flagged');
  assert.equal(hit!.severity, 'error');
  assert.equal(hit!.invoiceId, 'x2');
  // A cancelled note against a cancelled invoice is fine.
  const r2 = buildGstReport([sale, { ...note, status: 'Cancelled' }], [], { period: PERIOD, gstin: FILER, links });
  assert.equal(r2.issues.some((i) => i.code === 'NOTE_ON_CANCELLED'), false);
});

test('GSTR-1A JSON: a B2CS difference carries its cess (it was always written as 0)', async () => {
  const { gstr1aDiff, snapshotFromReport } = await import('../src/lib/gst-guards.ts');
  const { buildGstr1aJson } = await import('../src/lib/gstr1a-json.ts');
  const soda = (id: string, qty: number, cess = 12) => doc({ id, items: [{ ...line('Aerated drink', qty, 100, 28, '2202'), cess_rate: cess }] });
  const filed = buildGstReport([soda('a1', 10)], [], { period: PERIOD, gstin: FILER });
  assert.equal(filed.gstr1.b2cs[0].cess, 120);
  const snap = snapshotFromReport(filed.gstr1, filed.gstr3b.interStateUnreg, FILER);
  const now = buildGstReport([soda('a1', 10), soda('a2', 5)], [], { period: PERIOD, gstin: FILER });
  const json = buildGstr1aJson(gstr1aDiff(snap, now.gstr1), now.gstr1).json as { b2cs: { txval: number; csamt: number }[] };
  assert.deepEqual(json.b2cs.map((r) => [r.txval, r.csamt]), [[500, 60]]);
  // A cess-only change is a change too.
  const cessOnly = buildGstReport([soda('a1', 10, 15)], [], { period: PERIOD, gstin: FILER });
  assert.equal(gstr1aDiff(snap, cessOnly.gstr1).b2cs.length, 1);
  // A snapshot frozen before cess was kept: the difference stays without cess (unknown), as before.
  const legacy = { ...snap, b2cs: snap.b2cs.map((r) => ({ ...r, cess: undefined })) };
  const j2 = buildGstr1aJson(gstr1aDiff(legacy, now.gstr1), now.gstr1).json as { b2cs: { txval: number; csamt: number }[] };
  assert.deepEqual(j2.b2cs.map((r) => [r.txval, r.csamt]), [[500, 0]]);
});
