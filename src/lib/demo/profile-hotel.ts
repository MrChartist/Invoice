/**
 * Hotel sample rows (pack `hotel`): two room types, ten rooms, two rate plans and four bookings — a guest in house (last
 * night posted, two charges on the folio), one arriving today, a company's booking next week and one checked out and
 * billed. Shapes: `src/types/hotel-r7.ts`; nights are priced by the module's own `priceStay`. Pure.
 */
import '../hotel/hotel-registry';
import type { Folio, FolioLine, Guest, RatePlan, Reservation, Room, RoomLine, RoomType } from '../../types/hotel-r7';
import type { Demo, DemoExtras, DemoShop } from '../demo-data';
import { shiftDay } from '../dates';
import { priceStay } from '../hotel/pricing';
import { folioName, nightLines } from '../hotel/room-post';
import type { ProfileContext } from './profiles';
import { demoDoc, demoNumbers, docs } from './trade-kit';

const SAC = '996311';
const FNB = '996331';

export const HOTEL_SHOP: DemoShop = {
  name: 'Hotel Lake Pearl (demo)',
  tagline: 'Rooms, restaurant and banquets (sample)',
  items: [
    ['Deluxe room, per night', 'S', SAC, 'NOS', 3200, 5],
    ['Executive room, per night', 'S', SAC, 'NOS', 4600, 5],
    ['Corporate rooms, monthly', 'S', SAC, 'MONTH', 42000, 5],
    ['Conference hall, half day', 'S', '997212', 'NOS', 12000, 18],
    ['Buffet lunch (per person)', 'S', FNB, 'NOS', 450, 5],
    ['Airport transfer', 'S', '996412', 'NOS', 1400, 5],
    ['Extra bed', 'S', SAC, 'NOS', 800, 5],
    ['Banquet dinner (per person)', 'S', '996334', 'NOS', 950, 18],
    ['Dinner buffet, group (per person)', 'S', FNB, 'NOS', 600, 5],
    ['Laundry, group', 'S', '999712', 'NOS', 350, 18],
    ['Executive room with breakfast, per night', 'S', SAC, 'NOS', 5100, 5],
    ['Spa session', 'S', '999722', 'NOS', 1800, 18],
  ],
  local: true,
  clients: [
    { name: 'Orchid Retail Pvt Ltd (demo)' },
    { name: 'Rahul Verma (demo)', person: true },
    { name: 'Kaveri Textiles (demo)' },
    { name: 'Ananya Iyer (demo)', person: true },
    { name: 'Wander Trails Travel (demo)' },
    { name: 'Banyan EdTech Pvt Ltd (demo)' },
  ],
  monthly: 'Corporate rooms, monthly (demo)',
  vendors: ['Linen & Amenities Supply (demo)', 'CloudNet Software (demo)'],
  buys: [['Bed linen set', '630221', 20, 650, 5], ['Guest amenity kit', '330749', 60, 45, 18]],
};

