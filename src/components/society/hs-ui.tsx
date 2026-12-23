/** R18: the UI bits the Society desk views share (props, a labelled field, the period picker, a sheet row). */
import type { ReactNode } from 'react';
import { Building2 } from 'lucide-react';
import { hsT } from '../../i18n/areas/society-r18a';
import { hsbT } from '../../i18n/areas/society-r18b';
import { todayInput } from '../../lib/utils';
import type { HsCycle } from '../../types/society-r18';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { periodName, periodsNear } from './hs-form';

export type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
/** `startNew`: the units view opens on an empty unit form (from another view's empty state). `go`: open another view. */
export interface HsViewProps { notify: Notify; startNew?: boolean; onNewUnit?: () => void; go?: (view: string) => void }

/** No units yet: the one next step of the whole desk. `extra` = the import buttons (units view only). */
export const NoUnits = ({ onNew, extra }: { onNew: () => void; extra?: ReactNode }) => (
  <EmptyState icon={Building2} title={hsT('none')} text={hsT('noneText')} action={
    <div className={desk.choices}><button type="button" className={controls.btnPrimary} onClick={onNew} data-hs-new-unit>{hsT('newUnit')}</button>{extra}</div>
  } />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{label}</span>{children}</label>;

/** A billing period by its name, not its code. */
export const PeriodPick = ({ value, cycle, onChange, hook }: { value: string; cycle?: HsCycle; onChange: (p: string) => void; hook: string }) => (
  <Field label={hsbT('period')}><SelectField className={controls.select} value={value} onChange={(e) => onChange(e.target.value)} {...{ [hook]: '' }}>{periodsNear(todayInput(), cycle).map((p) => <option key={p} value={p}>{periodName(p)}</option>)}</SelectField></Field>
);
