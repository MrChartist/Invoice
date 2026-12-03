/**
 * UX-L3 (tab rule: 5 + More): the converted pages draw their tabs with the shared TabStrip, each page's primary list
 * holds at most five valid tab ids, pack desks come first where the PRD says so, and the fit maths keeps the open tab
 * in the strip. Ids and `?tab=` links are unchanged (palette-tabs / gst-filing / help-registry pin those).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../src/pages/page-tabs.ts';
import { GST_PRIMARY, GST_TABS, GST_TAB_GROUPS } from '../src/lib/gst-tabs.ts';
import { MAX_PRIMARY, fitSlots } from '../src/components/ui/tab-fit.ts';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');

const CONVERTED = ['Books', 'GstReports', 'Inventory', 'Payroll', 'Receivables', 'Reports', 'Time', 'Manufacturing', 'Expenses', 'Recurring', 'Distribution', 'Reconcile', 'Tds'];

test('converted pages use TabStrip and draw no page-level tablist of their own', () => {
  for (const page of CONVERTED) {
    const text = src(`pages/${page}.tsx`);
    assert.ok(text.includes(`from '../components/ui/TabStrip'`), `${page}.tsx imports TabStrip`);
    assert.ok(/<TabStrip\b/.test(text), `${page}.tsx renders TabStrip`);
  }
  // Pages whose only tablist was the page strip: none left (Expenses keeps its bill-type filter segment).
  for (const page of CONVERTED.filter((p) => p !== 'Expenses')) assert.ok(!src(`pages/${page}.tsx`).includes('role="tablist"'), `${page}.tsx still draws a tablist`);
});

test('every primary list holds at most five ids of its own page', () => {
  const ids = (list: readonly (string | { id: string })[]) => list.map((t) => (typeof t === 'string' ? t : t.id));
  const pairs: [string, readonly string[], readonly string[]][] = [
    ['books', P.BOOKS_PRIMARY, ids(P.BOOKS_TABS)],
    ['mfg', P.MFG_PRIMARY, P.MFG_TABS],
    ['payroll', P.PAYROLL_PRIMARY, P.PAYROLL_TABS],
    ['expenses', P.EXPENSES_PRIMARY, P.EXPENSES_TABS],
    ['receivables', P.RECEIVABLES_PRIMARY, ids(P.RECEIVABLES_TABS)],
    ['reports', P.REPORTS_PRIMARY, ids(P.REPORTS_TABS)],
    ['inventory', P.INVENTORY_PRIMARY, P.INVENTORY_TABS],
    ['distribution', P.DISTRIBUTION_PRIMARY, ids(P.DISTRIBUTION_TABS)],
    ['time', P.TIME_PRIMARY, ids(P.TIME_TABS)],
    ['recurring', P.RECURRING_PRIMARY, ids(P.RECURRING_TABS)],
    ['reconcile', P.RECONCILE_PRIMARY, ids(P.RECONCILE_TABS)],
  ];
  for (const [name, primary, all] of pairs) {
    assert.ok(primary.length <= MAX_PRIMARY, `${name}: ${primary.length} primary tabs`);
    for (const id of primary) assert.ok(all.includes(id), `${name}: ${id} is not a tab id`);
  }
  assert.deepEqual([...P.BOOKS_PRIMARY], ['day', 'cash', 'ledger', 'pnl', 'bs']);
  assert.deepEqual([...P.PAYROLL_PRIMARY], ['employees', 'attendance', 'run', 'payments']);
  assert.deepEqual([...P.RECEIVABLES_PRIMARY], ['aging', 'statements', 'followups', 'advances']);
  assert.deepEqual([...P.REPORTS_PRIMARY], ['customers', 'items', 'monthly', 'profit']);
});

test('GST: Overview · GSTR-1 · GSTR-3B · 2B match; the groups stay the second level', () => {
  assert.ok(GST_PRIMARY.length <= MAX_PRIMARY);
  const known = new Set(GST_TABS.map((t) => t.id));
  for (const s of GST_PRIMARY) for (const id of typeof s === 'string' ? [s] : s.tabs) assert.ok(known.has(id), id);
  assert.equal(GST_PRIMARY[0], 'overview');
  assert.equal(GST_PRIMARY[3], 'gstr2b');
  const g1 = GST_PRIMARY[1];
  const g3 = GST_PRIMARY[2];
  assert.ok(typeof g1 !== 'string' && g1.group === 'gstr1' && !g1.tabs.includes('overview') && g1.tabs.includes('b2b'));
  assert.ok(typeof g3 !== 'string' && g3.group === 'gstr3b' && g3.tabs.join() === GST_TAB_GROUPS[1].tabs.join());
});

test('packFirst: pack desks lead, then the primary ids that are listed, no repeats', () => {
  const listed = [{ id: 'timesheet' }, { id: 'billing' }, { id: 'matters', pack: 'practice' }, { id: 'wip', pack: 'practice' }];
  assert.deepEqual(P.packFirst(listed, ['timesheet', 'billing', 'projects']), ['matters', 'wip', 'timesheet', 'billing']);
  assert.deepEqual(P.packFirst([{ id: 'a' }], ['a', 'a']), ['a']);
});

test('fitSlots: all fit; a narrow row moves trailing slots to More; the open slot always shows', () => {
  const w = [100, 100, 100, 100, 100];
  const always = () => true;
  assert.equal(fitSlots(w, 0, 80, 1000, 10, always), 5);
  // 100+10+100+10+100+10+80 = 410
  assert.equal(fitSlots(w, 0, 80, 410, 10, always), 3);
  // The open tab is the 5th: it takes the last shown place (2 leading + it + More = 100+100+100+80+30 gaps).
  assert.equal(fitSlots(w, 4, 80, 410, 10, always), 2);
  // Nothing left for More: its width is not reserved.
  assert.equal(fitSlots(w, 0, 80, 540, 10, (n) => n < 5), 5);
  assert.equal(fitSlots(w, 0, 80, 50, 10, always), 0);
});
