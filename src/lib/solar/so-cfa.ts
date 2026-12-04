/**
 * R22-A3 PM Surya Ghar subsidy (CFA) estimate and the kWp of a system kit. Pure: the views pass the job, items and BOMs.
 * Homes: first 2 kW at `first2`, the third at `next1`, nothing beyond 3 kW; capacity already subsidised on the connection
 * counts towards the 3 kW (5(n)). RWA / GHS common facilities: `min(houses × 3, DC kWp, 500)` at the RWA rate (5(h)).
 * Zero, with the reason, outside the scheme, off-grid (6(o)), with a non-DCR panel (5(m)) or outside the rule rows.
 * An estimate: verify with your CA (SO11–SO13).
 */
import { PMSG_CFA_RULES, soAt } from '../solar-rules';
import type { SolarJob } from '../../types/solar-r22';
import type { Bom } from '../../types/manufacturing';

export type CfaReason = 'scheme' | 'off_grid' | 'non_dcr' | 'segment' | 'date' | 'used';
export interface CfaResult { amount: number; kw: number; reason?: CfaReason }
type CfaJob = Pick<SolarJob, 'scheme' | 'segment' | 'grid' | 'non_dcr' | 'dc_kwp' | 'special_category' | 'households' | 'prior_cfa_kw'>;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function cfaFor(job: CfaJob, date: string): CfaResult {
  const zero = (reason: CfaReason): CfaResult => ({ amount: 0, kw: 0, reason });
  if (job.scheme !== 'pmsg') return zero('scheme');
  if (job.grid === 'off_grid') return zero('off_grid');
  if (job.non_dcr) return zero('non_dcr');
  const rule = soAt(PMSG_CFA_RULES, date);
  if (!rule) return zero('date');
  const v = rule.value;
  const sp = job.special_category;
  if (job.segment === 'rwa') {
    const kw = r3(Math.max(0, Math.min((job.households ?? 0) * v.kw_per_house, job.dc_kwp, v.rwa_cap_kw)));
    return { amount: Math.round(kw * (sp ? v.rwa_special : v.rwa_per_kw)), kw };
  }
  if (job.segment !== 'home') return zero('segment');
  const [a, b] = sp ? v.special : [v.first2, v.next1];
  const slab = (kw: number) => Math.min(kw, 2) * a + Math.max(0, Math.min(kw, v.cap_kw) - 2) * b;
  const prior = Math.max(0, job.prior_cfa_kw ?? 0);
  const total = Math.min(prior + Math.max(0, job.dc_kwp), v.cap_kw);
  const kw = r3(Math.max(0, total - Math.min(prior, v.cap_kw)));
  if (!(kw > 0)) return zero('used');
  return { amount: Math.round(slab(total) - slab(Math.min(prior, v.cap_kw))), kw };
}

/** kWp of a kit from its module components (count × Wp ÷ 1,000) through its default BOM; 0 when none is tagged. */
export function kitKwp(kitId: string, items: readonly { id: string; so?: { role: string; wp?: number } }[], boms: readonly Bom[]): number {
  const bom = boms.find((b) => b.item_id === kitId && b.is_default) ?? boms.find((b) => b.item_id === kitId);
  if (!bom) return 0;
  const byId = new Map(items.map((i) => [i.id, i]));
  const per = Math.max(1, Number(bom.batch_qty) || 1);
  return r3(bom.components.reduce((s, c) => {
    const it = byId.get(c.item_id);
    return it?.so?.role === 'module' && it.so.wp ? s + (c.qty / per) * it.so.wp / 1000 : s;
  }, 0));
}
