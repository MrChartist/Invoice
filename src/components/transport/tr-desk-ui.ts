/** Transport desk: small words and actions its screens share. */
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { downloadText } from '../../lib/download';
import { localDb } from '../../lib/localDb';
import { esc } from '../../lib/voucher-print';
import { PRINT_FONT, PRINT_FONT_FACE } from '../../lib/print-fonts';
import { ewayPartB, freightOf } from '../../lib/transport/consignment-notes';
import { annexureRows } from '../../lib/transport/freight-bill';
import { lrHtml, lrShareText } from '../../lib/transport/lr-print';
import type { InvoiceRecord } from '../../types/invoice';
import type { ConsignmentNote } from '../../types/transport-works-r5';
import { csvDownload, errText, printHtml } from './shared';
import type { TrProps, TrNotify } from './tr-ui';

export const METHODS = ['Cash', 'UPI', 'Bank transfer', 'Cheque'];
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const route = (l: Pick<ConsignmentNote, 'from' | 'to'>) => `${l.from.place} → ${l.to.place}`;
export const pkgsOf = (l: Pick<ConsignmentNote, 'lines'>) => l.lines.reduce((s, x) => s + (Number(x.packages) || 0), 0);
export const kgOf = (l: Pick<ConsignmentNote, 'lines'>) => l.lines.reduce((s, x) => s + (Number(x.charged_weight ?? x.actual_weight) || 0), 0);
export const loadOf = (l: Pick<ConsignmentNote, 'lines'>) => [tdT('pkgs', { n: pkgsOf(l) }), kgOf(l) > 0 && tdT('kg', { n: kgOf(l).toLocaleString('en-IN') })].filter(Boolean).join(' · ');
export const freightSum = (l: readonly ConsignmentNote[]) => r2(l.reduce((s, x) => s + freightOf(x).total, 0));

/** Run `fn` (its text is the message); a refusal shows as an error. Returns whether it worked. */
export function attempt(notify: TrNotify, fn: () => string | void): boolean {
  try {
    const m = fn();
    if (m) notify(m);
    return true;
  } catch (e) {
    notify(errText(e), 'error');
    return false;
  }
}

type Ctx = Pick<TrProps, 'clients' | 'options'>;
const company = () => {
  const p = localDb.settings.activeProfile();
  return { name: p?.companyName ?? '', address: p?.companyAddress, gstin: p?.companyGstin };
};
const party = (c: Ctx, id?: string) => {
  const x = c.clients.get(id ?? '');
  return x ? { name: x.name, gstin: x.gstin, address: x.address } : undefined;
};

/** The three copies of one LR. */
export const printLr = (lr: ConsignmentNote, c: Ctx) =>
  printHtml(lrHtml(lr, { company: company(), consignor: party(c, lr.consignor_id) ?? { name: '-' }, consignee: party(c, lr.consignee_id) ?? { name: '-' }, billingParty: party(c, lr.billing_party_id), options: c.options }), lr.number);
export const lrText = (lr: ConsignmentNote, c: Ctx) => lrShareText(lr, { company: company(), consignee: party(c, lr.consignee_id) ?? { name: '-' } });

/** Vehicle details for the e-way bill: written on our own invoice, else a file for the portal. */
export async function partB(lr: ConsignmentNote, invoices: readonly InvoiceRecord[], notify: TrNotify): Promise<void> {
  try {
    const r = await ewayPartB(lr, invoices);
    if (r.json) downloadText(`${lr.number.replace(/\//g, '-')}-partB.json`, r.json, 'application/json');
    notify(r.json ? twT('partBJson') : twT('partBDone', { n: r.updated }));
  } catch (e) {
    notify(errText(e), 'error');
  }
}

/** The LRs on a bill with their delivery dates, as a CSV or a printed page. */
export function annexure(bill: InvoiceRecord, lrs: readonly ConsignmentNote[], kind: 'csv' | 'print'): void {
  const rows = annexureRows(lrs.filter((l) => bill.lr_ids?.includes(l.id)));
  if (kind === 'csv') return csvDownload(`${bill.invoice_number.replace(/\//g, '-')}-annexure.csv`, rows);
  const [head, ...body] = rows;
  const no = esc(bill.invoice_number);
  printHtml(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${no}</title><style>${PRINT_FONT_FACE}body{font-family:${PRINT_FONT};font-size:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #999;padding:4px}</style></head><body><h3>Annexure to ${no}: consignment notes</h3><table><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table><p>Working paper: verify with your CA.</p></body></html>`, bill.invoice_number);
}
