/**
 * R22-A2 pure rules of a solar job (`solar_jobs`): cleaning, validation (the DISCOM connection and the portal
 * application are unique among live jobs; a second system on one connection is allowed with a reason, 5(n)),
 * special-category State from the site's State code (5(g)), stage-order hints, "stuck" stages, the pipeline and the
 * derived billed / received state (from live documents with `so.job_id`, never stored). No storage access: the save
 * module (`so-save.ts`) and the views pass the data in. Working papers — verify with your CA (SO10–SO13).
 */
import { soT, soList } from '../../i18n/areas/solar-r22a';
import { PMSG_SPECIAL_STATES, soAt } from '../solar-rules';
import type { SoGrid, SolarJob, SoJobStatus, SoScheme, SoSegment, SoStage } from '../../types/solar-r22';
import { SO_STAGES } from './so-shared';

export const SO_SEGMENTS = ['home', 'rwa', 'ci', 'pump', 'other'] as const satisfies readonly SoSegment[];
export const SO_SCHEMES = ['pmsg', 'state', 'kusum', 'none'] as const satisfies readonly SoScheme[];
export const SO_GRIDS = ['net', 'gross', 'net_billing', 'behind_meter', 'off_grid'] as const satisfies readonly SoGrid[];
/** On the roof: by its date, or by a status set by hand (older jobs carry no dates). */
export const isInstalled = (j: Pick<SolarJob, 'status' | 'stages'>): boolean => !!(j.stages.installed || j.stages.commissioned) || j.status === 'installed' || j.status === 'commissioned';
export const SO_STATUSES = ['lead', 'won', 'installed', 'commissioned', 'closed', 'cancelled'] as const satisfies readonly SoJobStatus[];

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const r2 = (n: number) => Math.round(n * 100) / 100;
const fmtDate = (d: string) => d.split('-').reverse().join('/');

/** Special-category State / UT (5(g)) by the GST State code of the site. */
export function specialFor(stateCode: string, date: string): boolean {
  return (soAt(PMSG_SPECIAL_STATES, date)?.value ?? []).includes(stateCode.trim().padStart(2, '0'));
}

/** A blank job for "New job" (special category follows the State until the user changes it). */
export function blankJob(date: string, stateCode = ''): Omit<SolarJob, 'id'> {
  return {
    date, client_id: '', site: { address: '', state_code: stateCode }, discom: '', consumer_no: '', segment: 'home', scheme: 'pmsg',
    special_category: stateCode ? specialFor(stateCode, date) : false, dc_kwp: 0, grid: 'net', stages: {}, cfa: { expected: 0, to: 'consumer' }, status: 'lead',
  };
}

