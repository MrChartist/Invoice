import { lazy, Suspense } from 'react';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { pick } from '../../store/pick';
import { useShallow } from 'zustand/react/shallow';
import { formatCurrency } from '../../lib/utils';
import {
  SUPPLY_TYPE_LABELS,
  type RoundMode,
  type SupplyType,
} from '../../types/invoice';

const ROUND_MODES: RoundMode[] = ['nearest', 'up', 'down', 'none'];
// R4-C1: LUT auto-fill from the register + hint (lazy, zero-rated supplies without payment only).
const LutHint = lazy(() => import('../trade/LutHint'));
// R8-C (TR-C2): Form 27C / 127 declaration, 206C(1F) value check, customer deducts 194Q (lazy).
const PartyTaxHints = lazy(() => import('../trade/PartyTaxHints'));
// R14 (PS-D3): the TDS a professional's client is expected to deduct on this fee note (lazy; professional profile or a client TDS default only).
const Tds194jHint = lazy(() => import('../prof/Tds194jHint'));
// R14 PS-C1: Sec 2(6) export-of-services check (lazy; shows only with the `svcexport` pack).
const ExportCheckChip = lazy(() => import('../prof/ExportCheckChip'));
import { tradingTcsPresets } from '../../lib/trade/tr-statutory';
import { localDb } from '../../lib/localDb';
import { tcsPresets, tdsSections } from '../../lib/tax-rules';
import { useT } from '../../i18n';
import { edT } from '../../i18n/areas/editor';
import { ita25Words } from '../../i18n/areas/ita2025';
import { sectionText, withActRef } from '../../lib/ita2025';
import styles from './AdvancedTaxPanel.module.css';
import { Field } from '../ui/TypedInput';
import { SelectField } from '../ui/SelectField';
import { DateField } from '../ui/DateField';


/**
 * Collapsible "Advanced tax" block (supply type, tax-inclusive pricing, TCS, TDS,
 * rounding). Closed by default so simple invoices stay uncluttered.
 * Mounted in the editor's "More options" → Tax (UX-L6); `open` opens it as well when the document's tax differs from the
 * company's defaults (a rounding mode, say).
 */
