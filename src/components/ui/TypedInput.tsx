import { cloneElement, useId, type InputHTMLAttributes, type ReactElement, type ReactNode, type Ref } from 'react';
import controls from '../../styles/controls.module.css';
import { defineArea } from '../../i18n/area';
import { cn } from '../../lib/utils';
import { DateField } from './DateField';
import { TimeField } from './TimeField';
import type { PickerChange } from './pickers/types';

export interface TypedInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> {
  value?: string | number | readonly string[] | null;
  /** `e.target.value` is the typed text, or the bare day / month / time of a picker. */
  onChange?: (e: PickerChange) => void;
  ref?: Ref<HTMLInputElement>;
}

/**
 * For field renderers whose input type comes from data (`type={kind}`): a date / month / time type renders the
 * app's picker field (docs/theme/IOS-UI.md, Pickers), anything else a plain input with the same props.
 */
export function TypedInput({ type, value, min, max, ...rest }: TypedInputProps) {
  const v = value == null ? '' : String(value);
  if (type === 'date' || type === 'month') return <DateField {...rest} mode={type === 'month' ? 'month' : 'date'} value={v} min={min == null ? undefined : String(min)} max={max == null ? undefined : String(max)} />;
  if (type === 'time') return <TimeField {...rest} value={v} />;
  return <input {...rest} type={type} min={min} max={max} value={value ?? undefined} />;
}

const fieldT = defineArea({ optional: '(optional)' } as const, { optional: '(वैकल्पिक)' });

type FieldControlProps = { id?: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean | 'true' | 'false' };

export interface FieldProps {
  label: ReactNode;
  /** Adds "(optional)" after the label. */
  optional?: boolean;
  /** A line under the control. */
  help?: ReactNode;
  /** An error line under the control (also sets aria-invalid). */
  error?: ReactNode;
  /** The one control (input, select, textarea, TypedInput…): it gets the id, aria-describedby and aria-invalid. */
  children: ReactElement<FieldControlProps>;
  className?: string;
}

/**
 * UXC-A0: one labelled field, label above, then the control, help and error lines (controls.module.css classes).
 *
 *   <Field label="GSTIN" optional help="15 characters" error={err}><input className={controls.input} … /></Field>
 *
 * The child keeps its own id if it has one; help / error ids are added to its aria-describedby.
 */
export function Field({ label, optional, help, error, children, className }: FieldProps) {
  const auto = useId();
  const id = children.props.id ?? auto;
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [children.props['aria-describedby'], helpId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn(controls.field, className)}>
      <label className={controls.label} htmlFor={id}>
        {label}
        {optional && <> {fieldT('optional')}</>}
      </label>
      {cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : children.props['aria-invalid'] })}
      {help && <span id={helpId} className={controls.hint}>{help}</span>}
      {error && <span id={errorId} className={controls.error}>{error}</span>}
    </div>
  );
}
