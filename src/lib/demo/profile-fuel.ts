/**
 * Petrol pump, CNG station and LPG distributor sample rows (packs `fuel` / `lpg`): two tanks with charts, four nozzles,
 * dated prices, a tank-lorry receipt, dips and densities, two posted and two closed shifts (yesterday's day close is
 * waiting), and a credit customer with vehicles and slips. The invoices are the pump's taxable side (lubricants, AdBlue,
 * wash); fuel itself is non-GST and sold on the shifts' Bills of Supply. An LPG distributor gets cylinders and
 * connections instead of tanks. Shapes: `src/types/fuel-r21.ts`. Pure. Fictitious figures.
 */
import '../fuel/fu-registry';
import { FU_NAMES } from '../fuel/fu-shared';
import type { FuelNozzle, FuelPrice, FuelShift, FuelSlip, FuelTankLog, FuTank } from '../../types/fuel-r21';
import type { Payment } from '../../types/invoice';
import type { PurchaseRecord } from '../../types/purchases';
import type { Godown } from '../../types/stock';
import type { StockItem } from '../inventory';
import type { Demo, DemoExtras, DemoShop } from '../demo-data';
import { shiftDay } from '../dates';
import { round2 } from '../invoice-calc';
import type { ProfileContext } from './profiles';
import { demoDoc, demoNumbers, posDays, stockOf } from './trade-kit';

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export const PUMP_SHOP: DemoShop = {
  name: 'Highway Star Petroleum (demo)',
  tagline: 'Petrol pump: petrol, diesel, lubricants (sample)',
  items: [
    ['Engine oil 20W-40, 1 L', 'G', '271019', 'NOS', 340, 18],
    ['Engine oil 15W-40, 5 L', 'G', '271019', 'NOS', 1650, 18],
    ['Fleet vehicle wash, monthly', 'S', '998729', 'MONTH', 9000, 18],
    ['Vehicle wash', 'S', '998729', 'NOS', 350, 18],
    ['Oil change labour', 'S', '998729', 'NOS', 250, 18],
    ['Tyre rotation and air check', 'S', '998729', 'NOS', 300, 18],
    ['Gear oil 90, 1 L', 'G', '271019', 'NOS', 390, 18],
    ['Coolant, 1 L', 'G', '382000', 'NOS', 280, 18],
    ['AdBlue / DEF, 20 L', 'G', '310210', 'NOS', 1250, 18],
    ['Brake fluid, 500 ml', 'G', '381900', 'NOS', 220, 18],
    ['Grease, 1 kg', 'G', '271019', 'NOS', 420, 18],
    ['Distilled water, 5 L', 'G', '285390', 'NOS', 110, 18],
  ],
  clients: [
    { name: 'Speedline Transport Co (demo)', fu: { vehicles: [{ no: 'MH04AB1201', limit_l: 1500 }, { no: 'MH04AB1202', limit_l: 1500 }] } },
    { name: 'City Cabs LLP (demo)', fu: { vehicles: [{ no: 'MH01CD3344', limit_amount: 25000 }] } },
    { name: 'Deccan Movers (demo)' },
    { name: 'Northline Logistics Pvt Ltd (demo)' },
    { name: 'Gujarat Roadways (demo)' },
    { name: 'Coastal Carriers Pvt Ltd (demo)' },
  ],
  monthly: 'Fleet wash, monthly (demo)',
  vendors: ['Lube Traders (demo)', 'CloudNet Software (demo)'],
  buys: [['Engine oil 20W-40, 1 L', '271019', 40, 215, 18], ['Coolant, 1 L', '382000', 40, 170, 18]],
};

export const LPG_SHOP: DemoShop = {
  name: 'Annapurna Gas Agency (demo)',
  tagline: 'LPG distributor: refills and connections (sample)',
  items: [
    ['LPG refill 19 kg, commercial', 'G', '27111900', 'NOS', 1580, 18],
    ['LPG refill 47.5 kg, commercial', 'G', '27111900', 'NOS', 3920, 18],
    ['Kitchen safety check, monthly', 'S', '998719', 'MONTH', 1500, 18],
    ['Installation and demonstration', 'S', '998732', 'NOS', 250, 18],
    ['Mandatory inspection', 'S', '998719', 'NOS', 200, 18],
    ['Commercial manifold service', 'S', '998719', 'NOS', 2200, 18],
    ['LPG refill 14.2 kg, domestic', 'G', '27111900', 'NOS', 812.86, 5],
    ['LPG refill 5 kg', 'G', '27111900', 'NOS', 299, 5],
    ['Pressure regulator', 'G', '848110', 'NOS', 212, 18],
    ['Suraksha LPG hose, 1.5 m', 'G', '400931', 'NOS', 161, 18],
    ['Two-burner gas stove', 'G', '732111', 'NOS', 1650, 18],
    ['Gas lighter', 'G', '961380', 'NOS', 85, 18],
  ],
  clients: [
    { name: 'Spice Garden Restaurant (demo)', fu: { lpg_use: 'other' } },
    { name: 'Asha Kulkarni (demo)', person: true, fu: { lpg_use: 'household' } },
    { name: 'Sunrise Caterers (demo)', fu: { lpg_use: 'other' } },
    { name: 'Imran Shaikh (demo)', person: true, fu: { lpg_use: 'household' } },
    { name: 'Little Scholars Hostel (demo)', fu: { lpg_use: 'ndec' } },
    { name: 'Meera Nair (demo)', person: true, fu: { lpg_use: 'household' } },
  ],
  monthly: 'Kitchen safety check, monthly (demo)',
  vendors: ['Appliance Traders (demo)', 'CloudNet Software (demo)'],
  buys: [['Two-burner gas stove', '732111', 12, 1150, 18], ['Suraksha LPG hose, 1.5 m', '400931', 60, 96, 18]],
};

