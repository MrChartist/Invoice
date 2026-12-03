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

test('GSTR-9 Table 18: units master UQC (shared hsnLineQty); supplier notes net it, a value-only note carries no quantity', async () => {
  const { buildGstr9 } = await import('../src/lib/gstr9.ts');
  const bill1 = {
    id: 'b1', date: '2026-06-10', vendor_name: 'Supp', vendor_gstin: '', bill_number: 'S1', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180,
    itc_eligible: true, status: 'Unpaid', lines: [{ id: 'bl1', name: 'Rope', hsn: '5607', unit: 'Coil', quantity: 10, rate: 100, tax_rate: 18 }],
  };
  const value = { id: 'n1', kind: 'SUPPLIER_CN', note_number: 'DN/FY26-27/0001', date: '2026-07-01', purchase_id: 'b1', vendor_name: 'Supp', supplier_note_number: 'C1', reason: 'DISCOUNT', goods_returned: false,
    lines: [{ id: 'x', bill_line_id: 'bl1', name: 'Rope', hsn: '5607', unit: 'Coil', quantity: 1, rate: 100, tax_rate: 18 }], taxable: 100, cgst: 9, sgst: 9, igst: 0, total: 118, itc_eligible: true };
  const goods = { ...value, id: 'n2', note_number: 'DN/FY26-27/0002', goods_returned: true, kind: 'DEBIT_NOTE',
    lines: [{ id: 'y', bill_line_id: 'bl1', name: 'Rope', hsn: '5607', unit: 'Coil', quantity: 2, rate: 100, tax_rate: 18 }], taxable: 200, cgst: 18, sgst: 18, total: 236 };
  const units = [{ id: 'u1', symbol: 'Coil', uqc: 'ROL' }];
  const g = buildGstr9([], [bill1], { fyStart: 2026, gstin: '', units, purchaseNotes: [value, goods] } as never);
  const row = g.table18.find((h) => h.hsn === '5607');
  assert.ok(row, 'row missing');
  assert.equal(row!.uqc, 'ROL');
  assert.equal(row!.qty, 8);
  assert.equal(row!.taxable, 700);
  assert.equal(row!.cgst, 63);
});

test('interest: a draft credit note does not reduce the balance; a bill marked Paid with no rows accrues nothing', async () => {
  const { interestInputFor, computeInterest } = await import('../src/lib/interest.ts');
  const cfg = { enabled: true, mode: 'annual' as const, rate: 18, grace_days: 0 };
  const inv = bill({ due_date: '2026-10-20' } as Partial<InvoiceRecord>);
  const cn = bill({ id: 'cn1', doc_type: 'CREDIT_NOTE', status: 'Draft', issue_date: '2026-10-10', total: 1180 } as Partial<InvoiceRecord>);
  const links = [{ id: 'k', from_id: 'i1', to_id: 'cn1', relation: 'credit_note', created_at: '' }] as never;
  const input = interestInputFor(inv, [], links, [inv, cn]);
  assert.deepEqual(input.credits, []);
  assert.ok(computeInterest(input, cfg, '2026-11-20').amount > 0);
  const issued = interestInputFor(inv, [], links, [inv, { ...cn, status: 'Sent' }]);
  assert.equal(computeInterest(issued, cfg, '2026-11-20').amount, 0);
  // Paid status, no payment rows: the payment date is unknown, so nothing accrues (not 30 days to today).
  const paid = computeInterest(interestInputFor({ ...inv, status: 'Paid' }, [], [], [inv]), cfg, '2026-11-20');
  assert.equal(paid.amount, 0);
  assert.equal(paid.settled, true);
  // Paid with rows: accrues to the payment day as before.
  const withRow = computeInterest(interestInputFor({ ...inv, status: 'Paid' }, [{ invoice_id: 'i1', amount: 1180, date: '2026-10-30' }], [], [inv]), cfg, '2026-11-20');
  assert.ok(withRow.amount > 0);
  assert.equal(withRow.accrued_to, '2026-10-30');
});

