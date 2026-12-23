/**
 * Loop 10 (books): every Demo company profile ties out. For each profile (and the pack-driven rows of agri, mfg,
 * professional, travel, manpower, society, logistics and the single trades of profiles.ts `demoTrade`) the sample data is loaded into a Demo company and:
 *   - the trial balance balances (movements and closing), the ledger has no warnings and the integrity check passes;
 *   - the balance sheet balances (with and without the closing-stock valuer) and its profit is the P&L's;
 *   - the cash-flow statement explains the change in cash;
 *   - Sundry debtors = the Receivables report (in total and party by party), Sundry creditors = bill-wise payables;
 *   - the Books (simple) P&L and the cash / bank books agree with the ledger.
 * Two anchor days: one deep in a financial year, one just after 1 April (the sample spans two FYs).
 * Then the Books-vs-ledger fixes of this round, each on its own: ITC reversed on a bill, a realised exchange
 * difference, TDS challans and fixed assets paid from cash / bank.
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage, freezeDate, thawDate } from './helpers/shim.ts';
import { buildDemoDataset, loadDemoData, type DemoProfile } from '../src/lib/demo-data.ts';
import { demoExtras } from '../src/lib/demo/profiles.ts';
import { localDb } from '../src/lib/localDb.ts';
import { writeRegistry } from '../src/lib/company-registry.ts';
import {
  A,
  buildLedger,
  cashFlowStatement,
  closingBalances,
  ledgerBalanceSheet,
  ledgerProfitAndLoss,
  loadLedger,
  loadStockValuer,
  partiesOf,
  trialBalance,
  type LedgerInput,
} from '../src/lib/ledger/index.ts';
import { EMPTY_BOOKS, buildVouchers, cashBook, fyPeriod, fyStartYearOf, gstSummary, loadBooksData, profitAndLoss, type BooksData } from '../src/lib/books.ts';
import { buildReceivables } from '../src/lib/receivables.ts';
import { billwisePayables, payablesTotals } from '../src/lib/billwise.ts';
import { expenseReport } from '../src/lib/sales-reports.ts';
import { loadIntegrity } from '../src/lib/year-end-store.ts';
import { getTable, setTable } from '../src/lib/storage.ts';
import { loadChallans } from '../src/lib/tds-payables.ts';
import { loadAssets } from '../src/lib/ledger/assets.ts';
import type { Payment } from '../src/types/invoice.ts';

const DAYS = ['2026-10-07', '2026-05-20'];

const CASES: Array<{ name: string; profile: DemoProfile; business_type: string; packs: string[] }> = [
  { name: 'trading', profile: 'trading', business_type: 'wholesale', packs: [] },
  { name: 'trading packs', profile: 'trading', business_type: 'wholesale', packs: ['distributor', 'commodity', 'agency'] },
  { name: 'counter', profile: 'counter', business_type: 'kirana', packs: [] },
  { name: 'services', profile: 'services', business_type: 'services', packs: [] },
  { name: 'transport', profile: 'transport', business_type: 'transport', packs: ['transport'] },
  { name: 'works', profile: 'works', business_type: 'contractor', packs: ['works'] },
  { name: 'agri', profile: 'trading', business_type: 'manufacturer', packs: ['agri', 'dairy'] },
  { name: 'mfg', profile: 'trading', business_type: 'manufacturer', packs: ['shopfloor'] },
  { name: 'professional', profile: 'services', business_type: 'services', packs: ['practice'] },
  { name: 'travel', profile: 'services', business_type: 'services', packs: ['travel'] },
  { name: 'manpower', profile: 'services', business_type: 'services', packs: ['manpower'] },
  { name: 'society', profile: 'services', business_type: 'nonprofit', packs: ['society'] },
  { name: 'logistics', profile: 'transport', business_type: 'transport', packs: ['logistics'] },
  { name: 'petrol pump', profile: 'counter', business_type: 'kirana', packs: ['fuel'] },
  { name: 'LPG distributor', profile: 'counter', business_type: 'kirana', packs: ['lpg'] },
  { name: 'hotel', profile: 'trading', business_type: 'hotel', packs: ['hotel'] },
  { name: 'restaurant', profile: 'counter', business_type: 'restaurant', packs: [] },
  { name: 'solar', profile: 'trading', business_type: 'contractor', packs: ['solar'] },
  { name: 'clinic', profile: 'services', business_type: 'services', packs: ['clinic'] },
  { name: 'salon', profile: 'services', business_type: 'services', packs: ['salon'] },
  { name: 'gym', profile: 'services', business_type: 'services', packs: ['fitness'] },
  { name: 'workshop', profile: 'services', business_type: 'services', packs: ['workshop'] },
  { name: 'school', profile: 'trading', business_type: 'institution', packs: ['fees'] },
  { name: 'coaching', profile: 'services', business_type: 'services', packs: ['fees'] },
  { name: 'leases', profile: 'trading', business_type: 'property', packs: ['leases'] },
];

const paise = (r: number) => Math.round(r * 100);

/** Ledger cash + bank (every CASH_BANK ledger) at the end of `day`, paise. */
function ledgerCashBank(ledger: ReturnType<typeof buildLedger>, day: string): { cash: number; bank: number } {
  const bal = closingBalances(ledger, day);
  let bank = 0;
  for (const a of ledger.accounts) if (a.group === 'CASH_BANK' && a.id !== A.cash) bank += bal.get(a.id) ?? 0;
  return { cash: bal.get(A.cash) ?? 0, bank };
}

