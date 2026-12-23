/**
 * UX-C lane G (docs/prd/ux-consistency.md, R14): one word per thing on screen, in English and Hindi.
 * Scans every English value in `src/i18n/**` (en.ts, en-pages.ts and every `defineArea` in areas/) for the old words,
 * checks subtitle length and button sentence case, and that Ctrl+K and the key rows still work with the new words.
 * The allow-list is by `<area file>:<export>|<key>` (or `<area file>:<export>|*` for a whole area), each with a reason.
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Row { area: string; key: string; en: string; hi?: string }

const I18N = join(import.meta.dirname, '../src/i18n');

async function rows(): Promise<Row[]> {
  const out: Row[] = [];
  const { en } = await import('../src/i18n/en.ts');
  const { hi } = await import('../src/i18n/hi.ts');
  const hiAll = hi as Record<string, string>;
  for (const [key, v] of Object.entries(en)) out.push({ area: 'en', key, en: v, hi: hiAll[key] });
  const { enPages } = await import('../src/i18n/en-pages.ts');
  for (const [key, v] of Object.entries(enPages)) out.push({ area: 'en-pages', key, en: v as string, hi: hiAll[key] });
  for (const f of readdirSync(join(I18N, 'areas')).filter((x) => x.endsWith('.ts'))) {
    const mod = (await import(join(I18N, 'areas', f))) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod)) {
      const a = value as { en?: Record<string, string>; hi?: Record<string, string> };
      if (typeof value !== 'function' || !a.en) continue;
      for (const [key, v] of Object.entries(a.en)) out.push({ area: `${f.replace(/\.ts$/, '')}:${name}`, key, en: v, hi: a.hi?.[key] });
    }
  }
  return out;
}

/** Words that stay, by key, with the reason. */
const ALLOW: Record<string, string> = {
  'prof-r14b-cm:cmT|*': 'client money is the legal term (BCI Rules 25-28, CA Act): the ledger, its statement and its entries',
  'banking:bnkT|clientMoney': 'client money (trust) account: legal term',
  'discover-r6-tabs:tabsT|time.clientmoney': 'client money: legal term (Ctrl+K title of the ledger tab)',
  'prof-r14a-matters:pmT|cm': 'client money: legal term',
  'prof-r14a-pick:psPickT|hint.legal': 'client money: legal term',
  'reach:reachT|packDesc.legal': 'client-money ledger: legal term',
  'reach:reachT|ck.clientMoneyBank': 'client-money bank account: legal term',
  'construction-r11-paper:cnPaperT|*': 'printed paper (contract abstract): its wording is the paper',
  'gateway:gwT|scrInvBooks': 'Tally screen vocabulary (Inventory Books is the Tally report name)',
  'gateway:gwT|inventoryBooks': 'Tally screen vocabulary (Inventory Books is the Tally report name)',
  'tally-ratios:ratioT|inventoryTurnover': 'Tally ratio analysis name (Inventory Turnover)',
  'exports:expT|postInventory': 'Tally XML term: inventory entries of a voucher (ALLINVENTORYENTRIES.LIST)',
};
const allowed = (r: Row) => Object.hasOwn(ALLOW, `${r.area}|${r.key}`) || Object.hasOwn(ALLOW, `${r.area}|*`);

/** Placeholders (`{client}`) are code, not words. */
const words = (s: string) => s.replace(/\{\w+\}/g, '');

const OLD: [string, RegExp][] = [
  ['client', /\bclients?\b/i],
  ['vendor', /\bvendors?\b/i],
  ['inventory', /\binventory\b/i],
  ['practice desk', /practice desk/i],
  ['MTD / QTD / YTD', /\b(MTD|QTD|YTD)\b/],
  ['₹ ₹', /₹\s*₹/],
];

