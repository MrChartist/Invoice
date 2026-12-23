/**
 * R22-B2 subsidy tracker (`view=subsidy`): what is awaited, late, credited and to collect now, then a row per job with
 * its next step: the e-token, then the credit (a sheet with the day and the amount), then the balance to collect from the
 * customer (collect-after-subsidy setting). A loan job's subsidy goes to the loan account: nothing to collect (SO31).
 * No GST event (SO9, SO10). Verify with your CA.
 */
import { Landmark, MessageCircle, Settings2 } from 'lucide-react';
import { soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { dT } from '../../i18n/areas/solar-desk';
import { whatsappLink } from '../../lib/share';
import { formatDate } from '../../lib/utils';
import { subsidyRow } from '../../lib/solar/so-bill';
import { rupees } from '../../lib/solar/so-fmt';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { stageName } from './so-desk-ui';
import type { SoViewProps } from './so-ui';

export default function SubsidyView({ jobs, clients, money, s, today, go, act }: SoViewProps) {
  const rows = jobs.filter((j) => j.status !== 'cancelled' && j.cfa.expected > 0).map((j) => ({ j, r: subsidyRow(j, money.get(j.id)?.due ?? 0, s.collect_after_subsidy, today), name: clients.get(j.client_id)?.name ?? j.consumer_no }))
    .sort((a, b) => Number(!!b.r.collect) - Number(!!a.r.collect) || Number(b.r.late) - Number(a.r.late) || Number(!!a.r.credited) - Number(!!b.r.credited) || (a.r.expectedBy ?? '9').localeCompare(b.r.expectedBy ?? '9'));
  if (!rows.length) return <EmptyState icon={Landmark} title={dT('noneSub')} text={dT('noneSubText')} />;
  const sum = (f: (x: (typeof rows)[number]) => number) => rupees(rows.reduce((t, x) => t + f(x), 0));
  return (
    <div className={css.desk} data-so-subsidy>
      <dl className={css.figures}>
        <div><dt>{dT('awaited')}</dt><dd>{sum((x) => (x.r.credited ? 0 : x.r.expected))}</dd></div>
        <div><dt>{dT('lateSub')}</dt><dd>{sum((x) => (x.r.late ? x.r.expected : 0))}</dd></div>
        <div><dt>{dT('askNow')}</dt><dd>{sum((x) => x.r.collect?.amount ?? 0)}</dd></div>
        <div><dt>{dT('gotSub')}</dt><dd>{sum((x) => x.r.credited?.amount ?? 0)}</dd></div>
      </dl>
      <div className={css.tools}>
        <span className={`${css.gap} ${css.sub}`}>{s.collect_after_subsidy && dT('collectAfter')}</span>
        <button type="button" className="btn ghost icon" aria-label={dT('settings')} title={dT('settings')} onClick={() => act({ k: 'settings' })}><Settings2 size={18} aria-hidden="true" /></button>
      </div>
      <ul className={css.sheet}>
        {rows.slice(0, 300).map(({ j, r, name }) => {
          const next = !j.stages.token && j.cfa.token_amount === undefined ? 'token' : 'cfa_credited', phone = clients.get(j.client_id)?.phone;
          return (
            <li key={j.id} className={`${css.row} ${css.wrap}`} data-so-subsidy-job={j.id}>
              <button type="button" className={css.open} onClick={() => go('jobs', j.id)}>
                <Avatar name={name} size={32} />
                <span className={css.who}>
                  <strong>{name}</strong>
                  <span>{j.discom} {j.consumer_no}</span>
                  <span className={r.late ? css.alert : undefined}>{r.credited ? dT('creditedOn', { a: rupees(r.credited.amount), d: r.credited.on ? formatDate(r.credited.on) : '-' }) : r.expectedBy ? dT('by', { d: formatDate(r.expectedBy) }) + (r.late ? `: ${soBT('late')}` : '') : dT('noInsp')}</span>
                  {r.waiting > 0 && <span>{soBT('waiting')}: {rupees(r.waiting)}</span>}
                  {r.collect && <span className={css.alert} data-so-collect>{dT('collectNow', { a: rupees(r.collect.amount) })}</span>}
                  {r.loan && <span>{soBT('loan', { l: j.loan?.lender ?? '-' })}</span>}
                  {r.mismatch !== undefined && !r.credited && <span className={css.alert} data-so-mismatch>{soBT('mismatch', { a: rupees(r.mismatch) })}</span>}
                </span>
              </button>
              <span className={css.meta}><strong>{rupees(r.expected)}</strong><span>{soT('cfaExp')}</span></span>
              <span className={css.acts}>
                {r.collect && <a className="btn ghost sm icon" href={whatsappLink(phone, dT('remind', { who: name, a: rupees(r.collect.amount) }))} target="_blank" rel="noreferrer" aria-label={`${dT('sendR')}: ${name}`} title={dT('sendR')}><MessageCircle size={18} aria-hidden="true" /></a>}
                {r.collect ? <button type="button" className={`${controls.btnPrimary} ${controls.btnSm}`} aria-label={`${dT('receive')}: ${name}`} onClick={() => act({ k: 'pay', job: j })}>{dT('receive')}</button>
                  : !r.credited && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${stageName(next)}: ${name}`} onClick={() => act({ k: 'step', job: j, stage: next })} data-so-subsidy-next={next}>{stageName(next)}</button>}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
