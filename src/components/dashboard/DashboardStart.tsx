import { lazy, Suspense, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Circle } from 'lucide-react';
import { useCan } from '../../hooks/useCan';
import { localDb } from '../../lib/localDb';
import { enabledModules } from '../../lib/shop-mode';
import { DASHBOARD_ACTIONS, quickActions } from '../../lib/quick-create';
import { buildChecklist } from '../../lib/checklist';
import { loadSetupProgress, nextStep, readChecklistInputs, saveSetupProgress, showCard, withSkipped, type SetupProgress } from '../../lib/checklist-steps';
import { companiesSupported } from '../../lib/companies';
import { QUICK_ICONS } from '../layout/quick-icons';
import { stepLabel } from '../help/labels';
import { useT } from '../../i18n';
import { reachT } from '../../i18n/areas/reach';
import { frT } from '../../i18n/areas/first-run';
import controls from '../../styles/controls.module.css';
import own from '../layout/QuickCreate.module.css';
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
  useT();
  const { can } = useCan();
  const [{ facts, ctx }] = useState(() => {
    const x = readChecklistInputs();
    return { ...x, facts: { ...x.facts, profileReady } };
  });
  const [progress, setProgress] = useState<SetupProgress>(loadSetupProgress);
  const [error, setError] = useState('');
  const [helpView, setHelpView] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);
  const actions = quickActions(can, enabledModules(localDb.settings.get()), DASHBOARD_ACTIONS);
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
      {actions.length > 0 && (
        <nav className={own.row} aria-label={reachT('qa.row')}>
          {actions.map((a) => {
            const Icon = QUICK_ICONS[a.id];
            return (
              <Link key={a.id} to={a.to} className={own.rowAction} data-quick-row={a.id}>
                <Icon size={16} aria-hidden="true" /> {reachT(`qa.${a.id}`)}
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
            <span>
              {done > 0 && <>{reachT('ck.doneOf', { done, total: steps.length })}{' '}</>}
              <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => void hide()} data-hide-checklist>
                {reachT('ck.hide')}
              </button>
            </span>
          </div>
          {first && (
            <div className={styles.next}>
              <Link to={first.to} className={controls.btnPrimary} data-step={first.key} data-next-step>
                <span className={styles.nextLabel}>{frT('nextStep')}: {stepLabel(first)}</span> <ArrowRight size={16} aria-hidden="true" />
              </Link>
              {skipButton(first.key)}
            </div>
          )}
          <ul>
            {steps.filter((c) => c !== first).map((c) => (
              <li key={c.key} className={styles.row}>
                <Link to={c.to} className={c.done ? styles.stepDone : styles.step} data-step={c.key}>
                  {c.done ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                  <span>
                    {stepLabel(c)}
                    {c.skipped ? ` · ${reachT('ck.skipped')}` : ''}
                  </span>
                  {!c.done && <ArrowRight size={14} className={styles.stepArrow} />}
                </Link>
                {!c.done && skipButton(c.key)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
