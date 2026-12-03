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
  const pl = profitAndLoss({ ...EMPTY_BOOKS, invoices: [inv], transactions: [wo] } as BooksData, { from: '2026-04-01', to: '2027-03-31' });
  assert.ok(!pl.expenses.some((e) => e.category === 'Bad debts written off'));
  // A write-off on a live bill still posts.
  const live = buildLedger(ledgerInput({ invoices: [bill()] as BooksData['invoices'], transactions: [wo] as BooksData['transactions'] }));
  assert.ok(live.vouchers.find((v) => v.id === 'rcpt:p1'));
});
