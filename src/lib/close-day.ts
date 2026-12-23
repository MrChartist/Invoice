/**
 * "Close my day": today's figures, the cash count against Books, what is still open, a backup and the owner's WhatsApp
 * summary in one place, for shops with and without a counter. It stores nothing of its own: the count is the day's
 * `cash_tally` row, the counter keeps its Z report (`pos_day_close`). Pure.
 */
import { formatCurrency } from './utils';
import { todayText, type TodaySummary } from './today';

/** The counter still needs its Z report: bills were made there today and the day is not closed. */
export const counterOpen = (day: string, invoices: readonly { pos?: unknown; issue_date?: string; status?: string }[], closes: readonly { day: string }[]): boolean =>
  invoices.some((i) => i.pos && i.issue_date === day && i.status !== 'Cancelled') && !closes.some((c) => c.day === day);

/** Local day of the last backup is `day`. */
export function backedUpOn(day: string, last: string | null): boolean {
  const d = last ? new Date(last) : null;
  if (!d || Number.isNaN(d.getTime())) return false;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` === day;
}

/** The Today message plus the count, when the cash was counted. */
export function closeDayText(s: TodaySummary, business: string, count?: { counted: number; difference: number } | null): string {
  const text = todayText(s, business);
  if (!count) return text;
  const m = (n: number) => formatCurrency(n, 'INR');
  const d = count.difference;
  return `${text}\nCash counted: ${m(count.counted)}${Math.abs(d) < 0.005 ? ' (tallies)' : ` (${d < 0 ? 'short' : 'excess'} ${m(Math.abs(d))})`}`;
}
