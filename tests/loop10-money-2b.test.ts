/**
 * Loop 10 batch 2b (money lane): receivables / payments defects, each proved by a failing case first.
 *  1. Money received on a bill that was later cancelled vanished from the party's account (Receivables, statement),
 *     while the books keep it as a credit of the party ("Cancelling does not refund or delete those payments").
 *  2. An advance could not be adjusted against a Bill of Supply: an unregistered clinic's IPD deposits and an
 *     unregistered hotel's check-out with advances were blocked.
 *  3. The printed payment receipt's "Balance after this payment" ignored credit notes linked to the bill.
 *  4. Restoring a deleted bill's advance adjustment from the recycle bin over-adjusted the advance when its money had
 *     been applied to another bill meanwhile (the bill came back Paid with money already used elsewhere).
 *  5. Reminders chased a proforma already converted into an issued invoice beside that invoice (same money twice).
 *  6. Deleting an invoice with a live linked credit / debit note left the note orphaned (GST and debtor reversed alone).
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { localDb } from '../src/lib/localDb.ts';
import { KEYS, SINGLETON_KEYS, getTable, setJson, setTable } from '../src/lib/storage.ts';
import { buildLedger, buildReceivables } from '../src/lib/receivables.ts';
import { advanceBalance, applyAdvance, canApplyTo, loadAdvances, saveAdvance, type AdvanceInput } from '../src/lib/advances.ts';
import { buildReceipt } from '../src/lib/receipts.ts';
import { BIN_TABLE, RestoreError, restoreEntries } from '../src/lib/trust/recycle-bin.ts';
import type { InvoiceRecord, Payment } from '../src/types/invoice.ts';
import type { BinEntry } from '../src/types/trade-r4.ts';

const CLIENT = { id: 'c1', name: 'Beta Services' };
const TODAY = '2026-07-31';

function settings(gstin = '27AAPFU0939F1ZV') {
  setJson(SINGLETON_KEYS.settings, {
    profiles: [{ id: 'p1', companyName: 'Mr Chartist', companyGstin: gstin, stateCode: '27' }],
    activeProfileId: 'p1',
    onboarded: true,
  });
}

beforeEach(() => {
  resetStorage();
  settings();
});

function doc(over: Partial<InvoiceRecord>): InvoiceRecord {
  return {
    id: 'I1', invoice_number: 'INV/FY26-27/0001', doc_type: 'INVOICE', status: 'Sent', issue_date: '2026-06-05', due_date: '2026-06-20',
    currency: 'INR', client: { ...CLIENT } as InvoiceRecord['client'], sender: { companyName: 'Mr Chartist', stateCode: '27' },
    place_of_supply: '27', gst_mode: 'CGST_SGST', items: [], discount_type: 'PERCENT', discount_rate: 0, tax_rate: 0,
    shipping: 0, other_charges: 0, round_off_enabled: false, subtotal: 10000, discount_amount: 0, taxable_value: 10000,
    cgst_amount: 0, sgst_amount: 0, igst_amount: 0, tax_amount: 0, round_off: 0, total: 10000, amount_paid: 0, balance_due: 10000,
    ...over,
  } as InvoiceRecord;
}

const adv = (amount: number, date = '2026-06-01'): AdvanceInput => ({
  date, client: { ...CLIENT }, place_of_supply: '27', supply: 'services', tax_rate: 0, amount, method: 'Bank transfer',
});

test('1. a receipt on a bill cancelled later stays a credit of the party (as the books keep it)', () => {
  const invoices = [doc({ status: 'Cancelled', amount_paid: 4000 }), doc({ id: 'I2', invoice_number: 'INV/FY26-27/0002', total: 3000, balance_due: 3000 })];
  const payments: Payment[] = [
    { id: 'p1', invoice_id: 'I1', amount: 4000, method: 'UPI', date: '2026-06-10' },
    // An advance adjusted against the cancelled bill is released back to its advance (advance-tax liveAdjustments).
    { id: 'p2', invoice_id: 'I1', amount: 500, method: 'Advance adjusted', date: '2026-06-10', advance_id: 'A1' },
  ];
  const r = buildReceivables({ invoices, payments, clients: [] }, { now: new Date(2026, 6, 31) });
  const p = r.parties.find((x) => x.key === 'c1')!;
  assert.ok(p, 'the party is listed');
  assert.equal(p.gross, 3000, 'only the live bill is open');
  assert.equal(p.advances, 4000, 'the 4,000 received is held on account');
  assert.equal(p.net, -1000);
  assert.equal(buildLedger(p).closing, p.net, 'ledger reconciles');
  assert.ok(p.entries.some((e) => e.credit === 4000 && /cancelled/i.test(e.particulars)));
});

test('2. an advance with no GST is adjusted against a Bill of Supply (unregistered clinic / hotel)', () => {
  settings('');
  setTable(KEYS.invoices, [doc({ doc_type: 'BILL_OF_SUPPLY', invoice_number: 'BOS/FY26-27/0001', gst_mode: 'NONE' })]);
  const a = saveAdvance(adv(6000), { today: TODAY });
  assert.equal(canApplyTo(localDb.invoices.getById('I1')), '');
  applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 6000 }, { today: TODAY });
  const inv = localDb.invoices.getById('I1')!;
  assert.equal(inv.amount_paid, 6000);
  assert.equal(inv.status, 'Partially Paid');
});

test('2a. an unregistered clinic applies the IPD deposit to the final bill (a Bill of Supply)', async () => {
  const { SELLER, installSettings } = await import('./helpers/world.ts');
  const { savePatient } = await import('../src/lib/services/sv-patients.ts');
  const { addCharge, applyDeposits, attachDeposit, discharge, finalBill, saveAdmission } = await import('../src/lib/services/sv-ipd.ts');
  installSettings({ profiles: [{ ...SELLER, companyGstin: '' }] });
  const p = savePatient({ name: 'Mr Iyer', patient: {} }, '2026-10-05');
  const a = saveAdmission({ admit_date: '2026-10-05', admit_time: '10:00', patient_id: p.id, patient_name: p.name, room: { id: 'r1', name: 'general room', kind: 'general', rate: 2000 } });
  addCharge(a.id, { date: '2026-10-05', name: 'Procedure', qty: 1, rate: 3000 });
  const dep = saveAdvance({ date: '2026-10-05', client: { id: p.id, name: p.name }, place_of_supply: '27', supply: 'services', tax_rate: 0, amount: 20000, method: 'Cash' }, { today: '2026-10-07' });
  attachDeposit(a.id, dep.id);
  discharge(a.id, '2026-10-07', '11:00');
  const { bill } = finalBill(a.id, '2026-10-07');
  assert.equal(bill.doc_type, 'BILL_OF_SUPPLY');
  localDb.invoices.save({ ...bill, status: 'Sent' });
  assert.equal(applyDeposits(a.id, '2026-10-07'), Number(bill.total));
  assert.equal(localDb.invoices.getById(bill.id)!.status, 'Paid');
});

test('2b. an advance that carried GST is still not adjusted against a Bill of Supply (CA judgement)', () => {
  setTable(KEYS.invoices, [doc({ doc_type: 'BILL_OF_SUPPLY', invoice_number: 'BOS/FY26-27/0001', gst_mode: 'NONE' })]);
  const a = saveAdvance({ ...adv(5900), tax_rate: 18 }, { today: TODAY });
  assert.equal(a.tax.applies, true);
  assert.throws(() => applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 1000 }, { today: TODAY }), /GST/);
});

test('3. the printed receipt balance counts the credit notes linked to the bill (dated by then)', () => {
  const inv = doc({});
  setTable(KEYS.invoices, [
    inv,
    doc({ id: 'CN1', invoice_number: 'CN/FY26-27/0001', doc_type: 'CREDIT_NOTE', issue_date: '2026-06-08', total: 4000 }),
    doc({ id: 'CN2', invoice_number: 'CN/FY26-27/0002', doc_type: 'CREDIT_NOTE', issue_date: '2026-06-08', total: 999, status: 'Cancelled' }),
    doc({ id: 'CN3', invoice_number: 'CN/FY26-27/0003', doc_type: 'CREDIT_NOTE', issue_date: '2026-07-20', total: 1000 }),
  ]);
  setTable('doc_links', [
    { id: 'l1', from_id: 'I1', to_id: 'CN1', relation: 'credit_note' },
    { id: 'l2', from_id: 'I1', to_id: 'CN2', relation: 'credit_note' },
    { id: 'l3', from_id: 'I1', to_id: 'CN3', relation: 'credit_note' },
  ]);
  const pay: Payment = { id: 'p1', invoice_id: 'I1', amount: 5000, method: 'UPI', date: '2026-06-10' };
  assert.equal(buildReceipt(inv, pay, [pay]).balanceAfter, 1000, '10,000 - 4,000 credited - 5,000 paid (the later note not yet)');
});

test('4. restoring an advance adjustment whose advance was used again since is refused', () => {
  setTable(KEYS.invoices, [doc({}), doc({ id: 'I2', invoice_number: 'INV/FY26-27/0002' })]);
  const a = saveAdvance(adv(10000), { today: TODAY });
  applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 10000 }, { today: TODAY });
  localDb.invoices.remove('I1');
  applyAdvance({ advanceId: a.id, invoiceId: 'I2', amount: 10000 }, { today: TODAY });
  const ids = getTable<BinEntry>(BIN_TABLE).map((e) => e.id);
  assert.throws(() => restoreEntries(ids), (e) => e instanceof RestoreError && /advance/i.test(e.message));
  // Nothing came back: the advance is used once.
  assert.equal(localDb.invoices.getById('I1'), undefined);
  const bal = advanceBalance(loadAdvances()[0], localDb.payments.getAll(), localDb.invoices.getAll());
  assert.equal(bal.adjusted, 10000);
});

test('4b. with the advance still open the bill comes back with its adjustment', () => {
  setTable(KEYS.invoices, [doc({})]);
  const a = saveAdvance(adv(10000), { today: TODAY });
  applyAdvance({ advanceId: a.id, invoiceId: 'I1', amount: 10000 }, { today: TODAY });
  localDb.invoices.remove('I1');
  restoreEntries(getTable<BinEntry>(BIN_TABLE).map((e) => e.id));
  assert.equal(localDb.invoices.getById('I1')!.status, 'Paid');
  assert.equal(advanceBalance(loadAdvances()[0], localDb.payments.getAll(), localDb.invoices.getAll()).open, 0);
});

test('6. an invoice with a live linked credit / debit note cannot be deleted (the note would be orphaned)', () => {
  setTable(KEYS.invoices, [
    doc({}),
    doc({ id: 'CN1', invoice_number: 'CN/FY26-27/0001', doc_type: 'CREDIT_NOTE', total: 1000 }),
    doc({ id: 'I2', invoice_number: 'INV/FY26-27/0002' }),
    doc({ id: 'DN1', invoice_number: 'DN/FY26-27/0001', doc_type: 'DEBIT_NOTE', total: 500 }),
    doc({ id: 'I3', invoice_number: 'INV/FY26-27/0003' }),
    doc({ id: 'CN3', invoice_number: 'CN/FY26-27/0003', doc_type: 'CREDIT_NOTE', total: 1000, status: 'Cancelled' }),
    doc({ id: 'CN4', invoice_number: 'CN/FY26-27/0004', doc_type: 'CREDIT_NOTE', total: 1000, status: 'Draft' }),
  ]);
  setTable('doc_links', [
    { id: 'l1', from_id: 'I1', to_id: 'CN1', relation: 'credit_note' },
    { id: 'l2', from_id: 'I2', to_id: 'DN1', relation: 'debit_note' },
    { id: 'l3', from_id: 'I3', to_id: 'CN3', relation: 'credit_note' },
    { id: 'l4', from_id: 'I3', to_id: 'CN4', relation: 'credit_note' },
  ]);
  assert.throws(() => localDb.invoices.remove('I1'), /Cancel credit note CN\/FY26-27\/0001 first/);
  assert.throws(() => localDb.invoices.remove('I2'), /Cancel debit note DN\/FY26-27\/0001 first/);
  assert.ok(localDb.invoices.getById('I1') && localDb.invoices.getById('I2'), 'nothing deleted');
  // A cancelled or draft note does not hold the bill.
  localDb.invoices.remove('I3');
  assert.equal(localDb.invoices.getById('I3'), undefined);
});

test('5. a proforma converted into an issued invoice is not chased beside that invoice', async () => {
  const { pendingReminders } = await import('../src/lib/reminders.ts');
  const pf = doc({ id: 'PF1', doc_type: 'PROFORMA', invoice_number: 'PI/FY26-27/0001', due_date: '2026-07-01' });
  const inv = doc({ id: 'I1', due_date: '2026-07-01' });
  const pf2 = doc({ id: 'PF2', doc_type: 'PROFORMA', invoice_number: 'PI/FY26-27/0002', due_date: '2026-07-01' });
  const draftInv = doc({ id: 'I2', status: 'Draft', due_date: '2026-07-01' });
  const links = [
    { from_id: 'PF1', to_id: 'I1', relation: 'converted' },
    { from_id: 'PF2', to_id: 'I2', relation: 'converted' },
  ];
  const at = new Date(2026, 6, 20);
  const ids = pendingReminders([pf, inv, pf2, draftInv], at, [], { links }).map((r) => r.invoice.id).sort();
  assert.deepEqual(ids, ['I1', 'PF2'], 'PF1 is billed on I1; PF2 only has a draft invoice so far');
  // Default: the links come from storage.
  setTable('doc_links', links.map((l, i) => ({ id: `l${i}`, ...l })));
  assert.deepEqual(pendingReminders([pf, inv], at, []).map((r) => r.invoice.id), ['I1']);
});
