/**
 * Loop 10 a11y: keyboard contract of dialogs (focus lands inside, Tab stays inside, Escape closes only the top layer).
 * Pure checks of the helpers in src/lib/modal-stack.ts plus source guards on the overlays that use them.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escOwnedByControl, isShown, isTopModal, pushModal } from '../src/lib/modal-stack.ts';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

const el = (attrs: Record<string, string>) => ({
  getAttribute: (n: string) => (n in attrs ? attrs[n] : null),
  hasAttribute: (n: string) => n in attrs,
});

test('Escape in an open suggestion list or a typed date belongs to that control, not the dialog', () => {
  // Bill dialog: the item Typeahead with its list open. Escape used to close the whole bill (Modal listens in capture).
  assert.equal(escOwnedByControl(el({ role: 'combobox', 'aria-expanded': 'true' }) as unknown as EventTarget), true);
  assert.equal(escOwnedByControl(el({ role: 'combobox', 'aria-expanded': 'false' }) as unknown as EventTarget), false, 'closed list: Escape closes the dialog');
  assert.equal(escOwnedByControl(el({ 'aria-expanded': 'true' }) as unknown as EventTarget), false, 'a disclosure button is not a list');
  assert.equal(escOwnedByControl(el({ 'data-esc-owned': '' }) as unknown as EventTarget), true, 'DateField reverting a typed date');
  assert.equal(escOwnedByControl(null), false);
  assert.equal(escOwnedByControl({} as EventTarget), false, 'document / window targets');

  const modal = src('components/ui/Modal.tsx');
  assert.match(modal, /if \(escOwnedByControl\(event\.target\)\) return;/);
  assert.match(src('components/ui/DateField.tsx'), /data-esc-owned=\{draft !== null && draft !== shown \? '' : undefined\}/);
});

test('a hidden control never takes the first focus or closes the Tab loop', () => {
  // QuickEntrySheet "Given to" (GST profile): the body holds only `<button type="submit" hidden>`; focus went to it,
  // failed, and stayed on the page behind the dialog.
  const hidden = { getClientRects: () => ({ length: 0 }) };
  const shown = { getClientRects: () => ({ length: 1 }) };
  assert.equal(isShown(hidden), false);
  assert.equal(isShown(shown), true);
  assert.deepEqual([hidden, shown].filter(isShown), [shown]);
  const modal = src('components/ui/Modal.tsx');
  assert.match(modal, /querySelectorAll<HTMLElement>\(FOCUSABLE\) \?\? \[\]\)\.filter\(isShown\)/, 'Tab loop skips hidden controls');
  assert.match(modal, /\.find\(isShown\)/, 'first focus skips hidden controls');
  assert.doesNotMatch(modal, /body\?\.querySelector<HTMLElement>\(FOCUSABLE\)/);
  assert.match(src('components/preview/InvoicePreview.tsx'), /\.filter\(isShown\)/);
});

test('full-screen overlays keep focus inside and close on Escape only when on top', () => {
  const hook = src('components/ui/useOverlayDialog.ts');
  assert.match(hook, /if \(!isTopModal\(token\)\) return;/);
  assert.match(hook, /pushModal\(token\)/);
  assert.match(hook, /e\.key !== 'Tab'/);
  for (const file of ['components/khata/RemindQueue.tsx', 'components/receivables/StatementViewer.tsx', 'components/pos/PosUpiQr.tsx']) {
    const s = src(file);
    assert.match(s, /useOverlayDialog\(/, `${file} uses the overlay keyboard contract`);
    assert.doesNotMatch(s, /window\.addEventListener\('keydown'/, `${file}: no unstacked window Escape listener`);
    assert.match(s, /role="dialog" aria-modal="true"[^>]*tabIndex=\{-1\}/, `${file}: the overlay can hold focus`);
  }
  // The reminder queue's "Log follow-up" form (a Modal) sits on top of the queue: one Escape closes only the form.
  const queue = {};
  const form = {};
  const popQueue = pushModal(queue);
  const popForm = pushModal(form);
  assert.equal(isTopModal(queue), false);
  popForm();
  assert.equal(isTopModal(queue), true);
  popQueue();
});

test('the notifications panel leaves Escape to a dialog opened from it', () => {
  const bell = src('components/command/NotificationBell.tsx');
  assert.match(bell, /e\.key === 'Escape' && !document\.querySelector\('\[aria-modal="true"\]'\)/);
});