/** A pump that also sells cylinders. */
export const PUMP_LPG_SHOP: DemoShop = { ...PUMP_SHOP, items: [...PUMP_SHOP.items, LPG_SHOP.items[0], LPG_SHOP.items[6]] };

/** LPG distributor: refills, hoses and stoves in stock, and three days of counter bills. */
export function lpgExtras(ctx: ProfileContext): DemoExtras {
  const pos = posDays(ctx, ctx.base.items.filter((i) => /14\.2|5 kg|hose|regulator/i.test(i.name)));
  return { ...pos, tables: { stock_items: stockOf(ctx, 400), ...pos.tables } };
}

const CHART: FuTank['chart'] = [[0, 0], [250, 1050], [500, 2750], [1000, 6900], [1500, 11600], [2000, 16500], [2400, 20000]];
/** The whole-mm dip nearest to `litres`, and what the chart reads there (`dipToLitres`: linear between two rows). */
function dipOf(litres: number): { mm: number; litres: number } {
  const i = Math.max(1, CHART.findIndex(([, l]) => l >= litres));
  const [[m0, l0], [m1, l1]] = [CHART[i - 1], CHART[i]];
  const mm = Math.round(m0 + ((litres - l0) * (m1 - m0)) / (l1 - l0));
  return { mm, litres: mm === m0 ? l0 : mm === m1 ? l1 : r3(l0 + ((mm - m0) * (l1 - l0)) / (m1 - m0)) };
}

/** Litres sold per nozzle (1-A, 1-B, 2-A, 2-B) in each shift: [days ago, shift no., litres]. */
const SOLD: readonly [number, number, readonly number[]][] = [
  [2, 1, [412.35, 640.8, 388.1, 515.25]],
  [2, 2, [530.6, 471.15, 496.4, 602.9]],
  [1, 1, [398.75, 688.5, 421.3, 540.45]],
  [1, 2, [545.2, 455.6, 512.85, 610.1]],
];
const TEST_L = 5;

