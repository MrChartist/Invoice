/**
 * Loop 10, batch 3, lane `data2`: deleting a company also removes what this device kept about it outside its database:
 * its folder-sync prefs in `mrchartist_inv_sync_device`, its last-backup stamp `mrchartist_last_backup__<id>` and its
 * answer to the one-time "Tidy my menu" card (`mrchartist_tidy_menu`). Other companies' entries stay.
 */
import './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { fakeIdb, installFakeIdb } from './helpers/fake-idb.ts';
import { initStorage, readRaw, resetStorageBackend, writeRaw } from '../src/lib/storage.ts';
import { resetIdbConnection } from '../src/lib/idb-kv.ts';
import { DEFAULT_COMPANY_ID, companyDbName, pinCompany, readRegistry } from '../src/lib/company-registry.ts';
import { createCompany, deleteCompany, eraseOtherCompanies } from '../src/lib/companies.ts';
import { SYNC_DEVICE_KEY, companySyncPrefs, setCompanySyncPrefs } from '../src/lib/sync-device.ts';

beforeEach(() => {
  resetStorageBackend();
  resetIdbConnection();
  pinCompany(null);
  fakeIdb.reset();
  installFakeIdb();
  resetStorage();
});

test('deleteCompany removes the company\'s device-local leftovers and keeps the others', async () => {
  await initStorage({ timeoutMs: 500 });
  const b = createCompany('B Co');
  const c = createCompany('C Co');
  setCompanySyncPrefs({ enabled: true, group: 'g-main' }, DEFAULT_COMPANY_ID);
  setCompanySyncPrefs({ enabled: true, group: 'g-b', device_id: 'dev-b' }, b.id);
  setCompanySyncPrefs({ enabled: true, group: 'g-c' }, c.id);
  localStorage.setItem(`mrchartist_last_backup__${b.id}`, '2026-11-01T00:00:00Z');
  localStorage.setItem(`mrchartist_last_backup__${c.id}`, '2026-11-02T00:00:00Z');
  localStorage.setItem('mrchartist_tidy_menu', [DEFAULT_COMPANY_ID, b.id, c.id].join(','));
  writeRaw('mrchartist_inv_last_backup', '2026-10-01T00:00:00Z');

  assert.equal(await deleteCompany(b.id), true);
  assert.equal(fakeIdb.dbs.has(companyDbName(b.id)), false);

  const dev = JSON.parse(readRaw(SYNC_DEVICE_KEY) ?? '{}') as { companies: Record<string, unknown> };
  assert.equal(Object.hasOwn(dev.companies, b.id), false, 'its sync prefs are gone');
  assert.equal(companySyncPrefs(b.id).enabled, false);
  assert.equal(companySyncPrefs(c.id).group, 'g-c', 'another company keeps its prefs');
  assert.equal(companySyncPrefs(DEFAULT_COMPANY_ID).group, 'g-main');
  assert.equal(localStorage.getItem(`mrchartist_last_backup__${b.id}`), null, 'its last-backup stamp is gone');
  assert.equal(localStorage.getItem(`mrchartist_last_backup__${c.id}`), '2026-11-02T00:00:00Z');
  assert.equal(readRaw('mrchartist_inv_last_backup'), '2026-10-01T00:00:00Z', 'the main company keeps its stamp');
  assert.equal(localStorage.getItem('mrchartist_tidy_menu'), [DEFAULT_COMPANY_ID, c.id].join(','));
});

test('a refused delete keeps the leftovers (the company is still there)', async () => {
  await initStorage({ timeoutMs: 500 });
  const b = createCompany('B Co');
  setCompanySyncPrefs({ enabled: true, group: 'g-b' }, b.id);
  localStorage.setItem(`mrchartist_last_backup__${b.id}`, 'x');
  const realDelete = indexedDB.deleteDatabase.bind(indexedDB);
  (indexedDB as { deleteDatabase: unknown }).deleteDatabase = () => {
    const req = {} as { onerror?: () => void };
    setTimeout(() => req.onerror?.(), 0);
    return req;
  };
  try {
    assert.equal(await deleteCompany(b.id), false);
  } finally {
    (indexedDB as { deleteDatabase: unknown }).deleteDatabase = realDelete;
  }
  assert.equal(companySyncPrefs(b.id).group, 'g-b');
  assert.equal(localStorage.getItem(`mrchartist_last_backup__${b.id}`), 'x');
});

test('a device erase (forgot PIN / erase this device) also drops every company\'s last-backup stamp and menu answer', async () => {
  await initStorage({ timeoutMs: 500 });
  const b = createCompany('B Co');
  const c = createCompany('C Co');
  localStorage.setItem(`mrchartist_last_backup__${b.id}`, 'b');
  localStorage.setItem(`mrchartist_last_backup__${c.id}`, 'c');
  localStorage.setItem('mrchartist_tidy_menu', [DEFAULT_COMPANY_ID, b.id, c.id].join(','));
  await eraseOtherCompanies(readRegistry());
  assert.equal(fakeIdb.dbs.has(companyDbName(b.id)), false);
  assert.equal(localStorage.getItem(`mrchartist_last_backup__${b.id}`), null);
  assert.equal(localStorage.getItem(`mrchartist_last_backup__${c.id}`), null);
  assert.equal(localStorage.getItem('mrchartist_tidy_menu'), null, 'every company was asked to forget');
});
