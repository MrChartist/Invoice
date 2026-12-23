/**
 * R5-B1 book (or change) an LR in a sheet: who sends and who gets the goods (one box: a known name, or a new customer), the
 * places with their State filled from earlier LRs, the goods, the freight and who pays it. Who pays the GST is worked
 * out and shown. Charges, goods details, vehicle and a GST change fold away.
 */
import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { INDIAN_STATES } from '../../lib/india-states';
import { isValidGstin } from '../../lib/gstin';
import { localDb } from '../../lib/localDb';
import { withTablesRollback } from '../../lib/table-txn';
import { formatCurrency } from '../../lib/utils';
import type { GtaRecipientKind } from '../../lib/transport-works-rules';
import { CHARGE_KINDS, derivedLiable, FREIGHT_BASES, freightOf, LR_TABLE, lrProblem, PAYMENT_BASES, payerId, saveLr, type LrInput } from '../../lib/transport/consignment-notes';
import { placesOf } from '../../lib/transport/lr-desk';
import type { ConsignmentNote, GstLiable, LrLine } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Chips } from '../ui/Chips';
import { FormSheet } from '../ui/FormSheet';
import { attempt } from './tr-desk-ui';
import { In, Pick, type TrSheetProps } from './tr-ui';

const KINDS: GtaRecipientKind[] = ['registered', 'factory', 'society', 'cooperative', 'body_corporate', 'partnership', 'casual', 'unregistered'];
const STATES = INDIAN_STATES.map((s) => s.code);
const stateName = (c: string) => INDIAN_STATES.find((s) => s.code === c)?.name ?? c;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const num = (v: string) => (v === '' ? undefined : Number(v));

/** Three short boxes a row (two on a phone). */
const THREE = { gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 9rem), 1fr))' };
type Side = 'from' | 'to';
const ID = { from: 'consignor_id', to: 'consignee_id' } as const;
const NEW = { from: 'new-from', to: 'new-to' };

