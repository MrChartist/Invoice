import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { pick } from '../../store/pick';
import { makeDraft, senderStateCode } from '../../store/invoice-defaults';
import { localDb } from '../../lib/localDb';
import { impliedPacks } from '../../lib/shop-mode';
import { cn } from '../../lib/utils';
import { AttachmentsPanel } from '../attachments/AttachmentsPanel';
import { AdvancedTaxPanel } from './AdvancedTaxPanel';
import { ChargesFields, GstTreatmentField } from './SummaryPanel';
import { GstExtrasFields } from './GstExtrasFields';
import { ecoAtTop, moreOptionsFilled, moT, noNum, type MoreDefaults } from './more-options';
import { useT } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import styles from '../../pages/InvoiceCreator.module.css';

// 8G: payment schedule (its own chunk, as before).
const PaymentScheduleCard = lazy(() => import('../invoicing-ux/PaymentScheduleCard'));

/** Opens "More options" from outside (the live preview's notes block; LivePreviewPane.tsx sends the same literal). */
const MORE_OPTIONS_EVENT = 'mrc:editor-more-options';

interface Props {
  notify: (m: string, tone?: 'success' | 'error' | 'info') => void;
  /** A locked document: the fields are read-only, the block still opens. */
  readOnly: boolean;
  /** Save errors are on screen: show every field. */
  forceOpen: boolean;
}

/**
 * UX-L6: everything a usual bill does not need, in one block under the items: notes & terms, payment schedule, charges &
 * discount, tax (GST treatment, e-commerce operator, TCS / TDS / export / rounding) and internal attachments. Closed at
 * rest; open by itself when the document holds a value in any of them (`moreOptionsFilled`), and it stays open once
 * opened for that document. Collapsed fields are not mounted, so they cost nothing at rest.
 */
export function MoreOptions({ notify, readOnly, forceOpen }: Props) {
  const { t } = useT();
  const s = useInvoiceStore(
    useShallow((st) => pick(st, ['id', 'sender', 'doc_type', 'notes', 'terms', 'setNotes', 'setTerms', 'shipping', 'other_charges', 'charges_taxable', 'discount_rate', 'gst_mode', 'place_of_supply', 'round_off_enabled', 'round_mode', 'payment_schedule', 'attachments', 'tcs_enabled', 'tds_enabled', 'supply_type', 'price_includes_tax', 'eco_gstin', 'patch'])),
  );
  const ecoTop = useMemo(() => ecoAtTop(impliedPacks(localDb.settings.get())), []);
  const defaults = useMemo<MoreDefaults>(() => {
    const settings = localDb.settings.get();
    const d = makeDraft({ settings, sender: s.sender, docType: s.doc_type });
    return {
      notes: d.notes ?? '',
      terms: d.terms ?? '',
      roundOn: !!d.round_off_enabled,
      inclusive: !!d.price_includes_tax,
      senderState: senderStateCode(s.sender),
      senderHasGstin: !!s.sender?.companyGstin?.trim(),
      taxEnabled: Number(settings.defaultTaxRate) > 0,
    };
  }, [s.sender, s.doc_type]);
  const filled = moreOptionsFilled(s, defaults, !ecoTop);
  const hasValue = filled.length > 0;

  // null = the user has not chosen for this document; a value that appears (or was there) latches it open.
  // Per document (state adjusted in render, not in an effect).
  const [ui, setUi] = useState<{ doc: string; chosen: boolean | null }>({ doc: s.id, chosen: null });
  if (ui.doc !== s.id) setUi({ doc: s.id, chosen: null });
  else if (hasValue && ui.chosen === null) setUi({ doc: s.id, chosen: true });
  const chosen = ui.doc === s.id ? ui.chosen : null;
  const setChosen = (v: boolean) => setUi({ doc: useInvoiceStore.getState().id, chosen: v });
  useEffect(() => {
    const onOpen = () => setUi({ doc: useInvoiceStore.getState().id, chosen: true });
    window.addEventListener(MORE_OPTIONS_EVENT, onOpen);
    return () => window.removeEventListener(MORE_OPTIONS_EVENT, onOpen);
  }, []);
  const open = forceOpen || (chosen ?? hasValue);
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <div className={styles.more} data-more-options={open ? 'open' : 'closed'}>
      <button
        type="button"
        className={cn(controls.btnGhost, styles.moreToggle)}
        aria-expanded={open}
        onClick={() => setChosen(!open)}
        data-more-options-toggle
      >
        <Chevron size={16} aria-hidden="true" />
        <span className={styles.moreLabel}>{moT('moreOptions')}</span>
        {!open && <span className={styles.moreHint}>{moT('moreHint')}</span>}
      </button>
      {open && (
        <fieldset className={cn(styles.fieldset, styles.stack, readOnly && styles.frozen)} disabled={readOnly}>
          <legend className={surface.srOnly}>{moT('moreOptions')}</legend>
          <section className={surface.card} data-r3c-section="notes">
            <div className={surface.cardHead}>{noNum(t('editor.notesTerms'))}</div>
            <div className={surface.cardBody}>
              <label className={controls.field}>
                <span className={controls.label}>{t('editor.noteToClient')}</span>
                <textarea className={controls.textarea} data-key-field="narration" rows={2} value={s.notes} onChange={(e) => s.setNotes(e.target.value)} placeholder={t('editor.notePlaceholder')} />
              </label>
              <label className={controls.field}>
                <span className={controls.label}>{t('editor.terms')}</span>
                <textarea className={controls.textarea} rows={3} value={s.terms} onChange={(e) => s.setTerms(e.target.value)} />
              </label>
            </div>
          </section>

          <Suspense fallback={null}>
            <PaymentScheduleCard notify={notify} />
          </Suspense>

          <section className={surface.card} data-more="charges">
            <div className={surface.cardHead}>{moT('moreCharges')}</div>
            <div className={surface.cardBody}>
              <ChargesFields />
            </div>
          </section>

          <section className={surface.card} data-more="tax">
            <div className={surface.cardHead}>{moT('moreTax')}</div>
            <div className={surface.cardBody}>
              <GstTreatmentField />
              {!ecoTop && <GstExtrasFields eco="more" />}
              <AdvancedTaxPanel open={filled.includes('tax')} />
            </div>
          </section>

          <section className={surface.card}>
            <div className={surface.cardHead}>{t('editor.attachments')}</div>
            <div className={surface.cardBody}>
              <AttachmentsPanel
                value={s.attachments}
                onChange={(next) => s.patch({ attachments: next.length ? next : undefined })}
                label={t('editor.attachmentsLabel')}
                hint={t('editor.attachmentsHint')}
                printable
              />
            </div>
          </section>
        </fieldset>
      )}
    </div>
  );
}
