/**
 * R21-D4 LPG distributor's day (pure sums + the writer): cylinders by size as filled / empty / defective, on the
 * round's dated table `fuel_tank_logs` (kind `cyl`; no new table). Four entries: a stock count, a plant load, a defect and
 * a delivery trip (sent out, then settled on `back_on`). The day's equation per size:
 *   filled    = opening + from plant - sent out + brought back - defective
 *   empty     = opening + collected - sent to plant
 *   defective = opening + found - sent to plant
 * An evening count replaces the worked-out figure from the next day; its difference is shown, never posted. Money here
 * is a check of what each delivery person hands in at the typed price: no invoice, receipt or GST is written.
 * Working papers: verify with your CA (FU20, FU21, FU23).
 */
import './fu-registry';
import { generateId, getTable, setTable } from '../storage';
import { assertUnlocked } from '../period-lock';
import { round2 } from '../invoice-calc';
import type { FuCyl, FuCylRow, FuelTankLog } from '../../types/fuel-r21';
import { lpT } from '../../i18n/areas/fuel-r21d';
import { FU_TABLES } from './fu-shared';

/** Cylinder sizes the oil companies sell (kg as printed). */
export const CYL_SIZES = ['14.2', '19', '5', '5 FTL', '10', '47.5'] as const;
export type CylLog = FuelTankLog & { cyl: FuCyl };
export const CYL_KINDS = ['f', 'e', 'd'] as const;
export type CylKind = (typeof CYL_KINDS)[number];
type Part = 'open' | 'plant' | 'out' | 'back' | 'bad' | 'coll' | 'sent' | 'found';
export interface CylLine { parts: [Part, number][]; book: number; counted?: number; diff?: number }
export interface CylDay { size: string; f: CylLine; e: CylLine; d: CylLine; withStaff: number; emptiesDue: number }

export const readCyl = (): CylLog[] => getTable<FuelTankLog>(FU_TABLES.logs).filter((l): l is CylLog => l.kind === 'cyl' && !!l.cyl);

export const sold = (r: FuCylRow): number => (r.out ?? 0) - (r.back ?? 0);

/** What a settled trip should bring in, what was handed in, and short (-) / extra (+). */
export function tripSum(c: FuCyl): { sold: number; due: number; got: number; diff: number; empties: number } {
  const n = c.rows.reduce((t, r) => t + sold(r), 0);
  const due = round2(c.rows.reduce((t, r) => t + sold(r) * (r.price ?? 0), 0));
  const got = round2((c.cash ?? 0) + (c.upi ?? 0) + (c.credit ?? 0));
  return { sold: n, due, got, diff: round2(got - due), empties: c.rows.reduce((t, r) => t + sold(r) - (r.fresh ?? 0) - (r.e ?? 0), 0) };
}

/** Sizes seen in any entry up to `day`, in the standard order. */
export function sizesUsed(logs: readonly CylLog[], day = '9999'): string[] {
  const seen = new Set(logs.filter((l) => l.date <= day).flatMap((l) => l.cyl.rows.map((r) => r.size)));
  return CYL_SIZES.filter((s) => seen.has(s));
}

/** Stock is worked out only from the first count on. */
export const hasCount = (logs: readonly CylLog[], day: string): boolean => logs.some((l) => l.cyl.t === 'count' && l.date <= day);

/** Each size's equation, count check and cylinders with staff at the end of `day`. */
export function cylDay(logs: readonly CylLog[], day: string): CylDay[] {
  // One step per movement: a trip leaves on its date and comes back on `back_on`; an opening count is first in its day, an evening count last.
  const steps = logs.flatMap((l) => {
    const c = l.cyl;
    return c.t === 'trip' ? [{ day: l.date, o: 1, k: 'out', c }, ...(c.back_on ? [{ day: c.back_on, o: 1, k: 'in', c }] : [])] : [{ day: l.date, o: c.t !== 'count' ? 1 : c.at === 'start' ? 0 : 2, k: c.t as string, c }];
  }).filter((s) => s.day <= day).sort((a, b) => a.day.localeCompare(b.day) || a.o - b.o);
  return sizesUsed(logs, day).map((size) => {
    const bal = { f: 0, e: 0, d: 0 };
    const open = { ...bal };
    const mv: Record<CylKind, Map<Part, number>> = { f: new Map(), e: new Map(), d: new Map() };
    const counted: Partial<Record<CylKind, number>> = {};
    let withStaff = 0;
    let emptiesDue = 0;
    let begun = false;
    const begin = () => { if (!begun) Object.assign(open, bal); begun = true; };
    for (const { day: at, o, k, c } of steps) {
      const r = c.rows.find((x) => x.size === size);
      if (!r) continue;
      if (at === day && o > 0) begin();
      const add = (kind: CylKind, part: Part, n = 0) => {
        if (!n) return;
        if (at === day) mv[kind].set(part, (mv[kind].get(part) ?? 0) + n);
        bal[kind] += n;
      };
      if (k === 'count') {
        const now = { f: r.f ?? 0, e: r.e ?? 0, d: r.d ?? 0 };
        if (at === day && o === 2) Object.assign(counted, now);
        else Object.assign(bal, now);
      } else if (k === 'load') { add('f', 'plant', r.f); add('e', 'sent', -(r.e ?? 0)); add('d', 'sent', -(r.d ?? 0)); }
      else if (k === 'bad') { add('f', 'bad', -(r.d ?? 0)); add('d', 'found', r.d); }
      else if (k === 'out') { add('f', 'out', -(r.out ?? 0)); if (!c.back_on || c.back_on > day) withStaff += r.out ?? 0; }
      else { add('f', 'back', r.back); add('e', 'coll', r.e); emptiesDue += sold(r) - (r.fresh ?? 0) - (r.e ?? 0); }
    }
    begin();
    const line = (kind: CylKind): CylLine => {
      const c = counted[kind];
      return { parts: [['open', open[kind]], ...mv[kind]], book: bal[kind], ...(c !== undefined ? { counted: c, diff: c - bal[kind] } : {}) };
    };
    return { size, f: line('f'), e: line('e'), d: line('d'), withStaff, emptiesDue };
  });
}

