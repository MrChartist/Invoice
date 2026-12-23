/**
 * The Transport desk's trip sheets: start or change a trip (or send an LR with a lorry already out), an expense, money
 * for the driver, the hire bill of a hired lorry, closing with the driver's money settled, and a vehicle with its
 * papers. Working papers: verify with your CA.
 */
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { withTablesRollback } from '../../lib/table-txn';
import { formatCurrency, formatDate } from '../../lib/utils';
import { vendorsDb } from '../../lib/vendors';
import { LR_TABLE } from '../../lib/transport/consignment-notes';
import { phaseOfLr } from '../../lib/transport/lr-desk';
import { addTripExpense, closeTrip, giveDriverAdvance, recordLorryHire, saveTrip, TRIP_EXPENSE_KINDS, tripAdvances, tripExpenses, TRIPS_TABLE } from '../../lib/transport/trips';
import { removeVehicle, saveVehicle, VEHICLE_DOC_KINDS, VEHICLES_TABLE } from '../../lib/transport/vehicles';
import type { ConsignmentNote, Trip, Vehicle, VehicleDocKind } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Chips } from '../ui/Chips';
import { useAsk } from '../ui/ConfirmDialog';
import { FormSheet } from '../ui/FormSheet';
import { attempt, METHODS, r2, route } from './tr-desk-ui';
import { In, Pick, type TrSheetProps } from './tr-ui';

type T = TrSheetProps & { trip: Trip };
const opt = (v: string) => (v.trim() === '' ? undefined : Number(v));
const OWN = ['own', 'hired'] as const;
const ownName = (x: (typeof OWN)[number]) => tdT(x === 'own' ? 'ownV' : 'hiredV');

