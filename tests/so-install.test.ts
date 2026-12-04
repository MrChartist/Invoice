/**
 * R22-C1 installation record: the panel-serial count is the job's (a seventh of six refused, fewer is a hint), a serial
 * typed twice is refused, serials the stock engine does not know are listed, a non-DCR panel on a PM Surya Ghar job turns
 * the subsidy estimate to 0 with the reason, the ALMM List-II hint from 1 Jun 2026, and the job bill carries the serials.
 * C2: the handover model groups serials and takes warranties from the items when not typed.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { clientMH, installSettings } from './helpers/world.ts';
import { setTable, KEYS } from '../src/lib/storage.ts';
import { blankJob } from '../src/lib/solar/so-job.ts';
import { loadSolarJobs, saveInstall, saveSolarJob } from '../src/lib/solar/so-save.ts';
import { cfaFor } from '../src/lib/solar/so-cfa.ts';
import { installCheck, serialsOf, type InstItem } from '../src/lib/solar/so-install.ts';
import { handoverModel } from '../src/lib/solar/so-handover.ts';
import { soSplit, type SoSplit } from '../src/lib/solar/so-split.ts';
import { billJob } from '../src/lib/solar/so-issue-io.ts';
import type { SoInstall, SolarJob } from '../src/types/solar-r22.ts';

const PANEL: InstItem & { warranty_months?: number } = { id: 'p1', name: 'Mono 540 Wp DCR', so: { role: 'module', wp: 540, dcr: true, almm: 'list1_2' }, track_serials: true, warranty_months: 144 };
const IMPORTED: InstItem = { id: 'p2', name: 'Imported 540 Wp', so: { role: 'module', wp: 540, dcr: false } };
const INV: InstItem & { warranty_months?: number } = { id: 'i1', name: 'Inverter 3 kW', so: { role: 'inverter' }, warranty_months: 60 };
const ITEMS = [PANEL, IMPORTED, INV];

beforeEach(() => {
  resetStorage();
  installSettings({ industry_packs: ['solar'], solar_kind: 'rooftop' } as never);
  setTable(KEYS.clients, [clientMH]);
});

const job = (p: Partial<SolarJob> = {}): SolarJob => saveSolarJob({ ...blankJob('2026-11-02', '27'), client_id: clientMH.id!, site: { address: 'Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '17001', dc_kwp: 3.24, modules: { count: 6, wp: 540 }, cfa: { expected: 78000, to: 'consumer' }, ...p } as SolarJob).job;
const panels = (n: number, item = 'p1') => Array.from({ length: n }, (_, i) => ({ item_id: item, serial: `PV${i + 1}`, role: 'module' as const }));
const ALL_TICKS = { earthing: true, la: true, acdb: true, dcdb: true, photos: true };

test('count = the job\'s panels: seven of six refused, four of six a hint; a serial typed twice refused', () => {
  const j = job();
  assert.match(installCheck(j, { serials: panels(7) }, ITEMS).errors[0], /7 panel serials for 6 panels/);
  const four = installCheck(j, { serials: panels(4), checks: ALL_TICKS, dcr_lots: [{ item_id: 'p1', cert_no: 'D1', qty: 6 }] }, ITEMS);
  assert.deepEqual(four.errors, []);
  assert.deepEqual(four.hints, ['4 of 6 panel serials recorded.']);
  assert.match(installCheck(j, { serials: [...panels(2), { item_id: 'p1', serial: 'pv1 ', role: 'module' }] }, ITEMS).errors[0], /Typed twice: pv1/);
  assert.throws(() => saveInstall(j, { serials: panels(7) }, ITEMS), /7 panel serials/);
  assert.equal(loadSolarJobs()[0].install, undefined, 'nothing saved');
});

test('serials the stock engine does not know are listed (tracked items only); DCR lots short; checklist open', () => {
  const j = job();
  const known = (_: string, s: string) => s !== 'PV6';
  const r = installCheck(j, { serials: [...panels(6), { item_id: 'i1', serial: 'INV9', role: 'inverter' }], dcr_lots: [{ item_id: 'p1', cert_no: 'D1', qty: 4 }] }, ITEMS, known);
  assert.ok(r.hints.includes('Not in stock: PV6.'), r.hints.join('|'));
  assert.ok(r.hints.includes('DCR certificates cover 4 of 6 panels.'));
  assert.ok(r.hints.some((h) => h.startsWith('Checklist open: Earthing')));
  assert.equal(r.nonDcr, false);
});

test('a non-DCR panel on a PM Surya Ghar job: subsidy estimate 0 with the reason', () => {
  const j = job();
  assert.equal(cfaFor(j, '2026-11-20').amount, 78000);
  const { job: saved, hints } = saveInstall(j, { serials: panels(6, 'p2'), checks: ALL_TICKS }, ITEMS);
  assert.ok(hints.includes('No subsidy: a panel is not DCR (5(m)).'));
  assert.equal(saved.non_dcr, true);
  assert.equal(saved.cfa.expected, 0);
  assert.deepEqual(cfaFor(saved, '2026-11-20'), { amount: 0, kw: 0, reason: 'non_dcr' });
  // Not a PM Surya Ghar job: no subsidy hint, the estimate stays as typed.
  const other = installCheck(job({ consumer_no: '17002', scheme: 'none', cfa: { expected: 0, to: 'consumer' } }), { serials: panels(6, 'p2') }, ITEMS);
  assert.ok(!other.hints.some((h) => /DCR/.test(h)));
});

test('ALMM List-II hint for CFA installations commissioned from 1 Jun 2026', () => {
  const ins: SoInstall = { serials: panels(6, 'p2'), dcr_lots: [{ item_id: 'p2', cert_no: 'X', qty: 6 }], checks: ALL_TICKS };
  const almm = (d: string) => installCheck(job({ consumer_no: d, stages: { commissioned: d } }), ins, ITEMS).hints.some((h) => h.includes('List-II') && h.includes('Imported 540 Wp'));
  assert.equal(almm('2026-05-31'), false);
  assert.equal(almm('2026-06-01'), true);
  assert.equal(installCheck(job({ consumer_no: 'z', stages: { commissioned: '2026-07-01' } }), { serials: panels(6) }, ITEMS).hints.some((h) => h.includes('List-II')), false, 'List-II panels pass');
});

test('the job bill carries the serials on its kit line; the handover model groups them', () => {
  const j = saveInstall(job(), { serials: [...panels(6), { item_id: 'i1', serial: 'INV9', role: 'inverter' }], checks: ALL_TICKS, dcr_lots: [{ item_id: 'p1', cert_no: 'D1', qty: 6 }], warranty: { perf: 25 } }, ITEMS).job;
  assert.deepEqual(serialsOf(j.install, 'inverter'), ['INV9']);
  const sp = soSplit(174472, 'exclusive', '2026-11-20') as SoSplit;
  const { invoice } = billJob({ job: j, split: sp, basis: 'exclusive', kwp: 3.24, date: '2026-11-20' });
  const goods = invoice.items.find((it) => invoice.so?.lines?.[it.id]?.part === 'goods')!;
  assert.deepEqual(goods.serials, [...panels(6).map((p) => p.serial), 'INV9']);
  assert.equal(invoice.items.find((it) => invoice.so?.lines?.[it.id]?.part === 'service')?.serials, undefined);
  const m = handoverModel(j, ITEMS, { start: '2026-11-25', end: '2031-11-24' });
  assert.deepEqual(m.serials.map((g) => [g.item, g.list.length]), [['Mono 540 Wp DCR', 6], ['Inverter 3 kW', 1]]);
  assert.deepEqual(m.warranty, [12, 25, 5]);
  assert.deepEqual(m.lots, [{ item: 'Mono 540 Wp DCR', cert: 'D1', qty: 6 }]);
});
