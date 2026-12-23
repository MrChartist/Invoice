/**
 * R21-D1 credit slips: what each credit customer owes on slips not billed yet, the slips under it. "Add slip" stays
 * open for the next one (slip no. counts up, the price in force fills the amount, the customer's vehicles are one tap);
 * vehicle limits per customer are a warning, with the party credit limit from `credit-limit.ts`. "Bill slips" makes one
 * Bill of Supply per customer (+ a tax invoice for other items) with the vehicle-wise annexure, in one write. Undo =
 * cancel the bills.
 */
import { useState } from 'react';
import { Car, Plus, Trash2 } from 'lucide-react';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { dT } from '../../i18n/areas/fuel-r21d';
import { localDb } from '../../lib/localDb';
import { getTable } from '../../lib/storage';
import type { FuelNozzle, FuelPrice, FuelShift } from '../../types/fuel-r21';
import { stockDb } from '../../lib/inventory';
import { localDayOf } from '../../lib/dates';
import { cn, formatCurrency, formatDate } from '../../lib/utils';
import { creditCheck } from '../../lib/credit-limit';
import { readSlips, removeSlip, saveSlip, unbilledSlips, vehicleWarning } from '../../lib/fuel/fu-slips';
import { nozzleLabel, priceAt } from '../../lib/fuel/fu-line';
import { billSlips } from '../../lib/fuel/fu-recv-io';
import controls from '../../styles/controls.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from './fuel.module.css';
import { In, Row, Sel, Sheet } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';
import type { Done } from './FuelDesk';

type D = Record<string, string>;
/** "1044" → "1045", "A-09" → "A-10"; a slip no. without a number at its end stays empty. */
const nextNo = (no: string) => { const m = /^(.*?)(\d+)$/.exec(no); return m ? m[1] + String(Number(m[2]) + 1).padStart(m[2].length, '0') : ''; };

