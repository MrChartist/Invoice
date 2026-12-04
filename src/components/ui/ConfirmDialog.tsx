import { useCallback, useId, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';
import { t, useT } from '../../i18n';
import { defineArea } from '../../i18n/area';
import controls from '../../styles/controls.module.css';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  /** Second confirmation: the user must type this word before the button enables. */
  requireText?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/** Explicit confirmation for anything that destroys data: an alert card above any sheet (spec 2.6). */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive,
  requireText,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  useT();
  const [typed, setTyped] = useState('');
  const blocked = !!requireText && typed.trim().toUpperCase() !== requireText.toUpperCase();
  const close = () => {
    setTyped('');
    onClose();
  };
  return (
    <Modal
      open={open}
      onClose={close}
      kind="alert"
      title={
        <>
          {destructive && <AlertTriangle size={17} color="var(--sys-red-ink)" aria-hidden="true" />}
          {title}
        </>
      }
      footer={
        <>
          {/* The safe choice takes the first focus; a destructive action is never the default (spec 2.6). */}
          <button type="button" className={controls.btnOutline} onClick={close} data-autofocus={requireText ? undefined : true}>
            {cancelLabel ?? t('common.cancel')}
          </button>
          <button
            type="button"
            className={destructive ? controls.btnDestructive : controls.btnPrimary}
            disabled={blocked}
            onClick={() => {
              onConfirm();
              close();
            }}
          >
            {confirmLabel ?? t('common.confirm')}
          </button>
        </>
      }
    >
      <p style={{ lineHeight: 1.5, color: 'var(--label)', margin: 0, textAlign: 'center' }}>
        {message}
      </p>
      {requireText && (
        <label className={controls.field}>
          <span className={controls.label}>{t('common.typeToConfirm', { word: requireText })}</span>
          <input className={controls.input} value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
        </label>
      )}
    </Modal>
  );
}

/** What `useAsk().ask` takes: the ConfirmDialog's words (no open / onConfirm / onClose). */
export type AskOptions = Omit<ConfirmDialogProps, 'open' | 'onConfirm' | 'onClose'>;

/**
 * UXC-A0: the app's confirm, in place of the browser's native dialog (shaped like useToast):
 *   const { ask, askNode } = useAsk();
 *   if (!(await ask({ title, message, confirmLabel, destructive: true }))) return;
 *   … render {askNode}
 * Resolves true on the confirm button, false on Cancel / Escape / backdrop; focus starts on Cancel. A second ask
 * while one is open answers the first one false.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the contract keeps the hook beside its dialog
export function useAsk() {
  const [req, setReq] = useState<(AskOptions & { resolve: (ok: boolean) => void }) | null>(null);
  const ask = useCallback(
    (opts: AskOptions) =>
      new Promise<boolean>((resolve) => {
        setReq((prev) => {
          prev?.resolve(false);
          return { ...opts, resolve };
        });
      }),
    [],
  );
  // Confirm calls onConfirm then onClose: the promise keeps the first answer.
  const askNode = req ? (
    <ConfirmDialog
      {...req}
      open
      onConfirm={() => req.resolve(true)}
      onClose={() => {
        req.resolve(false);
        setReq(null);
      }}
    />
  ) : null;
  return { ask, askNode };
}

/** useAskText's own words (UX-C lane A). */
const askT = defineArea({ empty: 'Enter a value', optional: '(optional)' } as const, { empty: 'कोई मान लिखें', optional: '(वैकल्पिक)' });

export interface AskTextOptions {
  title: string;
  /** The field's visible label. */
  label: string;
  /** The confirm button: names the act ("Mark credited", "Rename column"). */
  confirmLabel: string;
  value?: string;
  /** One help line under the field. */
  help?: string;
  /** An empty value is a valid answer (resolves ''); the label says "(optional)". */
  optional?: boolean;
}

/**
 * UX-C: the in-app stand-in for the browser prompt (R8), shaped like `useAsk`: a small dialog with one labelled field.
 *   const { askText, askTextNode } = useAskText();
 *   const v = await askText({ title, label, confirmLabel }); if (v === null) return;
 *   … render {askTextNode}
 * Resolves the trimmed text on confirm, null on Cancel / Escape. Confirming an empty required field shows
 * "Enter a value" under it (the button stays enabled, R9); with `optional` an empty answer resolves ''.
 */
// eslint-disable-next-line react-refresh/only-export-components -- the contract keeps the hook beside its dialog
export function useAskText() {
  const [req, setReq] = useState<(AskTextOptions & { resolve: (v: string | null) => void }) | null>(null);
  const [text, setText] = useState('');
  const [empty, setEmpty] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();
  const askText = useCallback(
    (opts: AskTextOptions) =>
      new Promise<string | null>((resolve) => {
        setText(opts.value ?? '');
        setEmpty(false);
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
    const v = text.trim();
    if (v || req?.optional) return close(v);
    setEmpty(true);
    input.current?.focus();
  };
  const describedBy = [req?.help && `${id}-help`, empty && `${id}-err`].filter(Boolean).join(' ') || undefined;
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
          <label className={controls.label} htmlFor={id}>
            {req.label}
            {req.optional && <> {askT('optional')}</>}
          </label>
          <input ref={input} id={id} className={controls.input} autoFocus value={text} data-ask-text
            aria-describedby={describedBy} aria-invalid={empty || undefined}
            onChange={(e) => { setText(e.target.value); if (e.target.value.trim()) setEmpty(false); }} />
          {req.help && <span id={`${id}-help`} className={controls.hint}>{req.help}</span>}
          {empty && <span id={`${id}-err`} className={controls.error} role="alert">{askT('empty')}</span>}
        </div>
      </form>
    </Modal>
  ) : null;
  return { askText, askTextNode };
}
