/**
 * Recurring → Fees (R5-C1, with the R10 coaching views): who owes (the first view), the billing run, students,
 * batches, attendance, refunds and the plans. One Bill of Supply and / or one tax invoice per student per instalment,
 * issued in one batch; undo cancels. Lazy; listed with the `fees` pack. Working papers — verify with your CA.
 */
import { useCallback, useMemo, useState } from 'react';
import { CalendarCheck, CalendarDays, GraduationCap, IndianRupee, ListChecks, ReceiptText, Undo2, Users, type LucideIcon } from 'lucide-react';
import type { FeePlan } from '../../types/institutions-r5';
import { localDb } from '../../lib/localDb';
import { loadPlans } from '../../lib/institutions/fee-plans';
import { keepInView } from '../../lib/keep-in-view';
import { useT } from '../../i18n';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { EmptyState } from '../ui/EmptyState';
import { FeePlanForm } from './FeePlanForm';
import { EnrolmentsPanel } from './EnrolmentsPanel';
import { DuesPanel } from './DuesPanel';
import FeesR10Views from '../services-r10/FeesR10Views';
import { FeeBills } from './FeeBills';
import { FeePlans } from './FeePlans';
import { PackNote } from './Views';
import type { FeeProps } from './fee-ui';
import { useView, type Notify } from './ui';

const VIEWS = ['dues', 'bill', 'students', 'batches', 'attendance', 'refunds', 'plans'] as const; // R10 (SV-C): coaching views
type View = (typeof VIEWS)[number];
const ICONS: Record<View, LucideIcon> = { dues: IndianRupee, bill: ReceiptText, students: Users, batches: CalendarDays, attendance: CalendarCheck, refunds: Undo2, plans: ListChecks };

export default function FeesTab({ notify }: { notify: Notify }) {
  useT();
  const [view, goView] = useView(VIEWS);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const { plans, clients, invoices } = useMemo(() => { void tick; return { plans: loadPlans(), clients: localDb.clients.getAll(), invoices: localDb.invoices.getAll() }; }, [tick]);
  const [planId, setPlan] = useState('');
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  const [editing, setEditing] = useState<FeePlan | null>(); // null = a new plan
  const clinic = plans.length > 0 && plans.every((p) => p.preset === 'clinic'); // session packages: no classes
  const label = (v: View) => v === 'bill' ? fT('bills') : v === 'students' ? fT(clinic ? 'patients' : 'students') : iT(`fees.${v}`);
  const shown = VIEWS.filter((v) => !clinic || v === view || !['batches', 'attendance', 'refunds'].includes(v));
  const props: FeeProps = { plans, plan: plan!, setPlan, clients, invoices, notify, refresh, go: (v, id) => { if (id) setPlan(id); goView(v as View); } };
  return (
    <section className={css.desk} data-fees-tab={view}>
      <PackNote pack="fees" />
      {plan && (
        <div className={controls.segment} role="tablist" aria-label={fT('desk')} style={{ justifySelf: 'start', maxWidth: '100%' }}>
          {shown.map((v) => {
            const Icon = ICONS[v];
            return <button key={v} ref={v === view ? keepInView : undefined} type="button" role="tab" aria-selected={v === view} className={v === view ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => goView(v)} data-r5c-view={v}><Icon size={14} aria-hidden="true" /> {label(v)}</button>;
          })}
        </div>
      )}
      {!plan ? (
        <EmptyState icon={GraduationCap} title={iT('noPlans')} text={fT('note')} action={<button type="button" className={controls.btnPrimary} onClick={() => setEditing(null)} data-fee-plan-new>{fT('newPlan')}</button>} />
      ) : view === 'dues' ? <DuesPanel {...props} />
        : view === 'bill' ? <FeeBills key={plan.id} {...props} />
          : view === 'students' ? <EnrolmentsPanel key={plan.id} {...props} clinic={clinic} />
            : view === 'plans' ? <FeePlans {...props} edit={setEditing} />
              : <FeesR10Views key={`${view}${plan.id}`} view={view} {...props} />}
      {plan && (view === 'bill' || view === 'plans' || view === 'refunds') && <p className={controls.hint}>{view === 'refunds' ? fT('verify') : fT('note')}</p>}
      {editing !== undefined && <FeePlanForm plan={editing ?? undefined} notify={notify} onClose={() => setEditing(undefined)} onSaved={(id) => { setPlan(id); setEditing(undefined); refresh(); if (view !== 'plans') goView('students'); }} />}
    </section>
  );
}
