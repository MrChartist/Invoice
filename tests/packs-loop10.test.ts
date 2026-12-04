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

test('R10: a deleted reference-lab bill frees its orders to be booked again (it was refused for good)', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { installSettings } = await import('./helpers/world.ts');
  const { purchasesDb } = await import('../src/lib/purchases.ts');
  const { bookOutsourcedBill, loadOrders, outsourcedDue, saveOrder, saveTest } = await import('../src/lib/services/sv-lab.ts');
  resetStorage();
  installSettings();
  const lip = saveTest({ code: 'LIP', name: 'Lipid profile', price: 700, params: [], outsourced: { vendor_name: 'Ref Lab', cost: 350 } } as never);
  saveOrder({ date: '2026-10-05', patient_name: 'A', test_ids: [lip.id] } as never);
  const bill = bookOutsourcedBill('Ref Lab', '2026-10-01', '2026-10-31', 'RL/77');
  assert.deepEqual(outsourcedDue(loadOrders(), '2026-10-01', '2026-10-31'), []);
  purchasesDb.remove(bill.id);
  assert.deepEqual(outsourcedDue(loadOrders(), '2026-10-01', '2026-10-31').map((d) => [d.vendor, d.cost]), [['Ref Lab', 350]]);
  assert.equal(bookOutsourcedBill('Ref Lab', '2026-10-01', '2026-10-31', 'RL/78').total, 350);
  assert.deepEqual(outsourcedDue(loadOrders(), '2026-10-01', '2026-10-31'), []);
});

test('R10: a cancelled IPD bill (with a payer claim) or OPD bill frees the admission / visit to be corrected and billed again', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { BUYER_MH, installSettings } = await import('./helpers/world.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { cancelDocument } = await import('../src/lib/documents.ts');
  const { savePatient } = await import('../src/lib/services/sv-patients.ts');
  const { addCharge, discharge, finalBill, loadAdmissions, saveAdmission } = await import('../src/lib/services/sv-ipd.ts');
  const { loadClaims, saveClaim } = await import('../src/lib/services/sv-claims.ts');
  const { billVisit, loadVisits, saveVisit } = await import('../src/lib/services/sv-opd.ts');
  resetStorage();
  installSettings();
  const insurer = localDb.clients.upsert({ name: 'Star TPA', gstin: BUYER_MH, state_code: '27' });
  const p = savePatient({ name: 'Mrs Das', patient: {} }, '2026-10-05');
  const c = saveClaim({ date: '2026-10-05', kind: 'health_tpa', payer_id: insurer, payer_name: 'Star TPA', beneficiary_id: p.id, beneficiary_name: p.name, estimate: 20000, approved: 8000 } as never);
  const a = saveAdmission({ admit_date: '2026-10-05', patient_id: p.id, patient_name: p.name, room: { id: 'r1', name: 'general room', kind: 'general', rate: 2000 }, claim_id: c.id } as never);
  addCharge(a.id, { date: '2026-10-05', name: 'Surgery', qty: 1, rate: 8000 });
  discharge(a.id, '2026-10-06');
  const r = finalBill(a.id, '2026-10-06');
  // the surgery was keyed twice: cancel both bills, fix the charges, bill again
  for (const id of [r.bill.id, r.payer!.id]) cancelDocument(localDb.invoices.getById(id)!, 'Wrong charges');
  assert.equal(loadAdmissions()[0].status, 'discharged', 'its bill cancelled, the admission is no longer billed');
  addCharge(a.id, { date: '2026-10-06', name: 'Dressing', qty: 1, rate: 500 });
  const again = finalBill(a.id, '2026-10-06');
  assert.ok(again.payer && again.payer.id !== r.payer!.id, 'the claim is billed again');
  assert.equal(loadClaims()[0].payer_invoice_id, again.payer!.id);
  assert.equal(loadAdmissions()[0].status, 'billed');
  // a live payer bill still blocks a second claim bill
  cancelDocument(localDb.invoices.getById(again.bill.id)!, 'Wrong patient part');
  assert.throws(() => finalBill(a.id, '2026-10-06'), /already billed/);

  const v = saveVisit({ date: '2026-10-05', patient_name: 'Walk-in' } as never);
  const extra = () => [{ id: `x${Math.random()}`, name: 'Dressing', type: 'Service', quantity: 1, rate: 200, amount: 200, tax_rate: 0, discount_percent: 0 }] as never;
  const inv = billVisit(v.id, extra(), '2026-10-05');
  cancelDocument(localDb.invoices.getById(inv.id)!, 'Wrong doctor');
  assert.equal(loadVisits().find((x) => x.id === v.id)?.status, 'done');
  assert.notEqual(billVisit(v.id, extra(), '2026-10-05').id, inv.id);
});

