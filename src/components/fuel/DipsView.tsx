/**
 * R21-C1 / C2 dips & density. Each tank says what is still to do this morning; "Morning readings" takes the dip, the
 * water dip and the density at 15 °C of every tank in one sheet (litres from the chart as you type; water shown and
 * deducted unless the chart is product-only, FU16; a density can also be taken at a nozzle). "Lorry received" checks a
 * tank lorry against the OMC bill (one dip pair and one invoice row per receipt, compartments cut at the C cap;
 * invoice vs observed density ± 3.0 kg/m³, short receipt → a debit-note suggestion, never posted). The checklist lists
 * what is missing, never a block; the density register follows (MDG Annexure 1 columns).
 */
import { useState } from 'react';
import { Boxes, Check, Circle, Plus, Truck } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { fcT } from '../../i18n/areas/fuel-r21c';
import { localDayOf } from '../../lib/dates';
import { getTable } from '../../lib/storage';
import { cn, formatCurrency, formatDate } from '../../lib/utils';
import { dipLitres, morningChecklist, readLogs, saveLog } from '../../lib/fuel/fu-dips';
import { debitFor, densityTol, receiptCheck } from '../../lib/fuel/fu-receipt';
import { fuItems, fuTanks, omcBills } from '../../lib/fuel/fu-stock-io';
import { readNozzles } from '../../lib/fuel/fu-tank';
import { nozzleLabel } from '../../lib/fuel/fu-line';
import { readFuelSettings } from '../../lib/fuel/fu-settings';
import type { FuelShift, FuelTankLog } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import { DayStepper } from '../ui/DayStepper';
import { EmptyState } from '../ui/EmptyState';
import { showTime } from '../ui/pickers/format';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from './fuel.module.css';
import { In, Row, Sel, Sheet } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';
import type { Done } from './FuelDesk';

type C = Record<string, string>;
const n = (s?: string) => (s ? Number(s) : undefined);
const hm = () => new Date().toTimeString().slice(0, 5);

