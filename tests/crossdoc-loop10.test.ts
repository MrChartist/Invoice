/**
 * Loop 10 `crossdoc` lane: one document's numbers must agree with another's (invoice vs ledger,
 * note vs invoice, conversions, advances, TDS / TCS, round-off, FX).
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { EMPTY_BOOKS, type BooksData } from '../src/lib/books.ts';
import { A, buildLedger, type LedgerInput, type LedgerVoucher } from '../src/lib/ledger/index.ts';
import { calcInputFromRecord, calculateInvoice } from '../src/lib/invoice-calc.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';

beforeEach(() => resetStorage());

function input(over: Partial<LedgerInput> = {}): LedgerInput {
  return { ...EMPTY_BOOKS, userAccounts: [], manual: [], assets: [], today: '2026-12-31', ...over };
}

/** A stored invoice whose money fields come from the calculator, as the editor saves them. */
function saved(over: Record<string, unknown>): InvoiceRecord {
  const base = {
    id: 'i1', status: 'Sent', doc_type: 'INVOICE', invoice_number: 'INV/FY26-27/0001', issue_date: '2026-10-05',
    client: { name: 'Acme' }, gst_mode: 'CGST_SGST', discount_type: 'PERCENT', discount_rate: 0, tax_rate: 18,
    shipping: 0, other_charges: 0, round_off_enabled: false, amount_paid: 0, currency: 'INR',
    items: [{ id: 'l1', name: 'Widget', quantity: 1, rate: 1000, tax_rate: 18 }],
    ...over,
  } as unknown as InvoiceRecord;
  const c = calculateInvoice(calcInputFromRecord(base));
  return {
    ...base, subtotal: c.subtotal, discount_amount: c.discount_amount, taxable_value: c.taxable_value, cgst_amount: c.cgst_amount,
    sgst_amount: c.sgst_amount, igst_amount: c.igst_amount, tax_amount: c.tax_amount, cess_amount: c.cess_amount,
    tcs_amount: c.tcs_amount, tds_amount: c.tds_amount, round_off: c.round_off, total: c.total,
  } as InvoiceRecord;
}

function lines(v: LedgerVoucher | undefined): Record<string, number> {
  assert.ok(v, 'voucher missing');
  const out: Record<string, number> = {};
  for (const l of v!.lines) out[l.account] = Math.round(((out[l.account] ?? 0) + (l.dr - l.cr) / 100) * 100) / 100;
  return out;
}

test('ledger: a negative "other charges" (less: adjustment) reduces freight income, it is not a 2x round-off', () => {
  const inv = saved({ other_charges: -50, round_off_enabled: false });
  assert.equal(inv.total, 1130);
  const led = buildLedger(input({ invoices: [inv] as BooksData['invoices'] }));
  const v = lines(led.vouchers.find((x) => x.id === 'sale:i1'));
  assert.equal(v[A.debtors], 1130);
  assert.equal(v[A.sales], -1000);
  assert.equal(v[A.freightOut], 50);
  assert.equal(v[A.roundOff], undefined);
});

