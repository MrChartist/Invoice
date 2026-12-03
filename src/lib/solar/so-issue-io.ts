/**
 * R22-A3 bridge: "Make quotation" from the quote calculator. One `QUOTATION` (`QTN`) to the job's customer through
 * `localDb.invoices.save` (numbered in its FY series, the sender snapshot, period lock), with the two contract lines
 * (`so-split.ts`) and the `so` snapshot `{ job_id, split, lines, quote: { kwp, cfa, net } }`. Place of supply = the
 * site's State. Working papers: verify with your CA.
 */
import './so-registry';
import type { InvoiceRecord } from '../../types/invoice';
import type { SolarJob } from '../../types/solar-r22';
import { generateId } from '../storage';
import { localDb } from '../localDb';
import { calcInputFromRecord, calculateInvoice } from '../invoice-calc';
import { addDaysInput } from '../utils';
import { blankClient, makeDraft, senderStateCode } from '../../store/invoice-defaults';
import { contractLines, splitSnap, type SoSplit } from './so-split';
import { soDefaultsFor } from './so-settings';

export interface QuoteIn { job: SolarJob; split: SoSplit; basis: 'inclusive' | 'exclusive'; kit?: { name: string; hsn?: string }; kwp: number; cfa: number; net: number; date: string }

export function makeQuotation(q: QuoteIn): InvoiceRecord {
  const settings = localDb.settings.get();
  const s = soDefaultsFor(settings.solar_kind);
  const sender = localDb.settings.activeProfile() ?? null;
  const client = { ...blankClient(), ...localDb.clients.getAll().find((c) => c.id === q.job.client_id) };
  const made = contractLines(q.split, { kitName: q.kit?.name ?? '', kitHsn: q.kit?.hsn || s.goods_hsn || '8541', sac: s.svc_sac || '9954', contract: q.job.id, kwp: q.kwp, newId: generateId });
  const pos = q.job.site.state_code.padStart(2, '0');
  const home = senderStateCode(sender);
  const rec: InvoiceRecord = {
    ...makeDraft({ settings, sender, docType: 'QUOTATION', templateId: localDb.template.get() }),
    id: generateId(), issue_date: q.date, due_date: addDaysInput(15, q.date), status: 'Sent', client, items: made.items,
    place_of_supply: pos, gst_mode: !home || home === pos ? 'CGST_SGST' : 'IGST', supply_type: client.gstin?.trim() ? 'B2B' : 'B2C',
    so: { job_id: q.job.id, split: splitSnap(q.split, q.basis, q.kwp), lines: made.lines, quote: { kwp: q.kwp, cfa: q.cfa, net: q.net } },
  };
  const t = calculateInvoice(calcInputFromRecord(rec));
  return localDb.invoices.save({ ...rec, subtotal: t.subtotal, discount_amount: t.discount_amount, taxable_value: t.taxable_value, cgst_amount: t.cgst_amount, sgst_amount: t.sgst_amount, igst_amount: t.igst_amount, tax_amount: t.tax_amount, cess_amount: t.cess_amount, round_off: t.round_off, total: t.total, balance_due: t.balance_due });
}
