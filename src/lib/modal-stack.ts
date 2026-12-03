/**
 * QA7 G3: the open dialogs, newest last. Every `Modal` listens for Escape on `document`, so with two dialogs open
 * (F1 Help over a form) both used to close and the form was lost. Only the top dialog acts on Escape (and Tab) now;
 * the shell's F1 stays quiet while any `[aria-modal]` dialog is open (DashboardLayout). Pure (tests/modal-stack.test.ts).
 */
const stack: object[] = [];

/** Register an open dialog; the returned function removes it (wherever it sits in the stack). */
export function pushModal(token: object): () => void {
  stack.push(token);
  mark();
  return () => {
    const i = stack.lastIndexOf(token);
    if (i >= 0) stack.splice(i, 1);
    mark();
  };
}

/** UX-L2: `<html data-modal>` while a dialog is open, so floating banners (Pwa `.dock`) stay under sheets. */
function mark(): void {
  if (typeof document !== 'undefined') document.documentElement.toggleAttribute('data-modal', stack.length > 0);
}

export const isTopModal = (token: object): boolean => stack[stack.length - 1] === token;

/**
 * Escape inside a dialog belongs to the control first: an open suggestion list (`role="combobox"` with
 * `aria-expanded="true"`) or a field marked `data-esc-owned` (a typed date being reverted). The dialog's capture
 * listener used to run before them and closed the whole form, losing what was typed.
 */
export const escOwnedByControl = (t: EventTarget | null): boolean => {
  const el = t as Element | null;
  if (!el || typeof el.getAttribute !== 'function') return false;
  return (el.getAttribute('role') === 'combobox' && el.getAttribute('aria-expanded') === 'true') || el.hasAttribute('data-esc-owned');
};

/**
 * Only rendered controls take focus: a `hidden` submit button (Enter-to-save forms) or a control inside a closed
 * `<details>` matches the focusable selector but cannot hold focus, so picking it left focus on the page behind.
 */
export const isShown = (el: { getClientRects(): { length: number } }): boolean => el.getClientRects().length > 0;
