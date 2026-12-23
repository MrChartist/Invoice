/**
 * "Send this month to my CA" (For your CA): what the month holds and what still needs a look before it goes out.
 * Reads the open company; every figure comes from the module that owns it (Reports, purchase register, GST page,
 * bank reconcile). The ZIP itself is built by `ca-month-zip.ts`. Working papers: verify with your CA.
 */
import { accountIdOf, bankAccountsDb, pickableBankAccounts } from './bank-accounts';
import { bankDb, bookIndexOf, lineState, voucherCandidates, type BankLine, type BookIndex } from './bank-recon';
import { buildVouchers, inPeriod, loadBooksData, type Period } from './books';
import { isoDay } from './dates';
import { filterPurchases } from './export-shared';
import { gstMonthPreflight, loadGstMonth, type GstMonth } from './gst-month';
import { HSN_CODES, preflightCount, type PreflightGroup } from './gst-preflight';
import { round2 } from './invoice-calc';
import { localDb } from './localDb';
import { monthPeriod } from './report-views';
import { salesByCustomer, salesDocs } from './sales-reports';
import { getTable } from './storage';
import type { PurchaseReturn } from '../types/purchases';

export type GstMode = 'papers' | 'composition' | 'none';

export interface CaBankAccount {
  id: string;
  name: string;
  lines: BankLine[];
  /** Entries with no match in the books yet. */
  open: number;
}

export interface CaMonth {
  month: string;
  period: Period;
  companyName: string;
  /** The month's sales as the Reports page counts them: rupee documents, net of credit notes. */
  sales: { count: number; total: number; taxable: number };
  /** Foreign-currency invoices and notes: in the registers, not in the rupee totals above. */
  foreign: number;
  creditNotes: { count: number; total: number };
  purchases: { count: number; total: number };
  supplierNotes: { rows: PurchaseReturn[]; total: number };
  /** Sales documents still in draft: left out of every paper. */
  drafts: { count: number; id?: string };
  gstMode: GstMode;
  gst: GstMonth;
  /** Findings split by the row that shows them. */
  hsn: PreflightGroup[];
  suppliers: PreflightGroup[];
  gstPoints: PreflightGroup[];
  bank: { accounts: CaBankAccount[]; missing: string[]; total: number; open: number; index: BookIndex };
}

const SALES_DRAFTS: ReadonlySet<string> = new Set(['INVOICE', 'TAX_INVOICE', 'BILL_OF_SUPPLY', 'DEBIT_NOTE', 'CREDIT_NOTE']);
/** Document counts the drafts row already shows. */
const OWN_ROW: ReadonlySet<string> = new Set(['DRAFTS']);

