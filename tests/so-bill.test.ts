/**
 * R22-B1 job bill and advances: one invoices write; an advance taxed on the service share only (30 % at 18 %); billing
 * the job adjusts its advances and leaves the right balance; GSTR-1 11A / 11B carry only the service share; cancelling the
 * bill frees the job (derived billed state); the milestone plan by stages reached.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { clientMH, installSettings, SELLER_GSTIN } from './helpers/world.ts';
import { localDb } from '../src/lib/localDb.ts';
import { getTable, setTable, KEYS } from '../src/lib/storage.ts';
import { advanceTaxEvents } from '../src/lib/advance-tax.ts';
import { loadAdvances } from '../src/lib/advances.ts';
import { buildGstReport } from '../src/lib/gst-reports.ts';
import { blankJob, jobMoney } from '../src/lib/solar/so-job.ts';
import { saveSolarJob } from '../src/lib/solar/so-save.ts';
import { milestonesDue, soAdvanceTax } from '../src/lib/solar/so-bill.ts';
import { soSplit, type SoSplit } from '../src/lib/solar/so-split.ts';
import { billJob, jobAdvances, receiveJobAdvance } from '../src/lib/solar/so-issue-io.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

beforeEach(() => {
  resetStorage();
  installSettings({ industry_packs: ['solar'], solar_kind: 'rooftop' } as never);
  setTable(KEYS.clients, [clientMH]);
});

const job = (): SolarJob => saveSolarJob({ ...blankJob('2026-11-02', '27'), client_id: clientMH.id!, site: { address: 'Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '17001', dc_kwp: 3.24, cfa: { expected: 78000, to: 'consumer' } } as SolarJob).job;

test('soAdvanceTax: the service share (30 %) at 18 %, none on the goods share', () => {
  assert.deepEqual(soAdvanceTax(100000, '2026-11-01'), { share: 0.3, rate: 18, service: 30000, tax: Math.round((30000 * 18 / 118) * 100) / 100 });
  assert.equal(soAdvanceTax(100000, '2018-06-01'), null);
});

test('advance on the service share; Bill job: one write, advance adjusted, balance right; 11A / 11B service share only', () => {
  const j = job();
  const adv = receiveJobAdvance(j, { amount: 59000, date: '2026-11-03', method: 'Bank transfer', milestone: 'Advance' });
  assert.equal(adv.tax.share, 0.3);
  assert.equal(adv.tax.cgst + adv.tax.sgst, 2700, 'tax in 17,700 at 18 %');
  assert.equal(adv.tax.taxable, 15000);
  assert.deepEqual(jobAdvances(j.id).map((a) => a.id), [adv.id]);

  let writes = 0;
  const save = localDb.invoices.saveMany;
  localDb.invoices.saveMany = (l) => { writes++; return save(l); };
  const sp = soSplit(174472, 'exclusive', '2026-11-20') as SoSplit;
  const { invoice, adjusted } = billJob({ job: j, split: sp, basis: 'exclusive', kwp: 3.24, date: '2026-11-20' });
  localDb.invoices.saveMany = save;
  assert.equal(writes, 1);
  assert.equal(invoice.so?.job_id, j.id);
  assert.equal(adjusted, 59000);
  const m = jobMoney(localDb.invoices.getAll()).get(j.id)!;
  assert.equal(m.billed, invoice.total);
  assert.equal(m.due, Math.round((invoice.total - 59000) * 100) / 100);

  const ev = advanceTaxEvents(loadAdvances(), localDb.payments.getAll(), localDb.invoices.getAll());
  const g1 = buildGstReport(localDb.invoices.getAll(), [], { period: { kind: 'month', fyStart: 2026, month: 11 }, gstin: SELLER_GSTIN, advances: ev }).gstr1;
  assert.deepEqual(g1.at?.map((r) => [r.rate, r.taxable, r.cgst + r.sgst]), [[18, 15000, 2700]]);
  assert.deepEqual(g1.txpd?.map((r) => [r.rate, r.taxable, r.cgst + r.sgst]), [[18, 15000, 2700]]);

  // Cancelling the bill frees the job (derived state).
  setTable(KEYS.invoices, getTable<{ id: string; status: string }>(KEYS.invoices).map((d) => (d.id === invoice.id ? { ...d, status: 'Cancelled' } : d)));
  assert.equal(jobMoney(localDb.invoices.getAll()).get(j.id), undefined);
});

test('milestone plan: due by the stages reached, less received', () => {
  const plan = [{ label: 'Advance', pct: 20 }, { label: 'Material', pct: 60 }, { label: 'Commissioning', pct: 20 }];
  assert.deepEqual(milestonesDue({ stages: {} }, plan, 200000, 0), { reached: ['Advance'], due: 40000 });
  assert.deepEqual(milestonesDue({ stages: { material: '2026-11-05' } }, plan, 200000, 40000), { reached: ['Advance', 'Material'], due: 120000 });
  assert.equal(milestonesDue({ stages: { material: '2026-11-05', commissioned: '2026-11-25' } }, plan, 200000, 250000).due, 0);
});
