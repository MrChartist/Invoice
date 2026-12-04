import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';
import { isTopModal, pushModal } from '../../lib/modal-stack';
import { t } from '../../i18n';
import { Modal, PHONE_QUERY } from './Modal';
import styles from './Menu.module.css';

const isPhone = () => typeof matchMedia === 'function' && matchMedia(PHONE_QUERY).matches;

/** Arrow keys, Home and End move between the enabled items of `root` (popover and action sheet alike). */
function moveFocus(root: HTMLElement | null, e: { key: string; preventDefault(): void }): void {
  const items = Array.from(root?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]:not(:disabled)') ?? []);
  const i = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = { ArrowDown: i + 1, ArrowUp: i < 0 ? -1 : i - 1, Home: 0, End: -1 }[e.key];
  if (next === undefined || !items.length) return;
  e.preventDefault();
  items[(next + items.length) % items.length].focus();
}

export interface MenuItem {
  label: ReactNode;
  /** A 16px lucide glyph, leading. */
  icon?: ReactNode;
  /** Trailing hint in --label-2 (a key, a short note). */
  hint?: ReactNode;
  onSelect: () => void;
  disabled?: boolean;
  title?: string;
  /** Red label; put it last (spec 2.6). */
  destructive?: boolean;
  /** Starts a new group: a hairline above it. */
  separator?: boolean;
  /** Starts a named group: a small heading above the item (TabStrip's "More" groups). */
  heading?: ReactNode;
  /** A choice: role menuitemradio, marked while true (TabStrip's current tab). */
  checked?: boolean;
  /** data-* hooks on the item. */
  attrs?: Record<`data-${string}`, string | boolean | undefined>;
}

export interface MenuProps {
  /** Accessible name of the menu (and the action sheet's title on phones). */
  label: string;
  items: MenuItem[];
  /** The trigger's content; Menu draws the trigger button itself. Leave out with `at`. */
  trigger?: ReactNode;
  triggerClassName?: string;
  /** aria-label of the trigger, for a glyph-only trigger (RowActions' "⋯"). */
  triggerLabel?: string;
  /** Edge of the trigger the menu lines up with. */
  align?: 'start' | 'end';
  /** Context menu: open at this viewport point (right-click); `onClose` is then required. */
  at?: { x: number; y: number };
  onClose?: () => void;
  className?: string;
}

/**
 * Menu, context menu and action sheet in one (docs/theme/IOS-UI.md 2.6). From 600px a regular-material popover anchored
 * to its trigger (or opened at a point, `at`), arrow keys move, Escape closes and returns focus to the trigger; on
 * phones the same items open as an action sheet (the Modal sheet with a separate Cancel). While open it sits on the
 * modal stack, so an Escape closes the menu and not the dialog it was opened from (QA7 G3).
 *
 *   <Menu label="Share" trigger={<><Share2 size={16} /> Share</>} triggerClassName={controls.btnOutline} items={[…]} />
 *   {ctx && <Menu label="Row actions" at={ctx} onClose={() => setCtx(null)} items={[…]} />}
 */
export function Menu({ label, items, trigger, triggerClassName, triggerLabel, align = 'end', at, onClose, className }: MenuProps) {
  const [openState, setOpen] = useState(false);
  const open = !!at || openState;
  const [sheet, setSheet] = useState(() => !!at && isPhone());
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fromEnd = useRef(false);
  const id = useId();
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  const close = (refocus = true) => {
    setOpen(false);
    onCloseRef.current?.();
    if (refocus) triggerRef.current?.focus({ preventScroll: true });
  };
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  });

  useEffect(() => {
    if (!open || sheet) return;
    const token = {};
    const unstack = pushModal(token);
    const first = listRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]:not(:disabled), [role^="menuitem"]:not(:disabled)');
    // Opened by ArrowUp on the trigger: start on the last item.
    if (fromEnd.current) moveFocus(listRef.current, { key: 'End', preventDefault() {} });
    else first?.focus({ preventScroll: true });
    fromEnd.current = false;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !triggerRef.current?.contains(t)) closeRef.current(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(token)) return;
      if (e.key === 'Escape' || e.key === 'Tab') {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
        }
        closeRef.current(e.key === 'Escape');
        return;
      }
      moveFocus(listRef.current, e);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      unstack();
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open, sheet]);

  // Focus the trigger before the action runs, so a dialog the action opens returns focus there.
  const pick = (item: MenuItem) => () => {
    close();
    item.onSelect();
  };

  // The action sheet's first focus: the current choice, else the first enabled item (Modal honours data-autofocus).
  const checkedAt = items.findIndex((m) => m.checked && !m.disabled);
  const firstAt = checkedAt >= 0 ? checkedAt : items.findIndex((m) => !m.disabled);
  const rows = items.map((item, i) => (
    <div key={i} className={styles.slot}>
      {(item.separator || item.heading) && i > 0 && <div className={styles.sep} role="separator" />}
      {item.heading && <div className={styles.heading} role="presentation">{item.heading}</div>}
      <button
        type="button"
        role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
        aria-checked={item.checked}
        className={cn(styles.item, item.destructive && styles.destructive, item.checked && styles.checked)}
        disabled={item.disabled}
        title={item.title}
        onClick={pick(item)}
        data-autofocus={sheet && i === firstAt ? true : undefined}
        {...item.attrs}
      >
        {item.icon && <span className={styles.icon} aria-hidden="true">{item.icon}</span>}
        <span className={styles.label}>{item.label}</span>
        {item.hint && <span className={styles.hint}>{item.hint}</span>}
      </button>
    </div>
  ));

  const body = sheet ? (
    <Modal open onClose={() => close()} title={label} size="sm" footer={<button type="button" className="btn full" onClick={() => close()}>{t('common.cancel')}</button>}>
      <div role="menu" aria-label={label} className={styles.sheetList} onKeyDown={(e) => moveFocus(e.currentTarget, e)}>{rows}</div>
    </Modal>
  ) : (
    <div
      ref={listRef}
      role="menu"
      id={id}
      aria-label={label}
      className={cn('material', styles.menu, at ? styles.atPoint : styles[align])}
      data-mat="regular"
      style={at ? ({ '--x': `${at.x}px`, '--y': `${at.y}px` } as CSSProperties) : undefined}
    >
      {rows}
    </div>
  );

  if (at) return open ? createPortal(body, document.body) : null;
  return (
    <div className={cn(styles.wrap, className)}>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open && !sheet ? id : undefined}
        onClick={() => {
          if (open) return close(false);
          setSheet(isPhone());
          setOpen(true);
        }}
        onKeyDown={(e) => {
          // Menu button pattern: ArrowDown / ArrowUp open the menu on its first / last item.
          if (open || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
          e.preventDefault();
          fromEnd.current = e.key === 'ArrowUp';
          setSheet(isPhone());
          setOpen(true);
        }}
      >
        {trigger}
      </button>
      {open && body}
    </div>
  );
}
