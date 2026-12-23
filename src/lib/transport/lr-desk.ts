/**
 * Transport desk sums (pure): where an LR stands on the road (its billing apart, so freight collected at booking never
 * hides an LR that still has to travel), what to do with it next, the places typed before with their State, and how
 * long a trip has been out. Working papers: verify with your CA.
 */
import type { InvoiceRecord } from '../../types/invoice';
import type { ConsignmentNote, Trip } from '../../types/transport-works-r5';
import { effectiveStatus } from './consignment-notes';
import { daysBetween } from '../day-math';

export const LR_PHASES = ['send', 'road', 'bill', 'done'] as const;
export type LrPhase = (typeof LR_PHASES)[number];

type Inv = Pick<InvoiceRecord, 'id' | 'status'>;

/** The live bill of an LR, if any. */
export const billOfLr = <T extends Inv>(lr: Pick<ConsignmentNote, 'bill_id'>, invoices: readonly T[]): T | undefined =>
  invoices.find((i) => i.id === lr.bill_id && i.status !== 'Cancelled');

/** To send → on the road → delivered, freight not billed → done; a cancelled LR has no phase. */
export function phaseOfLr(lr: ConsignmentNote, invoices: readonly Inv[]): LrPhase | 'cancelled' {
  if (lr.status === 'cancelled') return 'cancelled';
  if (lr.pod?.delivered_on) return effectiveStatus(lr, invoices) === 'billed' ? 'done' : 'bill';
  return lr.trip_id ? 'road' : 'send';
}

/** The one thing to do now: put it on a trip, record the delivery, collect or bill the freight. */
export function nextOfLr(lr: ConsignmentNote, invoices: readonly Inv[]): 'send' | 'pod' | 'collect' | 'bill' | '' {
  const p = phaseOfLr(lr, invoices);
  if (p === 'send') return 'send';
  if (p === 'road') return 'pod';
  if (p === 'bill') return lr.payment_basis === 'tbb' ? 'bill' : 'collect';
  return '';
}

/** Places typed on earlier LRs with the State last used for each (newest first). */
export function placesOf(lrs: readonly Pick<ConsignmentNote, 'from' | 'to' | 'date'>[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const l of [...lrs].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const p of [l.from, l.to]) if (p?.place?.trim() && !out.has(p.place.trim())) out.set(p.place.trim(), p.state ?? '');
  }
  return out;
}

export const daysOut = (t: Pick<Trip, 'start_date'>, today: string): number => Math.max(daysBetween(t.start_date, today), 0);
