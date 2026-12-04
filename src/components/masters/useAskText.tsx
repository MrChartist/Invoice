import { useCallback, useState } from 'react';
import { Modal } from '../ui/Modal';
import { t } from '../../i18n';
import controls from '../../styles/controls.module.css';

export interface AskTextOptions {
  title: string;
  /** The field's visible label. */
  label: string;
  /** The confirm button: names the act ("Mark credited", "Rename column"). */
  confirmLabel: string;
  value?: string;
}

/**
 * UXC-D: the in-app stand-in for the browser prompt (R8), shaped like `useAsk`: a small dialog with one labelled field.
 *   const { askText, askTextNode } = useAskText();
 *   const v = await askText({ title, label, confirmLabel }); if (v === null) return;
 *   … render {askTextNode}
 * Resolves the trimmed text on confirm (the button waits for a value), null on Cancel / Escape.
 */
export function useAskText() {
  const [req, setReq] = useState<(AskTextOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [text, setText] = useState('');
  const askText = useCallback(
    (opts: AskTextOptions) =>
      new Promise<string | null>((resolve) => {
        setText(opts.value ?? '');
        setReq((prev) => {
          prev?.resolve(null);
          return { ...opts, resolve };
        });
      }),
    [],
  );
  const close = (v: string | null) => {
    req?.resolve(v);
    setReq(null);
  };
  const ok = () => {
    if (text.trim()) close(text.trim());
  };
  const askTextNode = req ? (
    <Modal
      open
      size="sm"
      onClose={() => close(null)}
      title={req.title}
      footer={
        <>
          <button type="button" className={controls.btnOutline} onClick={() => close(null)}>{t('common.cancel')}</button>
          <button type="button" className={controls.btnPrimary} onClick={ok}>{req.confirmLabel}</button>
        </>
      }
    >
      <form onSubmit={(e) => { e.preventDefault(); ok(); }} noValidate>
        <div className={controls.field}>
          <label className={controls.label} htmlFor="ask-text">{req.label}</label>
          <input id="ask-text" className={controls.input} autoFocus value={text} onChange={(e) => setText(e.target.value)} data-ask-text />
        </div>
      </form>
    </Modal>
  ) : null;
  return { askText, askTextNode };
}
