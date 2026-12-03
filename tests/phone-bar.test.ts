/**
 * UX-L2: the phone bottom bar (Home · Invoices / Counter · + · To collect · More) and its lazy "More" sheet.
 * Source guards: the sheet stays off first paint, reads the shell's own nav rows and is a stacked Modal.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

test('the bar offers To collect in place of Customers, and More opens the sheet (not the drawer)', () => {
  const shell = src('layouts/DashboardLayout.tsx');
  const bar = shell.slice(shell.indexOf('{showTabs && ('));
  assert.match(bar, /<NavLink to="\/receivables"[\s\S]*?t\('nav\.receivables'\)/);
  assert.doesNotMatch(bar.slice(0, bar.indexOf('</nav>')), /to="\/clients"/);
  assert.match(bar, /onClick=\{\(\) => setSheet\(2\)\} aria-haspopup="dialog"/);
  // The sheet gets the very rows the sidebar shows (one model), and the Counter tab follows the same rows.
  assert.match(shell, /<PhoneSheet more=\{sheet > 1\} groups=\{navGroups\}/);
  assert.match(shell, /row\('\/pos'\) && \(!row\('\/invoice'\) \|\| s\.business_type === 'kirana'\)/);
});

test('the More sheet is lazy and a stacked Modal (Escape, focus trap and return, swipe-down)', () => {
  const shell = src('layouts/DashboardLayout.tsx');
  assert.doesNotMatch(shell, /^import .*(MoreSheet|QuickCreateSheet)/m, 'no static import in the first-paint shell');
  assert.match(shell, /lazy\(\(\) => import\('\.\.\/components\/layout\/QuickCreateSheet'\)\.then\(\(m\) => \(\{ default: m\.PhoneSheet \}\)\)\)/);
  const sheet = src('components/layout/MoreSheet.tsx');
  assert.match(sheet, /<Modal open onClose=\{onClose\}/);
  assert.match(sheet, /type="search"/);
  assert.match(sheet, /row\(Search, 'nav\.allTools'\)/);
  assert.match(sheet, /to="\/settings"/);
  // No new strings: every label is an existing catalogue key (Hindi pack unchanged).
  assert.doesNotMatch(sheet, /defineArea|reachT|'[A-Z][a-z]+ [a-z]+'/);
});
