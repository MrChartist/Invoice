/**
 * The service desks (R10): salon, clinic, gym / yoga studio and workshop, each with its own rate list, people and rows —
 * chairs and stylists, doctors with today's OPD, plans with members and check-ins, vehicles with job cards. Rows take the
 * shapes of `src/types/services-r10.ts` / `retail-r9.ts`. Pure.
 */
import '../services/sv-registry';
import '../retail/rt-registry';
import type { Client } from '../../types/invoice';
import type { Doctor, ServiceJob } from '../../types/retail-r9';
import type { Appointment, AppointmentService, CheckinDay, ClassSchedule, ClinicVisit, CommissionPlan, LabOrder, LabTest, LabourOp, MemberPlan, Membership, ServiceAsset, ServiceStaff, StaffRole, SvClass } from '../../types/services-r10';
import type { Demo, DemoExtras, DemoShop, DemoShopClient } from '../demo-data';
import { shiftDay } from '../dates';
import type { ProfileContext } from './profiles';
import { demoNumbers, posDays, stockOf } from './trade-kit';

export type DeskTrade = 'clinic' | 'salon' | 'fitness' | 'workshop';

const PEOPLE = ['Rahul Verma (demo)', 'Ananya Iyer (demo)', 'Suresh Kale (demo)', 'Fatima Sheikh (demo)', 'Joseph Dsouza (demo)', 'Meera Nair (demo)'];
const people = (more: (i: number) => Partial<Client> = () => ({})): DemoShopClient[] => PEOPLE.map((name, i) => ({ name, person: true, phone: `980000002${i}`, ...more(i) }));
const SOFTWARE = 'CloudNet Software (demo)';

