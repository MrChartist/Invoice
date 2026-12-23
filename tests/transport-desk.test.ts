/** Transport desk: an LR's step and the next thing to do, the places remembered, and what a trip does to its LRs. */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTransport } from './helpers/transport-works.ts';
import { localDb } from '../src/lib/localDb.ts';
import { nextOfLr, phaseOfLr, placesOf } from '../src/lib/transport/lr-desk.ts';
import { cancelLr, loadLrs, lrProblem, recordPod, saveLr, type LrInput } from '../src/lib/transport/consignment-notes.ts';
import { collectFreight, createFreightBills, freightDue } from '../src/lib/transport/freight-bill.ts';
import { receivableTotal } from '../src/lib/rcm.ts';
import { loadTrips, saveTrip } from '../src/lib/transport/trips.ts';
import { tripPnl } from '../src/lib/transport/trip-pnl.ts';
import { loadVehicles, saveVehicle } from '../src/lib/transport/vehicles.ts';

beforeEach(() => setupTransport());

const lrIn = (over: Partial<LrInput> = {}): LrInput => ({
  date: '2026-06-10', from: { place: 'Pune', state: '27' }, to: { place: 'Surat', state: '24' }, consignor_id: 'c-mh', consignee_id: 'c-ka',
  lines: [{ description: 'Cartons', packages: 10 }], basis: 'fixed', rate: 9000, charges: [], payment_basis: 'tbb', ...over,
});
const make = (over: Partial<LrInput> = {}) => saveLr(lrIn(over), localDb.clients.getAll());
const at = (id: string) => { const l = loadLrs().find((x) => x.id === id)!, i = localDb.invoices.getAll(); return [phaseOfLr(l, i), nextOfLr(l, i)]; };

test('a to-be-billed LR: send, delivered, bill, done; cancelling the bill asks for a bill again', () => {
  const l = make();
  assert.deepEqual(at(l.id), ['send', 'send']);
  saveTrip({ vehicle_id: saveVehicle({ reg_no: 'MH12AB1234', own: true, docs: [] }).id, start_date: '2026-06-11', lr_ids: [l.id] });
  assert.deepEqual(at(l.id), ['road', 'pod']);
  recordPod(l.id, { delivered_on: '2026-06-12' });
  assert.deepEqual(at(l.id), ['bill', 'bill']);
  const [bill] = createFreightBills([l.id], '2026-06-13');
  assert.deepEqual(at(l.id), ['done', '']);
  localDb.invoices.save({ ...bill, status: 'Cancelled' });
  assert.deepEqual(at(l.id), ['bill', 'bill']);
});

test('freight collected at booking still leaves the LR to send; the amount shown is the amount taken', () => {
  const l = make({ payment_basis: 'paid', consignor_id: 'c-retail' });
  const due = freightDue(l, '2026-06-10');
  const { bill } = collectFreight(l.id, { date: '2026-06-10', method: 'Cash' });
  assert.equal(due, Math.round(receivableTotal(bill) * 100) / 100);
  assert.ok(due > 9000, 'an unregistered payer pays the GST too');
  assert.deepEqual(at(l.id), ['send', 'send']);
  assert.deepEqual(at(make({ payment_basis: 'to_pay' }).id), ['send', 'send']);
});

test('the LR takes the trip lorry and driver, follows a change of lorry, and keeps a number typed on it', () => {
  const a = saveVehicle({ reg_no: 'MH12AB1234', own: true, docs: [] }), b = saveVehicle({ reg_no: 'MH14GH7781', own: true, docs: [] });
  const l = make(), typed = make({ vehicle_no: 'GJ05XX0001' });
  const t = saveTrip({ vehicle_id: a.id, driver: 'Ramesh', start_date: '2026-06-11', lr_ids: [l.id, typed.id] });
  const get = (id: string) => loadLrs().find((x) => x.id === id)!;
  assert.deepEqual([get(l.id).vehicle_no, get(l.id).driver, get(typed.id).vehicle_no], ['MH12AB1234', 'Ramesh', 'GJ05XX0001']);
  saveTrip({ ...t, vehicle_id: b.id });
  assert.deepEqual([get(l.id).vehicle_no, get(typed.id).vehicle_no], ['MH14GH7781', 'GJ05XX0001']);
});

test('a cancelled LR earns its trip nothing', () => {
  const v = saveVehicle({ reg_no: 'MH12AB1234', own: true, docs: [] });
  const l = make(), m = make();
  saveTrip({ vehicle_id: v.id, start_date: '2026-06-11', lr_ids: [l.id, m.id] });
  cancelLr(m.id, 'Party did not load', []);
  assert.equal(tripPnl({ trips: loadTrips(), vehicles: loadVehicles(), lrs: loadLrs(), invoices: [], purchases: [] })[0].freight, 9000);
  assert.deepEqual(at(m.id), ['cancelled', '']);
});

test('places keep the State last used; an LR says what is missing; the kind of payer is kept', () => {
  make(); make({ date: '2026-06-20', to: { place: 'Surat', state: '27' } });
  const p = placesOf(loadLrs());
  assert.equal(p.get('Surat'), '27');
  assert.equal(p.get('Pune'), '27');
  assert.match(lrProblem(lrIn({ consignee_id: '' })), /consignee/);
  assert.equal(lrProblem(lrIn()), '');
  assert.equal(make({ consignor_id: 'c-retail', recipient_kind: 'factory' }).recipient_kind, 'factory');
});
