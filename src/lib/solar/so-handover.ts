/**
 * R22-C2 handover pack: what the customer gets at commissioning (customer, site, DISCOM, consumer no., capacity, serials,
 * DCR certificates, OEM warranties, the CMC terms, net meter, subsidy status, the installer's contacts). Pure: the model
 * only; the Installation view prints it (`escHtml`, A4, English + Hindi labels). Verify with your CA (SO15, SO35).
 */
import type { SolarJob } from '../../types/solar-r22';
import type { InstItem } from './so-install';

export interface Handover {
  serials: { item: string; role: string; list: string[] }[];
  lots: { item: string; cert: string; qty: number }[];
  warranty: [number | undefined, number | undefined, number | undefined];
  cmc?: { years: number; start: string; end: string };
  netMeter?: string;
  cfa: { expected: number; credited?: number; on?: string };
}

/** Serials grouped by item (panels first), DCR lots, warranties (typed, else the items' warranty months), CMC, subsidy. */
export function handoverModel(job: SolarJob, items: readonly (InstItem & { warranty_months?: number })[], cmc?: { start: string; end: string }, years = 5): Handover {
  const by = new Map(items.map((i) => [i.id, i]));
  const groups = new Map<string, { item: string; role: string; list: string[] }>();
  for (const s of [...(job.install?.serials ?? [])].sort((a, b) => (a.role === 'module' ? 0 : 1) - (b.role === 'module' ? 0 : 1))) {
    const g = groups.get(s.item_id) ?? { item: by.get(s.item_id)?.name ?? s.item_id, role: s.role, list: [] };
    g.list.push(s.serial);
    groups.set(s.item_id, g);
  }
  const months = (role: string) => {
    const m = job.install?.serials?.map((s) => (s.role === role ? by.get(s.item_id)?.warranty_months : undefined)).find((x) => x);
    return m ? Math.round((m / 12) * 10) / 10 : undefined;
  };
  const w = job.install?.warranty ?? {};
  return {
    serials: [...groups.values()],
    lots: (job.install?.dcr_lots ?? []).map((l) => ({ item: by.get(l.item_id)?.name ?? '', cert: l.cert_no, qty: l.qty })),
    warranty: [w.module ?? months('module'), w.perf, w.inverter ?? months('inverter')],
    cmc: cmc ? { years, ...cmc } : undefined,
    netMeter: job.stages.net_meter,
    cfa: { expected: job.cfa.expected, credited: job.cfa.credited_amount, on: job.stages.cfa_credited },
  };
}
