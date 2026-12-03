import type { ReactNode } from 'react';
import { Eye } from 'lucide-react';
import { cn, formatCurrency } from '../../lib/utils';
import { useT } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import controls from '../../styles/controls.module.css';
import styles from '../../pages/InvoiceCreator.module.css';

interface Props {
  total: number;
  currency: string;
  onPreview: () => void;
  /** The one Save (`SaveSplit`). */
  save: ReactNode;
}

/**
 * Total + Preview + Save bar (InvoiceCreator.module.css `.mobileBar`): fixed at the bottom while the editor is one
 * column, the form column's sticky footer while the live preview is on. UX-L6: the editor mounts it only in those
 * layouts (`useSaveDock`), so Save and Preview exist once on every screen. The page reserves room with useBottomBarInset().
 */
export function MobileSaveBar({ total, currency, onPreview, save }: Props) {
  const { t } = useT();
  return (
    <div className={cn(styles.mobileBar, 'no-print')}>
      <div>
        <span>{t('editor.total')}</span>
        <strong>{formatCurrency(total, currency)}</strong>
      </div>
      <button type="button" className={controls.btnOutline} onClick={onPreview} aria-label={t('common.preview')} data-editor-preview>
        <Eye size={16} />
      </button>
      {save}
    </div>
  );
}