const SALON: DemoShop = {
  name: 'Studio Aura Salon (demo)', tagline: 'Hair, skin and nails (sample)', local: true, clients: people((i) => ({ dob: `199${i}-0${i + 1}-1${i}` })),
  items: [
    ['Haircut', 'S', '999721', 'NOS', 500, 5], ['Hair colour', 'S', '999721', 'NOS', 2500, 5], ['Monthly grooming plan', 'S', '999721', 'MONTH', 1800, 5], ['Facial', 'S', '999721', 'NOS', 1500, 5],
    ['Manicure and pedicure', 'S', '999721', 'NOS', 1100, 5], ['Hair spa', 'S', '999721', 'NOS', 1400, 5], ['Bridal make-up', 'S', '999721', 'NOS', 12000, 5], ['Beard trim', 'S', '999721', 'NOS', 200, 5],
    ['Shampoo 250 ml', 'G', '330510', 'NOS', 420, 5], ['Hair serum 100 ml', 'G', '330590', 'NOS', 650, 18], ['Face pack', 'G', '330499', 'NOS', 350, 18], ['Hair oil 200 ml', 'G', '330590', 'NOS', 260, 5],
  ],
  monthly: 'Grooming plan, monthly (demo)', vendors: ['Beauty Supplies Co (demo)', SOFTWARE], buys: [['Shampoo 250 ml', '330510', 30, 240, 5], ['Hair serum 100 ml', '330590', 20, 380, 18]],
};
const CLINIC: DemoShop = {
  name: 'Lotus Family Clinic (demo)', tagline: 'General physician and dentist (sample)', local: true, exempt: true,
  clients: people((i) => ({ patient: { uhid: `DEMO-${String(i + 1).padStart(4, '0')}`, age: [34, 29, 61, 45, 52, 8][i], sex: (['M', 'F', 'M', 'F', 'M', 'F'] as const)[i] } })),
  items: [
    ['Consultation', 'S', '999312', 'NOS', 600, 0], ['Follow-up visit', 'S', '999312', 'NOS', 300, 0], ['Family doctor plan, monthly', 'S', '999312', 'MONTH', 1500, 0], ['ECG', 'S', '999316', 'NOS', 450, 0],
    ['Dressing', 'S', '999319', 'NOS', 250, 0], ['Nebulisation', 'S', '999319', 'NOS', 200, 0], ['Root canal treatment', 'S', '999312', 'NOS', 6500, 0], ['Vaccination service', 'S', '999319', 'NOS', 350, 0],
    ['Dental scaling', 'S', '999312', 'NOS', 1200, 0], ['Tooth filling', 'S', '999312', 'NOS', 1500, 0], ['Blood sugar test', 'S', '999316', 'NOS', 120, 0], ['Physiotherapy session', 'S', '999319', 'NOS', 500, 0],
  ],
  monthly: 'Family doctor plan, monthly (demo)', vendors: ['MediSupply Traders (demo)', SOFTWARE], buys: [['Surgical gloves (box)', '401512', 20, 310, 5], ['Disposable syringes (box)', '901831', 15, 260, 5]],
};
const GYM: DemoShop = {
  name: 'Iron & Om Fitness (demo)', tagline: 'Gym, yoga and personal training (sample)', local: true, clients: people(),
  items: [
    ['Gym membership, 3 months', 'S', '999723', 'NOS', 4500, 5], ['Gym membership, 1 year', 'S', '999723', 'NOS', 14000, 5], ['Gym membership, monthly', 'S', '999723', 'MONTH', 1800, 5], ['Personal training, 12 sessions', 'S', '999723', 'NOS', 12000, 5],
    ['Yoga classes, monthly', 'S', '999723', 'NOS', 1500, 5], ['Day pass', 'S', '999723', 'NOS', 250, 5], ['Diet consultation', 'S', '999723', 'NOS', 900, 5], ['Locker, 3 months', 'S', '999723', 'NOS', 600, 5],
    ['Whey protein 1 kg', 'G', '210610', 'NOS', 2400, 5], ['Shaker bottle', 'G', '392410', 'NOS', 350, 18], ['Gym gloves', 'G', '420321', 'NOS', 550, 18], ['Yoga mat', 'G', '950691', 'NOS', 899, 5],
  ],
  monthly: 'Gym membership, monthly (demo)', vendors: ['Sports Nutrition Hub (demo)', SOFTWARE], buys: [['Whey protein 1 kg', '210610', 12, 1650, 5], ['Shaker bottle', '392410', 40, 190, 18]],
};
const CARS = [['MH01DE1001', 'Maruti Suzuki', 'Swift', 'hatch', 42150], ['MH02DE1002', 'Hyundai', 'Creta', 'suv', 28700], ['MH43DE1003', 'Honda', 'City', 'sedan', 61240], ['MH04DE1004', 'Tata', 'Nexon', 'suv', 15890]] as const;
const WORKSHOP: DemoShop = {
  name: 'Torque Auto Care (demo)', tagline: 'Car service and repairs (sample)', local: true, clients: people(),
  items: [
    ['Periodic service, labour', 'S', '998729', 'NOS', 1800, 18], ['Wheel alignment and balancing', 'S', '998729', 'NOS', 900, 18], ['Fleet upkeep, monthly', 'S', '998729', 'MONTH', 12000, 18], ['AC gas top-up', 'S', '998729', 'NOS', 1600, 18],
    ['Brake overhaul, labour', 'S', '998729', 'NOS', 1400, 18], ['Denting and painting (per panel)', 'S', '998729', 'NOS', 3500, 18], ['Engine diagnostics', 'S', '998729', 'NOS', 700, 18], ['Interior cleaning', 'S', '998729', 'NOS', 1200, 18],
    ['Engine oil 5W-30, 3.5 L', 'G', '271019', 'NOS', 1850, 18], ['Oil filter', 'G', '842123', 'NOS', 260, 18], ['Brake pad set, front', 'G', '870830', 'SET', 1950, 18], ['Air filter', 'G', '842131', 'NOS', 420, 18],
  ],
  monthly: 'Fleet upkeep, monthly (demo)', vendors: ['Auto Parts Depot (demo)', SOFTWARE], buys: [['Engine oil 5W-30, 3.5 L', '271019', 24, 1250, 18], ['Oil filter', '842123', 40, 150, 18]],
};
const SHOPS: Record<DeskTrade, DemoShop> = { clinic: CLINIC, salon: SALON, fitness: GYM, workshop: WORKSHOP };

