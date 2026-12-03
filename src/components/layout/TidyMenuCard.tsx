import { useState } from 'react';
import { Layers, X } from 'lucide-react';
import { localDb } from '../../lib/localDb';
import { activeCompanyId } from '../../lib/companies';
import { SHOP_MODE_EVENT, type BusinessType } from '../../lib/shop-mode';
import { BUSINESS_TYPES, isBusinessType, tidyPatch } from '../../lib/shop-presets';
import { SelectField } from '../ui/SelectField';
import { useT } from '../../i18n';
import { reachT } from '../../i18n/areas/reach';
import { tidyT } from '../../i18n/areas/layout-tidy';
import controls from '../../styles/controls.module.css';
import styles from '../pwa/Pwa.module.css';

/**
 * Device-local (outside the `mrchartist_inv_` prefix, never backed up): the companies on this device whose
 * "Tidy my menu" offer was answered (accepted or declined), comma-separated ids.
 */
export const TIDY_MENU_KEY = 'mrchartist_tidy_menu';

const answered = (): string[] => {
  try {
    return (localStorage.getItem(TIDY_MENU_KEY) ?? '').split(',').filter(Boolean);
  } catch {
    return [];
  }
};

/**
 * UX-L1 (owner decision 2): a company from before the sidebar was tailored (no `modules`, so every screen shows) is
 * offered once, on the Dashboard, to keep only its business type's screens. Nothing changes unless it accepts; either
 * answer is remembered on this device. Lazy: the shell mounts it only for such a company.
 */
export function TidyMenuCard() {
  useT(); // re-render on a language switch (5.4)
  const company = activeCompanyId();
  const [open, setOpen] = useState(() => !answered().includes(company));
  const stored = localDb.settings.get().business_type;
  const [type, setType] = useState<BusinessType>(stored && stored !== 'full' && isBusinessType(stored) ? stored : 'kirana');
  if (!open) return null;

  const close = () => {
    try {
      localStorage.setItem(TIDY_MENU_KEY, [...answered(), company].join(','));
    } catch {
      /* private mode: asked again next visit */
    }
    setOpen(false);
  };
  const accept = () => {
    if (type === 'full') return;
    const s = localDb.settings.get();
    localDb.settings.save({ ...s, ...tidyPatch(type, s.profiles.some((p) => !!p.companyGstin?.trim())) });
    close();
    window.dispatchEvent(new Event(SHOP_MODE_EVENT));
  };

  return (
    <section className={styles.banner} role="region" aria-label={tidyT('title')} data-tidy-menu>
      <span className={styles.icon} aria-hidden="true">
        <Layers size={16} />
      </span>
      <div className={styles.text}>
        <p className={styles.title}>{tidyT('title')}</p>
        <p className={styles.desc}>{tidyT('desc')}</p>
        <div className={styles.actions}>
          <label className={controls.field}>
            <span className={controls.label}>{reachT('businessType')}</span>
            <SelectField className={controls.select} value={type} onChange={(e) => isBusinessType(e.target.value) && setType(e.target.value)}>
              {BUSINESS_TYPES.filter((b) => b !== 'full').map((b) => <option key={b} value={b}>{reachT(`type.${b}`)}</option>)}
            </SelectField>
          </label>
        </div>
        <div className={styles.actions}>
          <button type="button" className={`${controls.btn} ${controls.btnPrimary} ${controls.btnSm}`} onClick={accept}>{tidyT('accept')}</button>
          <button type="button" className={`${controls.btn} ${controls.btnSm}`} onClick={close}>{tidyT('later')}</button>
        </div>
      </div>
      <button type="button" className={styles.close} aria-label={tidyT('later')} onClick={close}>
        <X size={16} />
      </button>
    </section>
  );
}
