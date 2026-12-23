/** R21: the small form bits the fuel views share (a labelled input / select over a draft object, a row). */
import type { ReactNode } from 'react';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from './fuel.module.css';
import { TypedInput } from '../ui/TypedInput';
import { SelectField } from '../ui/SelectField';

/** Fields (and a button) on the desks' form grid. */
export const Row = ({ children }: { children: ReactNode }) => <div className={desk.form}>{children}</div>;
type Draft = Record<string, string>;

/** A labelled input bound to `d[k]` (`type` number / date / time / text). */
export const In = ({ d, set, k, label, type = 'text' }: { d: Draft; set: (d: Draft) => void; k: string; label: string; type?: string }) => (
  <label className={controls.field}><span className={controls.label}>{label}</span><TypedInput className={controls.input} type={type} step="any" value={d[k] ?? ''} onChange={(e) => set({ ...d, [k]: e.target.value })} data-fu-field={k} /></label>
);

/** A labelled select bound to `d[k]` over [value, label] pairs (a blank first option). */
export const Sel = ({ d, set, k, label, opts }: { d: Draft; set: (d: Draft) => void; k: string; label: string; opts: readonly (readonly [string, string])[] }) => (
  <label className={controls.field}><span className={controls.label}>{label}</span><SelectField className={controls.select} value={d[k] ?? ''} onChange={(e) => set({ ...d, [k]: e.target.value })} data-fu-field={k}><option value="" />{opts.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</SelectField></label>
);

export { FormSheet as Sheet } from '../ui/FormSheet';

/** Numbers in columns; on a phone every row is a card of labels and values. `text` = columns that read left to right. */
export const Grid = ({ head, rows, text = [], rowKey = 'data-row', keys, ...hook }: { head: readonly string[]; rows: readonly (readonly (string | number)[])[]; text?: readonly number[]; rowKey?: `data-${string}`; keys?: readonly string[] } & Record<`data-${string}`, string>) => (
  <div className={css.card}>
    <table className={css.tbl} {...hook}>
      <thead><tr>{head.map((h, i) => <th key={i} className={text.includes(i) ? css.text : undefined}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r, i) => <tr key={keys?.[i] ?? i} {...(keys ? { [rowKey]: keys[i] } : {})}>{r.map((c, j) => <td key={j} data-label={head[j]} className={text.includes(j) ? css.text : undefined}>{c}</td>)}</tr>)}</tbody>
    </table>
  </div>
);
