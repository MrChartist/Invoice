/**
 * R21-C3 / C4 stock register: per tank per day opening dip + receipts − (meter − test) = book; next morning's dip =
 * physical; variation, month / year to date; the MDG band as a hint with its numbers; "Post loss / gain for the month"
 * (one Physical Stock voucher per tank per month, class "Normal loss — evaporation / handling", FU18) and the stock
 * summary's figure for the tank beside it. Licences & due dates (`fuel_settings.licences`, nozzles' W&M stamping, tank
 * calibration; days left, flagged within the alert days — the bell was cut at the C cap, PRD §3 cut 1).
 */
import { useState } from 'react';
import { Plus, Scale, Trash2 } from 'lucide-react';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { fcT } from '../../i18n/areas/fuel-r21c';
import { localDayOf } from '../../lib/dates';
import { getTable } from '../../lib/storage';
import { formatDate } from '../../lib/utils';
import { readLogs } from '../../lib/fuel/fu-dips';
import { dueList, mdgBand, monthClose, registerRows } from '../../lib/fuel/fu-register';
import { fuItems, fuTanks, postedFor, postVariation, stockBook } from '../../lib/fuel/fu-stock-io';
import { readNozzles } from '../../lib/fuel/fu-tank';
import { readFuelSettings, saveFuelSettings } from '../../lib/fuel/fu-settings';
import type { FuelShift, FuLicence } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import { useAsk } from '../ui/ConfirmDialog';
import { EmptyState } from '../ui/EmptyState';
import css from '../services-r10/desk.module.css';
import own from './fuel.module.css';
import { Grid, In, Row, Sel, Sheet } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';
import type { Done } from './FuelDesk';

const KINDS = ['peso', 'wm_du', 'fire', 'calibration', 'dealership', 'other'] as const;
const f = (v: number | null) => (v == null ? '' : fmtL(v));
const signed = (v: number | null) => (v == null ? '' : `${v > 0 ? '+' : ''}${fmtL(v)}`);

