/** LOOP §7 P2 sweep, paper: leftovers of the batch 3 paper lane (GST layout TDS, roll pay QR, IGST slab table, refund POS). */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { paysOnPaper, showsSlabTable } from '../src/components/templates/paper-helpers.ts';
import { refundVoucherHtml } from '../src/lib/advances.ts';
import type { CalcTotals } from '../src/lib/invoice-calc.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';
import type { AdvanceRecord, AdvanceRefund } from '../src/types/advances.ts';

const src = (f: string) => readFileSync(new URL(`../src/components/templates/${f}`, import.meta.url), 'utf8');
const inv = (gst_mode: string) => ({ gst_mode }) as unknown as InvoiceRecord;
const tot = (p: Partial<CalcTotals>) => ({ tax_amount: 0, slabs: [], total: 0, balance_due: 0, amount_paid: 0, ...p }) as CalcTotals;
const two = [{ rate: 5 }, { rate: 18 }] as CalcTotals['slabs'];

test('GST layout: "Less: TDS" and the balance after TDS print like the other layouts (works bills keep theirs)', () => {
  const g = src('parts/GstBody.tsx');
  assert.match(g, /totals\.tds_amount > 0 && !invoice\.ra_deductions\?\.length && \(/);
  assert.match(g, /Less: TDS\{invoice\.tds_section && invoice\.tds_section !== 'CUSTOM' \? ` \(\$\{sectionText\(invoice\.tds_section, invoice\.issue_date, ACT_WORDS_PRINT\)\}\)` : ''\}/);
  assert.match(g, /\(totals\.amount_paid > 0 \|\| \(totals\.tds_amount > 0 && !invoice\.ra_deductions\?\.length\)\) && \(/);
  assert.match(g, /Balance due[\s\S]{0,160}money\(totals\.balance_due, cur\)/);
});

test('80 mm roll: no "Scan to pay" QR on a fully paid bill; a part-paid or unpaid bill keeps it', () => {
  assert.equal(paysOnPaper(tot({ total: 500, amount_paid: 500, balance_due: 0 })), false);
  assert.equal(paysOnPaper(tot({ total: 500, amount_paid: 450, balance_due: 0, tds_amount: 50 })), false);
  assert.equal(paysOnPaper(tot({ total: 500, amount_paid: 200, balance_due: 300 })), true);
  assert.equal(paysOnPaper(tot({ total: 500, balance_due: 500 })), true);
  assert.equal(paysOnPaper(tot({ total: 0, balance_due: 0 })), true, 'a zero bill is not "paid"');
  assert.match(src('parts/ReceiptBody.tsx'), /const upiUrl = qtyOnly \|\| !paysOnPaper\(totals\) \? '' : buildUpiUrl\(sender\);/);
});

test('per-slab table: an IGST bill with several rates gets one too (CGST / SGST and single tax as before)', () => {
  assert.equal(showsSlabTable(inv('IGST'), tot({ tax_amount: 23, slabs: two })), true);
  assert.equal(showsSlabTable(inv('CGST_SGST'), tot({ tax_amount: 23, slabs: two })), true);
  assert.equal(showsSlabTable(inv('SINGLE'), tot({ tax_amount: 23, slabs: two })), true);
  assert.equal(showsSlabTable(inv('IGST'), tot({ tax_amount: 5, slabs: [{ rate: 5 }] as CalcTotals['slabs'] })), false, 'one rate: no table');
  assert.equal(showsSlabTable(inv('IGST'), tot({ tax_amount: 0, slabs: two })), false, 'no tax: no table');
  assert.equal(showsSlabTable(inv('NONE'), tot({ tax_amount: 23, slabs: two })), false);
  assert.match(src('parts/FooterBlocks.tsx'), /if \(!showsSlabTable\(invoice, totals\)\) return null;/);
});

test('refund voucher prints an export place of supply as "96 (Other Countries)", a State as "27 (Maharashtra)"', () => {
  const adv = (pos: string) => ({
    id: 'a', number: 'ADV/FY26-27/0001', date: '2026-06-01', client: { name: 'Acme' }, place_of_supply: pos, supply: 'services',
    tax_rate: 0, amount: 1000, method: 'Bank', tax: { applies: false }, created_at: '',
  }) as unknown as AdvanceRecord;
  const r = { id: 'r', number: 'RFV/FY26-27/0001', date: '2026-06-10', amount: 1000, method: 'Bank' } as unknown as AdvanceRefund;
  assert.match(refundVoucherHtml(adv('96'), r), /<th>Place of supply<\/th><td>96 \(Other Countries\)<\/td>/);
  assert.match(refundVoucherHtml(adv('99'), r), /<td>96 \(Other Countries\)<\/td>/);
  assert.match(refundVoucherHtml(adv('27'), r), /<td>27 \(Maharashtra\)<\/td>/);
});
