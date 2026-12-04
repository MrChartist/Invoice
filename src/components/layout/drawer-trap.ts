/**
 * The phone drawer / expanded rail while open: focus trap, Esc to close, scroll lock, focus restore. Loaded when the
 * drawer first opens (UX-L1 moved it out of the first-paint shell). Returns the undo.
 */
export function trapDrawer(aside: HTMLElement | null, opener: HTMLElement | null, close: () => void): () => void {
  const focusables = () =>
    Array.from(aside?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []).filter((el) => el.offsetParent !== null);
  focusables()[0]?.focus();
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = 'hidden';
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    if (e.key !== 'Tab') return;
    // The open drawer covers the opener, so the trap cycles through the drawer only.
    const items = focusables();
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement as HTMLElement | null;
    if (e.shiftKey && (active === first || !items.includes(active as HTMLElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', onKey);
  return () => {
    document.removeEventListener('keydown', onKey);
    document.body.style.overflow = prevOverflow;
    opener?.focus();
  };
}
