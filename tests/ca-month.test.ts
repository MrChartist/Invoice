/** "Send this month to my CA": the readiness list, and a ZIP whose figures are the Reports page's figures for the month. */
import './helpers/shim.ts';
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { freezeDate, resetStorage, thawDate } from './helpers/shim.ts';
import { clientMH, clientRetail, createViaStore, gstin, installSettings, SELLER, SELLER_GSTIN } from './helpers/world.ts';
import { caChecks, caMonthEmpty, loadCaMonth, type CaCheckId } from '../src/lib/ca-month.ts';
import { buildCaMonthZip } from '../src/lib/ca-month-zip.ts';
import { openZip } from '../src/lib/zip.ts';
import { parseCsv } from '../src/lib/csv.ts';
import { salesByCustomer, salesDocs } from '../src/lib/sales-reports.ts';
import { localDb } from '../src/lib/localDb.ts';
import { getTable, setTable } from '../src/lib/storage.ts';

const MAY = { start: '2025-05-01', end: '2025-05-31' };
const bill = (over: Record<string, unknown>) => ({ id: 'b1', bill_number: 'P-1', date: '2025-05-06', vendor_name: 'Paper Co', vendor_gstin: gstin('27AAACB2230M1Z'), taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180, status: 'Unpaid', itc_eligible: true, ...over });
const state = (month = '2025-05') => Object.fromEntries(caChecks(loadCaMonth(month)).map((c) => [c.id, `${c.state}:${c.count}`])) as Partial<Record<CaCheckId, string>>;

beforeEach(() => { resetStorage(); installSettings(); freezeDate('2025-06-10T09:00:00'); });
afterEach(() => thawDate());

function seedMay() {
  createViaStore({ client: clientMH, date: '2025-05-01', lines: [{ name: 'Chair', hsn: '9403', qty: 2, rate: 1000, tax: 18 }] } as never);
  createViaStore({ client: clientRetail, date: '2025-05-31', lines: [{ name: 'Lamp', hsn: '9405', qty: 1, rate: 500, tax: 18 }] } as never);
  createViaStore({ client: clientMH, date: '2025-06-01', lines: [{ name: 'Next month', hsn: '9403', qty: 1, rate: 9999, tax: 18 }] } as never);
  setTable('purchases', [bill({}), bill({ id: 'b2', bill_number: 'P-2', vendor_gstin: '' }), bill({ id: 'b3', bill_number: 'P-3', date: '2025-06-02' })]);
}

test('an empty month has nothing to send', () => {
  assert.equal(caMonthEmpty(loadCaMonth('2025-05')), true);
  seedMay();
  assert.equal(caMonthEmpty(loadCaMonth('2025-05')), false);
  assert.equal(caMonthEmpty(loadCaMonth('2025-04')), true);
});

test('the list names what is missing, and the supplier finding opens its bill', () => {
  seedMay();
  const s = state();
  assert.equal(s.sales, 'ok:0');
  assert.equal(s.purchases, 'ok:0');
  assert.equal(s.drafts, 'ok:0');
  assert.equal(s.suppliers, 'look:1');
  assert.equal(s.bank, 'look:1', 'no statement for May');
  assert.equal(loadCaMonth('2025-05').suppliers[0].items[0].link, '/expenses?doc=b2');

  setTable('bank_statements', [{ id: 's1', imported_at: '', bank_label: 'HDFC', file_name: 'x.csv', lines: [
    { id: 'l0', date: '2025-04-30', narration: 'April', ref: '', debit: 1, credit: 0 },
    { id: 'l1', date: '2025-05-02', narration: 'A', ref: '', debit: 0, credit: 5, matched_to: { type: 'manual' } },
    { id: 'l2', date: '2025-05-31', narration: 'B', ref: '', debit: 7, credit: 0 },
    { id: 'l3', date: '2025-05-31', narration: 'gone', ref: '', debit: 7, credit: 0, matched_to: { type: 'payment', id: 'deleted' } },
  ] }]);
  const m = loadCaMonth('2025-05');
  assert.deepEqual([m.bank.total, m.bank.open], [3, 2], 'only May; a match whose entry was deleted is open again');
  setTable('invoices', getTable<Record<string, unknown>>('invoices').map((i, n) => (n === 0 ? { ...i, status: 'Draft' } : i)));
  const all = getTable<{ status: string; issue_date: string }>('invoices');
  assert.equal(loadCaMonth('2025-05').drafts.count, all.filter((i) => i.status === 'Draft' && i.issue_date.startsWith('2025-05')).length);
});

