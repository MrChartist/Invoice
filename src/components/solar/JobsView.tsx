/**
 * R22-A2 jobs view: the pipeline by stage (count, kWp, billed, subsidy pending), filters (scheme, segment, DISCOM,
 * month, status), the job list with its derived billed / received / due and a "stuck" chip, "New job" and a job's page
 * (`JobForm`). Billed state is derived from live documents with `so.job_id`, never stored.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { localDb } from '../../lib/localDb';
import { formatDate, todayInput } from '../../lib/utils';
import { filterJobs, jobMoney, pipeline, SO_SCHEMES, SO_SEGMENTS, SO_STATUSES, stuckFor, type SoFilter } from '../../lib/solar/so-job';
import { loadSolarJobs } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { SO_STAGES } from '../../lib/solar/so-shared';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import JobForm from './JobForm';
import { In, NoJobs, Pick, type SoViewProps } from './so-ui';
import { kwp, rupees } from '../../lib/solar/so-fmt';

const sm = (c: string) => `${c} ${controls.btnSm}`;
const stageLabel = (s: string) => (s === 'booked' ? soList('statuses', SO_STATUSES, 'won') : soList('stageList', SO_STAGES, s));

export default function JobsView({ notify, startNew }: SoViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<{ id?: string } | null>(startNew ? {} : null);
  const [f, setF] = useState<SoFilter>({});
  const data = useMemo(() => {
    void tick;
    const clients = localDb.clients.getAll();
    return { jobs: loadSolarJobs(), clients, name: new Map(clients.map((c) => [c.id ?? '', c.name])), money: jobMoney(localDb.invoices.getAll()) };
  }, [tick]);
  if (open) return <JobForm key={open.id ?? 'new'} job={data.jobs.find((j) => j.id === open.id)} jobs={data.jobs} clients={data.clients} notify={notify} onDone={() => { setTick((t) => t + 1); setOpen(null); }} />;
  if (!data.jobs.length) return <NoJobs onNew={() => setOpen({})} />;
  const today = todayInput();
  const days = soDefaultsFor(localDb.settings.get().solar_kind).stuck_days;
  const shown = filterJobs(data.jobs, f);
  const pipe = pipeline(shown, data.money);
  const discoms = [...new Set(data.jobs.map((j) => j.discom).filter(Boolean))].sort();
  return (
    <>
      <button type="button" className={`${controls.btnPrimary} ${desk.fit}`} onClick={() => setOpen({})} data-so-new-job>{soT('newJob')}</button>
      <div className={desk.form}>
        <Pick label={soT('scheme')} value={f.scheme ?? ''} ids={SO_SCHEMES} name={(x) => soList('schemes', SO_SCHEMES, x)} blank={soT('all')} onChange={(v) => setF({ ...f, scheme: v || undefined })} />
        <Pick label={soT('segment')} value={f.segment ?? ''} ids={SO_SEGMENTS} name={(x) => soList('segments', SO_SEGMENTS, x)} blank={soT('all')} onChange={(v) => setF({ ...f, segment: v || undefined })} />
        {discoms.length > 1 && <Pick label={soT('discom')} value={f.discom ?? ''} ids={discoms} name={(x) => x} blank={soT('all')} onChange={(v) => setF({ ...f, discom: v || undefined })} />}
        <Pick label={soT('status')} value={f.status ?? ''} ids={SO_STATUSES} name={(x) => soList('statuses', SO_STATUSES, x)} blank={soT('all')} onChange={(v) => setF({ ...f, status: v || undefined })} />
        <In label={soT('month')} type="month" value={f.month ?? ''} onChange={(v) => setF({ ...f, month: v || undefined })} />
      </div>
      {pipe.length > 0 && (
        <div className={surface.tableWrap} data-so-pipeline>
          <table className={surface.table}>
            <caption>{soT('pipeline')}</caption>
            <thead><tr><th>{soT('stage')}</th><th>{soT('jobs')}</th><th>{soT('kwp')}</th><th>{soT('billed')}</th><th>{soT('cfaExp')}</th></tr></thead>
            <tbody>{pipe.map((p) => <tr key={p.stage}><td>{stageLabel(p.stage)}</td><td>{p.count}</td><td>{kwp(p.kwp)}</td><td>{rupees(p.billed)}</td><td>{rupees(p.cfa)}</td></tr>)}</tbody>
          </table>
        </div>
      )}
      {shown.length ? (
        <div className={surface.tableWrap}>
          <table className={surface.table}>
            <thead><tr>{(['date', 'client', 'segment', 'dcKwp', 'status', 'billed', 'due'] as const).map((k) => <th key={k}>{soT(k)}</th>)}<th /></tr></thead>
            <tbody>
              {shown.map((j) => {
                const m = data.money.get(j.id);
                const st = stuckFor(j, today, days);
                return (
                  <tr key={j.id} data-so-job={j.id}>
                    <td data-col="date">{formatDate(j.date)}</td>
                    <td>{data.name.get(j.client_id) ?? j.client_id}<br /><span className={controls.hint}>{j.discom} · {j.consumer_no}</span></td>
                    <td>{soList('segments', SO_SEGMENTS, j.segment)}</td>
                    <td>{kwp(j.dc_kwp)}</td>
                    <td><span className={surface.badge}>{soList('statuses', SO_STATUSES, j.status)}</span>{st && <><br /><span className={controls.hint} data-so-stuck>{soT('stuck', { stage: soList('stageList', SO_STAGES, st.stage), d: st.days })}</span></>}</td>
                    <td>{rupees(m?.billed ?? 0)}</td>
                    <td>{rupees(m?.due ?? 0)}</td>
                    <td><button type="button" className={sm(controls.btnOutline)} onClick={() => setOpen({ id: j.id })}>{soT('open')}</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </>
  );
}
