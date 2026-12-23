/** R5-B3 trips: the lorries out now with what each trip earns so far, the closed ones, and profit by vehicle or month. */
import { useState } from 'react';
import { Download, Plus, Route } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { formatCurrency, formatDate } from '../../lib/utils';
import { daysOut } from '../../lib/transport/lr-desk';
import { rollup, tripPnl } from '../../lib/transport/trip-pnl';
import { OPEN_TRIP_DAYS } from '../../lib/transport/trips';
import { peekTable } from '../../lib/storage';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Chips } from '../ui/Chips';
import { EmptyState } from '../ui/EmptyState';
import { csvDownload } from './shared';
import type { TrProps } from './tr-ui';

const SHOW = ['open', 'closed', 'vehicle', 'month'] as const;
const LABEL = { open: 'open', closed: 'closed', vehicle: 'byVeh', month: 'byMonth' } as const;
const monthName = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

export default function TripsView({ trips, vehicles, lrs, invoices, today, go, act }: TrProps) {
  const [show, setShow] = useState<(typeof SHOW)[number]>('open');
  const all = tripPnl({ trips, vehicles, lrs, invoices, purchases: peekTable('purchases') });
  const rows = all.filter((r) => r.trip.status === show).sort((a, b) => (show === 'open' ? a.trip.start_date.localeCompare(b.trip.start_date) : b.trip.start_date.localeCompare(a.trip.start_date)));
  const roll = show === 'vehicle' || show === 'month' ? rollup(all, show) : [];
  if (show === 'month') roll.reverse();
  const add = <button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'trip' })} data-trip-new><Plus size={16} aria-hidden="true" /> {twT('tripNew')}</button>;
  if (!trips.length) return <EmptyState icon={Route} title={twT('tripEmpty')} action={add} />;
  const money = (n: number) => <span className={n < 0 ? css.alert : undefined}>{formatCurrency(n)}</span>;
  const csv = () => csvDownload(`trips-${today}.csv`, [[twT('trip'), twT('vehicle'), twT('route'), twT('startDate'), twT('freight'), twT('expenses'), twT('hire'), twT('margin'), twT('kmpl')], ...all.map((r) => [r.trip.number, r.vehicle?.reg_no ?? '', r.trip.route ?? '', r.trip.start_date, r.freight, r.expenses, r.hire, r.margin, r.kmpl ?? ''])]);
  return (
    <>
      <div className={css.tools}>
        <Chips label={twT('trips')} ids={SHOW} name={(x) => tdT(LABEL[x])} value={show} on={setShow} hook="data-trip-show" />
        <span className={css.gap} />
        <button type="button" className={controls.btnGhost} onClick={csv}><Download size={16} aria-hidden="true" /> CSV</button>
        {add}
      </div>
      {show === 'vehicle' || show === 'month' ? (
        <div className={own.card}><table className={own.tbl} data-trip-roll>
          <thead><tr><th>{tdT(LABEL[show])}</th>{(['trips', 'freight', 'expenses', 'hire'] as const).map((k) => <th key={k}>{twT(k)}</th>)}<th>{tdT('profit')}</th></tr></thead>
          <tbody>{roll.map((r) => <tr key={r.key}><td>{show === 'month' ? monthName(r.key) : r.key}</td><td data-label={twT('trips')}>{r.trips}</td><td data-label={twT('freight')}>{formatCurrency(r.freight)}</td><td data-label={twT('expenses')}>{formatCurrency(r.expenses)}</td><td data-label={twT('hire')}>{formatCurrency(r.hire)}</td><td data-label={tdT('profit')}><strong>{money(r.margin)}</strong></td></tr>)}</tbody>
        </table></div>
      ) : (
        <ul className={css.sheet}>
          {!rows.length && <li className={css.none}>{tdT('noneIn')}</li>}
          {rows.slice(0, 300).map(({ trip: t, vehicle, margin }) => {
            const on = lrs.filter((l) => t.lr_ids.includes(l.id) && l.status !== 'cancelled'), done = on.filter((l) => l.pod).length, days = daysOut(t, today);
            return (
              <li key={t.id} className={css.row} data-trip-row={t.number}>
                <button type="button" className={css.open} onClick={() => go('trips', t.id)}>
                  <span className={css.who}>
                    <strong>{t.route || t.number}</strong>
                    <span>{[vehicle?.reg_no, t.driver, t.number].filter(Boolean).join(' · ')}</span>
                    <span>{show === 'open' ? <span className={days > OPEN_TRIP_DAYS ? css.alert : undefined}>{days ? tdT('outN', { n: days }) : formatDate(t.start_date)}</span> : formatDate(t.end_date ?? t.start_date)}{on.length > 0 && ` · ${tdT('lrsOn', { n: done, of: on.length })}`}</span>
                  </span>
                  <span className={css.meta}><span>{tdT('profit')}</span><strong>{money(margin)}</strong></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
