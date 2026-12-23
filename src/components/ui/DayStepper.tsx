import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays } from '../../lib/day-math';
import { localDayOf } from '../../lib/dates';
import { dateLocale, getLanguage } from '../../i18n';
import { defineArea } from '../../i18n/area';
import { DateField } from './DateField';
import css from './DayStepper.module.css';

const dayT = defineArea(
  { prev: 'Previous day', next: 'Next day', today: 'Today', day: 'Day' } as const,
  { prev: 'पिछला दिन', next: 'अगला दिन', today: 'आज', day: 'दिन' },
);

/** The day a screen shows, in one control: back a day, the date (opens the calendar), forward a day, and Today when away from it. */
export function DayStepper({ value, onChange, label, max, ...hook }: {
  value: string;
  onChange: (iso: string) => void;
  /** Accessible name of the date (default "Day"). */
  label?: string;
  max?: string;
} & Record<`data-${string}`, boolean | string>) {
  const today = localDayOf(new Date());
  const weekday = new Intl.DateTimeFormat(dateLocale(getLanguage()), { weekday: 'short', timeZone: 'UTC' }).format(Date.UTC(+value.slice(0, 4), +value.slice(5, 7) - 1, +value.slice(8)));
  return (
    <div className={css.row} role="group" aria-label={label ?? dayT('day')}>
      <div className={css.box}>
        <button type="button" className={css.step} onClick={() => onChange(addDays(value, -1))} aria-label={dayT('prev')}><ChevronLeft size={18} aria-hidden="true" /></button>
        <span className={css.wd} aria-hidden="true">{weekday}</span>
        <DateField className={css.field} aria-label={label ?? dayT('day')} value={value} max={max} required onChange={(e) => e.target.value && onChange(e.target.value)} {...hook} />
        <button type="button" className={css.step} disabled={!!max && value >= max} onClick={() => onChange(addDays(value, 1))} aria-label={dayT('next')}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      {value !== today && <button type="button" className="btn quiet sm" onClick={() => onChange(today)}>{dayT('today')}</button>}
    </div>
  );
}
