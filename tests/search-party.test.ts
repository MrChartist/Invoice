/** Ctrl+K on a customer: their balance, their own statement, and the next steps (Payment in, New invoice). */
import './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installSettings } from './helpers/world.ts';
import { resetStorage } from './helpers/shim.ts';
import { localDb } from '../src/lib/localDb.ts';
import { KEYS, setTable } from '../src/lib/storage.ts';
import { searchAll } from '../src/lib/search.ts';
import { partyDesk } from '../src/components/command/tab-destinations.ts';

const all = () => true;
const find = (q: string) => searchAll(q, { data: { pages: [], actions: [] } });

beforeEach(() => {
  resetStorage();
  installSettings();
  localDb.clients.upsert({ id: 'c-ram', name: 'Ramesh Stores', city: 'Pune' } as never);
  localDb.clients.upsert({ id: 'c-new', name: 'Quiet Traders' } as never);
  setTable(KEYS.invoices, [{
    id: 'i1', invoice_number: 'INV/FY26-27/0001', doc_type: 'TAX_INVOICE', status: 'sent', invoice_date: '2026-06-01', due_date: '2026-06-10',
    currency: 'INR', client: { id: 'c-ram', name: 'Ramesh Stores' }, items: [], total: 1180, amount_paid: 0,
  }] as never);
});

test('a customer opens their own statement, with the balance and two next steps', () => {
  const rows = partyDesk(all)(find('ramesh')).filter((r) => r.group === 'clients');
  assert.equal(rows[0].href, '/receivables?tab=statements&party=c-ram');
  assert.match(rows[0].subtitle ?? '', /^To collect ₹1,180\.00 · Pune/);
  assert.deepEqual(rows.slice(1).map((r) => r.href), ['/clients?receive=c-ram', '/invoice?party=c-ram']);
});

test('no entries yet: their details open, never another party’s statement', () => {
  const [row] = partyDesk(all)(find('quiet traders')).filter((r) => r.group === 'clients');
  assert.equal(row.href, '/clients?edit=c-new');
});

test('a role without the rights sees no payment or bill row, and other results pass through', () => {
  const rows = partyDesk(() => false)(find('ramesh'));
  assert.equal(rows.filter((r) => r.group === 'clients').length, 1);
  const other = [{ id: 'nav:/x', group: 'pages', title: 'X', icon: 'page', score: 1, ranges: [] }] as never;
  assert.deepEqual(partyDesk(all)(other), other);
});

test('setup asks where the records are and opens that import', () => {
  const w = readFileSync('src/components/onboarding/SetupWizard.tsx', 'utf8');
  assert.match(w, /import=\$\{from === 'Tally' \? 'tally' : '1'\}/);
  assert.match(readFileSync('src/components/settings/DataPanel.tsx', 'utf8'), /get\('import'\) === 'tally'/);
});
