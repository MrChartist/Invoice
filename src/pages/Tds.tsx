import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fyQuarterOf, loadChallans, loadManualDeductions, loadPayrollTdsChallans, loadReturnMarks, tdsDeductions, type TdsQuarter } from '../lib/tds-payables';
import { tcsCollections } from '../lib/tds-returns';
import { purchasesDb, paymentsDb } from '../lib/purchases';
import { vendorsDb } from '../lib/vendors';
import { getTable } from '../lib/storage';
import { todayInput } from '../lib/utils';
import type { InvoiceRecord } from '../types/invoice';
import { Page } from '../components/ui/Page';
import { useToast } from '../components/ui/useToast';
import { useCan } from '../hooks/useCan';
import { ChallansTab, DeductionsTab, Form16aTab, OverviewTab, ReturnsTab, TdsTiles, type TdsData } from '../components/tds/TdsTabs';
import { PeriodBar } from '../components/books/PeriodBar';
import { periodForPreset, type Period, type PeriodPreset } from '../lib/books';
import { useT } from '../i18n';
import { tdsT, type TdsKey } from '../i18n/areas/tds';
import { r7T } from '../i18n/areas/gst-tds-7r';
import { ita25T } from '../i18n/areas/ita2025';
import { ITA2025_FROM } from '../lib/ita2025';

// 7R (7.120): Form 27Q (non-residents) and the TRACES justification import — loaded when their tab opens.
const Form27qTab = lazy(() => import('../components/tds/Tds7rTabs').then((m) => ({ default: m.Form27qTab })));
const TracesTab = lazy(() => import('../components/tds/Tds7rTabs').then((m) => ({ default: m.TracesTab })));
// R6-A3 / A6: "About this tab" strip and the one-time tip (lazy).
const AboutStrip = lazy(() => import('../components/help/AboutStrip'));
const ScreenTip = lazy(() => import('../components/help/ScreenTip'));
// R8-C (TR-C2): our preceding-FY turnover for the 194Q buyer test (lazy).
const Buyer194qCard = lazy(() => import('../components/trade/Buyer194qCard'));
import { Landmark } from 'lucide-react';
import { EmptyState } from '../components/ui/EmptyState';
import { helpT } from '../i18n/areas/help-r6';
import controls from '../styles/controls.module.css';
import styles from './Books.module.css';
import { TabStrip } from '../components/ui/TabStrip'; // UX-L3: first five tabs + More
import { SelectField } from '../components/ui/SelectField';

const TABS: readonly { id: string; key?: TdsKey; label?: () => string }[] = [
  { id: 'overview', key: 'tabOverview' },
  { id: 'deductions', key: 'tabDeductions' },
  { id: 'challans', key: 'tabChallans' },
  { id: 'returns', key: 'tabReturns' },
  { id: '27q', label: () => r7T('tab27q') },
  { id: 'f16a', key: 'tab16a' },
  { id: 'traces', label: () => r7T('tabTraces') },
];
const tabText = (t: (typeof TABS)[number]) => (t.key ? tdsT(t.key) : t.label?.() ?? t.id);

function loadData(): TdsData {
  return {
    rows: tdsDeductions({ purchases: purchasesDb.all(), payments: paymentsDb.all(), manual: loadManualDeductions(), vendors: vendorsDb.all(), returns: getTable('purchase_returns') }),
    tcs: tcsCollections(getTable<InvoiceRecord>('invoices')),
    challans: [...loadChallans(), ...loadPayrollTdsChallans()], // 7P: + payroll TDS (192), read-only
    marks: loadReturnMarks(),
    manual: loadManualDeductions(),
  };
}

