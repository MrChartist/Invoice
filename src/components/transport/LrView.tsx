/**
 * LRs, the desk's first view: a tile per step (to send, on the road, to bill, done) with its count and freight, then
 * the LRs in it, the longest waiting first, each with the one thing to do next. Find by LR no., party or place.
 */
import { useState } from 'react';
import { Download, Ellipsis, Plus, Scale } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { formatCurrency, formatDate } from '../../lib/utils';
import { daysBetween } from '../../lib/day-math';
import { inGtaWindow } from '../../lib/transport-works-rules';
import { effectiveStatus, freightOf } from '../../lib/transport/consignment-notes';
import { fyOf, nextFy } from '../../lib/transport/gta-option';
import { LR_PHASES, phaseOfLr, type LrPhase } from '../../lib/transport/lr-desk';
import type { ConsignmentNote } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Menu } from '../ui/Menu';
import { NextButton } from './NextButton';
import { csvDownload } from './shared';
import { freightSum, loadOf, route } from './tr-desk-ui';
import type { TrProps } from './tr-ui';

export default function LrView(p: TrProps) {
  const { lrs, clients, invoices, trips, options, today, go, act } = p;
  const [phase, setPhase] = useState<LrPhase | ''>('');
  const [q, setQ] = useState('');
  const name = (id: string) => clients.get(id)?.name ?? '-';
  const at = new Map(lrs.map((l) => [l.id, phaseOfLr(l, invoices)]));
  const hit = lrs.filter((l) => `${l.number} ${name(l.consignor_id)} ${name(l.consignee_id)} ${route(l)} ${l.vehicle_no ?? ''} ${l.invoice_nos ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const rank = (l: ConsignmentNote) => ({ bill: 0, send: 0, road: 0, done: 1, cancelled: 2 })[at.get(l.id)!];
  const shown = hit.filter((l) => !phase || at.get(l.id) === phase).sort((a, b) => rank(a) - rank(b) || (rank(a) ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date)) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  const say = (l: ConsignmentNote): [string, boolean] => {
    const s = at.get(l.id);
    if (s === 'send') { const n = daysBetween(l.date, today); return n > 0 ? [tdT('wait', { n }), n > 3] : [`${tdT('bookedOn')} ${formatDate(l.date)}`, false]; }
    if (s === 'road') return [tdT('onTrip', { t: trips.find((t) => t.id === l.trip_id)?.number ?? '-' }) + (l.vehicle_no ? ` · ${l.vehicle_no}` : ''), false];
    if (s === 'cancelled') return [tdT('cancelled'), false];
    return [`${tdT('gotBy')} ${formatDate(l.pod!.delivered_on)}`, false];
  };
  const csv = () => csvDownload(`lrs-${today}.csv`, [[twT('lrNo'), twT('date'), twT('from'), twT('to'), twT('consignor'), twT('consignee'), twT('freight'), twT('status')], ...shown.map((l) => [l.number, l.date, l.from.place, l.to.place, name(l.consignor_id), name(l.consignee_id), freightOf(l).total, twT(`st.${effectiveStatus(l, invoices)}`)])]);
  const next = nextFy(fyOf(today));
  return (
    <>
      {inGtaWindow(today) && !options.some((o) => o.fy === next) && (
        <div className={css.next}><span className={css.who}>{twT('gtaWindow', { fy: next })}</span><button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => act({ k: 'settings' })}>{tdT('settings')}</button></div>
      )}
      <div className={`${css.beds} ${css.strip}`} style={{ gridTemplateColumns: 'repeat(4, minmax(0, 1fr))' }}>
        {LR_PHASES.map((x) => {
          const l = hit.filter((r) => at.get(r.id) === x);
          return (
            <button key={x} type="button" className={`${css.bed} ${phase === x ? css.occ : ''}`} aria-pressed={phase === x} onClick={() => setPhase(phase === x ? '' : x)} data-lr-phase={x}>
              <b>{tdT(x)}</b><span className={own.big}>{l.length}</span><span>{formatCurrency(freightSum(l))}</span>
            </button>
          );
        })}
      </div>
      <div className={css.tools}>
        <input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={tdT('find')} aria-label={tdT('find')} onChange={(e) => setQ(e.target.value)} />
        <span className={css.gap} />
        <Menu label={tdT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={tdT('more')} triggerClassName="btn ghost icon" items={[
          { label: tdT('csv'), icon: <Download size={16} />, disabled: !shown.length, onSelect: csv },
          { label: tdT('settings'), icon: <Scale size={16} />, onSelect: () => act({ k: 'settings' }) },
        ]} />
        <button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'lr' })} data-lr-new><Plus size={16} aria-hidden="true" /> {twT('lrNew')}</button>
      </div>
      {!shown.length ? <p className={css.none}>{tdT(q ? 'noMatch' : 'noneIn')}</p> : (
        <ul className={css.sheet}>
          {shown.slice(0, 300).map((l) => {
            const [text, late] = say(l);
            return (
              <li key={l.id} className={`${css.row} ${css.wrap}`} data-lr-row={l.number} data-lr-at={at.get(l.id)}>
                <button type="button" className={css.open} onClick={() => go('lrs', l.id)}>
                  <span className={css.who}>
                    <strong>{route(l)}</strong>
                    <span>{name(l.consignor_id)} → {name(l.consignee_id)}</span>
                    <span>{l.number} · {loadOf(l)} · <span className={late ? css.alert : undefined}>{text}</span></span>
                  </span>
                </button>
                <span className={css.meta}><strong>{formatCurrency(freightOf(l).total)}</strong><span>{twT(`pay.${l.payment_basis}`)}</span></span>
                <NextButton {...p} lr={l} small />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