test('ledger: TDS invoice, part credit note, rest paid: Sundry debtors = the Receivables report (0)', async () => {
  const { createViaStore, installSettings, reload } = await import('./helpers/world.ts');
  const { createCreditNote, readLinks } = await import('../src/lib/documents.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { buildReceivables } = await import('../src/lib/receivables.ts');
  const { loadLedger, closingBalances } = await import('../src/lib/ledger/index.ts');
  installSettings();
  const inv = createViaStore({ date: '2026-04-10', due: '2026-04-24', lines: [{ name: 'Audit fee', qty: 10, rate: 100 }], tds: { rate: 10 } });
  assert.equal(inv.total, 1180);
  assert.equal(inv.tds_amount, 100);
  createCreditNote(reload(inv.id), { reason: 'Discount', lines: [{ itemId: reload(inv.id).items[0].id, quantity: 5 }], date: '2026-04-12' });
  const rep0 = buildReceivables({ invoices: localDb.invoices.getAll(), payments: localDb.payments.getAll() as never, links: readLinks() }, { now: new Date(2026, 3, 30) });
  const due = rep0.parties[0]?.net ?? 0;
  assert.ok(due > 0);
  localDb.payments.record({ invoiceId: inv.id, amount: due, method: 'UPI', date: '2026-04-20' });
  assert.equal(reload(inv.id).status, 'Paid');
  const rep = buildReceivables({ invoices: localDb.invoices.getAll(), payments: localDb.payments.getAll() as never, links: readLinks() }, { now: new Date(2026, 3, 30) });
  assert.equal(rep.parties[0]?.net ?? 0, 0);
  const led = loadLedger();
  assert.deepEqual(led.warnings, []);
  assert.equal(closingBalances(led, '2026-04-30').get(A.debtors) ?? 0, 0);
});

test('an invoice with a live credit / debit note cannot be cancelled (its GST would be reversed twice); notes first', async () => {
  const { createViaStore, installSettings, reload } = await import('./helpers/world.ts');
  const docs = await import('../src/lib/documents.ts');
  installSettings();
  const inv = createViaStore({ date: '2026-04-10', due: '2026-04-24', lines: [{ name: 'Bracket', qty: 10, rate: 100 }] });
  const cn = docs.createCreditNote(reload(inv.id), { reason: 'Discount', lines: [{ itemId: reload(inv.id).items[0].id, quantity: 2 }], date: '2026-04-12' });
  const before = reload(inv.id).status;
  assert.throws(() => docs.cancelDocument(reload(inv.id), 'Raised in error'), /credit note/i);
  assert.equal(reload(inv.id).status, before);
  docs.cancelDocument(reload(cn.id), 'Raised in error');
  docs.cancelDocument(reload(inv.id), 'Raised in error');
  assert.equal(reload(inv.id).status, 'Cancelled');
  // The note cannot come back while its invoice is cancelled, and no debit note can be raised against it.
  assert.throws(() => docs.reinstateDocument(reload(cn.id)), /cancelled/i);
  assert.throws(() => docs.createDebitNote(reload(inv.id), { reason: 'Rate revision', lines: [{ name: 'Extra', quantity: 1, rate: 50 }], date: '2026-04-15' }), /cancelled/i);
  // Reinstate the invoice first, then the note.
  docs.reinstateDocument(reload(inv.id));
  assert.equal(docs.reinstateDocument(reload(cn.id)).status, 'Sent');
});

test('Tally XML: the customer TDS is posted on the receipt that clears total - credit notes - TDS, as in the ledger', async () => {
  const { buildTallyModel } = await import('../src/lib/tally-xml.ts');
  const inv = saved({ tds_enabled: true, tds_rate: 10 });
  assert.equal(inv.tds_amount, 100);
  const cn = { ...saved({ id: 'c1', doc_type: 'CREDIT_NOTE', invoice_number: 'CRN/FY26-27/0001', items: [{ id: 'l1', name: 'Widget', quantity: 0.5, rate: 1000, tax_rate: 18 }], tds_enabled: true, tds_rate: 10 }) };
  const pay = { id: 'p1', invoice_id: 'i1', amount: 490, method: 'UPI', date: '2026-10-20' };
  const links = [{ from_id: 'i1', to_id: 'c1', relation: 'credit_note' }];
  const { vouchers } = buildTallyModel({ invoices: [inv, cn], payments: [pay] as never, clients: [], items: [], purchases: [], vendors: [], books: { links } }, { companyName: 'Co' });
  const r = vouchers.find((x) => x.type === 'Receipt')!;
  const amt = (ledger: string) => r.entries.filter((e) => e.ledger === ledger).reduce((s, e) => s + (e.side === 'Cr' ? e.paise : -e.paise), 0);
  assert.equal(amt('TDS Receivable'), -10000);
  assert.equal(amt('Acme'), 59000);
});

test('debit note against a tax-inclusive invoice: the rate typed is the taxable rate the dialog shows', async () => {
  const { buildDebitNote } = await import('../src/lib/documents.ts');
  const inv = saved({ price_includes_tax: true, items: [{ id: 'l1', name: 'Widget', quantity: 1, rate: 1180, tax_rate: 18 }] });
  assert.equal(inv.taxable_value, 1000);
  const dn = buildDebitNote(inv, { lines: [{ name: 'Rate revision', quantity: 1, rate: 100, tax_rate: 18 }], reason: 'Rate revision' }, { id: 'd1', invoice_number: 'DBN/FY26-27/0001', today: '2026-10-20', dueDays: 14 });
  assert.equal(dn.taxable_value, 100);
  assert.equal(dn.tax_amount, 18);
  assert.equal(dn.total, 118);
});

test('receipt voucher: the TDS stamp follows the same rule as the ledger (credit notes lower the cash due)', async () => {
  const { stampVoucherTds } = await import('../src/lib/bill-allocation.ts');
  const inv = { id: 'i1', total: 1180, tds_amount: 100 } as never;
  const rows = [{ id: 'x', invoice_id: 'i1', amount: 490, method: 'Bank', date: '2026-04-20' }];
  const stamped = stampVoucherTds(rows as never, new Set(['x']), () => inv, () => new Map([['i1', 590]]));
  assert.equal((stamped[0] as { tds_amount?: number }).tds_amount, 100);
});

test('Tally XML: a negative "other charges" is a debit on the charges ledger, matching the ledger', async () => {
  const { buildTallyModel, voucherImbalance } = await import('../src/lib/tally-xml.ts');
  const inv = saved({ other_charges: -50 });
  const { vouchers } = buildTallyModel({ invoices: [inv], payments: [], clients: [], items: [], purchases: [], vendors: [] }, { companyName: 'Co' });
  const v = vouchers.find((x) => x.type === 'Sales')!;
  const amt = (ledger: string) => v.entries.filter((e) => e.ledger === ledger).reduce((s, e) => s + (e.side === 'Cr' ? e.paise : -e.paise), 0);
  assert.equal(amt('Freight and Other Charges'), -5000);
  assert.equal(amt('Round Off'), 0);
  assert.equal(voucherImbalance(v), 0);
});