/** TDS & TCS (Tally parity): deductions, challans, interest, due dates, 26Q / 27EQ / 16A papers. */
export function Tds() {
  useT();
  const [params, setParams] = useSearchParams();
  const tabParam = params.get('tab');
  const tab = TABS.some((t) => t.id === tabParam) ? (tabParam as string) : 'overview';
  const today = todayInput();
  const now = fyQuarterOf(today)!;
  // UX-C R6: the one period control with year choices only (the page applies a whole FY: the one the range starts in).
  // No Custom: older years that have deductions or collections are offered as year chips instead.
  const [preset, setPreset] = useState<PeriodPreset>('this_fy');
  const [period, setPeriod] = useState<Period>(() => periodForPreset('this_fy'));
  const fy = fyQuarterOf(period.start)?.fy ?? now.fy;
  const [quarter, setQuarter] = useState<TdsQuarter>(now.quarter);
  const [data, setData] = useState<TdsData>(() => loadData());
  const { notify, toastNode } = useToast();
  const canEdit = useCan().can('books.edit');
  const refresh = useCallback(() => setData(loadData()), []);

  useEffect(() => {
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, [refresh]);

  // + / − step a whole year: a step onto this or last FY lights that chip again.
  const yearPreset = (r: Period): PeriodPreset =>
    (['this_fy', 'last_fy'] as const).find((p) => periodForPreset(p).start === r.start && periodForPreset(p).end === r.end) ?? 'custom';
  const olderYears = useMemo(() => {
    const set = new Set<number>();
    for (const r of [...data.rows, ...data.tcs]) if (r.fy < now.fy - 1) set.add(r.fy);
    return [...set].sort((a, b) => b - a);
  }, [data, now.fy]);
  // R10: one explanation per screen. With nothing recorded, the overview shows its empty state and no About strip.
  const empty = tab === 'overview' && data.rows.length === 0 && data.tcs.length === 0;
  const select = (id: string) => {
    const next = new URLSearchParams(params);
    next.set('tab', id);
    setParams(next, { replace: true });
  };

  return (
    <Page
      title={tdsT('title')}
      subtitle={tdsT('subtitle')}
      notices={
        <>
          <Suspense fallback={null}><ScreenTip id="tds" /></Suspense>
          {`${fy + 1}-03-31` >= ITA2025_FROM && <p className={controls.hint} data-ita2025-note>{ita25T('note')}</p>}
        </>
      }
    >
      <TdsTiles data={data} fy={fy} today={today} />
      <TabStrip label={tdsT('title')} idPrefix="tds" items={TABS.map((t) => ({ id: t.id, label: tabText(t) }))} value={tab} onChange={select} />
      <div className={`${styles.filters} no-print`} data-filter-bar>
        <PeriodBar preset={preset} period={period} presets={['this_fy', 'last_fy']} years={olderYears} savedViews={false}
          onChange={(p, range) => { setPreset(p === 'custom' ? yearPreset(range) : p); setPeriod(range); }} />
        {(tab === 'returns' || tab === 'f16a' || tab === '27q') && (
          <label className={controls.field}>
            <span className={controls.label}>{tdsT('quarter')}</span>
            <SelectField className={controls.select} value={quarter} onChange={(e) => setQuarter(Number(e.target.value) as TdsQuarter)}>
              {[1, 2, 3, 4].map((q) => <option key={q} value={q}>Q{q}</option>)}
            </SelectField>
          </label>
        )}
      </div>
      {!empty && <Suspense fallback={null}><AboutStrip /></Suspense>}
      <div role="tabpanel" id={`tds-panel-${tab}`} aria-labelledby={`tds-tab-${tab}`} tabIndex={0} className={styles.panel}>
        {!canEdit && tab !== 'overview' && <p className={controls.hint}>{tdsT('readOnly')}</p>}
        {empty && (
          <div data-tds-empty>
            <EmptyState icon={Landmark} title={helpT('tdsEmptyTitle')} text={helpT('tdsEmptyText')}
              action={<Link to="/expenses?tab=bills" className={controls.btnPrimary}>{helpT('addBillTds')}</Link>} />
          </div>
        )}
        {tab === 'overview' && <OverviewTab data={data} fy={fy} today={today} />}
        {tab === 'overview' && <Suspense fallback={null}><Buyer194qCard today={today} /></Suspense>}
        {tab === 'deductions' && <DeductionsTab data={data} fy={fy} today={today} canEdit={canEdit} onChanged={refresh} notify={notify} />}
        {tab === 'challans' && <ChallansTab data={data} canEdit={canEdit} onChanged={refresh} notify={notify} />}
        {tab === 'returns' && <ReturnsTab data={data} fy={fy} quarter={quarter} canEdit={canEdit} onChanged={refresh} notify={notify} />}
        {tab === 'f16a' && <Form16aTab data={data} fy={fy} quarter={quarter} />}
        {(tab === '27q' || tab === 'traces') && (
          <Suspense fallback={<p className={controls.hint}>{r7T('loading')}</p>}>
            {tab === '27q' ? <Form27qTab data={data} fy={fy} quarter={quarter} canEdit={canEdit} onChanged={refresh} notify={notify} /> : <TracesTab data={data} canEdit={canEdit} notify={notify} />}
          </Suspense>
        )}
      </div>
      {toastNode}
    </Page>
  );
}
