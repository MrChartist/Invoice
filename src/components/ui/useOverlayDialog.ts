import { useEffect, useRef, type RefObject } from 'react';
import { FOCUSABLE } from './Modal';
import { escOwnedByControl, isShown, isTopModal, pushModal } from '../../lib/modal-stack';

/**
 * Keyboard contract of a full-screen overlay that is not a `Modal` (reminder queue, statement viewer): focus moves
 * inside on open, Tab stays inside, Escape closes it only when it is the top dialog (a follow-up form or menu opened
 * from it closes first), and focus goes back to whatever opened it. Before this, focus stayed on the page behind and
 * Tab walked the hidden page under the overlay.
 */
export function useOverlayDialog(ref: RefObject<HTMLElement | null>, open: boolean, onClose: () => void): void {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const items = () => Array.from(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(isShown);
    (ref.current?.querySelector<HTMLElement>('[data-autofocus]') ?? items()[0] ?? ref.current)?.focus({ preventScroll: true });
    const token = {};
    const unstack = pushModal(token);
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(token)) return;
      if (e.key === 'Escape') {
        if (escOwnedByControl(e.target)) return;
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = items();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      const inside = !!ref.current?.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      unstack();
      document.removeEventListener('keydown', onKey, true);
      setTimeout(() => {
        const lost = !document.activeElement || document.activeElement === document.body;
        if (opener?.isConnected && lost) opener.focus({ preventScroll: true });
      }, 0);
    };
  }, [open, ref]);
}
