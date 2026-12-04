import { lazy, Suspense, useEffect, useId, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import {
  fyPeriod,
  periodForPreset,
  type Period,
  type PeriodPreset,
} from '../../lib/books';
import { formatDate } from '../../lib/utils';
import surface from '../../styles/surface.module.css';
import controls from '../../styles/controls.module.css';
import styles from './books.module.css';
import { useT } from '../../i18n';
import { booksT, presetLabel } from '../../i18n/areas/books';
import { useReportKeys } from '../../lib/keys/report-keys';
import { stepPeriod } from '../../lib/keys/report-actions';
import { DateField } from '../ui/DateField';
import { Modal } from '../ui/Modal';
import { CalendarRange, ChevronDown } from 'lucide-react';

// R20-C: Ctrl+H / Ctrl+L saved-views sheet (lazy).
const ViewsSheet = lazy(() => import('../keys/ReportSheets').then((m) => ({ default: m.ViewsSheet })));

export interface PeriodBarProps {
  preset: PeriodPreset;
  period: Period;
  onChange: (preset: PeriodPreset, period: Period) => void;
  /** UX-C R6: fewer presets for a page that needs only a year (TDS, For your CA). Default: the six plain ones. */
  presets?: readonly PeriodPreset[];
  /** One extra choice after the presets (For your CA: "All time"); `active` shows it as the chosen one. */
  extra?: { label: string; active: boolean; onSelect: () => void };
  /** Ctrl+H / Ctrl+L saved views (Books, Reports). Off on pages without saved views. */
  savedViews?: boolean;
  /** Older financial years (start years) that have data, offered as year chips after the presets (TDS, For your CA). */
  years?: readonly number[];
}

/**
 * UX-C R6: the one period control. Six plain presets (MTD / QTD / YTD chips are gone; a stored MTD / QTD / YTD view
 * still computes its range, and + / − still step it). On phones the bar is one button showing the chosen range that
 * opens the presets as a sheet.
 */
const PERIOD_PRESETS: readonly PeriodPreset[] = ['this_month', 'last_month', 'this_quarter', 'this_fy', 'last_fy', 'custom'];

export function PeriodBar({ preset, period, onChange, presets = PERIOD_PRESETS, extra, savedViews = true, years = [] }: PeriodBarProps) {
  useT();
  const startId = useId();
  const endId = useId();
  const startRef = useRef<HTMLInputElement | null>(null);
  const wantFocus = useRef(false);

  // Alt+F2 (Tally "Period"): switch to a custom range and put the cursor in "From".
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.key !== 'F2' || !presets.includes('custom')) return;
      e.preventDefault();
      wantFocus.current = true;
      if (preset !== 'custom') onChange('custom', period);
      else startRef.current?.focus();
    };
    // Capture phase: on Books, Alt+F2 changes this period instead of the global Gateway period key.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [preset, period, onChange, presets]);
  useEffect(() => {
    if (preset === 'custom' && wantFocus.current) {
      wantFocus.current = false;
      startRef.current?.focus();
    }
  }, [preset]);

  // R20-C (Tally keys): + / − (and ] / [) step the period; Ctrl+H views, Ctrl+L save this view.
  const card = useRef<HTMLDivElement | null>(null);
  const [views, setViews] = useState(false);
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const tab = params.get('tab') ?? '';
  const step = (dir: 1 | -1) => () => onChange('custom', stepPeriod(preset, period, dir));
  useReportKeys('report', () => card.current, {
    stepNext: step(1),
    'stepNext.alias': step(1),
    stepPrev: step(-1),
    'stepPrev.alias': step(-1),
    views: savedViews && (() => setViews(true)),
    saveView: savedViews && (() => setViews(true)),
  });

  const [sheet, setSheet] = useState(false);
  const pick = (p: PeriodPreset) => {
    setSheet(false);
    // From a year chip, Custom starts on this month (the year's own range would light the year chip again).
    onChange(p, p === 'custom' && !years.some(yearOn) ? period : periodForPreset(p));
  };
  // A year chip is a custom range that is exactly that FY; "Custom" is on only when no year chip is.
  const yearOn = (y: number) => !extra?.active && preset === 'custom' && period.start === fyPeriod(y).start && period.end === fyPeriod(y).end;
  // A stored preset the bar does not offer (an old MTD / QTD / YTD view) shows as Custom with its range.
  const customOn = presets.includes('custom') && !extra?.active && (preset === 'custom' || !presets.includes(preset)) && !years.some(yearOn);
  const on = (p: PeriodPreset) => (p === 'custom' ? customOn : !extra?.active && preset === p);
  const range = extra?.active ? extra.label : `${formatDate(period.start)} – ${formatDate(period.end)}`;
  const chips = (
    <>
      {presets.map((p) => (
        <button
          key={p}
          type="button"
          className={on(p) ? styles.chipActive : styles.chip}
          aria-pressed={on(p)}
          onClick={() => pick(p)}
        >
          {presetLabel(p)}
        </button>
      ))}
      {years.map((y) => (
        <button key={y} type="button" className={yearOn(y) ? styles.chipActive : styles.chip} aria-pressed={yearOn(y)} data-period-year={y}
          onClick={() => { setSheet(false); onChange('custom', fyPeriod(y)); }}>
          FY {y}-{String(y + 1).slice(2)}
        </button>
      ))}
      {extra && (
        <button type="button" className={extra.active ? styles.chipActive : styles.chip} aria-pressed={extra.active}
          onClick={() => { setSheet(false); extra.onSelect(); }}>
          {extra.label}
        </button>
      )}
    </>
  );

  return (
    <div ref={card} className={`${surface.card} ${styles.periodBar}`} data-period-bar>
      {views && (
        <Suspense fallback={null}>
          <ViewsSheet route={pathname} tab={tab} preset={preset} period={period} onClose={() => setViews(false)} />
        </Suspense>
      )}
      <button type="button" className={`btn ${styles.periodToggle}`} aria-haspopup="dialog" onClick={() => setSheet(true)} data-period-toggle>
        <CalendarRange size={16} aria-hidden="true" /> <span className={styles.periodToggleText}>{range}</span> <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div className={styles.presets} role="group" aria-label={booksT('period')} data-period-presets>
        {chips}
      </div>
      <Modal open={sheet} onClose={() => setSheet(false)} title={booksT('period')} size="sm">
        <div className={styles.presetSheet} role="group" aria-label={booksT('period')}>{chips}</div>
      </Modal>
      {customOn && (
        <div className={styles.dateRow} data-filter-dates>
          <div className={`${controls.field} ${styles.dateField}`}>
            <label className={controls.label} htmlFor={startId}>{booksT('from')}</label>
            <DateField
              ref={startRef}
              id={startId}
              className={controls.input}
              value={period.start}
              max={period.end}
              onChange={(e) => e.target.value && onChange('custom', { ...period, start: e.target.value })}
              range={{ from: period.start, to: period.end, edge: 'from', onRange: (start, end) => start && end && onChange('custom', { start, end }) }}
            />
          </div>
          <div className={`${controls.field} ${styles.dateField}`}>
            <label className={controls.label} htmlFor={endId}>{booksT('to')}</label>
            <DateField
              id={endId}
              className={controls.input}
              value={period.end}
              min={period.start}
              onChange={(e) => e.target.value && onChange('custom', { ...period, end: e.target.value })}
              range={{ from: period.start, to: period.end, edge: 'to', onRange: (start, end) => start && end && onChange('custom', { start, end }) }}
            />
          </div>
        </div>
      )}
      <div className={styles.periodSummary} title="Alt+F2">
        {range}
      </div>
    </div>
  );
}
