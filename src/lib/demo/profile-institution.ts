/**
 * Fees and rent sample rows. Pack `fees`: a school (exempt fees, bills of supply) or, for a service business, coaching
 * classes (18 %): a fee plan of four instalments, six enrolled students in a batch with a week of attendance, and the
 * first instalment billed to four of them (paid, part paid, overdue; two still to bill). Pack `leases`: a business park
 * with five units and three leases, each with its monthly rent schedule and last month's rent invoice. Shapes:
 * `src/types/institutions-r5.ts`. Pure.
 */
import '../services/sv-registry';
import type { Client } from '../../types/invoice';
import type { FeePlan, Lease, Property } from '../../types/institutions-r5';
import type { ClassAttendance, ClassSchedule } from '../../types/services-r10';
import type { Demo, DemoExtras, DemoShop } from '../demo-data';
import { shiftDay } from '../dates';
import { round2 } from '../invoice-calc';
import { instalmentLines } from '../institutions/fee-plans';
import { leaseSchedulePart } from '../property/leases';
import { createSchedule, type RecurringSchedule } from '../recurring';
import type { ProfileContext } from './profiles';
import { demoDoc, demoNumbers, docs } from './trade-kit';

const PLAN_ID = 'demo-fee-plan-1';
const CLASS_ID = 'demo-batch-1';
const STUDENTS = ['Aarav Mehta (demo)', 'Diya Pillai (demo)', 'Kabir Singh (demo)', 'Sara Khan (demo)', 'Rohan Das (demo)', 'Ishita Jain (demo)'];

/** The school's (or the classes') catalogue; the students are its customers. */
export function feesShop(today: string, coaching: boolean): DemoShop {
  const from = shiftDay(today, -45);
  const clients = STUDENTS.map((name, i) => ({
    name, person: true as const, phone: `980000003${i}`, roll_no: String(101 + i), class_label: coaching ? 'JEE morning' : 'Class 6 A', guardian: { name: `${['Nitin', 'Lakshmi', 'Harpreet', 'Ayesha', 'Partha', 'Pooja'][i]} (demo)`, phone: `980000003${i}` },
    enrolments: [{ plan_id: PLAN_ID, from, concessions: i === 3 ? [{ kind: 'pct' as const, value: 10, reason: 'Sibling concession (demo)' }] : [], class_id: CLASS_ID }],
  }));
  if (coaching) {
    const c = (name: string, unit: string, rate: number) => [name, 'S', '999293', unit, rate, 18] as const;
    return {
      name: 'Apex Coaching Classes (demo)', tagline: 'JEE, NEET and school tuitions (sample)', local: true, clients, monthly: 'Doubt-solving batch, monthly (demo)', vendors: ['Campus Books & Stationery (demo)', 'CloudNet Software (demo)'],
      buys: [['Printed notes (set)', '490110', 60, 140, 5], ['Whiteboard markers (box)', '960820', 10, 220, 18]],
      items: [c('Crash course', 'NOS', 9000), c('Test series', 'NOS', 2500), c('Doubt-solving batch, monthly', 'MONTH', 1800), c('One-to-one tuition (per hour)', 'HRS', 700), c('Foundation course, term', 'NOS', 12000), c('Demo lecture pass', 'NOS', 200), c('Olympiad workshop', 'NOS', 1500), c('Re-test fee', 'NOS', 300),
        ['Study material (set)', 'G', '490110', 'SET', 1400, 5], ['Practice workbook', 'G', '482020', 'NOS', 220, 5]],
    };
  }
  const c = (name: string, unit: string, rate: number) => [name, 'S', '9992', unit, rate, 0] as const;
  return {
    name: 'Green Valley School (demo)', tagline: 'Pre-primary to class 10 (sample)', local: true, exempt: true, clients, monthly: 'School bus, monthly (demo)', vendors: ['Campus Books & Stationery (demo)', 'CloudNet Software (demo)'],
    buys: [['Answer sheets (ream)', '482020', 40, 280, 5], ['Lab consumables', '382200', 10, 650, 18]],
    items: [c('Examination fee', 'NOS', 800), c('Computer lab fee', 'NOS', 1200), c('School bus, monthly', 'MONTH', 1500), c('Annual day contribution', 'NOS', 600), c('Library fee', 'NOS', 500), c('Sports fee', 'NOS', 900), c('Science lab fee', 'NOS', 1100), c('Educational trip', 'NOS', 2200), c('Activity club fee', 'NOS', 700), c('Identity card and diary', 'NOS', 250)],
  };
}

