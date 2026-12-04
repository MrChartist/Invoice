/**
 * Loop 10 (gstr lane): GSTR-1 / GSTR-3B defects found in review, each guarded here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGstReport, type ReportPeriod } from '../src/lib/gst-reports.ts';
import { buildSummaryHtml } from '../src/lib/gstr-json.ts';
import { gstinChecksumChar } from '../src/lib/gstin.ts';

const g = (first14: string) => first14 + gstinChecksumChar(first14);
const FILER = g('27AAAAA0000A1Z');
const DELHI = g('07BBBBB1111B1Z');
const PERIOD: ReportPeriod = { kind: 'month', fyStart: 2025, month: 4 };

let seq = 0;
const item = (name: string, qty: number, rate: number, tax: number, hsn = '9983') =>
  ({ id: `i${++seq}`, name, type: 'service', hsn, unit: 'NOS', quantity: qty, rate, tax_rate: tax, amount: qty * rate });
const inv = (over: Record<string, unknown>) =>
  ({
    id: `d${++seq}`, invoice_number: `INV/FY25-26/${String(seq).padStart(4, '0')}`, doc_type: 'TAX_INVOICE', issue_date: '2025-04-05',
    status: 'Sent', currency: 'INR', client: { name: 'Buyer' }, sender: { companyGstin: FILER, stateCode: '27' }, items: [],
    gst_mode: 'CGST_SGST', place_of_supply: '27', reverse_charge: false, discount_type: 'PERCENT', discount_rate: 0, tax_rate: 0,
    shipping: 0, other_charges: 0, round_off_enabled: false, amount_paid: 0, ...over,
  }) as any;

test('3B: cess on a reverse-charge purchase is counted once in 3.1(d) and in the cash cess', () => {
  const r = buildGstReport([], [
    { bill_date: '2025-04-06', vendor_name: 'GTA', taxable: 2000, cgst: 140, sgst: 140, cess_amount: 300, reverse_charge: true, itc_eligible: true },
    { bill_date: '2025-04-07', vendor_name: 'Cloud Inc', taxable: 1000, igst: 180, cess_amount: 50, import_type: 'SERVICES', itc_eligible: true },
  ], { period: PERIOD, gstin: FILER });
  const b = r.gstr3b;
  assert.deepEqual(b.outward.inwardRcm, { taxable: 3000, igst: 180, cgst: 140, sgst: 140, cess: 350 });
  assert.equal(b.itc.availableRcm.cess, 300);
  assert.equal(b.itc.importServices.cess, 50);
  // No outward cess: all reverse-charge cess is paid in cash, once.
  assert.equal(b.payment.cess, 350);
});

test('3B: a nil line on an outward reverse-charge invoice is 3.1(c), as GSTR-1 Table 8 has it', () => {
  const r = buildGstReport([
    inv({ gst_mode: 'IGST', place_of_supply: '07', reverse_charge: true, client: { name: 'Delhi Co', gstin: DELHI },
      items: [item('Transport', 1, 1000, 18), item('Exempt leg', 1, 500, 0)] }),
  ], [], { period: PERIOD, gstin: FILER });
  assert.deepEqual(r.gstr1.nil, [{ type: 'INTRB2B', nil: 500, exempt: 0, nonGst: 0 }]);
  assert.deepEqual(r.gstr3b.outward.nilExempt, { inter: 500, intra: 0 });
  assert.equal(r.gstr3b.outwardRcmTaxable, 1000);
  assert.equal(r.gstr3b.outward.taxable.taxable, 0);
});

test('3B: a supplier note on an import of goods reduces 4A(1)', () => {
  const r = buildGstReport([], [
    { id: 'ig', bill_date: '2025-04-04', vendor_name: 'Shenzhen Co', taxable: 10000, igst: 1800, import_type: 'GOODS', itc_eligible: true },
  ], {
    period: PERIOD, gstin: FILER,
    purchaseNotes: [{ id: 'n1', note_number: 'DN/1', date: '2025-04-20', vendor_name: 'Shenzhen Co', taxable: 1000, igst: 180, total: 1180, itc_eligible: true, import_type: 'GOODS' } as any],
  });
  assert.deepEqual(r.gstr3b.itc.importGoods, { igst: 1620, cgst: 0, sgst: 0, cess: 0 });
  assert.equal(r.gstr3b.itc.net.igst, 1620);
});

test('GSTR-1: a large inter-state Bill of Supply to an unregistered buyer is Table 8 only, with no B2CL warning', () => {
  const r = buildGstReport([
    inv({ doc_type: 'BILL_OF_SUPPLY', gst_mode: 'IGST', place_of_supply: '29', exempt_kind: 'EXEMPT', items: [item('Exempt goods', 1, 300000, 0, '0401')] }),
  ], [], { period: PERIOD, gstin: FILER });
  assert.equal(r.gstr1.b2cl.length, 0);
  assert.deepEqual(r.gstr1.nil, [{ type: 'INTRB2C', nil: 0, exempt: 300000, nonGst: 0 }]);
  assert.ok(!r.issues.some((i) => i.code === 'B2CL_REVIEW'));
});

test('summary HTML: notes row nets credit notes (negative) against debit notes', () => {
  const r = buildGstReport([
    inv({ doc_type: 'CREDIT_NOTE', gst_mode: 'IGST', place_of_supply: '07', client: { name: 'Delhi Co', gstin: DELHI }, items: [item('Rebate', 1, 1000, 18)] }),
    inv({ doc_type: 'DEBIT_NOTE', gst_mode: 'IGST', place_of_supply: '07', client: { name: 'Delhi Co', gstin: DELHI }, items: [item('Extra', 1, 400, 18)] }),
  ], [], { period: PERIOD, gstin: FILER });
  assert.equal(r.gstr1.cdnr.length, 2);
  const html = buildSummaryHtml(r, 'April 2025');
  const row = /<tr><td>Credit \/ debit notes[^<]*<\/td><td class="n">(\d+)<\/td><td class="n">([^<]+)<\/td><td class="n">([^<]+)<\/td>/.exec(html);
  assert.ok(row, 'notes row present');
  assert.equal(row[1], '2');
  assert.equal(row[2], '-600.00');
  assert.equal(row[3], '-108.00');
  assert.equal(r.gstr1.totals.taxable, -600);
});
