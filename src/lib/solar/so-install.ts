/**
 * R22-C1 installation record (`solar_jobs.install`): panel serials (count = the job's panel count, a serial typed twice
 * is refused), inverter serials, DCR certificate per lot, the ALMM List-II hint for CFA installations commissioned from
 * 1 Jun 2026 (R10, SO14), the checklist (`SO_CHECKS`). A non-DCR panel (`StockItem.so.dcr === false`) on a PM Surya Ghar
 * job zeroes the subsidy estimate with the reason (5(m)). Pure (`so-save.ts` `saveInstall` writes); stock is checked by the caller
 * (`so-stock-io.ts` `serialKnown`). Hints never block. Verify with your CA (SO13, SO14, SO35).
 */
import { soCList, soCT } from '../../i18n/areas/solar-r22c';
import { ALMM_CELL_RULES, soAt } from '../solar-rules';
import type { SoInstall, SoItem, SolarJob } from '../../types/solar-r22';
import { cfaFor } from './so-cfa';
import { SO_CHECKS } from './so-shared';

export type InstItem = { id: string; name: string; so?: SoItem; track_serials?: boolean };
const K = (s: string) => s.trim().toUpperCase();
const few = (l: readonly string[]) => l.slice(0, 5).join(', ') + (l.length > 5 ? ' …' : '');

/** Trimmed serials (blanks dropped), lots with a certificate and panels, ticks kept as typed. */
export function cleanInstall(i: SoInstall): SoInstall {
  return {
    ...i,
    serials: (i.serials ?? []).map((s) => ({ ...s, serial: s.serial.trim() })).filter((s) => s.serial && s.item_id),
    dcr_lots: (i.dcr_lots ?? []).map((l) => ({ ...l, cert_no: l.cert_no.trim(), qty: Number(l.qty) || 0 })).filter((l) => l.cert_no && l.qty > 0),
  };
}

/** The serials of a role (all when none). */
export const serialsOf = (i: SoInstall | undefined, role?: string): string[] => (i?.serials ?? []).filter((s) => !role || s.role === role).map((s) => s.serial);

/** Errors (block the save) and hints; `nonDcr` when a panel item used is marked not DCR. */
export function installCheck(job: SolarJob, ins: SoInstall, items: readonly InstItem[], known?: (itemId: string, serial: string) => boolean): { errors: string[]; hints: string[]; nonDcr: boolean } {
  const errors: string[] = [];
  const hints: string[] = [];
  const by = new Map(items.map((i) => [i.id, i]));
  const all = ins.serials ?? [];
  const seen = new Set<string>();
  const dup = all.filter((s) => (seen.has(K(s.serial)) ? true : (seen.add(K(s.serial)), false))).map((s) => s.serial);
  if (dup.length) errors.push(soCT('eDup', { s: few(dup) }));
  const mods = all.filter((s) => s.role === 'module');
  const c = job.modules?.count ?? 0;
  if (c && mods.length > c) errors.push(soCT('eCount', { n: mods.length, c }));
  else if (c && mods.length < c) hints.push(soCT('hCount', { n: mods.length, c }));
  const out = known ? all.filter((s) => by.get(s.item_id)?.track_serials && !known(s.item_id, s.serial)).map((s) => s.serial) : [];
  if (out.length) hints.push(soCT('hStock', { s: few(out) }));
  const used = [...new Set([...mods.map((s) => s.item_id), ...(ins.dcr_lots ?? []).map((l) => l.item_id)])].map((id) => by.get(id)).filter((x): x is InstItem => !!x);
  const nonDcr = used.some((i) => i.so?.dcr === false);
  if (job.scheme === 'pmsg') {
    if (nonDcr) hints.push(soCT('hDcr'));
    const lots = (ins.dcr_lots ?? []).reduce((s, l) => s + l.qty, 0);
    const n = Math.max(mods.length, c);
    if (n && lots < n) hints.push(soCT('hLots', { n: lots, c: n }));
    const day = job.stages.commissioned ?? ins.date ?? '';
    const almm = used.filter((i) => i.so?.almm !== 'list1_2').map((i) => i.name);
    if (day && soAt(ALMM_CELL_RULES, day) && almm.length) hints.push(soCT('hAlmm', { m: few(almm) }));
  }
  const open = SO_CHECKS.filter((k) => !ins.checks?.[k]);
  if (open.length) hints.push(soCT('hChecks', { l: open.map((k) => soCList('checks', SO_CHECKS, k)).join(', ') }));
  return { errors, hints, nonDcr };
}

/** The job with its installation record; a non-DCR panel on a PM Surya Ghar job marks the job and zeroes its estimate. */
export function applyInstall(job: SolarJob, ins: SoInstall, nonDcr: boolean): SolarJob {
  const next: SolarJob = { ...job, install: ins };
  if (!nonDcr || job.non_dcr) return next;
  next.non_dcr = true;
  if (job.scheme === 'pmsg') next.cfa = { ...job.cfa, expected: cfaFor(next, job.stages.commissioned ?? job.date).amount };
  return next;
}
