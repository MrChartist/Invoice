/**
 * R22-A2 jobs, the desk's first view: a tile per part of the work (planning, at site, DISCOM, subsidy, finished) with
 * its jobs, kWp and how many are late, then the jobs in it, the longest waiting first, each with its next step to mark
 * done. Find by name, phone or consumer no.; one filter for customer type, scheme, DISCOM or booking month.
 */
import { useState } from 'react';
import { Download, Ellipsis, Plus, Settings2 } from 'lucide-react';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { dT } from '../../i18n/areas/solar-desk';
import { toCsv } from '../../lib/csv';
import { downloadText } from '../../lib/download';
import { SO_SCHEMES, SO_SEGMENTS, stageOf, stuckFor } from '../../lib/solar/so-job';
import { phaseOf, progress, SO_PHASES, type SoPhase } from '../../lib/solar/so-desk';
import { kwp, rupees } from '../../lib/solar/so-fmt';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { Menu } from '../ui/Menu';
import { SelectField } from '../ui/SelectField';
import { stageName } from './so-desk-ui';
import type { SoViewProps } from './so-ui';

const monthLabel = (m: string) => new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
const uniq = (l: string[]) => [...new Set(l.filter(Boolean))].sort();

export default function JobsView({ jobs, clients, money, s, today, go, act }: SoViewProps) {
  const [phase, setPhase] = useState<SoPhase | ''>('');
  const [q, setQ] = useState('');
  const [f, setF] = useState('');
  const name = (j: SolarJob) => clients.get(j.client_id)?.name ?? j.consumer_no;
  const late = new Map(jobs.map((j) => [j.id, stuckFor(j, today, s.stuck_days)]));
  const groups: [string, string, string[], (id: string) => string, (j: SolarJob) => string][] = [
    ['g', dT('kind'), uniq(jobs.map((j) => j.segment)), (x) => soList('segments', SO_SEGMENTS, x), (j) => j.segment],
    ['c', soT('scheme'), uniq(jobs.map((j) => j.scheme)), (x) => soList('schemes', SO_SCHEMES, x), (j) => j.scheme],
    ['d', soT('discom'), uniq(jobs.map((j) => j.discom)), (x) => x, (j) => j.discom],
    ['m', soT('month'), uniq(jobs.map((j) => j.date.slice(0, 7))).reverse(), monthLabel, (j) => j.date.slice(0, 7)],
  ];
  const by = groups.find(([k]) => k === f[0]);
  const hit = jobs.filter((j) => (f === 'x' ? j.status === 'cancelled' : j.status !== 'cancelled' && (!by || by[4](j) === f.slice(1))) && `${name(j)} ${clients.get(j.client_id)?.phone ?? ''} ${j.consumer_no} ${j.portal_app_no ?? ''} ${j.site.address}`.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = hit.filter((j) => !phase || phaseOf(j) === phase).sort((a, b) => (late.get(b.id)?.days ?? -1) - (late.get(a.id)?.days ?? -1) || Number(phaseOf(a) === 'done') - Number(phaseOf(b) === 'done') || b.date.localeCompare(a.date));
  const csv = () => downloadText(`solar-jobs-${today}.csv`, `\uFEFF${toCsv([[soT('client'), soT('consumerNo'), soT('kwp'), soT('stage'), soT('billed'), soT('paid'), soT('due'), soT('cfaExp')], ...shown.map((j) => { const m = money.get(j.id), r = stageOf(j).reached; return [name(j), j.consumer_no, j.dc_kwp, r ? stageName(r) : '', m?.billed ?? 0, m?.paid ?? 0, m?.due ?? 0, j.cfa.expected]; })])}`, 'text/csv');
  return (
    <>
      <div className={`${css.beds} ${css.strip}`}>
        {SO_PHASES.map((p) => {
          const l = hit.filter((j) => phaseOf(j) === p), n = l.filter((j) => late.get(j.id)).length;
          return (
            <button key={p} type="button" className={`${css.bed} ${phase === p ? css.occ : ''}`} aria-pressed={phase === p} onClick={() => setPhase(phase === p ? '' : p)} data-so-phase={p}>
              <b>{dT(p)}</b><span className={own.big}>{l.length}</span>
              <span>{kwp(l.reduce((t, j) => t + j.dc_kwp, 0))}{n > 0 && <> · <span className={css.alert}>{dT('lateN', { n })}</span></>}</span>
            </button>
          );
        })}
      </div>
      <div className={css.tools}>
        <input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={dT('find')} aria-label={dT('find')} onChange={(e) => setQ(e.target.value)} />
        <span style={{ flex: '1 1 8rem', minWidth: 0, maxWidth: '14rem' }}>
          <SelectField className={controls.select} aria-label={dT('filter')} value={f} onChange={(e) => setF(e.target.value)} data-so-filter>
            <option value="">{dT('allJobs')}</option>
            {groups.map(([k, title, ids, label]) => ids.length > 1 && <optgroup key={k} label={title}>{ids.map((x) => <option key={x} value={k + x}>{label(x)}</option>)}</optgroup>)}
            {jobs.some((j) => j.status === 'cancelled') && <option value="x">{dT('cancelled')}</option>}
          </SelectField>
        </span>
        <span className={css.gap} />
        <Menu label={dT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={dT('more')} triggerClassName="btn ghost icon" items={[
          { label: soBT('csv'), icon: <Download size={16} />, disabled: !shown.length, onSelect: csv },
          { label: dT('settings'), icon: <Settings2 size={16} />, onSelect: () => act({ k: 'settings' }) },
        ]} />
        <button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'form' })} data-so-new-job><Plus size={16} aria-hidden="true" /> {soT('newJob')}</button>
      </div>
      {!shown.length ? <p className={css.none}>{q || f ? dT('noMatch') : dT('noneIn')}</p> : (
        <ul className={css.sheet}>
          {shown.slice(0, 300).map((j) => {
            const { next } = stageOf(j), p = progress(j), l = late.get(j.id), due = money.get(j.id)?.due ?? 0;
            return (
              <li key={j.id} className={`${css.row} ${css.wrap}`} data-so-job={j.id}>
                <button type="button" className={css.open} onClick={() => go('jobs', j.id)}>
                  <Avatar name={name(j)} size={32} />
                  <span className={css.who}>
                    <strong>{name(j)}</strong>
                    <span>{kwp(j.dc_kwp)} · {soList('segments', SO_SEGMENTS, j.segment)} · {j.discom} {j.consumer_no}</span>
                    <span className={l ? css.alert : undefined} data-so-stuck={l ? '' : undefined}>{l ? dT('waits', { s: stageName(l.stage), d: l.days }) : next && phaseOf(j) !== 'done' ? dT('next', { s: stageName(next) }) : dT('allDone')}</span>
                  </span>
                </button>
                <span className={css.meta} style={{ width: '7rem' }}>
                  {due > 0 ? <strong>{rupees(due)}</strong> : <span>{dT('step', { n: p.done, of: p.of })}</span>}
                  <span className={own.gauge} style={{ width: '100%' }} aria-hidden="true"><span style={{ width: `${(p.done / p.of) * 100}%` }} /></span>
                </span>
                {next && j.status !== 'closed' && j.status !== 'cancelled' && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${dT('markDone')}: ${stageName(next)}, ${name(j)}`} onClick={() => act({ k: 'step', job: j, stage: next })} data-so-step>{dT('markDone')}</button>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