export function TripSheet({ trip, lr, trips, vehicles, lrs, invoices, today, close, notify, refresh, go }: TrSheetProps & { trip?: Trip; lr?: ConsignmentNote }) {
  const out = trips.filter((t) => t.status === 'open');
  const [join, setJoin] = useState('');
  const [reg, setReg] = useState('');
  const [own, setOwn] = useState<(typeof OWN)[number]>('own');
  const last = (id: string) => trips.filter((t) => t.vehicle_id === id).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
  const busy = new Set(out.map((t) => t.vehicle_id));
  const free = vehicles.find((v) => v.id === lr?.vehicle_id) ?? vehicles.find((v) => !busy.has(v.id)) ?? vehicles[0];
  const from = (id: string) => ({ driver: last(id)?.driver ?? '', km: String(last(id)?.end_km ?? '') });
  const [f, setF] = useState(() => trip
    ? { vehicle: trip.vehicle_id, driver: trip.driver ?? '', day: trip.start_date, km: String(trip.start_km ?? ''), route: trip.route ?? '', ids: trip.lr_ids }
    : { vehicle: free?.id ?? '', ...(free ? from(free.id) : { driver: '', km: '' }), ...(lr?.driver ? { driver: lr.driver } : {}), day: today, route: lr ? route(lr) : '', ids: lr ? [lr.id] : ([] as string[]) });
  const list = lrs.filter((l) => l.status !== 'cancelled' && (trip?.lr_ids.includes(l.id) || phaseOfLr(l, invoices) === 'send')).sort((a, b) => a.date.localeCompare(b.date));
  const target = out.find((t) => t.id === join);
  const tick = (l: ConsignmentNote, on: boolean) => setF({ ...f, ids: on ? [...f.ids, l.id] : f.ids.filter((x) => x !== l.id), route: f.route || route(l) });
  const plate = (t: Trip) => `${vehicles.find((v) => v.id === t.vehicle_id)?.reg_no ?? ''} · ${t.route || t.number}`;
  const save = () => {
    let made: Trip | undefined;
    if (!attempt(notify, () => {
      made = target && lr
        ? saveTrip({ ...target, lr_ids: [...target.lr_ids, lr.id] })
        : withTablesRollback([VEHICLES_TABLE, 'cost_centres', TRIPS_TABLE, LR_TABLE, 'series_counters'], () => saveTrip({
          ...trip, vehicle_id: f.vehicle || saveVehicle({ reg_no: reg, own: own === 'own', docs: [] }).id, driver: f.driver, start_date: f.day, start_km: opt(f.km), route: f.route, lr_ids: f.ids,
        }));
      return lr ? tdT('sent', { n: lr.number, t: made.number }) : twT('tripSaved', { no: made.number });
    })) return;
    refresh();
    close();
    if (!trip && !lr) go('trips', made!.id);
  };
  return (
    <FormSheet title={lr ? tdT('sendT', { n: lr.number }) : trip ? tdT('edit') : twT('tripNew')} onClose={close} label={lr ? tdT('n.send') : twT('save')} hook="data-trip-save" disabled={!target && !f.vehicle && !reg.trim()} save={save}>
      {lr && <p className={css.sub}>{route(lr)}</p>}
      {lr && out.length > 0 && <Pick label={tdT('addTo')} value={join} ids={out.map((t) => t.id)} name={(id) => plate(out.find((t) => t.id === id)!)} blank={tdT('newTrip')} onChange={setJoin} attr="join" />}
      {!target && <>
        {!vehicles.length && <p className={css.sub}>{tdT('noVeh')}</p>}
        <div className={desk.form}>
          {vehicles.length > 0 && <Pick label={twT('vehicle')} value={f.vehicle} ids={vehicles.map((v) => v.id)} name={(id) => vehicles.find((v) => v.id === id)?.reg_no ?? id} blank={twT('vehicleNew')} onChange={(vehicle) => setF({ ...f, vehicle, ...(vehicle && !trip ? from(vehicle) : {}) })} attr="vehicle" />}
          {!f.vehicle && <In label={tdT('regNew')} value={reg} onChange={setReg} attr="reg" />}
          <In label={twT('driver')} value={f.driver} onChange={(driver) => setF({ ...f, driver })} attr="driver" />
          <In label={twT('startDate')} type="date" value={f.day} onChange={(day) => setF({ ...f, day })} />
          <In label={twT('startKm')} type="number" value={f.km} onChange={(km) => setF({ ...f, km })} attr="start-km" />
          <In label={twT('route')} value={f.route} onChange={(r) => setF({ ...f, route: r })} attr="route" />
        </div>
        {!f.vehicle && <Chips label={twT('vehicle')} ids={OWN} name={ownName} value={own} on={setOwn} />}
        {list.length > 0 ? <fieldset className={desk.checks} style={{ display: 'grid' }}><legend className={controls.label}>{twT('lrsCarried')}</legend>
          {list.map((l) => <label key={l.id} className={controls.check} style={{ maxWidth: 'none' }}><input type="checkbox" checked={f.ids.includes(l.id)} disabled={!!l.pod} onChange={(e) => tick(l, e.target.checked)} data-trip-pick={l.number} /> <span className={css.who}><strong>{route(l)}</strong><span>{l.number}, {formatDate(l.date)}</span></span></label>)}
        </fieldset> : <p className={css.sub}>{tdT('noFree')}</p>}
      </>}
    </FormSheet>
  );
}

