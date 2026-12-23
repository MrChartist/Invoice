/**
 * Solar rooftop sample rows (packs `solar` / `kusum`): modules, inverters and structure in stock (tagged with their
 * role), and three jobs at different stages — an enquiry just surveyed, a home installed and waiting for the DISCOM's
 * inspection, and a factory roof commissioned, billed on the 70:30 split and part paid. Shapes: `src/types/solar-r22.ts`;
 * the subsidy and the split come from the module's own rules. Pure.
 */
import '../solar/so-registry';
import type { SolarJob, SoItem } from '../../types/solar-r22';
import type { StockItem } from '../inventory';
import type { Demo, DemoExtras, DemoShop } from '../demo-data';
import { shiftDay } from '../dates';
import { cfaFor } from '../solar/so-cfa';
import { contractLines, isSplit, soSplit, splitSnap } from '../solar/so-split';
import type { ProfileContext } from './profiles';
import { demoDoc, demoNumbers, docs, stockOf } from './trade-kit';

export const SOLAR_SHOP: DemoShop = {
  name: 'Suryodaya Solar (demo)',
  tagline: 'Rooftop solar: design, supply, installation (sample)',
  items: [
    ['Site survey and shadow study', 'S', '998331', 'NOS', 2500, 18],
    ['Net-metering liaison', 'S', '998399', 'NOS', 4500, 18],
    ['Plant upkeep, monthly', 'S', '998717', 'MONTH', 6500, 18],
    ['Panel cleaning visit', 'S', '998533', 'NOS', 1200, 18],
    ['Solar module 540 Wp, DCR', 'G', '8541', 'NOS', 12960, 5],
    ['Grid-tie inverter 3 kW', 'G', '8504', 'NOS', 24500, 18],
    ['Grid-tie inverter 25 kW', 'G', '8504', 'NOS', 92000, 18],
    ['Mounting structure (per kW)', 'G', '7308', 'NOS', 4200, 18],
    ['DC cable 4 sq mm (per m)', 'G', '8544', 'MTR', 62, 18],
    ['ACDB / DCDB box', 'G', '8537', 'NOS', 2800, 18],
    ['Earthing kit with lightning arrester', 'G', '8535', 'NOS', 3600, 18],
    ['Bi-directional energy meter', 'G', '9028', 'NOS', 4900, 18],
  ],
  clients: [
    { name: 'Precision Tools Pvt Ltd (demo)' },
    { name: 'Sunita Patil (demo)', person: true, address: '14 Lake View Road' },
    { name: 'Kaveri Cold Storage (demo)' },
    { name: 'Arvind Deshmukh (demo)', person: true, address: '8 Temple Street' },
    { name: 'Saffron Hospitality (demo)' },
    { name: 'Green Meadows Housing Society (demo)' },
  ],
  monthly: 'Plant upkeep, monthly (demo)',
  vendors: ['Helios Modules Distributor (demo)', 'CloudNet Software (demo)'],
  buys: [['Solar module 540 Wp, DCR', '8541', 40, 10400, 5], ['DC cable 4 sq mm (per m)', '8544', 500, 41, 18]],
};

const ROLES: Record<string, SoItem> = {
  'Solar module 540 Wp, DCR': { role: 'module', wp: 540, dcr: true, almm: 'list1_2', model: 'DEMO-540' },
  'Grid-tie inverter 3 kW': { role: 'inverter', model: 'DEMO-INV3' },
  'Grid-tie inverter 25 kW': { role: 'inverter', model: 'DEMO-INV25' },
  'Mounting structure (per kW)': { role: 'structure' },
  'DC cable 4 sq mm (per m)': { role: 'bos' },
  'ACDB / DCDB box': { role: 'bos' },
  'Earthing kit with lightning arrester': { role: 'bos' },
  'Bi-directional energy meter': { role: 'meter' },
};

