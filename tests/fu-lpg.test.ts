/** R21-D4 LPG distributor's day: the cylinder equation by size, the count check, trips settled later, money handed in, refusals, storage; the view's shape. */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resetStorage } from './helpers/shim.ts';
import { installSettings } from './helpers/world.ts';
import { cylDay, hasCount, lastPrice, readCyl, removeCyl, saveCyl, sizesUsed, tripsOf, tripSum } from '../src/lib/fuel/fu-lpg.ts';
import { lpT } from '../src/i18n/areas/fuel-r21d.ts';
import { getTable, setTable } from '../src/lib/storage.ts';
import type { FuCyl } from '../src/types/fuel-r21.ts';

const D1 = '2026-12-01';
const D2 = '2026-12-02';
const S = '14.2';
const open = () => saveCyl(D1, { t: 'count', at: 'start', rows: [{ size: S, f: 100, e: 40, d: 2 }] });
const out: FuCyl = { t: 'trip', who: ' Ramesh ', rows: [{ size: S, out: 30 }] };
const back = (o: Partial<FuCyl> = {}): FuCyl => ({ t: 'trip', who: 'Ramesh', back_on: D1, rows: [{ size: S, out: 30, back: 5, e: 22, fresh: 1, price: 860 }], cash: 15000, upi: 6500, ...o });
const nums = (day: string) => { const s = cylDay(readCyl(), day).find((x) => x.size === S)!; return [s.f.book, s.e.book, s.d.book]; };

beforeEach(() => { resetStorage(); installSettings(); });

test('the equation: opening + plant - sent out + back - defective; empties and defective likewise', () => {
  open();
  saveCyl(D1, { t: 'load', ref: 'CH-7', rows: [{ size: S, f: 50, e: 35, d: 2 }] });
  saveCyl(D1, { t: 'bad', rows: [{ size: S, d: 3 }] });
  const trip = saveCyl(D1, out);
  assert.equal(trip.cyl.who, 'Ramesh');
  assert.deepEqual(nums(D1), [117, 5, 3]);
  assert.equal(cylDay(readCyl(), D1)[0].withStaff, 30);
  saveCyl(D1, back(), trip.id);
  const s = cylDay(readCyl(), D1)[0];
  assert.deepEqual([s.f.book, s.e.book, s.d.book, s.withStaff], [122, 27, 3, 0]);
  assert.deepEqual(s.f.parts, [['open', 100], ['plant', 50], ['bad', -3], ['out', -30], ['back', 5]]);
  assert.equal(s.emptiesDue, 2, '25 sold - 1 new connection - 22 empties');
  for (const k of ['f', 'e', 'd'] as const) assert.equal(s[k].parts.reduce((t, [, n]) => t + n, 0), s[k].book, `${k} adds up`);
  assert.deepEqual(cylDay(readCyl(), D2)[0].f.parts, [['open', 122]], 'the next day opens with it');
});

test('an evening count shows the difference and is what the next day opens with; a second count replaces it', () => {
  open();
  saveCyl(D1, { t: 'count', at: 'end', rows: [{ size: S, f: 98, e: 40, d: 2 }] });
  const s = cylDay(readCyl(), D1)[0];
  assert.deepEqual([s.f.book, s.f.counted, s.f.diff, s.e.diff], [100, 98, -2, 0]);
  assert.deepEqual(nums(D2), [98, 40, 2]);
  saveCyl(D1, { t: 'count', at: 'end', rows: [{ size: S, f: 100, e: 40, d: 2 }] });
  assert.equal(readCyl().length, 2, 'one opening and one evening count');
  assert.equal(cylDay(readCyl(), D1)[0].f.diff, 0);
});

test('a trip settled the next day: out until then, back on its own day', () => {
  open();
  const trip = saveCyl(D1, out);
  saveCyl(D1, back({ back_on: D2 }), trip.id);
  assert.deepEqual([nums(D1), nums(D2)], [[70, 40, 2], [75, 62, 2]]);
  assert.equal(cylDay(readCyl(), D1)[0].withStaff, 30);
  assert.equal(tripsOf(readCyl(), D2).length, 1);
  assert.equal(tripsOf(readCyl(), '2026-12-03').length, 0);
  assert.equal(lastPrice(readCyl(), S), 860);
});

test('money: sold x typed price against cash + UPI + credit; paise do not drift', () => {
  assert.deepEqual(tripSum(back()), { sold: 25, due: 21500, got: 21500, diff: 0, empties: 2 });
  assert.equal(tripSum(back({ cash: 14900 })).diff, -100);
  assert.equal(tripSum(back({ credit: 0.1, cash: 14999.95 })).diff, 0.05);
});

test('refusals in plain words; a short stock is shown, never blocked', () => {
  const no = (c: FuCyl, k: Parameters<typeof lpT>[0], v?: Record<string, string>) => assert.throws(() => saveCyl(D1, c), { message: lpT(k, v) });
  no({ ...out, who: ' ' }, 'eWho');
  no({ ...out, rows: [] }, 'eSome');
  no({ ...out, rows: [{ size: S, out: 1.5 }] }, 'eNum');
  no({ t: 'load', rows: [{ size: S, f: -1 }] }, 'eNum');
  no(back({ rows: [{ size: S, out: 5, back: 6, price: 1 }] }), 'eBack');
  no(back({ rows: [{ size: S, out: 5, fresh: 6, price: 1 }] }), 'eNew');
  no(back({ rows: [{ size: S, out: 5 }] }), 'ePrice', { s: S });
  no(back({ cash: NaN }), 'eMoney');
  no(back({ back_on: '2026-11-30' }), 'eDate');
  assert.equal(readCyl().length, 0);
  open();
  saveCyl(D1, { ...out, rows: [{ size: S, out: 120 }] });
  assert.equal(nums(D1)[0], -20);
});

test('stored on fuel_tank_logs beside the pump rows, which stay as they are; delete; sizes in order', () => {
  setTable('fuel_tank_logs', [{ id: 'dip', date: D1, kind: 'dip', litres: 5 }]);
  assert.equal(hasCount(readCyl(), D1), false);
  const c = open();
  saveCyl(D2, { t: 'load', rows: [{ size: '5', f: 4 }, { size: '19', f: 9 }] });
  assert.deepEqual([sizesUsed(readCyl(), D1), sizesUsed(readCyl())], [['14.2'], ['14.2', '19', '5']]);
  assert.equal(hasCount(readCyl(), '2026-11-30'), false);
  removeCyl(c.id);
  assert.deepEqual(getTable<{ id: string }>('fuel_tank_logs').length, 2);
  assert.equal(getTable<{ id: string }>('fuel_tank_logs')[0].id, 'dip');
});

test('the view: one primary on the page, an empty state with the first step, no document written', () => {
  const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
  const v = src('components/fuel/LpgView.tsx');
  assert.match(v, /export default function LpgView/);
  assert.match(v, /<EmptyState[^>]+action=\{<Button variant="primary"/);
  assert.equal(v.match(/variant="primary"/g)?.length, 3, 'the empty state, the page and the dialog have one each');
  assert.doesNotMatch(v + src('lib/fuel/fu-lpg.ts'), /invoices\.save|saveMany|localDb/, 'nothing is billed or posted');
  assert.match(src('components/fuel/FuelDesk.tsx'), /import\.meta\.glob/, 'mounted by file name');
});
