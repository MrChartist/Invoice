/**
 * R21-A2 tanks and nozzles. Each tank is a card that shows how full it was at its last dip, the room left for a load
 * and the nozzles it feeds. "Add tank" creates an ordinary godown with `Godown.fu` (product, capacity, calibration
 * chart typed or pasted as "mm, litres" rows; CNG cascades have no chart) and marks the product's stock item
 * (`StockItem.fu`). Nozzles: DU no., nozzle no., tank (its product), opening totaliser, W&M stamping due. Deletes go to
 * the recycle bin. (Chart import from a CSV / XLSX file was cut at the R21-A cap, PRD §3 cut 2.)
 */
import { useState } from 'react';
import { Boxes, Plus, Trash2 } from 'lucide-react';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { GODOWNS_TABLE, godownsDb } from '../../lib/godowns';
import { blankStockItem, stockDb } from '../../lib/inventory';
import { getTable, setTable } from '../../lib/storage';
import { localDayOf } from '../../lib/dates';
import { formatDate } from '../../lib/utils';
import { chartIssue, parseChart, readNozzles, removeNozzle, saveNozzle } from '../../lib/fuel/fu-tank';
import { nozzleLabel } from '../../lib/fuel/fu-line';
import type { FuelShift, FuelTankLog, FuProduct } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import { useAsk } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import css from '../services-r10/desk.module.css';
import own from './fuel.module.css';
import { In, Row, Sel, Sheet } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';
import type { Done } from './FuelDesk';

const KINDS: FuProduct[] = ['ms', 'hsd', 'ms_branded', 'hsd_branded', 'cng', 'auto_lpg'];