test('R9 / R10: a repair job whose bill was cancelled can be billed again or deleted ("cancel the bill first" did nothing)', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { clientRetail, installSettings } = await import('./helpers/world.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { cancelDocument } = await import('../src/lib/documents.ts');
  const { blankStockItem, stockDb } = await import('../src/lib/inventory.ts');
  const { loadTracking } = await import('../src/lib/stock-tracking.ts');
  const { addJob, billJob, deleteJob, loadJobs, updateJob } = await import('../src/lib/retail/rt-service-jobs.ts');
  resetStorage();
  installSettings();
  const screen = blankStockItem({ name: 'Display', hsn: '8517', opening_qty: 5, opening_rate: 1500, sale_rate: 2500, tax_rate: 18 });
  stockDb.saveItem(screen);
  const DAY = '2026-07-20';
  const j = addJob({ date: DAY, customer: clientRetail.name, asset: { model: 'Redmi 13' }, complaint: 'Broken screen', estimate: 900 } as never, loadTracking());
  updateJob(j.id, { labour: 700, parts: [{ id: '', item_id: screen.id, name: screen.name, hsn: '8517', qty: 1, rate: 2500, tax_rate: 18, warranty: true }], warranty: { status: 'active' } as never });
  const qty = () => [...loadTracking().values()].find((t) => t.item.id === screen.id)!.qty;
  const first = billJob(j.id, DAY)!;
  assert.equal(qty(), 4, 'the warranty part left stock');
  cancelDocument(localDb.invoices.getById(first.id)!, 'Wrong labour');
  assert.equal(loadJobs()[0].invoice_id, undefined, 'the cancelled bill no longer bills the job');
  updateJob(j.id, { labour: 600 });
  const again = billJob(j.id, DAY)!;
  assert.notEqual(again.id, first.id);
  assert.equal(again.items[0].rate, 600);
  assert.equal(qty(), 4, 'the warranty part is not issued a second time');
  assert.throws(() => deleteJob(j.id), /billed/);
  cancelDocument(localDb.invoices.getById(again.id)!, 'Job dropped');
  deleteJob(j.id);
  assert.equal(loadJobs().length, 0);
});

test('R19: a credit note against an agent note is not an open note of ours; it reduces the note it credits', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { installSettings } = await import('./helpers/world.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { getTable } = await import('../src/lib/storage.ts');
  const { makeDraft } = await import('../src/store/invoice-defaults.ts');
  const { createCreditNote } = await import('../src/lib/documents.ts');
  const { agentStatement, lgAgents } = await import('../src/lib/logistics/lg-agents.ts');
  const { issueAgentNote, saveAgent } = await import('../src/lib/logistics/lg-d-save.ts');
  resetStorage();
  installSettings();
  saveAgent({ name: 'Demo Agent Pte Ltd', kind: 'agent', foreign: true, country: 'sg' });
  const agent = () => lgAgents(getTable('vendors'), localDb.clients.getAll())[0];
  const base = makeDraft({ settings: localDb.settings.get(), sender: localDb.settings.activeProfile(), docType: 'TAX_INVOICE' });
  const n = issueAgentNote({ agent: agent(), kind: 'profit_share', amount: 150, currency: 'USD', rate: 84, lut: { lut_number: 'AD270326000123X', lut_date: '2026-03-28' } }, '2026-11-20', base);
  createCreditNote(n, { reason: 'Profit share revised', lines: [{ itemId: n.items[0].id, quantity: 0, amount: 50 }], date: '2026-11-25' } as never);
  const st = agentStatement(agent(), localDb.invoices.getAll(), getTable('purchases'));
  assert.deepEqual(st.notes.map((x) => [x.number, x.open]), [[n.invoice_number, 100]]);
  assert.equal(st.ours, 100);
});
