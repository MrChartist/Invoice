/**
 * R22-A1 / A2: the solar profile (packs by kind, no Works tab for rooftop, a plain contractor sees no solar tab) and
 * solar jobs (DISCOM connection and portal no. unique among live jobs, a second system with a reason, special category
 * from the State code, stage-order hints, stuck stages, the pipeline, billed state derived from documents, delete
 * refused while a document names the job, a delete goes to the recycle bin).
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { installSettings } from './helpers/world.ts';
import { localDb } from '../src/lib/localDb.ts';
import { getTable, setTable, KEYS } from '../src/lib/storage.ts';
import { activePacks, visiblePackTabs } from '../src/lib/industry-packs.ts';
import { TIME_TABS } from '../src/pages/page-tabs.ts';
import { applySolarKind, solarLanding } from '../src/lib/shop-presets.ts';
import { blankJob, jobMoney, pipeline, specialFor, stageOrderHints, stuckFor, validateJob } from '../src/lib/solar/so-job.ts';
import { deleteSolarJob, loadSolarJobs, saveSolarJob } from '../src/lib/solar/so-save.ts';
import { soDefaultsFor } from '../src/lib/solar/so-settings.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

let client = '';
beforeEach(() => {
  resetStorage();
  installSettings();
  client = localDb.clients.upsert({ name: 'Asha Rao', email: '', address: '', city: '', zip: '' });
});

const job = (o: Partial<SolarJob> = {}): SolarJob => ({ ...blankJob('2026-11-05', '27'), id: 'j1', client_id: client, site: { address: 'Flat 4, Kothrud, Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '170012345678', dc_kwp: 3.24, ...o });
const tabsFor = (patch: object) => {
  localDb.settings.save({ ...localDb.settings.get(), ...patch });
  return visiblePackTabs(TIME_TABS, localDb.settings.get()).map((t) => t.id);
};

test('A1 profile: rooftop gets the solar tab only, EPC adds Works, pumps add KUSUM; a plain contractor sees no solar tab', () => {
  const roof = applySolarKind('rooftop');
  assert.equal(roof.business_type, 'contractor');
  assert.ok(roof.modules!.includes('recurring') && roof.modules!.includes('time'));
  assert.deepEqual(roof.industry_packs, ['solar']);
  assert.ok(tabsFor(roof).includes('solar') && !tabsFor(roof).includes('works'), 'no Works tab for rooftop');
  assert.deepEqual(applySolarKind('epc').industry_packs, ['solar', 'works']);
  assert.ok(tabsFor(applySolarKind('epc')).includes('works'));
  assert.deepEqual(applySolarKind('pumps').industry_packs, ['solar', 'kusum']);
  assert.deepEqual(applySolarKind('multi', { pumps: true, currentPacks: ['marketplace', 'works'] }).industry_packs, ['marketplace', 'solar', 'works', 'kusum'], 'other packs kept');
  assert.equal(solarLanding('rooftop'), '/time?tab=solar&view=jobs');
  assert.equal(solarLanding('pumps'), '/time?tab=solar&view=kusum');
  resetStorage();
  installSettings({ business_type: 'contractor' } as never);
  assert.ok(!activePacks(localDb.settings.get()).includes('solar'));
  assert.ok(!visiblePackTabs(TIME_TABS, localDb.settings.get()).some((t) => t.id === 'solar'), 'a plain contractor: no solar tab');
  assert.ok(visiblePackTabs(TIME_TABS, localDb.settings.get(), 'solar').some((t) => t.id === 'solar'), 'its URL still opens');
});

test('A1 settings: absent = nothing stored; defaults by kind (homes inclusive, EPC exclusive), 5-year CMC', () => {
  assert.equal(getTable('solar_settings').length, 0);
  assert.equal(soDefaultsFor('rooftop', {}).price_basis, 'inclusive');
  assert.equal(soDefaultsFor('epc', {}).price_basis, 'exclusive');
  assert.equal(soDefaultsFor('epc', { price_basis: 'inclusive' }).price_basis, 'inclusive', 'a stored value wins');
  assert.equal(soDefaultsFor(undefined, {}).cmc_years, 5);
  assert.equal(soDefaultsFor(undefined, {}).milestones.reduce((s, m) => s + m.pct, 0), 100);
});

test('special category from the site State code (5(g)): Uttarakhand, the North-East, Ladakh yes; Maharashtra no', () => {
  for (const c of ['05', '18', '38', '1', '35']) assert.ok(specialFor(c, '2026-11-05'), c);
  for (const c of ['27', '29', '07']) assert.ok(!specialFor(c, '2026-11-05'), c);
  assert.ok(blankJob('2026-11-05', '02').special_category);
});

test('validation: required fields, kWp three decimals, connection unique among live jobs unless a reason, portal no. unique', () => {
  assert.deepEqual(validateJob(job(), []).errors, []);
  assert.equal(validateJob(job({ client_id: '' }), []).errors.length, 1);
  assert.equal(validateJob(job({ dc_kwp: 3.2405 }), []).errors.length, 1, 'kWp three decimals at most');
  const other = job({ id: 'j0', date: '2026-10-01', portal_app_no: 'PMSG/MH/0001' });
  assert.match(validateJob(job(), [other]).errors[0], /consumer no\. 170012345678/);
  assert.deepEqual(validateJob(job({ dup_reason: 'Second floor, own sub-meter' }), [other]).errors, [], 'a second system with a reason (5(n))');
  assert.deepEqual(validateJob(job(), [{ ...other, status: 'cancelled' }]).errors, [], 'a cancelled job does not count');
  assert.match(validateJob(job({ consumer_no: '9', portal_app_no: 'pmsg/mh/0001' }), [other]).errors[0], /portal application/);
});

test('stage order is a hint; a stuck stage shows after its typical days; the pipeline counts live jobs by stage reached', () => {
  assert.deepEqual(stageOrderHints({ survey: '2026-11-05', installed: '2026-11-20' }), []);
  assert.equal(stageOrderHints({ survey: '2026-11-10', agreement: '2026-11-05' }).length, 1);
  const j = job({ stages: { survey: '2026-11-05', feasibility: '2026-11-06' } });
  assert.deepEqual(validateJob({ ...j, stages: { survey: '2026-11-10', agreement: '2026-11-05' } }, []).errors, [], 'never a block');
  assert.equal(stuckFor(j, '2026-11-20', { agreement: 15 }), null);
  assert.deepEqual(stuckFor(j, '2026-11-23', { agreement: 15 }), { stage: 'agreement', days: 17 });
  assert.equal(stuckFor({ ...j, status: 'closed' }, '2026-12-31', { agreement: 15 }), null);
  const p = pipeline([j, job({ id: 'j2', cfa: { expected: 78000, to: 'consumer' } }), job({ id: 'j3', status: 'cancelled' })], new Map([['j1', { billed: 100000 }]]));
  assert.deepEqual(p.map((r) => [r.stage, r.count, r.billed, r.cfa]), [['booked', 1, 0, 78000], ['feasibility', 1, 100000, 0]]);
});

test('billed / received / due are derived from live documents with so.job_id; credit notes reduce billed; drafts and cancelled do not count', () => {
  const m = jobMoney([
    { so: { job_id: 'j1' }, doc_type: 'TAX_INVOICE', status: 'Sent', total: 174472, amount_paid: 50000 },
    { so: { job_id: 'j1' }, doc_type: 'CREDIT_NOTE', status: 'Sent', total: 4472 },
    { so: { job_id: 'j1' }, doc_type: 'TAX_INVOICE', status: 'Draft', total: 9999 },
    { so: { job_id: 'j1' }, doc_type: 'QUOTATION', status: 'Sent', total: 174472 },
    { doc_type: 'TAX_INVOICE', status: 'Sent', total: 1 },
  ]);
  assert.deepEqual(m.get('j1'), { billed: 170000, paid: 50000, due: 120000 });
  assert.equal(m.size, 1);
});

test('writers: save cleans and checks, delete refused while a live document names the job, delete goes to the recycle bin', () => {
  const { job: a } = saveSolarJob({ ...job(), id: undefined, site: { address: '  Flat 4  ', state_code: '27' } } as never);
  assert.equal(a.site.address, 'Flat 4');
  assert.throws(() => saveSolarJob({ ...job(), id: undefined } as never), /consumer no\./);
  setTable(KEYS.invoices, [{ id: 'i1', so: { job_id: a.id }, doc_type: 'TAX_INVOICE', status: 'Sent', total: 1 }]);
  assert.throws(() => deleteSolarJob(a.id), /cancel it first/);
  setTable(KEYS.invoices, [{ id: 'i1', so: { job_id: a.id }, doc_type: 'TAX_INVOICE', status: 'Cancelled', total: 1 }]);
  deleteSolarJob(a.id);
  assert.equal(loadSolarJobs().length, 0);
  assert.ok(getTable<{ table: string }>('recycle_bin').some((r) => r.table === 'solar_jobs'), 'the deleted job went to the recycle bin');
});
