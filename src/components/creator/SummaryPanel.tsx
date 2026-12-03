import { lazy, Suspense, useMemo, useState } from 'react';
import { NumberInput } from '../ui/NumberInput';
import { DB_PREFIX, getJson, getTable } from '../../lib/storage';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { pick } from '../../store/pick';
import { useShallow } from 'zustand/react/shallow';
import { amountInWords } from '../../lib/amount-in-words';
import { cn, currencySymbol, formatCurrency } from '../../lib/utils';
import type { GstMode } from '../../types/invoice';
import { amountInWordsHi } from '../../lib/amount-in-words-hi';
import { amountInWordsIn, isWordsLang } from '../../lib/amount-in-words-in';
import { useT, type MessageKey } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import { ita25Words } from '../../i18n/areas/ita2025';
import { sectionText } from '../../lib/ita2025';
import controls from '../../styles/controls.module.css';
import styles from './SummaryPanel.module.css';

// WP-9: loyalty redemption, loaded only while the programme is switched on.
const EditorLoyalty = lazy(() => import('../loyalty/EditorLoyalty'));
const LOYALTY_DOCS = new Set(['INVOICE', 'TAX_INVOICE', 'BILL_OF_SUPPLY']);
// 7U: sales agent, bill-value offer, prescription — loaded only once one of them is in use.
const EditorExtras = lazy(() => import('../extras7u/EditorExtras'));
// 8.102: live gross margin (hidden from viewers, never printed) — its own chunk.
const MarginChip = lazy(() => import('../invoicing-ux/MarginChip'));
// A3: payment mode + "Fully paid" on Amount received.
const PayModeChips = lazy(() => import('../invoicing-ux/PayModeChips'));
// R8-A (TR-A1 / A5): cash-discount term + returnable packaging strip (trade settings or a trading pack, lazy).
const PackagingStrip = lazy(() => import('../trade/PackagingStrip'));
import { localDb } from '../../lib/localDb';
import { impliedPacks } from '../../lib/shop-mode';
import { SelectField } from '../ui/SelectField';
// R8-B (TR-B2/B3): bill charges, broker and weight slip (commodity / agency pack, lazy).
const ChargesStrip = lazy(() => import('../trade/tr-b-hub').then((m) => ({ default: m.ChargesStrip })));
// R9 (RT-A3): home delivery (Retail checks "Home delivery" on, or a document that carries one; lazy).
const DeliveryStrip = lazy(() => import('../retail-r9/rt-a-hub').then((m) => ({ default: m.DeliveryStrip })));

const GST_MODES: { id: GstMode; label: MessageKey }[] = [
  { id: 'CGST_SGST', label: 'summary.modeCgstSgst' },
  { id: 'IGST', label: 'summary.modeIgst' },
  { id: 'SINGLE', label: 'summary.modeSingle' },
  { id: 'NONE', label: 'summary.modeNone' },
];

function Row({ label, children, tone, strong }: { label: React.ReactNode; children: React.ReactNode; tone?: 'good' | 'muted'; strong?: boolean }) {
  return (
    <div className={cn(styles.row, strong && styles.strong, tone === 'good' && styles.good, tone === 'muted' && styles.muted)}>
      <span>{label}</span>
      <span className={styles.value}>{children}</span>
    </div>
  );
}

