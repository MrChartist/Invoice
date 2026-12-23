/** Solar desk sums: the steps a job really has, its phase, marking a step done, the price agreed and spreading a payment. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billsOf, contractOf, phaseOf, progress, spreadPay, statusFor, withStage } from '../src/lib/solar/so-desk.ts';
import { blankJob, isInstalled, stageOf, stagesFor, stuckFor } from '../src/lib/solar/so-job.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

const job = (o: Partial<SolarJob> = {}): SolarJob => ({ ...blankJob('2026-05-01', '27'), id: 'j', client_id: 'c', scheme: 'pmsg', dc_kwp: 3.24, cfa: { expected: 78000, to: 'consumer' }, ...o });
const doc = (o: object) => ({ id: 'd', invoice_number: 'QTN/1', doc_type: 'QUOTATION', status: 'Sent', issue_date: '2026-05-02', items: [], total: 190000, so: { job_id: 'j' }, ...o }) as unknown as InvoiceRecord;

test('a job without a subsidy never waits for one; a dated step always shows', () => {
  const stages = { survey: '2026-05-02', feasibility: '2026-05-03', agreement: '2026-05-04', material: '2026-05-05', installed: '2026-05-06', inspection: '2026-05-07', net_meter: '2026-05-08', commissioned: '2026-05-09' };
  const ci = job({ scheme: 'none', segment: 'ci', cfa: { expected: 0, to: 'consumer' }, status: 'commissioned', stages });
  assert.ok(!stagesFor(ci).some((s) => ['portal_upload', 'token', 'cfa_credited'].includes(s)));
  assert.equal(stageOf(ci).next, undefined);
  assert.equal(stuckFor(ci, '2027-05-01', { token: 15 }), null);
  assert.equal(phaseOf(ci), 'done');
  assert.ok(stagesFor({ ...ci, stages: { ...stages, token: '2026-05-10' } }).includes('token'));
  assert.equal(phaseOf(job({ status: 'commissioned', stages: { ...stages, portal_upload: '2026-05-06' } })), 'subsidy');
  assert.deepEqual(progress(job()), { done: 0, of: 11 });
  assert.ok(!stagesFor(job({ grid: 'off_grid' })).includes('net_meter'));
});

test('an older job marked installed without a date is ready to bill', () => {
  assert.ok(isInstalled(job({ status: 'installed' })) && isInstalled(job({ stages: { installed: '2026-06-01' } })));
  assert.ok(!isInstalled(job({ status: 'won' })));
});

test('marking a step moves the status forward only, and a cancelled job stays cancelled', () => {
  const j = withStage(job(), 'installed', '2026-06-01');
  assert.equal(j.status, 'installed');
  assert.equal(withStage(j, 'installed', '').status, 'installed');
  assert.equal(statusFor({ status: 'cancelled', stages: { commissioned: '2026-06-02' } }), 'cancelled');
  const paid = withStage(j, 'cfa_credited', '2026-07-01', 78000);
  assert.equal(paid.cfa.credited_amount, 78000);
  assert.equal(withStage(paid, 'cfa_credited', '').cfa.credited_amount, undefined);
});

test('the price agreed is the last live quotation', () => {
  const split = (basis: string, gross: number) => ({ job_id: 'j', split: { basis, gross } });
  const docs = [doc({ id: 'a', so: split('inclusive', 172000) }), doc({ id: 'b', issue_date: '2026-05-09', total: 195000, so: split('exclusive', 176000) }), doc({ id: 'x', issue_date: '2026-05-10', status: 'Cancelled', so: split('inclusive', 1) })];
  assert.deepEqual([contractOf('j', docs)?.id, contractOf('j', docs)?.amount], ['b', 176000]);
  assert.equal(contractOf('j', docs.slice(0, 1))?.amount, 190000);
  assert.equal(contractOf('other', docs), undefined);
  assert.deepEqual(billsOf('j', [...docs, doc({ id: 'i2', doc_type: 'INVOICE', issue_date: '2026-06-02' }), doc({ id: 'i1', doc_type: 'INVOICE', issue_date: '2026-06-01' }), doc({ id: 'c', doc_type: 'CREDIT_NOTE' })]).map((d) => d.id), ['i1', 'i2']);
});

test('a payment fills the oldest bill first and never more than is open', () => {
  const open = [{ id: 'a', no: '1', due: 100.1 }, { id: 'b', no: '2', due: 0 }, { id: 'c', no: '3', due: 50 }];
  assert.deepEqual(spreadPay(120, open), [{ bill_id: 'a', ref: '1', amount: 100.1 }, { bill_id: 'c', ref: '3', amount: 19.9 }]);
  assert.equal(spreadPay(500, open).reduce((t, x) => t + x.amount, 0), 150.1);
  assert.deepEqual(spreadPay(0, open), []);
});
