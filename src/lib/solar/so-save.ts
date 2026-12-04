/**
 * R22-A2 writes of `solar_jobs` (`doc.create`, period-locked by the booking `date`, audited row by row). A row removed
 * by `setTable` goes to the recycle bin. A job is not a numbered document (Round 22 adds no series). Deleting a job a
 * live document names is refused: cancel the documents first. Pure rules live in `so-job.ts`.
 */
import './so-registry';
import { generateId, getTable, setTable, KEYS } from '../storage';
import { requireAccess } from '../access';
import { assertUnlocked } from '../period-lock';
import { soT } from '../../i18n/areas/solar-r22a';
import type { SoInstall, SolarJob } from '../../types/solar-r22';
import type { StockItem } from '../inventory';
import { cleanJob, jobHasDocuments, validateJob, type SoDoc } from './so-job';
import { SO_TABLES } from './so-shared';
import { applyInstall, cleanInstall, installCheck, type InstItem } from './so-install';

export const loadSolarJobs = (): SolarJob[] => getTable<SolarJob>(SO_TABLES.jobs).filter((j) => j && typeof j.id === 'string' && typeof j.date === 'string');
const lockOf = (j: Pick<SolarJob, 'id' | 'date'>) => ({ id: j.id, issue_date: j.date, invoice_number: `solar-job:${j.id}` });

/** Add / edit a job (`doc.create`). Throws the first error; returns the job and its hints. */
export function saveSolarJob(input: Omit<SolarJob, 'id' | 'updated_at'> & { id?: string }): { job: SolarJob; hints: string[] } {
  requireAccess('doc.create');
  const all = loadSolarJobs();
  const prev = input.id ? all.find((j) => j.id === input.id) : undefined;
  if (prev) assertUnlocked(lockOf(prev), 'edit');
  const now = new Date().toISOString();
  const job = cleanJob({ ...prev, ...input, id: prev?.id ?? generateId(), created_at: prev?.created_at ?? now, updated_at: now } as SolarJob);
  const { errors, hints } = validateJob(job, all);
  if (errors.length) throw new Error(errors[0]);
  assertUnlocked(lockOf(job), prev ? 'edit' : 'create');
  setTable(SO_TABLES.jobs, prev ? all.map((j) => (j.id === job.id ? job : j)) : [...all, job]);
  return { job, hints };
}

/** Delete a job that no live document names (`so.job_id`); the row goes to the recycle bin. */
export function deleteSolarJob(id: string): void {
  requireAccess('doc.create');
  const all = loadSolarJobs();
  const j = all.find((x) => x.id === id);
  if (!j) throw new Error(soT('eNoJob'));
  if (jobHasDocuments(id, getTable<SoDoc>(KEYS.invoices))) throw new Error(soT('eBilled'));
  // QA26 W6: an advance received for the job (refund or re-tag it first) keeps the job.
  if (getTable<{ so?: { job_id?: string } }>('advances').some((a) => a?.so?.job_id === id)) throw new Error(soT('eBilled'));
  assertUnlocked(lockOf(j), 'delete');
  setTable(SO_TABLES.jobs, all.filter((x) => x.id !== id));
}

/** QA26 W4: tag a stock item as a solar component (`StockItem.so`: role, Wp, DCR) so a kit's kWp reads from its BOM. */
export function tagSolarItem(itemId: string, so: StockItem['so']): void {
  requireAccess('master.edit');
  const all = getTable<StockItem>('stock_items');
  if (!all.some((i) => i.id === itemId)) return;
  setTable('stock_items', all.map((i) => (i.id === itemId ? ({ ...i, so: so?.role ? so : undefined } as StockItem) : i)));
}

/** R22-C1: Save the installation record on the job (errors throw; returns the hints). */
export function saveInstall(job: SolarJob, raw: SoInstall, items: readonly InstItem[], known?: (itemId: string, serial: string) => boolean): { job: SolarJob; hints: string[] } {
  const ins = cleanInstall(raw);
  const r = installCheck(job, ins, items, known);
  if (r.errors.length) throw new Error(r.errors[0]);
  return { job: saveSolarJob(applyInstall(job, ins, r.nonDcr)).job, hints: r.hints };
}