/** The desk's shop; a patient's age is as on `today`. */
export function deskShop(trade: DeskTrade, today: string): DemoShop {
  const s = SHOPS[trade];
  return { ...s, clients: s.clients!.map((c) => (c.patient ? { ...c, patient: { ...c.patient, age_on: today } } : c)) };
}

const stamp = (day: string) => `${day}T09:00:00.000Z`;

function staffOf(today: string, role: StaffRole, names: readonly string[], plan?: string): Demo<ServiceStaff>[] {
  return names.map((name, i) => ({ id: `demo-sv-staff-${i + 1}`, demo: true, name: `${name} (demo)`, role, employment: i === 2 ? 'freelance' : 'employee', bookable: true, active: true, ...(plan ? { plan_id: plan } : {}), created_at: stamp(today) }));
}

type Svc = readonly [name: string, minutes: number, cls: SvClass];
/** Today's book: [time, staff index, service indexes]. Prices, SAC and rates from the rate list. */
function dayBook({ today, base }: ProfileContext, staff: readonly ServiceStaff[], svc: readonly Svc[], slots: readonly (readonly [string, number, readonly number[]])[]): Demo<Appointment>[] {
  return slots.map(([start, s, list], i) => {
    const c = base.clients[i % base.clients.length];
    const services: AppointmentService[] = list.map((k) => {
      const it = base.items.find((x) => x.name === svc[k][0])!;
      return { item_id: it.id, name: it.name, minutes: svc[k][1], price: it.rate, tax_rate: it.tax_rate, hsn: it.hsn, sv_class: svc[k][2] };
    });
    return { id: `demo-sv-appt-${i + 1}`, demo: true, date: today, start, minutes: services.reduce((n, x) => n + x.minutes, 0), client_id: c.id, client_name: c.name, phone: c.phone, services, staff_id: staff[s].id, status: i === 0 ? 'arrived' : 'booked', source: 'call', created_at: stamp(today) };
  });
}

function salon(ctx: ProfileContext): DemoExtras {
  const plan: Demo<CommissionPlan> = { id: 'demo-sv-plan', demo: true, name: 'Stylist standard (demo)', basis: 'invoice', rules: [{ kind: 'service', pct: 10 }, { kind: 'product', pct: 5 }], slab: { target: 150000, base: 'service', pct: 2, mode: 'add' }, created_at: stamp(ctx.today) };
  const staff = staffOf(ctx.today, 'stylist', ['Priya', 'Arjun', 'Meena'], plan.id);
  const pos = posDays(ctx, ctx.base.items.filter((_, i) => [0, 3, 7, 8, 11].includes(i)));
  const plans: Demo<MemberPlan>[] = [{ id: 'demo-mp-1', demo: true, name: '6 facials (demo)', kind: 'package', sessions: 6, validity_days: 180, covers: ['Facial'], price: 7500, cls: 'beauty_9997', created_at: stamp(ctx.today) }];
  return {
    ...pos,
    tables: {
      ...pos.tables, stock_items: stockOf(ctx, 300), service_staff: staff, commission_plans: [plan], member_plans: plans, memberships: membersOf(ctx, plans[0], [20, 45]),
      appointments: dayBook(ctx, staff, [['Haircut', 30, 'beauty_9997'], ['Hair colour', 60, 'beauty_9997'], ['Facial', 45, 'beauty_9997']], [['10:00', 0, [0]], ['11:00', 0, [0, 1]], ['10:30', 1, [2]], ['12:00', 2, [0]]]),
    },
  };
}

