/**
 * One LR on a page (`&view=lrs&id=`): where it goes, its four steps with their dates and the next one to do, the
 * goods, the freight with who pays the GST, and its papers. Change, e-way vehicle details and cancel sit in the header.
 */
import { useNavigate } from 'react-router-dom';
import { Ban, ChevronLeft, Circle, CircleCheck, Ellipsis, FileText, MessageCircle, Pencil, Printer, Truck } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { invoiceOpen } from '../../lib/advances';
import { whatsappLink } from '../../lib/share';
import { formatCurrency, formatDate } from '../../lib/utils';
import { freightOf, payerId } from '../../lib/transport/consignment-notes';
import { billOfLr, nextOfLr, phaseOfLr } from '../../lib/transport/lr-desk';
import type { ConsignmentNote } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Menu } from '../ui/Menu';
import { NextButton } from './NextButton';
import { loadOf, lrText, partB, printLr, route } from './tr-desk-ui';
import type { TrProps } from './tr-ui';

export default function LrPage(p: TrProps & { lr: ConsignmentNote }) {
  const { lr, clients, invoices, trips, notify, go, act } = p;
  const navigate = useNavigate();
  const name = (id?: string) => clients.get(id ?? '')?.name ?? '-';
  const phase = phaseOfLr(lr, invoices), next = nextOfLr(lr, invoices), bill = billOfLr(lr, invoices), f = freightOf(lr);
  const trip = trips.find((t) => t.id === lr.trip_id), due = bill ? invoiceOpen(bill) : 0;
  const live = phase !== 'cancelled', pod = lr.pod;
  const steps: [string, string, boolean, (() => void)?][] = [
    [tdT('bookedOn'), formatDate(lr.date), true],
    [trip ? tdT('onTrip', { t: trip.number }) : tdT('send'), trip ? `${formatDate(trip.start_date)}${lr.vehicle_no ? ` · ${lr.vehicle_no}` : ''}` : tdT('notSent'), !!trip || !!pod, trip && (() => go('trips', trip.id))],
    [tdT('gotBy'), pod ? (pod.received_by ? tdT('gotOn', { d: formatDate(pod.delivered_on), who: pod.received_by }) : formatDate(pod.delivered_on)) : '', !!pod, live ? () => act({ k: 'pod', lr }) : undefined],
    [tdT('billed'), bill ? `${bill.invoice_number} · ${due > 0 ? tdT('due', { a: formatCurrency(due) }) : tdT('settled')}` : tdT('notBilled'), !!bill, bill && (() => navigate(`/invoice/${bill.id}`))],
  ];
  const collectNow = live && !bill && lr.payment_basis !== 'tbb' && next !== 'collect';
  return (
    <section className={css.desk} data-lr-page={lr.number}>
      <div className={`${css.tools} ${css.wrap}`}>
        <span className={css.lead}><button type="button" className="btn ghost icon" aria-label={tdT('backTo')} onClick={() => go('lrs')}><ChevronLeft size={18} aria-hidden="true" /></button><span className={css.who}><strong>{route(lr)}</strong><span>{lr.number} · {tdT(phase)}{lr.cancelled_reason && live === false ? ` · ${lr.cancelled_reason}` : ''}</span></span></span>
        <button type="button" className={controls.btnOutline} onClick={() => printLr(lr, p)} data-lr-print><Printer size={16} aria-hidden="true" /> {twT('print')}</button>
        <Menu label={lr.number} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={tdT('more')} triggerClassName="btn ghost icon" items={[
          { label: tdT('whats'), icon: <MessageCircle size={16} />, onSelect: () => window.open(whatsappLink(clients.get(lr.consignee_id)?.phone, lrText(lr, p)), '_blank', 'noopener') },
          ...(live && !lr.bill_id ? [{ label: tdT('editLr'), icon: <Pencil size={16} />, onSelect: () => act({ k: 'lr', lr }) }] : []),
          ...(live ? [{ label: twT('partB'), icon: <Truck size={16} />, onSelect: () => void partB(lr, invoices, notify) }] : []),
          ...(live && !bill ? [{ label: tdT('cancelIt'), icon: <Ban size={16} />, destructive: true, onSelect: () => act({ k: 'cancel', lr }) }] : []),
        ]} />
        <NextButton {...p} lr={lr} />
      </div>
      <dl className={`${css.panel} ${css.facts}`}>
        <div><dt>{twT('consignor')}</dt><dd>{name(lr.consignor_id)}</dd></div>
        <div><dt>{twT('consignee')}</dt><dd>{name(lr.consignee_id)}</dd></div>
        {lr.vehicle_no && <div><dt>{twT('vehicle')}</dt><dd>{[lr.vehicle_no, lr.driver].filter(Boolean).join(' · ')}</dd></div>}
        {lr.invoice_nos && <div><dt>{twT('invoiceNos')}</dt><dd>{lr.invoice_nos}</dd></div>}
        {lr.eway_nos && <div><dt>{twT('ewayNos')}</dt><dd>{lr.eway_nos}</dd></div>}
      </dl>
      <div className={css.pair}>
        <div className={css.group}>
          <h2>{tdT('steps')}</h2>
          <ul className={css.sheet} data-lr-steps>
            {steps.map(([t, sub, done, open]) => {
              const body = <>{done ? <CircleCheck size={20} style={{ color: 'var(--sys-green-ink)' }} aria-hidden="true" /> : <Circle size={20} aria-hidden="true" />}<span className={css.who}><strong>{t}</strong>{sub && <span>{sub}</span>}</span></>;
              return <li key={t} className={css.row}>{open ? <button type="button" className={css.open} onClick={open}>{body}</button> : <span className={css.lead}>{body}</span>}</li>;
            })}
          </ul>
          {pod && !!(pod.shortage_qty || pod.damage_qty) && <p className={css.alert}>{tdT('short', { s: pod.shortage_qty ?? 0, d: pod.damage_qty ?? 0 })}</p>}
          <h2>{tdT('goods')}</h2>
          <ul className={css.sheet}>
            {lr.lines.map((l, i) => <li key={i} className={css.row}><span className={css.who}><strong>{l.description}</strong>{(l.packing || l.value) && <span>{[l.packing, l.value && formatCurrency(l.value)].filter(Boolean).join(' · ')}</span>}</span><span className={css.meta}>{loadOf({ lines: [l] })}</span></li>)}
          </ul>
        </div>
        <div className={css.group}>
          <h2>{twT('freightTotal')}</h2>
          <section className={css.panel} data-lr-money>
            <dl className={css.totals}>
              <div><dt>{twT(`basis.${lr.basis}`)}</dt><dd>{formatCurrency(f.freight)}</dd></div>
              {lr.charges.map((c) => <div key={c.kind}><dt>{twT(`charge.${c.kind as 'other'}`)}</dt><dd>{formatCurrency(c.amount)}</dd></div>)}
              <div><dt>{twT('freightTotal')}</dt><dd>{formatCurrency(f.total)}</dd></div>
            </dl>
            <p className={css.sub}>{tdT(`p.${lr.payment_basis}`)}: {name(payerId(lr))}<br />{tdT('gst')}: {tdT(lr.liable === 'gta' ? 'gstGta' : 'gstRcm')}</p>
            {(collectNow || due > 0) && <div className={desk.choices} style={{ justifyContent: 'start' }}><button type="button" className={controls.btnOutline} onClick={() => act(bill ? { k: 'pay', bill } : { k: 'collect', lr })} data-lr-collect>{tdT(bill ? 'receive' : 'n.collect')}</button></div>}
          </section>
          {bill && <><h2>{tdT('papers')}</h2><ul className={css.sheet}><li className={css.row}><button type="button" className={css.open} onClick={() => navigate(`/invoice/${bill.id}`)}><FileText size={20} aria-hidden="true" /><span className={css.who}><strong>{bill.invoice_number}</strong><span>{formatDate(bill.issue_date)}</span></span></button><span className={css.meta}>{formatCurrency(bill.total)}</span></li></ul></>}
        </div>
      </div>
    </section>
  );
}
