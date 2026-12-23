/**
 * R21-A3 fuel prices: the board (price in force now per pump product and how it moved), "New prices" types every
 * product's price from one date and time (with the excise / VAT per litre of the oil company's build-up, for D's
 * Rule 42 working) and "Copy yesterday". History newest first. A sale takes the price in force at its moment
 * (`priceAt`), snapshotted on the bill.
 */
import { useState } from 'react';
import { Fuel, Plus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { stockDb } from '../../lib/inventory';
import { localDayOf, shiftDay } from '../../lib/dates';
import { cn, formatDate } from '../../lib/utils';
import { copyYesterday, readPrices, savePrice } from '../../lib/fuel/fu-price';
import { priceAt } from '../../lib/fuel/fu-line';
import { readFuelSettings } from '../../lib/fuel/fu-settings';
import type { FuelPrice } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import { EmptyState } from '../ui/EmptyState';
import { showTime } from '../ui/pickers/format';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from './fuel.module.css';
import { In, Row, Sheet } from './fu-ui';
import type { Done } from './FuelDesk';

const at = (p: FuelPrice) => `${p.date} ${p.time}`;

export default function PricesView({ onDone }: { onDone: Done }) {
  useT();
  const navigate = useNavigate();
  const day = localDayOf(new Date());
  const time = readFuelSettings().price_time ?? '06:00';
  const [d, setD] = useState<Record<string, string> | null>(null);
  const [, setN] = useState(0);
  const items = stockDb.items().filter((i) => i.fu);
  const rows = [...readPrices()].sort((a, b) => at(b).localeCompare(at(a)));
  const now = new Date().toTimeString().slice(0, 5);
  const act = (fn: () => string) => { try { onDone(fn()); return true; } catch (e) { onDone((e as Error).message, true); return false; } finally { setN((n) => n + 1); } };
  if (!items.length) return <div data-fuel-prices><EmptyState icon={Fuel} title={fuT('noTanks')} action={<button type="button" className={controls.btnPrimary} onClick={() => navigate('/inventory?tab=fuel&view=tanks')}>{fuT('v.tanks')}</button>} /></div>;
  const inForce = (id: string) => priceAt(rows, id, day, now) as FuelPrice | null | undefined;
  const start = () => setD({ date: day, time, ...Object.fromEntries(items.flatMap((i) => { const b = inForce(i.id)?.build; return [[`excise:${i.id}`, b?.excise ? String(b.excise) : ''], [`vat:${i.id}`, b?.vat ? String(b.vat) : '']]; })) });
  const save = () => {
    if (!d) return;
    const typed = items.filter((i) => d[`rsp:${i.id}`]?.trim());
    if (act(() => {
      if (!typed.length || typed.some((i) => !(Number(d[`rsp:${i.id}`]) > 0))) throw new Error(fuT('eRsp'));
      for (const i of typed) {
        const excise = Number(d[`excise:${i.id}`]) || undefined;
        const vat = Number(d[`vat:${i.id}`]) || undefined;
        savePrice({ item_id: i.id, date: d.date ?? '', time: d.time ?? '', rsp: Number(d[`rsp:${i.id}`]), ...(excise || vat ? { build: { excise, vat } } : {}) });
      }
      return fuT('saved');
    })) setD(null);
  };
  return (
    <div className={css.desk} data-fuel-prices>
      <div className={css.tools}>
        <h2 className={css.head}>{fuT('board')}</h2><span className={css.gap} />
        <button type="button" className={controls.btnGhost} onClick={() => act(() => fuT('copied', { n: copyYesterday(items.map((i) => i.id), day, shiftDay(day, -1), time) }))}>{fuT('copy')}</button>
        <button type="button" className={controls.btnPrimary} onClick={start} data-fu-new-price><Plus size={16} aria-hidden="true" /> {fuT('newPrices')}</button>
      </div>
      <ul className={own.tiles}>
        {items.map((i) => {
          const p = inForce(i.id);
          const prev = p && rows.find((r) => r.item_id === i.id && at(r) < at(p));
          const move = p && prev ? Math.round((p.rsp - prev.rsp) * 100) / 100 : 0;
          return (
            <li key={i.id} className={own.tile} data-fu-board>
              <h3>{i.name}</h3>
              <span className={own.big}>{p ? `₹${p.rsp.toFixed(2)}` : '-'} <small>/ {i.fu!.unit === 'KG' ? 'kg' : 'L'}</small></span>
              <span className={p ? undefined : own.alert}>{p ? `${fuT('since', { t: `${formatDate(p.date)}, ${showTime(p.time)}` })}${move ? ` · ${fuT(move > 0 ? 'up' : 'down', { v: Math.abs(move).toFixed(2) })}` : ''}` : fuT('noPriceYet')}</span>
            </li>
          );
        })}
      </ul>
      {rows.length > 0 && (
        <section className={css.group}><h2>{fuT('history')}</h2>
          <ul className={css.sheet}>
            {rows.slice(0, 30).map((p) => <li key={p.id} className={css.row}><span className={css.who}><strong>{items.find((i) => i.id === p.item_id)?.name ?? '-'}</strong><span>{formatDate(p.date)}, {showTime(p.time)}{p.build ? ` · ${[p.build.excise && `${fuT('excise')} ₹${p.build.excise}`, p.build.vat && `${fuT('vat')} ₹${p.build.vat}`].filter(Boolean).join(' · ')}` : ''}</span></span><span className={css.meta}><strong>₹{p.rsp.toFixed(2)}</strong></span></li>)}
          </ul>
        </section>
      )}
      {d && (
        <Sheet title={fuT('newPrices')} onClose={() => setD(null)} save={save} label={fuT('save')} hook="data-fu-add-price">
          <Row><In d={d} set={setD} k="date" label={fuT('date')} type="date" /><In d={d} set={setD} k="time" label={fuT('atTime')} type="time" /></Row>
          <div>
            {items.map((i) => { const p = inForce(i.id); return <div key={i.id} className={own.ask}><span className={css.who}><strong>{i.name}</strong>{p && <span>{fuT('nowAt', { p: `₹${p.rsp.toFixed(2)}` })}</span>}</span><span /><In d={d} set={setD} k={`rsp:${i.id}`} label={fuT('price')} type="number" /></div>; })}
          </div>
          <details className={cn(desk.fold)}><summary>{fuT('build')}</summary>
            {items.map((i) => <div key={i.id} className={own.ask}><span className={css.who}><strong>{i.name}</strong></span><In d={d} set={setD} k={`excise:${i.id}`} label={fuT('excise')} type="number" /><In d={d} set={setD} k={`vat:${i.id}`} label={fuT('vat')} type="number" /></div>)}
          </details>
        </Sheet>
      )}
    </div>
  );
}
