/**
 * R22-B2 / B3 subsidy and loan tracker: "waiting for subsidy" vs overdue, CFA expected by inspection + 15 days, the
 * collect reminder on the credited date, the loan case expects no collection, e-token mismatch, money buckets.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { moneyBuckets, subsidyRow } from '../src/lib/solar/so-bill.ts';
import { blankJob } from '../src/lib/solar/so-job.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

const job = (x: Partial<SolarJob> = {}): SolarJob => ({ ...blankJob('2026-09-01', '27'), id: 'j1', client_id: 'c', dc_kwp: 3, cfa: { expected: 78000, to: 'consumer' }, ...x });

test('collect after subsidy: the open balance up to the CFA waits (not overdue) until credited', () => {
  const r = subsidyRow(job({ stages: { inspection: '2026-10-01' } }), 100000, true, '2026-10-10');
  assert.deepEqual([r.waiting, r.overdue, r.expectedBy, r.late], [78000, 22000, '2026-10-16', false]);
  assert.equal(subsidyRow(job({ stages: { inspection: '2026-10-01' } }), 100000, true, '2026-10-17').late, true);
  assert.deepEqual([subsidyRow(job(), 100000, false, '2026-10-10').waiting, subsidyRow(job(), 100000, false, '2026-10-10').overdue], [0, 100000]);
});

test('credited: the collect reminder carries the credited date; nothing waits any more', () => {
  const r = subsidyRow(job({ stages: { inspection: '2026-10-01', cfa_credited: '2026-10-12' }, cfa: { expected: 78000, credited_amount: 78000, to: 'consumer' } }), 78000, true, '2026-10-12');
  assert.deepEqual(r.collect, { amount: 78000, on: '2026-10-12' });
  assert.equal(r.waiting, 0);
  assert.equal(r.overdue, 78000);
});

test('loan: the CFA goes to the loan account; no waiting, no collection', () => {
  const r = subsidyRow(job({ loan: { lender: 'SBI', amount: 150000 }, cfa: { expected: 78000, credited_amount: 78000, to: 'loan' } }), 50000, true, '2026-10-12');
  assert.equal(r.loan, true);
  assert.equal(r.collect, undefined);
  assert.equal(r.waiting, 0);
});

test('e-token amount that differs from the expected CFA is listed', () => {
  assert.equal(subsidyRow(job({ cfa: { expected: 78000, token_amount: 60000, to: 'consumer' } }), 0, true, '2026-10-12').mismatch, -18000);
  assert.equal(subsidyRow(job({ cfa: { expected: 78000, token_amount: 78000, to: 'consumer' } }), 0, true, '2026-10-12').mismatch, undefined);
});

test('money buckets: booked, unbilled, unpaid, waiting for subsidy, inspection pending, net meter pending', () => {
  const jobs = [
    job({ id: 'a' }),
    job({ id: 'b', stages: { installed: '2026-10-01', portal_upload: '2026-10-02' } }),
    job({ id: 'c', stages: { installed: '2026-10-01', inspection: '2026-10-05' } }),
  ];
  const money = new Map([['c', { billed: 200000, due: 100000 }]]);
  const b = moneyBuckets(jobs, money, true, '2026-11-01', 15);
  assert.deepEqual([b.booked.count, b.unbilled.count, b.unpaid.amount, b.subsidy.amount, b.inspection.count, b.net_meter.count], [1, 1, 22000, 78000, 1, 1]);
});
