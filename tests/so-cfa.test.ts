/**
 * R22-A3 PM Surya Ghar CFA estimate (MNRE guidelines, the guideline's own examples), special category, non-DCR /
 * off-grid / other schemes → 0 with the reason, prior capacity on the connection, and a kit's kWp from its modules.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cfaFor, kitKwp } from '../src/lib/solar/so-cfa.ts';
import type { SolarJob } from '../src/types/solar-r22.ts';

const D = '2026-11-01';
const home = (kw: number, x: Partial<SolarJob> = {}) => ({ scheme: 'pmsg', segment: 'home', grid: 'net', dc_kwp: kw, special_category: false, ...x }) as SolarJob;

test('homes: the guideline examples (1.5 kW → 45,000; 2.5 kW → 69,000; 6 kW → 78,000)', () => {
  assert.equal(cfaFor(home(1.5), D).amount, 45000);
  assert.equal(cfaFor(home(2.5), D).amount, 69000);
  assert.deepEqual(cfaFor(home(6), D), { amount: 78000, kw: 3 });
});

test('RWA: min(houses × 3, DC kWp, 500) at 18,000 (100 kW: 20 houses → 10,80,000; 50 houses → 18,00,000)', () => {
  assert.equal(cfaFor(home(100, { segment: 'rwa', households: 20 }), D).amount, 1080000);
  assert.equal(cfaFor(home(100, { segment: 'rwa', households: 50 }), D).amount, 1800000);
  assert.equal(cfaFor(home(100, { segment: 'rwa', households: 20, special_category: true }), D).amount, 60 * 19800);
});

test('special category: 33,000 / 19,800', () => {
  assert.equal(cfaFor(home(3, { special_category: true }), D).amount, 2 * 33000 + 19800);
});

test('zero with the reason: other scheme, off-grid, non-DCR, C&I, outside the rule rows', () => {
  assert.equal(cfaFor(home(3, { scheme: 'state' }), D).reason, 'scheme');
  assert.equal(cfaFor(home(3, { grid: 'off_grid' }), D).reason, 'off_grid');
  assert.equal(cfaFor(home(3, { non_dcr: true }), D).reason, 'non_dcr');
  assert.equal(cfaFor(home(3, { segment: 'ci' }), D).reason, 'segment');
  assert.equal(cfaFor(home(3), '2024-01-01').reason, 'date');
  assert.equal(cfaFor(home(3), '2027-04-01').reason, 'date');
  assert.equal(cfaFor(home(3), D).reason, undefined);
});

test('prior capacity on the connection counts towards the 3 kW cap (5(n))', () => {
  assert.deepEqual(cfaFor(home(2, { prior_cfa_kw: 1 }), D), { amount: 30000 + 18000, kw: 2 }, 'kW 2 and 3 of the connection');
  assert.deepEqual(cfaFor(home(2, { prior_cfa_kw: 2.5 }), D), { amount: 9000, kw: 0.5 });
  assert.equal(cfaFor(home(2, { prior_cfa_kw: 3 }), D).reason, 'used');
});

test('kit kWp: module components of the default BOM (count × Wp ÷ 1,000), per batch quantity', () => {
  const items = [{ id: 'm', so: { role: 'module', wp: 540 } }, { id: 'i', so: { role: 'inverter' } }, { id: 'c' }];
  const boms = [{ id: 'b', item_id: 'kit', name: 'Std', batch_qty: 1, is_default: true, components: [{ id: '1', item_id: 'm', qty: 6 }, { id: '2', item_id: 'i', qty: 1 }, { id: '3', item_id: 'c', qty: 30 }] }];
  assert.equal(kitKwp('kit', items, boms), 3.24);
  assert.equal(kitKwp('kit', items, [{ ...boms[0], batch_qty: 2 }]), 1.62);
  assert.equal(kitKwp('other', items, boms), 0);
});