export function AdvancedTaxPanel({ open }: { open?: boolean } = {}) {
  useT(); // re-render on a language switch (5.4)
  const s = useInvoiceStore(
    useShallow((st) => pick(st, ['client', 'currency', 'issue_date', 'lut_date', 'lut_number', 'place_of_supply', 'price_includes_tax', 'round_mode', 'round_off_enabled', 'setLut', 'setPriceIncludesTax', 'setRoundMode', 'setSupplyType', 'setTcs', 'setTds', 'supply_type', 'tcs_base', 'tcs_enabled', 'tcs_label', 'tcs_rate', 'tds_enabled', 'tds_on_taxable', 'tds_rate', 'tds_section', 'totals'])),
  );
  const money = (n: number) => formatCurrency(n, s.currency);
  const roundMode: RoundMode = s.round_mode ?? (s.round_off_enabled ? 'nearest' : 'none');
  const t = s.totals;
  const TCS_PRESETS = [...tcsPresets(s.issue_date), ...tradingTcsPresets(s.issue_date, { declaration: !!(s.client?.id && localDb.clients.getById(s.client.id)?.tcs_declaration) })]; // R8-C: 206C(1) / (1F)
  const TDS_SECTIONS = tdsSections(s.issue_date);
  const psTds = !!(localDb.settings.get() as { prof_kind?: string }).prof_kind || !!(s.client?.id && (localDb.clients.getById(s.client.id) as { ps?: { tds?: unknown } } | undefined)?.ps?.tds); // R14 (PS-D3)
  const active =
    open || s.tcs_enabled || s.tds_enabled || s.price_includes_tax || (s.supply_type ?? 'B2B') !== 'B2B';

  return (
    <details className={styles.wrap} open={active || undefined}>
      <summary className={styles.summary}>{edT('atSummary')}</summary>
      <div className={styles.body}>
        <div className={styles.group}>
          <div className={styles.groupTitle}>{edT('atNature')}</div>
          <SelectField
            className={styles.field}
            aria-label={edT('atNature')}
            value={s.supply_type ?? 'B2B'}
            onChange={(e) => s.setSupplyType(e.target.value as SupplyType)}
          >
            {(Object.keys(SUPPLY_TYPE_LABELS) as SupplyType[]).map((k) => (
              <option key={k} value={k}>{edT(`supply.${k}`)}</option>
            ))}
          </SelectField>
          {(s.supply_type === 'EXPORT_LUT' || s.supply_type === 'SEZ_WITHOUT_PAYMENT') && (
            <div className={styles.row}>
              {/* UX-C R12: visible labels above the LUT fields (the placeholder was the label). */}
              <Field label={edT('atLut')} className={styles.grow}>
                <input className={styles.field} value={s.lut_number ?? ''} onChange={(e) => s.setLut(e.target.value, s.lut_date ?? '')} />
              </Field>
              <Field label={edT('atLutDate')} className={styles.grow}>
                <DateField className={styles.field} value={s.lut_date ?? ''} onChange={(e) => s.setLut(s.lut_number ?? '', e.target.value)} />
              </Field>
            </div>
          )}
          {(s.supply_type === 'EXPORT_LUT' || s.supply_type === 'SEZ_WITHOUT_PAYMENT') && <Suspense fallback={null}><LutHint /></Suspense>}
          {(s.supply_type === 'EXPORT_LUT' || s.supply_type === 'EXPORT_WITH_PAYMENT' || s.place_of_supply === '96' || s.place_of_supply === '97') && <Suspense fallback={null}><ExportCheckChip /></Suspense>}
          <p className={styles.hint}>
            {edT('atLutHint')}
          </p>
        </div>

        <label className={styles.check}>
          <input type="checkbox" checked={Boolean(s.price_includes_tax)}
            onChange={(e) => s.setPriceIncludesTax(e.target.checked)} />
          {edT('atInclusive')}
        </label>

        <div className={styles.group}>
          <label className={styles.check}>
            <input type="checkbox" checked={Boolean(s.tcs_enabled)}
              onChange={(e) => s.setTcs({ enabled: e.target.checked })} />
            {edT('atTcs')}
          </label>
          {s.tcs_enabled && (
            <div className={styles.row}>
              <SelectField className={styles.field} aria-label={edT('atTcsPreset')} value="" onChange={(e) => { const p = TCS_PRESETS[Number(e.target.value)]; if (e.target.value && p) s.setTcs({ rate: p.rate, ...('section' in p ? { label: p.label } : {}) }); }}>
                <option value="">{edT('atPreset')}</option>
                {TCS_PRESETS.map((p, i) => <option key={p.label} value={i}>{withActRef(p.label, p.label, s.issue_date, ita25Words())}</option>)}
              </SelectField>
              <input className={styles.field} type="number" min={0} step="0.01" value={s.tcs_rate ?? 0}
                aria-label={edT('atTcsRate')} onChange={(e) => s.setTcs({ rate: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })} />
              <SelectField className={styles.field} aria-label={edT('atTcsBase')} value={s.tcs_base ?? 'total'}
                onChange={(e) => s.setTcs({ base: e.target.value as 'taxable' | 'total' })}>
                <option value="total">{edT('atOnTotal')}</option>
                <option value="taxable">{edT('atOnTaxable')}</option>
              </SelectField>
              <input className={styles.field} value={s.tcs_label ?? 'TCS'} aria-label={edT('atTcsLabel')}
                onChange={(e) => s.setTcs({ label: e.target.value })} />
            </div>
          )}
        </div>

        <div className={styles.group}>
          <label className={styles.check}>
            <input type="checkbox" checked={Boolean(s.tds_enabled)}
              onChange={(e) => s.setTds({ enabled: e.target.checked })} />
            {edT('atTds')}
          </label>
          {s.tds_enabled && (
            <>
              <div className={styles.row}>
                <SelectField className={styles.field} aria-label={edT('atTdsSection')} value={s.tds_section ?? '194J'}
                  onChange={(e) => {
                    const sec = TDS_SECTIONS.find((x) => x.section === e.target.value);
                    s.setTds({ section: e.target.value, ...(sec && sec.section !== 'CUSTOM' ? { rate: sec.rate } : {}) });
                  }}>
                  {TDS_SECTIONS.map((x) => <option key={x.section} value={x.section}>{withActRef(x.label, x.section, s.issue_date, ita25Words())}</option>)}
                </SelectField>
                <input className={styles.field} type="number" min={0} step="0.01" value={s.tds_rate ?? 0}
                  aria-label={edT('atTdsRate')} onChange={(e) => s.setTds({ rate: Math.min(100, Math.max(0, Number(e.target.value) || 0)), section: 'CUSTOM' })} />
              </div>
              <label className={styles.check}>
                <input type="checkbox" checked={s.tds_on_taxable !== false}
                  onChange={(e) => s.setTds({ onTaxable: e.target.checked })} />
                {edT('atTdsTaxable')}
              </label>
              <p className={styles.hint}>
                {edT('atTdsHint')}
              </p>
            </>
          )}
        </div>

        <Suspense fallback={null}><PartyTaxHints /></Suspense>
        {psTds && <Suspense fallback={null}><Tds194jHint /></Suspense>}

        <div className={styles.group}>
          <div className={styles.groupTitle}>{edT('atRounding')}</div>
          <SelectField className={styles.field} aria-label={edT('atRounding')} value={roundMode} onChange={(e) => s.setRoundMode(e.target.value as RoundMode)}>
            {ROUND_MODES.map((k) => <option key={k} value={k}>{edT(`round.${k}`)}</option>)}
          </SelectField>
        </div>

        {(t.cess_amount > 0 || t.tcs_amount > 0 || t.tds_amount > 0) && (
          <div className={styles.group}>
            {t.cess_amount > 0 && <div className={styles.result}><span>{edT('atCess')}</span><span>{money(t.cess_amount)}</span></div>}
            {t.tcs_amount > 0 && <div className={styles.result}><span>{s.tcs_label || 'TCS'}</span><span>{money(t.tcs_amount)}</span></div>}
            {t.tds_amount > 0 && <div className={styles.result}><span>TDS ({sectionText(s.tds_section, s.issue_date, ita25Words())})</span><span>-{money(t.tds_amount)}</span></div>}
            <div className={`${styles.result} ${styles.resultStrong}`}><span>{edT('atNet')}</span><span>{money(t.payable)}</span></div>
          </div>
        )}
      </div>
    </details>
  );
}