/** Members on `plan`, started so many days ago; the second one of a term plan is frozen this week. */
function membersOf({ today, base }: ProfileContext, plan: Demo<MemberPlan>, ago: readonly number[]): Demo<Membership>[] {
  const { created_at: _c, demo: _d, ...snap } = plan;
  void [_c, _d];
  const days = plan.kind === 'membership' ? 89 : (plan.validity_days ?? 180) - 1;
  const no = demoNumbers('DEMOMEM');
  return ago.map((n, i) => {
    const c = base.clients[i];
    const start = shiftDay(today, -n);
    const frozen = i === 1 && plan.kind === 'membership';
    return { id: `demo-mem-${i + 1}`, demo: true, number: no(start), client_id: c.id, client_name: c.name, phone: c.phone, plan: snap, start, end: shiftDay(start, days + (frozen ? 14 : 0)), ...(frozen ? { freezes: [{ from: shiftDay(today, -3), to: shiftDay(today, 10) }] } : {}), invoice_ids: [], created_at: stamp(start) };
  });
}

function fitness(ctx: ProfileContext): DemoExtras {
  const { today } = ctx;
  const staff = staffOf(today, 'trainer', ['Kabir', 'Leela']);
  const plans: Demo<MemberPlan>[] = [
    { id: 'demo-mp-1', demo: true, name: '3 months gym (demo)', kind: 'membership', months: 3, price: 4500, cls: 'fitness_9997', freeze: { max_days: 30, max_times: 2, min_days: 7 }, refund: 'pro_rata', created_at: stamp(today) },
    { id: 'demo-mp-2', demo: true, name: 'PT 12 sessions (demo)', kind: 'package', sessions: 12, price: 12000, cls: 'fitness_9997', redeem_on_checkin: true, trainer_id: staff[0].id, created_at: stamp(today) },
  ];
  const members = membersOf(ctx, plans[0], [20, 60, 85, 10]); // the third ends in a few days
  const checkins: Demo<CheckinDay>[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({ id: `demo-ci-${d}`, demo: true, date: shiftDay(today, -d), entries: members.filter((_m, i) => i !== 1 && (d + i) % 2 === 0).map((m) => ({ client_id: m.client_id, name: m.client_name, time: `0${6 + (d % 3)}:15`, membership_id: m.id })) }));
  const yoga: Demo<ClassSchedule> = { id: 'demo-class-1', demo: true, name: 'Morning Hatha (demo)', kind: 'class', staff_id: staff[1].id, days: [0, 1, 2, 3, 4], start: '06:30', minutes: 60, capacity: 20, members: members.map((m) => m.client_id!), created_at: stamp(today) };
  const pos = posDays(ctx, ctx.base.items.filter((_, i) => [5, 8, 9].includes(i)));
  return { ...pos, tables: { ...pos.tables, stock_items: stockOf(ctx, 300), service_staff: staff, member_plans: plans, memberships: members, checkins, class_schedules: [yoga] } };
}

