import { FilePlus2, X } from 'lucide-react';
import { PageHeader } from '../ui/PageHeader';
import { StatusBadge } from '../ui/StatusBadge';
import type { InvoiceStatus } from '../../types/invoice';
import { useT } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import controls from '../../styles/controls.module.css';
import styles from '../../pages/InvoiceCreator.module.css';

interface Props {
  /** Document type label, e.g. "Tax Invoice". */
  label: string;
  editing: boolean;
  invoiceNumber: string;
  status: InvoiceStatus;
  dirty: boolean;
  onNew: () => void;
  onClose: () => void;
}

/**
 * Title, save state, New and Close. UX-L6: Save (one split button) and Preview sit with the total (the summary card, or
 * the bottom bar on one column), so the header no longer repeats them.
 */
export function CreatorHeader({ label, editing, invoiceNumber, status, dirty, onNew, onClose }: Props) {
  const { t, lang } = useT();
  // English writes the type in lower case mid-sentence ("New tax invoice"); Hindi has no case.
  const doc = lang === 'en' ? label.toLowerCase() : label;
  return (
    <PageHeader
      title={
        <>
          {editing ? t('editor.editDoc', { doc }) : t('editor.newDoc', { doc })}
          {invoiceNumber && <span className={styles.number}>{invoiceNumber}</span>}
          {editing && <StatusBadge status={status} />}
        </>
      }
      subtitle={dirty ? t('editor.subDirty') : editing ? t('editor.subSaved') : t('editor.subNew')}
      actions={
        <>
          {editing && (
            <button type="button" className={controls.btnOutline} onClick={onNew}>
              <FilePlus2 size={16} /> {t('common.new')}
            </button>
          )}
          <button type="button" className={controls.btnOutline} onClick={onClose} title={t('editor.closeTitle')} aria-label={t('common.close')}>
            <X size={16} /> {t('common.close')}
          </button>
        </>
      }
    />
  );
}
