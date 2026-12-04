import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Save } from 'lucide-react';
import { isTopModal, pushModal } from '../../lib/modal-stack';
import { cn } from '../../lib/utils';
import type { SaveChoice } from '../../lib/save-choice';
import { useT } from '../../i18n';
import '../../i18n/en-pages'; // page strings (5.4)
import { uxT } from '../../i18n/areas/invoicing-ux';
import styles from '../../pages/InvoiceCreator.module.css';

interface Props {
  /** Document type label, e.g. "Tax Invoice". */
  label: string;
  /** The device-remembered "then" (A4: `mrchartist_inv_save_choice`); the main half does it. */
  choice: SaveChoice;
  readOnly: boolean;
  /** Save draft is offered for a document that was never issued. */
  draft: boolean;
  onSave: (choice: SaveChoice) => void;
  onSaveNew: () => void;
  onSaveDraft: () => void;
  /** Big halves (the summary card); the bottom bar keeps the default size and opens the menu upwards. */
  big?: boolean;
  className?: string;
}

/**
 * UX-L6: the editor's one Save, a connected bar (`.join`, docs/theme/BUTTON-SYSTEM.md 5): the main half saves and does
 * the remembered choice; the chevron opens Save, Save & print, Save & WhatsApp (each remembered, as the old picker was),
 * Save & new and Save draft. The list behaves like `ui/Menu` (arrows, Escape on the modal stack, outside press) but is
 * drawn here: importing `Menu` into the editor would split it out of its shared chunk and re-hash its importers.
 */
export function SaveSplit({ label, choice, readOnly, draft, onSave, onSaveNew, onSaveDraft, big, className }: Props) {
  const { t, lang } = useT();
  const wrap = useRef<HTMLDivElement>(null);
  const chevron = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const doc = lang === 'en' ? label.toLowerCase() : label;
  const full = choice === 'print' ? uxT('savePrint') : choice === 'whatsapp' ? uxT('saveWhatsapp') : t('editor.saveDoc', { doc });
  // P2 sweep: the phone bar (not `big`) says just "Save" for a plain save, so a long document name ("Save delivery
  // challan") is not cut to "Save deliv…"; the full words stay its accessible name and tooltip.
  const main = !big && choice === 'save' ? t('common.save') : full;
  const items: [string, string, () => void][] = [
    ['save', t('editor.saveDoc', { doc }), () => onSave('save')],
    ['print', uxT('savePrint'), () => onSave('print')],
    ['whatsapp', uxT('saveWhatsapp'), () => onSave('whatsapp')],
    ['new', t('editor.saveNew'), onSaveNew],
    ...(draft ? [['draft', t('editor.saveDraft'), onSaveDraft] as [string, string, () => void]] : []),
  ];

  useEffect(() => {
    if (!open) return;
    const token = {};
    const unstack = pushModal(token);
    const rows = () => Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);
    rows()[0]?.focus({ preventScroll: true });
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(token)) return;
      if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          chevron.current?.focus({ preventScroll: true });
        }
        setOpen(false);
        return;
      }
      const all = rows();
      const i = all.indexOf(document.activeElement as HTMLButtonElement);
      const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: all.length - 1 }[e.key];
      if (next === undefined || !all.length) return;
      e.preventDefault();
      all[(next + all.length) % all.length].focus();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      unstack();
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div ref={wrap} className={cn(styles.saveWrap, className)}>
      <div className={cn('join', styles.saveJoin)} role="group" aria-label={uxT('saveGroup')}>
        <button type="button" className={cn('btn primary', big && 'lg')} onClick={() => onSave(choice)} disabled={readOnly} title={readOnly ? t('editor.lockedTitle') : main === full ? t('editor.saveTitle') : full} aria-label={main === full ? undefined : full} data-save-main>
          <Save size={big ? 18 : 16} /> <span className="trunc">{main}</span>
        </button>
        <button
          ref={chevron}
          type="button"
          className={cn('btn primary icon', big && 'lg')}
          aria-label={uxT('saveGroup')}
          aria-haspopup="menu"
          aria-expanded={open}
          disabled={readOnly}
          onClick={() => setOpen((o) => !o)}
          data-save-menu
        >
          <ChevronDown size={16} />
        </button>
      </div>
      {open && (
        <div ref={list} role="menu" aria-label={uxT('saveGroup')} className={cn('material', styles.saveMenu, !big && styles.saveMenuUp)} data-mat="regular">
          {items.map(([id, text, run], i) => [
            i === 3 && <div key="sep" role="separator" className={styles.saveRule} />,
            <button
              key={id}
              type="button"
              role="menuitem"
              className={cn('btn quiet sm', styles.saveItem)}
              onClick={() => {
                setOpen(false);
                chevron.current?.focus({ preventScroll: true });
                run();
              }}
              data-save-opt={id}
            >
              {text}
            </button>,
          ])}
        </div>
      )}
    </div>
  );
}
