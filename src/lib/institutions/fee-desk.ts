/**
 * The Fees desk's own sums (pure): dues gathered per student, a payment spread over the oldest fees first, which
 * instalment still has students to bill, and what a student pays on a plan after concessions.
 */
import type { Client, InvoiceRecord } from '../../types/invoice';
import type { FeePlan } from '../../types/institutions-r5';
import { receivableBalance } from '../rcm';
import { round2 } from '../invoice-calc';
import type { DueRow } from './fee-dues';
import { instalmentLines } from './fee-plans';
import { applyConcessions, enrolmentOf } from './enrolments';

export interface StudentDues {
  student: Client;
  /** Oldest due date first. */
  rows: DueRow[];
  due: number;
  /** Days late of the oldest open instalment (0 = not late). */
  days: number;
}

/** One row per student, the longest late first. */
export function duesByStudent(rows: readonly DueRow[]): StudentDues[] {
  const by = new Map<string, DueRow[]>();
  for (const r of rows) by.set(r.student.id!, [...(by.get(r.student.id!) ?? []), r]);
  return [...by.values()].map((rs) => {
    const sorted = [...rs].sort((a, b) => a.due_date.localeCompare(b.due_date));
    return { student: rs[0].student, rows: sorted, due: round2(rs.reduce((s, r) => s + r.due, 0)), days: Math.max(...rs.map((r) => r.days)) };
  }).sort((a, b) => b.days - a.days || a.student.name.localeCompare(b.student.name));
}

/** `amount` over the open fee documents, oldest instalment first; what is left over stays with the caller. */
export function spreadFee(amount: number, rows: readonly DueRow[]): { bill_id: string; ref: string; label: string; amount: number }[] {
  let left = round2(amount);
  return rows.flatMap((r) => r.docs.flatMap((d) => {
    const a = round2(Math.min(left, Math.max(receivableBalance(d), 0)));
    if (!(a > 0)) return [];
    left = round2(left - a);
    return [{ bill_id: d.id, ref: d.invoice_number ?? '', label: r.label, amount: a }];
  }));
}

/** A student who left with a refund is on the plan's record but is not billed or marked any more. */
export const stillHere = (c: Pick<Client, 'enrolments'>, planId: string): boolean => {
  const e = enrolmentOf(c, planId);
  return !!e && !e.refund;
};

/** Students of `plan` with no live fee document for each instalment. */
export function unbilledCounts(plan: FeePlan, students: readonly Client[], invoices: readonly InvoiceRecord[]): number[] {
  const done = new Set(invoices.filter((i) => i.fee_plan_id === plan.id && i.status !== 'Cancelled' && !i.late_fee_for).map((i) => `${i.fee_instalment ?? 0}|${i.client?.id}`));
  const here = students.filter((s) => stillHere(s, plan.id));
  return plan.instalments.map((_x, k) => here.filter((s) => !done.has(`${k}|${s.id}`)).length);
}

/** What a student pays on each instalment, before GST, after concessions. */
export const instalmentAmounts = (plan: Pick<FeePlan, 'heads' | 'instalments'>, concessions?: Parameters<typeof applyConcessions>[1]): number[] =>
  plan.instalments.map((_x, k) => round2(applyConcessions(instalmentLines(plan, k), concessions).reduce((s, l) => s + l.amount - l.discount, 0)));

/** The same local day `n` months on; a short month ends on its last day. */
export function monthsOn(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(y, m - 1 + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** `2026-27` → `2027-28`; anything else is kept. */
export const nextYearLabel = (s: string): string => s.replace(/^(\d{4})-(\d{2})$/, (_m, a: string, b: string) => `${+a + 1}-${String((+b + 1) % 100).padStart(2, '0')}`);
