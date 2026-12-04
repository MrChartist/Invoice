/**
 * UX-C lane B (docs/prd/ux-consistency.md): Invoices, Customers and Recurring read as one family.
 * Source scans only: one filter bar (R5), one head (R1), one labelled row action + a "⋯" menu (R7),
 * the in-app confirm (R8), Home's tile names / icons / colours (R4) and no colour on a zero.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const src = (f: string) => readFileSync(join('src', f), 'utf8');

/** Lane B's files (the off-limits RecurringEditor, BulkCollectDialog and ReportViewsBar are not ours). */
function ownedFiles(): string[] {
  const out = ['src/pages/Transactions.tsx', 'src/pages/Clients.tsx', 'src/pages/Recurring.tsx'];
  const skip = new Set(['RecurringEditor.tsx', 'BulkCollectDialog.tsx', 'ReportViewsBar.tsx']);
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.tsx?$/.test(name) && !skip.has(name)) out.push(p);
    }
  };
  for (const d of ['clients', 'khata', 'recurring', 'invoicing-ux']) walk(join('src/components', d));
  return out;
}

const PAGES = ['pages/Transactions.tsx', 'pages/Clients.tsx', 'pages/Recurring.tsx'];

test('R8: no window.confirm / alert / prompt in lane B files', () => {
  for (const f of ownedFiles()) {
    const text = readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\b(?:window\.)?(?:confirm|alert|prompt)\(/, f);
  }
});

test('R1 / R5: the three pages render HeaderActions and one data-filter-bar', () => {
  for (const f of PAGES) {
    const text = src(f);
    assert.match(text, /<HeaderActions\b/, `${f} head`);
    assert.equal(text.match(/data-filter-bar\b/g)?.length, 1, `${f} filter bar`);
  }
  // Invoices: From and To as one pair, Clear trailing.
  const tx = src('pages/Transactions.tsx');
  assert.match(tx, /data-filter-dates/);
  assert.match(tx, /data-filter-end/);
});

test('R7: Trash2 is never drawn in a list row, only as a menu icon; rows use RowActions', () => {
  // (Editable line grids such as ContactsEditor keep their "remove this line" button: that is not a record delete.)
  for (const f of [...PAGES, 'components/recurring/ScheduleCard.tsx']) {
    const text = src(f);
    for (const line of text.split('\n')) {
      if (line.includes('<Trash2')) assert.match(line, /icon: <Trash2/, `${f}: ${line.trim()}`);
    }
  }
  for (const f of ['pages/Transactions.tsx', 'pages/Clients.tsx', 'components/recurring/ScheduleCard.tsx']) {
    assert.match(src(f), /<RowActions\b/, f);
    assert.match(src(f), /destructive: true/, `${f}: Delete is the red last menu item`);
  }
  // A Recurring card keeps Run now as a secondary, never an ink button.
  const card = src('components/recurring/ScheduleCard.tsx');
  assert.doesNotMatch(card, /btnPrimary/);
  assert.match(card, /recT\('runNow'\)/);
  // The pay slot stays when nothing is due, so the action column lines up.
  assert.match(src('pages/Transactions.tsx'), /data-pay-slot/);
});

test('R4: Billed / Received / Outstanding look the same as on Home', () => {
  const tx = src('pages/Transactions.tsx');
  const home = src('pages/Dashboard.tsx');
  const tile = (text: string, key: string) => text.match(new RegExp(`<StatCard label=\\{\\w+\\('(?:dash|tx)\\.${key}'\\)\\}[^\\n]*`))?.[0] ?? '';
  const look = (line: string) => [line.match(/icon=\{(\w+)\}/)?.[1], line.match(/tile="(\w+)"/)?.[1], line.match(/tone="(\w+)"/)?.[1]];
  for (const key of ['billed', 'received', 'outstanding']) assert.deepEqual(look(tile(tx, key)), look(tile(home, key)), key);
});

test('Customers: reminders live in More actions, a zero is not coloured, the sort has a visible label', () => {
  const cl = src('pages/Clients.tsx');
  assert.doesNotMatch(cl, /khataActions/);
  assert.match(cl, /label: khataT\('remindAll'\)/);
  assert.match(cl, /label: khataT\('sendBalances'\)/);
  assert.match(cl, /totals\.youGive > 0\.004 \? styles\.give : styles\.zero/);
  assert.match(cl, /className=\{styles\.sortLabel\}>\{clT\('sortBy'\)\}/);
  assert.match(src('pages/Clients.module.css'), /\.zero \{ color: var\(--label\); \}/);
});

test('R13: list cells carry data-col hooks', () => {
  const tx = src('pages/Transactions.tsx');
  for (const col of ['date', 'id', 'num', 'name']) assert.match(tx, new RegExp(`data-col="${col}"`), `Invoices ${col}`);
  const cl = src('pages/Clients.tsx');
  for (const col of ['id', 'num', 'name']) assert.match(cl, new RegExp(`data-col="${col}"`), `Customers ${col}`);
});

test('R15: Recurring status reads in sentence case', () => {
  assert.match(src('components/recurring/ScheduleCard.tsx'), /sentence\(recT\(`status\.\$\{status\}`\)\)/);
});
