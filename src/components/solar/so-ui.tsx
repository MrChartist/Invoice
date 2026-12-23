/** R22: the UI bits the Solar desk's screens share (what a view gets, a labelled field, a select, an input). */
import type { ReactNode } from 'react';
import type { AdvanceRecord } from '../../types/advances';
import type { Client, InvoiceRecord } from '../../types/invoice';
import type { SolarJob, SoStage } from '../../types/solar-r22';
import type { soDefaultsFor } from '../../lib/solar/so-settings';
import controls from '../../styles/controls.module.css';
import { SelectField } from '../ui/SelectField';
import { TypedInput } from '../ui/TypedInput';

export type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
/** What a sheet over the desk does; `job` missing = a new one. */
export type SoSheet = { k: 'form' | 'settings'; job?: SolarJob } | { k: 'pay' | 'bill'; job: SolarJob } | { k: 'step'; job: SolarJob; stage: SoStage };
/** One read of the company's data for every view of the desk. */
export interface SoViewProps {
  jobs: SolarJob[];
  clients: Map<string, Client>;
  invoices: InvoiceRecord[];
  advances: AdvanceRecord[];
  money: Map<string, { billed: number; paid: number; due: number }>;
  s: ReturnType<typeof soDefaultsFor>;
  today: string;
  /** The job in the URL (`&job=`). */
  jobId: string;
  notify: Notify;
  refresh: () => void;
  go: (view: string, jobId?: string) => void;
  act: (sheet: SoSheet) => void;
}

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