export function solarExtras(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const day = (n: number) => shiftDay(today, -n);
  const stock = stockOf(ctx, 300).map((s) => ({ ...s, ...(ROLES[s.name] ? { so: ROLES[s.name] } : {}) })) as Demo<StockItem>[];
  const module = stock.find((s) => s.name.startsWith('Solar module'))!;
  const [factory, homeA, , homeB] = base.clients;
  const job = (n: number, j: Omit<SolarJob, 'id' | 'special_category' | 'cfa' | 'grid'>): Demo<SolarJob> => {
    const row = { ...j, id: `demo-solar-${n}`, demo: true as const, special_category: false, grid: 'net' as const, cfa: { expected: 0, to: 'consumer' as const }, created_at: `${j.date}T06:00:00.000Z` };
    return { ...row, cfa: { expected: cfaFor(row, j.date).amount, to: 'consumer' } };
  };
  const jobs = [
    job(1, {
      date: day(6), client_id: homeB.id!, site: { address: '8 Temple Street, Mumbai (demo)', state_code: '27' }, discom: 'Demo Vidyut', consumer_no: 'DEMO-170001', sanctioned_kw: 3, segment: 'home', scheme: 'pmsg',
      dc_kwp: 2.16, modules: { count: 4, wp: 540 }, inverter_kw: 3, stages: { survey: day(4) }, status: 'lead',
    }),
    job(2, {
      date: day(40), client_id: homeA.id!, site: { address: '14 Lake View Road, Mumbai (demo)', state_code: '27' }, discom: 'Demo Vidyut', consumer_no: 'DEMO-170002', sanctioned_kw: 5, portal_app_no: 'DEMO-PMSG-0002', segment: 'home', scheme: 'pmsg',
      dc_kwp: 3.24, modules: { count: 6, wp: 540 }, inverter_kw: 3, status: 'installed', loan: { lender: 'Sample Bank (demo)', amount: 120000, sanctioned_on: day(30) },
      stages: { survey: day(38), feasibility: day(33), agreement: day(29), material: day(18), installed: day(12), portal_upload: day(10) },
      install: {
        date: day(12), serials: Array.from({ length: 6 }, (_, i) => ({ item_id: module.id, serial: `DEMO540-${String(i + 1).padStart(4, '0')}`, role: 'module' as const })),
        dcr_lots: [{ item_id: module.id, cert_no: 'DEMO-DCR-01', qty: 6 }], checks: { earthing: true, la: true, acdb: true, dcdb: true, photos: true },
      },
    }),
    job(3, {
      date: day(95), client_id: factory.id!, site: { address: 'Plot 21, Demo Industrial Area, Pune', state_code: '27' }, discom: 'Demo Vidyut', consumer_no: 'DEMO-990003', sanctioned_kw: 60, segment: 'ci', scheme: 'none',
      dc_kwp: 25.92, modules: { count: 48, wp: 540 }, inverter_kw: 25, status: 'commissioned',
      stages: { survey: day(93), feasibility: day(84), agreement: day(80), material: day(60), installed: day(38), inspection: day(30), net_meter: day(26), commissioned: day(24) },
    }),
  ];
  const billed = day(24);
  const split = soSplit(1140000, 'exclusive', billed);
  const bills = [];
  if (isSplit(split)) {
    const ids = ['demo-solar-bill-1-l1', 'demo-solar-bill-1-l2'];
    let n = 0;
    const made = contractLines(split, { kitName: 'Solar power generating system 25.92 kWp', kitHsn: '8541', sac: '9954', contract: jobs[2].id, kwp: 25.92, newId: () => ids[n++] });
    bills.push(demoDoc(base, {
      id: 'demo-solar-bill-1', number: demoNumbers('DEMOSOLAR')(billed), day: billed, due: shiftDay(billed, 30), client: base.invoices.find((i) => i.client.id === factory.id)!.client, items: made.items, paid: 800000, method: 'Bank Transfer',
      notes: `Solar job: ${jobs[2].discom} ${jobs[2].consumer_no}`, extra: { supply_type: 'B2B', so: { job_id: jobs[2].id, split: splitSnap(split, 'exclusive', 25.92), lines: made.lines } },
    }));
  }
  return { ...docs(...bills), tables: { stock_items: stock, solar_jobs: jobs } };
}