export function loadCaMonth(month: string): CaMonth {
  const period = monthPeriod(month);
  const invoices = localDb.invoices.getAll();
  const { docs } = salesDocs(invoices);
  const t = salesByCustomer(docs, period).totals;
  const here = invoices.filter((i) => inPeriod(isoDay(i.issue_date), period));
  const range = { from: period.start, to: period.end };
  const bills = filterPurchases(getTable('purchases'), getTable('vendors'), range);
  const notes = getTable<PurchaseReturn>('purchase_returns').filter((n) => n && inPeriod(isoDay(n.date), period));
  const draft = here.filter((i) => i.status === 'Draft' && SALES_DRAFTS.has(i.doc_type ?? 'INVOICE'));

  const gst = loadGstMonth(month);
  const gstMode: GstMode = gst.composition ? 'composition' : gst.gstin ? 'papers' : 'none';
  const groups = gstMode === 'papers' ? gstMonthPreflight(gst).filter((g) => !OWN_ROW.has(String(g.code))) : [];
  const isHsn = (g: PreflightGroup) => HSN_CODES.has(String(g.code));

  const books = loadBooksData();
  const accounts = bankAccountsDb.all();
  const index = bookIndexOf(books.transactions, books.purchasePayments, voucherCandidates(buildVouchers(books), new Set(accounts.filter((a) => (a as { clearing?: boolean }).clearing).map((a) => a.id))));
  const statements = bankDb.all();
  const usable = pickableBankAccounts('brs', accounts.filter((a) => a.active !== false));
  const bank = usable.map((a): CaBankAccount => {
    const lines = statements
      .filter((s) => usable.length < 2 || accountIdOf(s) === a.id)
      .flatMap((s) => s.lines)
      .filter((l) => inPeriod(l.date, period))
      .sort((x, y) => x.date.localeCompare(y.date));
    return { id: a.id, name: a.name, lines, open: lines.filter((l) => { const s = lineState(l, index); return s === 'unmatched' || s === 'orphan'; }).length };
  });

  return {
    month,
    period,
    companyName: gst.companyName,
    sales: { count: t.count, total: t.total, taxable: t.taxable },
    foreign: here.filter((i) => (i.currency || 'INR').toUpperCase() !== 'INR' && i.status !== 'Draft' && i.status !== 'Cancelled' && SALES_DRAFTS.has(i.doc_type ?? 'INVOICE')).length,
    creditNotes: { count: t.creditNotes, total: t.credited },
    purchases: { count: bills.length, total: round2(bills.reduce((s, b) => s + b.total, 0)) },
    supplierNotes: { rows: notes, total: round2(notes.reduce((s, n) => s + (Number(n.total) || 0), 0)) },
    drafts: { count: draft.length, id: draft.length === 1 ? draft[0].id : undefined },
    gstMode,
    gst,
    hsn: groups.filter(isHsn),
    suppliers: groups.filter((g) => g.code === 'ITC_NO_GSTIN'),
    gstPoints: groups.filter((g) => !isHsn(g) && g.code !== 'ITC_NO_GSTIN'),
    bank: {
      accounts: bank.filter((a) => a.lines.length),
      missing: bank.filter((a) => !a.lines.length).map((a) => a.name),
      total: bank.reduce((s, a) => s + a.lines.length, 0),
      open: bank.reduce((s, a) => s + a.open, 0),
      index,
    },
  };
}

export type CaCheckId = 'sales' | 'purchases' | 'notes' | 'drafts' | 'hsn' | 'suppliers' | 'gst' | 'bank';
/** `ok` done, `look` needs a look before sending, `none` nothing this month (or does not apply). */
export type CaCheckState = 'ok' | 'look' | 'none';

export interface CaCheck {
  id: CaCheckId;
  state: CaCheckState;
  /** Things to look at (documents, bills, bank entries). */
  count: number;
}

/** The readiness list, in the order it is read. Rows that do not apply (HSN without a GSTIN) are left out. */
export function caChecks(m: CaMonth): CaCheck[] {
  const row = (id: CaCheckId, state: CaCheckState, count = 0): CaCheck => ({ id, state, count });
  const points = (id: CaCheckId, groups: readonly PreflightGroup[]) => row(id, groups.length ? 'look' : 'ok', preflightCount(groups));
  const papers = m.gstMode === 'papers';
  return [
    row('sales', m.sales.count || m.foreign ? 'ok' : 'none'),
    row('purchases', m.purchases.count ? 'ok' : 'look', m.purchases.count ? 0 : 1),
    row('notes', m.creditNotes.count || m.supplierNotes.rows.length ? 'ok' : 'none'),
    row('drafts', m.drafts.count ? 'look' : 'ok', m.drafts.count),
    ...(papers && m.sales.count ? [points('hsn', m.hsn)] : []),
    ...(papers && m.purchases.count ? [points('suppliers', m.suppliers)] : []),
    papers ? points('gst', m.gstPoints) : row('gst', 'none'),
    !m.bank.total ? row('bank', 'look', 1) : row('bank', m.bank.open || m.bank.missing.length ? 'look' : 'ok', m.bank.open || m.bank.missing.length),
  ];
}

/** Nothing at all dated in the month: there is no paper to send. */
export const caMonthEmpty = (m: CaMonth): boolean =>
  !m.sales.count && !m.foreign && !m.creditNotes.count && !m.purchases.count && !m.supplierNotes.rows.length && !m.bank.total;
