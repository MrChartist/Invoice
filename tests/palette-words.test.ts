/**
 * UX-L8 (docs/prd/ux-arrangement.md, lane "Words"): Ctrl+K titles use the owner-approved names, the old names still
 * find the renamed pages, and a business is never offered tabs of pages its kind does not use (except "All tools").
 */
import './helpers/shim.ts';
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { installSettings } from './helpers/world.ts';
import { buildTabIndex, offForBusiness, withSynonyms } from '../src/lib/palette/tab-index.ts';
import { applyBusinessType } from '../src/lib/shop-presets.ts';
import { searchAll, type StaticEntry } from '../src/lib/search.ts';
import { tabsT } from '../src/i18n/areas/discover-r6-tabs.ts';
import { readFileSync } from 'node:fs';

beforeEach(() => {
  resetStorage();
  installSettings();
});

const NEW_TITLES: Record<string, string> = {
  '/clients': 'Customers', '/receivables': 'To collect', '/expenses': 'Purchases & expenses', '/inventory': 'Items & stock',
  '/reconcile': 'Bank', '/exports': 'For your CA', '/gateway': 'Tally screen', '/distribution': 'Routes & delivery', '/practice': 'CA desk',
};
/** The shell's `OLD_NAMES` (read from source: `shell-actions.ts` imports the i18n folder, which node cannot resolve). */
const OLD_NAMES: Record<string, string[]> = (() => {
  const text = readFileSync(new URL('../src/components/layout/shell-actions.ts', import.meta.url), 'utf8');
  const block = text.slice(text.indexOf('export const OLD_NAMES'), text.indexOf('};', text.indexOf('export const OLD_NAMES')));
  return Object.fromEntries([...block.matchAll(/'(\/[a-z-]+)': \[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/'([^']+)'/g)].map((w) => w[1])]));
})();
const hits = (q: string, rows: StaticEntry[]) =>
  searchAll(q, { data: { pages: rows, actions: [], invoices: [], clients: [], items: [] }, perGroup: 50 });

/** The palette's page rows as the shell builds them (new title, old name as a keyword) plus every tab row. */
async function rows(): Promise<StaticEntry[]> {
  const { desksR3Destinations } = await import('../src/components/command/desks-r3-destinations.ts');
  const pages = Object.entries(NEW_TITLES).map(([to, title]): StaticEntry => ({ id: `nav:${to}`, title, icon: 'page', href: to, keywords: OLD_NAMES[to] }));
  return [...pages, ...buildTabIndex({}), ...desksR3Destinations()];
}

test('every old page name finds its renamed page (and the page tabs)', async () => {
  const all = await rows();
  const words: Record<string, string> = {
    receivables: '/receivables', clients: '/clients', gateway: '/gateway', inventory: '/inventory', exports: '/exports',
    reconcile: '/reconcile', distribution: '/distribution', practice: '/practice', expenses: '/expenses',
  };
  for (const [q, route] of Object.entries(words)) {
    const found = hits(q, all);
    assert.ok(found.some((r) => r.href === route), `"${q}" does not find ${route}: ${found.slice(0, 5).map((r) => r.href).join(', ')}`);
  }
  for (const q of ['receivables', 'inventory', 'reconcile', 'distribution', 'expenses', 'recurring']) {
    assert.ok(hits(q, buildTabIndex({})).some((r) => r.href?.includes('?tab=')), `"${q}" finds no tab of its page`);
  }
});

test('Ctrl+K page group lines use the new names (Hindi too)', () => {
  assert.equal(tabsT('page.receivables'), 'To collect');
  assert.equal(tabsT('page.expenses'), 'Purchases & expenses');
  assert.equal(tabsT('page.inventory'), 'Items & stock');
  assert.equal(tabsT('page.distribution'), 'Routes & delivery');
  assert.equal(tabsT('page.reconcile'), 'Bank');
  assert.equal(tabsT.hi['page.receivables'], 'लेना बाकी');
  const row = buildTabIndex({}).find((r) => r.href === '/receivables?tab=aging')!;
  assert.equal(row.subtitle, 'To collect');
});

test('settings words lead to the UX-L4 sections', () => {
  const all = buildTabIndex({});
  const expect: Record<string, string> = {
    'text size': '/settings?tab=display', language: '/settings?tab=display', backup: '/settings?tab=data',
    'custom fields': '/settings?tab=advanced', currency: '/settings?tab=advanced', 'tally keys': '/settings?tab=advanced',
    modules: '/settings?tab=features', packs: '/settings?tab=features', 'shop mode': '/settings?tab=features',
  };
  for (const [q, href] of Object.entries(expect)) assert.ok(hits(q, all).some((r) => r.href === href), `"${q}" → ${href}`);
});

test('a kirana is not offered Manufacturing / Tables / Routes tabs or deep links outside All tools; others keep them', async () => {
  const kirana = { ...applyBusinessType('kirana') };
  const tabs = buildTabIndex(kirana);
  assert.ok(tabs.length > 50);
  for (const r of tabs) assert.doesNotMatch(r.href!, /^\/(manufacturing|tables|distribution)\b/, r.href);
  const { packDestinations } = await import('../src/components/marketplace/palette-destinations.ts');
  const { r3aDestinations } = await import('../src/components/command/r3a-destinations.ts');
  const { tallyDestinations } = await import('../src/components/command/tally-destinations.ts');
  const deep = [...withSynonyms(packDestinations()), ...r3aDestinations(), ...tallyDestinations()];
  assert.ok(deep.some((r) => /^\/(manufacturing|tables)\b/.test(r.href!)), 'the fixture has rows to filter');
  for (const r of deep.filter((x) => !offForBusiness(x.href!, kirana))) assert.doesNotMatch(r.href!, /^\/(manufacturing|tables)\b/, r.href);
  // The palette applies the same test to every searched row (All tools / Go To is not filtered).
  const src = readFileSync(new URL('../src/components/command/CommandPalette.tsx', import.meta.url), 'utf8');
  assert.match(src, /else if \(offered\) found = found\.filter/);
  // A restaurant keeps Tables, a manufacturer Manufacturing; a full company keeps everything.
  assert.equal(offForBusiness('/tables', { ...applyBusinessType('restaurant') }), false);
  assert.equal(offForBusiness('/manufacturing?tab=floor', {}), false);
  assert.ok(buildTabIndex({}).some((r) => r.href?.startsWith('/manufacturing?')));
  assert.ok(buildTabIndex({ ...applyBusinessType('manufacturer') }).some((r) => r.href?.startsWith('/manufacturing?')));
});