export default function CreditView({ onDone }: { onDone: Done }) {
  useT();
  const day = localDayOf(new Date());
  const [d, setD] = useState<D | null>(null);
  const [b, setB] = useState<D>({ through: day });
  const [v, setV] = useState<D | null>(null);
  const [, setN] = useState(0);
  const { ask, askNode } = useAsk();
  const clients = localDb.clients.getAll();
  const items = stockDb.items();
  const docs = localDb.invoices.getAll();
  const slips = readSlips();
  const open = unbilledSlips(slips, docs);
  const c = clients.find((x) => x.id === d?.client);
  const act = (fn: () => string | void) => { try { const m = fn(); setN((n) => n + 1); onDone(m || fuT('saved')); return true; } catch (e) { onDone((e as Error).message, true); return false; } };
  const p = d?.item ? priceAt(getTable<FuelPrice>('fuel_prices'), d.item, d.date ?? day, '23:59') : null;
  const amount = d?.amount || (p && d?.litres ? (Number(d.litres) * p.rsp).toFixed(2) : '');
  // QA25 W1: the shift and nozzle of the fill (one of each is picked for you), so the day close leaves these litres to the slip bill.
  const shifts = getTable<FuelShift>('fuel_shifts').filter((x) => x.date === d?.date && x.status !== 'posted').sort((a, z) => a.shift_no - z.shift_no);
  const noz = getTable<FuelNozzle>('fuel_nozzles').filter((z) => z.item_id === d?.item);
  const start = (client = '') => setD({ date: day, client, slip: nextNo(slips.at(-1)?.slip_no ?? ''), item: slips.at(-1)?.item_id ?? '', shift: getTable<FuelShift>('fuel_shifts').find((x) => x.date === day && x.status === 'open')?.id ?? '' });
  const add = () => d && act(() => {
    const s = saveSlip({ slip_no: d.slip ?? '', date: d.date ?? '', client_id: d.client ?? '', vehicle_no: d.vehicle ?? '', driver: d.driver || undefined, item_id: d.item ?? '', litres: Number(d.litres), amount: Number(amount), ...(d.shift ? { shift_id: d.shift } : {}), ...(d.noz ? { nozzle_id: d.noz } : {}) });
    const owed = open.filter((x) => x.client_id === s.client_id).reduce((t, x) => t + x.amount, s.amount);
    setD({ ...d, slip: nextNo(d.slip ?? ''), vehicle: '', driver: '', litres: '', amount: '' });
    return [vehicleWarning(s, c, readSlips()), ...creditCheck({ client: c, draft: { total: owed }, invoices: docs, today: day }).warnings].filter(Boolean).join(' ');
  });
  const fleet = clients.find((x) => x.id === v?.id);
  const addVehicle = () => v && fleet && act(() => {
    const no = v.vno?.trim().toUpperCase();
    if (!no) throw new Error(dT('vehicle'));
    localDb.clients.upsert({ ...fleet, fu: { ...fleet.fu, vehicles: [...(fleet.fu?.vehicles ?? []).filter((x) => x.no !== no), { no, ...(Number(v.ll) > 0 ? { limit_l: Number(v.ll) } : {}), ...(Number(v.la) > 0 ? { limit_amount: Number(v.la) } : {}) }] } });
    setV({ id: v.id });
  });
  const parties = [...new Set(open.map((s) => s.client_id))].map((id) => ({ id, name: clients.find((x) => x.id === id)?.name ?? '-', rows: open.filter((s) => s.client_id === id).reverse() })).map((x) => ({ ...x, total: x.rows.reduce((t, s) => t + s.amount, 0) })).sort((a, z) => z.total - a.total);
  const due = unbilledSlips(slips, docs, b.through ?? day);
  const addBtn = <button type="button" className={open.length ? controls.btnOutline : controls.btnPrimary} onClick={() => start()} data-fu-new-slip><Plus size={16} aria-hidden="true" /> {dT('addSlip')}</button>;
  const vehicles = c?.fu?.vehicles ?? [];
  return (
    <div className={css.desk} data-fuel-credit>
      {!open.length ? <EmptyState icon={Car} title={dT('noSlips')} action={addBtn} /> : (
        <>
          <div className={own.tile}>
            <div className={own.foot}>
              <span className={cn(own.grow, css.who)}><span>{dT('unbilled', { n: due.length })}</span><span className={own.big}>{formatCurrency(due.reduce((t, x) => t + x.amount, 0))}</span></span>
              <In d={b} set={setB} k="through" label={dT('through')} type="date" />
              {addBtn}
              <button type="button" className={controls.btnPrimary} disabled={!due.length} onClick={() => act(() => dT('billed', { n: billSlips(b.through ?? day).length }))} data-fu-bill-slips>{dT('bill')}</button>
            </div>
          </div>
          {parties.map((x) => (
            <section key={x.id} className={css.group}>
              <div className={css.docHead}><Avatar name={x.name} size={32} /><span className={css.who}><strong>{x.name}</strong><span>{dT('nSlips', { n: x.rows.length })} · {formatCurrency(x.total)}</span></span><button type="button" className="btn ghost sm icon" onClick={() => setV({ id: x.id })} aria-label={`${dT('limits')}: ${x.name}`} title={dT('limits')}><Car size={18} aria-hidden="true" /></button><button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => start(x.id)} aria-label={`${dT('addSlip')}: ${x.name}`}>{dT('addSlip')}</button></div>
              <ul className={css.sheet}>
                {x.rows.slice(0, 50).map((s) => (
                  <li key={s.id} className={css.row}><span className={css.who}><strong>{s.vehicle_no}</strong><span>{[`${fuT('slip')} ${s.slip_no}`, formatDate(s.date), items.find((i) => i.id === s.item_id)?.name, s.driver].filter(Boolean).join(' · ')}</span></span><span className={css.meta}><strong>{formatCurrency(s.amount)}</strong><span>{fmtL(s.litres)} L</span></span>
                    <button type="button" className="btn ghost sm icon" aria-label={`${fuT('del')}: ${s.slip_no}`} onClick={() => void ask({ title: `${fuT('del')} ${fuT('slip')} ${s.slip_no}?`, message: `${s.vehicle_no} · ${formatCurrency(s.amount)}`, confirmLabel: fuT('del'), destructive: true }).then((ok) => ok && act(() => removeSlip(s.id)))}><Trash2 size={16} aria-hidden="true" /></button></li>
                ))}
              </ul>
            </section>
          ))}
        </>
      )}
      {d && (
        <Sheet title={dT('addSlip')} onClose={() => setD(null)} save={add} label={dT('saveNext')} close={dT('done')} hook="data-fu-add-slip">
          <Row>
            <Sel d={d} set={(x) => setD(x.client !== d.client ? { ...x, vehicle: '' } : x)} k="client" label={dT('customer')} opts={clients.map((x) => [x.id ?? '', x.name])} />
            <In d={d} set={setD} k="vehicle" label={dT('vehicle')} />
          </Row>
          {vehicles.length > 0 && <div className={own.chips}>{vehicles.map((x) => <button key={x.no} type="button" className="chip" aria-pressed={d.vehicle === x.no} onClick={() => setD({ ...d, vehicle: x.no })}>{x.no}</button>)}</div>}
          {c && <button type="button" className={`${controls.btnGhost} ${controls.btnSm} ${desk.fit}`} onClick={() => setV({ id: c.id ?? '' })}>{dT('limits')}</button>}
          <Row>
            <Sel d={d} set={setD} k="item" label={fuT('product')} opts={items.map((i) => [i.id, i.name])} />
            <In d={d} set={setD} k="litres" label={fuT('litres')} type="number" />
            <label className={controls.field}><span className={controls.label}>{dT('amount')}</span><input className={controls.input} type="number" step="any" value={amount} onChange={(e) => setD({ ...d, amount: e.target.value })} data-fu-field="amount" /></label>
            <In d={d} set={setD} k="slip" label={dT('slipNo')} />
            <In d={d} set={setD} k="date" label={dT('day')} type="date" />
            {shifts.length > 1 && <Sel d={d} set={setD} k="shift" label={fuT('shift')} opts={shifts.map((x) => [x.id, String(x.shift_no)])} />}
            {noz.length > 1 && <Sel d={d} set={setD} k="noz" label={fuT('nozzle')} opts={noz.map((z) => [z.id, nozzleLabel(z)])} />}
          </Row>
          <details className={desk.fold}><summary>{dT('driver')}</summary><Row><In d={d} set={setD} k="driver" label={dT('driver')} /></Row></details>
        </Sheet>
      )}
      {v && fleet && (
        <Sheet title={`${dT('limits')} · ${fleet.name}`} onClose={() => setV(null)} save={addVehicle} label={dT('addVehicle')} close={dT('done')} hook="data-fu-add-vehicle">
          {(fleet.fu?.vehicles ?? []).length > 0 && <ul className={cn(css.options, own.pad)}>{(fleet.fu?.vehicles ?? []).map((x) => <li key={x.no} className={css.row}><span className={css.who}><strong>{x.no}</strong><span>{[x.limit_l && dT('perMonth', { v: `${fmtL(x.limit_l)} L` }), x.limit_amount && dT('perMonth', { v: formatCurrency(x.limit_amount) })].filter(Boolean).join(' · ') || dT('noLimit')}</span></span></li>)}</ul>}
          <Row><In d={v} set={setV} k="vno" label={dT('vehicle')} /><In d={v} set={setV} k="ll" label={dT('limitL')} type="number" /><In d={v} set={setV} k="la" label={dT('limitA')} type="number" /></Row>
        </Sheet>
      )}
      {askNode}
    </div>
  );
}