export function feesExtras(ctx: ProfileContext, coaching: boolean): DemoExtras {
  const { today, base } = ctx;
  const at = `${shiftDay(today, -45)}T06:00:00.000Z`;
  const tax = coaching ? { tax: 'taxable' as const, gst_rate: 18, sac: '999293' } : { tax: 'exempt' as const, sac: '9992' };
  const plan: Demo<FeePlan> = {
    id: PLAN_ID, demo: true, name: coaching ? 'JEE 2-year programme (demo)' : 'Class 6 fees (demo)', year_label: 'Demo year', preset: coaching ? 'coaching' : 'education',
    heads: [{ name: 'Tuition fee', amount: coaching ? 60000 : 36000, frequency: 'per_instalment', ...tax }, { name: 'Admission fee', amount: coaching ? 2000 : 5000, frequency: 'once', ...tax }],
    instalments: [-20, 70, 160, 250].map((n, i) => ({ label: `Quarter ${i + 1}`, due_date: shiftDay(today, n), share: 25 })),
    fine: { kind: 'per_day', amount: 20, grace_days: 7, cap: 500 }, created_at: at,
  };
  const batch: Demo<ClassSchedule> = { id: CLASS_ID, demo: true, name: coaching ? 'JEE morning (demo)' : 'Class 6 A (demo)', kind: 'batch', days: [0, 1, 2, 3, 4, 5], start: '08:00', minutes: 120, capacity: 40, fee_plan_id: PLAN_ID, created_at: at };
  const attendance: Demo<ClassAttendance>[] = [1, 2, 3, 4, 5, 6, 7].map((n) => shiftDay(today, -n)).filter((d) => new Date(`${d}T00:00:00`).getDay() !== 0)
    .map((date, k) => ({ id: `demo-att-${k + 1}`, demo: true, class_id: CLASS_ID, date, marks: Object.fromEntries(base.clients.map((c, i) => [c.id!, (k + i) % 6 === 0 ? 'A' as const : 'P' as const])) }));

  const no = demoNumbers('DEMOFEE');
  const issued = shiftDay(today, -35);
  const lines = instalmentLines(plan, 0);
  const bills = [0, 1, 2, 3].map((i) => {
    const s = base.clients[i];
    const off = 1 - (s.enrolments?.[0]?.concessions[0]?.value ?? 0) / 100;
    return demoDoc(base, {
      id: `demo-fee-${i + 1}`, number: no(issued), day: issued, due: plan.instalments[0].due_date, client: { ...party(base, s), roll_no: s.roll_no, class_label: s.class_label }, paid: ([undefined, 'full', 5000, 'full'] as const)[i],
      items: lines.map((l) => ({ name: l.head.name, hsn: l.head.sac, quantity: 1, rate: round2(l.amount * off), tax_rate: l.head.gst_rate ?? 0 })),
      notes: `${plan.name}: ${plan.instalments[0].label} · Roll no. ${s.roll_no} · Class ${s.class_label}`,
      extra: { fee_plan_id: PLAN_ID, fee_instalment: 0, supply_type: 'B2C', ...(coaching ? {} : { doc_type: 'BILL_OF_SUPPLY', gst_mode: 'NONE', exempt_kind: 'EXEMPT' }) },
    });
  });
  return { ...docs(...bills), tables: { fee_plans: [plan], class_schedules: [batch], class_attendance: attendance } };
}

/** The customer as a bill carries it (no trade fields): from one of the sample invoices. */
const party = (base: ProfileContext['base'], c: Client): Client => base.invoices.find((i) => i.client.id === c.id)!.client;

