/**
 * QA round 26 (Round 22 solar), docs/prd/qa-round-26.md. Each test fails on the R22 close-out source (`a8528dc`):
 * W1 an advance edited on the Advances screen keeps its service share; W2 a billed job is not billed again (a failed
 * advance adjustment is reported, not thrown after the bill was written); W3 the contract gross is after line discounts and
 * a GST-inclusive bill is switched to exclusive; W4 a kit's panels can be tagged (kWp from the BOM); W6 a job with
 * advances cannot be deleted.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { clientMH, installSettings } from './helpers/world.ts';
import { localDb } from '../src/lib/localDb.ts';
import { getTable, setTable, KEYS } from '../src/lib/storage.ts';
import { isAccessDeniedError, setActorProvider } from '../src/lib/access.ts';
import { saveAdvance } from '../src/lib/advances.ts';
import { blankJob } from '../src/lib/solar/so-job.ts';
import { deleteSolarJob, saveSolarJob, tagSolarItem } from '../src/lib/solar/so-save.ts';
import { kitKwp } from '../src/lib/solar/so-cfa.ts';
import { applyContract, contractGross, soSplit, type SoSplit } from '../src/lib/solar/so-split.ts';
import { billJob, receiveJobAdvance } from '../src/lib/solar/so-issue-io.ts';
import type { InvoiceItem } from '../src/types/invoice.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

beforeEach(() => {
  resetStorage();
  installSettings({ industry_packs: ['solar'], solar_kind: 'rooftop' } as never);
  setTable(KEYS.clients, [clientMH]);
});

const job = (): SolarJob => saveSolarJob({ ...blankJob('2026-11-02', '27'), client_id: clientMH.id!, site: { address: 'Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '17001', dc_kwp: 3, cfa: { expected: 78000, to: 'consumer' } } as SolarJob).job;
const sp = () => soSplit(174472, 'exclusive', '2026-11-20') as SoSplit;

test('W1: editing a job advance (no share passed) keeps GST on the service share only', () => {
  const a = receiveJobAdvance(job(), { amount: 59000, date: '2026-11-03', method: 'Bank transfer' });
  const edited = saveAdvance({ id: a.id, date: a.date, client: a.client, place_of_supply: a.place_of_supply, supply: a.supply, tax_rate: a.tax_rate, amount: a.amount, method: 'Cash', reference: 'edited' });
  assert.equal(edited.tax.share, 0.3);
  assert.equal(edited.tax.cgst + edited.tax.sgst, 2700);
  assert.equal(edited.so?.job_id, a.so?.job_id);
});

test('W2: a billed job is refused a second bill; adjustments are reported in `failed`, never thrown after the write', () => {
  const j = job();
  receiveJobAdvance(j, { amount: 10000, date: '2026-11-03', method: 'Bank transfer' });
  const r = billJob({ job: j, split: sp(), basis: 'exclusive', kwp: 3, date: '2026-11-20' });
  assert.deepEqual([r.adjusted, r.failed], [10000, []]);
  assert.throws(() => billJob({ job: j, split: sp(), basis: 'exclusive', kwp: 3, date: '2026-11-21' }), /live document/);
  assert.equal(localDb.invoices.getAll().filter((d) => d.so?.job_id === j.id).length, 1);
});

test('W3: the contract gross is after line discounts; the applied split turns a GST-inclusive bill exclusive', () => {
  const items = [{ id: 'a', name: 'Kit', type: 'Goods', quantity: 1, rate: 100000, discount_percent: 10, amount: 100000 }] as InvoiceItem[];
  assert.equal(contractGross(items).gross, 90000);
  const done = applyContract(items, {}, soSplit(90000, 'exclusive', '2026-11-20') as SoSplit, { kitName: 'Kit', kitHsn: '8541', sac: '9954', contract: 'c', newId: () => Math.random().toString(36).slice(2) });
  assert.equal(done.price_includes_tax, false);
  assert.equal(done.items[0].rate + done.items[1].rate, 90000);
});

test('W4: tag a kit part as a panel with its Wp → the kit kWp reads from the BOM; a viewer cannot tag', () => {
  setTable('stock_items', [{ id: 'm', name: 'Module', unit: 'NOS' }, { id: 'k', name: 'Kit', unit: 'NOS', kit: true }]);
  const boms = [{ id: 'b', item_id: 'k', name: 'Std', batch_qty: 1, is_default: true, components: [{ id: '1', item_id: 'm', qty: 6 }] }];
  tagSolarItem('m', { role: 'module', wp: 540, dcr: true });
  assert.equal(kitKwp('k', getTable('stock_items'), boms), 3.24);
  tagSolarItem('m', undefined);
  assert.equal(kitKwp('k', getTable('stock_items'), boms), 0);
  setActorProvider(() => ({ id: 'u2', name: 'Viewer', role: 'viewer' }));
  try {
    assert.throws(() => tagSolarItem('m', { role: 'module', wp: 540 }), isAccessDeniedError);
  } finally {
    setActorProvider(null);
  }
});

test('W6: a job with an advance cannot be deleted', () => {
  const j = job();
  receiveJobAdvance(j, { amount: 10000, date: '2026-11-03', method: 'Bank transfer' });
  assert.throws(() => deleteSolarJob(j.id), /live document/);
  const k = saveSolarJob({ ...blankJob('2026-11-02', '27'), client_id: clientMH.id!, site: { address: 'Pune', state_code: '27' }, discom: 'MSEDCL', consumer_no: '17002', dc_kwp: 3, cfa: { expected: 0, to: 'consumer' } } as SolarJob).job;
  deleteSolarJob(k.id);
});