for (const today of DAYS) {
  for (const c of CASES) {
    test(`demo books tie out: ${c.name} (${today})`, async () => {
      resetStorage();
      freezeDate(today);
      try {
        writeRegistry({ active: 'demo1', list: [{ id: 'default', name: 'Main', created: '' }, { id: 'demo1', name: 'Demo', created: '', demo: true }] });
        localDb.settings.save({ ...localDb.settings.get(), demo_company: true, business_type: c.business_type, industry_packs: c.packs } as never);
        const extras = await demoExtras(c.profile, { today, base: buildDemoDataset(today), packs: c.packs, businessType: c.business_type });
        const loaded = loadDemoData({ today, confirm: true, extras });
        assert.ok(loaded.ok, JSON.stringify(loaded));

        const ledger = loadLedger();
        assert.deepEqual(ledger.warnings, [], 'no voucher left out');
        const period = fyPeriod(fyStartYearOf(today));
        const ytd = { start: period.start, end: today };

        // Trial balance.
        const tb = trialBalance(ledger, period);
        assert.equal(tb.totals.debit, tb.totals.credit, 'TB movements Dr = Cr');
        assert.equal(tb.totals.closingDr, tb.totals.closingCr, 'TB closing Dr = Cr');
        assert.ok(tb.totals.debit > 0, 'the sample posts something');
        assert.deepEqual(loadIntegrity(ledger, today).issues, [], 'integrity check clean');

        // P&L <-> balance sheet, with and without report-time stock.
        for (const stock of [undefined, loadStockValuer()]) {
          const pl = ledgerProfitAndLoss(ledger, ytd, stock);
          const bs = ledgerBalanceSheet(ledger, today, stock);
          assert.equal(bs.difference, 0, 'balance sheet balances');
          assert.equal(bs.profitForYear, pl.netProfit, 'balance-sheet profit = P&L profit');
          assert.equal(cashFlowStatement(ledger, ytd, stock).difference, 0, 'cash flow explains the change in cash');
        }

        // Receivables: Sundry debtors = the Receivables report, party by party.
        const bal = closingBalances(ledger, today);
        const rec = buildReceivables(
          { invoices: localDb.invoices.getAll(), payments: getTable<Payment>('transactions'), clients: getTable('clients'), advances: getTable('advances'), links: getTable('doc_links') },
          { now: new Date(`${today}T12:00:00`) },
        );
        assert.equal(bal.get(A.debtors) ?? 0, paise(rec.totals.net), 'debtors = receivables');
        for (const party of partiesOf(ledger, A.debtors)) {
          const r = rec.parties.find((p) => p.name === party);
          assert.equal(closingBalances(ledger, today, party).get(A.debtors) ?? 0, paise(r?.net ?? 0), `debtor ${party}`);
        }

        // Payables: Sundry creditors (credit balance) = bill-wise payables.
        const payables = payablesTotals(billwisePayables({
          purchases: getTable('purchases'), payments: getTable('purchase_payments'), vendorPayments: getTable('vendor_payments'), vendors: getTable('vendors'),
          asOf: today, returns: getTable('purchase_returns'), receipts: getTable('transactions'),
        }));
        assert.equal(-(bal.get(A.creditors) ?? 0), paise(payables.net), 'creditors = bill-wise payables');

        // Books (simple) P&L and cash / bank books agree with the ledger.
        const books = loadBooksData();
        assert.equal(paise(profitAndLoss(books, ytd, 'accrual').netProfit), ledgerProfitAndLoss(ledger, ytd).netProfit, 'Books P&L = ledger P&L');
        const vouchers = buildVouchers(books);
        const lc = ledgerCashBank(ledger, today);
        assert.equal(paise(cashBook(vouchers, books.openings, 'cash', period).closing), lc.cash, 'cash book = ledger cash');
        assert.equal(paise(cashBook(vouchers, books.openings, 'bank', period).closing), lc.bank, 'bank book = ledger bank');
      } finally {
        thawDate();
      }
    });
  }
}