/** Trims text, keeps three decimals of kWp, drops blank stage dates and empty optional blocks. */
export function cleanJob<T extends SolarJob>(j: T): T {
  const stages = Object.fromEntries(Object.entries(j.stages ?? {}).filter(([k, v]) => (SO_STAGES as readonly string[]).includes(k) && /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')))) as SolarJob['stages'];
  return {
    ...j,
    site: { address: (j.site?.address ?? '').trim(), state_code: (j.site?.state_code ?? '').trim() },
    discom: (j.discom ?? '').trim(),
    consumer_no: (j.consumer_no ?? '').trim(),
    portal_app_no: j.portal_app_no?.trim() || undefined,
    dup_reason: j.dup_reason?.trim() || undefined,
    dc_kwp: r3(Number(j.dc_kwp) || 0),
    cfa: { ...j.cfa, expected: r2(Number(j.cfa?.expected) || 0) },
    loan: j.loan?.lender?.trim() ? { ...j.loan, lender: j.loan.lender.trim(), amount: r2(Number(j.loan.amount) || 0) } : undefined,
    stages,
  };
}

const live = (j: SolarJob) => j.status !== 'cancelled';
const sameText = (a?: string, b?: string) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** Errors block the save; hints show beside it (stage order, inverter vs DC capacity). */
export function validateJob(job: SolarJob, all: readonly SolarJob[]): { errors: string[]; hints: string[] } {
  const errors: string[] = [];
  if (!job.client_id) errors.push(soT('eClient'));
  if (!job.site.address || !/^\d{1,2}$/.test(job.site.state_code)) errors.push(soT('eSite'));
  if (!job.discom || !job.consumer_no) errors.push(soT('eDiscom'));
  if (!(job.dc_kwp > 0) || r3(job.dc_kwp) !== job.dc_kwp) errors.push(soT('eKwp'));
  const others = all.filter((o) => o.id !== job.id && live(o));
  if (live(job)) {
    const dup = others.find((o) => sameText(o.discom, job.discom) && sameText(o.consumer_no, job.consumer_no));
    if (dup && !job.dup_reason) errors.push(soT('eDup', { d: job.discom, c: job.consumer_no, date: fmtDate(dup.date) }));
    if (job.portal_app_no && others.some((o) => sameText(o.portal_app_no, job.portal_app_no))) errors.push(soT('ePortal', { n: job.portal_app_no }));
  }
  const hints = stageOrderHints(job.stages);
  if (job.inverter_kw && job.inverter_kw !== job.dc_kwp) hints.push(soT('hInverter'));
  return { errors, hints };
}

const stageName = (s: SoStage) => soList('stageList', SO_STAGES, s);

/** "B is dated before A" for every later stage dated before an earlier one (a hint, never a block). */
export function stageOrderHints(stages: SolarJob['stages']): string[] {
  const out: string[] = [];
  let last: { s: SoStage; d: string } | null = null;
  for (const s of SO_STAGES) {
    const d = stages[s];
    if (!d) continue;
    if (last && d < last.d) out.push(soT('hOrder', { a: stageName(last.s), b: stageName(s) }));
    if (!last || d >= last.d) last = { s, d };
  }
  return out;
}

/**
 * The stages this job goes through: no portal upload without a scheme, no e-token or credit when no subsidy is expected,
 * no DISCOM inspection or net meter off the grid. A stage that has a date always stays.
 */
export function stagesFor(job: Pick<SolarJob, 'stages' | 'scheme' | 'grid' | 'cfa'>): SoStage[] {
  const skip = new Set<SoStage>([
    ...(job.scheme === 'none' ? (['portal_upload'] as const) : []),
    ...(job.scheme === 'none' || !(job.cfa.expected > 0) ? (['token', 'cfa_credited'] as const) : []),
    ...(job.grid === 'off_grid' ? (['inspection', 'net_meter'] as const) : []),
  ]);
  return SO_STAGES.filter((s) => !skip.has(s) || job.stages[s]);
}

/** The last stage reached (by order) and the next one waiting, or none when every stage is dated. */
export function stageOf(job: Pick<SolarJob, 'stages' | 'scheme' | 'grid' | 'cfa'>): { reached?: SoStage; next?: SoStage; since?: string } {
  let reached: SoStage | undefined;
  const stages = stagesFor(job);
  for (const s of stages) if (job.stages[s]) reached = s;
  const i = reached ? stages.indexOf(reached) : -1;
  return { reached, next: stages[i + 1], since: reached ? job.stages[reached] : undefined };
}

/** Days `next` has waited since the last stage (or the booking), when that is longer than its typical days. */
export function stuckFor(job: SolarJob, today: string, days: Partial<Record<SoStage, number>>): { stage: SoStage; days: number } | null {
  if (job.status === 'cancelled' || job.status === 'closed') return null;
  const { next, since } = stageOf(job);
  if (!next) return null;
  const from = since ?? job.date;
  const waited = Math.round((Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1, +today.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86400000);
  const limit = days[next];
  return limit !== undefined && waited > limit ? { stage: next, days: waited } : null;
}

/** What a document needs for the derived money state of a job. */
export type SoDoc = { so?: { job_id?: string }; doc_type?: string; status?: string; total?: number; amount_paid?: number; tds_amount?: number };
const REVENUE = new Set(['INVOICE', 'TAX_INVOICE', 'DEBIT_NOTE', 'BILL_OF_SUPPLY']);
const isLive = (d: SoDoc) => d.status !== 'Draft' && d.status !== 'Cancelled';

/** Billed (revenue documents less credit notes), received and due of each job, from live documents with `so.job_id`. */
export function jobMoney(docs: readonly SoDoc[]): Map<string, { billed: number; paid: number; due: number }> {
  const out = new Map<string, { billed: number; paid: number; due: number }>();
  const tds = new Map<string, number>();
  for (const d of docs) {
    const id = d.so?.job_id;
    if (!id || !isLive(d)) continue;
    const type = d.doc_type ?? 'INVOICE';
    const sign = REVENUE.has(type) ? 1 : type === 'CREDIT_NOTE' ? -1 : 0;
    if (!sign) continue;
    const m = out.get(id) ?? { billed: 0, paid: 0, due: 0 };
    m.billed = r2(m.billed + sign * (Number(d.total) || 0));
    if (sign > 0) m.paid = r2(m.paid + (Number(d.amount_paid) || 0));
    // TDS the customer withholds settles that part of the bill (never paid to us), as Receivables has it.
    if (sign > 0) tds.set(id, r2((tds.get(id) ?? 0) + Math.max(Number(d.tds_amount) || 0, 0)));
    m.due = r2(m.billed - m.paid - (tds.get(id) ?? 0));
    out.set(id, m);
  }
  return out;
}

/** True when a live document names the job (the delete guard: cancel the documents first). */
export const jobHasDocuments = (jobId: string, docs: readonly SoDoc[]) => docs.some((d) => d.so?.job_id === jobId && d.status !== 'Cancelled');

export interface SoFilter { scheme?: string; segment?: string; discom?: string; month?: string; status?: string }

export function filterJobs(jobs: readonly SolarJob[], f: SoFilter): SolarJob[] {
  return jobs
    .filter((j) => (!f.scheme || j.scheme === f.scheme) && (!f.segment || j.segment === f.segment) && (!f.discom || sameText(j.discom, f.discom)) && (!f.month || j.date.startsWith(f.month)) && (!f.status || j.status === f.status))
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : b.date.localeCompare(a.date)));
}

/** The pipeline by the stage each live job has reached: count, kWp, billed and subsidy expected. */
export function pipeline(jobs: readonly SolarJob[], money: Map<string, { billed: number }>): { stage: SoStage | 'booked'; count: number; kwp: number; billed: number; cfa: number }[] {
  const rows = new Map<SoStage | 'booked', { count: number; kwp: number; billed: number; cfa: number }>();
  for (const j of jobs) {
    if (!live(j)) continue;
    const k = stageOf(j).reached ?? 'booked';
    const r = rows.get(k) ?? { count: 0, kwp: 0, billed: 0, cfa: 0 };
    r.count += 1;
    r.kwp = r3(r.kwp + j.dc_kwp);
    r.billed = r2(r.billed + (money.get(j.id)?.billed ?? 0));
    r.cfa = r2(r.cfa + (j.cfa.credited_amount === undefined ? j.cfa.expected : 0));
    rows.set(k, r);
  }
  return (['booked', ...SO_STAGES] as const).filter((k) => rows.has(k)).map((k) => ({ stage: k, ...rows.get(k)! }));
}
