/**
 * "Try the demo" looks like the user's own trade: each trade's block (petrol pump, LPG, hotel, restaurant, solar,
 * clinic, salon, gym, workshop, school, coaching, leases) appears in the Demo company, its rows are accepted by the
 * module's own readers and validators, nothing of another trade shows, and a demo reset removes every row.
 */
import './helpers/shim.ts';
import test, { beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { freezeDate, resetStorage, thawDate } from './helpers/shim.ts';
import { DEMO_EXTRA_TABLES, buildDemoDataset, demoProfileFor, demoStatus, loadDemoData, removeDemoData } from '../src/lib/demo-data.ts';
import { demoExtras, demoTrade } from '../src/lib/demo/profiles.ts';
import { localDb } from '../src/lib/localDb.ts';
import { impliedPacks } from '../src/lib/shop-mode.ts';
import { writeRegistry } from '../src/lib/company-registry.ts';
import { KEYS, getTable } from '../src/lib/storage.ts';
import { shiftDay } from '../src/lib/dates.ts';
import type { Client, InvoiceRecord } from '../src/types/invoice.ts';

const TODAY = '2026-10-07';

const TRADES = [
  { name: 'fuel', type: 'kirana', packs: ['fuel'], tables: ['fuel_nozzles', 'fuel_prices', 'fuel_shifts', 'fuel_tank_logs', 'fuel_slips', 'godowns'] },
  { name: 'fuel', type: 'kirana', packs: ['fuel', 'lpg'], tables: ['fuel_shifts'] },
  { name: 'lpg', type: 'kirana', packs: ['lpg'], tables: ['stock_items', 'pos_shifts'] },
  { name: 'hotel', type: 'hotel', packs: undefined, tables: ['hotel_room_types', 'hotel_rooms', 'hotel_rate_plans', 'hotel_reservations', 'hotel_folios', 'hotel_guests'] },
  { name: 'restaurant', type: 'restaurant', packs: undefined, tables: ['dining_areas', 'dining_tables', 'table_orders', 'pos_shifts'] },
  { name: 'solar', type: 'contractor', packs: ['solar'], tables: ['solar_jobs', 'stock_items'] },
  { name: 'solar', type: 'contractor', packs: ['solar', 'works'], tables: ['solar_jobs', 'ra_measurements'] },
  { name: 'clinic', type: 'services', packs: ['clinic'], tables: ['doctors', 'clinic_visits', 'lab_orders', 'appointments', 'service_staff'] },
  { name: 'salon', type: 'services', packs: ['salon'], tables: ['appointments', 'service_staff', 'commission_plans', 'memberships'] },
  { name: 'fitness', type: 'services', packs: ['fitness'], tables: ['member_plans', 'memberships', 'checkins', 'class_schedules'] },
  { name: 'workshop', type: 'services', packs: ['workshop'], tables: ['service_assets', 'service_jobs', 'labour_ops', 'service_staff'] },
  { name: 'fees', type: 'institution', packs: undefined, tables: ['fee_plans', 'class_schedules', 'class_attendance'] },
  { name: 'fees', type: 'services', packs: ['fees'], tables: ['fee_plans', 'class_schedules'] },
  { name: 'leases', type: 'property', packs: undefined, tables: ['properties', 'leases'] },
] as const;

function openDemoDb(): void {
  writeRegistry({ active: 'demo1', list: [{ id: 'default', name: 'Main business', created: '' }, { id: 'demo1', name: 'Demo', created: '', demo: true }] });
  localDb.settings.save({ ...localDb.settings.get(), demo_company: true });
}

beforeEach(() => {
  resetStorage();
  freezeDate(TODAY);
  openDemoDb();
});
afterEach(() => thawDate());

/** What `fillDemo` passes on: the profile and the packs of the company's settings. */
async function build(type: string, packs?: readonly string[], today = TODAY) {
  const settings = { business_type: type, ...(packs ? { industry_packs: [...packs] } : {}) };
  return demoExtras(demoProfileFor(settings), { today, base: buildDemoDataset(today), packs: impliedPacks(settings), businessType: type });
}
async function load(type: string, packs?: readonly string[]) {
  const extras = await build(type, packs);
  const r = loadDemoData({ today: TODAY, confirm: true, extras });
  assert.ok(r.ok, JSON.stringify(r));
  return extras;
}
const rows = <T>(t: string): T[] => getTable<T>(t);

test('every trade shows its own name, catalogue, customers and rows; all marked, fictitious and removed by the reset', async () => {
  const { loadPositions } = await import('../src/lib/inventory.ts');
  const studio = buildDemoDataset(TODAY);
  for (const t of TRADES) {
    const label = `${t.name} (${t.type}, ${t.packs ?? 'implied'})`;
    resetStorage();
    openDemoDb();
    const before = JSON.stringify(getTable('series_counters'));
    const extras = await load(t.type, t.packs);
    assert.equal(demoTrade({ packs: impliedPacks({ business_type: t.type, industry_packs: t.packs }), businessType: t.type }), t.name, label);
    for (const table of t.tables) assert.ok(rows(table).length, `${label}: ${table}`);
    for (const [table, list] of Object.entries(extras.tables ?? {})) {
      assert.ok((DEMO_EXTRA_TABLES as readonly string[]).includes(table), `${label}: ${table} is registered`);
      assert.equal(new Set(list!.map((r) => r.id)).size, list!.length, `${label}: ${table} ids are unique`);
      for (const r of list!) assert.ok(r.demo && r.id.startsWith('demo-'), `${label}: ${table} ${r.id}`);
      for (const r of list!) assert.ok(rows<{ id: string }>(table).some((x) => x.id === r.id), `${label}: ${table} ${r.id} written`);
    }
    const profile = localDb.settings.activeProfile()!;
    assert.match(profile.companyName ?? '', /\(demo\)$/, label);
    assert.notEqual(profile.companyName, studio.profile.companyName, label);
    const items = rows<{ name: string }>(KEYS.items);
    assert.ok(items.length >= 10 && !items.some((i) => studio.items.some((s) => s.name === i.name)), `${label}: no design-studio rows`);
    assert.ok(rows<Client>(KEYS.clients).every((c) => /\(demo\)$/.test(c.name)), `${label}: customers are fictitious`);
    assert.ok(!rows<{ name: string }>('stock_items').some((s) => /rice/i.test(s.name)) && !rows('delivery_riders').length, `${label}: no grocery rows`);
    assert.equal(rows('time_entries').length + rows('retainers').length, 0, `${label}: no studio time`);
    const invoices = localDb.invoices.getAll();
    assert.ok(invoices.length >= 25 && invoices.every((i) => i.issue_date <= TODAY), label);
    assert.ok(invoices.every((i) => /^DEMO/.test(i.invoice_number)), `${label}: demo series only`);
    assert.ok(invoices.every((i) => !['enrolments', 'patient', 'fu'].some((k) => k in i.client)), `${label}: a bill's customer holds the party only`);
    assert.ok(loadPositions().every((p) => !p.isNegative), `${label}: stock never negative`);
    assert.equal(JSON.stringify(getTable('series_counters')), before, `${label}: no number reserved`);
    removeDemoData();
    assert.equal(demoStatus().loaded, false, label);
    for (const table of [...DEMO_EXTRA_TABLES, 'purchases', 'purchase_payments', 'recurring', 'recycle_bin', KEYS.invoices, KEYS.transactions, KEYS.clients, KEYS.items]) assert.equal(rows(table).length, 0, `${label}: ${table} cleared`);
  }
});

test('outside the marked Demo company a trade block is refused and nothing is written', async () => {
  const extras = await build('kirana', ['fuel']);
  resetStorage();
  writeRegistry({ active: 'default', list: [{ id: 'default', name: 'Highway Star', created: '' }] });
  assert.deepEqual(loadDemoData({ today: TODAY, confirm: true, extras }), { ok: false, reason: 'not_demo_company' });
  for (const t of DEMO_EXTRA_TABLES) assert.equal(rows(t).length, 0, t);
  assert.equal(localDb.invoices.getAll().length, 0);
});

test('packs with a dataset of their own keep it, and the studio base stays for the rest', () => {
  assert.equal(demoTrade({ packs: [], businessType: 'services' }), undefined);
  assert.equal(demoTrade({ packs: [], businessType: 'kirana' }), undefined);
  assert.equal(demoTrade({ packs: ['pharmacy'], businessType: 'kirana' }), undefined);
  assert.equal(demoTrade({ packs: ['society', 'leases'], businessType: 'property' }), undefined);
  assert.equal(demoTrade({ packs: ['practice'], businessType: 'services' }), undefined);
});

test('petrol pump: tanks, nozzles, prices, shifts, dips and slips pass the fuel module', async () => {
  await load('kirana', ['fuel']);
  const { chartIssue, dipToLitres, nozzleIssue, readNozzles } = await import('../src/lib/fuel/fu-tank.ts');
  const { readPrices } = await import('../src/lib/fuel/fu-price.ts');
  const { planShift, readShifts } = await import('../src/lib/fuel/fu-dayclose.ts');
  const { carriedOpening, readingIssue } = await import('../src/lib/fuel/fu-shift.ts');
  const { readLogs } = await import('../src/lib/fuel/fu-dips.ts');
  const { readSlips, slipIssue, unbilledSlips, vehicleWarning } = await import('../src/lib/fuel/fu-slips.ts');
  const { fuTanks, omcBills, stockBook } = await import('../src/lib/fuel/fu-stock-io.ts');
  const { dayClose, planOf } = await import('../src/lib/fuel/fu-issue-io.ts');
  const tanks = fuTanks();
  const nozzles = readNozzles();
  const shifts = readShifts();
  const invoices = localDb.invoices.getAll();
  assert.deepEqual([tanks.length, nozzles.length, shifts.length], [2, 4, 4]);
  for (const t of tanks) assert.equal(chartIssue(t.fu!.chart), '');
  for (const n of nozzles) assert.equal(nozzleIssue(n, tanks, nozzles), '');
  const data = { nozzles, prices: readPrices(), invoices, slips: readSlips() };
  for (const s of shifts) {
    for (const r of s.readings) {
      assert.equal(readingIssue(r), '');
      assert.ok(Math.abs(carriedOpening(nozzles.find((n) => n.id === r.nozzle_id)!, shifts, s.date, s.shift_no) - r.opening) < 0.0005, 'the opening is carried');
    }
    const plan = planShift(s, data);
    const short = Math.round(plan.people.reduce((n, p) => n + p.diff, 0));
    assert.equal(short, s.id === 'demo-fs-1-2' ? -140 : 0, `${s.id} settles`);
    const bill = invoices.find((i) => i.fu?.shift_id === s.id);
    assert.equal(!!bill, s.status === 'posted');
    if (bill) {
      assert.ok(Math.abs(bill.total - plan.lines.reduce((n, l) => n + l.amount, 0)) < 0.02, 'the bill is the shift\'s counter litres');
      assert.equal(localDb.payments.listFor(bill.id).reduce((n, p) => n + p.amount, 0).toFixed(2), bill.total.toFixed(2));
      assert.equal(bill.tax_amount, 0);
    }
  }
  for (const l of readLogs()) {
    const tank = tanks.find((t) => t.id === l.tank_id)!;
    if (l.kind === 'dip') assert.equal(l.litres, dipToLitres(tank.fu!.chart, l.mm!));
    if (l.kind === 'density') assert.ok(l.density_15! > 700 && l.density_15! < 860);
    if (l.kind === 'receipt') assert.equal(l.after_l, dipToLitres(tank.fu!.chart, l.after_mm!));
  }
  const clients = rows<Client>(KEYS.clients);
  for (const s of data.slips) {
    assert.equal(slipIssue(s, data.slips), '');
    assert.equal(vehicleWarning(s, clients.find((c) => c.id === s.client_id), data.slips), '');
  }
  assert.equal(unbilledSlips(data.slips, invoices).length, 2);
  assert.equal(omcBills({ id: 'demo-fu-ms', name: 'Petrol (MS)' }).length, 2);
  // Yesterday's day close is waiting, and it posts.
  const y = shiftDay(TODAY, -1);
  assert.ok(shifts.filter((s) => s.date === y).every((s) => planOf(s).lines.length === 2));
  assert.equal(dayClose(y).length, 2);
  for (const t of tanks) {
    const dip = readLogs().find((l) => l.kind === 'dip' && l.date === TODAY && l.tank_id === t.id)!.litres!;
    const slipped = t.id === 'demo-tank-2' ? 205.5 : 0; // unbilled slips leave the books when billed
    assert.ok(Math.abs(stockBook(t, TODAY) - slipped - dip) < 25, `${t.id}: book ${stockBook(t, TODAY)} vs dip ${dip}`);
  }
});

test('hotel: rooms, one guest in house with last night posted, one arrival, one checked out and billed', async () => {
  await load('hotel');
  const { hotelDb, usingStarter } = await import('../src/lib/hotel/hotel-store.ts');
  const { folioTotal, pendingNights } = await import('../src/lib/hotel/room-post.ts');
  const { checkLines } = await import('../src/lib/hotel/availability.ts');
  const { checkIn } = await import('../src/lib/hotel/checkin.ts');
  assert.equal(usingStarter(), false);
  assert.equal(hotelDb.rooms().length, 10);
  const all = hotelDb.reservations();
  assert.deepEqual(all.map((r) => r.status).sort(), ['checked_in', 'checked_out', 'confirmed', 'confirmed']);
  for (const r of all) {
    assert.ok(!checkLines(r, { rooms: hotelDb.rooms(), reservations: all, exceptResId: r.id }).error, r.id);
    assert.ok(r.lines[0].nightly.length && r.lines[0].nightly.every((n) => n.total > 0));
  }
  const inHouse = all.find((r) => r.status === 'checked_in')!;
  assert.deepEqual(pendingNights(inHouse, inHouse.lines[0], hotelDb.folios(), TODAY), [], 'last night is on the folio');
  assert.ok(folioTotal(hotelDb.folios().find((f) => f.reservation_id === inHouse.id)!) > 3000);
  const out = hotelDb.folios().find((f) => f.status === 'invoiced')!;
  const bill = localDb.invoices.getById(out.invoice_ids![0])!;
  assert.equal(bill.folio_id, out.id);
  assert.equal(bill.taxable_value, folioTotal(out));
  // Today's arrival can be checked in with the module's own action.
  const arriving = all.find((r) => r.arrival === TODAY)!;
  assert.equal(checkIn({ resId: arriving.id, lineId: arriving.lines[0].id, roomId: arriving.lines[0].room_id!, guests: [{ name: 'Neha Joshi (demo)' }] as never }).res.status, 'checked_in');
});

test('restaurant: a floor plan with one running table, the menu, and counter bills', async () => {
  await load('restaurant');
  const { ordersDb, restaurantDb } = await import('../src/lib/restaurant/orders-store.ts');
  const { hasPending } = await import('../src/lib/restaurant/kot.ts');
  assert.deepEqual([restaurantDb.areas().length, restaurantDb.tables().length], [2, 8]);
  const live = ordersDb.live();
  assert.equal(live.length, 1);
  assert.equal(hasPending(live[0]), false, 'the kitchen has the whole order');
  assert.ok(restaurantDb.tables().some((t) => t.id === live[0].table_id && t.area_id === live[0].area_id));
  const pos = localDb.invoices.getAll().filter((i) => i.pos);
  assert.equal(pos.length, 12);
  assert.ok(pos.every((b) => b.status === 'Paid' && b.balance_due === 0));
  assert.ok(rows<{ name: string }>(KEYS.items).some((i) => i.name === 'Masala dosa'));
});

test('solar: three valid jobs at different stages, the last billed on the 70:30 split', async () => {
  await load('contractor', ['solar']);
  const { loadSolarJobs } = await import('../src/lib/solar/so-save.ts');
  const { cleanJob, validateJob } = await import('../src/lib/solar/so-job.ts');
  const { cfaFor } = await import('../src/lib/solar/so-cfa.ts');
  const jobs = loadSolarJobs();
  assert.deepEqual(jobs.map((j) => j.status), ['lead', 'installed', 'commissioned']);
  for (const j of jobs) {
    assert.deepEqual(validateJob(cleanJob(j), jobs).errors, [], j.id);
    assert.equal(j.cfa.expected, cfaFor(j, j.date).amount);
    assert.ok(Math.abs((j.modules!.count * j.modules!.wp) / 1000 - j.dc_kwp) < 0.001);
  }
  assert.equal(jobs[1].cfa.expected, 78000, 'a 3 kW home');
  const bill = localDb.invoices.getAll().find((i) => i.so?.job_id === jobs[2].id)!;
  assert.equal(bill.taxable_value, 1140000);
  assert.deepEqual(bill.items.map((i) => i.tax_rate), [5, 18]);
  assert.ok(bill.balance_due > 0);
});

test('service desks: clinic, gym and workshop rows pass their readers; the people fit the trade', async () => {
  await load('services', ['clinic']);
  const { loadVisits } = await import('../src/lib/services/sv-opd.ts');
  const { loadStaff } = await import('../src/lib/services/sv-staff.ts');
  const visits = loadVisits();
  assert.equal(visits.filter((v) => v.date === TODAY).length, 4);
  const keys = visits.map((v) => `${v.date}|${v.doctor_id}|${v.token}`);
  assert.equal(new Set(keys).size, keys.length, 'one token per doctor and day');
  assert.ok(visits.every((v) => v.uhid && rows<{ id: string }>('doctors').some((d) => d.id === v.doctor_id)));
  assert.ok(loadStaff().every((s) => s.role === 'doctor'));
  assert.ok(localDb.invoices.getAll().filter((i) => i.doc_type !== 'CREDIT_NOTE').every((i) => i.doc_type === 'BILL_OF_SUPPLY' && !i.tax_amount), 'health care is exempt');
  removeDemoData();

  await load('services', ['fitness']);
  const { loadMemberships } = await import('../src/lib/services/sv-members.ts');
  assert.equal(loadMemberships().length, 4);
  assert.ok(loadStaff().every((s) => s.role === 'trainer'));
  assert.equal(rows('appointments').length, 0, 'no haircuts in a gym');
  removeDemoData();

  await load('services', ['workshop']);
  const { loadAssets, normReg, odometerIssue } = await import('../src/lib/services/sv-assets.ts');
  const { loadWorkshopJobs } = await import('../src/lib/services/sv-jobs-workshop.ts');
  const assets = loadAssets();
  assert.ok(assets.every((a) => a.reg_no === normReg(a.reg_no) && !odometerIssue(a, a.odometer!.at(-1)!.km)));
  const jobs = loadWorkshopJobs();
  assert.deepEqual(jobs.map((j) => j.status).sort(), ['in_repair', 'ready', 'received']);
  assert.ok(jobs.every((j) => assets.some((a) => a.id === j.asset_id) && j.history.at(-1)!.status === j.status));
  assert.ok(loadStaff().every((s) => s.role === 'technician'));
});

test('school and coaching: the plan validates, billed students are not billed twice, the rest are still to bill', async () => {
  const { loadPlans, validatePlan } = await import('../src/lib/institutions/fee-plans.ts');
  const { planFeeRun } = await import('../src/lib/institutions/fee-billing.ts');
  const { feeDues } = await import('../src/lib/institutions/fee-dues.ts');
  for (const [type, packs, kind] of [['institution', undefined, 'BILL_OF_SUPPLY'], ['services', ['fees'], 'TAX_INVOICE']] as const) {
    await load(type, packs);
    const [plan] = loadPlans();
    assert.deepEqual(validatePlan(plan), [], type);
    const invoices = localDb.invoices.getAll();
    const fees = invoices.filter((i) => i.fee_plan_id === plan.id);
    assert.equal(fees.length, 4);
    assert.ok(fees.every((i) => i.doc_type === kind && (kind === 'TAX_INVOICE') === i.tax_amount > 0));
    const run = planFeeRun(plan, 0, rows<Client>(KEYS.clients), invoices, { date: TODAY, sender: null, templateId: 'classic_orange' });
    assert.equal(run.drafts.length, 2, `${type}: two students still to bill`);
    assert.equal(run.skipped.filter((s) => s.reason === 'billed').length, 4);
    // The bills say what the module itself would have charged.
    const fresh = planFeeRun(plan, 0, rows<Client>(KEYS.clients), [], { date: TODAY, sender: null, templateId: 'classic_orange' });
    for (const b of fees) assert.equal(b.taxable_value, fresh.drafts.find((d) => d.record.client.id === b.client.id)!.record.items.reduce((n, l) => n + l.amount, 0), b.id);
    assert.ok(feeDues(invoices, rows<Client>(KEYS.clients), [plan], TODAY).length >= 2, `${type}: dues show`);
    removeDemoData();
  }
});

test('leases: a valid rent roll with dues; the schedules bill next month, never the past', async () => {
  await load('property');
  const { loadLeases, rentRoll, validateLease } = await import('../src/lib/property/leases.ts');
  const { loadProperties } = await import('../src/lib/property/properties.ts');
  const { recurringDb } = await import('../src/lib/recurring.ts');
  const leases = loadLeases();
  assert.equal(leases.length, 3);
  for (const l of leases) assert.deepEqual(validateLease(l), [], l.id);
  const roll = rentRoll(leases, loadProperties(), rows<Client>(KEYS.clients), localDb.invoices.getAll() as InvoiceRecord[], [], TODAY);
  assert.ok(roll.every((r) => r.units && /\(demo\)$/.test(r.tenant) && r.rent === r.lease.rent));
  assert.equal(roll[0].dues, 0);
  assert.ok(roll[1].dues > 0 && roll[2].dues > 0);
  const schedules = recurringDb.getAll().filter((s) => s.lease_id);
  assert.equal(schedules.length, 3);
  assert.ok(schedules.every((s) => s.next_run === '2026-11-01' && leases.some((l) => l.schedule_id === s.id)));
});