export function ExpenseSheet({ trip, today, close, notify, refresh }: T) {
  const [f, setF] = useState({ kind: 'Diesel' as (typeof TRIP_EXPENSE_KINDS)[number], day: today, amount: '', litres: '', method: 'Cash', note: '' });
  const save = () => { if (attempt(notify, () => { addTripExpense(trip.id, { date: f.day, kind: f.kind, amount: Number(f.amount), litres: f.kind === 'Diesel' ? opt(f.litres) : undefined, method: f.method, note: f.note.trim() || undefined }); return twT('expenseAdded'); })) { refresh(); close(); } };
  return (
    <FormSheet title={tdT('addExp')} onClose={close} label={twT('save')} hook="data-trip-exp-save" disabled={!(Number(f.amount) > 0)} save={save}>
      <Chips label={twT('kind')} ids={TRIP_EXPENSE_KINDS} name={(k) => tdT(`k.${k}`)} value={f.kind} on={(kind) => setF({ ...f, kind })} hook="data-exp-kind" />
      <div className={desk.form}>
        <In label={twT('amount')} type="number" value={f.amount} onChange={(amount) => setF({ ...f, amount })} attr="exp-amount" />
        {f.kind === 'Diesel' && <In label={twT('litres')} type="number" value={f.litres} onChange={(litres) => setF({ ...f, litres })} attr="exp-litres" />}
        <In label={tdT('on')} type="date" value={f.day} onChange={(day) => setF({ ...f, day })} />
        <In label={twT('note')} value={f.note} onChange={(note) => setF({ ...f, note })} />
      </div>
      <Chips label={tdT('by')} ids={METHODS} value={f.method} on={(method) => setF({ ...f, method })} />
    </FormSheet>
  );
}

export function AdvanceSheet({ trip, today, close, notify, refresh }: T) {
  const [f, setF] = useState({ day: today, amount: '', method: 'Cash' });
  const save = () => { if (attempt(notify, () => { giveDriverAdvance(trip.id, { date: f.day, amount: Number(f.amount), method: f.method }); return twT('advanceGiven'); })) { refresh(); close(); } };
  return (
    <FormSheet title={tdT('giveT', { who: trip.driver || twT('driver') })} onClose={close} label={twT('giveAdvance')} hook="data-trip-adv-save" disabled={!(Number(f.amount) > 0)} save={save}>
      <div className={desk.form}><In label={twT('amount')} type="number" value={f.amount} onChange={(amount) => setF({ ...f, amount })} attr="adv-amount" /><In label={tdT('on')} type="date" value={f.day} onChange={(day) => setF({ ...f, day })} /></div>
      <Chips label={tdT('by')} ids={METHODS} value={f.method} on={(method) => setF({ ...f, method })} />
    </FormSheet>
  );
}

const owners = () => [...vendorsDb.all()].sort((a, b) => a.name.localeCompare(b.name));
/** The lorry's owner: a supplier in the list, or a new one by name (and PAN). */
const ownerId = (id: string, name: string, pan: string) => id || vendorsDb.save({ name, ...(pan.trim() ? { pan: pan.trim().toUpperCase() } : {}) } as Parameters<typeof vendorsDb.save>[0]).id;

export function HireSheet({ trip, vehicles, today, close, notify, refresh }: T) {
  const list = owners();
  const [f, setF] = useState({ owner: vehicles.find((v) => v.id === trip.vehicle_id)?.owner_id ?? '', name: '', pan: '', amount: '', no: '', day: today });
  const save = () => { if (attempt(notify, () => { withTablesRollback(['vendors', 'purchases', TRIPS_TABLE], () => recordLorryHire(trip.id, { date: f.day, vendorId: ownerId(f.owner, f.name, f.pan), amount: Number(f.amount), billNumber: f.no })); return twT('hireSaved'); })) { refresh(); close(); } };
  return (
    <FormSheet title={tdT('addHire')} onClose={close} label={twT('save')} hook="data-trip-hire-save" disabled={!(Number(f.amount) > 0) || (!f.owner && !f.name.trim())} save={save}>
      <div className={desk.form}>
        {list.length > 0 && <Pick label={twT('owner')} value={f.owner} ids={list.map((v) => v.id)} name={(id) => list.find((v) => v.id === id)?.name ?? id} blank={tdT('ownerNew')} onChange={(owner) => setF({ ...f, owner })} attr="owner" />}
        {!f.owner && <><In label={tdT('ownerNew')} value={f.name} onChange={(name) => setF({ ...f, name })} attr="owner-name" /><In label={tdT('pan')} value={f.pan} onChange={(pan) => setF({ ...f, pan })} attr="owner-pan" /></>}
        <In label={twT('amount')} type="number" value={f.amount} onChange={(amount) => setF({ ...f, amount })} attr="hire-amount" />
        <In label={twT('billNo')} value={f.no} onChange={(no) => setF({ ...f, no })} />
        <In label={tdT('on')} type="date" value={f.day} onChange={(day) => setF({ ...f, day })} />
      </div>
    </FormSheet>
  );
}