export function hotelExtras(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const day = (n: number) => shiftDay(today, n);
  const types: Demo<RoomType>[] = [
    { id: 'demo-rt-dlx', demo: true, name: 'Deluxe', code: 'DLX', base_occupancy: 2, max_occupancy: 3, max_extra_beds: 1, sac: SAC, sort: 1 },
    { id: 'demo-rt-exe', demo: true, name: 'Executive', code: 'EXE', base_occupancy: 2, max_occupancy: 4, max_extra_beds: 1, sac: SAC, sort: 2 },
  ];
  const rate = (i: number, up: number) => ({ room_type_id: types[i].id, single: [2800, 4100][i] + up, double: [3200, 4600][i] + up, extra_adult: 700, extra_child: 400, extra_bed: 800 });
  const plans: Demo<RatePlan>[] = [
    { id: 'demo-rp-ep', demo: true, name: 'Room only (demo)', code: 'EP', meal_plan: 'EP', rates: [rate(0, 0), rate(1, 0)], weekend_pct: 10, audience: 'public', active: true },
    { id: 'demo-rp-cp', demo: true, name: 'With breakfast (demo)', code: 'CP', meal_plan: 'CP', rates: [rate(0, 500), rate(1, 500)], weekend_pct: 10, audience: 'public', meal_per_adult: 250, active: true },
  ];
  const stock = ['clean', 'dirty', 'inspected', 'clean', 'clean', 'clean', 'dirty', 'clean', 'clean', 'clean'] as const;
  const rooms: Demo<Room>[] = stock.map((hk, i) => ({ id: `demo-rm-${i + 1}`, demo: true, number: String(i < 6 ? 101 + i : 195 + i), room_type_id: types[i < 6 ? 0 : 1].id, floor: i < 6 ? '1' : '2', active: true, hk_status: hk }));
  const guests: Demo<Guest>[] = [
    { id: 'demo-guest-1', demo: true, name: 'Rahul Verma (demo)', phone: '9800000011', nationality: 'IN', id_doc: { type: 'driving_licence', number: 'DEMO-DL-0001' }, created_at: `${day(-1)}T08:30:00.000Z` },
    { id: 'demo-guest-2', demo: true, name: 'Ananya Iyer (demo)', phone: '9800000012', nationality: 'IN', id_doc: { type: 'voter_id', number: 'DEMO-VOTER-0002' }, created_at: `${day(-4)}T08:30:00.000Z` },
  ];
  const no = demoNumbers('DEMORES');
  const book = (n: number, b: { t: 0 | 1; plan: 0 | 1; room?: number; from: number; to: number; adults: number; status: 'checked_in' | 'confirmed' | 'checked_out'; name: string } & Partial<Reservation>): Demo<Reservation> => {
    const { t, plan, room, from, to, adults, status, name, ...rest } = b;
    const [arrival, departure] = [day(from), day(to)];
    const line: RoomLine = {
      id: `demo-resl-${n}`, room_type_id: types[t].id, ...(room === undefined ? {} : { room_id: rooms[room].id }), rate_plan_id: plans[plan].id, adults, children: 0, extra_beds: 0,
      nightly: priceStay(plans[plan], types[t], { adults, children: 0, extraBeds: 0 }, arrival, departure),
      status: status === 'confirmed' ? 'booked' : status,
      ...(status === 'confirmed' ? {} : { checked_in_at: `${arrival}T08:30:00.000Z`, guest_ids: [rest.guest?.guest_id ?? ''] }),
      ...(status === 'checked_out' ? { checked_out_at: `${departure}T05:30:00.000Z` } : {}),
    };
    return { id: `demo-res-${n}`, demo: true, number: no(day(from - 3)), booked_on: day(from - 3), source: 'phone', guest: { name }, arrival, departure, lines: [line], status, guarantee: 'none', created_at: `${day(from - 3)}T06:00:00.000Z`, ...rest };
  };
  const company = base.clients[0];
  const out = book(1, { t: 0, plan: 0, room: 1, from: -4, to: -2, adults: 1, status: 'checked_out', name: guests[1].name, source: 'direct', guest: { name: guests[1].name, phone: guests[1].phone, guest_id: guests[1].id } });
  const inHouse = book(2, { t: 0, plan: 1, room: 3, from: -1, to: 2, adults: 2, status: 'checked_in', name: guests[0].name, guest: { name: guests[0].name, phone: guests[0].phone, guest_id: guests[0].id } });
  const arriving = book(3, { t: 1, plan: 1, room: 8, from: 0, to: 2, adults: 2, status: 'confirmed', name: 'Neha Joshi (demo)', guest: { name: 'Neha Joshi (demo)', phone: '9800000013' } });
  const coming = book(4, { t: 1, plan: 0, from: 6, to: 8, adults: 1, status: 'confirmed', name: 'Vikram Rao (demo)', source: 'company', guarantee: 'company', bill_to: { client_id: company.id!, name: company.name } });

  const post = (res: Reservation, plan: RatePlan, nights: readonly string[]): FolioLine[] => {
    const l = res.lines[0];
    const room = rooms.find((r) => r.id === l.room_id)!;
    return nights.flatMap((night) => nightLines(l, l.nightly.find((x) => x.night === night), night, { roomNo: room.number, typeName: types.find((t) => t.id === l.room_type_id)!.name, plan, sacRoom: SAC, sacFnb: FNB }))
      .map((x, i) => ({ ...x, id: `${res.id}-f${i + 1}` }));
  };
  const folio = (res: Reservation, lines: FolioLine[], extra: Partial<Folio> = {}): Demo<Folio> => ({
    id: `${res.id}-w1`, demo: true, name: folioName(res, 1), reservation_id: res.id, line_id: res.lines[0].id, window: 1, payer: { kind: 'guest', name: res.guest.name }, opened_on: res.arrival, lines, status: 'open', ...extra,
  });
  const charge = (n: number, date: string, kind: 'fnb' | 'laundry', desc: string, amount: number, sac: string, tax: number): FolioLine => ({ id: `demo-res-2-x${n}`, date, kind, desc, qty: 1, rate: amount, amount, sac, room_no: rooms[3].number, tax_rate: tax });

  const outLines = post(out, plans[0], [out.arrival, day(-3)]);
  const bill = demoDoc(base, {
    id: 'demo-hotel-bill-1', number: demoNumbers('DEMOSTAY')(out.departure), day: out.departure, paid: 'full',
    client: { name: out.guest.name, email: '', phone: out.guest.phone, address: '', city: 'Mumbai', zip: '', state_code: '27' },
    items: outLines.map((l) => ({ name: l.desc, description: l.date, hsn: SAC, unit: 'NOS', quantity: 1, rate: l.amount, tax_rate: 5 })),
    notes: `Stay ${out.arrival} to ${out.departure} (demo).`,
    extra: { supply_type: 'B2C', folio_id: 'demo-res-1-w1', reservation_id: out.id, stay: { arrival: out.arrival, departure: out.departure, rooms: [rooms[1].number], nights: 2, adults: 1, children: 0 }, hotel_band: 'low' },
  });
  const folios = [
    folio(out, outLines.map((l) => ({ ...l, src: { ...l.src, invoice_id: bill.invoice.id } })), { status: 'invoiced', invoice_ids: [bill.invoice.id] }),
    folio(inHouse, [...post(inHouse, plans[1], [day(-1)]), charge(1, day(-1), 'fnb', 'Dinner, restaurant (demo)', 1240, FNB, 5), charge(2, today, 'laundry', 'Laundry, 4 pieces (demo)', 320, '999712', 18)]),
  ];
  return { ...docs(bill), tables: { hotel_room_types: types, hotel_rooms: rooms, hotel_rate_plans: plans, hotel_reservations: [out, inHouse, arriving, coming], hotel_folios: folios, hotel_guests: guests } };
}
