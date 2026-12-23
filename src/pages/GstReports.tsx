import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Page } from '../components/ui/Page';
import { useToast } from '../components/ui/useToast';
import { CalendarRange, ChevronDown, Download, FileJson, FileSpreadsheet, Files, IndianRupee, Printer, ShieldAlert, Wallet } from 'lucide-react';
import { getTable, peekTable, readRaw, writeRaw } from '../lib/storage';
import { localDb } from '../lib/localDb';
import { formatDate, formatMoney } from '../lib/utils';
import { stateByCode } from '../lib/india-states';
import { readLinks } from '../lib/documents';
import { loadIsdInward } from '../lib/isd';
import { seriesGaps } from '../lib/invoice-number';
import {
  buildGstReport,
  periodForDate,
  periodLabel,
  periodRange,
  type AdvanceTableRow,
  type AmendCdnRow,
  type AmendDocRow,
  type CdnRow,
  type DocRow,
  type ExportRow,
  type ReportPeriod,
} from '../lib/gst-reports';
import { reportPeriodOfRange } from '../lib/gst-reports';
import { getPeriodContext, setPeriodRange } from '../lib/books'; // PENDING 36 (the shared report period store)
import {
  buildGstr1Json,
  buildSummaryHtml,
  gstr3bCsv,
  buildGstr3bJson,
  nilLabel,
  sectionCsv,
  type SectionId,
} from '../lib/gstr-json';
import { buildIffJson, iffCheck, isIffMonth } from '../lib/iff';
import { o7T } from '../i18n/areas/gst-tds-7o';
import type { InvoiceRecord, Payment, SenderProfile } from '../types/invoice';
import type { AdvanceRecord } from '../types/advances';
import type { PurchaseReturn } from '../types/purchases';
import { advanceTaxEvents } from '../lib/advance-tax';
import { buildItemIndex, stockDb } from '../lib/inventory';
import { unitsDb } from '../lib/units';
import { DataTable, Money, type Column } from '../components/gst-reports/DataTable';
import { Gstr3bView } from '../components/gst-reports/Gstr3bView';
import { PeriodPicker } from '../components/gst-reports/PeriodPicker';
import { ReconBanner } from '../components/gst-reports/ReconBanner';
import { ComplianceView } from '../components/gst-reports/ComplianceView';
// GSTR-2B matcher (+ its xlsx/zip reader) loads only when the tab is opened.
const Gstr2bView = lazy(() => import('../components/gst-reports/Gstr2bView'));
// Composition returns (CMP-08 / GSTR-4, roadmap 5.9): loaded when the tab is opened.
const CompositionView = lazy(() => import('../components/gst-reports/CompositionView'));
// E-commerce operators (GSTR-1 Table 14, 3B 3.1.1): loaded when the tab is opened.
const EcoView = lazy(() => import('../components/gst-reports/EcoView'));
import { checkGstin } from '../lib/gstin';
import { journalItcReversals } from '../lib/gst-reports'; // R5-C2
import { GST_PRIMARY, GST_TABS, GST_TAB_GROUPS, GST_TAB_ORDER, PACK_GST_TABS, groupOfTab, resolveGstTab, type GstTabGroupId, type GstTabId } from '../lib/gst-tabs';
import { TabStrip } from '../components/ui/TabStrip';
import { Menu } from '../components/ui/Menu';
import { activePacks } from '../lib/industry-packs'; // R5-C
import { defineArea } from '../i18n/area';
import { buildPreflight, needsPreflight, preflightCount, type PreflightForm } from '../lib/gst-preflight';
import type { LutIssue } from '../lib/trade/lut-register';
import type { LutRow } from '../types/trade-r4';
import { aatoFor, gstExceptions, loadBandCheck } from '../lib/gst-guards';
import { impliedPacks } from '../lib/shop-mode';
import { rememberDownload, stripReturn, type FilerFrequency } from '../lib/compliance';
import { FilingStrip } from '../components/gst-reports/FilingStrip'; // R6-C4
import { todayIso } from '../lib/tax-rules';
import { fiT } from '../i18n/areas/filing';
import filing from '../components/gst-reports/filing.module.css';
import { parseCsv } from '../lib/csv';
import type { HsnRow } from '../lib/gst-reports';
import surface from '../styles/surface.module.css';
import controls from '../styles/controls.module.css';
import styles from './GstReports.module.css';
import local from '../components/gst-reports/gst-reports.module.css';
import { useT } from '../i18n';
import { gstT } from '../i18n/areas/gst';
import { dkT } from '../i18n/areas/desks-r3'; // R3-C4 / C5 tab names
import { nodes } from '../i18n/areas/nodes';
import { helpT } from '../i18n/areas/help-r6';
import { Term } from '../components/help/Term';
import { EmptyState } from '../components/ui/EmptyState';
import { EmptyActions, HeaderActions } from '../components/ui/HeaderActions';
import { StatCard } from '../components/ui/StatCard';
import { Modal } from '../components/ui/Modal';
import { CaNote } from '../components/books/CaNote';
import { dlT } from '../components/books/dl-words';
import type { GlossaryId } from '../lib/help/glossary';
import { printWhenReady } from '../lib/print-fonts';
import { SelectField } from '../components/ui/SelectField';

import { lutIssues } from '../lib/trade/lut-register'; // R22-P: static, the chunk already loads it (no namespace object).
const TURNOVER_KEY = 'mrchartist_inv_gstr1_turnover';
// Same table as `EINVOICE_META_TABLE` in einvoice.ts — read directly so the e-invoice builder stays out of this chunk.
const EINVOICE_META_TABLE = 'einvoice_meta';

// Annual GSTR-9 working paper (5.2) and bulk e-Invoice / e-Way + IRP response import (6.24): loaded on open.
const Gstr9Modal = lazy(() => import('../components/gst-reports/Gstr9Modal'));
const BulkEInvoiceModal = lazy(() => import('../components/einvoice/BulkEInvoiceModal'));
// WP-6 GST depth: set-off & PMT-06 challans, purchase HSN register, monthly 1-vs-3B-vs-books, HSN master, GSTR-9C.
const SetOffPanel = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.SetOffPanel })));
const PurchaseHsnView = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.PurchaseHsnView })));
const ReconMonthly = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.ReconMonthly })));
const HsnMasterPanel = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.HsnMasterPanel })));
const Gstr9cView = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.Gstr9cView })));
// 7O: RCM self-invoices (Rule 46(f)) and payment vouchers (Rule 52); IFF B2B working paper.
const RcmDocsPanel = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.RcmDocsPanel })));
// 7R: cash ledger / PMT-09 / refunds, ISD + GSTR-6, consolidated e-Way Bill, GSTR-1 / 3B per GSTIN (one lazy chunk).
const Gst7rPanel = lazy(() => import('../components/gst-reports/gst-panels').then((m) => ({ default: m.Gst7rPanel })));
// 8D: GST guards 2025-26 (IRP window, exceptions, GSTR-1A, Table 3.2, pushed 2B ITC).
const Gst8dPanel = lazy(() => import('../components/gst-reports/Gst8dPanel'));

type TabId = GstTabId;
const TABS = GST_TABS;
const GROUP_LABEL: Record<GstTabGroupId, Parameters<typeof fiT>[0]> = { gstr1: 'groupGstr1', gstr3b: 'groupGstr3b', recon: 'groupRecon', tools: 'groupTools' };
// 8I: the check before a JSON download — loaded when there is something to show.
// R3-C4 / C5: GSTR-1 portal files and the e-Way desk (lazy tabs; working papers).
const PortalFilesView = lazy(() => import('../components/gst-reports/PortalFilesView'));
const EwayDesk = lazy(() => import('../components/gst-reports/EwayDesk'));
const PreflightDialog = lazy(() => import('../components/gst-reports/PreflightDialog'));