test('English strings use the new words (Customer, Supplier, Items & stock, CA desk, plain periods)', async () => {
  const all = await rows();
  assert.ok(all.length > 5000, `scanned ${all.length} strings`);
  const bad: string[] = [];
  for (const r of all) {
    if (allowed(r)) continue;
    for (const [name, re] of OLD) if (re.test(words(r.en))) bad.push(`${r.area}|${r.key} (${name}): ${r.en.slice(0, 90)}`);
  }
  assert.deepEqual(bad, [], `old words on screen:\n${bad.join('\n')}`);
  // Every allow-list entry still names a string that exists (no stale exemptions).
  for (const k of Object.keys(ALLOW)) {
    const [area, key] = k.split('|');
    assert.ok(all.some((r) => r.area === area && (key === '*' || r.key === key)), `stale allow-list entry ${k}`);
  }
});

test('page subtitles are one sentence of at most 90 characters', async () => {
  const long = (await rows()).filter((r) => (r.key === 'subtitle' || r.key.endsWith('.subtitle')) && r.en.length > 90);
  assert.deepEqual(long.map((r) => `${r.area}|${r.key} (${r.en.length})`), []);
});

test('button labels are sentence case and downloads say what they do', async () => {
  const PROPER = new Set(['Excel', 'Tally', 'WhatsApp', 'Google', 'Zoho', 'Vyapar', 'Busy', 'Drive', 'Gmail', 'Prime']);
  const BTN = /(^|\.)(add|btn|download)([A-Z_.]|$)|Btn([A-Z]|$)/;
  const bad: string[] = [];
  const all = await rows();
  for (const r of all) {
    if (!BTN.test(r.key)) continue;
    const second = r.en.replace(/^[^A-Za-z]+/, '').split(/\s+/)[1] ?? '';
    if (/^[A-Z][a-z]/.test(second) && !PROPER.has(second.replace(/\W+$/, ''))) bad.push(`${r.area}|${r.key}: ${r.en}`);
  }
  assert.deepEqual(bad, [], 'title case on a button');
  const bare = all.filter((r) => /csv|xlsx|excel/i.test(r.key) && /^(CSV|Excel|XLSX|\.xlsx|Export CSV|Export Excel|Download XLSX|Export \.xlsx)$/.test(r.en));
  assert.deepEqual(bare.map((r) => `${r.area}|${r.key}: ${r.en}`), [], 'a download button reads "Download CSV" / "Download Excel"');
});

test('Hindi uses one word per thing (ग्राहक, सप्लायर) where English was renamed', async () => {
  const bad: string[] = [];
  for (const r of await rows()) {
    if (!r.hi || allowed(r)) continue;
    if (/क्लाइंट/.test(r.hi)) bad.push(`${r.area}|${r.key} (क्लाइंट): ${r.hi.slice(0, 60)}`);
    if (/\bsuppliers?\b/i.test(words(r.en)) && /विक्रेता|वेंडर/.test(r.hi)) bad.push(`${r.area}|${r.key} (विक्रेता): ${r.hi.slice(0, 60)}`);
  }
  assert.deepEqual(bad, []);
  const { tabsT } = await import('../src/i18n/areas/discover-r6-tabs.ts');
  assert.equal(tabsT('expenses.vendors'), 'Suppliers');
  assert.equal(tabsT.hi['expenses.vendors'], 'सप्लायर');
  assert.equal(tabsT('page.mfg'), 'Production');
});

test('shell words: Counter (POS), Production, Customer search, and first paint does not grow', async () => {
  const { en } = await import('../src/i18n/en.ts');
  assert.equal(en['nav.pos'], 'Counter (POS)');
  assert.equal(en['nav.manufacturing'], 'Production');
  assert.equal(en['shell.searchPlaceholder'], 'Search invoices, customers, pages…');
  const { posT } = await import('../src/i18n/areas/pos.ts');
  assert.equal(posT('title'), en['nav.pos'], 'the page title is the sidebar word');
  const { keysT } = await import('../src/i18n/areas/keys-r20a.ts');
  assert.equal(keysT('pos'), en['nav.pos'], 'the key cheat sheet uses the same word');
  const { reachT } = await import('../src/i18n/areas/reach.ts');
  assert.doesNotMatch(reachT('qa.payment'), /₹/, 'the quick action has an icon; no second ₹ in its label');
  // en.ts is first paint: the renames are paid for inside the file (13,036 bytes before UX-C;
  // + 14 trade labels, nav.w.* desks and nav.p.* patients / guests / members, Dec 2026; + 'nav.w.gas', the LPG distributor's desk).
  assert.ok(Buffer.byteLength(readFileSync(join(I18N, 'en.ts'), 'utf8')) <= 13480, 'en.ts grew');
});