export function fuelExtras(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const at = `${shiftDay(today, -60)}T00:00:00.000Z`;
  const products = [
    { key: 'ms', name: 'Petrol (MS)', hsn: '27101241', cost: 100.42, old: 103.94, rsp: 104.21, density: [743.2, 742.6] },
    { key: 'hsd', name: 'Diesel (HSD)', hsn: '27101944', cost: 88.75, old: 91.88, rsp: 92.15, density: [828.4, 827.9] },
  ] as const;
  const fuel: Demo<StockItem>[] = products.map((p) => ({
    id: `demo-fu-${p.key}`, demo: true, name: p.name, hsn: p.hsn, unit: 'LTR', track_stock: true, opening_qty: 0, opening_rate: 0,
    reorder_level: 3000, sale_rate: p.rsp, tax_rate: 0, fu: { product: p.key, unit: 'L' }, created_at: at,
  }));
  const tanks: Demo<Godown>[] = products.map((p, i) => ({
    id: `demo-tank-${i + 1}`, demo: true, name: `Tank ${i + 1}: ${p.name} (demo)`, created_at: at,
    fu: { product_item_id: fuel[i].id, capacity_l: 20000, chart: CHART, dead_stock_l: 400, calibrated_on: shiftDay(today, -700), calibration_due: shiftDay(today, 1125) },
  } as Demo<Godown>));
  const nozzles: Demo<FuelNozzle>[] = ['1', '2'].flatMap((du, d) => ['A', 'B'].map((n, i) => ({
    id: `demo-nz-${du}${n.toLowerCase()}`, demo: true as const, du_no: du, nozzle_no: n, tank_id: tanks[i].id, item_id: fuel[i].id,
    totaliser_start: [184520.4, 236104.75, 152933.1, 201877.6][d * 2 + i], wm_stamped_on: shiftDay(today, -340), wm_due: shiftDay(today, 25), active: true, created_at: at,
  })));
  const prices: Demo<FuelPrice>[] = products.flatMap((p, i) => [
    { id: `demo-fp-${p.key}-1`, demo: true as const, item_id: fuel[i].id, date: shiftDay(today, -30), time: '06:00', rsp: p.old, created_at: at },
    { id: `demo-fp-${p.key}-2`, demo: true as const, item_id: fuel[i].id, date: shiftDay(today, -4), time: '06:00', rsp: p.rsp, build: { dealer_price: p.cost, dealer_margin: round2(p.rsp - p.cost) }, created_at: at },
  ]);
  const priceId = (i: number) => `demo-fp-${products[i].key}-2`;

  /* Two tank lorries from the oil company, on credit. */
  const loads = [{ ago: 25, litres: [2000, 3000] }, { ago: 4, litres: [8000, 9000] }];
  const omc = { id: 'demo-vendor-omc', demo: true as const, name: 'Oil Company Depot (demo)', state_code: '27', phone: '+91 9000000199', address: 'Depot Road, Mumbai', notes: 'Sample vendor', created_at: at };
  const purchases: Demo<PurchaseRecord>[] = loads.map((l, n) => {
    const lines = products.map((p, i) => ({ id: `demo-omc-${n + 1}-l${i + 1}`, name: p.name, hsn: p.hsn, unit: 'LTR', quantity: l.litres[i], rate: p.cost, tax_rate: 0, item_id: fuel[i].id, godown_id: tanks[i].id }));
    const total = round2(lines.reduce((s, x) => s + x.quantity * x.rate, 0));
    const date = shiftDay(today, -l.ago);
    return {
      id: `demo-omc-${n + 1}`, demo: true, kind: 'PURCHASE', vendor_id: omc.id, vendor_name: omc.name, bill_number: `DEMO-OMC-${501 + n}`, date, due_date: shiftDay(date, 30),
      place_of_supply: '27', category: 'Purchases', lines, taxable: total, cgst: 0, sgst: 0, igst: 0, itc_eligible: false, total, amount_paid: 0, notes: 'Sample tank-lorry invoice (demo).',
    } as Demo<PurchaseRecord>;
  });

  /* Shifts: the totalisers run on from shift to shift. */
  const meter = nozzles.map((n) => n.totaliser_start);
  const slipL = [120, 85.5]; // 1-B, yesterday's first shift
  const slipRs = slipL.map((l) => round2(l * products[1].rsp));
  const shifts: Demo<FuelShift>[] = SOLD.map(([ago, no, sold]) => {
    const date = shiftDay(today, -ago);
    const readings = nozzles.map((n, i) => {
      const opening = r3(meter[i]);
      meter[i] = r3(opening + sold[i] + TEST_L);
      return { nozzle_id: n.id, opening, closing: meter[i], test_l: TEST_L, test_returned: true as const };
    });
    const collections: FuelShift['collections'] = [0, 1].flatMap((a) => {
      const value = round2([0, 1].reduce((s, i) => s + round2(sold[a * 2 + i] * products[i].rsp), 0));
      const credit = ago === 1 && no === 1 && a === 0 ? round2(slipRs[0] + slipRs[1]) : 0;
      const short = ago === 1 && no === 2 && a === 1 ? 140 : 0; // an attendant's shortage to settle at the day close
      const upi = Math.round((value - credit) * 0.55);
      return [
        { attendant: a, mode: 'cash' as const, amount: round2(value - credit - upi - short) },
        { attendant: a, mode: 'upi' as const, amount: upi },
        ...(credit ? [{ attendant: a, mode: 'credit' as const, amount: credit }] : []),
      ];
    });
    return {
      id: `demo-fs-${ago}-${no}`, demo: true, date, shift_no: no, opened_at: `${date} ${no === 1 ? '06:00' : '14:00'}`, closed_at: `${date} ${no === 1 ? '14:00' : '22:00'}`,
      attendants: [{ name: no === 1 ? 'Ramesh (demo)' : 'Suresh (demo)', nozzle_ids: [nozzles[0].id, nozzles[1].id] }, { name: no === 1 ? 'Anil (demo)' : 'Vijay (demo)', nozzle_ids: [nozzles[2].id, nozzles[3].id] }],
      readings, collections, status: ago === 1 ? 'closed' : 'posted',
    };
  });

  /* The day close of the posted shifts: one non-GST Bill of Supply each, receipts by mode. */
  const no = demoNumbers('DEMOFUEL');
  const payments: Demo<Payment>[] = [];
  const bills = shifts.filter((s) => s.status === 'posted').map((s) => {
    const sold = SOLD.find(([ago, n]) => s.id === `demo-fs-${ago}-${n}`)![2];
    const id = `demo-fuel-${s.id.slice(8)}`;
    const lines = products.map((p, i) => {
      const litres = r3(sold[i] + sold[i + 2]);
      const amount = round2(round2(sold[i] * p.rsp) + round2(sold[i + 2] * p.rsp));
      return { name: p.name, type: 'Goods', hsn: p.hsn, unit: 'LTR', quantity: litres, rate: Math.round((amount / litres) * 1e6) / 1e6, tax_rate: 0, sv: { exempt: 'NON_GST' as const }, godown_id: tanks[i].id };
    });
    const { invoice } = demoDoc(base, {
      id, number: no(s.date), day: s.date, client: { id: 'demo-fuel-counter', name: FU_NAMES.counter, email: '', address: '', city: '', zip: '', state_code: '27' }, items: lines, notes: `Pump shift ${s.date} #${s.shift_no}`,
      extra: {
        doc_type: 'BILL_OF_SUPPLY', exempt_kind: 'NON_GST', gst_mode: 'NONE', supply_type: 'B2C', round_off_enabled: false, created_at: `${s.date}T17:00:00.000Z`,
        fu: { shift_id: s.id, lines: Object.fromEntries(lines.map((l, i) => [`${id}-l${i + 1}`, { litres: l.quantity, price_id: priceId(i), rsp: products[i].rsp, at: `${shiftDay(today, -4)} 06:00` }])) },
      },
    });
    for (const [mode, method] of [['cash', 'Cash'], ['upi', 'UPI']] as const) {
      const amount = round2(s.collections.filter((c) => c.mode === mode).reduce((v, c) => v + c.amount, 0));
      payments.push({ id: `${id}-${mode}`, demo: true, invoice_id: id, amount, method, note: `Pump shift ${s.date} #${s.shift_no}`, date: s.date });
    }
    return { ...invoice, amount_paid: invoice.total, balance_due: 0, status: 'Paid' as const };
  });

  const fleet = base.clients[0];
  const slips: Demo<FuelSlip>[] = slipL.map((litres, i) => ({
    id: `demo-slip-${i + 1}`, demo: true, slip_no: `D-${101 + i}`, date: shiftDay(today, -1), shift_id: 'demo-fs-1-1', client_id: fleet.id!, vehicle_no: `MH04AB120${i + 1}`,
    driver: i ? 'Salim (demo)' : 'Gopal (demo)', item_id: fuel[1].id, litres, amount: slipRs[i], nozzle_id: nozzles[1].id,
  }));

  /* Receipt, then a dip and a density every morning; the physical stock is what the meters left, less a little loss. */
  const soldBefore = (i: number, ago: number) => SOLD.filter(([a]) => a > ago).reduce((s, [, , l]) => s + l[i] + l[i + 2], 0);
  const logs: Demo<FuelTankLog>[] = tanks.flatMap((t, i) => {
    const received = shiftDay(today, -4);
    const [had, load] = [loads[0].litres[i], loads[1].litres[i]];
    const before = dipOf(had);
    const after = dipOf(had + load);
    const [inv, seen] = products[i].density;
    return [
      { id: `demo-fl-r${i + 1}`, demo: true as const, date: received, kind: 'receipt' as const, time: '11:30', tank_id: t.id, purchase_id: 'demo-omc-2', compartments: [{ invoice_l: load / 2, invoice_density: inv, observed_density: seen }, { invoice_l: load / 2, invoice_density: inv, observed_density: seen }], before_mm: before.mm, after_mm: after.mm, before_l: before.litres, after_l: after.litres, sold_l: 0, created_at: `${received}T06:00:00.000Z` },
      ...[2, 1, 0].flatMap((ago) => {
        const date = shiftDay(today, -ago);
        const dip = dipOf(had + load - soldBefore(i, ago) - (2 - ago) * 9);
        const row = { demo: true as const, date, time: '05:45', tank_id: t.id, created_at: `${date}T00:15:00.000Z` };
        return [
          { ...row, id: `demo-fl-d${ago}-${i + 1}`, kind: 'dip' as const, mm: dip.mm, water_mm: 0, litres: dip.litres, water_l: 0 },
          { ...row, id: `demo-fl-n${ago}-${i + 1}`, kind: 'density' as const, density_15: round2(seen - ago * 0.3) },
        ];
      }),
    ];
  });

  return {
    invoices: bills,
    payments,
    purchases,
    tables: { stock_items: [...stockOf(ctx, 300), ...fuel], godowns: tanks, vendors: [omc], fuel_nozzles: nozzles, fuel_prices: prices, fuel_shifts: shifts, fuel_slips: slips, fuel_tank_logs: logs },
  };
}
