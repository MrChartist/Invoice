/**
 * Loop 10, batch 3, lane `data`: folder sync of the series high-water marks (`series_counters`).
 *
 * A number once issued is never reused, even after its document is deleted: the mark in `series_counters`
 * remembers it. Two devices that both moved the same series' mark between syncs used to raise a "concurrent"
 * conflict and keep their own (lower) mark, so a number the other device had issued and deleted could be issued
 * again. The marks only ever go up: the higher one is taken on both devices, without a conflict.
 */
import './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { dumpStorage, loadStorage, resetStorage } from './helpers/shim.ts';
import { FakeDir } from './helpers/fake-dir.ts';
import { getTable } from '../src/lib/storage.ts';
import { recordSeries, seriesHigh, SERIES_TABLE } from '../src/lib/series-counters.ts';
import { createOrJoinGroup, openGroup, type SyncKey } from '../src/lib/sync-files.ts';
import { loadConflicts, runSync, type SyncReport } from '../src/lib/sync-engine.ts';

const GROUP = 'acme-books';
interface Device { id: string; name: string; data: Record<string, string> }
const A: Device = { id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Office PC', data: {} };
const B: Device = { id: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'Laptop', data: {} };
let root: FakeDir;
let key: SyncKey;

async function on<T>(dev: Device, fn: () => T | Promise<T>): Promise<T> {
  resetStorage();
  loadStorage(dev.data);
  try {
    return await fn();
  } finally {
    dev.data = dumpStorage();
  }
}
const sync = (dev: Device): Promise<SyncReport> =>
  on(dev, () => runSync({ root, group: GROUP, key, device: { id: dev.id, name: dev.name }, retryDelayMs: 0, attempts: 2 }));

beforeEach(async () => {
  resetStorage();
  A.data = {};
  B.data = {};
  root = new FakeDir('Drive');
  const dirs = await openGroup(root, GROUP, true);
  key = (await createOrJoinGroup(dirs, GROUP, 'correct horse battery', { iter: 210_000 })).key;
});

test('series marks moved on both devices merge to the higher one, with no conflict', async () => {
  await on(A, () => recordSeries('RCPT/FY26-27/0002'));
  await sync(A);
  await sync(B);
  await on(B, () => assert.equal(seriesHigh('RCPT', '26-27'), 2));

  // Between syncs: A issued (and deleted) up to 9; B issued up to 5.
  await on(A, () => recordSeries('RCPT/FY26-27/0009'));
  await on(B, () => recordSeries('RCPT/FY26-27/0005'));
  await sync(A);
  const rb = await sync(B);
  assert.equal(rb.ok, true);
  await on(B, () => {
    assert.equal(seriesHigh('RCPT', '26-27'), 9, 'B never issues 6..9 again');
    assert.equal(loadConflicts().filter((c) => c.key.endsWith(SERIES_TABLE)).length, 0);
  });
  await sync(A);
  await on(A, () => {
    assert.equal(seriesHigh('RCPT', '26-27'), 9);
    assert.equal(loadConflicts().filter((c) => c.key.endsWith(SERIES_TABLE)).length, 0);
    assert.equal(getTable(SERIES_TABLE).length, 1);
  });

  // The other way round: the local mark is the higher one; it stays and reaches the other device.
  await on(A, () => recordSeries('RCPT/FY26-27/0011'));
  await on(B, () => recordSeries('RCPT/FY26-27/0014'));
  await sync(B);
  await sync(A);
  await sync(B);
  for (const d of [A, B]) {
    await on(d, () => {
      assert.equal(seriesHigh('RCPT', '26-27'), 14, d.name);
      assert.equal(loadConflicts().length, 0, d.name);
    });
  }
  // Settled: another round changes nothing.
  const idle = await sync(A);
  assert.equal(idle.added + idle.updated + idle.deleted, 0);
});
