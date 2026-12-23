/**
 * R22-B pure money rules of solar jobs: the tax on an advance on the service share only (B1, N 66/2017: no tax on the
 * goods share of an advance; SO8), what the milestone plan makes due by the stages reached, the subsidy / loan tracker
 * row of a job (B2: "waiting for subsidy" vs overdue, CFA expected by inspection + 15 days, collect after credit, the
 * loan case, e-token mismatch) and the money pipeline buckets (B3). No storage access. Verify with your CA (SO8–SO10, SO31).
 */
import { isInstalled } from './so-job';
import { PMSG_PROCESS_RULES, SOLAR_SPLIT_RULES, soAt } from '../solar-rules';
import type { SolarJob, SolarSettings, SoStage } from '../../types/solar-r22';

const r2 = (n: number) => Math.round(n * 100) / 100;
const day = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10));
export const addDays = (d: string, n: number) => new Date(day(d) + n * 86400000).toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / 86400000);

/** B1: an advance of `amount` (GST inclusive) for a solar contract: the share taxed, its rate and the tax in it. */
export function soAdvanceTax(amount: number, date: string): { share: number; rate: number; service: number; tax: number } | null {
  const v = soAt(SOLAR_SPLIT_RULES, date)?.value;
  if (!v || v.goods_pct === null) return null;
  const share = r2(1 - v.goods_pct / 100);
  const service = r2(amount * share);
  return { share, rate: v.svc_rate, service, tax: r2((service * v.svc_rate) / (100 + v.svc_rate)) };
}

/** The stage each milestone waits for, by position (booking, material, commissioning; later ones at commissioning). */
const MILESTONE_STAGES: readonly (SoStage | undefined)[] = [undefined, 'material', 'commissioned'];

/** B1: due now by the milestone plan = contract × Σ % of the milestones reached, less what was received. */
export function milestonesDue(job: Pick<SolarJob, 'stages'>, plan: NonNullable<SolarSettings['milestones']>, contract: number, received: number): { reached: string[]; due: number } {
  const reached = plan.filter((_, i) => { const s = MILESTONE_STAGES[Math.min(i, 2)]; return !s || !!job.stages[s]; });
  const pct = reached.reduce((t, m) => t + m.pct, 0);
  return { reached: reached.map((m) => m.label), due: r2(Math.max(0, (contract * pct) / 100 - received)) };
}

export interface SubsidyRow {
  expected: number;
  /** Inspection approval + CFA days (R7, P 6(t)). */
  expectedBy?: string;
  late: boolean;
  credited?: { amount: number; on?: string };
  /** Open balance shown as "Waiting for subsidy" (not overdue) until the CFA is credited. */
  waiting: number;
  overdue: number;
  /** Collect from the customer once the CFA is credited (collect-after-subsidy, no loan). */
  collect?: { amount: number; on?: string };
  /** A loan: the CFA goes to the loan account, nothing to collect from the customer (SO31). */
  loan: boolean;
  /** e-token amount differs from the CFA expected. */
  mismatch?: number;
}

/** B2: a job's subsidy row from its derived due (`jobMoney`) on `today`. */
export function subsidyRow(job: SolarJob, due: number, collectAfter: boolean, today: string): SubsidyRow {
  const expected = job.cfa.expected;
  const insp = job.stages.inspection;
  const days = soAt(PMSG_PROCESS_RULES, insp ?? job.date)?.value.cfa_days;
  const expectedBy = insp && days !== undefined ? addDays(insp, days) : undefined;
  const credited = job.cfa.credited_amount !== undefined ? { amount: job.cfa.credited_amount, on: job.stages.cfa_credited } : undefined;
  const loan = !!job.loan || job.cfa.to === 'loan';
  const holds = collectAfter && !loan && job.scheme !== 'none' && expected > 0;
  const waiting = holds && !credited ? r2(Math.min(Math.max(due, 0), expected)) : 0;
  const collect = holds && credited && due > 0 ? { amount: r2(Math.min(due, credited.amount)), on: credited.on } : undefined;
  const mismatch = job.cfa.token_amount !== undefined && r2(job.cfa.token_amount - expected) !== 0 ? r2(job.cfa.token_amount - expected) : undefined;
  return { expected, expectedBy, late: !!expectedBy && !credited && today > expectedBy, credited, waiting, overdue: r2(Math.max(due, 0) - waiting), collect, loan, mismatch };
}

export type MoneyBucket = 'booked' | 'unbilled' | 'unpaid' | 'subsidy' | 'inspection' | 'net_meter';
export const MONEY_BUCKETS: readonly MoneyBucket[] = ['booked', 'unbilled', 'unpaid', 'subsidy', 'inspection', 'net_meter'];

/** B3: ₹ by stage (a job sits in every bucket that applies): count, kWp and amount (due / subsidy). */
export function moneyBuckets(jobs: readonly SolarJob[], money: Map<string, { billed: number; due: number }>, collectAfter: boolean, today: string, inspDays: number): Record<MoneyBucket, { count: number; kwp: number; amount: number }> {
  const out = Object.fromEntries(MONEY_BUCKETS.map((b) => [b, { count: 0, kwp: 0, amount: 0 }])) as Record<MoneyBucket, { count: number; kwp: number; amount: number }>;
  const add = (b: MoneyBucket, j: SolarJob, amt: number) => { const o = out[b]; o.count += 1; o.kwp = Math.round((o.kwp + j.dc_kwp) * 1000) / 1000; o.amount = r2(o.amount + amt); };
  for (const j of jobs) {
    if (j.status === 'cancelled' || j.status === 'closed') continue;
    const m = money.get(j.id) ?? { billed: 0, due: 0 };
    const s = j.stages;
    if (!m.billed) add(isInstalled(j) ? 'unbilled' : 'booked', j, 0);
    const row = subsidyRow(j, m.due, collectAfter, today);
    if (row.overdue > 0) add('unpaid', j, row.overdue);
    if (row.waiting > 0 || (!row.credited && j.cfa.expected > 0 && s.inspection)) add('subsidy', j, row.waiting || j.cfa.expected);
    if (s.portal_upload && !s.inspection && daysBetween(s.portal_upload, today) > inspDays) add('inspection', j, 0);
    if (s.inspection && !s.net_meter) add('net_meter', j, 0);
  }
  return out;
}