test('collections.receiptsByParty: a no-cash row (gift voucher, exchange, deposit, RA journal) never counts as money received', async () => {
  const { receiptsByParty } = await import('../src/lib/collections.ts');
  const inv = bill({ client: { id: 'c1', name: 'Acme' } } as Partial<InvoiceRecord>);
  const rows = [
    { id: 'a', invoice_id: 'i1', amount: 100, method: 'Cash', date: '2026-11-01' },
    { id: 'b', invoice_id: 'i1', amount: 100, method: 'Voucher', date: '2026-11-01', gift_voucher_id: 'gv' },
    { id: 'c', invoice_id: 'i1', amount: 100, method: 'Exchange', date: '2026-11-01', exchange_purchase_id: 'x' },
    { id: 'd', invoice_id: 'i1', amount: 100, method: 'Deposit', date: '2026-11-01', deposit_adjustment_id: 'd' },
    { id: 'e', invoice_id: 'i1', amount: 100, method: 'RA', date: '2026-11-01', ra_journal_id: 'r' },
  ] as unknown as Payment[];
  const out = receiptsByParty([inv], rows);
  assert.equal(out.length, 1);
  assert.equal(out[0].amount, 100);
});

test('realised exchange rate on a write-off row: not stored, refused on edit, ignored when read', async () => {
  const { localDb } = await import('../src/lib/localDb.ts');
  const { realisedFx } = await import('../src/lib/fx-gain.ts');
  const { installSettings } = await import('./helpers/world.ts');
  installSettings();
  const usd = { ...bill({ currency: 'USD', exchange_rate: 80, gst_mode: 'IGST', total: 100, subtotal: 100, taxable_value: 100, cgst_amount: 0, sgst_amount: 0, tax_amount: 0 } as Partial<InvoiceRecord>), id: 'u1', invoice_number: 'INV/FY26-27/0009' };
  const { setTable, KEYS } = await import('../src/lib/storage.ts');
  setTable(KEYS.invoices, [usd]);
  const wo = localDb.payments.record({ invoiceId: 'u1', amount: 100, method: 'Write-off', date: '2026-11-01', writeOff: true, realisedRate: 85 });
  assert.equal(wo.realised_rate, undefined);
  assert.throws(() => localDb.payments.setRealisedRate(wo.id, 85));
  assert.equal(realisedFx({ amount: 100, realised_rate: 85, write_off: true } as never, usd), null);
  const led = buildLedger(ledgerInput({ invoices: [usd] as BooksData['invoices'], transactions: [{ ...wo, realised_rate: 85 }] as BooksData['transactions'] }));
  assert.ok(!led.vouchers.some((v) => v.lines.some((l) => l.account === A.fxGain)));
});

test('localDb.payments.record refuses a cancelled invoice (money would sit on a bill nobody owes)', async () => {
  const { localDb } = await import('../src/lib/localDb.ts');
  const { installSettings } = await import('./helpers/world.ts');
  const { setTable, KEYS } = await import('../src/lib/storage.ts');
  installSettings();
  setTable(KEYS.invoices, [bill({ status: 'Cancelled' })]);
  assert.throws(() => localDb.payments.record({ invoiceId: 'i1', amount: 100, method: 'UPI', date: '2026-11-01' }), /cancelled/i);
  assert.equal(localDb.payments.getAll().length, 0);
});