function clinic(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const staff = staffOf(today, 'doctor', ['Dr. Kavita Rao', 'Dr. Nikhil Shah']);
  const doctors: Demo<Doctor>[] = staff.map((s, i) => ({
    id: `demo-doctor-${i + 1}`, demo: true, name: s.name, qualification: ['MBBS, MD (demo)', 'BDS (demo)'][i], reg_no: `DEMO-REG-${i + 1}`, council: 'Demo Medical Council', active: true, in_house: true,
    speciality: ['General physician', 'Dentist'][i], consult_fee: 600, follow_up_fee: 300, follow_up_days: 7, staff_id: s.id, created_at: stamp(today),
  }));
  const no = demoNumbers('DEMOOPD');
  // [days ago, patient, doctor, new?, status]: yesterday's visits, then today's queue.
  const plan: readonly [number, number, 0 | 1, boolean, ClinicVisit['status']][] = [[1, 2, 0, true, 'done'], [1, 4, 1, true, 'done'], [0, 0, 0, true, 'done'], [0, 1, 0, true, 'with_doctor'], [0, 2, 0, false, 'waiting'], [0, 5, 1, true, 'waiting']];
  const tokens = new Map<string, number>();
  const visits: Demo<ClinicVisit>[] = plan.map(([ago, p, d, fresh, status], i) => {
    const date = shiftDay(today, -ago);
    const c = base.clients[p];
    const token = (tokens.get(`${date}|${d}`) ?? 0) + 1;
    tokens.set(`${date}|${d}`, token);
    return { id: `demo-visit-${i + 1}`, demo: true, number: no(date), date, patient_id: c.id, patient_name: c.name, uhid: c.patient?.uhid, doctor_id: doctors[d].id, doctor_name: doctors[d].name, token, kind: fresh ? 'new' : 'follow-up', fee: fresh ? 600 : 300, status, created_at: `${date}T04:${String(10 + i * 7)}:00.000Z` };
  });
  const cbc: LabTest = {
    id: 'demo-lab-cbc', code: 'CBC', name: 'Complete blood count (demo)', dept: 'Haematology', sample: 'Blood (EDTA)', tat: 6, price: 350, created_at: stamp(today),
    params: [{ code: 'HB', name: 'Haemoglobin', unit: 'g/dL', kind: 'numeric', decimals: 1, ranges: [{ sex: 'M', low: 13, high: 17 }, { sex: 'F', low: 12, high: 15 }] }, { code: 'WBC', name: 'Total WBC count', unit: '/cumm', kind: 'numeric', decimals: 0, ranges: [{ low: 4000, high: 11000 }] }],
  };
  const sugar: LabTest = { id: 'demo-lab-fbs', code: 'FBS', name: 'Fasting blood sugar (demo)', dept: 'Biochemistry', sample: 'Blood (fluoride)', tat: 4, price: 120, created_at: stamp(today), params: [{ code: 'FBS', name: 'Glucose, fasting', unit: 'mg/dL', kind: 'numeric', decimals: 0, ranges: [{ low: 70, high: 100 }] }] };
  const p = base.clients[2];
  const order: Demo<LabOrder> = {
    id: 'demo-lab-order-1', demo: true, number: demoNumbers('DEMOLAB')(shiftDay(today, -1)), date: shiftDay(today, -1), patient_id: p.id, patient_name: p.name, uhid: p.patient?.uhid, sex: p.patient?.sex, age: p.patient?.age, referrer: { doctor_id: doctors[0].id, name: doctors[0].name },
    tests: [cbc, sugar].map(({ id, code, name, dept, sample, tat, price, params }) => ({ id, code, name, dept, sample, tat, price, params })),
    samples: [{ type: cbc.sample!, status: 'done' }, { type: sugar.sample!, status: 'done' }], results: { 'demo-lab-cbc:HB': '13.8', 'demo-lab-cbc:WBC': '7200', 'demo-lab-fbs:FBS': '112' }, verified_by: ['Dr. Kavita Rao (demo)'], report: 'final', created_at: stamp(shiftDay(today, -1)),
  };
  return {
    tables: {
      service_staff: staff, doctors, clinic_visits: visits, lab_tests: [{ ...cbc, demo: true }, { ...sugar, demo: true }], lab_orders: [order],
      appointments: dayBook(ctx, staff, [['Consultation', 15, 'health_exempt'], ['Dental scaling', 30, 'health_exempt'], ['Root canal treatment', 60, 'health_exempt']], [['17:00', 0, [0]], ['17:15', 0, [0]], ['17:00', 1, [1]], ['18:00', 1, [2]]]).map((a) => ({ ...a, kind: 'visit' as const, status: 'booked' as const })),
    },
  };
}