/* ── The Books (simple) reports agree with the ledger ─────────── */

const FY = { start: '2025-04-01', end: '2026-03-31' };
const ledgerOf = (data: BooksData, over: Partial<LedgerInput> = {}) => buildLedger({ ...data, userAccounts: [], manual: [], assets: [], today: FY.end, ...over });

test('ITC reversed on a bill is a cost and not a credit in the Books P&L, GST summary and expense report, as in the ledger', () => {
  // ₹1,000 + 18 % GST, ₹90 of the ITC reversed (Rule 42 / 43 / 37 …).
  const data: BooksData = { ...EMPTY_BOOKS, purchases: [{ id: 'p1', date: '2025-06-01', vendor_name: 'V', taxable_value: 1000, cgst: 90, sgst: 90, total: 1180, itc_reversed: 90, category: 'Purchases' }] };
  const ledger = ledgerOf(data);
  const pl = profitAndLoss(data, FY);
  assert.equal(pl.netProfit, -1090);
  assert.equal(paise(pl.netProfit), ledgerProfitAndLoss(ledger, FY).netProfit);
  const g = gstSummary(data, FY);
  assert.equal(g.itc, 90, 'only the ITC kept is a credit');
  const bal = closingBalances(ledger, FY.end);
  assert.equal(paise(g.itc), (bal.get(A.inCgst) ?? 0) + (bal.get(A.inSgst) ?? 0) + (bal.get(A.inIgst) ?? 0), 'GST summary ITC = the ledger input heads');
  // Expense report: cost + ITC = taxable + GST, and its cost is the P&L's.
  const rep = expenseReport(data.purchases, data.vendors, FY);
  assert.deepEqual([rep.totals.cost, rep.totals.itc, rep.totals.gst], [1090, 90, 180]);
  assert.equal(rep.totals.cost, pl.totalExpenses);
  // Cash basis: the cost is recognised as the bill is paid (here in full).
  const paid: BooksData = { ...data, purchasePayments: [{ id: 'pp1', purchase_id: 'p1', amount: 1180, date: '2025-06-10', method: 'Bank transfer' }] };
  assert.equal(profitAndLoss(paid, FY, 'cash').netProfit, -1090);
  // A reversal can never exceed the bill's GST, and is ignored when no ITC was claimed.
  const over: BooksData = { ...EMPTY_BOOKS, purchases: [{ id: 'p2', date: '2025-06-01', vendor_name: 'V', taxable_value: 1000, igst: 180, total: 1180, itc_reversed: 500 }] };
  assert.equal(profitAndLoss(over, FY).netProfit, -1180);
  assert.equal(gstSummary(over, FY).itc, 0);
  const blocked: BooksData = { ...EMPTY_BOOKS, purchases: [{ id: 'p3', date: '2025-06-01', vendor_name: 'V', taxable_value: 1000, igst: 180, total: 1180, itc_eligible: false, itc_reversed: 90 }] };
  assert.equal(profitAndLoss(blocked, FY).netProfit, -1180);
  assert.equal(paise(profitAndLoss(blocked, FY).netProfit), ledgerProfitAndLoss(ledgerOf(blocked), FY).netProfit);
});