test('3B: a reverse-charge bill at a genuine 0 % rate is an exempt inward supply (Table 5), not 3.1(d); 0 tax at 5 % stays in 3.1(d)', async () => {
  const { buildGstReport } = await import('../src/lib/gst-reports.ts');
  const { gstinChecksumChar } = await import('../src/lib/gstin.ts');
  const FILER = '27AAAAA0000A1Z' + gstinChecksumChar('27AAAAA0000A1Z');
  const period = { kind: 'month', fyStart: 2025, month: 4 } as const;
  const exempt = { id: 'p1', bill_date: '2025-04-06', vendor_name: 'GTA', taxable: 2000, total: 2000, reverse_charge: true, itc_eligible: true,
    lines: [{ id: 'l', name: 'Freight (exempt)', hsn: '996511', quantity: 1, rate: 2000, tax_rate: 0 }] };
  const r = buildGstReport([], [exempt], { period, gstin: FILER }).gstr3b;
  assert.equal(r.outward.inwardRcm.taxable, 0);
  assert.equal(r.inwardExempt.intra, 2000);
  // Rate 5 % but no tax entered: still a reverse-charge supply (the tax is missing, not nil).
  const missing = { ...exempt, id: 'p2', lines: [{ ...exempt.lines[0], tax_rate: 5 }] };
  const m = buildGstReport([], [missing], { period, gstin: FILER }).gstr3b;
  assert.equal(m.outward.inwardRcm.taxable, 2000);
});

test('e-Way: a debit note is document type OTH under sub-supply "Others" (the schema has no debit-note code), never INV', async () => {
  const { buildEway, ewayDocType } = await import('../src/lib/eway.ts');
  const { invoice, item } = await import('./einvoice-fixtures.ts');
  assert.equal(ewayDocType('DEBIT_NOTE'), 'OTH');
  const { bill: b } = buildEway(invoice({ doc_type: 'DEBIT_NOTE', items: [item({ quantity: 10, rate: 10000 })] } as never), { transport: { vehicle: 'MH12AB1234', distance: 150 } });
  assert.equal(b.docType, 'OTH');
  assert.equal(b.subSupplyType, 8);
  assert.equal(b.subSupplyDesc, 'Debit note');
  assert.equal(ewayDocType('TAX_INVOICE'), 'INV');
});

test('trade lotIssues: a credit note whose link reason is a discount returns no goods to the lot', async () => {
  const { lotIssues } = await import('../src/lib/trade/lot-gate.ts');
  const arrivals = [{ id: 'a1', number: 'ARR/1', lot_no: 'L1', qty: 10, unit: 'BAG', status: 'open' }] as never;
  const sale = { id: 's1', doc_type: 'INVOICE', status: 'Sent', items: [{ id: 'x', arrival_id: 'a1', quantity: 10 }] } as never;
  const cn = { id: 'cn1', doc_type: 'CREDIT_NOTE', status: 'Sent', items: [{ id: 'y', arrival_id: 'a1', quantity: 4 }] } as never;
  const links = [{ from_id: 's1', to_id: 'cn1', relation: 'credit_note', reason: 'Discount' }];
  const next = { id: 'n', doc_type: 'INVOICE', items: [{ id: 'z', arrival_id: 'a1', quantity: 4 }] } as never;
  assert.equal(lotIssues(next, [sale, cn], arrivals, links).length, 1, 'a discount note puts nothing back');
  assert.deepEqual(lotIssues(next, [sale, cn], arrivals, [{ ...links[0], reason: 'Sales return' }]), []);
});

