/**
 * Loop 10 (money lane): receivables / payments defects, each proved by a failing case first.
 *  1. An advance offered / applied against a bill a linked credit note already settled (over-settlement).
 *  2. Bad-debt write-offs (no receipt number) pushed the next RCPT number up, leaving a gap.
 *  3. The WhatsApp statement listed an advance adjustment (moves no money) as "-₹0.00".
 *  4. The statement ageing strip aged the held part of an RA bill as overdue (Receivables keeps it Not due).
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { applyAdvance, invoiceOpen, saveAdvance, type AdvanceInput } from '../src/lib/advances.ts';
import { localDb } from '../src/lib/localDb.ts';
import { KEYS, SINGLETON_KEYS, setJson, setTable } from '../src/lib/storage.ts';
import { nextReceiptNumber } from '../src/lib/series-counters.ts';
import { receiptNumber } from '../src/lib/receipts.ts';
import { buildLedger, buildStatementText, type PartyReceivable } from '../src/lib/receivables.ts';
import { ageingStrip } from '../src/lib/statement-styles.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';

const CLIENT = { id: 'c1', name: 'Beta Services' };
const TODAY = '2026-03-31';

beforeEach(() => {
  resetStorage();
  setJson(SINGLETON_KEYS.settings, {
    profiles: [{ id: 'p1', companyName: 'Mr Chartist', companyGstin: '27AAPFU0939F1ZV', stateCode: '27' }],
    activeProfileId: 'p1',
    onboarded: true,
  });
});

function doc(over: Partial<InvoiceRecord>): InvoiceRecord {
  return {
    id: 'I1', invoice_number: 'INV/FY25-26/0001', doc_type: 'INVOICE', status: 'Sent', issue_date: '2025-06-05', due_date: '2025-06-20',
    currency: 'INR', client: { ...CLIENT } as InvoiceRecord['client'], sender: { companyName: 'Mr Chartist', stateCode: '27' },
    place_of_supply: '27', gst_mode: 'CGST_SGST', items: [], discount_type: 'PERCENT', discount_rate: 0, tax_rate: 0,
    shipping: 0, other_charges: 0, round_off_enabled: false, subtotal: 10000, discount_amount: 0, taxable_value: 10000,
    cgst_amount: 0, sgst_amount: 0, igst_amount: 0, tax_amount: 0, round_off: 0, total: 10000, amount_paid: 0, balance_due: 10000,
    ...over,
  } as InvoiceRecord;
}

const adv = (amount: number): AdvanceInput => ({
  date: '2025-05-10', client: { ...CLIENT }, place_of_supply: '27', supply: 'services', tax_rate: 0, amount, method: 'Bank transfer',
});

test('1. invoiceOpen and applyAdvance leave out what a linked credit note settled', () => {
  setTable(KEYS.invoices, [
    doc({}),
    doc({ id: 'CN1', invoice_number: 'CN/FY25-26/0001', doc_type: 'CREDIT_NOTE', total: 4000, balance_due: 4000, subtotal: 4000, taxable_value: 4000 }),
  ]);
  setTable('doc_links', [{ id: 'l1', from_id: 'I1', to_id: 'CN1', relation: 'credit_note' }]);
  const inv = localDb.invoices.getById('I1')!;
  assert.equal(invoiceOpen(inv), 6000, '10,000 billed, 4,000 credited');
  const a = saveAdvance(adv(9000), { today: TODAY });
  assert.throws(() => applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 9000 }, { today: TODAY }), /only ₹6,000\.00 left/);
  applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 6000 }, { today: TODAY });
  assert.equal(localDb.invoices.getById('I1')!.status, 'Paid');
});

test('1b. a bill a credit note settled in full (status Paid) takes no advance', () => {
  setTable(KEYS.invoices, [
    doc({ status: 'Paid' }),
    doc({ id: 'CN1', invoice_number: 'CN/FY25-26/0001', doc_type: 'CREDIT_NOTE' }),
  ]);
  setTable('doc_links', [{ id: 'l1', from_id: 'I1', to_id: 'CN1', relation: 'credit_note' }]);
  assert.equal(invoiceOpen(localDb.invoices.getById('I1')!), 0);
});

test('2. write-offs take no receipt number and never push the next one up', () => {
  const rows = [
    { id: 'w1', date: '2026-05-01', write_off: true },
    { id: 'w2', date: '2026-05-02', write_off: true },
    { id: 'w3', date: '2026-05-03', write_off: true },
  ];
  assert.equal(nextReceiptNumber('2026-05-04', rows), 'RCPT/FY26-27/0001');
  const stamped = [...rows, { id: 'r1', date: '2026-05-04', receipt_number: 'RCPT/FY26-27/0001' }];
  assert.equal(nextReceiptNumber('2026-05-05', stamped), 'RCPT/FY26-27/0002');
  // Legacy (unstamped) receipts keep their position among real receipts only.
  const legacy = [{ id: 'a', date: '2026-04-02', amount: 1, invoice_id: 'x', method: 'Cash' }, { id: 'w', date: '2026-04-03', write_off: true, amount: 1, invoice_id: 'x', method: 'Written off' }, { id: 'b', date: '2026-04-04', amount: 1, invoice_id: 'x', method: 'Cash' }];
  assert.equal(receiptNumber(legacy[2], legacy), 'RCPT/FY26-27/0002');
  assert.equal(nextReceiptNumber('2026-04-05', legacy), 'RCPT/FY26-27/0003');
});

test('2b. through the payments API: a receipt after write-offs is RCPT 0001', () => {
  setTable(KEYS.invoices, [doc({ issue_date: '2026-04-02', due_date: '2026-04-30', invoice_number: 'INV/FY26-27/0001' }), doc({ id: 'I2', issue_date: '2026-04-02', invoice_number: 'INV/FY26-27/0002' })]);
  localDb.payments.record({ invoiceId: 'I1', amount: 10000, method: 'Written off', date: '2026-05-01', writeOff: true });
  const p = localDb.payments.record({ invoiceId: 'I2', amount: 500, method: 'Cash', date: '2026-05-02' });
  assert.equal(p.receipt_number, 'RCPT/FY26-27/0001');
});

function party(over: Partial<PartyReceivable>): PartyReceivable {
  return {
    key: 'c1', clientId: 'c1', name: 'Beta Services', bills: [], gross: 0, creditNotes: 0, advances: 0, net: 0,
    buckets: { 'Not due': 0, '1–30 days': 0, '31–60 days': 0, '61–90 days': 0, '90+ days': 0 }, oldestOverdueDays: 0, entries: [],
    ...over,
  };
}

test('3. the text statement lists no zero line for an advance adjustment', () => {
  const p = party({
    entries: [
      { date: '2025-05-10', kind: 'advance', ref: 'ADV/FY25-26/0001', particulars: 'Advance receipt', debit: 0, credit: 5000, balance: -5000 },
      { date: '2025-06-05', kind: 'invoice', ref: 'INV/FY25-26/0001', particulars: 'Sales Invoice', debit: 5000, credit: 0, balance: 0 },
      { date: '2025-06-05', kind: 'advance', ref: 'ADV/FY25-26/0001', particulars: 'Advance adjusted', debit: 0, credit: 0, balance: 0 },
    ],
  });
  const text = buildStatementText({ sender: null, party: p, ledger: buildLedger(p) });
  assert.doesNotMatch(text, /-₹0\.00/);
  assert.equal(text.match(/^• /gm)?.length, 2);
});

test('4. the ageing strip keeps the held part of an RA bill Current, as Receivables does', () => {
  const p = party({
    bills: [{ invoiceId: 'RA1', number: 'RA/1', issueDate: '2026-06-01', dueDate: '2026-06-30', total: 1000, paid: 0, outstanding: 1000, daysOverdue: 117, bucket: '90+ days', held: 100 }],
  });
  const s = ageingStrip(p, '2026-10-25');
  assert.equal(s['90+'], 900);
  assert.equal(s.Current, 100);
  // Only held money open: nothing overdue.
  const q = party({ bills: [{ invoiceId: 'RA2', number: 'RA/2', issueDate: '2026-06-01', dueDate: '2026-06-30', total: 1000, paid: 900, outstanding: 100, daysOverdue: 0, bucket: 'Not due', held: 100 }] });
  assert.equal(ageingStrip(q, '2026-10-25').Current, 100);
});

test('5. a price-variation credit note that settles the RA bill marks it Paid (resettled like every credit note)', async () => {
  const { setupWorks, DEPT } = await import('./helpers/transport-works.ts');
  const { saveRaBill } = await import('../src/lib/works/measurements.ts');
  const { saveContract } = await import('../src/lib/construction/cn-contracts.ts');
  const { billPv, savePv } = await import('../src/lib/construction/cn-escalation.ts');
  const boq = setupWorks();
  const c = saveContract({ boq_id: boq.id, client_id: DEPT.id, client_name: DEPT.name, name_of_work: 'Road', agreement_no: 'AG/1', contract_value: 1150000, escalation: { formula: 'cpwd_10cc', clause: '10CC', base_month: '2026-03', components: [{ key: 'cement', share_pct: 20, base_index: 400 }, { key: 'steel', share_pct: 30, base_index: 500 }, { key: 'labour', share_pct: 50, base_index: 300 }] } });
  const ra = saveRaBill(boq.id, { date: '2026-06-30', lines: [{ line_id: 'l1', cumulative_qty: 400 }] }).invoice;
  const pv = savePv({ contract: c, date: '2026-07-10', period_from: '2026-04-01', period_to: '2026-06-30', indices: [{ key: 'cement', current_index: 360 }, { key: 'steel', current_index: 450 }, { key: 'labour', current_index: 270 }] });
  const credit = 10030; // 8,500 + 18 % GST at the works rate
  const fresh = localDb.invoices.getById(ra.id)!;
  localDb.payments.record({ invoiceId: ra.id, amount: Math.round((fresh.balance_due - credit) * 100) / 100, method: 'Bank Transfer', date: '2026-07-08' });
  assert.equal(localDb.invoices.getById(ra.id)!.status, 'Partially Paid');
  const { doc } = billPv(pv.id, '2026-07-10');
  assert.equal(doc.total, credit);
  assert.equal(localDb.invoices.getById(ra.id)!.status, 'Paid');
});