export function CloseSheet({ trip, lrs, today, close, notify, refresh }: T) {
  const { given } = tripAdvances(trip);
  const spent0 = Math.min(r2(tripExpenses(trip.id).reduce((s, e) => s + e.amount, 0)), given);
  const [f, setF] = useState({ day: today, km: String(trip.end_km ?? ''), spent: String(spent0), back: '' });
  const left = r2(given - (Number(f.spent) || 0) - (Number(f.back) || 0));
  const late = lrs.filter((l) => trip.lr_ids.includes(l.id) && !l.pod && l.status !== 'cancelled').length;
  const save = () => { if (attempt(notify, () => { closeTrip(trip.id, { date: f.day, end_km: opt(f.km), spent: given ? Number(f.spent) || 0 : 0, returned: Number(f.back) || 0 }); return twT('tripClosed'); })) { refresh(); close(); } };
  return (
    <FormSheet title={tdT('closeT', { t: trip.number })} onClose={close} label={twT('closeTrip')} hook="data-trip-close-save" disabled={left < 0} save={save}>
      {late > 0 && <p className={css.alert}>{tdT('notDel', { n: late })}</p>}
      <div className={desk.form}><In label={tdT('on')} type="date" value={f.day} onChange={(day) => setF({ ...f, day })} /><In label={twT('endKm')} type="number" value={f.km} onChange={(km) => setF({ ...f, km })} attr="end-km" /></div>
      {given > 0 && <>
        <div className={desk.form}><In label={twT('spentFromAdvance')} type="number" value={f.spent} onChange={(spent) => setF({ ...f, spent })} attr="spent" /><In label={twT('returned')} type="number" value={f.back} onChange={(back) => setF({ ...f, back })} attr="returned" /></div>
        <dl className={css.totals} style={{ padding: 0 }}><div><dt>{tdT('given')}</dt><dd>{formatCurrency(given)}</dd></div><div><dt>{tdT('leftD')}</dt><dd className={left < 0 ? css.alert : undefined} data-trip-left>{formatCurrency(left)}</dd></div></dl>
      </>}
    </FormSheet>
  );
}