export default function LrForm({ lr, lrs, vehicles, clients, options, today, close, notify, refresh, go }: TrSheetProps & { lr?: ConsignmentNote }) {
  const home = localDb.settings.activeProfile()?.stateCode ?? '';
  const [f, setF] = useState<LrInput>(() => lr
    ? { ...lr, from: { ...lr.from }, to: { ...lr.to }, recipient_kind: lr.recipient_kind as GtaRecipientKind | undefined, ...(lr.liable_override_reason ? { liable_override: lr.liable } : {}) }
    : { date: today, prefix: 'LR', from: { place: '', state: home }, to: { place: '', state: '' }, consignor_id: '', consignee_id: '', lines: [{ description: '', packages: 1 }], basis: 'fixed', rate: 0, charges: [], payment_basis: 'tbb' });
  const [neu, setNeu] = useState({ from: { name: clients.get(lr?.consignor_id ?? '')?.name ?? '', gstin: '' }, to: { name: clients.get(lr?.consignee_id ?? '')?.name ?? '', gstin: '' } });
  const set = (p: Partial<LrInput>) => setF((x) => ({ ...x, ...p }));
  const places = placesOf(lrs);
  const setPlace = (k: Side, place: string) => setF((x) => ({ ...x, [k]: { place, state: places.get(place.trim()) || x[k].state } }));
  const list = [...clients.values()].filter((c) => c.id && c.name?.trim()).sort((a, b) => a.name.localeCompare(b.name));
  /** One box a side: a name in the list picks that customer, any other name is a new one. */
  const typed = (k: Side, name: string) => {
    const c = list.find((x) => same(x.name, name)), id = c?.id ?? '';
    setNeu({ ...neu, [k]: { ...neu[k], name } });
    setF((x) => ({ ...x, [ID[k]]: id, ...(c && !x[k].place.trim() ? { [k]: { place: c.city?.trim() ?? '', state: c.state_code || x[k].state } } : {}) }));
  };
  const setGstin = (k: Side, v: string) => {
    const next = { ...neu[k], gstin: v.trim().toUpperCase() };
    setNeu({ ...neu, [k]: next });
    if (isValidGstin(next.gstin)) setF((x) => ({ ...x, [k]: { ...x[k], state: next.gstin.slice(0, 2) } }));
  };
  const line = (i: number, p: Partial<LrLine>) => set({ lines: f.lines.map((l, j) => (j === i ? { ...l, ...p } : l)) });
  const charge = (kind: string, v: string) => set({ charges: [...f.charges.filter((c) => c.kind !== kind), ...(v === '' ? [] : [{ kind, amount: Number(v) }])] });
  const idOf = (k: Side) => f[ID[k]] || (neu[k].name.trim() ? NEW[k] : '');
  const ids = { consignor_id: idOf('from'), consignee_id: idOf('to') };
  const input: LrInput = { ...f, ...ids, billing_party_id: f.payment_basis === 'tbb' ? f.billing_party_id || undefined : undefined };
  const parties = [...clients.values(), { id: NEW.from, gstin: neu.from.gstin }, { id: NEW.to, gstin: neu.to.gstin }];
  const payer = parties.find((c) => c.id === payerId(input));
  const plain = !!payer && !payer.gstin?.trim();
  if (!plain) input.recipient_kind = undefined;
  const liable = derivedLiable(input, parties, input.recipient_kind, options);
  const total = freightOf(input).total;
  const save = () => {
    let id = '';
    if (!attempt(notify, () => {
      // Everything is checked first, so a refused LR never leaves a customer behind.
      const problem = lrProblem(input);
      if (problem) throw new Error(problem);
      const saved = withTablesRollback(['clients', LR_TABLE, 'series_counters'], () => {
        const made = { ...ids };
        for (const k of ['from', 'to'] as const) {
          if (ids[ID[k]] !== NEW[k]) continue;
          // The same new name on both sides is one customer.
          made[ID[k]] = k === 'to' && ids.consignor_id === NEW.from && same(neu.from.name, neu.to.name) ? made.consignor_id
            : localDb.clients.upsert({ name: neu[k].name.trim(), gstin: neu[k].gstin || undefined, email: '', address: '', city: f[k].place.trim(), zip: '', state_code: f[k].state });
        }
        return saveLr({ ...input, ...made }, localDb.clients.getAll());
      });
      id = saved.id;
      return twT('lrSaved', { no: saved.number });
    })) return;
    refresh();
    close();
    if (!lr) go('lrs', id);
  };
  const cname = (id: string) => clients.get(id)?.name ?? id;
  const side = (k: Side) => (
    <div className={desk.form} style={THREE}>
      <In label={twT(k === 'from' ? 'consignor' : 'consignee')} value={neu[k].name} onChange={(v) => typed(k, v)} attr={`${k}-party`} list="tr-parties" />
      {!f[ID[k]] && neu[k].name.trim() && <In label={`${tdT('newOne')}: ${tdT('gstinO')}`} value={neu[k].gstin} onChange={(v) => setGstin(k, v)} attr={`${k}-gstin`} />}
      <In label={twT(k === 'from' ? 'fromPlace' : 'toPlace')} value={f[k].place} onChange={(v) => setPlace(k, v)} attr={`${k}-place`} list="tr-places" />
      <Pick label={`${twT(k)}: ${tdT('state')}`} value={f[k].state} ids={STATES} name={stateName} blank="" onChange={(state) => set({ [k]: { ...f[k], state } })} attr={`${k}-state`} />
    </div>
  );
  const at = (s: string, i: number) => (f.lines.length > 1 ? `${s} (${i + 1})` : s);
  return (
    <FormSheet title={lr?.number ?? twT('lrNew')} onClose={close} label={twT('save')} hook="data-lr-save" save={save}>
      <div className={desk.stack} data-lr-form>
        {side('from')}
        {side('to')}
        <datalist id="tr-parties">{list.map((c) => <option key={c.id} value={c.name} />)}</datalist>
        <datalist id="tr-places">{[...places.keys()].map((x) => <option key={x} value={x} />)}</datalist>
        {f.lines.map((l, i) => (
          <div key={i} className={desk.form} style={THREE} data-lr-goods={i}>
            <In label={at(twT('goods'), i)} value={l.description} onChange={(description) => line(i, { description })} attr="goods" />
            <In label={at(twT('packages'), i)} type="number" value={l.packages} onChange={(v) => line(i, { packages: Number(v) || 0 })} attr="packages" />
            <In label={at(twT('chargedKg'), i)} type="number" value={l.charged_weight} onChange={(v) => line(i, { charged_weight: num(v) })} attr="kg" />
            {f.lines.length > 1 && <button type="button" className="btn ghost icon" aria-label={tdT('removeLn', { n: i + 1 })} onClick={() => set({ lines: f.lines.filter((_, j) => j !== i) })}><X size={16} aria-hidden="true" /></button>}
          </div>
        ))}
        <button type="button" className={`${controls.btnGhost} ${controls.btnSm} ${desk.fit}`} onClick={() => set({ lines: [...f.lines, { description: '', packages: 1 }] })}><Plus size={16} aria-hidden="true" /> {twT('addLine')}</button>
        <div className={desk.form} style={THREE}>
          <Pick label={twT('basis')} value={f.basis} ids={FREIGHT_BASES} name={(b) => twT(`basis.${b as 'fixed'}`)} onChange={(b) => set({ basis: b as LrInput['basis'] })} attr="basis" />
          <In label={f.basis === 'fixed' || f.basis === 'per_trip' ? tdT('rateFix') : `${twT('rate')} (₹, ${twT(`basis.${f.basis}`).toLowerCase()})`} type="number" value={f.rate || ''} onChange={(v) => set({ rate: Number(v) || 0 })} attr="rate" />
          <In label={twT('date')} type="date" value={f.date} onChange={(date) => set({ date })} attr="date" />
        </div>
        <div className={css.group}><span className={controls.label}>{tdT('payQ')}</span><Chips label={tdT('payQ')} ids={PAYMENT_BASES} name={(x) => tdT(`p.${x}`)} value={f.payment_basis} on={(payment_basis) => set({ payment_basis })} hook="data-lr-pay" /></div>
        {(f.payment_basis === 'tbb' || plain) && <div className={desk.form}>
          {f.payment_basis === 'tbb' && <Pick label={tdT('billTo')} value={f.billing_party_id ?? ''} ids={list.map((c) => c.id!)} name={cname} blank={tdT('sameAs')} onChange={(v) => set({ billing_party_id: v || undefined })} attr="billing" />}
          {plain && <Pick label={twT('recipientKind')} value={f.recipient_kind ?? 'unregistered'} ids={KINDS} name={(k) => twT(`rk.${k as 'casual'}`)} onChange={(k) => set({ recipient_kind: k as GtaRecipientKind })} attr="kind" />}
        </div>}
        <dl className={`${css.next} ${css.totals}`} style={{ display: 'grid' }}>
          <div><dt>{tdT('gst')}</dt><dd data-lr-liable>{tdT((f.liable_override ?? liable) === 'gta' ? 'gstGta' : 'gstRcm')}</dd></div>
          <div><dt>{twT('freightTotal')}</dt><dd data-lr-total>{formatCurrency(total)}</dd></div>
        </dl>
        <details className={desk.fold} open={f.charges.length > 0}><summary>{tdT('chargesT')}</summary>
          <div className={desk.form}>{CHARGE_KINDS.map((k) => <In key={k} label={twT(`charge.${k}`)} type="number" value={f.charges.find((c) => c.kind === k)?.amount} onChange={(v) => charge(k, v)} attr={`charge-${k}`} />)}</div>
        </details>
        <details className={desk.fold}><summary>{twT('invoiceNos')}, {twT('ewayNos')}, {twT('packing').toLowerCase()}</summary>
          <div className={desk.form}>
            <In label={twT('invoiceNos')} value={f.invoice_nos} onChange={(v) => set({ invoice_nos: v || undefined })} attr="invoices" />
            <In label={twT('ewayNos')} value={f.eway_nos} onChange={(v) => set({ eway_nos: v || undefined })} attr="eway" />
          </div>
          {f.lines.map((l, i) => (
            <div key={i} className={desk.form}>
              <In label={at(twT('packing'), i)} value={l.packing} onChange={(packing) => line(i, { packing })} />
              <In label={at(twT('actualKg'), i)} type="number" value={l.actual_weight} onChange={(v) => line(i, { actual_weight: num(v) })} />
              <In label={at(twT('goodsValue'), i)} type="number" value={l.value} onChange={(v) => line(i, { value: num(v) })} />
            </div>
          ))}
        </details>
        {(!lr || !lr.trip_id) && <details className={desk.fold}><summary>{tdT('vehT')}</summary>
          <div className={desk.form}>
            {vehicles.length > 0 && <Pick label={twT('vehicle')} value={f.vehicle_id ?? ''} ids={vehicles.map((v) => v.id)} name={(id) => vehicles.find((v) => v.id === id)?.reg_no ?? id} blank={twT('typed')} onChange={(id) => set({ vehicle_id: id || undefined, vehicle_no: vehicles.find((v) => v.id === id)?.reg_no })} />}
            {!f.vehicle_id && <In label={twT('vehicleNo')} value={f.vehicle_no} onChange={(vehicle_no) => set({ vehicle_no })} attr="vehicle" />}
            <In label={twT('driver')} value={f.driver} onChange={(v) => set({ driver: v || undefined })} />
            {!lr && <In label={twT('lrPrefix')} value={f.prefix} onChange={(prefix) => set({ prefix })} attr="prefix" />}
          </div>
        </details>}
        <details className={desk.fold} open={!!f.liable_override}><summary>{tdT('gstT')}</summary>
          <div className={desk.form}>
            <Pick label={twT('liable')} value={f.liable_override ?? ''} ids={['recipient', 'gta']} name={(x) => tdT(x === 'gta' ? 'gstGta' : 'gstRcm')} blank={tdT('stay')} onChange={(v) => set({ liable_override: (v || undefined) as GstLiable | undefined })} attr="override" />
            {f.liable_override && <In label={twT('reason')} value={f.liable_override_reason} onChange={(liable_override_reason) => set({ liable_override_reason })} attr="override-reason" />}
          </div>
        </details>
      </div>
    </FormSheet>
  );
}