const tabLabel = (x: { id?: string; label: string; key?: Parameters<typeof gstT>[0]; desk?: 'tab.portal' | 'tab.eway' } | undefined) => (x?.desk ? dkT(x.desk) : x?.key ? gstT(x.key) : x?.id === 'common-credit' || x?.id === 'hotel-gst' ? ccTabT(x.id === 'hotel-gst' ? 'hotel' : 'tab') : x?.label);
// R4-C2: export desk tab (its own lazy chunk).
const ExportDesk = lazy(() => import('../components/trade/ExportDesk'));
// R5-C2: Rule 42 / 43 common-credit working (fees / non-profit / leases packs; its own lazy chunk).
const CommonCreditView = lazy(() => import('../components/institutions/r5c-lazy').then((l) => l.r5c()).then((m) => ({ default: m.CommonCreditView })));
const HotelGstTab = lazy(() => import('../components/hotel/hotel-lazy').then((l) => l.hotelChunk()).then((m) => ({ default: m.HotelGstTab }))); // R7-C1 (the pack's chunk)
// UX-C R3: the JSON header turnover moved out of the filter bar into "More actions".
const uxcGstT = defineArea({ turnover: 'Turnover for the JSON', done: 'Done', noTurnover: 'Turnover for the JSON is empty: the file carries 0' } as const,
  { turnover: 'JSON का टर्नओवर', done: 'हो गया', noTurnover: 'JSON का टर्नओवर खाली है: फ़ाइल में 0 जाएगा' });
const ccTabT = defineArea({ tab: 'Common credit (Rule 42 / 43)', hotel: 'Hotel GST' } as const, { tab: 'साझा क्रेडिट (Rule 42 / 43)', hotel: 'होटल GST' });
// R6-A3 / A6: "About this tab" strip and the one-time tip (lazy); glossary terms on section headings.
const AboutStrip = lazy(() => import('../components/help/AboutStrip'));
const ScreenTip = lazy(() => import('../components/help/ScreenTip'));
const TAB_TERM: Partial<Record<GstTabId, GlossaryId>> = {
  b2b: 'b2b', b2cl: 'b2cl', b2cs: 'b2cs', cdnr: 'cdnr', cdnur: 'cdnur', exp: 'exp', nil: 'nil', hsn: 'hsn',
  setoff: 'setoff', gstr2b: 'gstr2b', isd: 'isd', 'eway-desk': 'eway-b', 'export-desk': 'lut',
};