export default function TanksView({ onDone }: { onDone: Done }) {
  useT();
  const [, setN] = useState(0);
  const [t, setT] = useState<Record<string, string> | null>(null);
  const [z, setZ] = useState<Record<string, string> | null>(null);
  const { ask, askNode } = useAsk();
  const day = localDayOf(new Date());
  const tanks = godownsDb.stored().filter((g) => g.fu);
  const items = stockDb.items();
  const nozzles = readNozzles();
  const dips = getTable<FuelTankLog>('fuel_tank_logs').filter((l) => l.kind === 'dip').sort((a, b) => `${b.date}${b.time ?? ''}`.localeCompare(`${a.date}${a.time ?? ''}`));
  const shifts = getTable<FuelShift>('fuel_shifts').filter((s) => s.status !== 'open').sort((a, b) => `${b.date}${b.shift_no}`.localeCompare(`${a.date}${a.shift_no}`));
  /** The latest closing reading of a nozzle, else the reading it started with. */
  const meter = (id: string, start: number) => shifts.flatMap((s) => s.readings.filter((r) => r.nozzle_id === id && r.closing !== undefined))[0]?.closing ?? start;
  const act = (fn: () => void) => { try { fn(); setN((n) => n + 1); onDone(fuT('saved')); return true; } catch (e) { onDone((e as Error).message, true); return false; } };
  const addTank = () => t && act(() => {
    const kind = (t.kind || 'ms') as FuProduct;
    // No product picked: the stock item named after the kind ("Petrol (MS)"), created when missing.
    const item = items.find((i) => i.id === t.item) ?? items.find((i) => i.name === fuT(`p.${kind}`)) ?? blankStockItem({ name: fuT(`p.${kind}`), unit: kind === 'cng' ? 'KG' : 'LTR' });
    const chart = parseChart(t.chart ?? '');
    const bad = !(Number(t.cap) > 0) ? 'Type the tank capacity.' : chartIssue(chart);
    if (bad) throw new Error(bad);
    const g = godownsDb.save({ name: t.name ?? '' });
    setTable(GODOWNS_TABLE, godownsDb.stored().map((x) => (x.id === g.id ? { ...x, fu: { product_item_id: item.id, capacity_l: Number(t.cap), chart, ...(t.due ? { calibration_due: t.due } : {}) } } : x)));
    stockDb.saveItem({ ...item, fu: { product: kind, unit: kind === 'cng' ? 'KG' : 'L' } });
  }) && setT(null);
  const addNozzle = () => z && act(() => { saveNozzle({ du_no: z.du ?? '', nozzle_no: z.no ?? '', tank_id: z.tank ?? '', totaliser_start: Number(z.tot || 0), ...(z.wm ? { wm_due: z.wm } : {}) }, tanks); }) && setZ(null);
  const due = (d?: string) => d && <span className={d < day ? own.alert : undefined}>{formatDate(d)}</span>;
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setT({ kind: 'ms' })} data-fu-new-tank><Plus size={16} aria-hidden="true" /> {fuT('addTank')}</button>;
  return (
    <div className={css.desk} data-fuel-tanks>
      {!tanks.length ? <EmptyState icon={Boxes} title={fuT('noTanks')} action={add} /> : (
        <>
          <div className={css.tools}><h2 className={css.head}>{fuT('v.tanks')}</h2><span className={css.gap} />{add}</div>
          <ul className={own.people} style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            {tanks.map((g) => {
              const f = g.fu!;
              const item = items.find((i) => i.id === f.product_item_id);
              const u = item?.fu?.unit === 'KG' ? 'kg' : 'L';
              const dip = dips.find((l) => l.tank_id === g.id);
              const full = dip ? Math.min(1, Math.max(0, (dip.litres ?? 0) / f.capacity_l)) : 0;
              const mine = nozzles.filter((x) => x.tank_id === g.id);
              return (
                <li key={g.id} className={own.tile} data-fu-tank={g.name}>
                  <h3>{g.name}</h3>
                  <span>{item?.name ?? '-'}</span>
                  <span className={own.big}>{dip ? fmtL(dip.litres ?? 0) : '-'} <small>{fuT('ofCap', { c: `${fmtL(f.capacity_l)} ${u}` })}</small></span>
                  <div className={own.gauge} data-low={dip && full < 0.2 ? '' : undefined} aria-hidden="true"><span style={{ width: `${full * 100}%` }} /></div>
                  <span>{dip ? fuT('dipAt', { d: formatDate(dip.date), r: `${fmtL(Math.max(0, f.capacity_l - (dip.litres ?? 0)))} ${u}` }) : fuT('noDip')}</span>
                  {f.calibration_due && <span>{fuT('calDue')}: {due(f.calibration_due)}</span>}
                  <ul className={own.lines}>
                    {mine.map((x) => (
                      <li key={x.id}><span><span className={own.no}>{nozzleLabel(x)}</span> · {fuT('meterNow', { m: fmtL(meter(x.id, x.totaliser_start)) })}{x.wm_due && <> · {fuT('wmDue')}: {due(x.wm_due)}</>}</span>
                        <button type="button" className="btn ghost sm icon" aria-label={`${fuT('del')}: ${fuT('nozzle')} ${nozzleLabel(x)}`} onClick={() => void ask({ title: `${fuT('del')} ${fuT('nozzle')} ${nozzleLabel(x)}?`, message: `${g.name} · ${item?.name ?? ''}`, confirmLabel: fuT('del'), destructive: true }).then((ok) => ok && act(() => removeNozzle(x.id)))}><Trash2 size={16} aria-hidden="true" /></button></li>
                    ))}
                    <li><button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} style={{ flex: '0 0 auto' }} onClick={() => setZ({ tank: g.id })} data-fu-new-nozzle={g.id}><Plus size={14} aria-hidden="true" /> {fuT('addNozzle')}</button></li>
                  </ul>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {t && (
        <Sheet title={fuT('addTank')} onClose={() => setT(null)} save={addTank} label={fuT('save')} hook="data-fu-add-tank">
          <Row>
            <In d={t} set={setT} k="name" label={fuT('tankName')} />
            <Sel d={t} set={setT} k="kind" label={fuT('kind')} opts={KINDS.map((k) => [k, fuT(`p.${k}`)])} />
            <In d={t} set={setT} k="cap" label={fuT('capacityL')} type="number" />
            <In d={t} set={setT} k="due" label={fuT('calDue')} type="date" />
            {items.length > 0 && <Sel d={t} set={setT} k="item" label={fuT('linkItem')} opts={items.map((i) => [i.id, i.name])} />}
          </Row>
          <label className={controls.field}><span className={controls.label}>{fuT('chart')}</span><textarea className={controls.textarea} rows={4} value={t.chart ?? ''} onChange={(e) => setT({ ...t, chart: e.target.value })} data-fu-field="chart" /></label>
        </Sheet>
      )}
      {z && (
        <Sheet title={fuT('addNozzle')} onClose={() => setZ(null)} save={addNozzle} label={fuT('save')} hook="data-fu-add-nozzle">
          <Row>
            <Sel d={z} set={setZ} k="tank" label={fuT('tank')} opts={tanks.map((g) => [g.id, g.name])} />
            <In d={z} set={setZ} k="du" label={fuT('du')} />
            <In d={z} set={setZ} k="no" label={fuT('nozzleNo')} />
            <In d={z} set={setZ} k="tot" label={fuT('totaliser')} type="number" />
            <In d={z} set={setZ} k="wm" label={fuT('wmDue')} type="date" />
          </Row>
        </Sheet>
      )}
      {askNode}
    </div>
  );
}
