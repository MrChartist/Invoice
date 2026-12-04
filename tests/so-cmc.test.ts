/**
 * R22-C3 the free 5-year CMC: one `amc_contracts` row per job (idempotent), dates from commissioning (5 years, two visits
 * a year from the settings), reminders through the existing `amcReminders`, a complaint uses up no scheduled visit and
 * can be resolved; the OEM warranty swap moves stock at no value and swaps the job's serial. C4: the CMC provision is
 * off by default, and with a rate per kWp posts one journal at the bill and one release per FY, never twice.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { clientMH, installSettings } from './helpers/world.ts';
import { getTable, setTable, KEYS } from '../src/lib/storage.ts';
import { amcDb, amcReminders, contractStatus } from '../src/lib/amc.ts';
import { loadVouchers } from '../src/lib/ledger/vouchers.ts';
import { blankJob } from '../src/lib/solar/so-job.ts';
import { loadSolarJobs, saveSolarJob } from '../src/lib/solar/so-save.ts';
import { saveSolarSettings } from '../src/lib/solar/so-settings.ts';
import { addYears, cmcDraft, openComplaints } from '../src/lib/solar/so-cmc.ts';
import { fyOf, provisionPlan } from '../src/lib/solar/so-provision.ts';
import { addCmcVisit, ensureCmc, postCmcProvision, postCmcReleases, resolveComplaint } from '../src/lib/solar/so-recv-io.ts';
import { swapSerial } from '../src/lib/solar/so-stock-io.ts';
import { soSplit, type SoSplit } from '../src/lib/solar/so-split.ts';
import { billJob } from '../src/lib/solar/so-issue-io.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

beforeEach(() => {
  resetStorage();
  installSettings({ industry_packs: ['solar'], solar_kind: 'rooftop' } as never);
  setTable(KEYS.clients, [clientMH]);
});

const job = (p: Partial<SolarJob> = {}): SolarJob => saveSolarJob({ ...blankJob('2026-04-02', '27'), client_id: clientMH.id!, site: { address: 'Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '17001', dc_kwp: 3.24, cfa: { expected: 78000, to: 'consumer' }, ...p } as SolarJob).job;

test('no CMC before commissioning; one per job, idempotent; 5 years from commissioning at two visits a year', () => {
  const j = job();
  assert.equal(cmcDraft(j, 'x', 5, 2), null);
  assert.deepEqual(ensureCmc(j), { cmc: null, created: false });
  const c = job({ id: j.id, stages: { commissioned: '2026-05-10' } } as Partial<SolarJob>);
  const first = ensureCmc(c);
  assert.equal(first.created, true);
  assert.deepEqual([first.cmc?.start, first.cmc?.end, first.cmc?.value, first.cmc?.visits_per_year, first.cmc?.so], ['2026-05-10', '2031-05-09', 0, 2, { job_id: j.id, kind: 'cmc' }]);
  assert.equal(first.cmc?.client_name, clientMH.name);
  const again = ensureCmc(loadSolarJobs()[0]);
  assert.equal(again.created, false);
  assert.equal(again.cmc?.id, first.cmc?.id);
  assert.equal(amcDb.all().length, 1, 'one CMC per job');
  assert.equal(loadSolarJobs()[0].cmc_id, first.cmc?.id);
  assert.equal(contractStatus(first.cmc!, '2026-06-01').schedule.length, 10);
  assert.equal(addYears('2028-02-29', 5), '2033-03-01');
});

test('reminders reuse amcReminders; a complaint uses up no scheduled visit and can be resolved', () => {
  const j = job({ stages: { commissioned: '2026-05-10' } });
  const c = ensureCmc(j).cmc!;
  const due = amcReminders([c], '2026-05-10');
  assert.equal(due[0]?.kind, 'visit');
  assert.match(due[0].text, /visit 1 of 10/);
  addCmcVisit(c.id, { date: '2026-06-01', note: 'Inverter trips', kind: 'complaint' });
  let now = amcDb.all()[0];
  assert.equal(contractStatus(now, '2026-06-02').done, 0, 'a complaint is not a scheduled visit');
  assert.deepEqual(openComplaints(now), [0]);
  addCmcVisit(c.id, { date: '2026-06-05', kind: 'visit' });
  now = resolveComplaint(c.id, 0, '2026-06-03');
  assert.equal(contractStatus(now, '2026-06-06').done, 1);
  assert.deepEqual(openComplaints(now), []);
  assert.equal(now.visits[0].resolved, '2026-06-03');
});

test('OEM warranty swap: two stock moves at no value; the job keeps the new serial', () => {
  setTable('stock_items', [{ id: 'p1', name: 'Panel', unit: 'NOS', track_stock: true, track_serials: true, opening_qty: 0, opening_rate: 0, reorder_level: 0, created_at: '' }]);
  const j = job({ install: { serials: [{ item_id: 'p1', serial: 'PV1', role: 'module' }, { item_id: 'p1', serial: 'PV2', role: 'module' }] } });
  const moves = swapSerial(j, { out: 'pv2', in: 'PV9', date: '2026-06-10' });
  assert.deepEqual(moves.map((m) => [m.qty, m.rate, m.serials]), [[1, 0, ['PV2']], [-1, 0, ['PV9']]]);
  assert.equal(getTable('stock_moves').length, 2);
  assert.deepEqual(loadSolarJobs()[0].install?.serials?.map((s) => s.serial), ['PV1', 'PV9']);
  assert.throws(() => swapSerial(loadSolarJobs()[0], { out: 'PV2', in: 'PV10', date: '2026-06-10' }));
});

test('CMC provision: off by default; with a rate, a journal at the bill and one release per FY, never twice', () => {
  assert.equal(fyOf('2027-03-31'), '2026-27');
  assert.equal(fyOf('2027-04-01'), '2027-28');
  assert.equal(provisionPlan(3.24, undefined, '2026-05-20', '2026-05-10', 5), null);
  const plan = provisionPlan(3.24, 1000, '2026-05-20', '2026-05-10', 5)!;
  assert.deepEqual(plan.map((s) => s.key), ['create', '2027-28', '2028-29', '2029-30', '2030-31', '2031-32']);
  assert.equal(plan.slice(1).reduce((s, x) => s + x.amount, 0), 3240);

  const sp = soSplit(174472, 'exclusive', '2026-05-20') as SoSplit;
  const j1 = job({ stages: { commissioned: '2026-05-10' } });
  billJob({ job: j1, split: sp, basis: 'exclusive', kwp: 3.24, date: '2026-05-20' });
  assert.equal(loadVouchers().length, 0, 'off by default');

  saveSolarSettings({ cmc_provision_per_kwp: 1000 });
  const j2 = job({ consumer_no: '17002', stages: { commissioned: '2026-05-10' } });
  const r = billJob({ job: j2, split: sp, basis: 'exclusive', kwp: 3.24, date: '2026-05-20' });
  assert.deepEqual(r.failed, []);
  let v = loadVouchers();
  assert.equal(v.length, 1);
  assert.equal(v[0].voucher_class, 'CMC provision');
  assert.deepEqual(v[0].lines.map((l) => [l.dr, l.cr]), [[324000, 0], [0, 324000]]);
  assert.equal(postCmcReleases('2026-12-01'), 0, 'nothing released before the first anniversary');
  assert.equal(postCmcReleases('2028-06-01'), 2);
  assert.equal(postCmcReleases('2028-06-01'), 0, 'never twice');
  v = loadVouchers();
  assert.equal(v.length, 3);
  assert.deepEqual(v[1].lines.map((l) => [l.dr, l.cr]), [[64800, 0], [0, 64800]], 'Dr Provision for CMC, Cr CMC expense');
  const saved = loadSolarJobs().find((j) => j.id === j2.id)!;
  assert.deepEqual(Object.keys(saved.cmc_prov!.posted).sort(), ['2027-28', '2028-29', 'create']);
  assert.equal(postCmcProvision(saved, '2026-05-20'), 0);
});
