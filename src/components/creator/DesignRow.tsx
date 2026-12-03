import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Palette } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { TemplatePicker } from './TemplatePicker';
import { templateById } from '../templates/registry';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { useT } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import { moT } from './more-options';
import styles from '../../pages/InvoiceCreator.module.css';

/**
 * UX-L6: the template as one row, "Design: Classic Orange · Change"; Change opens the template gallery (the same picker,
 * live tiles and all) with the Design studio link. `extra` holds the live-preview switch on wide screens.
 */
export function DesignRow({ extra }: { extra?: ReactNode }) {
  const { t } = useT();
  const templateId = useInvoiceStore((s) => s.template_id);
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.designRow} data-design-row>
      <span className={styles.designName}>
        <Palette size={16} aria-hidden="true" />
        <span>
          {moT('design')}: <strong>{templateById(templateId).name}</strong>
        </span>
      </span>
      <button type="button" className="lk" onClick={() => setOpen(true)} aria-haspopup="dialog" data-design-change>
        {moT('change')}
      </button>
      {extra}
      {open && (
        <Modal
          open
          onClose={() => setOpen(false)}
          title={t('editor.template')}
          size="lg"
          footer={
            <Link to="/design" className="lk">
              {t('editor.customise')}
            </Link>
          }
        >
          <TemplatePicker />
        </Modal>
      )}
    </div>
  );
}
