/**
 * R22-C bridge to stock: which serials the stock engine knows (in stock or sold, `stock-tracking.ts`) for the
 * installation check, and the OEM warranty swap (SO17): the new panel / inverter goes out to the site and the old one
 * comes back, two stock moves at no value (stock count unchanged), and the job's serial list swaps the serial.
 */
import './so-registry';
import { generateId } from '../storage';
import { stockDb, type StockMove } from '../inventory';
import { loadTracking, serialKey } from '../stock-tracking';
import type { SolarJob } from '../../types/solar-r22';
import { saveSolarJob } from './so-save';
import { soCT } from '../../i18n/areas/solar-r22c';

/** True when the stock engine has the serial on the item (in stock or already sold). */
export function serialKnown(): (itemId: string, serial: string) => boolean {
  const t = loadTracking();
  return (itemId, serial) => !!t.get(itemId)?.serials.some((s) => serialKey(s.serial) === serialKey(serial));
}

/** Warranty swap on a job: `out` (at the site) comes back, `in` goes to the site; both moves at no value. */
export function swapSerial(job: SolarJob, a: { out: string; in: string; date: string }): StockMove[] {
  const hit = job.install?.serials?.find((s) => serialKey(s.serial) === serialKey(a.out));
  if (!hit || !a.in.trim()) throw new Error(`${soCT('old')} / ${soCT('new')}: ${a.out || '-'}`);
  const base = { item_id: hit.item_id, date: a.date, rate: 0, kind: 'adjustment' as const, ref_type: 'solar_job', ref_id: job.id };
  const moves: StockMove[] = [
    { ...base, id: generateId(), qty: 1, serials: [hit.serial], note: `Warranty swap in (old): ${job.consumer_no}` },
    { ...base, id: generateId(), qty: -1, serials: [a.in.trim()], note: `Warranty swap out (new): ${job.consumer_no} (no value; verify with your CA)` },
  ];
  const tracked = stockDb.items().find((i) => i.id === hit.item_id)?.track_stock;
  if (tracked) for (const m of moves) stockDb.addMove(m);
  saveSolarJob({ ...job, install: { ...job.install, serials: job.install!.serials!.map((s) => (s === hit ? { ...s, serial: a.in.trim() } : s)) } });
  return tracked ? moves : [];
}
