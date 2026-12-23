/**
 * A solar job on one page (`&view=jobs&job=`): who and where, its steps as a list to tick off with their dates, the money
 * so far with the one thing to do next (quote, take money, make the bill) and its papers (installation record, handover
 * pack, free service). Finish, cancel and delete sit in the menu; delete is refused while a paper names the job.
 */
import { useNavigate } from 'react-router-dom';
import { Ban, Check, ChevronLeft, Circle, CircleCheck, Ellipsis, FileText, HardHat, MessageCircle, Pencil, RotateCcw, Trash2, Wrench } from 'lucide-react';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { dT } from '../../i18n/areas/solar-desk';
import { whatsappLink } from '../../lib/share';
import { formatDate } from '../../lib/utils';
import { isInstalled, SO_SCHEMES, SO_SEGMENTS, SO_STATUSES, stageOf, stagesFor, stuckFor } from '../../lib/solar/so-job';
import { billsOf, contractOf } from '../../lib/solar/so-desk';
import { milestonesDue, subsidyRow } from '../../lib/solar/so-bill';
import { serialsOf } from '../../lib/solar/so-install';
import { SO_CHECKS } from '../../lib/solar/so-shared';
import { kwp, rupees } from '../../lib/solar/so-fmt';
import { deleteSolarJob, saveSolarJob } from '../../lib/solar/so-save';
import type { SoJobStatus, SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk } from '../ui/ConfirmDialog';
import { Menu } from '../ui/Menu';
import { attempt, stageName } from './so-desk-ui';
import type { SoViewProps } from './so-ui';

