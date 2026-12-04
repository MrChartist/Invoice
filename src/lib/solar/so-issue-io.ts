/**
 * R22-A3 / B1 bridge: solar contract documents. "Make quotation" (A3) saves a `QUOTATION`; "Bill job" (B1) issues the
 * job's tax invoice through ONE `localDb.invoices.saveMany` write (numbered in its FY series, the sender snapshot,
 * period lock) and then adjusts the job's open advances against it by the existing `advance_id` rows. Both carry the
 * two contract lines (`so-split.ts`) and `so = { job_id, split, lines }`; place of supply = the site's State. A job
 * advance is an ordinary receipt voucher taxed on the service share only (`tax.share`, SO8). Verify with your CA.
 */
import './so-registry';
import type { InvoiceRecord } from '../../types/invoice';
import type { AdvanceRecord } from '../../types/advances';
import type { SolarJob } from '../../types/solar-r22';
import { generateId } from '../storage';
import { localDb } from '../localDb';
import { calcInputFromRecord, calculateInvoice } from '../invoice-calc';
import { addDaysInput } from '../utils';
import { applyAdvance, invoiceOpen, loadAdvances, openAdvancesFor, saveAdvance } from '../advances';
import { blankClient, makeDraft, senderStateCode } from '../../store/invoice-defaults';
import { contractLines, splitSnap, type SoSplit } from './so-split';
import { soAdvanceTax } from './so-bill';
import { soDefaultsFor } from './so-settings';
import { jobHasDocuments } from './so-job';
import { soT } from '../../i18n/areas/solar-r22a';
import { loadSolarJobs } from './so-save';
import { postCmcProvision } from './so-recv-io';

export interface ContractIn { job: SolarJob; split: SoSplit; basis: 'inclusive' | 'exclusive'; kit?: { name: string; hsn?: string }; kwp: number; date: string }

const clientOf = (job: SolarJob) => ({ ...blankClient(), ...localDb.clients.getAll().find((c) => c.id === job.client_id) });

function contractDoc(docType: 'QUOTATION' | 'INVOICE', q: ContractIn, extra: Partial<InvoiceRecord>): InvoiceRecord {
  const settings = localDb.settings.get();
  const s = soDefaultsFor(settings.solar_kind);
  const sender = localDb.settings.activeProfile() ?? null;
  const client = clientOf(q.job);
  const made = contractLines(q.split, { kitName: q.kit?.name ?? '', kitHsn: q.kit?.hsn || s.goods_hsn || '8541', sac: s.svc_sac || '9954', contract: q.job.id, kwp: q.kwp, newId: generateId });
  const sn = docType === 'INVOICE' ? (q.job.install?.serials ?? []).map((x) => x.serial) : [];
  const pos = q.job.site.state_code.padStart(2, '0');
  const home = senderStateCode(sender);
  const rec: InvoiceRecord = {
    ...makeDraft({ settings, sender, docType, templateId: localDb.template.get() }),
    id: generateId(), issue_date: q.date, due_date: addDaysInput(docType === 'QUOTATION' ? 15 : Number(settings.defaultDueDays) || 15, q.date), status: 'Sent', client,
    // R22-C1: the installation record's serials print on the bill's kit line (the serial annexure).
    items: sn.length ? made.items.map((it) => (made.lines[it.id]?.part === 'goods' ? { ...it, serials: sn } : it)) : made.items,
    place_of_supply: pos, gst_mode: !home || home === pos ? 'CGST_SGST' : 'IGST', supply_type: client.gstin?.trim() ? 'B2B' : 'B2C', notes: `Solar job: ${q.job.discom} ${q.job.consumer_no}`,
    ...extra,
    so: { job_id: q.job.id, split: splitSnap(q.split, q.basis, q.kwp), lines: made.lines, ...extra.so },
  };
  const t = calculateInvoice(calcInputFromRecord(rec));
  return { ...rec, subtotal: t.subtotal, discount_amount: t.discount_amount, taxable_value: t.taxable_value, cgst_amount: t.cgst_amount, sgst_amount: t.sgst_amount, igst_amount: t.igst_amount, tax_amount: t.tax_amount, cess_amount: t.cess_amount, round_off: t.round_off, total: t.total, balance_due: t.balance_due };
}

/** A3: the quotation with the estimate `so.quote`. */
export const makeQuotation = (q: ContractIn & { cfa: number; net: number }): InvoiceRecord =>
  localDb.invoices.save(contractDoc('QUOTATION', q, { so: { quote: { kwp: q.kwp, cfa: q.cfa, net: q.net } } }));

/** B1: the job's advances (receipt vouchers tagged with the job) with what is still open. */
export function jobAdvances(jobId: string): AdvanceRecord[] {
  return loadAdvances().filter((a) => a.so?.job_id === jobId);
}

/** B1: bill the job (one write), then adjust its open advances against the bill, oldest first. */
export function billJob(q: ContractIn): { invoice: InvoiceRecord; adjusted: number; failed: string[] } {
  // QA26 W2: a job with a live bill is not billed again (cancel it first); a failed adjustment never re-runs the bill.
  if (jobHasDocuments(q.job.id, localDb.invoices.getAll().filter((d) => d.doc_type !== 'QUOTATION' && d.status !== 'Draft'))) throw new Error(soT('eBilled'));
  const [invoice] = localDb.invoices.saveMany([contractDoc('INVOICE', q, {})]);
  const failed: string[] = [];
  const mine = new Set(jobAdvances(q.job.id).map((a) => a.id));
  let adjusted = 0;
  for (const o of openAdvancesFor(invoice.client, loadAdvances(), localDb.payments.getAll(), localDb.invoices.getAll()).filter((x) => mine.has(x.advance.id))) {
    const inv = localDb.invoices.getById(invoice.id);
    const amount = Math.min(o.balance.open, inv ? invoiceOpen(inv) : 0);
    if (!(amount > 0.004)) break;
    try {
      applyAdvance({ advanceId: o.advance.id, invoiceId: invoice.id, amount: Math.round(amount * 100) / 100, date: q.date > o.advance.date ? q.date : o.advance.date });
      adjusted += amount;
    } catch (e) {
      failed.push(`${o.advance.number}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  // R22-C4: the optional CMC provision journal (off unless a rate per kWp is set; SO15).
  try {
    postCmcProvision(loadSolarJobs().find((j) => j.id === q.job.id) ?? q.job, q.date);
  } catch (e) {
    failed.push(e instanceof Error ? e.message : String(e));
  }
  return { invoice, adjusted: Math.round(adjusted * 100) / 100, failed };
}

/** B1: an advance for the job, taxed on the service share at its rate (none when the date has no deemed split). */
export function receiveJobAdvance(job: SolarJob, a: { amount: number; date: string; method: string; reference?: string; milestone?: string }): AdvanceRecord {
  const t = soAdvanceTax(a.amount, a.date);
  const c = clientOf(job);
  return saveAdvance({
    date: a.date, client: { id: c.id, name: c.name, company: c.company, gstin: c.gstin, address: c.address, state_code: c.state_code, email: c.email },
    place_of_supply: job.site.state_code.padStart(2, '0'), supply: 'services', tax_rate: t?.rate ?? 18, amount: a.amount, method: a.method, reference: a.reference,
    description: `Solar plant ${job.dc_kwp} kWp: advance${a.milestone ? ` (${a.milestone})` : ''}`, share: t?.share, so: { job_id: job.id, ...(a.milestone ? { milestone: a.milestone } : {}) },
  });
}