const RENT = '997212';
export const LEASES_SHOP: DemoShop = {
  name: 'Sunrise Business Park (demo)',
  tagline: 'Offices and shops on lease (sample)',
  local: true,
  items: [
    ['Meeting room, per day', 'S', RENT, 'DAY', 3500, 18], ['Signage space, per month', 'S', RENT, 'NOS', 6000, 18], ['Parking slots, monthly', 'S', '996743', 'MONTH', 8000, 18], ['Power back-up charges', 'S', '998719', 'NOS', 7400, 18],
    ['Hall hire, per day', 'S', RENT, 'DAY', 15000, 18], ['Water charges', 'S', '996921', 'NOS', 1800, 18], ['Fit-out supervision', 'S', '995478', 'NOS', 12000, 18], ['Maintenance call-out', 'S', '998719', 'NOS', 1500, 18],
    ['Electricity sub-meter recovery', 'S', RENT, 'NOS', 9200, 18], ['Housekeeping, common areas', 'S', '998533', 'NOS', 4200, 18],
  ],
  monthly: 'Parking slots, monthly (demo)',
  vendors: ['Building Services Co (demo)', 'CloudNet Software (demo)'],
  buys: [['Lift maintenance spares', '843131', 4, 3200, 18], ['LED light fittings', '940511', 30, 260, 18]],
};

const monthStart = (day: string, add: number): string => {
  const m = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + add;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}-01`;
};

export function leasesExtras({ today, base }: ProfileContext): DemoExtras {
  const property: Demo<Property> = {
    id: 'demo-property-1', demo: true, name: 'Sunrise Business Park (demo)', address: '1 Sample Street, Andheri East, Mumbai', state: '27',
    units: [['Office 101', 1200], ['Office 102', 950], ['Office 201', 1800], ['Shop G1', 420], ['Shop G2', 380]].map(([name, area], i) => ({ id: `demo-unit-${i + 1}`, name: String(name), area: Number(area), use: 'commercial' as const })),
  };
  const no = demoNumbers('DEMORENT');
  const schedules: Demo<RecurringSchedule>[] = [];
  const bills: ReturnType<typeof demoDoc>[] = [];
  // Tenant, units, started months ago, term in months, rent, CAM: the second escalates soon, the third ends soon.
  const leases = ([[0, [0], 5, 36, 84000, 9600], [1, [2], 11, 60, 126000, 14400], [2, [3], 34, 36, 38000, 0]] as const).map(([t, units, ago, term, rent, cam], n): Demo<Lease> => {
    const start = monthStart(today, -ago);
    const tenant = base.clients[t];
    const lease: Demo<Lease> = {
      id: `demo-lease-${n + 1}`, demo: true, property_id: property.id, unit_ids: units.map((u) => property.units[u].id), tenant_id: tenant.id!, start, end: shiftDay(monthStart(start, term), -1), lock_in_end: shiftDay(monthStart(start, 12), -1),
      rent, ...(cam ? { cam, cam_basis: 'month' as const } : {}), billing_day: 1, due_days: 10, ...(n === 2 ? {} : { escalation: { every_months: 12, kind: 'pct' as const, value: 5 } }), gst_class: 'taxable', schedule_id: `demo-lease-sched-${n + 1}`, status: 'active', created_at: `${start}T06:00:00.000Z`,
    };
    const part = leaseSchedulePart(lease, { tenant, property, sender: base.profile, templateId: 'corporate_navy' })!;
    const last = monthStart(today, 0);
    schedules.push({
      ...createSchedule({ name: `Rent: ${tenant.name}, ${property.name}`, template: part.template, frequency: 'monthly', start_date: part.start, end_date: lease.end, due_in_days: lease.due_days, mode: 'issue' }),
      id: lease.schedule_id, demo: true, lease_id: lease.id, escalation: part.escalation, next_run: monthStart(today, 1), last_run: last, run_count: ago + 1,
    } as Demo<RecurringSchedule>);
    bills.push(demoDoc(base, {
      id: `demo-rent-${n + 1}`, number: no(last), day: last, due: shiftDay(last, 10), client: party(base, tenant), paid: n === 0 ? 'full' : undefined, method: 'Bank Transfer',
      items: part.template.items.map((i) => ({ ...i, name: i.name.replace('{period}', last.slice(0, 7)) })), notes: part.template.notes, extra: { recurring_id: lease.schedule_id },
    }));
    return lease;
  });
  return { ...docs(...bills), schedules, tables: { properties: [property], leases } };
}
