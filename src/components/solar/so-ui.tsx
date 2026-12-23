/** R22: the UI bits every Solar desk view shares (props, a labelled field, a select, an input, money / kWp format). */
import type { ReactNode } from 'react';
import { Sun } from 'lucide-react';
import { soT } from '../../i18n/areas/solar-r22a';
import controls from '../../styles/controls.module.css';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { TypedInput } from '../ui/TypedInput';

export type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
/** `startNew`: the jobs view opens on a blank job; `onNewJob`: another view's empty state asks for it. */
export interface SoViewProps { notify: Notify; startNew?: boolean; onNewJob?: () => void }

/** No solar jobs yet: the one next step of the whole desk. */
export const NoJobs = ({ onNew, title = soT('none') }: { onNew?: () => void; title?: string }) => (
  <EmptyState icon={Sun} title={title} action={onNew && <button type="button" className={controls.btnPrimary} onClick={onNew} data-so-new-job>{soT('newJob')}</button>} />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{label}</span>{children}</label>;

/** A labelled select over `ids` (labels by `name`); `blank` adds an empty first option. */
export function Pick({ label, value, ids, name, onChange, blank, attr }: { label: string; value: string; ids: readonly string[]; name: (id: string) => string; onChange: (v: string) => void; blank?: string; attr?: string }) {
  return (
    <Field label={label}>
      <SelectField className={controls.select} value={value} onChange={(e) => onChange(e.target.value)} data-so-field={attr}>
        {blank !== undefined && <option value="">{blank}</option>}
        {ids.map((id) => <option key={id} value={id}>{name(id)}</option>)}
      </SelectField>
    </Field>
  );
}

/** A labelled text / number / date / month input. */
export function In({ label, value, onChange, type = 'text', attr }: { label: string; value: string | number | undefined; onChange: (v: string) => void; type?: 'text' | 'number' | 'date' | 'month'; attr?: string }) {
  return <Field label={label}><TypedInput className={controls.input} type={type} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} data-so-field={attr} /></Field>;
}