export function SummaryPanel() {
  const { t: tr, lang } = useT();
  const s = useInvoiceStore(
    useShallow((st) => pick(st, ['amount_paid', 'charges_taxable', 'patch', 'currency', 'discount_rate', 'discount_type', 'doc_type', 'gst_mode', 'issue_date', 'other_charges', 'round_off_enabled', 'setAmountPaid', 'setDiscount', 'setGstMode', 'setOtherCharges', 'setRoundOff', 'setShipping', 'shipping', 'tcs_label', 'tds_section', 'totals'])),
  );
  const t = s.totals;
  const cur = s.currency;
  // UX-L6: "Amount received" opens on demand; a document that already records a receipt shows it open.
  const docId = useInvoiceStore((st) => st.id);
  const paid = s.amount_paid > 0;
  // Per document; a receipt typed in keeps it open while the amount is cleared and retyped (state adjusted in render).
  const [pay, setPay] = useState({ doc: docId, open: paid });
  if (pay.doc !== docId) setPay({ doc: docId, open: paid });
  else if (paid && !pay.open) setPay({ doc: docId, open: true });
  const payShown = pay.open || paid;
  const money = (n: number) => formatCurrency(n, cur);
  const challan = s.doc_type === 'DELIVERY_CHALLAN';
  // Cheap check of the stored programme flag; the loyalty module itself loads only when it is on.
  const loyaltyOn = useMemo(() => getJson<{ enabled?: boolean } | null>(`${DB_PREFIX}loyalty_program`, null)?.enabled === true, []);
  const trOn = useMemo(() => ((x) => !!x.trade_discounts || !!x.returnable_packaging || impliedPacks(x).some((p) => p === 'distributor' || p === 'commodity' || p === 'agency'))(localDb.settings.get()), []); // R8-A
  const hasDelivery = useInvoiceStore((st) => !!st.delivery);
  const deliveryOn = useMemo(() => getJson<{ delivery?: { enabled?: boolean } } | null>(`${DB_PREFIX}retail_settings`, null)?.delivery?.enabled === true, []) || hasDelivery; // R9
  const packOn = useMemo(() => impliedPacks(localDb.settings.get()).some((p) => p === 'commodity' || p === 'agency'), []); // R8-B
  const hasCharges = useInvoiceStore((st) => st.items.some((i) => !!i.charge_head_id && i.charge_head_id !== 'rule33')); // QA8 T16: saved charge lines stay live (R14: not a pure-agent line)
  const tradeOn = packOn || hasCharges;
  const extrasOn = useMemo(
    () => getTable('sales_agents').length > 0 || getTable<{ kind?: string }>('schemes').some((x) => x?.kind === 'bill_value') || getJson<{ enabled?: boolean } | null>(`${DB_PREFIX}pharma_settings`, null)?.enabled === true,
    [],
  );

  return (
    <div className={styles.panel}>
      <Row label={tr('summary.subtotal')}>{money(t.subtotal)}</Row>
      {t.line_discount_total > 0 && (
        <Row label={tr('summary.lineDiscounts')} tone="good">
          −{money(t.line_discount_total)}
        </Row>
      )}

      {loyaltyOn && LOYALTY_DOCS.has(s.doc_type) && (
        <Suspense fallback={null}>
          <EditorLoyalty />
        </Suspense>
      )}
      {extrasOn && (
        <Suspense fallback={null}>
          <EditorExtras />
        </Suspense>
      )}
      {tradeOn && <Suspense fallback={null}><ChargesStrip /></Suspense>}
      {deliveryOn && <Suspense fallback={null}><DeliveryStrip /></Suspense>}
      {t.invoice_discount_amount > 0 && (
        <Row label={tr('summary.discountApplied')} tone="good">
          −{money(t.invoice_discount_amount)}
        </Row>
      )}

      <Row label={tr('summary.taxable')} tone="muted">
        {money(t.taxable_value)}
      </Row>

      {s.doc_type === 'BILL_OF_SUPPLY' && <Row label={tr('summary.gst')} tone="muted">{tr('summary.notCharged')}</Row>}

      {s.gst_mode === 'CGST_SGST' && (
        <>
          <Row label="CGST">{money(t.cgst_amount)}</Row>
          <Row label="SGST">{money(t.sgst_amount)}</Row>
        </>
      )}
      {s.gst_mode === 'IGST' && <Row label="IGST">{money(t.igst_amount)}</Row>}
      {s.gst_mode === 'SINGLE' && <Row label={tr('summary.tax')}>{money(t.tax_amount)}</Row>}

      {t.cess_amount > 0 && <Row label={tr('summary.cess')}>{money(t.cess_amount)}</Row>}
      {t.rcm_tax > 0 && (
        <Row label={tr('summary.rcmTax')} tone="muted">
          {tr('summary.rcmTaxValue', { amount: money(t.rcm_tax) })}
        </Row>
      )}
      {t.tcs_amount > 0 && <Row label={s.tcs_label || 'TCS'}>{money(t.tcs_amount)}</Row>}

      {/* UX-L6: the charge, discount, GST-treatment and rounding controls sit under "More options"; their sums show here. */}
      {s.shipping !== 0 && <Row label={tr('summary.shipping')}>{money(s.shipping)}</Row>}
      {s.other_charges !== 0 && <Row label={tr('summary.otherCharges')}>{money(s.other_charges)}</Row>}
      {t.round_off !== 0 && <Row label={tr('summary.roundOff')} tone="muted">{t.round_off > 0 ? '+' : '−'}{Math.abs(t.round_off).toFixed(2)}</Row>}

      {!challan && (
        <>
          <div className={styles.total}>
            <span>{tr('editor.total')}</span>
            <span>{money(t.total)}</span>
          </div>
          <Suspense fallback={null}>
            <MarginChip />
          </Suspense>
          {trOn && <Suspense fallback={null}><PackagingStrip /></Suspense>}
          {/* QA-3 F21: no bare "Zero" under an empty bill — words appear once there is an amount. */}
          {t.total !== 0 && (
            <>
              <p className={styles.words}>{amountInWords(t.total, cur)}</p>
              {lang === 'hi' && <p className={styles.words} lang="hi">{amountInWordsHi(t.total, cur)}</p>}
              {isWordsLang(lang) && <p className={styles.words} lang={lang}>{amountInWordsIn(lang, t.total, cur)}</p>}
            </>
          )}

          {payShown ? (
            <>
              <div className={styles.inputRow}>
                <span>{tr('summary.amountReceived')}</span>
                <NumberInput className={cn(controls.input, controls.inputNumeric, styles.small)} value={s.amount_paid} onChange={s.setAmountPaid} placeholder="0.00" aria-label={tr('summary.amountReceived')} />
              </div>
              <Suspense fallback={null}>
                <PayModeChips />
              </Suspense>
            </>
          ) : (
            <button type="button" className={cn('lk', styles.payToggle)} onClick={() => setPay({ doc: docId, open: true })} data-pay-open>
              + {tr('summary.amountReceived')}
            </button>
          )}
          {t.tds_amount > 0 && (
            <Row label={tr('summary.lessTds', { section: s.tds_section && s.tds_section !== 'CUSTOM' ? ` (${sectionText(s.tds_section, s.issue_date, ita25Words())})` : '' })} tone="good">
              −{money(t.tds_amount)}
            </Row>
          )}
          {(s.amount_paid > 0 || t.tds_amount > 0) && (
            <Row label={tr('summary.balanceDue')} strong>
              {money(t.balance_due)}
            </Row>
          )}
        </>
      )}
    </div>
  );
}