function workshop(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const staff = staffOf(today, 'technician', ['Salim', 'Ganesh', 'Tony']);
  const stock = stockOf(ctx, 300);
  const assets: Demo<ServiceAsset>[] = CARS.map(([reg_no, make, model, vclass, km], i) => {
    const c = base.clients[i];
    return {
      id: `demo-asset-${i + 1}`, demo: true, kind: 'vehicle', reg_no, make, model, vclass, fuel: 'Petrol', year: 2019 + i, client_id: c.id, owner_name: c.name, phone: c.phone,
      odometer: [{ date: shiftDay(today, -190), km: km - 7600 }, { date: shiftDay(today, -(i * 2)), km }], next_service_date: shiftDay(today, i === 3 ? 6 : 180), next_service_km: km + (i === 3 ? 400 : 10000), created_at: stamp(shiftDay(today, -190)),
    };
  });
  const ops: Demo<LabourOp>[] = [
    { id: 'demo-op-1', demo: true, code: 'PMS', name: 'Periodic service (demo)', hours: { hatch: 1.5, sedan: 2, suv: 2.5 }, interval_days: 180, interval_km: 10000, created_at: stamp(today) },
    { id: 'demo-op-2', demo: true, code: 'WA', name: 'Wheel alignment (demo)', price: 900, created_at: stamp(today) },
    { id: 'demo-op-3', demo: true, code: 'BRK', name: 'Brake overhaul (demo)', price: 1400, created_at: stamp(today) },
  ];
  const no = demoNumbers('DEMOJOB');
  const part = (n: number, name: string, qty = 1) => {
    const s = stock.find((x) => x.name === name)!;
    return { id: `demo-part-${n}`, item_id: s.id, name: s.name, hsn: s.hsn, qty, rate: s.sale_rate!, tax_rate: s.tax_rate! };
  };
  type Spec = { ago: number; car: number; status: ServiceJob['status']; complaints: string[]; labour: number; parts: ServiceJob['parts']; tech: number; steps: ServiceJob['status'][] };
  const specs: Spec[] = [
    { ago: 0, car: 0, status: 'received', complaints: ['Service due', 'Brakes squeal'], labour: 1800, parts: [], tech: 0, steps: ['received'] },
    { ago: 1, car: 1, status: 'in_repair', complaints: ['AC not cooling', 'Service due'], labour: 3400, parts: [part(1, 'Air filter')], tech: 1, steps: ['received', 'diagnosed', 'in_repair'] },
    { ago: 2, car: 2, status: 'ready', complaints: ['Periodic service'], labour: 1800, parts: [part(2, 'Engine oil 5W-30, 3.5 L'), part(3, 'Oil filter')], tech: 2, steps: ['received', 'diagnosed', 'in_repair', 'ready'] },
  ];
  const jobs: Demo<ServiceJob>[] = [...specs].reverse().map((s) => {
    const a = assets[s.car];
    const date = shiftDay(today, -s.ago);
    const km = a.odometer![1].km;
    return {
      id: `demo-job-${s.car + 1}`, demo: true, number: no(date), date, kind: 'vehicle', customer: a.owner_name, client_id: a.client_id, phone: a.phone, asset: { model: `${a.make} ${a.model}`, reg_no: a.reg_no, odometer: km }, asset_id: a.id, odometer_in: km, fuel: '1/2',
      complaint: s.complaints.join(', '), complaints: s.complaints, estimate: Math.round((s.labour + s.parts.reduce((n, p) => n + p.qty * p.rate, 0)) * 1.18), status: s.status, technician: staff[s.tech].name, technicians: [staff[s.tech].id], promised: `${shiftDay(today, 1)}T18:00`, due: shiftDay(today, 1),
      parts: s.parts, labour: s.labour, history: s.steps.map((status) => ({ status, date })), created_at: stamp(date),
    };
  });
  return { tables: { stock_items: stock, service_staff: staff, service_assets: assets, labour_ops: ops, service_jobs: jobs } };
}

export const deskExtras = (trade: DeskTrade, ctx: ProfileContext): DemoExtras => ({ clinic, salon, fitness, workshop })[trade](ctx);
