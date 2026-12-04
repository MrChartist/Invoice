/**
 * Loop 10, batch 3, lane `data`: forgot-PIN reset in a tab pinned to its company (6.20 + QA7 G1).
 *
 * A tab keeps the company whose database it opened even after another tab switched the stored registry. The reset
 * wipes the tab's own company and must delete every OTHER company's database; it used to skip the registry's active
 * company instead, so the company the other tab had switched to survived the reset (readable without the PIN once
 * the registry was cleared) while this tab's own database was scheduled for deletion under it.
 */
import './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { fakeIdb, installFakeIdb } from './helpers/fake-idb.ts';
import { eraseLockedDevice, flushStorage, initStorage, resetStorageBackend, setTable } from '../src/lib/storage.ts';
import { resetIdbConnection } from '../src/lib/idb-kv.ts';
import { COMPANY_REGISTRY_KEY, DEFAULT_COMPANY_ID, activeCompanyId, companyDbName, pinCompany, readRegistry, writeRegistry } from '../src/lib/company-registry.ts';
import { createCompany, eraseOtherCompanies } from '../src/lib/companies.ts';

beforeEach(() => {
  resetStorageBackend();
  resetIdbConnection();
  pinCompany(null);
  fakeIdb.reset();
  installFakeIdb();
  resetStorage();
});

async function reboot() {
  await flushStorage();
  resetStorageBackend();
  resetIdbConnection();
  pinCompany(null);
  return initStorage({ timeoutMs: 500 });
}
const open = (id: string) => writeRegistry({ ...readRegistry(), active: id });

test('forgot-PIN reset in a tab pinned to company B deletes the main company, not B under the tab', async () => {
  await initStorage({ timeoutMs: 500 });
  setTable('clients', [{ id: 'main' }]);
  const b = createCompany('B Co');
  open(b.id);
  await reboot();
  setTable('clients', [{ id: 'b' }]);
  await flushStorage();
  assert.equal(activeCompanyId(), b.id);
  // Another tab switched the device to the main company: this tab stays on B.
  open(DEFAULT_COMPANY_ID);
  assert.equal(activeCompanyId(), b.id);

  const reg = readRegistry();
  localStorage.removeItem(COMPANY_REGISTRY_KEY); // what resetAllData does (it wipes B, the tab's own company)
  await eraseOtherCompanies(reg);
  assert.equal(fakeIdb.dbs.has(companyDbName(DEFAULT_COMPANY_ID)), false, 'the main company is erased');
  assert.equal(fakeIdb.dbs.has(companyDbName(b.id)), true, 'the open company is wiped by the reset itself');
});

/*
 * The vault unlock screen comes before the PIN gate. "Forgot the passphrase? Erase this device" removes the PIN and
 * the company registry; a company left on disk would then open without any PIN (the main one becomes active again).
 */
test('"Erase this device" on a vault-locked company B also erases the other companies', async () => {
  await initStorage({ timeoutMs: 500 });
  setTable('clients', [{ id: 'main' }]);
  const b = createCompany('B Co');
  open(b.id);
  await reboot();
  setTable('clients', [{ id: 'b' }]);
  await flushStorage();
  localStorage.setItem('mrchartist_inv_auth', '{"hash":"x"}');

  await eraseLockedDevice();
  assert.equal(localStorage.getItem('mrchartist_inv_auth'), null);
  assert.equal(localStorage.getItem(COMPANY_REGISTRY_KEY), null);
  assert.equal(fakeIdb.dbs.has(companyDbName(DEFAULT_COMPANY_ID)), false, 'the main company does not survive without its PIN');
});
