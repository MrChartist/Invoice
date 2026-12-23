/** The Fees desk's shared bits: view props, a labelled field, the plan and class pickers. */
import type { ReactNode } from 'react';
import type { Client, InvoiceRecord } from '../../types/invoice';
import type { FeePlan } from '../../types/institutions-r5';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import { SelectField } from '../ui/SelectField';
import type { Notify } from './ui';

export interface FeeProps {
  plans: FeePlan[];
  /** The plan picked on the views that work on one plan. */
  plan: FeePlan;
  setPlan: (id: string) => void;
  clients: Client[];
  invoices: InvoiceRecord[];
  notify: Notify;
  refresh: () => void;
  go: (view: string, planId?: string) => void;
}

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{label}</span>{children}</label>;

/** Shown only when there is more than one plan. */
export const PlanPick = ({ plans, plan, setPlan }: Pick<FeeProps, 'plans' | 'plan' | 'setPlan'>) => plans.length < 2 ? null : (
  <span style={{ flex: '1 1 9rem', minWidth: 0, maxWidth: '18rem' }}><SelectField className={controls.select} aria-label={iT('plan')} value={plan.id} onChange={(e) => setPlan(e.target.value)} data-fee-plan-pick>{plans.map((p) => <option key={p.id} value={p.id}>{p.name}{plans.some((x) => x !== p && x.name === p.name) ? ` · ${p.year_label}` : ''}</option>)}</SelectField></span>
);

/** Shown only when the students sit in more than one class. */
export const ClassPick = ({ students, value, on }: { students: readonly Client[]; value: string; on: (v: string) => void }) => {
  const list = [...new Set(students.map((s) => s.class_label ?? '').filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return list.length < 2 ? null : (
    <span style={{ flex: '1 1 7rem', minWidth: 0, maxWidth: '11rem' }}><SelectField className={controls.select} aria-label={iT('classLabel')} value={value} onChange={(e) => on(e.target.value)}><option value="">{fT('allClasses')}</option>{list.map((c) => <option key={c}>{c}</option>)}</SelectField></span>
  );
};