test('a realised exchange gain / loss on a foreign receipt reaches the Books P&L (both bases), as in the ledger', () => {
  const usd = { id: 'F', invoice_number: 'INV/1', doc_type: 'INVOICE', status: 'Paid', issue_date: '2025-06-01', currency: 'USD', exchange_rate: 83, client: { name: 'Globex' }, taxable_value: 100, tax_amount: 0, total: 100 };
  for (const [rate, diff] of [[85, 200], [82.5, -50]] as const) {
    const data: BooksData = { ...EMPTY_BOOKS, invoices: [usd] as BooksData['invoices'], transactions: [{ id: 'r1', invoice_id: 'F', amount: 100, date: '2025-07-01', method: 'Bank transfer', realised_rate: rate }] as Payment[] };
    const ledger = ledgerOf(data);
    const pl = profitAndLoss(data, FY);
    assert.equal(pl.netProfit, 8300 + diff);
    assert.equal(paise(pl.netProfit), ledgerProfitAndLoss(ledger, FY).netProfit);
    assert.equal(profitAndLoss(data, FY, 'cash').netProfit, 8300 + diff, 'cash basis: the rupees actually realised');
    assert.ok(pl.expenses.some((e) => e.category === 'Foreign exchange (gain) / loss' && e.amount === -diff && !e.direct));
  }
  // No realised rate: no difference, nothing extra.
  const plain: BooksData = { ...EMPTY_BOOKS, invoices: [usd] as BooksData['invoices'], transactions: [{ id: 'r1', invoice_id: 'F', amount: 100, date: '2025-07-01', method: 'Bank transfer' }] as Payment[] };
  assert.deepEqual(profitAndLoss(plain, FY).expenses, []);
});

test('TDS challans and fixed assets paid from cash / bank are in the Books cash and bank books, as in the ledger', () => {
  resetStorage();
  setTable('book_opening', [{ id: 'o1', account: 'bank', amount: 100000, as_of: '2025-04-01' }, { id: 'o2', account: 'cash', amount: 80000, as_of: '2025-04-01' }]);
  setTable('tds_challans', [
    { id: 'c1', kind: 'TDS', date: '2025-07-07', bsr_code: '1234567', challan_no: '00001', amount: 1000, interest: 50, fee: 0, others: 0, method: 'Bank transfer', deduction_keys: [] },
    { id: 'c2', kind: 'TCS', date: '2025-08-07', bsr_code: '1234567', challan_no: '00002', amount: 200, method: 'Cash', deduction_keys: [] },
  ]);
  setTable('fixed_assets', [
    { id: 'a1', name: 'Laptop', block: 'COMPUTER', account_id: 'fa_computers', cost: 60000, acquired_on: '2025-06-01', put_to_use: '2025-06-01', paid_from: 'cash', created_at: '' },
    { id: 'a2', name: 'Desk', block: 'FURNITURE', account_id: 'fa_furniture', cost: 5000, acquired_on: '2025-06-02', put_to_use: '2025-06-02', paid_from: 'bank', created_at: '' },
    // Bought on credit / recorded elsewhere: no cash moved.
    { id: 'a3', name: 'Lathe', block: 'PLANT_MACHINERY', account_id: 'fa_plant', cost: 9000, acquired_on: '2025-06-03', put_to_use: '2025-06-03', paid_from: 'creditors', party: 'Tools Co', created_at: '' },
    { id: 'a4', name: 'Chair', block: 'FURNITURE', account_id: 'fa_furniture', cost: 700, acquired_on: '2025-06-04', put_to_use: '2025-06-04', paid_from: '', created_at: '' },
    // Not an asset row the ledger reads (unknown block): left out of both.
    { id: 'a5', name: 'Junk', block: 'NOPE', account_id: 'fa_furniture', cost: 300, acquired_on: '2025-06-05', put_to_use: '2025-06-05', paid_from: 'cash', created_at: '' },
  ]);
  const books = loadBooksData();
  const vouchers = buildVouchers(books);
  const cash = cashBook(vouchers, books.openings, 'cash', FY);
  const bank = cashBook(vouchers, books.openings, 'bank', FY);
  assert.equal(cash.closing, 80000 - 60000 - 200);
  assert.equal(bank.closing, 100000 - 1050 - 5000);
  const ledger = ledgerOf(books, { assets: loadAssets(), challans: loadChallans() });
  assert.deepEqual(ledger.warnings, []);
  const lc = ledgerCashBank(ledger, FY.end);
  assert.equal(paise(cash.closing), lc.cash);
  assert.equal(paise(bank.closing), lc.bank);
  assert.equal(vouchers.find((v) => v.id === 'ch:c1')?.type, 'Payment');
});
