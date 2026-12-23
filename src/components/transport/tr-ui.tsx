/** The UI bits the Transport desk's screens share (what a view gets, a labelled field, a select, an input). */
import type { ReactNode } from 'react';
import type { Client, InvoiceRecord } from '../../types/invoice';
import type { ConsignmentNote, GtaOptionRow, Trip, Vehicle } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import { SelectField } from '../ui/SelectField';
import { TypedInput } from '../ui/TypedInput';

export type TrNotify = (message: string, tone?: 'success' | 'error') => void;
/** What a sheet over the desk does. */
export type TrSheet =
  | { k: 'lr'; lr?: ConsignmentNote }
  | { k: 'pod' | 'cancel' | 'collect'; lr: ConsignmentNote }
  | { k: 'bill'; title: string; ids: readonly string[] }
  | { k: 'pay'; bill: InvoiceRecord }
  /** A new trip (with the LR to send), or an open one to change. */
  | { k: 'trip'; trip?: Trip; lr?: ConsignmentNote }
  | { k: 'exp' | 'adv' | 'hire' | 'close'; trip: Trip }
  | { k: 'vehicle'; vehicle?: Vehicle }
  | { k: 'settings' };

/** One read of the company's data for every view of the desk. */
export interface TrProps {
  lrs: readonly ConsignmentNote[];
  trips: readonly Trip[];
  vehicles: readonly Vehicle[];
  options: readonly GtaOptionRow[];
  clients: Map<string, Client>;
  invoices: InvoiceRecord[];
  today: string;
  notify: TrNotify;
  refresh: () => void;
  /** A view, or one LR / trip in it (`&id=`). */
  go: (view: string, id?: string) => void;
  act: (sheet: TrSheet) => void;
}
export type TrSheetProps = TrProps & { close: () => void };

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{label}</span>{children}</label>;

/** A labelled select over `ids` (labels by `name`); `blank` adds an empty first option. */
export function Pick({ label, value, ids, name, onChange, blank, attr }: { label: string; value: string; ids: readonly string[]; name: (id: string) => string; onChange: (v: string) => void; blank?: string; attr?: string }) {
  return (
    <Field label={label}>
      <SelectField className={controls.select} value={value} onChange={(e) => onChange(e.target.value)} data-tr-field={attr}>
        {blank !== undefined && <option value="">{blank}</option>}
        {ids.map((id) => <option key={id} value={id}>{name(id)}</option>)}
      </SelectField>
    </Field>
  );
}

/** A labelled text / number / date input. */
export function In({ label, value, onChange, type = 'text', attr, list }: { label: string; value: string | number | undefined; onChange: (v: string) => void; type?: 'text' | 'number' | 'date'; attr?: string; list?: string }) {
  return <Field label={label}><TypedInput className={controls.input} type={type} list={list} min={type === 'number' ? 0 : undefined} step={type === 'number' ? 'any' : undefined} value={value ?? ''} onChange={(e) => onChange(e.target.value)} data-tr-field={attr} /></Field>;
}