export function VehicleSheet({ vehicle: v, close, notify, refresh }: TrSheetProps & { vehicle?: Vehicle }) {
  const { ask, askNode } = useAsk();
  const list = owners();
  const declOf = (id?: string) => { const o = list.find((x) => x.id === id); return { on: o?.transporter_194c6?.declared_on ?? '', n: String(o?.transporter_194c6?.vehicles_owned ?? ''), pan: o?.transporter_194c6?.pan ?? o?.pan ?? '' }; };
  const [f, setF] = useState({ reg: v?.reg_no ?? '', own: (v && !v.own ? 'hired' : 'own') as (typeof OWN)[number], type: v?.type ?? '', cap: String(v?.capacity_kg ?? ''), min: String(v?.km_per_litre?.min ?? ''), max: String(v?.km_per_litre?.max ?? ''), owner: v?.owner_id ?? '', name: '', ...declOf(v?.owner_id) });
  // The latest paper of each kind is the one to see and change.
  const [docs, setDocs] = useState<Partial<Record<VehicleDocKind, string>>>(() => Object.fromEntries([...(v?.docs ?? [])].sort((a, b) => a.expires_on.localeCompare(b.expires_on)).map((d) => [d.kind, d.expires_on])));
  const set = (k: keyof typeof f) => (x: string) => setF({ ...f, [k]: x });
  const hired = f.own === 'hired';
  const save = () => {
    if (!attempt(notify, () => withTablesRollback([VEHICLES_TABLE, 'cost_centres', 'vendors'], () => {
      const owner = hired && (f.owner || f.name.trim()) ? ownerId(f.owner, f.name, f.pan) : undefined;
      saveVehicle({
        id: v?.id, reg_no: f.reg, own: !hired, type: f.type || undefined, capacity_kg: opt(f.cap), owner_id: owner,
        docs: VEHICLE_DOC_KINDS.flatMap((kind) => (docs[kind] ? [{ ...v?.docs.find((d) => d.kind === kind && d.expires_on === docs[kind]), kind, expires_on: docs[kind]! }] : [])),
        km_per_litre: Number(f.min) > 0 ? { min: Number(f.min), max: Number(f.max) || Number(f.min) } : undefined,
      });
      const row = owner && f.on ? vendorsDb.all().find((x) => x.id === owner) : undefined;
      if (row) vendorsDb.save({ ...row, transporter_194c6: { declared_on: f.on, vehicles_owned: Number(f.n) || 0, pan: f.pan.trim().toUpperCase() } });
      return twT('vehicleSaved');
    }))) return;
    refresh();
    close();
  };
  const drop = async () => {
    if (!v || !(await ask({ title: tdT('removeV'), message: tdT('delQ', { v: v.reg_no }), confirmLabel: twT('remove'), destructive: true }))) return;
    if (attempt(notify, () => removeVehicle(v.id))) { refresh(); close(); }
  };
  return (
    <>
      <FormSheet title={v ? tdT('editV') : twT('vehicleNew')} onClose={close} label={twT('save')} hook="data-veh-save" disabled={!f.reg.trim()} save={save}>
        <Chips label={twT('vehicle')} ids={OWN} name={ownName} value={f.own} on={(own) => setF({ ...f, own })} hook="data-veh-own" />
        <div className={desk.form}>
          <In label={twT('regNo')} value={f.reg} onChange={set('reg')} attr="veh-reg" />
          <In label={twT('vehicleType')} value={f.type} onChange={set('type')} />
          <In label={twT('capacityKg')} type="number" value={f.cap} onChange={set('cap')} />
        </div>
        {hired && <div className={desk.form}>
          {list.length > 0 && <Pick label={twT('owner')} value={f.owner} ids={list.map((x) => x.id)} name={(id) => list.find((x) => x.id === id)?.name ?? id} blank={tdT('ownerNew')} onChange={(owner) => setF({ ...f, owner, ...declOf(owner) })} attr="veh-owner" />}
          {!f.owner && <In label={tdT('ownerNew')} value={f.name} onChange={set('name')} attr="veh-owner-name" />}
          <In label={tdT('pan')} value={f.pan} onChange={set('pan')} />
        </div>}
        <div className={css.group}><span className={controls.label}>{tdT('papersT')}</span>
          <div className={desk.form}>{VEHICLE_DOC_KINDS.map((k) => <In key={k} label={twT(`doc.${k}`)} type="date" value={docs[k]} onChange={(d) => setDocs({ ...docs, [k]: d })} attr={`doc-${k}`} />)}</div></div>
        <details className={desk.fold}><summary>{tdT('milage')}</summary><div className={desk.form}><In label={twT('kmplMin')} type="number" value={f.min} onChange={set('min')} /><In label={twT('kmplMax')} type="number" value={f.max} onChange={set('max')} /></div></details>
        {hired && <details className={desk.fold} open={!!f.on}><summary>{tdT('declT')}</summary><p className={css.sub}>{twT('decl194c6Hint')}</p><div className={desk.form}><In label={twT('decl194c6On')} type="date" value={f.on} onChange={set('on')} attr="decl-on" /><In label={twT('declVehicles')} type="number" value={f.n} onChange={set('n')} attr="decl-n" /></div></details>}
        {v && <button type="button" className={`btn danger ${desk.fit}`} onClick={() => void drop()} data-veh-remove><Trash2 size={16} aria-hidden="true" /> {tdT('removeV')}</button>}
      </FormSheet>
      {askNode}
    </>
  );
}
