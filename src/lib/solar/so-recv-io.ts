/**
 * R22-C bridge to the AMC table and the books: the job's free CMC (one `amc_contracts` row per job, created at
 * commissioning, idempotent), visits and complaints on it, and the optional CMC provision journals (`saveVoucher`, class
 * "CMC provision", one per FY per job; SO15 ★). Verify with your CA.
 */
import './so-registry';
import { amcDb, type AmcContract, type AmcVisit } from '../amc';
import { localDb } from '../localDb';
import { chartOf, loadUserAccounts, saveUserAccount } from '../ledger/accounts';
import { rupeesToPaise, saveVoucher } from '../ledger/vouchers';
import type { SolarJob } from '../../types/solar-r22';
import { loadSolarJobs, saveSolarJob } from './so-save';
import { soDefaultsFor } from './so-settings';
import { cmcDraft, cmcOfJob } from './so-cmc';
import { provisionPlan } from './so-provision';
import { SO_CMC } from './so-shared';

const settings = () => soDefaultsFor(localDb.settings.get().solar_kind);

/** The job's CMC, created once its commissioning date is typed (`created` false when it already existed or cannot exist yet). */
export function ensureCmc(job: SolarJob): { cmc: AmcContract | null; created: boolean } {
  const had = cmcOfJob(job.id, amcDb.all());
  const s = settings();
  const draft = had ? null : cmcDraft(job, localDb.clients.getAll().find((c) => c.id === job.client_id)?.name ?? '', s.cmc_years, s.cmc_visits);
  const cmc = had ?? (draft && amcDb.save(draft));
  if (cmc && job.cmc_id !== cmc.id) {
    try { saveSolarJob({ ...job, cmc_id: cmc.id }); } catch { /* the link is derived from `so.job_id` too */ }
  }
  return { cmc: cmc || null, created: !had && !!cmc };
}

/** Log a visit or a complaint (a complaint uses up no scheduled visit). */
export function addCmcVisit(id: string, v: AmcVisit): AmcContract {
  const c = amcDb.all().find((x) => x.id === id);
  if (!c || !/^\d{4}-\d{2}-\d{2}$/.test(v.date)) throw new Error('-');
  return amcDb.save({ ...c, visits: [...(c.visits ?? []), v].sort((a, b) => a.date.localeCompare(b.date)) });
}

/** Mark the complaint at `index` resolved on `date`. */
export function resolveComplaint(id: string, index: number, date: string): AmcContract {
  const c = amcDb.all().find((x) => x.id === id)!;
  return amcDb.save({ ...c, visits: c.visits.map((v, i) => (i === index ? { ...v, resolved: date } : v)) });
}

const ledger = (name: string, group: string, from: number): string => {
  const chart = chartOf(loadUserAccounts());
  const hit = chart.find((a) => a.name.trim().toLowerCase() === name.toLowerCase());
  if (hit) return hit.id;
  let n = from;
  while (chart.some((a) => a.code === String(n))) n++;
  return saveUserAccount({ code: String(n), name, group }).id;
};

/** Post every provision step of the job due by `upTo` not yet posted (off without a rate); returns the journals posted. */
export function postCmcProvision(job: SolarJob, billDate: string, upTo = billDate): number {
  const s = settings();
  const prov = job.cmc_prov ?? { amount: 0, start: job.stages.commissioned ?? billDate, posted: {} };
  const plan = provisionPlan(job.dc_kwp, job.cmc_prov ? job.cmc_prov.amount / (job.dc_kwp || 1) : s.cmc_provision_per_kwp, billDate, prov.start, s.cmc_years);
  if (!plan) return 0;
  const posted = { ...prov.posted };
  const due = plan.filter((x) => x.date <= upTo && !posted[x.key]);
  if (!due.length) return 0;
  const exp = ledger(SO_CMC.expense, 'INDIRECT_EXPENSES', 6390);
  const pro = ledger(SO_CMC.provision, 'PROVISIONS', 2510);
  try {
    for (const st of due) {
      const p = rupeesToPaise(st.amount);
      const [dr, cr] = st.key === 'create' ? [exp, pro] : [pro, exp];
      posted[st.key] = saveVoucher({ type: 'JOURNAL', date: st.date, voucher_class: SO_CMC.cls, narration: `${SO_CMC.cls}${st.key === 'create' ? '' : ` released (FY ${st.key})`}: solar job ${job.discom} ${job.consumer_no}, ${job.dc_kwp} kWp (SO15; verify with your CA)`, lines: [{ account_id: dr, dr: p, cr: 0 }, { account_id: cr, dr: 0, cr: p }] }).id;
    }
  } finally {
    // A journal that went through is recorded even when a later one is refused (period lock, rights), so it never posts twice.
    if (Object.keys(posted).length > Object.keys(prov.posted).length) saveSolarJob({ ...job, cmc_prov: { amount: plan[0].amount, start: prov.start, posted } });
  }
  return Object.keys(posted).length - Object.keys(prov.posted).length;
}

/** Releases due by `today` on every job with a provision. */
export const postCmcReleases = (today: string): number => loadSolarJobs().filter((j) => j.cmc_prov?.posted.create).reduce((n, j) => n + postCmcProvision(j, j.cmc_prov!.start, today), 0);