/** The day's deliveries: sent out or settled on `day`, and any earlier trip that was still out then. */
export const tripsOf = (logs: readonly CylLog[], day: string): CylLog[] =>
  logs.filter((l) => l.cyl.t === 'trip' && l.date <= day && (l.date === day || !l.cyl.back_on || l.cyl.back_on >= day));

/** The price last typed for a size (fills the next settlement). */
export const lastPrice = (logs: readonly CylLog[], size: string): number | undefined =>
  logs.flatMap((l) => (l.cyl.back_on ? l.cyl.rows.filter((r) => r.size === size && r.price).map((r) => [l.cyl.back_on!, r.price!] as const) : [])).sort((a, b) => a[0].localeCompare(b[0])).at(-1)?.[1];

const QTY = ['f', 'e', 'd', 'out', 'back', 'fresh'] as const;

/** Why an entry cannot be saved, in plain words ('' = fine). Stock is never a reason: a short stock is shown, not blocked. */
export function cylIssue(date: string, c: FuCyl): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return lpT('eDate');
  if (c.rows.some((r) => QTY.some((k) => r[k] !== undefined && !(Number.isInteger(r[k]) && r[k]! >= 0)))) return lpT('eNum');
  if (c.t === 'count' ? !c.rows.length : !c.rows.some((r) => QTY.some((k) => r[k]))) return lpT('eSome');
  if (c.t !== 'trip') return '';
  if (!c.who?.trim()) return lpT('eWho');
  if (!c.back_on) return '';
  if (c.back_on < date) return lpT('eDate');
  for (const r of c.rows) {
    if ((r.back ?? 0) > (r.out ?? 0)) return lpT('eBack');
    if ((r.fresh ?? 0) > sold(r)) return lpT('eNew');
    if (sold(r) > 0 && !((r.price ?? 0) > 0)) return lpT('ePrice', { s: r.size });
  }
  return [c.cash, c.upi, c.credit].some((v) => v !== undefined && !(v >= 0)) ? lpT('eMoney') : '';
}

/** Add or change an entry (refused with the reason). A day keeps one opening and one evening count: a second replaces it. */
export function saveCyl(date: string, c: FuCyl, id?: string): CylLog {
  const why = cylIssue(date, c);
  if (why) throw new Error(why);
  const all = getTable<FuelTankLog>(FU_TABLES.logs);
  const old = all.find((l) => l.id === id) ?? (c.t === 'count' ? all.find((l) => l.cyl?.t === 'count' && l.date === date && l.cyl.at === c.at) : undefined);
  for (const d of new Set([date, c.back_on, old?.date, old?.cyl?.back_on])) if (d) assertUnlocked({ issue_date: d }, 'create');
  const row: CylLog = { id: old?.id ?? generateId(), date, kind: 'cyl', cyl: { ...c, ...(c.who ? { who: c.who.trim() } : {}) }, created_at: old?.created_at ?? new Date().toISOString() };
  setTable(FU_TABLES.logs, old ? all.map((l) => (l.id === old.id ? row : l)) : [...all, row]);
  return row;
}

/** Delete an entry (to the recycle bin). */
export function removeCyl(id: string): void {
  const all = getTable<FuelTankLog>(FU_TABLES.logs);
  const r = all.find((x) => x.id === id);
  for (const d of [r?.date, r?.cyl?.back_on]) if (d) assertUnlocked({ issue_date: d }, 'delete');
  setTable(FU_TABLES.logs, all.filter((x) => x.id !== id));
}
