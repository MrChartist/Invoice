/** R18: input helpers the Society desk views share. */
import { addDaysInput, formatDate } from '../../lib/utils';
import { periodOf, periodRange } from '../../lib/society/hs-tariff';
import type { HsCycle } from '../../types/society-r18';

/** A number input's value → a number, or undefined when blank. */
export const numIn = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v));

/** `2026-10` reads "Oct 2026"; a quarter or half reads "Oct 2026 to Mar 2027". */
export function periodName(p: string): string {
  const r = periodRange(p);
  if (!r) return p;
  const my = (d: string) => formatDate(d).replace(/^\S+ /, '');
  return r.months === 1 ? my(r.from) : `${my(r.from)} - ${my(r.to)}`;
}

/** The periods to pick from: two years back to three months ahead, newest first. */
export function periodsNear(day: string, cycle?: HsCycle): string[] {
  const mid = `${day.slice(0, 8)}15`;
  return [...new Set(Array.from({ length: 28 }, (_, i) => periodOf(addDaysInput(Math.round((3 - i) * 30.44), mid), cycle)))];
}
