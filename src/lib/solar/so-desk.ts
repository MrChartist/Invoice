/**
 * Solar desk sums (pure): which part of the work a job is in, marking a stage done (its date, a subsidy amount, and the
 * job's status moving forward with it), the price agreed on the last quotation, and a payment put on the oldest bill
 * first. Nothing here is stored beyond the job's own fields. Working papers: verify with your CA.
 */
import type { InvoiceRecord } from '../../types/invoice';
import type { SoJobStatus, SolarJob, SoStage } from '../../types/solar-r22';
import { stageOf, stagesFor } from './so-job';

const r2 = (n: number) => Math.round(n * 100) / 100;

export const SO_PHASES = ['start', 'site', 'discom', 'subsidy', 'done'] as const;
export type SoPhase = (typeof SO_PHASES)[number];
const PHASE: Record<SoStage, SoPhase> = { survey: 'start', feasibility: 'start', agreement: 'start', material: 'site', installed: 'site', portal_upload: 'discom', inspection: 'discom', net_meter: 'discom', commissioned: 'discom', token: 'subsidy', cfa_credited: 'subsidy' };

/** Where the job is by the stage it waits for; finished when closed or with every stage dated. */
export function phaseOf(job: SolarJob): SoPhase {
  const { next } = stageOf(job);
  return job.status === 'closed' || !next ? 'done' : PHASE[next];
}

/** Stages dated and how many the job has. */
export function progress(job: SolarJob): { done: number; of: number } {
  const all = stagesFor(job);
  return { done: all.filter((s) => job.stages[s]).length, of: all.length };
}

const RANK: readonly SoJobStatus[] = ['lead', 'won', 'installed', 'commissioned', 'closed'];
/** The status the dated stages prove; never moves a job back, and a cancelled job stays cancelled. */
export function statusFor(job: Pick<SolarJob, 'status' | 'stages'>): SoJobStatus {
  const s = job.stages;
  const proved: SoJobStatus = s.commissioned ? 'commissioned' : s.installed ? 'installed' : s.agreement || s.material ? 'won' : 'lead';
  return job.status !== 'cancelled' && RANK.indexOf(proved) > RANK.indexOf(job.status) ? proved : job.status;
}

/** The job with `stage` dated (blank clears it); the e-token and the credit carry their amount. */
export function withStage(job: SolarJob, stage: SoStage, date: string, amount?: number): SolarJob {
  const next: SolarJob = { ...job, stages: { ...job.stages, [stage]: date || undefined } };
  const key = stage === 'token' ? 'token_amount' : stage === 'cfa_credited' ? 'credited_amount' : undefined;
  if (key) next.cfa = { ...job.cfa, [key]: date ? amount : undefined };
  return { ...next, status: statusFor(next) };
}

export interface SoContract { id: string; no: string; /** What was typed, on `basis`. */ amount: number; basis: 'inclusive' | 'exclusive'; total: number; kit?: { name: string; hsn?: string } }

/** The job's latest live quotation on the solar split: the price the bill starts from. */
export function contractOf(jobId: string, docs: readonly InvoiceRecord[]): SoContract | undefined {
  const d = docs.filter((x) => x.so?.job_id === jobId && x.doc_type === 'QUOTATION' && x.status !== 'Cancelled' && x.so.split)
    .sort((a, b) => b.issue_date.localeCompare(a.issue_date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0];
  if (!d) return undefined;
  const goods = d.items.find((it) => d.so?.lines?.[it.id]?.part === 'goods');
  const { basis, gross } = d.so!.split!;
  const total = Number(d.total) || 0;
  return { id: d.id, no: d.invoice_number, amount: basis === 'inclusive' ? total : gross, basis, total, kit: goods && { name: goods.name, hsn: goods.hsn } };
}

/** The job's live bills, oldest first. */
export const billsOf = (jobId: string, docs: readonly InvoiceRecord[]): InvoiceRecord[] =>
  docs.filter((d) => d.so?.job_id === jobId && d.status !== 'Cancelled' && d.status !== 'Draft' && ['INVOICE', 'TAX_INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE'].includes(d.doc_type ?? 'INVOICE'))
    .sort((a, b) => a.issue_date.localeCompare(b.issue_date));

/** `amount` over the open bills in order; what is left over is the caller's (kept on account). */
export function spreadPay(amount: number, open: readonly { id: string; no: string; due: number }[]): { bill_id: string; ref: string; amount: number }[] {
  let left = r2(amount);
  return open.flatMap((o) => {
    const a = r2(Math.min(left, Math.max(o.due, 0)));
    left = r2(left - a);
    return a > 0 ? [{ bill_id: o.id, ref: o.no, amount: a }] : [];
  });
}