export default function DipsView({ onDone }: { onDone: Done }) {
  useT();
  const navigate = useNavigate();
  const [, setK] = useState(0);
  const today = localDayOf(new Date());
  const [day, setDay] = useState(today);
  const [m, setM] = useState<C | null>(null);
  const [d, setD] = useState<C | null>(null);
  const tanks = fuTanks();
  const items = fuItems();
  const nozzles = readNozzles();
  const logs = readLogs();
  const sub = readFuelSettings().dip_water !== 'show';
  const tol = densityTol(day);
  const name = (id?: string) => items.find((i) => i.id === id)?.name ?? '-';
  if (!tanks.length) return <div data-fuel-dips><EmptyState icon={Boxes} title={fuT('noTanks')} action={<button type="button" className={controls.btnPrimary} onClick={() => navigate('/inventory?tab=fuel&view=tanks')}>{fuT('v.tanks')}</button>} /></div>;

  /** The litres a typed dip comes to ('' while it cannot be read yet). */
  const litres = (id: string, x: C) => {
    const chart = tanks.find((t) => t.id === id)?.fu?.chart ?? [];
    if (!chart.length || !x[`mm:${id}`]) return '';
    try { return `${fmtL(dipLitres(chart, Number(x[`mm:${id}`]), Number(x[`w:${id}`] || 0), sub).litres)} L`; } catch (e) { return (e as Error).message; }
  };
  const saveMorning = () => {
    if (!m) return;
    const left = { ...m };
    let saved = 0;
    try {
      const base = { date: day, ...(m.time ? { time: m.time } : {}) };
      for (const t of tanks) {
        const typed = m[`mm:${t.id}`]?.trim() || m[`s:${t.id}`]?.trim();
        if (typed) { saveLog({ ...base, tank_id: t.id, kind: 'dip', mm: n(m[`mm:${t.id}`]), water_mm: n(m[`w:${t.id}`]), litres: n(m[`s:${t.id}`]) }, t, sub); saved++; delete left[`mm:${t.id}`]; delete left[`w:${t.id}`]; delete left[`s:${t.id}`]; }
        if (m[`d:${t.id}`]?.trim()) { saveLog({ ...base, tank_id: t.id, kind: 'density', density_15: n(m[`d:${t.id}`]) }); saved++; delete left[`d:${t.id}`]; }
      }
      if (m.dens?.trim()) { saveLog({ ...base, kind: 'density', nozzle_id: m.noz, density_15: n(m.dens) }); saved++; }
      if (!saved) throw new Error(fcT('eNone'));
      onDone(fuT('saved'));
      setM(null);
    } catch (e) {
      // What was saved leaves the sheet, so pressing Save again never writes it twice.
      setM(left);
      onDone((e as Error).message, true);
    }
    setK((k) => k + 1);
  };

  const tank = tanks.find((t) => t.id === d?.tank);
  const item = items.find((i) => i.id === tank?.fu?.product_item_id);
  const bills = item ? omcBills(item).slice(0, 20) : [];
  const saveLorry = () => {
    if (!d) return;
    try {
      const r = saveLog({ date: day, ...(d.time ? { time: d.time } : {}), tank_id: d.tank, kind: 'receipt', ...(d.bill ? { purchase_id: d.bill } : {}), before_mm: n(d.before), after_mm: n(d.after), sold_l: n(d.sold), compartments: [{ invoice_l: Number(d.l) || 0, invoice_density: n(d.id), observed_density: n(d.od) }] }, tank, sub);
      const c = receiptCheck(r, tol);
      const bill = bills.find((b) => b.id === r.purchase_id);
      onDone([fuT('saved'), fcT('recv', { i: c.invoice_l, r: c.received_l ?? '-' }), debitFor(c.short_l, bill?.rate ?? 0) ? fcT('short', { l: c.short_l!, a: debitFor(c.short_l, bill!.rate) }) : '', c.flags.length ? fcT('flag', { t: tol }) : ''].filter(Boolean).join(' '), !!c.flags.length);
      setD(null);
    } catch (e) { onDone((e as Error).message, true); }
    setK((k) => k + 1);
  };

  const mine = logs.filter((l) => l.date === day);
  const miss = morningChecklist(day, { tanks, nozzles, logs, shifts: getTable<FuelShift>('fuel_shifts'), itemName: name, label: nozzleLabel });
  const last = (kind: FuelTankLog['kind'], id: string) => mine.filter((l) => l.kind === kind && l.tank_id === id).sort((a, b) => (b.time ?? '').localeCompare(a.time ?? ''))[0];
  const where = (l: FuelTankLog) => tanks.find((t) => t.id === l.tank_id)?.name ?? nozzles.filter((z) => z.id === l.nozzle_id).map((z) => `${fuT('nozzle')} ${nozzleLabel(z)}`)[0] ?? '-';
  const reg = logs.filter((l) => l.kind === 'density' || l.kind === 'receipt').sort((a, b) => `${b.date}${b.time ?? ''}`.localeCompare(`${a.date}${a.time ?? ''}`)).slice(0, 40);
  return (
    <div className={css.desk} data-fuel-dips>
      <div className={css.tools}>
        <DayStepper value={day} onChange={setDay} max={today} label={fuT('day')} /><span className={css.gap} />
        <button type="button" className={controls.btnOutline} onClick={() => setD({ time: hm() })} data-fu-lorry><Truck size={16} aria-hidden="true" /> {fcT('lorry')}</button>
        <button type="button" className={controls.btnPrimary} onClick={() => setM({ time: hm() })} data-fu-morning><Plus size={16} aria-hidden="true" /> {fcT('morning')}</button>
      </div>
      <ul className={css.sheet}>
        {tanks.map((t) => {
          const dip = last('dip', t.id);
          const den = last('density', t.id);
          return (
            <li key={t.id} className={css.row} data-fu-tank-row={t.id}>
              <span className={dip ? own.good : css.sub} aria-hidden="true">{dip ? <Check size={20} /> : <Circle size={20} />}</span>
              <span className={css.who}><strong>{t.name}</strong><span>{name(t.fu?.product_item_id)}</span></span>
              <span className={css.meta}>{dip ? <><strong>{fmtL(dip.litres ?? 0)} L</strong><span>{[dip.mm != null && `${fmtL(dip.mm)} mm`, dip.water_mm && `${fcT('waterS')} ${dip.water_mm} mm`, dip.time && showTime(dip.time)].filter(Boolean).join(' · ')}</span></> : <span>{fuT('noDip')}</span>}{den && <span>{fmtL(den.density_15 ?? 0)} kg/m³</span>}</span>
            </li>
          );
        })}
      </ul>
      {miss.length > 0 ? (
        <section className={css.group}><h2>{fcT('todo')}</h2>
          <ul className={own.plain} data-fu-checklist>{miss.map((x) => <li key={x.k + x.name}>{fcT(`m.${x.k}`, { n: x.name })}</li>)}</ul>
        </section>
      ) : <p className={cn(css.sub, own.good)} data-fu-checklist>{fcT('chkOk')}</p>}
      {reg.length > 0 && (
        <section className={css.group}><h2>{fcT('reg')}</h2>
          <ul className={css.sheet}>
            {reg.flatMap((l) => (l.kind === 'density' ? [{ o: l.density_15 } as { i?: number; o?: number; l?: number }] : (l.compartments ?? []).map((c) => ({ i: c.invoice_density, o: c.observed_density, l: c.invoice_l }))).map((r, j) => {
              const diff = r.i && r.o ? Math.round((r.o - r.i) * 10) / 10 : null;
              const off = diff != null && Math.abs(diff) > tol;
              return (
                <li key={l.id + j} className={css.row} data-fu-flag={off ? '' : undefined}>
                  <span className={css.who}><strong>{r.l ? fcT('gotL', { l: fmtL(r.l) }) : fcT('densH')}</strong><span>{[where(l), name(tanks.find((t) => t.id === l.tank_id)?.fu?.product_item_id ?? nozzles.find((z) => z.id === l.nozzle_id)?.item_id), formatDate(l.date), l.time && showTime(l.time)].filter(Boolean).join(' · ')}</span>{off && <span className={css.alert}>{fcT('offBy', { d: `${diff > 0 ? '+' : ''}${diff}`, t: tol })}</span>}</span>
                  <span className={css.meta}>{r.o && <strong>{r.o} kg/m³</strong>}{r.i && <span>{fcT('invD')} {r.i}</span>}</span>
                </li>
              );
            }))}
          </ul>
        </section>
      )}
      {m && (
        <Sheet title={fcT('morning')} onClose={() => setM(null)} save={saveMorning} label={fuT('save')} hook="data-fu-add-dip">
          <Row><In d={m} set={setM} k="time" label={fcT('time')} type="time" /></Row>
          {tanks.map((t) => (
            <section key={t.id} className={css.group}>
              <div className={own.tileTop}><h2>{t.name}</h2><span className={css.sub} aria-live="polite">{litres(t.id, m) || name(t.fu?.product_item_id)}</span></div>
              <div className={own.three}>
                {t.fu?.chart.length ? <><In d={m} set={setM} k={`mm:${t.id}`} label={fuT('dip')} type="number" /><In d={m} set={setM} k={`w:${t.id}`} label={fcT('waterC')} type="number" /></> : <In d={m} set={setM} k={`s:${t.id}`} label={fcT('stock')} type="number" />}
                <In d={m} set={setM} k={`d:${t.id}`} label={fcT('densC')} type="number" />
              </div>
            </section>
          ))}
          {nozzles.length > 0 && <details className={desk.fold}><summary>{fcT('atNoz')}</summary><Row><Sel d={m} set={setM} k="noz" label={fuT('nozzle')} opts={nozzles.map((z) => [z.id, nozzleLabel(z)])} /><In d={m} set={setM} k="dens" label={fcT('densS')} type="number" /></Row></details>}
        </Sheet>
      )}
      {d && (
        <Sheet title={fcT('lorry')} onClose={() => setD(null)} save={saveLorry} label={fuT('save')} hook="data-fu-add-receipt">
          <Row>
            <Sel d={d} set={setD} k="tank" label={fuT('tank')} opts={tanks.map((t) => [t.id, `${t.name} · ${name(t.fu?.product_item_id)}`])} />
            <In d={d} set={setD} k="time" label={fcT('time')} type="time" />
            {bills.length > 0 && <Sel d={d} set={(x) => { const b = bills.find((y) => y.id === x.bill); setD(b && x.bill !== d.bill && !x.l ? { ...x, l: String(b.litres) } : x); }} k="bill" label={fcT('bill')} opts={bills.map((b) => [b.id, `${b.number} · ${formatDate(b.date)} · ${fmtL(b.litres)} L`])} />}
            <In d={d} set={setD} k="l" label={fcT('invL')} type="number" />
          </Row>
          <section className={css.group}><h2>{fcT('densH')}</h2><Row><In d={d} set={setD} k="id" label={fcT('invD')} type="number" /><In d={d} set={setD} k="od" label={fcT('obsD')} type="number" /></Row>
            {n(d.id) && n(d.od) ? <p className={Math.abs(n(d.od)! - n(d.id)!) > tol ? css.alert : own.good} style={{ margin: 0 }}>{Math.abs(n(d.od)! - n(d.id)!) > tol ? fcT('flag', { t: tol }) : fcT('densOk', { t: tol })}</p> : null}
          </section>
          <section className={css.group}><h2>{fcT('dipsH')}</h2><Row><In d={d} set={setD} k="before" label={fcT('before')} type="number" /><In d={d} set={setD} k="after" label={fcT('after')} type="number" /><In d={d} set={setD} k="sold" label={fcT('sold')} type="number" /></Row></section>
          {bills.length > 0 && d.bill && <p className={controls.hint}>{fcT('billRate', { r: formatCurrency(bills.find((b) => b.id === d.bill)?.rate ?? 0) })}</p>}
        </Sheet>
      )}
    </div>
  );
}
