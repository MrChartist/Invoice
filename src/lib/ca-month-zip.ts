/**
 * The month ZIP for the CA (lazy, built on a tap): the month-end pack's papers (`report-pack.ts`), the CSV registers and
 * Tally files of For your CA (`accounting-export.ts`), the GSTR JSON writers and the bank lines, in one folder per
 * subject. File names, headers and the README stay English. Working papers: verify with your CA.
 */
import { buildAccountantBundle, buildDataset, slug, toCsv as tableCsv, type DatasetId } from './accounting-export';
import { statementLinesCsv } from './bank-recon';
import { caChecks, type CaMonth } from './ca-month';
import { toCsv } from './csv';
import { loadExportSource } from './export-source';
import type { PreflightGroup } from './gst-preflight';
import { buildGstr1Json, buildGstr3bJson } from './gstr-json';
import { localDb } from './localDb';
import { notesToCsvRows } from './purchase-returns';
import { buildPackFiles, type PackFile } from './report-pack';
import { getTable } from './storage';
import type { TallyOptions } from './tally-xml';
import { withTdsChallans } from './tally-tds';
import { formatMoney } from './utils';
import { zipBlob } from './zip';
import { interpolate } from '../i18n';
import { fiT } from '../i18n/areas/filing';

const BOM = '\ufeff';
const rs = (n: number) => `Rs ${formatMoney(n)}`;
/** A section CSV with no row under its header says nothing: it is left out. */
const hasRows = (csv: string) => csv.replace(BOM, '').trim().split(/\r?\n/).length > 1;

function pointTexts(g: PreflightGroup): string[] {
  // A report issue carries its own sentence per document; an exception group has one sentence and the numbers.
  if (g.source === 'issue') return g.items.map((i) => (i.label && i.label !== '-' && i.detail !== i.label ? `${i.label}: ${i.detail ?? ''}` : i.detail ?? i.label));
  const text = (fiT.en as Record<string, string>)[g.source === 'gap' ? 'g_gaps' : `g_${g.code}`] ?? String(g.code);
  return [`${interpolate(text, g.vars)}: ${g.items.map((i) => i.label).join(', ')}`];
}

/** Points the README lists as still open, in plain words. */
export function openPoints(m: CaMonth): string[] {
  const out: string[] = [];
  for (const c of caChecks(m)) {
    if (c.state !== 'look') continue;
    if (c.id === 'purchases') out.push('No purchase bill or expense is recorded for this month.');
    if (c.id === 'drafts') out.push(`${m.drafts.count} draft sales document(s) are left out.`);
    if (c.id === 'hsn') out.push(...m.hsn.flatMap(pointTexts));
    if (c.id === 'suppliers') out.push(...m.suppliers.flatMap(pointTexts));
    if (c.id === 'gst') out.push(...m.gstPoints.flatMap(pointTexts));
    if (c.id === 'bank') {
      if (!m.bank.total) out.push('No bank statement is imported for this month.');
      else if (m.bank.open) out.push(`${m.bank.open} of ${m.bank.total} bank entries are not matched with the books.`);
      if (m.bank.total && m.bank.missing.length) out.push(`No statement for: ${m.bank.missing.join(', ')}.`);
    }
  }
  return out;
}

export function readmeText(m: CaMonth, files: readonly string[], now: Date): string {
  const points = openPoints(m);
  const lines = [
    `${m.companyName || 'Company'}: papers for ${m.month} (${m.period.start} to ${m.period.end})`,
    `Made on this device by Mr. Chartist Invoice, ${now.toISOString()}.`,
    '',
    'WORKING PAPERS, NOT FILED RETURNS. Nothing here has been filed or checked by the GST portal: verify with your CA before filing.',
    '',
    'TOTALS',
    `Sales: ${m.sales.count} invoice(s), ${rs(m.sales.total)} billed after credit notes, ${rs(m.sales.taxable)} before GST`,
    `Credit notes to customers: ${m.creditNotes.count}, ${rs(m.creditNotes.total)}`,
    `Purchases and expenses: ${m.purchases.count} bill(s), ${rs(m.purchases.total)}`,
    `Purchase returns: ${m.supplierNotes.rows.length}, ${rs(m.supplierNotes.total)}`,
    ...(m.foreign ? [`${m.foreign} foreign-currency document(s) are in the sales register but not in the rupee sales total above.`] : []),
    '',
    'GST PAPERS',
    m.gstMode === 'papers' ? `For GSTIN ${m.gst.gstin}.` : m.gstMode === 'composition' ? 'Composition scheme: GSTR-1 and GSTR-3B do not apply. The CMP-08 working is on the GST page of the app.' : 'No GSTIN is saved for this company, so there are no return papers.',
    ...(m.gstMode === 'papers' && !m.gst.turnover.gt ? ['Last year\'s turnover is not entered in the app, so the GSTR-1 JSON carries 0 for it.'] : []),
    '',
    'STILL TO CHECK',
    ...(points.length ? points.map((p) => `- ${p}`) : ['- Nothing found.']),
    '',
    'FILES',
    ...files.map((f) => `- ${f}`),
    '',
    'Not inside: PDF copies of invoices, photos of bills and salary papers.',
    '',
  ];
  return lines.join('\r\n');
}

