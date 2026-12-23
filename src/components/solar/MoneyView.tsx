/**
 * R22-B1 / B3 money (`view=money`): what is installed but not billed, what to collect, what waits for the subsidy and the
 * advances held; then a row per job with the one thing to do: make the bill, or receive money (an advance before the
 * bill, a payment after it). Billed / received / due are derived from the papers, never stored. Verify with your CA.
 */
import { useState } from 'react';
import { Ellipsis, FileText, MessageCircle, Settings2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { dT } from '../../i18n/areas/solar-desk';
import { openAdvancesFor } from '../../lib/advances';
import { localDb } from '../../lib/localDb';
import { whatsappLink } from '../../lib/share';
import { milestonesDue, moneyBuckets, subsidyRow } from '../../lib/solar/so-bill';
import { billsOf, contractOf } from '../../lib/solar/so-desk';
import { isInstalled } from '../../lib/solar/so-job';
import { kwp, rupees } from '../../lib/solar/so-fmt';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { Menu } from '../ui/Menu';
import type { SoViewProps } from './so-ui';

const TABS = ['allJobs', 'bills', 'owing', 'settled'] as const;

export default function MoneyView({ jobs, clients, invoices, advances, money, s, today, go, act }: SoViewProps) {
  const navigate = useNavigate();
  const [tab, setTab] = useState<(typeof TABS)[number]>('allJobs');
  const live = jobs.filter((j) => j.status !== 'cancelled');
  const b = moneyBuckets(live, money, s.collect_after_subsidy, today, s.stuck_days.inspection ?? 30);
  const payments = localDb.payments.getAll();
  const held = [...new Set(live.map((j) => j.client_id))].reduce((t, id) => t + openAdvancesFor(clients.get(id), advances, payments, invoices).reduce((n, a) => n + a.balance.open, 0), 0);
  const rows = live.map((j) => {
    const m = money.get(j.id), c = contractOf(j.id, invoices);
    const adv = advances.filter((a) => a.so?.job_id === j.id).reduce((t, a) => t + a.amount, 0);
    const sub = subsidyRow(j, m?.due ?? 0, s.collect_after_subsidy, today);
    const due = m?.billed ? sub.overdue : c ? milestonesDue(j, s.milestones, c.total, adv).due : 0;
    const kind: (typeof TABS)[number] = !m?.billed ? (isInstalled(j) ? 'bills' : 'allJobs') : m.due > 0.004 ? 'owing' : 'settled';
    return { j, m, c, adv, sub, due, kind, name: clients.get(j.client_id)?.name ?? j.consumer_no };
  }).sort((x, y) => Number(y.kind === 'bills') - Number(x.kind === 'bills') || Number(x.kind === 'settled') - Number(y.kind === 'settled') || y.due - x.due);
  const shown = rows.filter((r) => tab === 'allJobs' || r.kind === tab);
  return (
    <div className={css.desk} data-so-money>
      <dl className={css.figures}>
        <div><dt>{dT('toCollect')}</dt><dd>{rupees(b.unpaid.amount)}</dd></div>
        <div><dt>{dT('waitsSub')}</dt><dd>{rupees(b.subsidy.amount)}</dd></div>
        <div><dt>{dT('advHeld')}</dt><dd>{rupees(held)}</dd></div>
        <div><dt>{dT('toBill')}</dt><dd>{b.unbilled.count}</dd></div>
      </dl>
      <div className={css.tools}>
        <div className={own.chips} style={{ flex: '1 1 0' }} role="group" aria-label={dT('filter')}>{TABS.map((t) => <button key={t} type="button" className="chip" aria-pressed={t === tab} onClick={() => setTab(t)}>{dT(t)} {t === 'allJobs' ? rows.length : rows.filter((r) => r.kind === t).length}</button>)}</div>
        <button type="button" className="btn ghost icon" aria-label={dT('settings')} title={dT('settings')} onClick={() => act({ k: 'settings' })}><Settings2 size={18} aria-hidden="true" /></button>
      </div>
      {!shown.length ? <p className={css.none}>{dT('noneIn')}</p> : (
        <ul className={css.sheet}>
          {shown.slice(0, 300).map(({ j, m, c, adv, sub, due, kind, name }) => (
            <li key={j.id} className={`${css.row} ${css.wrap}`} data-so-money-job={j.id}>
              <button type="button" className={css.open} onClick={() => go('jobs', j.id)}>
                <Avatar name={name} size={32} />
                <span className={css.who}>
                  <strong>{name}</strong>
                  <span>{[kwp(j.dc_kwp), m?.billed ? `${rupees(m.paid)} / ${rupees(m.billed)}` : c ? dT('quoted', { n: c.no }) : dT('noQuote'), !m?.billed && adv > 0 && `${dT('advance')} ${rupees(adv)}`].filter(Boolean).join(' · ')}</span>
                  {sub.waiting > 0 && <span>{dT('waitsSub')}: {rupees(sub.waiting)}</span>}
                  {kind === 'bills' && <span className={css.alert}>{dT('toBill')}</span>}
                </span>
              </button>
              {(due > 0 || kind === 'settled') && <span className={css.meta}>{due > 0 && <strong>{rupees(due)}</strong>}<span>{dT(kind === 'settled' ? 'settled' : m?.billed ? 'owes' : 'nowDue')}</span></span>}
              {kind !== 'settled' && (
                <span className={css.acts}>
                  {kind === 'bills' && <button type="button" className={`${controls.btnPrimary} ${controls.btnSm}`} aria-label={`${dT('makeBill')}: ${name}`} onClick={() => act({ k: 'bill', job: j })} data-so-row-bill>{dT('makeBill')}</button>}
                  <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${dT('receive')}: ${name}`} onClick={() => act({ k: 'pay', job: j })} data-so-row-pay>{dT('receive')}</button>
                  <Menu label={name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${dT('more')}: ${name}`} triggerClassName="btn ghost sm icon" items={[
                    ...(due > 0 ? [{ label: dT('sendR'), icon: <MessageCircle size={16} />, onSelect: () => void window.open(whatsappLink(clients.get(j.client_id)?.phone, dT('dueText', { who: name, a: rupees(due) })), '_blank', 'noopener') }] : []),
                    ...(!m?.billed && kind !== 'bills' ? [{ label: dT('makeBill'), icon: <FileText size={16} />, onSelect: () => act({ k: 'bill', job: j }) }] : []),
                    ...(!m?.billed ? [{ label: dT('makeQuote'), icon: <FileText size={16} />, onSelect: () => go('quote', j.id) }] : billsOf(j.id, invoices).map((i) => ({ label: dT('bill', { n: i.invoice_number }), icon: <FileText size={16} />, onSelect: () => navigate(`/invoice/${i.id}`) }))),
                  ]} />
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