function download(name: string, mime: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const pos = (code: string) => {
  if (code === '96') return gstT('otherCountries');
  const s = stateByCode(code);
  return s ? `${s.code} - ${s.name}` : code || '-';
};

export function GstReports() {
  useT();
  const { notify, toastNode } = useToast();
  // PERF-2: shared, parsed-once rows. The report builders and panels only read them (never mutate).
  const invoices = useMemo(() => peekTable<InvoiceRecord>('invoices') as InvoiceRecord[], []);
  const purchases = useMemo(() => peekTable<unknown>('purchases') as unknown[], []);
  // Advance receipts (5.3): GSTR-1 Table 11 and their effect on 3B 3.1(a).
  const advances = useMemo(
    () => advanceTaxEvents(getTable<AdvanceRecord>('advances'), peekTable<Payment>('transactions') as Payment[], invoices),
    [invoices],
  );
  const profiles = useMemo<SenderProfile[]>(() => localDb.settings.get().profiles, []);

  const gstins = useMemo(() => {
    const set = new Set<string>();
    for (const p of profiles) if (p?.companyGstin) set.add(p.companyGstin.trim().toUpperCase());
    for (const i of invoices) if (i?.sender?.companyGstin) set.add(i.sender.companyGstin.trim().toUpperCase());
    return [...set];
  }, [profiles, invoices]);

  const fyOptions = useMemo(() => {
    const now = periodForDate('fy', new Date()).fyStart;
    const years = new Set<number>([now, now - 1]);
    for (const i of invoices) if (i?.issue_date) years.add(periodForDate('fy', i.issue_date).fyStart);
    return [...years].sort((a, b) => b - a);
  }, [invoices]);

  const [period, setPeriodState] = useState<ReportPeriod>(() => {
    // PENDING 36: the shared report period (Books, Inventory, Alt+F2) when it is a return month / quarter.
    const shared = getPeriodContext().period;
    const fromShared = reportPeriodOfRange(shared.start, shared.end);
    if (fromShared && fromShared.kind !== 'fy') return fromShared;
    // Default to the previous month — the one that is normally being filed.
    // Build from the 1st: setMonth(-1) on e.g. 31 Oct would overflow into October again.
    const now = new Date();
    return periodForDate('month', new Date(now.getFullYear(), now.getMonth() - 1, 1));
  });
  // A period picked here becomes the shared report period too.
  const setPeriod = (p: ReportPeriod) => {
    setPeriodState(p);
    const r = periodRange(p);
    setPeriodRange({ start: r.from, end: r.to });
  };
  const [gstin, setGstin] = useState<string>(() => gstins[0] ?? '');
  const [params, setParams] = useSearchParams();
  // A composition profile files CMP-08 / GSTR-4, not GSTR-1 / 3B (Sec 10; Rule 62).
  const compositionProfile = useMemo(() => {
    const prof = gstin ? profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstin) : localDb.settings.activeProfile();
    return prof?.gst_scheme === 'composition' ? prof : null;
  }, [profiles, gstin]);
  const [tab, setTab] = useState<TabId>(() => {
    const t = resolveGstTab(params.get('tab'));
    if (t) return t;
    const prof = gstins[0] ? profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstins[0]) : localDb.settings.activeProfile();
    return prof?.gst_scheme === 'composition' ? 'composition' : 'overview';
  });
  // R6-A2: keep `?tab=` in step with the shown tab, so Help (F1), the About strip and a copied link follow it.
  useEffect(() => {
    if (params.get('tab') === tab) return;
    const next = new URLSearchParams(params);
    next.set('tab', tab);
    setParams(next, { replace: true });
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  // Aggregate turnover for the JSON header — entered by the filer, remembered on this device.
  const [turnover, setTurnover] = useState<{ gt: string; curGt: string }>(() => {
    try {
      const v = JSON.parse(readRaw(TURNOVER_KEY) || '{}');
      return { gt: String(v.gt ?? ''), curGt: String(v.curGt ?? '') };
    } catch {
      return { gt: '', curGt: '' };
    }
  });
  const patchTurnover = (next: { gt: string; curGt: string }) => {
    setTurnover(next);
    try {
      writeRaw(TURNOVER_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — value stays for this session */
    }
  };

  const lastFyTurnover = Number(turnover.gt) || 0;
  const [turnoverOpen, setTurnoverOpen] = useState(false);
  const [annualOpen, setAnnualOpen] = useState<'' | 'gstr9' | 'bulk'>('');
  const filerStateCode = useMemo(() => {
    const prof = profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstin) ?? localDb.settings.activeProfile();
    return checkGstin(gstin || prof?.companyGstin || '').stateCode ?? prof?.stateCode ?? '';
  }, [profiles, gstin]);
  // Rule 46 series gaps across the whole FY of the selected period (issued tax documents only).
  const fyLabel = `${String(period.fyStart).slice(2)}-${String(period.fyStart + 1).slice(2)}`;
  const gaps = useMemo(
    () =>
      seriesGaps(
        invoices
          .filter((i) => i && i.status !== 'Draft' && ['INVOICE', 'TAX_INVOICE', 'CREDIT_NOTE', 'DEBIT_NOTE', 'BILL_OF_SUPPLY'].includes(i.doc_type))
          .map((i) => i.invoice_number),
        fyLabel,
      ),
    [invoices, fyLabel],
  );

  const report = useMemo(() => {
    const prof = profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstin);
    return buildGstReport(invoices, purchases, {
      period, gstin, filerStateCode: prof?.stateCode, links: readLinks(), turnover: lastFyTurnover, advances,
      purchaseNotes: getTable<PurchaseReturn>('purchase_returns'),
      // 7R: ISD credit received by our unit(s) — 3B 4A(4).
      isdInward: loadIsdInward(),
      // R5-C2: Rule 42 / 43 common-credit reversal journals → 4B(1).
      itcReversals: journalItcReversals(getTable('vouchers')),
      // WP-8: user-defined UQCs, and alternate-unit lines summarised in the item's base unit.
      units: unitsDb.stored(),
      items: buildItemIndex(stockDb.items()),
    });
  }, [invoices, purchases, profiles, period, gstin, lastFyTurnover, advances]);

  const { gstr1: g1, gstr3b: g3, issues } = report;
  const label = periodLabel(period);
  const fileBase = `GSTR1_${gstin || 'all'}_${g1.fp}`;
  const am = g1.amendments;
  const amendCount = am ? (am.expa?.length ?? 0) + am.b2ba.length + am.b2cla.length + am.cdnra.length + am.cdnura.length + am.b2csa.length : 0;
  const hasData = g1.counts.included > 0 || amendCount > 0 || !!g1.at?.length || !!g1.txpd?.length;

  // 8I (8.161): what to look at before the JSON leaves the app — GST exceptions, the report's errors / warnings
  // and the Rule 46 series gaps, grouped. Same data as the guards tab, the recon banner and the Documents tab.
  // R4-C1: zero-rated exports of the period without a live LUT (register in Settings → Business → Export); the LUT
  // module loads on demand, only when the period has such a supply.
  const [lutFindings, setLutFindings] = useState<LutIssue[]>([]);
  // R9 (RT-C1): the lazy price-band check; re-run the exceptions once it has loaded.
  const [bandTick, setBandTick] = useState(0);
  useEffect(() => { loadBandCheck(invoices, impliedPacks(localDb.settings.get()).includes('apparel'), () => import('../lib/retail/rt-bands')).then((n) => n && setBandTick((x) => x + 1)); }, [invoices]);
  useEffect(() => {
    const { from, to } = periodRange(period);
    const docs = invoices.filter((i) => (i.supply_type === 'EXPORT_LUT' || i.supply_type === 'SEZ_WITHOUT_PAYMENT') && (i.issue_date ?? '') >= from && (i.issue_date ?? '').slice(0, 10) <= to && (!gstin || (i.sender?.companyGstin ?? '').toUpperCase() === gstin));
    let live = true;
    if (!docs.length) setLutFindings((x) => (x.length ? [] : x));
    else void Promise.resolve().then(() => live && setLutFindings(lutIssues(docs, getTable<LutRow>('lut_register'))), () => undefined);
    return () => {
      live = false;
    };
  }, [invoices, period, gstin]);
  // R14 PS-C1: soft Sec 2(6) findings on LUT exports of the period (svcexport pack only; the check loads on demand).
  const [psIssues, setPsIssues] = useState<Parameters<typeof buildPreflight>[0]['issues']>([]);
  useEffect(() => {
    const { from, to } = periodRange(period);
    const docs = impliedPacks(localDb.settings.get()).includes('svcexport') ? invoices.filter((i) => i.supply_type === 'EXPORT_LUT' && (i.issue_date ?? '') >= from && (i.issue_date ?? '').slice(0, 10) <= to) : [];
    let live = true;
    if (!docs.length) setPsIssues((x) => (x.length ? [] : x));
    else import('../lib/prof/ps-export-check').then((m) => live && setPsIssues(m.preflightIssues(docs, { clients: localDb.clients.getAll(), receipts: getTable('transactions'), irms: getTable('export_irms') })), () => undefined);
    return () => {
      live = false;
    };
  }, [invoices, period]);
  const noTurnoverText = uxcGstT('noTurnover');
  const preflightInput = useMemo(() => {
    const irnIds = new Set(getTable<{ invoice_id?: string; irn?: string }>(EINVOICE_META_TABLE).filter((m) => m?.irn && m.invoice_id).map((m) => m.invoice_id as string));
    const s = localDb.settings.get();
    const active = s.profiles.find((p) => p.id === s.activeProfileId) ?? null;
    const exceptions = gstExceptions(invoices, { ...periodRange(period), irnIds, aato: (inv) => aatoFor(inv, s.profiles, active), today: todayIso(), gstin });
    // UX-C: an empty turnover goes into the JSON as 0, so the download check names it (More actions → Turnover).
    const noGt: typeof issues = hasData && !turnover.gt ? [{ id: 'TURNOVER_EMPTY', code: 'TURNOVER_EMPTY', severity: 'warning', message: noTurnoverText }] : [];
    return { exceptions, issues: [...issues, ...psIssues, ...noGt], gaps, lut: lutFindings, bandTick };
  }, [invoices, period, gstin, issues, gaps, lutFindings, bandTick, psIssues, hasData, turnover.gt, noTurnoverText]);
  const preflight = useMemo(() => buildPreflight(preflightInput), [preflightInput]);
  const checkCount = preflightCount(preflight);
  // R3-C4: unresolved portal errors of this period × GSTIN add an optional step to the filing strip.
  // Same count as `openPortalErrors` (gst-portal-files.ts), inlined so the reader stays in its lazy tab chunk.
  const portalErrors = (() => getTable<{ kind?: string; period?: string; gstin?: string; findings?: { key: string }[]; resolved?: Record<string, true> }>('gst_portal_files')
      .filter((r) => r?.kind === 'gstr1_error' && r.period === g1.fp && (!gstin || !r.gstin || r.gstin === gstin))
      .reduce((n, r) => n + (r.findings ?? []).filter((f) => !r.resolved?.[f.key]).length, 0))();
  const navigate = useNavigate();
  const [pending, setPending] = useState<null | { form: PreflightForm | null; run?: () => boolean }>(null);
  const FORM_NAME: Record<PreflightForm, string> = { GSTR1: 'GSTR-1 JSON', GSTR3B: 'GSTR-3B JSON', IFF: 'IFF JSON', CMP08: 'CMP-08' };
  // R6-C4: the filing strip (FilingStrip.tsx) keeps "downloaded" / "filed" on the period's compliance rows.
  const filerFrequency: FilerFrequency = compositionProfile ? 'composition' : (localDb.settings.get().gst_filing_frequency ?? 'monthly');
  const [stripVersion, setStripVersion] = useState(0);
  const downloaded = (form: PreflightForm) => {
    rememberDownload(stripReturn(period, form, filerFrequency, periodRange(period), label), gstin);
    setStripVersion((v) => v + 1);
  };
  const downloadGstr1 = () => {
    download(`${fileBase}.json`, 'application/json', JSON.stringify(buildGstr1Json(g1, { gt: Number(turnover.gt) || 0, curGt: Number(turnover.curGt) || 0 }), null, 2));
    return true;
  };
  const downloadIff = () => {
    // 7O (7.98): IFF for QRMP months 1–2 — B2B / CDNR only, ₹50 lakh a month (working paper).
    const chk = iffCheck(g1, period, periodRange(period).from);
    if (chk.warnings.includes('OVER_LIMIT')) notify(o7T('iffOver', { value: formatMoney(chk.value) }), 'error');
    else if (chk.warnings.includes('EMPTY')) {
      notify(o7T('iffEmpty'), 'info');
      return false;
    }
    download(`IFF_${gstin}_${g1.fp}.json`, 'application/json', JSON.stringify(buildIffJson(g1), null, 2));
    return true;
  };
  const downloadGstr3b = () => {
    download(`GSTR3B_${gstin}_${g1.fp}.json`, 'application/json', JSON.stringify(buildGstr3bJson(g3, gstin, g1.fp), null, 2));
    return true;
  };
  /** Clean → download now; otherwise show the grouped problems first ("Download anyway" / "Review"). R6-C4: per form. */
  const guarded = (form: PreflightForm, run: () => boolean) => {
    if (needsPreflight(buildPreflight(preflightInput, form))) return setPending({ form, run });
    if (run()) downloaded(form);
  };
  const warn = checkCount > 0 ? `${checkCount} ⚠` : undefined;
  const badge = checkCount > 0 ? <span className={filing.badge} title={fiT('badgeTitle', { n: checkCount })} data-json-badge>{checkCount} ⚠</span> : null;

  // Arrow keys move between section tabs across the groups (Tab still walks every tab button).
  // R5-C: a pack tab is listed only with one of its packs on (or while it is the open tab).
  const packs = activePacks(localDb.settings.get());
  const listed = (id: GstTabId) => !PACK_GST_TABS[id] || id === tab || PACK_GST_TABS[id]!.some((p) => packs.includes(p));


  const counts: Partial<Record<TabId, number>> = {
    b2b: g1.b2b.length, b2cl: g1.b2cl.length, b2cs: g1.b2cs.length, cdnr: g1.cdnr.length,
    cdnur: g1.cdnur.length, exp: g1.exp.length, nil: g1.nil.length, at: g1.at?.length ?? 0, txpd: g1.txpd?.length ?? 0, hsn: g1.hsn.length, docs: g1.docIssue.length,
    amend: amendCount,
    eco: (g1.eco?.tcs.length ?? 0) + (g1.eco?.pay95.length ?? 0),
  };

  const printSummary = () => {
    const html = buildSummaryHtml(report, label, profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstin)?.companyName);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const w = window.open(url, '_blank');
    if (w) w.addEventListener('load', () => printWhenReady(w));
    else notify(gstT('popupBlocked'), 'error');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  /* ── column sets ── */
  const docCols = <T extends DocRow>(isNote = false): Column<T>[] => [
    { key: 'ctin', label: gstT('colGstin'), col: 'id', render: (r) => <span className={surface.mono}>{r.ctin || '-'}</span> },
    { key: 'party', label: gstT('colReceiver'), col: 'name', render: (r) => r.partyName || '-' },
    {
      key: 'no',
      col: 'id',
      label: isNote ? gstT('colNoteNo') : gstT('colInvoiceNo'),
      render: (r) => <Link to={`/invoice/${r.invoiceId}`} className={local.issueLink}>{r.number || gstT('noNumber')}</Link>,
    },
    { key: 'date', label: gstT('colDate'), col: 'date', render: (r) => formatDate(r.date) },
    { key: 'value', label: gstT('colValue'), numeric: true, render: (r) => <Money value={r.value} />, total: (r) => r.value },
    { key: 'pos', label: gstT('colPos'), render: (r) => pos(r.pos) },
    { key: 'rate', label: gstT('colRate'), numeric: true, render: (r) => r.items.map((i) => i.rate).join(', ') || '-' },
    { key: 'txval', label: gstT('colTaxable'), numeric: true, render: (r) => <Money value={r.taxable} />, total: (r) => r.taxable },
    { key: 'igst', label: 'IGST', numeric: true, render: (r) => <Money value={r.igst} />, total: (r) => r.igst },
    { key: 'cgst', label: 'CGST', numeric: true, render: (r) => <Money value={r.cgst} />, total: (r) => r.cgst },
    { key: 'sgst', label: 'SGST', numeric: true, render: (r) => <Money value={r.sgst} />, total: (r) => r.sgst },
  ];

  const hsnTable = (rows: HsnRow[], caption: string) => (
    <DataTable
      caption={caption}
      emptyText={gstT('noHsn')}
      rows={rows}
      rowKey={(r) => `${r.hsn}${r.uqc}${r.rate}`}
      columns={[
        { key: 'h', label: 'HSN/SAC', render: (r) => <span className={surface.mono}>{r.hsn}</span> },
        { key: 'd', label: gstT('colDescription'), render: (r) => r.description },
        { key: 'u', label: gstT('colUqc'), render: (r) => r.uqc },
        { key: 'q', label: gstT('colQty'), numeric: true, render: (r) => r.qty },
        { key: 'v', label: gstT('colTotalValue'), numeric: true, render: (r) => <Money value={r.value} />, total: (r) => r.value },
        { key: 'r', label: gstT('colRate'), numeric: true, render: (r) => r.rate },
        { key: 't', label: gstT('colTaxable'), numeric: true, render: (r) => <Money value={r.taxable} />, total: (r) => r.taxable },
        { key: 'i', label: 'IGST', numeric: true, render: (r) => <Money value={r.igst} />, total: (r) => r.igst },
        { key: 'c', label: 'CGST', numeric: true, render: (r) => <Money value={r.cgst} />, total: (r) => r.cgst },
        { key: 's', label: 'SGST', numeric: true, render: (r) => <Money value={r.sgst} />, total: (r) => r.sgst },
      ]}
    />
  );

  const sectionBody = () => {
    switch (tab) {
      case 'b2b':
        return <DataTable columns={docCols()} rows={g1.b2b} rowKey={(r) => r.invoiceId} caption={gstT('capB2b')} emptyText={gstT('emptyB2b')} />;
      case 'b2cl':
        return <DataTable columns={docCols()} rows={g1.b2cl} rowKey={(r) => r.invoiceId} caption={gstT('capB2cl')} emptyText={gstT('emptyB2cl')} />;
      case 'cdnr':
        return <DataTable columns={docCols(true)} rows={g1.cdnr} rowKey={(r) => r.invoiceId} caption={gstT('capCdnr')} emptyText={gstT('emptyCdnr')} />;
      case 'cdnur': {
        const cols: Column<CdnRow>[] = [
          ...docCols<CdnRow>(true),
          { key: 'typ', label: gstT('colUrType'), render: (r) => r.unregType ?? '' },
        ];
        return <DataTable columns={cols} rows={g1.cdnur} rowKey={(r) => r.invoiceId} caption={gstT('capCdnur')} emptyText={gstT('emptyCdnur')} />;
      }
      case 'exp': {
        const cols: Column<ExportRow>[] = [
          ...docCols<ExportRow>().filter((c) => c.key !== 'ctin'),
          { key: 'typ', label: gstT('colType'), render: (r) => (r.expType === 'WPAY' ? gstT('withIgst') : gstT('withoutIgst')) },
        ];
        return <DataTable columns={cols} rows={g1.exp} rowKey={(r) => r.invoiceId} caption={gstT('capExp')} emptyText={gstT('emptyExp')} />;
      }
      case 'b2cs':
        return (
          <DataTable
            caption={gstT('capB2cs')}
            emptyText={gstT('emptyB2cs')}
            rows={g1.b2cs}
            rowKey={(r) => `${r.supply}${r.pos}${r.rate}`}
            columns={[
              { key: 'sply', label: gstT('colSupply'), render: (r) => (r.supply === 'INTRA' ? gstT('intra') : gstT('inter')) },
              { key: 'pos', label: gstT('colPos'), render: (r) => pos(r.pos) },
              { key: 'rate', label: gstT('colRate'), numeric: true, render: (r) => r.rate },
              { key: 'tx', label: gstT('colTaxable'), numeric: true, render: (r) => <Money value={r.txval} />, total: (r) => r.txval },
              { key: 'i', label: 'IGST', numeric: true, render: (r) => <Money value={r.igst} />, total: (r) => r.igst },
              { key: 'c', label: 'CGST', numeric: true, render: (r) => <Money value={r.cgst} />, total: (r) => r.cgst },
              { key: 's', label: 'SGST', numeric: true, render: (r) => <Money value={r.sgst} />, total: (r) => r.sgst },
            ]}
          />
        );
      case 'nil':
        return (
          <DataTable
            caption={gstT('capNil')}
            emptyText={gstT('emptyNil')}
            rows={g1.nil}
            rowKey={(r) => r.type}
            columns={[
              { key: 'd', label: gstT('colDescription'), render: (r) => nilLabel(r.type) },
              { key: 'n', label: gstT('colNil'), numeric: true, render: (r) => <Money value={r.nil} />, total: (r) => r.nil },
              { key: 'e', label: gstT('colExempt'), numeric: true, render: (r) => <Money value={r.exempt} />, total: (r) => r.exempt },
              { key: 'g', label: gstT('colNonGst'), numeric: true, render: (r) => <Money value={r.nonGst} />, total: (r) => r.nonGst },
            ]}
          />
        );
      case 'at':
      case 'txpd': {
        const rows = (tab === 'at' ? g1.at : g1.txpd) ?? [];
        const cols: Column<AdvanceTableRow>[] = [
          { key: 'pos', label: gstT('colPos'), render: (r) => pos(r.pos) },
          { key: 'sply', label: gstT('colSupply'), render: (r) => (r.supply === 'INTRA' ? gstT('intra') : gstT('inter')) },
          { key: 'rate', label: gstT('colRate'), numeric: true, render: (r) => r.rate },
          { key: 'g', label: gstT('colGross'), numeric: true, render: (r) => <Money value={r.gross} />, total: (r) => r.gross },
          { key: 'tx', label: tab === 'at' ? gstT('colAdvReceived') : gstT('colAdvAdjusted'), numeric: true, render: (r) => <Money value={r.taxable} />, total: (r) => r.taxable },
          { key: 'i', label: 'IGST', numeric: true, render: (r) => <Money value={r.igst} />, total: (r) => r.igst },
          { key: 'c', label: 'CGST', numeric: true, render: (r) => <Money value={r.cgst} />, total: (r) => r.cgst },
          { key: 's', label: 'SGST', numeric: true, render: (r) => <Money value={r.sgst} />, total: (r) => r.sgst },
        ];
        return (
          <>
            <p className={controls.hint} style={{ margin: 0 }}>
              {tab === 'at' ? gstT('hint11a') : gstT('hint11b')}
              {' '}{gstT('alsoIn3b')} <Link to="/receivables?tab=advances" className={local.issueLink}>{gstT('openAdvances')}</Link>. {gstT('verifyCa')}
            </p>
            <DataTable columns={cols} rows={rows} rowKey={(r) => `${r.pos}${r.rate}${r.supply}`} caption={tab === 'at' ? gstT('cap11a') : gstT('cap11b')}
              emptyText={tab === 'at' ? gstT('empty11a') : gstT('empty11b')} />
          </>
        );
      }
      case 'hsn': {
        const hint = (
          <p className={controls.hint} style={{ margin: 0 }}>
            {gstT('hsnHint', { digits: g1.hsnMinDigits, turnover: lastFyTurnover ? formatMoney(lastFyTurnover) : gstT('hsnNotEntered') })}
            {g1.hsnSplit ? ` ${gstT('hsnSplit')}` : ''}
          </p>
        );
        if (!g1.hsnSplit) return <>{hint}{hsnTable(g1.hsn, gstT('capHsn'))}</>;
        return (
          <>
            {hint}
            <h3 className={local.tbHeading}>{gstT('hsnB2bHead')}</h3>
            {hsnTable(g1.hsnB2b, gstT('capHsnB2b'))}
            <h3 className={local.tbHeading}>{gstT('hsnB2cHead')}</h3>
            {hsnTable(g1.hsnB2c, gstT('capHsnB2c'))}
          </>
        );
      }
      case 'docs':
        return (
          <>
          <DataTable
            caption={gstT('capDocs')}
            emptyText={gstT('emptyDocs')}
            rows={g1.docIssue}
            rowKey={(r) => `${r.docType}${r.series}`}
            columns={[
              { key: 't', label: gstT('colDocType'), render: (r) => r.docType },
              { key: 's', label: gstT('colSeries'), render: (r) => <span className={surface.mono}>{r.series}</span> },
              { key: 'f', label: gstT('colFrom'), render: (r) => <span className={surface.mono}>{r.from}</span> },
              { key: 'to', label: gstT('colTo'), render: (r) => <span className={surface.mono}>{r.to}</span> },
              { key: 'tot', label: gstT('colTotal'), numeric: true, render: (r) => r.total, total: (r) => r.total, totalFormat: String },
              { key: 'c', label: gstT('colCancelled'), numeric: true, render: (r) => r.cancelled, total: (r) => r.cancelled, totalFormat: String },
              { key: 'n', label: gstT('colNetIssued'), numeric: true, render: (r) => r.netIssued, total: (r) => r.netIssued, totalFormat: String },
            ]}
          />
          <h3 className={local.tbHeading}>{gstT('gapsHead', { fy: fyLabel })}</h3>
          {gaps.length === 0 ? (
            <p className={controls.hint}>{gstT('noGaps')}</p>
          ) : (
            <ul className={local.gapList}>
              {gaps.map((g) => (
                <li key={`${g.prefix}${g.fy}`}>
                  <strong className={surface.mono}>{g.prefix}/FY{g.fy}</strong>: {gstT(g.missingCount === 1 ? 'gapOne' : 'gapMany', { n: g.missingCount, highest: String(g.highest).padStart(4, '0') })}{' '}
                  <span className={surface.mono}>{g.missingNumbers.slice(0, 12).join(', ')}{g.missingCount > 12 ? ' …' : ''}</span>
                </li>
              ))}
            </ul>
          )}
          <p className={controls.hint}>
            {gstT('rule46')}
          </p>
          </>
        );
      case 'amend': {
        const amendCols = <T extends AmendDocRow>(isNote = false): Column<T>[] => [
          { key: 'orig', label: isNote ? gstT('colOrigNote') : gstT('colOrigInvoice'), render: (r) => <span className={surface.mono}>{r.origNumber} · {formatDate(r.origDate)}</span> },
          { key: 'op', label: gstT('colFiledIn'), render: (r) => `${r.origPeriod.slice(0, 2)}/${r.origPeriod.slice(2)}` },
          ...docCols<T>(isNote),
        ];
        const empty = gstT('noneInPeriod');
        return (
          <>
            <p className={controls.hint} style={{ margin: 0 }}>
              {gstT('amendHint', { period: label })}
            </p>
            {!!am?.expa?.length && <DataTable columns={amendCols()} rows={am.expa} rowKey={(r) => r.invoiceId} caption="EXPA" emptyText={empty} />}
            <h3 className={local.tbHeading}>{gstT('b2baHead')}</h3>
            <DataTable columns={amendCols()} rows={am?.b2ba ?? []} rowKey={(r) => r.invoiceId} caption="B2BA" emptyText={empty} />
            <h3 className={local.tbHeading}>{gstT('b2claHead')}</h3>
            <DataTable columns={amendCols()} rows={am?.b2cla ?? []} rowKey={(r) => r.invoiceId} caption="B2CLA" emptyText={empty} />
            <h3 className={local.tbHeading}>{gstT('cdnraHead')}</h3>
            <DataTable columns={amendCols<AmendCdnRow>(true)} rows={am?.cdnra ?? []} rowKey={(r) => r.invoiceId} caption="CDNRA" emptyText={empty} />
            <h3 className={local.tbHeading}>{gstT('cdnuraHead')}</h3>
            <DataTable columns={amendCols<AmendCdnRow>(true)} rows={am?.cdnura ?? []} rowKey={(r) => r.invoiceId} caption="CDNURA" emptyText={empty} />
            <h3 className={local.tbHeading}>{gstT('b2csaHead')}</h3>
            <DataTable
              caption="B2CSA"
              emptyText={empty}
              rows={am?.b2csa ?? []}
              rowKey={(r) => `${r.omon}${r.supply}${r.pos}${r.rate}`}
              columns={[
                { key: 'm', label: gstT('colOrigMonth'), render: (r) => `${r.omon.slice(0, 2)}/${r.omon.slice(2)}` },
                { key: 'sply', label: gstT('colSupply'), render: (r) => (r.supply === 'INTRA' ? gstT('intra') : gstT('inter')) },
                { key: 'pos', label: gstT('colPos'), render: (r) => pos(r.pos) },
                { key: 'rate', label: gstT('colRate'), numeric: true, render: (r) => r.rate },
                { key: 'tx', label: gstT('colTaxableRevised'), numeric: true, render: (r) => <Money value={r.txval} /> },
                { key: 'i', label: 'IGST', numeric: true, render: (r) => <Money value={r.igst} /> },
                { key: 'c', label: 'CGST', numeric: true, render: (r) => <Money value={r.cgst} /> },
                { key: 's', label: 'SGST', numeric: true, render: (r) => <Money value={r.sgst} /> },
              ]}
            />
            {/* PENDING 44: Table 8 / 12 / 13 have no amendment section — what this period's amendments change in them. */}
            {(am?.nilA || am?.hsnA || am?.docA) && (
              <>
                <h3 className={local.tbHeading}>{gstT('amendEffectsHead')}</h3>
                <p className={controls.hint} style={{ margin: 0 }}>{gstT('amendEffectsHint')}</p>
                {am.nilA && (
                  <DataTable
                    caption={gstT('capNil')}
                    emptyText=""
                    rows={am.nilA}
                    rowKey={(r) => `a${r.type}`}
                    columns={[
                      { key: 'd', label: gstT('colDescription'), render: (r) => nilLabel(r.type) },
                      { key: 'n', label: gstT('colNil'), numeric: true, render: (r) => <Money value={r.nil} /> },
                      { key: 'e', label: gstT('colExempt'), numeric: true, render: (r) => <Money value={r.exempt} /> },
                      { key: 'g', label: gstT('colNonGst'), numeric: true, render: (r) => <Money value={r.nonGst} /> },
                    ]}
                  />
                )}
                {am.hsnA && hsnTable(am.hsnA, gstT('capHsn'))}
                {am.docA && (
                  <DataTable
                    caption={gstT('capDocs')}
                    emptyText=""
                    rows={am.docA}
                    rowKey={(r) => `d${r.invoiceId}`}
                    columns={[
                      { key: 'o', label: gstT('colOrigInvoice'), render: (r) => <span className={surface.mono}>{r.origNumber} · {formatDate(r.origDate)}</span> },
                      { key: 'p', label: gstT('colFiledIn'), render: (r) => `${r.origPeriod.slice(0, 2)}/${r.origPeriod.slice(2)}` },
                      { key: 'n', label: gstT('colRevisedDoc'), render: (r) => <span className={surface.mono}>{r.number} · {formatDate(r.date)}</span> },
                    ]}
                  />
                )}
              </>
            )}
          </>
        );
      }
      case 'eco':
        return (
          <Suspense fallback={<p className={controls.hint}>Loading…</p>}>
            <EcoView g1={g1} g3={g3} />
          </Suspense>
        );
      case 'composition':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <CompositionView invoices={invoices} purchases={purchases} period={period} gstin={gstin} filerStateCode={filerStateCode} category={compositionProfile?.composition_category} />
          </Suspense>
        );
      case 'gstr3b':
        return (
          <>
            <Gstr3bView report={g3} onOpenSetOff={() => setTab('setoff')} />
            <Suspense fallback={null}><Gst8dPanel view="3b" period={period} gstin={gstin} g1={g1} g3={g3} /></Suspense>
          </>
        );
      case 'guards':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <Gst8dPanel key={bandTick} view="guards" period={period} gstin={gstin} g1={g1} g3={g3} invoices={invoices} notify={notify} />
          </Suspense>
        );
      case 'setoff':
      case 'purhsn':
      case 'recon':
      case 'hsnmaster':
      case 'gstr9c':
      case 'rcmdocs':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            {tab === 'setoff' && <SetOffPanel report={g3} period={period} gstin={gstin} stateCode={filerStateCode} turnover={lastFyTurnover} notify={notify} />}
            {tab === 'purhsn' && <PurchaseHsnView period={period} filerStateCode={filerStateCode} />}
            {tab === 'recon' && <ReconMonthly period={period} gstin={gstin} filerStateCode={filerStateCode} />}
            {tab === 'hsnmaster' && <HsnMasterPanel notify={notify} />}
            {tab === 'rcmdocs' && <RcmDocsPanel notify={notify} />}
            {tab === 'gstr9c' && <Gstr9cView fyStart={period.fyStart} gstin={gstin} filerStateCode={filerStateCode} turnover={Number(turnover.curGt) || 0} />}
          </Suspense>
        );
      case 'cashref':
      case 'isd':
      case 'ewbcons':
      case 'bygstin':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <Gst7rPanel view={tab} period={period} gstin={gstin} g1={g1} g3={g3} invoices={invoices} purchases={purchases} notify={notify} />
          </Suspense>
        );
      case 'gstr2b':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <Gstr2bView period={period} gstin={gstin} filerStateCode={filerStateCode} notify={notify} />
          </Suspense>
        );
      case 'portal-files':
      case 'eway-desk':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            {tab === 'portal-files'
              ? <PortalFilesView g1={g1} period={period} gstin={gstin} turnover={{ gt: Number(turnover.gt) || 0, curGt: Number(turnover.curGt) || 0 }} notify={notify} />
              : <EwayDesk notify={notify} />}
          </Suspense>
        );
      case 'common-credit':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <CommonCreditView notify={notify} />
          </Suspense>
        );
      case 'hotel-gst':
        return <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}><HotelGstTab notify={notify} /></Suspense>;
      case 'export-desk':
        return (
          <Suspense fallback={<p className={controls.hint}>{gstT('loading')}</p>}>
            <ExportDesk notify={notify} />
          </Suspense>
        );
      case 'compliance':
        return <ComplianceView invoices={invoices} purchases={purchases} gstin={gstin} stateCode={filerStateCode} turnover={lastFyTurnover} notify={notify} />;
      default:
        return null;
    }
  };

  // Same rows as the CSV, as an Excel workbook (writer loaded on demand).
  const downloadSectionXlsx = async () => {
    try {
      const { downloadXlsx, csvRowsToCells } = await import('../lib/xlsx');
      const rows = csvRowsToCells(parseCsv(sectionCsv(g1, tab as SectionId), { delimiter: ',' }));
      await downloadXlsx(`${fileBase}_${tab}.xlsx`, [{ name: TABS.find((x) => x.id === tab)?.label ?? tab, rows }]);
    } catch {
      notify(gstT('xlsxFailed'), 'error');
    }
  };

  const csvTabs: SectionId[] = ['b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'exp', 'nil', 'at', 'txpd', 'hsn', 'docs', 'amend', 'eco'];
  const isCsvTab = (csvTabs as string[]).includes(tab);

  const t = g1.totals;
  // UX-C R4: StatCard tiles, money with ₹.
  const tiles = [
    { label: gstT('tileTaxable'), icon: IndianRupee, value: `₹${formatMoney(t.taxable)}`, hint: gstT('tileTaxableHint', { n: g1.counts.included }) },
    { label: 'IGST', icon: IndianRupee, value: `₹${formatMoney(t.igst)}`, hint: gstT('tileIgstHint') },
    { label: 'CGST + SGST', icon: IndianRupee, value: `₹${formatMoney(t.cgst + t.sgst)}`, hint: `CGST ₹${formatMoney(t.cgst)} · SGST ₹${formatMoney(t.sgst)}` },
    { label: gstT('tileCash'), icon: Wallet, value: `₹${formatMoney(g3.payment.cash.igst + g3.payment.cash.cgst + g3.payment.cash.sgst)}`, hint: gstT('tileCashHint') },
  ];

  return (
    <Page
      title={gstT('title')}
      subtitle={gstT('subtitle')}
      actions={
        // UX-L3: the seven exports in one "Download" menu (the filing strip below keeps its per-form buttons).
        // UX-C: the JSON header turnover sits in "More actions".
        <HeaderActions more={[{ label: uxcGstT('turnover'), icon: <IndianRupee size={16} />, onSelect: () => setTurnoverOpen(true), attrs: { 'data-gst-turnover': true } }]}
          primary={<Menu
          label={gstT('download')}
          triggerClassName={controls.btnPrimary}
          trigger={<><Download size={16} aria-hidden /> {gstT('download')} {badge} <ChevronDown size={14} aria-hidden /></>}
          items={[
            { label: 'GSTR-1 JSON', icon: <FileJson size={16} />, hint: warn, disabled: !hasData || !gstin, title: !gstin ? gstT('needGstin1') : undefined,
              onSelect: () => guarded('GSTR1', downloadGstr1), attrs: { 'data-gstr1-json': true } },
            ...(period.kind === 'month' && isIffMonth(period)
              ? [{ label: 'IFF JSON', icon: <FileJson size={16} />, hint: warn, disabled: !hasData || !gstin, title: o7T('iffTitle'),
                  onSelect: () => guarded('IFF', downloadIff), attrs: { 'data-iff-json': true } }]
              : []),
            { label: 'GSTR-3B JSON', icon: <FileJson size={16} />, hint: warn, disabled: !hasData || !gstin, title: !gstin ? gstT('needGstin3b') : gstT('json3bTitle'),
              onSelect: () => guarded('GSTR3B', downloadGstr3b), attrs: { 'data-gstr3b-json': true } },
            { label: 'GSTR-3B CSV', icon: <FileSpreadsheet size={16} />, disabled: !hasData,
              onSelect: () => download(`GSTR3B_${gstin || 'all'}_${g1.fp}.csv`, 'text/csv', gstr3bCsv(g3)) },
            { label: gstT('printSummary'), icon: <Printer size={16} />, disabled: !hasData, onSelect: printSummary, separator: true },
            { label: 'GSTR-9', icon: <CalendarRange size={16} />, title: gstT('gstr9Title'), onSelect: () => setAnnualOpen('gstr9') },
            { label: gstT('bulk'), icon: <Files size={16} />, title: gstT('bulkTitle'), onSelect: () => setAnnualOpen('bulk') },
          ]}
        />} />
      }
      notices={
        <>
          <Suspense fallback={null}><ScreenTip id="gst" /></Suspense>
          {/* R6-A3 / UX-C R15: one fixed line, the CA note pill and a visible "Scope and limits" link that opens the text. */}
          <details className={local.caMore} data-gst-working-paper>
            <summary><CaNote>{helpT('workingPaper')} {gstT('disclaimerStrong')}</CaNote>
              <span className={`lk ${local.caScope}`}>{helpT('scope')} <ChevronDown size={14} aria-hidden /></span></summary>
            <p className={surface.sectionNote}>{gstT('disclaimer')}</p>
          </details>
          {compositionProfile && (
            <div className={`${surface.card} ${local.disclaimer}`} role="note" data-composition-banner>
              <ShieldAlert size={18} aria-hidden style={{ flexShrink: 0, color: 'var(--sys-orange-ink)' }} />
              <span>
                <strong>{gstT('compositionStrong', { name: compositionProfile.companyName || gstT('thisProfile') })}</strong> {gstT('compositionText')}
              </span>
            </div>
          )}
        </>
      }
    >
      <Modal open={turnoverOpen} onClose={() => setTurnoverOpen(false)} title={uxcGstT('turnover')} size="sm"
        footer={<button type="button" className={controls.btnPrimary} onClick={() => setTurnoverOpen(false)} data-turnover-done>{uxcGstT('done')}</button>}>
        <div className={controls.field}>
          <label className={controls.label} htmlFor="gst-turnover-gt">{gstT('lastFyTurnover')}</label>
          <input id="gst-turnover-gt" className={controls.input} inputMode="decimal" value={turnover.gt} aria-describedby="gst-turnover-hint"
            onChange={(e) => patchTurnover({ ...turnover, gt: e.target.value.replace(/[^0-9.]/g, '') })} />
        </div>
        <div className={controls.field}>
          <label className={controls.label} htmlFor="gst-turnover-cur">{gstT('thisFyTurnover')}</label>
          <input id="gst-turnover-cur" className={controls.input} inputMode="decimal" value={turnover.curGt} aria-describedby="gst-turnover-hint"
            onChange={(e) => patchTurnover({ ...turnover, curGt: e.target.value.replace(/[^0-9.]/g, '') })} />
        </div>
        <p className={controls.hint} id="gst-turnover-hint">
          {nodes(gstT('turnoverHint'), { gt: <code>gt</code>, curGt: <code>cur_gt</code> })}
        </p>
      </Modal>

      {annualOpen && (
        <Suspense fallback={null}>
          <Gstr9Modal open={annualOpen === 'gstr9'} onClose={() => setAnnualOpen('')} fyStart={period.fyStart} fyOptions={fyOptions}
            gstin={gstin} filerStateCode={filerStateCode} storedTurnover={{ gt: lastFyTurnover, curGt: Number(turnover.curGt) || 0 }}
            filerName={profiles.find((p) => p?.companyGstin?.trim().toUpperCase() === gstin)?.companyName} />
          <BulkEInvoiceModal open={annualOpen === 'bulk'} onClose={() => setAnnualOpen('')}
            from={periodRange(period).from} to={periodRange(period).to} periodLabel={label} />
        </Suspense>
      )}

      {pending && (
        <Suspense fallback={null}>
          <PreflightDialog
            form={pending.form ? FORM_NAME[pending.form] : null}
            groups={pending.form ? buildPreflight(preflightInput, pending.form) : preflight}
            onClose={() => setPending(null)}
            onDownload={pending.run ? () => {
              const { run, form } = pending;
              setPending(null);
              if (run?.() && form) downloaded(form);
            } : undefined}
            onReview={() => {
              setPending(null);
              setTab('guards');
              navigate('/gst-reports?tab=guards', { replace: true });
            }}
          />
        </Suspense>
      )}

      <div className={surface.statGrid}>
        {tiles.map((x) => <StatCard key={x.label} label={x.label} icon={x.icon} value={x.value} hint={x.hint} />)}
      </div>

      <TabStrip label={gstT('sections')} idPrefix="gst" panelId="gst-panel" value={tab} onChange={setTab}
        items={GST_TAB_ORDER.filter(listed).map((id) => ({ id, label: tabLabel(TABS.find((x) => x.id === id)) ?? id, count: counts[id], group: groupOfTab(id) }))}
        groups={GST_TAB_GROUPS.map((g) => ({ id: g.id, label: fiT(GROUP_LABEL[g.id]) }))}
        primary={GST_PRIMARY.map((p) => (typeof p === 'string' ? p : { ...p, label: fiT(GROUP_LABEL[p.group]) }))} />

      <div className={styles.filters} role="group" aria-label={gstT('filters')} data-gst-filters data-filter-bar>
        <PeriodPicker value={period} onChange={setPeriod} fyOptions={fyOptions} />
        <label className={local.periodField}>
          <span className={controls.label}>{gstT('filerGstin')}</span>
          <SelectField className={controls.select} value={gstin} onChange={(e) => setGstin(e.target.value)}>
            <option value="">{gstT('allProfiles')}</option>
            {gstins.map((x) => (
              <option key={x} value={x}>{x}</option>
            ))}
          </SelectField>
        </label>
        {period.kind !== 'month' && (
          <p className={controls.hint} style={{ margin: 0 }}>
            {gstT('qrmpHint', { fp: g1.fp })}
          </p>
        )}
      </div>

      <FilingStrip period={period} label={label} gstin={gstin} frequency={filerFrequency} checkCount={checkCount} onCheck={() => setPending({ form: null })}
        portalErrors={portalErrors} portalLabel={dkT('tab.portal')} onPortalErrors={() => setTab('portal-files')} canDownload={hasData && !!gstin}
        onDownload={(f) => guarded(f, f === 'GSTR1' ? downloadGstr1 : f === 'IFF' ? downloadIff : downloadGstr3b)} version={stripVersion}
        needGstinTitle={!gstin ? { GSTR1: gstT('needGstin1'), IFF: gstT('needGstin1'), GSTR3B: gstT('needGstin3b') } : undefined} onError={(m) => notify(m, 'error')} />

      <ReconBanner issues={issues} />

      {!hasData && !g3.purchasesConsidered && (
        <div className={surface.card} data-gst-empty>
          <EmptyState
            icon={Files}
            title={helpT('gstEmptyTitle', { period: label })}
            text={helpT('gstEmptyText')}
            action={
              <EmptyActions help="gst-reports">
                <button type="button" className={controls.btnPrimary} onClick={() => document.querySelector<HTMLElement>('[data-gst-filters] select, [data-gst-filters] input')?.focus()}>{helpT('changePeriod')}</button>
                <Link to="/invoice" className={controls.btnOutline}>{helpT('newInvoice')}</Link>
                <Link to="/expenses?tab=bills" className={controls.btnOutline}>{helpT('addBill')}</Link>
              </EmptyActions>
            }
          />
        </div>
      )}

      <section className={surface.card} aria-label={gstT('sections')}>
        {(hasData || g3.purchasesConsidered) && <Suspense fallback={null}><AboutStrip /></Suspense>}
        <div className={local.tabBody} role="tabpanel" id="gst-panel" aria-labelledby={`gst-tab-${tab}`}>
          <div className={local.toolbar}>
            <h2 className={local.tbHeading}>{TAB_TERM[tab] ? <Term id={TAB_TERM[tab]!}>{tabLabel(TABS.find((x) => x.id === tab))}</Term> : tabLabel(TABS.find((x) => x.id === tab))}{tab === 'compliance' || tab === 'hsnmaster' || tab === 'rcmdocs' || tab === 'isd' || tab === 'ewbcons' ? '' : tab === 'recon' || tab === 'gstr9c' ? ` · FY ${String(period.fyStart).slice(2)}-${String(period.fyStart + 1).slice(2)}` : ` · ${label}`}</h2>
            {isCsvTab && (
              <span className={local.toolbar} data-filter-end>
                <button type="button" className={`${controls.btn} ${controls.btnOutline} ${controls.btnSm}`}
                  onClick={() => download(`${fileBase}_${tab}.csv`, 'text/csv', sectionCsv(g1, tab as SectionId))}>
                  <Download size={14} aria-hidden /> {gstT('downloadCsv')}
                </button>
                <button type="button" className={`${controls.btn} ${controls.btnOutline} ${controls.btnSm}`}
                  onClick={() => void downloadSectionXlsx()}>
                  <Download size={14} aria-hidden /> {dlT('excel')}
                </button>
              </span>
            )}
          </div>
          {tab === 'overview' ? (
            <Overview />
          ) : (
            sectionBody()
          )}
        </div>
      </section>
      {toastNode}
    </Page>
  );

  function Overview() {
    if (!hasData) {
      return (
        <p className={surface.sectionNote}>
          {nodes(gstT('noData'), { period: label, link: <Link to="/invoice" className={local.issueLink}>{gstT('creatorLink')}</Link> })}
        </p>
      );
    }
    const rows = [
      { id: 'b2b' as const, name: gstT('ovB2b'), n: g1.b2b.length, tx: sumOf(g1.b2b, 'taxable'), tax: sumOf(g1.b2b, 'igst') + sumOf(g1.b2b, 'cgst') + sumOf(g1.b2b, 'sgst') },
      { id: 'b2cl' as const, name: gstT('ovB2cl'), n: g1.b2cl.length, tx: sumOf(g1.b2cl, 'taxable'), tax: sumOf(g1.b2cl, 'igst') },
      { id: 'b2cs' as const, name: gstT('ovB2cs'), n: g1.b2cs.length, tx: sumOf(g1.b2cs, 'txval'), tax: sumOf(g1.b2cs, 'igst') + sumOf(g1.b2cs, 'cgst') + sumOf(g1.b2cs, 'sgst') },
      { id: 'cdnr' as const, name: gstT('ovCdnr'), n: g1.cdnr.length, tx: sumOf(g1.cdnr, 'taxable'), tax: sumOf(g1.cdnr, 'igst') + sumOf(g1.cdnr, 'cgst') + sumOf(g1.cdnr, 'sgst') },
      { id: 'cdnur' as const, name: gstT('ovCdnur'), n: g1.cdnur.length, tx: sumOf(g1.cdnur, 'taxable'), tax: sumOf(g1.cdnur, 'igst') + sumOf(g1.cdnur, 'cgst') + sumOf(g1.cdnur, 'sgst') },
      { id: 'exp' as const, name: gstT('ovExp'), n: g1.exp.length, tx: sumOf(g1.exp, 'taxable'), tax: sumOf(g1.exp, 'igst') },
      ...(g1.at?.length ? [{ id: 'at' as const, name: gstT('ovAt'), n: g1.at.length, tx: sumOf(g1.at, 'taxable'), tax: sumOf(g1.at, 'igst') + sumOf(g1.at, 'cgst') + sumOf(g1.at, 'sgst') }] : []),
      ...(g1.txpd?.length ? [{ id: 'txpd' as const, name: gstT('ovTxpd'), n: g1.txpd.length, tx: sumOf(g1.txpd, 'taxable'), tax: sumOf(g1.txpd, 'igst') + sumOf(g1.txpd, 'cgst') + sumOf(g1.txpd, 'sgst') }] : []),
    ];
    return (
      <>
        <DataTable
          caption={gstT('capOverview')}
          emptyText=""
          rows={rows}
          rowKey={(r) => r.id}
          columns={[
            { key: 'n', label: gstT('colSection'), render: (r) => <button type="button" className={local.issueLink} style={{ background: 'none', border: 0, cursor: 'pointer', padding: 0 }} onClick={() => setTab(r.id)}>{r.name}</button> },
            { key: 'c', label: gstT('colRows'), numeric: true, render: (r) => r.n },
            { key: 'tx', label: gstT('colTaxable'), numeric: true, render: (r) => <Money value={r.tx} /> },
            { key: 'tax', label: gstT('colTax'), numeric: true, render: (r) => <Money value={r.tax} /> },
          ]}
        />
        <p className={surface.sectionNote}>
          {gstT('excluded', { drafts: g1.counts.drafts, cancelled: g1.counts.cancelled, notTax: g1.counts.notTaxDocs })}
        </p>
      </>
    );
  }
}

function sumOf<T>(rows: T[], key: string): number {
  return Math.round(rows.reduce((s, r) => s + ((r as Record<string, number>)[key] ?? 0), 0) * 100) / 100;
}

export default GstReports;