export default function JobPage({ job: j, clients, invoices, advances, money, s, today, notify, refresh, go, act }: SoViewProps & { job: SolarJob }) {
  const navigate = useNavigate();
  const { ask, askNode } = useAsk();
  const who = clients.get(j.client_id), name = who?.name ?? j.consumer_no;
  const { next } = stageOf(j), late = stuckFor(j, today, s.stuck_days);
  const c = contractOf(j.id, invoices), bills = billsOf(j.id, invoices), m = money.get(j.id);
  const adv = Math.round(advances.filter((a) => a.so?.job_id === j.id).reduce((t, a) => t + a.amount, 0) * 100) / 100;
  const sub = subsidyRow(j, m?.due ?? 0, s.collect_after_subsidy, today);
  const part = c && !m?.billed ? milestonesDue(j, s.milestones, c.total, adv) : undefined;
  const live = j.status !== 'cancelled' && j.status !== 'closed';
  const billNow = live && !m?.billed && isInstalled(j);
  const step = (st: SoJobStatus) => { if (attempt(notify, () => { saveSolarJob({ ...j, status: st }); return soT('saved'); })) refresh(); };
  const gone = async (del: boolean) => {
    if (!(await ask({ title: del ? soT('hDelAsk') : dT('drop'), message: del ? `${name} · ${j.consumer_no}` : dT('dropQ'), confirmLabel: del ? soT('del') : dT('drop'), destructive: true }))) return;
    if (attempt(notify, () => { if (del) deleteSolarJob(j.id); else saveSolarJob({ ...j, status: 'cancelled' }); return soT(del ? 'deleted' : 'saved'); })) { refresh(); go('jobs'); }
  };
  const panels = serialsOf(j.install, 'module').length;
  return (
    <section className={css.desk} data-so-job-page={j.id}>
      <div className={`${css.tools} ${css.wrap}`}>
        <span className={css.lead}><button type="button" className="btn ghost icon" aria-label={dT('back')} onClick={() => go('jobs')}><ChevronLeft size={18} aria-hidden="true" /></button><Avatar name={name} size={40} /><span className={css.who}><strong>{name}</strong><span>{kwp(j.dc_kwp)} · {live ? soList('segments', SO_SEGMENTS, j.segment) : soList('statuses', SO_STATUSES, j.status)}{who?.phone && ` · ${who.phone}`}</span></span></span>
        <a className="btn ghost icon" href={whatsappLink(who?.phone, '')} target="_blank" rel="noreferrer" aria-label={dT('call')} title={dT('call')}><MessageCircle size={18} aria-hidden="true" /></a>
        <button type="button" className={controls.btnOutline} onClick={() => act({ k: 'form', job: j })} data-so-edit><Pencil size={16} aria-hidden="true" /> {dT('edit')}</button>
        <Menu label={name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={dT('more')} triggerClassName="btn ghost icon" items={[
          live ? { label: dT('finish'), icon: <Check size={16} />, onSelect: () => step('closed') } : { label: dT('reopen'), icon: <RotateCcw size={16} />, onSelect: () => step(j.stages.commissioned ? 'commissioned' : j.stages.installed ? 'installed' : 'won') },
          ...(live ? [{ label: dT('drop'), icon: <Ban size={16} />, onSelect: () => void gone(false) }] : []),
          { label: soT('del'), icon: <Trash2 size={16} />, destructive: true, onSelect: () => void gone(true) },
        ]} />
      </div>
      <dl className={`${css.panel} ${css.facts}`}>
        <div><dt>{soT('address')}</dt><dd>{j.site.address}</dd></div>
        <div><dt>{soT('discom')}</dt><dd>{j.discom} · {j.consumer_no}</dd></div>
        <div><dt>{dT('system')}</dt><dd>{j.modules?.count ? dT('panels', { n: j.modules.count, w: j.modules.wp }) : kwp(j.dc_kwp)}</dd></div>
        <div><dt>{soT('scheme')}</dt><dd>{soList('schemes', SO_SCHEMES, j.scheme)}{j.cfa.expected > 0 && `, ${rupees(j.cfa.expected)}`}</dd></div>
        {j.loan && <div><dt>{soT('lender')}</dt><dd>{dT('loan', { l: j.loan.lender, a: rupees(j.loan.amount) })}</dd></div>}
        {j.notes && <div><dt>{soT('notes')}</dt><dd>{j.notes}</dd></div>}
      </dl>
      <div className={css.pair}>
        <div className={css.group}>
          <h2>{dT('steps')}</h2>
          <ul className={css.sheet} data-so-steps>
            {stagesFor(j).map((x) => {
              const d = j.stages[x], now = x === next && live;
              return (
                <li key={x} className={css.row}>
                  <button type="button" className={css.open} onClick={() => act({ k: 'step', job: j, stage: x })} data-so-stage={x}>
                    {d ? <CircleCheck size={20} className={css.free} aria-hidden="true" /> : <Circle size={20} aria-hidden="true" />}
                    <span className={css.who}><strong>{stageName(x)}</strong>{(d || (now && late)) && <span className={!d ? css.alert : undefined}>{d ? formatDate(d) : dT('waits', { s: stageName(x), d: late!.days })}</span>}</span>
                  </button>
                  {now && <button type="button" className={`${billNow ? controls.btnOutline : controls.btnPrimary} ${controls.btnSm}`} aria-label={`${dT('markDone')}: ${stageName(x)}`} onClick={() => act({ k: 'step', job: j, stage: x })}>{dT('markDone')}</button>}
                </li>
              );
            })}
          </ul>
        </div>
        <div className={css.group}>
          <h2>{dT('v.money')}</h2>
          <section className={css.panel} data-so-job-money>
            <dl className={css.totals}>
              {c && <div><dt>{dT('quoted', { n: c.no })}</dt><dd>{rupees(c.total)}</dd></div>}
              {!!m?.billed && <div><dt>{soT('billed')}</dt><dd>{rupees(m.billed)}</dd></div>}
              <div><dt>{dT(m?.billed ? 'got' : 'advance')}</dt><dd>{rupees(m?.billed ? m.paid : adv)}</dd></div>
              {sub.waiting > 0 && <div><dt>{dT('waitsSub')}</dt><dd>{rupees(sub.waiting)}</dd></div>}
              <div><dt>{dT(m?.billed ? 'owes' : 'nowDue')}</dt><dd>{rupees(m?.billed ? sub.overdue : part?.due ?? 0)}</dd></div>
            </dl>
            <div className={desk.choices}>
              {!m?.billed && live && <button type="button" className={billNow ? controls.btnPrimary : controls.btnOutline} onClick={() => act({ k: 'bill', job: j })} data-so-make-bill>{dT('makeBill')}</button>}
              {live && (!m?.billed || m.due > 0) && <button type="button" className={controls.btnOutline} onClick={() => act({ k: 'pay', job: j })} data-so-receive>{dT('receive')}</button>}
              {!m?.billed && live && <button type="button" className={controls.btnOutline} onClick={() => go('quote', j.id)}>{dT('makeQuote')}</button>}
            </div>
          </section>
          <h2>{dT('papers')}</h2>
          <ul className={css.sheet}>
            {[...(c ? [{ id: c.id, t: dT('quoted', { n: c.no }), a: c.total }] : []), ...bills.map((b) => ({ id: b.id, t: dT('bill', { n: b.invoice_number }), a: b.total }))].map((x) => (
              <li key={x.id} className={css.row}><button type="button" className={css.open} onClick={() => navigate(`/invoice/${x.id}`)}><FileText size={20} aria-hidden="true" /><span className={css.who}><strong>{x.t}</strong></span></button><span className={css.meta}>{rupees(Number(x.a) || 0)}</span></li>
            ))}
            <li className={css.row}><button type="button" className={css.open} onClick={() => go('install', j.id)}><HardHat size={20} aria-hidden="true" /><span className={css.who}><strong>{dT('v.install')}</strong><span>{j.install ? `${dT('serialsOf', { n: panels, c: j.modules?.count ?? panels })} · ${dT('checksOf', { n: SO_CHECKS.filter((k) => j.install?.checks?.[k]).length, c: SO_CHECKS.length })}` : dT('noRec')}</span></span></button></li>
            {j.stages.commissioned && <li className={css.row}><button type="button" className={css.open} onClick={() => go('cmc', j.id)}><Wrench size={20} aria-hidden="true" /><span className={css.who}><strong>{dT('v.cmc')}</strong></span></button></li>}
          </ul>
        </div>
      </div>
      <p className={controls.hint}>{soT('wp')}</p>
      {askNode}
    </section>
  );
}