export default function StockView({ onDone }: { onDone: Done }) {
  useT();
  const today = localDayOf(new Date());
  const [, setK] = useState(0);
  const tanks = fuTanks();
  const [d, setD] = useState<Record<string, string>>({ tank: tanks[0]?.id ?? '', month: today.slice(0, 7) });
  const [lic, setLic] = useState<Record<string, string> | null>(null);
  const { ask, askNode } = useAsk();
  const s = readFuelSettings();
  const tank = tanks.find((t) => t.id === d.tank);
  const nozzles = readNozzles();
  const end = `${d.month}-31` < today ? `${d.month}-31` : today;
  const rows = tank ? registerRows(tank.id, new Set(nozzles.filter((z) => z.tank_id === tank.id).map((z) => z.id)), readLogs(), getTable<FuelShift>('fuel_shifts'), end).filter((r) => r.day.startsWith(d.month)) : [];
  const close = monthClose(rows, d.month);
  const product = fuItems().find((i) => i.id === tank?.fu?.product_item_id);
  const band = close && mdgBand(product?.fu?.product, close, s.annual_kl);
  const posted = tank && postedFor(tank.id, d.month);
  const dues = dueList(today, { licences: s.licences ?? [], nozzles, tanks });
  const act = (fn: () => string) => { try { onDone(fn()); setK((k) => k + 1); return true; } catch (e) { onDone((e as Error).message, true); return false; } };
  const addLic = () => lic && act(() => { if (!lic.to) throw new Error(fcT('validTo')); saveFuelSettings({ licences: [...(s.licences ?? []), { kind: lic.kind as FuLicence['kind'], ref: lic.ref ?? '', valid_to: lic.to }] }); return fuT('saved'); }) && setLic(null);
  const sum = (k: 'receipts' | 'sales') => rows.reduce((a, r) => a + r[k], 0);
  return (
    <div className={css.desk} data-fuel-stock>
      <Row>
        <Sel d={d} set={setD} k="tank" label={fuT('tank')} opts={tanks.map((t) => [t.id, t.name])} />
        <In d={d} set={setD} k="month" label={fcT('month')} type="month" />
      </Row>
      {!rows.length ? <EmptyState size="sm" icon={Scale} title={fcT('noRows')} /> : (
        <>
          <dl className={css.figures}>
            <div><dt>{fcT('receipts')}</dt><dd>{fmtL(sum('receipts'))}</dd></div>
            <div><dt>{fcT('sales')}</dt><dd>{fmtL(sum('sales'))}</dd></div>
            <div><dt>{fcT('physical')}</dt><dd>{f(close?.physical ?? null) || '-'}</dd></div>
            <div><dt>{fuT('variation')}</dt><dd className={band?.outside ? css.alert : undefined}>{signed(close?.mtd ?? 0)}</dd></div>
          </dl>
          {band && close && (
            <div className={own.tile} data-fu-band>
              <strong className={band.outside ? own.alert : own.good}>{fcT(band.outside ? 'out' : 'in', { v: signed(close.mtd) })}</strong>
              <span>{fcT('band', { r: band.rate, s: fmtL(close.mtdSales), e: fmtL(band.evap), b: fmtL(band.band) })}</span>
            </div>
          )}
          {tank && close && (
            <div className={css.tools}>
              <span className={css.sub} data-fu-engine>{posted ? `${fcT('posted', { n: posted.number })} ` : ''}{fcT('engine', { q: f(stockBook(tank, close.day)) || '-' })}</span><span className={css.gap} />
              <button type="button" className={controls.btnPrimary} onClick={() => act(() => fcT('posted', { n: postVariation(tank, d.month, close.day, close.physical!).number }))} data-fu-post>{fcT('post')}</button>
            </div>
          )}
          <Reg rows={rows} />
        </>
      )}
      <section className={css.group}>
        <div className={css.tools}><h2>{fcT('licH')}</h2><span className={css.gap} /><button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => setLic({ kind: 'peso' })} data-fu-new-licence><Plus size={14} aria-hidden="true" /> {fcT('addLic')}</button></div>
        {dues.length > 0 && (
          <ul className={css.sheet} data-fu-dues>
            {dues.map((x) => {
              const what = x.k === 'lic' ? `${fcT(`lk.${x.kind ?? 'other'}`)} ${x.name}` : fcT(x.k, { n: x.name });
              return (
                <li key={x.k + x.name + x.till} className={css.row}><span className={css.who}><strong>{what}</strong><span className={x.soon ? css.alert : undefined}>{formatDate(x.till)} · {x.left < 0 ? fcT('lapsed', { n: -x.left }) : fcT('left', { n: x.left })}</span></span>
                  {x.i != null && <button type="button" className="btn ghost sm icon" aria-label={`${fuT('del')}: ${what}`} onClick={() => void ask({ title: `${fuT('del')}?`, message: what, confirmLabel: fuT('del'), destructive: true }).then((ok) => ok && act(() => { saveFuelSettings({ licences: (s.licences ?? []).filter((_, j) => j !== x.i) }); return fuT('saved'); }))}><Trash2 size={16} aria-hidden="true" /></button>}</li>
              );
            })}
          </ul>
        )}
      </section>
      {lic && (
        <Sheet title={fcT('addLic')} onClose={() => setLic(null)} save={addLic} label={fuT('save')} hook="data-fu-add-licence">
          <Row><Sel d={lic} set={setLic} k="kind" label={fuT('kind')} opts={KINDS.map((x) => [x, fcT(`lk.${x}`)])} /><In d={lic} set={setLic} k="ref" label={fcT('ref')} /><In d={lic} set={setLic} k="to" label={fcT('validTo')} type="date" /></Row>
        </Sheet>
      )}
      {askNode}
    </div>
  );
}

const Reg = ({ rows }: { rows: ReturnType<typeof registerRows> }) => (
  <Grid data-fu-reg-table="" rowKey="data-fu-reg" keys={rows.map((r) => r.day)}
    head={[fuT('day'), fcT('open'), fcT('receipts'), fcT('sales'), fuT('test'), fcT('book'), fcT('physical'), fuT('variation'), fcT('pct'), fcT('mtd'), fcT('ytd')]}
    rows={rows.map((r) => [formatDate(r.day), f(r.opening), f(r.receipts), f(r.sales), f(r.test), f(r.book), f(r.physical), signed(r.variation), r.pct ?? '', signed(r.mtd), signed(r.ytd)])} />
);
