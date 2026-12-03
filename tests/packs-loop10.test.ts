/**
 * Loop 10 batch 2b lane `packs`: money defects in the industry packs' engines.
 *  - R18 society: a debit note copies the bill's `hs` snapshot (unit + heads), so the fund transfer and the mutuality
 *    split counted the bill's sinking / repair heads a second time; only bills count (HS39).
 *  - R21 fuel: a credit note made during a shift copies the POS bill's `fu.lines`, and it was ADDED to the litres
 *    already billed, so the counter bill came out short; drafts and quotations were counted too.
 *  - R12 agri: closing a farmer cycle set a feed / input deduction off against a feed invoice cancelled (or credited)
 *    since the draft, so the farmer was paid less for goods he no longer owed.
 */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fundBilled } from '../src/lib/society/hs-funds.ts';
import { mutualSplit } from '../src/lib/society/hs-itax.ts';
import { billedInShift } from '../src/lib/fuel/fu-settle.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';
import type { FuelShift } from '../src/types/fuel-r21.ts';

const hsBill = (heads: [string, number][], o: Partial<InvoiceRecord> = {}) =>
  ({ issue_date: '2026-10-01', status: 'Sent', doc_type: 'BILL_OF_SUPPLY', hs: { unit: { id: 'u', code: 'A', members: [] }, heads: heads.map(([kind, amount]) => ({ kind, amount })) }, ...o }) as unknown as InvoiceRecord;

test('R18: a debit note (it copies the bill snapshot) or a quotation never adds to the funds or the mutual income', () => {
  const heads: [string, number][] = [['service', 3000], ['sinking', 500], ['repair', 1500]];
  const docs = [hsBill(heads), hsBill(heads, { doc_type: 'DEBIT_NOTE', issue_date: '2026-10-15' }), hsBill(heads, { doc_type: 'QUOTATION' }), hsBill(heads, { doc_type: 'PROFORMA' })];
  assert.deepEqual(fundBilled(docs, '2026-10-01', '2026-10-31'), { sinking: 500, repair: 1500, major_repair: 0 });
  assert.deepEqual(mutualSplit(docs, '2026-04-01', '2027-03-31'), { mutual: 5000, outsider: 0 });
  // older society bills saved without a doc_type are bills
  assert.deepEqual(fundBilled([hsBill(heads, { doc_type: undefined })], '2026-10-01', '2026-10-31'), { sinking: 500, repair: 1500, major_repair: 0 });
});

const S = { id: 'S1', date: '2026-10-29', shift_no: 1, opened_at: '2026-10-29 06:00', closed_at: '2026-10-29 14:00', status: 'closed', attendants: [], readings: [], collections: [] } as unknown as FuelShift;
const at = (h: number) => new Date(2026, 9, 29, h, 0).toISOString();
const pos = (id: string, h: number, litres: number, amount: number, extra: Partial<InvoiceRecord> = {}): InvoiceRecord =>
  ({ id, invoice_number: id.toUpperCase(), issue_date: '2026-10-29', status: 'Paid', created_at: at(h), items: [{ id: 'l1', amount }], fu: { lines: { l1: { nozzle_id: 'n1', litres } } }, ...extra }) as unknown as InvoiceRecord;

test('R21: a credit note in the shift takes its bill back off the POS-billed litres; drafts / quotations are not bills', () => {
  const sale = pos('b9', 9, 10, 1000);
  const note = pos('c10', 10, 10, 1000, { doc_type: 'CREDIT_NOTE', status: 'Sent', po_number: 'B9' });
  assert.deepEqual(billedInShift(S, [sale, note]).pos.get('n1'), { litres: 0, amount: 0 });
  // a draft or a quotation sells nothing
  assert.deepEqual(billedInShift(S, [sale, pos('d', 11, 4, 400, { status: 'Draft' }), pos('q', 12, 4, 400, { doc_type: 'QUOTATION', status: 'Sent' })]).pos.get('n1'), { litres: 10, amount: 1000 });
  // a credit note in this shift against a bill of an earlier shift: that bill was never in this shift's POS litres
  const old = pos('b0', 5, 6, 600);
  assert.deepEqual(billedInShift(S, [old, sale, pos('c11', 11, 6, 600, { doc_type: 'CREDIT_NOTE', status: 'Sent', po_number: 'B0' })]).pos.get('n1'), { litres: 10, amount: 1000 });
});

