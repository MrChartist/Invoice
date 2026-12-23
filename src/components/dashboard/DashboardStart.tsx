import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, ChevronDown, Circle } from 'lucide-react';
import { useCan } from '../../hooks/useCan';
import { localDb } from '../../lib/localDb';
import { enabledModules } from '../../lib/shop-mode';
import { homeActionIds, quickActions, tradeJobs } from '../../lib/quick-create';
import { buildChecklist } from '../../lib/checklist';
import { loadSetupProgress, nextStep, readChecklistInputs, saveSetupProgress, showCard, withSkipped, type SetupProgress } from '../../lib/checklist-steps';
import { companiesSupported } from '../../lib/companies';
import { deskIcon } from '../layout/desk-icons';
import { QUICK_ICONS } from '../layout/quick-icons';
import { stepLabel } from '../help/labels';
import { useT, type MessageKey } from '../../i18n';
import { reachT } from '../../i18n/areas/reach';
import { frT } from '../../i18n/areas/first-run';
import controls from '../../styles/controls.module.css';
import styles from './start.module.css';
import { useAsk } from '../ui/ConfirmDialog';

// R6-A4 / A6: the What's-new card (once after an upgrade), the Dashboard tip and Help on "What's new" — all lazy.
const WhatsNewCard = lazy(() => import('./WhatsNewCard'));
const ScreenTip = lazy(() => import('../help/ScreenTip'));
const HelpModal = lazy(() => import('../layout/HelpModal').then((m) => ({ default: m.HelpModal })));

/**
 * Dashboard start (8H, R6-A): the quick-action row (New invoice, ₹ Received, POS, Expense — by role and shop mode),
 * the business-aware setup checklist v3 (skip a step, hide the card; Help → Setup checklist brings it back), the
 * What's-new card and, on an empty company, "Try the demo" (R6-B4: a separate Demo company; UX-L5: one short line).
 * The checklist counts what the setup wizard answered and leads with one highlighted "Next step" (UX-L5). Lazy, so
 * the Dashboard's first paint is unchanged.
 */
export function DashboardStart({ profileReady }: { profileReady: boolean }) {
  const { t } = useT();
  const { can } = useCan();
  const [{ facts, ctx }] = useState(() => {
    const x = readChecklistInputs();
    return { ...x, facts: { ...x.facts, profileReady } };
  });
  const [progress, setProgress] = useState<SetupProgress>(loadSetupProgress);
  const [error, setError] = useState('');
  const [helpView, setHelpView] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const company = localDb.settings.get();
  const jobs = tradeJobs(company, can);
  const actions = quickActions(can, enabledModules(company), homeActionIds(company));
  const steps = buildChecklist(facts, ctx, progress);
  const showChecklist = showCard(steps, progress, ctx.role);
  const done = steps.filter((s) => s.done).length;
  const first = nextStep(steps);

  const save = (next: SetupProgress) => {
    try {
      setProgress(saveSetupProgress(next));
    } catch (err) {
      setError((err as Error).message);
    }
  };
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const hide = async () => {
    if (await ask({ title: reachT('ck.head'), message: reachT('ck.hideConfirm'), confirmLabel: reachT('ck.hide') })) save({ ...progress, hidden_at: new Date().toISOString() });
  };
  // R6-B4: sample data only ever goes to the separate Demo company (never into this, real, company).
  const tryDemo = () => {
    setDemoBusy(true);
    void import('../onboarding/demo-company').then((m) => { if (!m.startDemoCompany()) setDemoBusy(false); }).catch((err: Error) => { setError(err.message); setDemoBusy(false); });
  };
  const skipButton = (key: string) => (
    <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => save(withSkipped(progress, key, true))} data-skip-step={key}>
      {reachT('ck.skip')}
    </button>
  );

  return (
    <>
      <Suspense fallback={null}>
        <ScreenTip id="dashboard" />
        <WhatsNewCard hadData={facts.invoices > 0} onSeeAll={() => setHelpView(true)} />
        {helpView && <HelpModal open onClose={() => setHelpView(false)} view="whatsnew" />}
      </Suspense>
      {actions.length + jobs.length > 0 && (
        <nav className={styles.actions} aria-label={reachT('qa.row')}>
          {/* The trade's own screens first (appointments, tables, pump …), then the everyday actions. */}
          {jobs.map((j) => {
            const Icon = deskIcon(j.label);
            return <Link key={j.to} to={j.to} className={styles.action} data-trade-job={j.to}>
              <Icon size={20} aria-hidden="true" /> {t(j.label as MessageKey)}
            </Link>;
          })}
          {actions.map((a) => {
            const Icon = QUICK_ICONS[a.id];
            return (
              <Link key={a.id} to={a.to} className={styles.action} data-quick-row={a.id}>
                <Icon size={20} aria-hidden="true" /> {reachT(`qa.${a.id}`)}
              </Link>
            );
          })}
        </nav>
      )}
      {facts.invoices === 0 && can('settings.manage') && companiesSupported() && (
        <p className={styles.demoLine} data-demo-line>
          <button type="button" className={controls.link} onClick={tryDemo} disabled={demoBusy} data-sample-demo>{frT('demo')}</button>
          <span>{frT('demoHint')}</span>
        </p>
      )}
      {askNode}
      {error && <p role="alert">{error}</p>}
      {showChecklist && (
        <section className={styles.checklist} aria-label={reachT('ck.head')} data-setup-card>
          <div className={styles.checklistHead}>
            <h2>{reachT('ck.head')}</h2>
            <progress className={styles.progress} value={done} max={steps.length} aria-label={reachT('ck.head')} />
            <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => void hide()} data-hide-checklist>
              {reachT('ck.hide')}
            </button>
          </div>
          {first && (<>
            <p className={styles.nextHead}>{frT('nextStep')}</p>
            <div className={styles.next}>
              <Link to={first.to} className={`${facts.invoices ? controls.btnOutline : controls.btnPrimary}`} data-step={first.key} data-next-step>
                <span className={styles.nextLabel}>{stepLabel(first)}</span> <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {skipButton(first.key)}
            </div>
          </>)}
          {/* One next step at a time; the whole list is a click away (open on a brand-new company). */}
          <details className={styles.all} open={facts.invoices === 0}>
            <summary>
              {reachT('ck.doneOf', { done, total: steps.length })} <ChevronDown size={14} aria-hidden="true" />
            </summary>
            <ul>
              {steps.filter((c) => c !== first).map((c) => (
                <li key={c.key} className={styles.row}>
                  <Link to={c.to} className={c.done ? styles.stepDone : styles.step} data-step={c.key}>
                    {c.done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                    <span>
                      {stepLabel(c)}
                      {c.skipped ? ` · ${reachT('ck.skipped')}` : ''}
                    </span>
                  </Link>
                  {!c.done && skipButton(c.key)}
                </li>
              ))}
            </ul>
          </details>
        </section>
      )}
    </>
  );
}
