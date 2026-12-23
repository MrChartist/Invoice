/**
 * One trip on a page (`&view=trips&id=`): the LRs on it to mark delivered, what it earns (freight less expenses and
 * lorry hire), the expenses, the driver's money and, for a hired lorry, the hire bill with its TDS. Close it when the
 * LRs are delivered; a closed trip can be opened again.
 */
import { ChevronLeft, Plus } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { sectionText } from '../../lib/ita2025';
import { purchasesDb } from '../../lib/purchases';
import { peekTable } from '../../lib/storage';
import { formatCurrency, formatDate } from '../../lib/utils';
import { tripPnl } from '../../lib/transport/trip-pnl';
import { reopenTrip, tripAdvances, tripExpenses } from '../../lib/transport/trips';
import type { Trip } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { NextButton } from './NextButton';
import { attempt, loadOf, r2, route } from './tr-desk-ui';
import type { TrProps } from './tr-ui';

export default function TripPage(p: TrProps & { trip: Trip }) {
  const { trip, vehicles, lrs, invoices, notify, refresh, go, act } = p;
  const vehicle = vehicles.find((v) => v.id === trip.vehicle_id);
  const on = lrs.filter((l) => trip.lr_ids.includes(l.id));
  const pnl = tripPnl({ trips: [trip], vehicles, lrs, invoices, purchases: peekTable('purchases') })[0];
  const expenses = tripExpenses(trip.id), adv = tripAdvances(trip);
  const hire = trip.hire_bill_id ? purchasesDb.get(trip.hire_bill_id) : undefined;
  const open = trip.status === 'open', all = on.every((l) => l.pod || l.status === 'cancelled');
  const add = (k: 'exp' | 'adv' | 'hire', label: string) => <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => act({ k, trip })} {...{ [`data-trip-${k}`]: '' }}><Plus size={16} aria-hidden="true" /> {label}</button>;
  const kindOf = (c: string) => { const k = c.replace(/^Trip: /, ''); const t = tdT(`k.${k as 'Diesel'}`); return t.startsWith('k.') ? k : t; };
  return (
    <section className={css.desk} data-trip-page={trip.number}>
      <div className={`${css.tools} ${css.wrap}`}>
        <span className={css.lead}><button type="button" className="btn ghost icon" aria-label={tdT('backTo')} onClick={() => go('trips')}><ChevronLeft size={18} aria-hidden="true" /></button><span className={css.who}><strong>{trip.route || trip.number}</strong><span>{trip.number} · {twT(`ts.${trip.status}`)}</span></span></span>
        {open
          ? <><button type="button" className={controls.btnOutline} onClick={() => act({ k: 'trip', trip })} data-trip-edit>{tdT('edit')}</button><button type="button" className={all && on.length ? controls.btnPrimary : controls.btnOutline} onClick={() => act({ k: 'close', trip })} data-trip-close>{twT('closeTrip')}</button></>
          : trip.status === 'closed' && <button type="button" className={controls.btnOutline} onClick={() => { if (attempt(notify, () => { reopenTrip(trip.id); return twT('tripReopened'); })) refresh(); }} data-trip-reopen>{twT('reopen')}</button>}
      </div>
      <dl className={`${css.panel} ${css.facts}`}>
        <div><dt>{twT('vehicle')}</dt><dd>{vehicle?.reg_no ?? '-'}{vehicle && !vehicle.own ? ` (${twT('hired')})` : ''}</dd></div>
        {trip.driver && <div><dt>{twT('driver')}</dt><dd>{trip.driver}</dd></div>}
        <div><dt>{tdT('startD')}</dt><dd>{formatDate(trip.start_date)}</dd></div>
        {trip.end_date && !open && <div><dt>{tdT('closed')}</dt><dd>{formatDate(trip.end_date)}</dd></div>}
        {pnl && pnl.km > 0 && <div><dt>{tdT('kmRun', { k: pnl.km.toLocaleString('en-IN') })}</dt><dd className={pnl.mileageFlag ? css.alert : undefined}>{pnl.kmpl !== null ? tdT('kmL', { n: pnl.kmpl }) : '-'}{pnl.mileageFlag && ` (${twT(`mileage.${pnl.mileageFlag}`)})`}</dd></div>}
      </dl>
      <div className={css.pair}>
        <div className={css.group}>
          <div className={css.tools}><h2>{twT('lrsCarried')}</h2><span className={css.gap} />{open && <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => act({ k: 'trip', trip })} data-trip-lrs><Plus size={16} aria-hidden="true" /> {tdT('addLr')}</button>}</div>
          <ul className={css.sheet}>
            {!on.length && <li className={css.none}>{tdT('noLr')}</li>}
            {on.map((l) => (
              <li key={l.id} className={`${css.row} ${css.wrap}`} data-trip-lr={l.number}>
                <button type="button" className={css.open} onClick={() => go('lrs', l.id)}><span className={css.who}><strong>{route(l)}</strong><span>{l.number} · {loadOf(l)}</span><span>{l.status === 'cancelled' ? tdT('cancelled') : l.pod ? `${tdT('gotBy')} ${formatDate(l.pod.delivered_on)}` : tdT('road')}</span></span></button>
                {!l.pod && <NextButton {...p} lr={l} small />}
              </li>
            ))}
          </ul>
          <div className={css.tools}><h2>{twT('expenses')}</h2><span className={css.gap} />{open && add('exp', tdT('addExp'))}</div>
          <ul className={css.sheet} data-trip-expenses>
            {!expenses.length && <li className={css.none}>{tdT('noExp')}</li>}
            {expenses.map((e) => <li key={e.id} className={css.row}><span className={css.who}><strong>{kindOf(e.category)}</strong><span>{formatDate(e.date)}</span></span><span className={css.meta}><strong>{formatCurrency(e.amount)}</strong></span></li>)}
          </ul>
        </div>
        <div className={css.group}>
          <h2>{tdT('profit')}</h2>
          {pnl && <section className={css.panel}><dl className={css.totals} data-trip-pnl>
            <div><dt>{twT('freight')}</dt><dd>{formatCurrency(pnl.freight)}</dd></div>
            <div><dt>{twT('expenses')}</dt><dd>− {formatCurrency(pnl.expenses)}</dd></div>
            {(pnl.hire > 0 || (vehicle && !vehicle.own)) && <div><dt>{twT('hire')}</dt><dd>− {formatCurrency(pnl.hire)}</dd></div>}
            <div><dt>{tdT('profit')}</dt><dd className={pnl.margin < 0 ? css.alert : undefined}>{formatCurrency(pnl.margin)}</dd></div>
          </dl></section>}
          <div className={css.tools}><h2>{tdT('driverM')}</h2><span className={css.gap} />{open && add('adv', twT('giveAdvance'))}</div>
          <section className={css.panel}><dl className={css.totals} data-trip-driver>
            <div><dt>{tdT('given')}</dt><dd>{formatCurrency(adv.given)}</dd></div>
            {adv.settled > 0 && <div><dt>{twT('spentFromAdvance')}, {twT('returned').toLowerCase()}</dt><dd>− {formatCurrency(adv.settled)}</dd></div>}
            <div><dt>{tdT('leftD')}</dt><dd>{formatCurrency(r2(adv.given - adv.settled))}</dd></div>
          </dl></section>
          {vehicle && !vehicle.own && <>
            <div className={css.tools}><h2>{twT('hire')}</h2><span className={css.gap} />{!hire && add('hire', tdT('addHire'))}</div>
            <ul className={css.sheet} data-trip-hire-bill>
              {hire
                ? <li className={css.row}><span className={css.who}><strong>{hire.vendor_name}</strong><span>{hire.tds_reason === 'T' ? twT('tds194c6Nil') : hire.tds_amount ? `TDS ${sectionText(hire.tds_section, hire.date)}: ${formatCurrency(hire.tds_amount)}` : twT('noTds')}</span></span><span className={css.meta}><strong>{formatCurrency(hire.total)}</strong></span></li>
                : <li className={css.none}>{tdT('noHire')}</li>}
            </ul>
          </>}
        </div>
      </div>
    </section>
  );
}