/** UX-L6 "More options" → Charges & discount: extra discount on the bill, shipping, other charges and their GST. */
export function ChargesFields() {
  const { t: tr } = useT();
  const s = useInvoiceStore(
    useShallow((st) => pick(st, ['charges_taxable', 'currency', 'discount_rate', 'discount_type', 'doc_type', 'other_charges', 'patch', 'setDiscount', 'setOtherCharges', 'setShipping', 'shipping', 'totals'])),
  );
  const sym = currencySymbol(s.currency);
  const line = s.totals.charges_line;
  return (
    <div className={styles.panel}>
      <div className={styles.inputRow}>
        <span>{tr('summary.extraDiscount')}</span>
        <div className={styles.inline}>
          <div className={controls.segment}>
            <button type="button" className={s.discount_type === 'PERCENT' ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => s.setDiscount('PERCENT', s.discount_rate)} aria-pressed={s.discount_type === 'PERCENT'}>
              %
            </button>
            <button type="button" className={s.discount_type === 'AMOUNT' ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => s.setDiscount('AMOUNT', s.discount_rate)} aria-pressed={s.discount_type === 'AMOUNT'}>
              {sym || '₹'}
            </button>
          </div>
          <NumberInput className={cn(controls.input, controls.inputNumeric, styles.small)} value={s.discount_rate} onChange={(n) => s.setDiscount(s.discount_type, n)} placeholder="0" aria-label={tr('summary.extraDiscount')} />
        </div>
      </div>
      <div className={styles.inputRow}>
        <span>{tr('summary.shipping')}</span>
        <NumberInput className={cn(controls.input, controls.inputNumeric, styles.small)} value={s.shipping} onChange={s.setShipping} placeholder="0.00" aria-label={tr('summary.shipping')} />
      </div>
      <div className={styles.inputRow}>
        <span>{tr('summary.otherCharges')}</span>
        <NumberInput className={cn(controls.input, controls.inputNumeric, styles.small)} value={s.other_charges} onChange={s.setOtherCharges} placeholder="0.00" aria-label={tr('summary.otherCharges')} />
      </div>
      {s.doc_type !== 'DELIVERY_CHALLAN' && (s.shipping !== 0 || s.other_charges !== 0 || s.charges_taxable) && (
        <label className={cn(controls.check, styles.checkRow)} title={tr('summary.chargesTitle')}>
          <input type="checkbox" checked={Boolean(s.charges_taxable)} onChange={(e) => s.patch({ charges_taxable: e.target.checked || undefined })} />
          {tr('summary.chargesGst')}
          {line && <span className={styles.roundVal}>@ {line.tax_rate}%</span>}
        </label>
      )}
    </div>
  );
}

/** UX-L6 "More options" → Tax: the GST treatment (CGST + SGST / IGST follow the place of supply; this overrides it). */
export function GstTreatmentField() {
  const { t: tr } = useT();
  const s = useInvoiceStore(useShallow((st) => pick(st, ['doc_type', 'gst_mode', 'setGstMode'])));
  if (s.doc_type === 'DELIVERY_CHALLAN' || s.doc_type === 'BILL_OF_SUPPLY') return null;
  return (
    <div className={styles.inputRow}>
      <span>{tr('summary.gstTreatment')}</span>
      <SelectField className={cn(controls.select, styles.gstSelect)} value={s.gst_mode} onChange={(e) => s.setGstMode(e.target.value as GstMode)} aria-label={tr('summary.gstTreatment')}>
        {GST_MODES.map((m) => (
          <option key={m.id} value={m.id}>
            {tr(m.label)}
          </option>
        ))}
      </SelectField>
    </div>
  );
}
