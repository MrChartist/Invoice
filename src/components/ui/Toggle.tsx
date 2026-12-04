import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '../../lib/utils';
import styles from './Toggle.module.css';

export interface ToggleProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'role' | 'onChange' | 'checked'> {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Visible label: the toggle then sits trailing in a row with it (the whole row is the hit area). */
  label?: ReactNode;
  /** One help line under the label (read with the switch through aria-describedby). */
  hint?: ReactNode;
  /** Class of the row (with a label), e.g. `groups.row` (styles/groups.module.css) inside a grouped list. */
  rowClassName?: string;
}

/**
 * UX-C R12: label + optional help line + switch as one row, so a page never hand-builds it:
 *   <Toggle label="Delivery challans reduce stock" hint="Applies to new challans." checked={on} onChange={setOn} />
 *
 * iOS switch (IOS-UI.md 2.3) for a setting that applies at once: a checkbox with `role="switch"`, so a screen reader
 * says "on / off" and `getByRole('switch')` / `getByLabel()` find it. Checkboxes stay for multi-select in lists.
 */
export function Toggle({ checked, onChange, label, hint, rowClassName, className, ...rest }: ToggleProps) {
  const hintId = useId();
  const described = label !== undefined && hint ? hintId : undefined;
  const input = (
    <input
      aria-describedby={described}
      {...rest}
      type="checkbox"
      role="switch"
      checked={checked}
      aria-checked={checked}
      className={cn(styles.toggle, className)}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
  if (label === undefined) return input;
  return (
    <label className={cn(styles.toggleRow, rowClassName)}>
      <span className={styles.toggleText}>
        <span>{label}</span>
        {hint ? <span className={styles.hint} id={hintId}>{hint}</span> : null}
      </span>
      {input}
    </label>
  );
}