test('the ZIP opens, lists its own files and its registers add up to the Reports page', async () => {
  seedMay();
  const m = loadCaMonth('2025-05');
  const { file } = await buildCaMonthZip(m);
  const zip = openZip(new Uint8Array(await file.arrayBuffer()));
  const read = async (name: string) => new TextDecoder().decode(await zip.read(name));
  const names = zip.entries.map((e) => e.name);
  assert.equal(names[0], 'README.txt');
  const readme = await read('README.txt');
  for (const n of names.slice(1)) assert.ok(readme.includes(n), n);
  assert.match(readme, /verify with your CA before filing/);
  assert.match(readme, /P-2/);

  const rep = salesByCustomer(salesDocs(localDb.invoices.getAll()).docs, MAY).totals;
  assert.equal(rep.total, 2950, '(2,000 + 500) x 1.18, June left out');
  const sum = async (name: string, col: string) => {
    const rows = parseCsv(await read(name));
    const i = rows[0].indexOf(col);
    assert.ok(i >= 0, col);
    return rows.slice(1).reduce((t, r) => t + Number(r[i]), 0);
  };
  assert.equal(await sum('Sales/Sales_register_2025-05.csv', 'Invoice Total'), rep.total);
  assert.equal(await sum('Sales/Sales_register_2025-05.csv', 'Taxable Value'), rep.taxable);
  assert.equal(await sum('Purchases/Purchase_register_2025-05.csv', 'Bill Total'), 2360);
  assert.ok(names.some((n) => n === `GST/GSTR1_${SELLER_GSTIN}_052025.json`));
  assert.ok(names.includes('Tally/2_Vouchers_2025-05.xml') && names.includes('Accounts/PnL_2025-05.csv'));
});

test('an expense saved without a supplier is counted and is in the purchase register, as in the books', async () => {
  setTable('purchases', [bill({ id: 'e1', kind: 'EXPENSE', bill_number: '', vendor_name: '', vendor_gstin: '', itc_eligible: false, category: 'Marketing' })]);
  const m = loadCaMonth('2025-05');
  assert.deepEqual(m.purchases, { count: 1, total: 1180 });
  const { file } = await buildCaMonthZip(m);
  const zip = openZip(new Uint8Array(await file.arrayBuffer()));
  const rows = parseCsv(new TextDecoder().decode(await zip.read('Purchases/Purchase_register_2025-05.csv')));
  assert.equal(rows[1][rows[0].indexOf('Vendor Name')], 'Unknown vendor');
});

test('no GSTIN, composition and QRMP: no return file that would be the wrong one', async () => {
  seedMay();
  const files = async () => { const { file } = await buildCaMonthZip(loadCaMonth('2025-05')); return openZip(new Uint8Array(await file.arrayBuffer())).entries.map((e) => e.name); };
  installSettings({ gst_filing_frequency: 'qrmp' });
  assert.ok((await files()).some((n) => n.startsWith('GST/GSTR3B')));
  assert.ok(!(await files()).some((n) => n.endsWith('.json')));
  for (const over of [{ gst_scheme: 'composition' }, { companyGstin: '' }]) {
    installSettings({ profiles: [{ ...SELLER, ...over }] } as never);
    assert.ok(!(await files()).some((n) => n.startsWith('GST/GSTR')), JSON.stringify(over));
    assert.equal(state().gst, 'none:0');
  }
});