/** Every file of the ZIP, README first. */
export async function buildCaMonthFiles(m: CaMonth, now: Date = new Date()): Promise<PackFile[]> {
  const { month } = m;
  const range = { from: m.period.start, to: m.period.end };
  const source = loadExportSource();
  if (source.books) source.books = await withTdsChallans(source.books);
  const files: PackFile[] = [];
  const csv = (id: DatasetId, name: string) => {
    const t = buildDataset(id, source, { range });
    if (t.rows.length) files.push({ name: `${name}_${month}.csv`, text: tableCsv(t, { bom: true }) });
  };
  csv('sales_register', 'Sales/Sales_register');
  csv('sales_items', 'Sales/Sales_items');
  csv('receipts', 'Sales/Receipts');
  csv('purchase_register', 'Purchases/Purchase_register');
  if (m.supplierNotes.rows.length) files.push({ name: `Purchases/Purchase_returns_${month}.csv`, text: BOM + toCsv(notesToCsvRows(m.supplierNotes.rows)) });

  if (m.gstMode !== 'composition') csv('gst_summary', 'GST/GST_rate_summary');
  for (const f of buildPackFiles(month, now)) {
    if (f.name === 'README.txt') continue;
    if (!/^GST/.test(f.name)) files.push({ name: `Accounts/${f.name}`, text: BOM + f.text.replace(BOM, '') });
    else if (m.gstMode === 'papers' && (!f.name.startsWith('GSTR1_') || hasRows(f.text))) files.push({ name: `GST/${f.name}`, text: f.name.endsWith('.csv') ? BOM + f.text.replace(BOM, '') : f.text });
  }
  // A QRMP filer files the quarter: a one-month return JSON would be the wrong file to upload.
  if (m.gstMode === 'papers' && (localDb.settings.get().gst_filing_frequency ?? 'monthly') === 'monthly') {
    const { gstr1, gstr3b } = m.gst.report;
    files.push({ name: `GST/GSTR1_${m.gst.gstin}_${gstr1.fp}.json`, text: JSON.stringify(buildGstr1Json(gstr1, m.gst.turnover), null, 2) });
    files.push({ name: `GST/GSTR3B_${m.gst.gstin}_${gstr1.fp}.json`, text: JSON.stringify(buildGstr3bJson(gstr3b, m.gst.gstin, gstr1.fp), null, 2) });
  }

  for (const a of m.bank.accounts) files.push({ name: `Bank/Bank_${slug(a.name)}_${month}.csv`, text: BOM + statementLinesCsv(a.lines, m.bank.index).replace(BOM, '') });

  // Tally files with the ledger names chosen under "Tally Prime XML" on the same page.
  const prefs = getTable<Partial<TallyOptions>>('export_prefs')[0] ?? {};
  const companyName = prefs.companyName || m.companyName || 'Company';
  const { salesLedger, purchaseLedger, bankLedger, cashLedger, roundOffLedger, includeInventory } = prefs;
  const options = Object.fromEntries(Object.entries({ salesLedger, purchaseLedger, bankLedger, cashLedger, roundOffLedger, includeInventory }).filter(([, v]) => v !== undefined && v !== ''));
  const tally = buildAccountantBundle(source, { companyName, datasets: [], tally: { masters: true, vouchers: true, options }, range }).files;
  tally.forEach((f, i) => files.push({ name: `Tally/${i + 1}_${/masters/.test(f.filename) ? 'Masters' : 'Vouchers'}_${month}.xml`, text: f.content }));

  return [{ name: 'README.txt', text: readmeText(m, files.map((f) => f.name), now) }, ...files];
}

export const caZipName = (m: Pick<CaMonth, 'companyName' | 'month'>) => `CA_papers_${slug(m.companyName || 'company')}_${m.month}.zip`;

export async function buildCaMonthZip(m: CaMonth, now: Date = new Date()): Promise<{ file: File; count: number }> {
  const enc = new TextEncoder();
  const files = await buildCaMonthFiles(m, now);
  const blob = await zipBlob(files.map((f) => ({ name: f.name, data: enc.encode(f.text) })));
  return { file: new File([blob], caZipName(m), { type: 'application/zip' }), count: files.length };
}