test('manpower billMonth writes the invoices table once (saveMany), never a loop of save; mp-tds-recv leaves drafts out', async () => {
  const { installSettings } = await import('./helpers/world.ts');
  const { world, OCT_ROWS, info } = await import('./helpers/mp-world.ts');
  const { billMonth } = await import('../src/lib/manpower/mp-draft-io.ts');
  const { saveSite } = await import('../src/lib/manpower/mp-sites-io.ts');
  const { saveMuster, setMusterLock } = await import('../src/lib/manpower/mp-muster-save.ts');
  const { tdsReceivable } = await import('../src/lib/manpower/mp-tds-recv.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  installSettings();
  const { sunrise } = world();
  const other = saveSite({ name: 'Tower B', client_id: sunrise.client_id, mp: info({ code: 'S-009' }) });
  setMusterLock(saveMuster(sunrise, '2026-09', OCT_ROWS).id, true);
  setMusterLock(saveMuster(other, '2026-09', [{ employee_id: 'e6', post_id: 'g', duties: 10 }]).id, true);
  const save = localDb.invoices.save;
  let saves = 0;
  localDb.invoices.save = ((x: InvoiceRecord) => { saves++; return save(x); }) as typeof save;
  try {
    const r = billMonth('2026-09');
    assert.equal(r.invoices.length, 2);
    assert.equal(saves, 0, 'one saveMany for the month');
  } finally {
    localDb.invoices.save = save;
  }
  const drafts = localDb.invoices.getAll();
  assert.ok(drafts.every((i) => i.status === 'Draft'));
  assert.deepEqual(tdsReceivable(drafts), [], 'a draft is not a bill yet');
  assert.equal(tdsReceivable(drafts.map((i) => ({ ...i, status: 'Sent' }))).reduce((s, r) => s + r.bills, 0), 2);
});

test('logistics pnlRows: a draft bill or a quotation tagged to a job is not revenue (and does not mark it billed)', async () => {
  const { pnlRows } = await import('../src/lib/logistics/lg-costing.ts');
  const job = { id: 'j1', status: 'delivered', date: '2026-10-01' } as never;
  const doc = (o: Partial<InvoiceRecord>) => bill({ lg: { job_id: 'j1' }, taxable_value: 1000, ...o } as Partial<InvoiceRecord>);
  const f = { inr: (a: number) => a, recovery: () => 0 };
  const [r] = pnlRows([job], [doc({ id: 'q', doc_type: 'QUOTATION' }), doc({ id: 'd', status: 'Draft' })], [], f);
  assert.equal(r.revenue, 0);
  assert.equal(r.docs, 0);
  assert.equal(r.unbilled, true);
  const [live] = pnlRows([job], [doc({ id: 'a' }), doc({ id: 'cn', doc_type: 'CREDIT_NOTE', taxable_value: 200 }), doc({ id: 'cd', doc_type: 'CREDIT_NOTE', status: 'Draft', taxable_value: 300 })], [], f);
  assert.equal(live.revenue, 800);
});

test('works recordDeductionRow refuses a cancelled RA bill before any journal is made', async () => {
  const { recordDeductionRow } = await import('../src/lib/works/ra-receivable.ts');
  const { installSettings } = await import('./helpers/world.ts');
  const { setTable, getTable, KEYS } = await import('../src/lib/storage.ts');
  installSettings();
  setTable(KEYS.invoices, [bill({ status: 'Cancelled', ra_deductions: [{ kind: 'gst_tds', label: 'GST TDS', amount: 20 }] } as Partial<InvoiceRecord>)]);
  assert.throws(() => recordDeductionRow('i1', 'gst_tds', { date: '2026-11-01' }), /RA bill is cancelled/);
  assert.equal(getTable('transactions').length, 0);
  assert.equal(getTable('vouchers').length, 0);
});

test('solar jobMoney: the due nets the TDS the customer deducted (it is never paid to us)', async () => {
  const { jobMoney } = await import('../src/lib/solar/so-job.ts');
  const m = jobMoney([{ so: { job_id: 'j' }, doc_type: 'TAX_INVOICE', status: 'Partially Paid', total: 11800, tds_amount: 200, amount_paid: 5000 } as never]).get('j')!;
  assert.equal(m.billed, 11800);
  assert.equal(m.due, 6600);
});

test('travel tripLines: a zero-margin booking billed with pass-through lines gets a line_ref (it never shows unbilled)', async () => {
  const { tripLines } = await import('../src/lib/travel/tv-bill.ts');
  const b = (o: Record<string, unknown>) => ({ trip_id: 't', component: 'hotel', start: '2026-10-01', cost: 0, sell: 0, status: 'confirmed', ...o }) as never;
  const open = [b({ id: 'pa', component: 'air', cost: 10000, sell: 10000, pure_agent: true }), b({ id: 'h', cost: 0, sell: 0 })];
  const { items, refs } = tripLines('Goa (T1)', 'agent', '2026-10-05', open);
  assert.equal(items.length, 1);
  assert.equal(refs.get('pa'), items[0].id);
  assert.equal(refs.get('h'), items[0].id, 'the zero-margin booking is billed on that invoice too');
});

// @end