test('R12: a feed invoice cancelled or credited since the cycle draft is never set off against the farmer\'s money', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { clientMH, createViaStore, installSettings } = await import('./helpers/world.ts');
  const { getTable } = await import('../src/lib/storage.ts');
  const { saveFarmer } = await import('../src/lib/agri/ag-farmers.ts');
  const { inputDeductions } = await import('../src/lib/agri/ag-cycles.ts');
  const { closeCycle, loadCycles, saveCycleDraft } = await import('../src/lib/agri/ag-cycle-post.ts');
  const { cancelDocument, createCreditNote } = await import('../src/lib/documents.ts');
  resetStorage();
  installSettings();
  const ram = saveFarmer({ name: 'Ram', ag: { code: 'F-0001' } });
  const client = { ...clientMH, id: 'c-ram', name: 'Ram', ag: { code: 'F-0001' } };
  const feed = createViaStore({ client, date: '2026-10-05', lines: [{ name: 'Cattle feed', qty: 1, rate: 400, tax: 0, hsn: '2309' }] });
  const line = (deductions: ReturnType<typeof inputDeductions>) => ({ farmer_id: ram.id, name: 'Ram', qty: 50, unit: 'KG', amount: 2500, deductions, net: 0, mode: 'cash' as const });
  const a = saveCycleDraft({ period_from: '2026-10-11', period_to: '2026-10-20', source: 'produce', lines: [line(inputDeductions('F-0001', [client], getTable('invoices'), getTable('transactions'), 5000))] });
  cancelDocument(feed, 'Wrong customer');
  assert.throws(() => closeCycle(a.id), /cancelled/);
  assert.equal(loadCycles().find((c) => c.id === a.id)?.status, 'draft', 'rolled back');
  assert.equal(getTable<{ invoice_id: string }>('transactions').filter((p) => p.invoice_id === feed.id).length, 0, 'no receipt on the cancelled bill');

  // credited ₹150 since the draft: only ₹250 is left to set off
  const feed2 = createViaStore({ client, date: '2026-10-06', lines: [{ name: 'Cattle feed', qty: 1, rate: 400, tax: 0, hsn: '2309' }] });
  const b = saveCycleDraft({ period_from: '2026-10-21', period_to: '2026-10-31', source: 'produce', lines: [line(inputDeductions('F-0001', [client], getTable('invoices'), getTable('transactions'), 5000))] });
  createCreditNote(feed2, { reason: 'Damaged bags', lines: [{ itemId: feed2.items[0].id, quantity: 0, amount: 150 }], date: '2026-10-25' } as never);
  assert.throws(() => closeCycle(b.id), /only 250\.00 left/);
  // made again, the draft pulls what is left (₹250), and it closes
  const again = inputDeductions('F-0001', [client], getTable('invoices'), getTable('transactions'), 5000);
  assert.deepEqual(again.map((d) => [d.ref_id, d.amount]), [[feed2.id, 250]]);
  const { linkedCredits } = await import('../src/lib/amount-due.ts');
  assert.deepEqual(inputDeductions('F-0001', [client], getTable('invoices'), getTable('transactions'), 5000, linkedCredits(getTable('doc_links'), getTable('invoices'))).map((d) => d.amount), [250]);
  const c = saveCycleDraft({ id: b.id, period_from: '2026-10-21', period_to: '2026-10-31', source: 'produce', lines: [line(again)] });
  closeCycle(c.id);
  assert.equal(loadCycles().find((x) => x.id === b.id)?.status, 'closed');
});

test('R14: client money moves to fees only up to what live credit notes leave due on the bill', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { clientMH, createViaStore, installSettings } = await import('./helpers/world.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { bankAccountsDb } = await import('../src/lib/bank-accounts.ts');
  const { setActorProvider } = await import('../src/lib/access.ts');
  const { createCreditNote } = await import('../src/lib/documents.ts');
  const { recordClientMoney } = await import('../src/lib/prof/ps-cm-post.ts');
  resetStorage();
  installSettings();
  setActorProvider(null);
  localDb.clients.upsert(clientMH);
  bankAccountsDb.save({ id: 'cm', name: 'Client account', active: true, client_money: true } as never);
  const base = { kind: 'receipt' as const, date: '2026-10-01', client_id: 'c-mh', amount: 50000, bank_account_id: 'cm', purpose: 'expenses', ref: 'NEFT 1', narration: 'Advance for expenses' };
  recordClientMoney(base as never);
  const inv = createViaStore({ client: clientMH, docType: 'TAX_INVOICE', date: '2026-10-10', lines: [{ name: 'Professional fees', hsn: '998213', qty: 1, rate: 20000, tax: 0 }], status: 'Sent' }) as InvoiceRecord;
  createCreditNote(inv, { reason: 'Fee reduced', lines: [{ itemId: inv.items[0].id, quantity: 0, amount: 5000 }], date: '2026-10-11' } as never);
  const auth = { date: '2026-10-11', mode: 'email', ref: 'mail of 11 Oct' };
  assert.throws(() => recordClientMoney({ ...base, kind: 'to_fees', date: '2026-10-12', amount: 20000, invoice_id: inv.id, authority: auth } as never), /invoice balance \(₹15000\)/);
  const tf = recordClientMoney({ ...base, kind: 'to_fees', date: '2026-10-12', amount: 15000, invoice_id: inv.id, authority: auth } as never);
  assert.equal(tf.amount, 15000);
});
