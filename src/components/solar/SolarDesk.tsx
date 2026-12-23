/**
 * R22 Solar desk (`/time?tab=solar&view=&job=`, packs `solar` / `kusum`): jobs by where they stand (the first view) and a
 * page per job, the quote, money, subsidy, the installation record and the free service. The sheets every view opens
 * (mark a step done, receive money, make the bill, the job's details, the settings) live here once. The company's data
 * is read once per change. Nothing is read until the tab opens. Working papers: verify with your CA.
 */
import { lazy, Suspense, useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, ClipboardList, HardHat, IndianRupee, Landmark, Plus, Sun, Wrench } from 'lucide-react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { dT } from '../../i18n/areas/solar-desk';
import { localDb } from '../../lib/localDb';
import { loadAdvances } from '../../lib/advances';
import { keepInView } from '../../lib/keep-in-view';
import { todayInput } from '../../lib/utils';
import { jobMoney } from '../../lib/solar/so-job';
import { loadSolarJobs } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { EmptyState } from '../ui/EmptyState';
import CmcView from './CmcView';
import InstallView from './InstallView';
import JobForm from './JobForm';
import JobPage from './JobPage';
import JobsView from './JobsView';
import MoneyView from './MoneyView';
import QuoteView from './QuoteView';
import SubsidyView from './SubsidyView';
import { BillSheet, PaySheet, SettingsSheet, StepSheet } from './sheets';
import type { Notify, SoSheet, SoViewProps } from './so-ui';

const AboutStrip = lazy(() => import('../help/AboutStrip'));
const VIEWS = { jobs: [ClipboardList, JobsView], quote: [Calculator, QuoteView], money: [IndianRupee, MoneyView], subsidy: [Landmark, SubsidyView], install: [HardHat, InstallView], cmc: [Wrench, CmcView] } as const;
type View = keyof typeof VIEWS;

export default function SolarDesk({ view, notify }: { view?: string; notify: Notify }) {
  useT();
  const [params, setParams] = useSearchParams();
  const [tick, setTick] = useState(0);
  const [sheet, act] = useState<SoSheet | null>(null);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const data = useMemo(() => {
    void tick;
    const invoices = localDb.invoices.getAll();
    return { jobs: loadSolarJobs(), clients: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c])), invoices, advances: loadAdvances().filter((a) => a.so?.job_id), money: jobMoney(invoices), s: soDefaultsFor(localDb.settings.get().solar_kind) };
  }, [tick]);
  const v: View = view && view in VIEWS ? (view as View) : 'jobs';
  const go = (k: string, job?: string) => setParams({ tab: 'solar', view: k, ...(job ? { job } : {}) }, { replace: !job });
  const props: SoViewProps = { ...data, today: todayInput(), jobId: params.get('job') ?? '', notify, refresh, go, act };
  const job = v === 'jobs' ? data.jobs.find((j) => j.id === props.jobId) : undefined;
  const Body = VIEWS[v][1];
  const close = () => act(null);
  const over = { ...props, close };
  return (
    <section className={css.desk} data-solar-desk>
      <Suspense fallback={null}><AboutStrip /></Suspense>
      <div className={controls.segment} role="tablist" aria-label={dT('desk')} style={{ justifySelf: 'start', maxWidth: '100%' }}>
        {(Object.keys(VIEWS) as View[]).map((k) => {
          const Icon = VIEWS[k][0];
          return <button key={k} ref={k === v ? keepInView : undefined} type="button" role="tab" aria-selected={k === v} className={k === v ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => go(k)} data-solar-view={k}><Icon size={14} aria-hidden="true" /> {dT(`v.${k}`)}</button>;
        })}
      </div>
      {!data.jobs.length && v !== 'quote'
        ? <EmptyState icon={Sun} tone="orange" title={soT('none')} text={dT('noneText')} action={<button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'form' })} data-so-new-job><Plus size={16} aria-hidden="true" /> {soT('newJob')}</button>} />
        : job ? <JobPage key={job.id} {...props} job={job} /> : <Body key={`${v}${props.jobId}`} {...props} />}
      {v !== 'jobs' && v !== 'install' && <p className={controls.hint}>{soT('wp')}</p>}
      {sheet?.k === 'form' && <JobForm {...over} job={sheet.job} />}
      {sheet?.k === 'step' && <StepSheet {...over} job={sheet.job} stage={sheet.stage} />}
      {sheet?.k === 'pay' && <PaySheet {...over} job={sheet.job} />}
      {sheet?.k === 'bill' && <BillSheet {...over} job={sheet.job} />}
      {sheet?.k === 'settings' && <SettingsSheet {...over} />}
    </section>
  );
}
