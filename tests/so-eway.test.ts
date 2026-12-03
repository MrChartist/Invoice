/**
 * R22-A4 e-Way hook: a solar contract with the 70:30 split moves the goods share only (value + its tax); the
 * installation line (SAC) is left out, with the "goods share" note. A bill without `so.split` gets no note.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { clientMH, createViaStore, installSettings } from './helpers/world.ts';
import { buildEway } from '../src/lib/eway.ts';
import { contractLines, soSplit, splitSnap, type SoSplit } from '../src/lib/solar/so-split.ts';

beforeEach(() => {
  resetStorage();
  installSettings();
});

test('e-Way value = goods share of the contract (+ its GST); the service line is left out', () => {
  const s = soSplit(174472, 'exclusive', '2026-11-01') as SoSplit;
  let n = 0;
  const made = contractLines(s, { kitName: 'Kit', kitHsn: '8541', sac: '9954', contract: 'c', newId: () => `x${++n}` });
  const rec = createViaStore({ client: clientMH, date: '2026-11-05', lines: made.items.map((i) => ({ name: i.name, rate: i.rate, qty: 1, tax: i.tax_rate, hsn: i.hsn })) });
  const r = buildEway({ ...rec, so: { split: splitSnap(s, 'exclusive') } });
  assert.deepEqual(r.bill.itemList.map((i) => i.hsnCode), [8541]);
  assert.equal(r.bill.totalValue, 122130.4);
  assert.equal(r.bill.totInvValue, Math.round(122130.4 * 1.05 * 100) / 100);
  assert.match(r.assumptions.find((a) => a.code === 'SOLAR_SPLIT')?.message ?? '', /goods share.*verify with your CA/);
  assert.ok(!buildEway(rec).assumptions.some((a) => a.code === 'SOLAR_SPLIT'));
});