test('Ctrl+K still finds the old words: clients, vendors, inventory, manufacturing', async () => {
  const { installSettings } = await import('./helpers/world.ts');
  installSettings();
  const { buildTabIndex } = await import('../src/lib/palette/tab-index.ts');
  const { searchAll } = await import('../src/lib/search.ts');
  const text = readFileSync(new URL('../src/components/layout/shell-actions.ts', import.meta.url), 'utf8');
  const block = text.slice(text.indexOf('export const OLD_NAMES'), text.indexOf('};', text.indexOf('export const OLD_NAMES')));
  const old: Record<string, string[]> = Object.fromEntries([...block.matchAll(/'(\/[a-z-]+)': \[([^\]]*)\]/g)].map((m) => [m[1], [...m[2].matchAll(/'([^']+)'/g)].map((w) => w[1])]));
  const pages = [['/clients', 'Customers'], ['/inventory', 'Items & stock'], ['/expenses', 'Purchases & expenses']]
    .map(([href, title]) => ({ id: `nav:${href}`, title, icon: 'page' as const, href, keywords: old[href] }));
  const all = [...pages, ...buildTabIndex({})];
  const hits = (q: string) => searchAll(q, { data: { pages: all, actions: [], invoices: [], clients: [], items: [] }, perGroup: 50 });
  const expect: Record<string, RegExp> = { clients: /^\/clients/, vendors: /^\/expenses\?tab=vendors/, inventory: /^\/inventory/, manufacturing: /^\/manufacturing/ };
  for (const [q, re] of Object.entries(expect)) assert.ok(hits(q).some((r) => re.test(r.href ?? '')), `"${q}" finds nothing at ${re}`);
});

test('the period key rows keep working without the MTD / QTD / YTD chips', async () => {
  const { rowById, isBuilt } = await import('../src/lib/keys/registry.ts');
  for (const id of ['period', 'period.report', 'stepNext', 'stepPrev']) assert.ok(rowById(id) && isBuilt(rowById(id)!), id);
  const { stepPeriod } = await import('../src/lib/keys/report-actions.ts');
  const p = { start: '2026-04-01', end: '2026-04-30' };
  assert.deepEqual(stepPeriod('mtd', p, 1), { start: '2026-05-01', end: '2026-05-31' });
  assert.deepEqual(stepPeriod('qtd', { start: '2026-04-01', end: '2026-06-30' }, 1), { start: '2026-07-01', end: '2026-09-30' });
  assert.deepEqual(stepPeriod('ytd', { start: '2026-04-01', end: '2027-03-31' }, -1), { start: '2025-04-01', end: '2026-03-31' });
  const { booksT } = await import('../src/i18n/areas/books.ts');
  assert.equal(booksT('presetMtd'), 'Month to date');
});

test('Help: the search glass sits inside the field; the About strip steps aside for an empty state', () => {
  const search = readFileSync(new URL('../src/components/help/HelpSearch.tsx', import.meta.url), 'utf8');
  assert.match(search, /className=\{controls\.search\}>\s*<Search /);
  assert.doesNotMatch(search, /controls\.label\}><Search/);
  const strip = readFileSync(new URL('../src/components/help/AboutStrip.tsx', import.meta.url), 'utf8');
  assert.match(strip, /surface\.empty/);
  assert.match(strip, /topic && !empty &&/);
  const css = readFileSync(new URL('../src/components/help/help.module.css', import.meta.url), 'utf8');
  assert.match(css, /\.stripText \{[^}]*text-overflow: ellipsis/);
  const screen = css.slice(css.indexOf('.screen {'), css.indexOf('}', css.indexOf('.screen {')));
  assert.doesNotMatch(screen, /border:/, 'help topic cards are borderless');
});
