/**
 * R22-C3 the free 5-year CMC of a PM Surya Ghar vendor (guideline 7(d), R8, SO15): at commissioning a job gets ONE row of
 * the existing `amc_contracts` table (`value: 0`, from the commissioning date for `cmc_years`, `cmc_visits` visits a year,
 * `AmcContract.so = { job_id, kind: 'cmc' }`), so the AMC reminders, Dashboard tile and renewal work unchanged. A
 * complaint is a visit with `kind: 'complaint'` and a `resolved` date; it uses up no scheduled visit (`amc.ts`). Pure:
 * `so-recv-io.ts` writes. Verify with your CA (SO15–SO17).
 */
import { shiftDay } from '../dates';
import { CMC_RENEWAL_HINTS, soAt } from '../solar-rules';
import type { AmcContract } from '../amc';
import type { SolarJob } from '../../types/solar-r22';

/** `YYYY-MM-DD` plus whole years (29 Feb → 1 Mar in a common year). */
export const addYears = (d: string, n: number): string => {
  const [y, m, dd] = d.split('-');
  return m === '02' && dd === '29' ? `${+y + n}-03-01` : `${+y + n}-${m}-${dd}`;
};

/** The CMC of a job (one per job, cancelled or not). */
export const cmcOfJob = (jobId: string, all: readonly AmcContract[]): AmcContract | undefined => all.find((c) => c.so?.job_id === jobId);

/** The CMC a commissioned job gets (null before the commissioning date is typed). */
export function cmcDraft(job: SolarJob, client: string, years: number, visits: number): Omit<AmcContract, 'id'> | null {
  const start = job.stages.commissioned;
  if (!start) return null;
  return {
    client_name: client || job.consumer_no, client_id: job.client_id, title: `Solar CMC ${job.dc_kwp} kWp (${job.discom} ${job.consumer_no})`,
    start, end: shiftDay(addYears(start, years), -1), value: 0, visits_per_year: visits, visits: [], so: { job_id: job.id, kind: 'cmc' },
    notes: 'Free CMC from commissioning (PM Surya Ghar guideline 7(d)); verify with your CA.',
  };
}

/** Complaints not yet resolved, with their index in `visits`. */
export const openComplaints = (c: AmcContract): number[] => (c.visits ?? []).flatMap((v, i) => (v.kind === 'complaint' && !v.resolved ? [i] : []));

/** GST rate of a paid AMC after the free CMC (a hint, SO16). */
export const renewalRate = (date: string): number => soAt(CMC_RENEWAL_HINTS, date)?.value.rate ?? 18;
