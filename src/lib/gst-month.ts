/**
 * One month's GST working for the active company, read the way the GST page reads it (advances, ISD credit, Rule 42 / 43
 * journals, purchase returns, units), plus the same pre-download findings (`buildPreflight`). Shared by the month-end
 * pack and "Send this month to my CA", so their figures agree with the GST page. Working papers: verify with your CA.
 */
import { advanceTaxEvents } from './advance-tax';
import { readLinks } from './documents';
import { aatoFor, gstExceptions } from './gst-guards';
import { buildPreflight, type PreflightGroup } from './gst-preflight';
import { buildGstReport, journalItcReversals, periodForDate, periodLabel, periodRange, type GstReport, type ReportPeriod } from './gst-reports';
import { buildItemIndex, stockDb } from './inventory';
import { seriesGaps } from './invoice-number';
import { loadIsdInward } from './isd';
import { localDb } from './localDb';
import { getTable, readRaw } from './storage';
import { todayIso } from './tax-rules';
import { lutIssues } from './trade/lut-register';
import { unitsDb } from './units';
import type { AdvanceRecord } from '../types/advances';
import type { InvoiceRecord, Payment } from '../types/invoice';
import type { PurchaseReturn } from '../types/purchases';
import type { LutRow } from '../types/trade-r4';

export interface GstMonth {
  period: ReportPeriod;
  label: string;
  gstin: string;
  companyName: string;
  composition: boolean;
  report: GstReport;
  /** Aggregate turnover typed on the GST page (0 when blank). */
  turnover: { gt: number; curGt: number };
}

const NUMBERED = ['INVOICE', 'TAX_INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'BILL_OF_SUPPLY'];

function savedTurnover(): GstMonth['turnover'] {
  try {
    const v = JSON.parse(readRaw('mrchartist_inv_gstr1_turnover') || '{}') as { gt?: unknown; curGt?: unknown };
    return { gt: Number(v.gt) || 0, curGt: Number(v.curGt) || 0 };
  } catch {
    return { gt: 0, curGt: 0 };
  }
}

/** The GSTR-1 / 3B working of "YYYY-MM" for the active profile's GSTIN. */
export function loadGstMonth(month: string): GstMonth {
  const period = periodForDate('month', `${month}-01`);
  const profile = localDb.settings.activeProfile();
  const gstin = profile?.companyGstin?.trim().toUpperCase() ?? '';
  const turnover = savedTurnover();
  const invoices = localDb.invoices.getAll();
  return {
    period,
    label: periodLabel(period),
    gstin,
    companyName: profile?.companyName ?? '',
    composition: profile?.gst_scheme === 'composition',
    turnover,
    report: buildGstReport(invoices, getTable('purchases'), {
      period,
      gstin: gstin || undefined,
      filerStateCode: profile?.stateCode,
      links: readLinks(),
      turnover: turnover.gt,
      advances: advanceTaxEvents(getTable<AdvanceRecord>('advances'), localDb.payments.getAll() as Payment[], invoices),
      purchaseNotes: getTable<PurchaseReturn>('purchase_returns'),
      isdInward: loadIsdInward(),
      itcReversals: journalItcReversals(getTable('vouchers')), // R6-C4: Rule 42 / 43 journals in the pack's 3B
      units: unitsDb.stored(),
      items: buildItemIndex(stockDb.items()),
    }),
  };
}

/** What the GST page would ask you to look at before the JSON of this month leaves the app. */
export function gstMonthPreflight(g: GstMonth): PreflightGroup[] {
  const invoices: InvoiceRecord[] = localDb.invoices.getAll();
  const s = localDb.settings.get();
  const active = localDb.settings.activeProfile();
  const { from, to } = periodRange(g.period);
  const irnIds = new Set(getTable<{ invoice_id?: string; irn?: string }>('einvoice_meta').filter((m) => m?.irn && m.invoice_id).map((m) => m.invoice_id as string));
  const fy = `${String(g.period.fyStart).slice(2)}-${String(g.period.fyStart + 1).slice(2)}`;
  const lutDocs = invoices.filter((i) => {
    const day = String(i.issue_date ?? '').slice(0, 10);
    return (i.supply_type === 'EXPORT_LUT' || i.supply_type === 'SEZ_WITHOUT_PAYMENT') && day >= from && day <= to && (!g.gstin || (i.sender?.companyGstin ?? '').toUpperCase() === g.gstin);
  });
  return buildPreflight({
    exceptions: gstExceptions(invoices, { from, to, irnIds, aato: (inv) => aatoFor(inv, s.profiles, active), today: todayIso(), gstin: g.gstin }),
    issues: g.report.issues,
    gaps: seriesGaps(invoices.filter((i) => i && i.status !== 'Draft' && NUMBERED.includes(i.doc_type)).map((i) => i.invoice_number), fy),
    lut: lutDocs.length ? lutIssues(lutDocs, getTable<LutRow>('lut_register')) : [],
  });
}
