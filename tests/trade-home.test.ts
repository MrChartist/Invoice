/** The trade shapes Home, the phone bar and the sidebar's words (Dec 2026): first job, own screens, what customers are called. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mainJob, partyKey, type NavSettings } from '../src/lib/shop-mode.ts';
import { homeActionIds, tradeJobs, DASHBOARD_ACTIONS } from '../src/lib/quick-create.ts';
import { applyBusinessType, applyFuelKind, applyRetailKind, applyServiceKind, applySocietyKind } from '../src/lib/shop-presets.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';

const all = () => true;
const T: Record<string, [NavSettings, string, string[], string]> = {
  grocery: [applyRetailKind('grocery'), '/pos', [], 'nav.clients'],
  pharmacy: [applyRetailKind('pharmacy'), '/pos', ['/inventory?tab=pharmacy'], 'nav.clients'],
  restaurant: [applyBusinessType('restaurant'), '/tables', ['/tables'], 'nav.clients'],
  hotel: [applyBusinessType('hotel'), '/tables', ['/tables'], 'nav.p.guests'],
  pump: [applyFuelKind('pump'), '/pos', ['/inventory?tab=fuel'], 'nav.clients'],
  lpg: [applyFuelKind('lpg'), '/pos', ['/inventory?tab=fuel&view=lpg'], 'nav.clients'],
  clinic: [applyServiceKind('clinic'), '/invoice', ['/time?tab=clinic'], 'nav.p.patients'],
  gym: [applyServiceKind('fitness'), '/invoice', ['/time?tab=members'], 'nav.p.members'],
  society: [applySocietyKind('chs'), '/invoice', ['/recurring?tab=society'], 'nav.p.members'],
  school: [applyBusinessType('institution'), '/invoice', ['/recurring?tab=fees'], 'nav.p.students'],
  maker: [applyBusinessType('manufacturer'), '/invoice', ['/manufacturing'], 'nav.clients'],
  wholesale: [applyBusinessType('wholesale'), '/invoice', ['/distribution'], 'nav.clients'],
};

for (const [name, [s, job, screens, party]] of Object.entries(T)) {
  test(`${name}: first job, own screens and party word`, () => {
    assert.equal(mainJob(s), job);
    assert.deepEqual(tradeJobs(s, all).map((j) => j.to), screens);
    assert.equal(partyKey(s), party);
    for (const k of [party, ...tradeJobs(s, all).map((j) => j.label)]) assert.ok(k in en && k in hi, k);
    assert.equal(homeActionIds(s)[0], job === '/invoice' ? 'sale' : 'pos');
  });
}

test('no trade chosen, or a viewer: nothing changes', () => {
  assert.equal(mainJob({}), '/invoice');
  assert.equal(partyKey({ industry_packs: ['clinic'] }), 'nav.clients', 'a company with every module keeps "Customers"');
  assert.deepEqual(tradeJobs({}, all), []);
  assert.deepEqual(homeActionIds({}), DASHBOARD_ACTIONS);
  assert.deepEqual(tradeJobs(T.clinic[0], () => false), []);
});
