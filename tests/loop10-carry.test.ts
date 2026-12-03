/**
 * Loop 10 batch 3 `carry` lane: the P2 carry-over list from batch 2b (docs/LOOP.md).
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { EMPTY_BOOKS, profitAndLoss, type BooksData } from '../src/lib/books.ts';
import { A, buildLedger, type LedgerInput } from '../src/lib/ledger/index.ts';
import type { InvoiceRecord, Payment } from '../src/types/invoice.ts';

beforeEach(() => resetStorage());

function ledgerInput(over: Partial<LedgerInput> = {}): LedgerInput {
  return { ...EMPTY_BOOKS, userAccounts: [], manual: [], assets: [], today: '2026-12-31', ...over };
}

const bill = (over: Partial<InvoiceRecord> = {}): InvoiceRecord => ({
  id: 'i1', status: 'Sent', doc_type: 'INVOICE', invoice_number: 'INV/FY26-27/0001', issue_date: '2026-10-05',
  client: { name: 'Acme' }, gst_mode: 'CGST_SGST', currency: 'INR', subtotal: 1000, taxable_value: 1000,
  cgst_amount: 90, sgst_amount: 90, igst_amount: 0, tax_amount: 180, total: 1180, amount_paid: 0,
  items: [{ id: 'l1', name: 'Widget', quantity: 1, rate: 1000, tax_rate: 18 }],
  ...over,
} as unknown as InvoiceRecord);

test('write-off row on a cancelled bill: the ledger and P&L leave it out, as Receivables does', () => {
  const inv = bill({ status: 'Cancelled' });
  const wo: Payment = { id: 'p1', invoice_id: 'i1', amount: 1180, method: 'Write-off', date: '2026-11-01', write_off: true };
  const led = buildLedger(ledgerInput({ invoices: [inv] as BooksData['invoices'], transactions: [wo] as BooksData['transactions'] }));
  assert.equal(led.vouchers.find((v) => v.id === 'rcpt:p1'), undefined);
  assert.ok(!led.vouchers.some((v) => v.lines.some((l) => l.account === A.badDebts)));
  const pl = profitAndLoss({ ...EMPTY_BOOKS, invoices: [inv], transactions: [wo] } as BooksData, { start: '2026-04-01', end: '2027-03-31' });
  assert.ok(!pl.expenses.some((e) => e.category === 'Bad debts written off'));
  const plLive = profitAndLoss({ ...EMPTY_BOOKS, invoices: [bill()], transactions: [wo] } as BooksData, { start: '2026-04-01', end: '2027-03-31' });
  assert.ok(plLive.expenses.some((e) => e.category === 'Bad debts written off'));
  // A write-off on a live bill still posts.
  const live = buildLedger(ledgerInput({ invoices: [bill()] as BooksData['invoices'], transactions: [wo] as BooksData['transactions'] }));
  assert.ok(live.vouchers.find((v) => v.id === 'rcpt:p1'));
});

test('Books GST: a net-of-supplier-notes payable beside the gross one; the dashboard tile shows the net', async () => {
  const { gstSummary } = await import('../src/lib/books.ts');
  const { computeTiles } = await import('../src/lib/dashboard-tiles.ts');
  const sale = bill({ issue_date: '2026-10-05', subtotal: 2000, taxable_value: 2000, cgst_amount: 180, sgst_amount: 180, tax_amount: 360, total: 2360 } as Partial<InvoiceRecord>);
  const purchase = { id: 'b1', date: '2026-10-02', vendor_name: 'Supp', bill_number: 'S1', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, itc_eligible: true, status: 'Unpaid' };
  const note = { id: 'n1', kind: 'SUPPLIER_CN', note_number: 'DN/FY26-27/0001', date: '2026-10-20', purchase_id: 'b1', vendor_name: 'Supp', supplier_note_number: 'SCN1', reason: 'DISCOUNT', goods_returned: false, lines: [], taxable: 100, cgst: 9, sgst: 9, igst: 0, total: 118, itc_eligible: true };
  const data = { ...EMPTY_BOOKS, invoices: [sale], purchases: [purchase], purchaseReturns: [note] } as unknown as BooksData;
  const g = gstSummary(data, { start: '2026-10-01', end: '2026-10-31' } as never);
  assert.equal(g.netPayable, 180); // gross: 9C reads it
  assert.equal(g.noteItc, 18);
  assert.equal(g.netPayableNet, 198);
  const tiles = computeTiles({ books: data, branches: [] } as never, '2026-10-25');
  assert.equal(tiles.gstDue.payable, 198);
});
