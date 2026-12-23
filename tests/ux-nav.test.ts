/** UX-L1: the sidebar model — six groups, shop-mode leaks fixed, GST rows by GSTIN, "Your work" desk, Tidy my menu. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { enabledModules, impliedPacks, isPathVisible, sidebarRow, workDesk, type NavSettings } from '../src/lib/shop-mode.ts';
import { BUSINESS_TYPES, applyBusinessType, applyRetailKind, applyServiceKind, tidyPatch } from '../src/lib/shop-presets.ts';
import { en } from '../src/i18n/en.ts';
import { hi } from '../src/i18n/hi.ts';

const layout = readFileSync(new URL('../src/layouts/DashboardLayout.tsx', import.meta.url), 'utf8');
const navBlock = layout.slice(layout.indexOf('const NAV_GROUPS'), layout.indexOf('const SETTINGS_ENTRY'));
const PATHS = [...navBlock.matchAll(/path: '([^']+)'/g)].map((m) => m[1]);
const GSTIN = [{ companyGstin: '27AAPFU0939F1ZV' }];

/** The rows an owner sees (the shell's rule without roles): sidebarRow + one "Your work" row for a tailored company. */
function rows(s: NavSettings, tally = false): string[] {
  const modules = enabledModules(s);
  const desk = workDesk(impliedPacks(s));
  let work = 0;
  const out: string[] = [];
  for (const p of PATHS) {
    if (p === '/time' && desk) out.push(desk[0]);
    if (!sidebarRow(p, s, tally, !modules)) continue;
    if (modules && (p === '/time' || p === '/recurring') && (desk || work++)) continue;
    out.push(p);
  }
  if (desk && !out.includes(desk[0])) out.push(desk[0]);
  return out;
}

test('six groups in order; renamed rows keep their routes; old names ride along as Ctrl+K keywords', () => {
  const groups = [...navBlock.matchAll(/title: '(nav\.group\w+)'/g)].map((m) => m[1]);
  assert.deepEqual(groups, ['nav.groupSales', 'nav.groupMoney', 'nav.groupStock', 'nav.groupWork', 'nav.groupAccounts']);
  for (const p of ['/clients', '/receivables', '/expenses', '/inventory', '/reconcile', '/exports', '/gateway', '/distribution', '/practice']) assert.ok(PATHS.includes(p), p);
  const actions = readFileSync(new URL('../src/components/layout/shell-actions.ts', import.meta.url), 'utf8');
  for (const k of ['clients', 'receivables', 'expenses', 'inventory', 'reconcile', 'exports', 'gateway', 'distribution']) assert.ok(actions.includes(`'/${k}': ['${k}']`), k);
  assert.match(layout, /keywords: actMod\?\.OLD_NAMES\[n\.path\]/);
  const want: Record<string, [string, string]> = {
    'nav.clients': ['Customers', 'ग्राहक'], 'nav.receivables': ['To collect', 'लेना बाकी'], 'nav.expenses': ['Purchases & expenses', 'खरीद और खर्च'],
    'nav.inventory': ['Items & stock', 'माल / स्टॉक'], 'nav.reconcile': ['Bank', 'बैंक मिलान'], 'nav.exports': ['For your CA', 'CA के लिए फ़ाइलें'],
    'nav.gateway': ['Tally screen', 'टैली स्क्रीन'], 'nav.distribution': ['Routes & delivery', 'रूट और डिलीवरी'], 'nav.practice': ['CA desk', 'CA डेस्क'],
  };
  for (const [k, [e, h]] of Object.entries(want)) {
    assert.equal(en[k as keyof typeof en], e, k);
    assert.equal(hi[k as keyof typeof hi], h, k);
  }
  assert.match(layout, /data-all-tools/);
  assert.match(layout, /mode=\{tools \? 'goto' : undefined\}/, 'All tools = the palette in pages-only mode, no new screen');
});

test('shop-mode leaks fixed: a plain kirana sees no Tables / Production / Routes; their own types and packs do', () => {
  const k = enabledModules(applyBusinessType('kirana'));
  for (const p of ['/tables', '/manufacturing', '/distribution']) assert.equal(isPathVisible(p, k, [], 'kirana'), false, p);
  assert.equal(isPathVisible('/tables', enabledModules(applyBusinessType('restaurant')), [], 'restaurant'), true);
  assert.equal(isPathVisible('/tables', enabledModules(applyBusinessType('hotel')), ['hotel'], 'hotel'), true);
  assert.equal(isPathVisible('/manufacturing', enabledModules(applyBusinessType('manufacturer')), [], 'manufacturer'), true);
  assert.equal(isPathVisible('/distribution', enabledModules(applyBusinessType('wholesale')), [], 'wholesale'), true);
  assert.equal(isPathVisible('/distribution', enabledModules(applyBusinessType('transport')), ['transport'], 'transport'), true);
  assert.equal(isPathVisible('/distribution', enabledModules(applyBusinessType('manufacturer')), [], 'manufacturer'), false);
  assert.equal(isPathVisible('/manufacturing', k, ['garments'], 'kirana'), true, 'an mfg pack brings Production');
  // Without a type (or full / no shop mode) the old rule stands.
  assert.equal(isPathVisible('/distribution', k), true);
  assert.equal(isPathVisible('/tables', null, [], 'kirana'), true);
  assert.equal(isPathVisible('/tables', k, [], 'full'), true);
});

test('fresh kirana: 8 rows (Counter, no New invoice); a GSTIN adds GST and For your CA', () => {
  const s = { ...applyRetailKind('grocery'), profiles: [] };
  assert.deepEqual(rows(s), ['/', '/pos', '/transactions', '/clients', '/receivables', '/expenses', '/inventory', '/reports']);
  const reg = { ...applyRetailKind('grocery', { registered: true }), profiles: GSTIN };
  assert.deepEqual(rows(reg).filter((p) => !rows(s).includes(p)), ['/gst-reports', '/exports']);
});

test('unregistered freelancer: 8 rows, no GST / TDS / For your CA / Design studio; a GSTIN brings GST and TDS back', () => {
  const s = { ...applyBusinessType('services'), profiles: [{ companyGstin: '' }] };
  assert.deepEqual(rows(s), ['/', '/invoice', '/transactions', '/clients', '/receivables', '/expenses', '/time', '/reports']);
  const reg = { ...s, profiles: GSTIN };
  for (const p of ['/gst-reports', '/tds', '/exports']) assert.ok(rows(reg).includes(p), p);
  assert.ok(!rows(reg).includes('/design'), 'Design studio is under All tools unless full or Tally keys');
  assert.ok(rows(reg, true).includes('/design'), 'Tally keys on bring the expert rows');
});

test('every tailored business type stays near 12 rows (the accounting-heavy presets at most 15); full keeps every row it had', () => {
  for (const t of BUSINESS_TYPES) {
    if (t === 'full') continue;
    const n = rows({ ...applyBusinessType(t), profiles: GSTIN }).length;
    assert.ok(n <= 15, `${t}: ${n} rows`);
  }
  const full = rows({ profiles: [] }, false);
  for (const p of PATHS.filter((x) => x !== '/practice')) assert.ok(full.includes(p), `full keeps ${p}`);
  assert.equal(rows({ profiles: [] }).includes('/practice'), true, 'full: practice desk');
});

test('"Your work" is the active pack desk, else Time, else Recurring', () => {
  assert.deepEqual(workDesk(['society']), ['/recurring?tab=society', 'society']);
  assert.deepEqual(workDesk(['works']), ['/time?tab=works', 'works']);
  assert.deepEqual(workDesk(['kusum']), ['/time?tab=solar', 'solar']);
  assert.deepEqual(workDesk(['courier']), ['/time?tab=shipments', 'shipments']);
  assert.deepEqual(workDesk(['pharmacy']), ['/inventory?tab=pharmacy', 'pharmacy'], 'a retail pack has its own desk row');
  assert.deepEqual(workDesk(['lpg']), ['/inventory?tab=fuel&view=lpg', 'gas'], 'an LPG distributor opens its cylinders, not the pump');
  assert.deepEqual(workDesk(['fuel', 'lpg']), ['/inventory?tab=fuel', 'fuel'], 'a pump with LPG keeps the pump');
  assert.equal(workDesk(['marketplace']), undefined);
  const clinic = { ...applyServiceKind('clinic'), profiles: [] };
  assert.ok(rows(clinic).includes('/time?tab=clinic') && !rows(clinic).includes('/time'));
  for (const [, tab] of ['society', 'fees', 'leases', 'solar', 'logistics', 'travel', 'manpower', 'works', 'clinic', 'workshop', 'fitness', 'salon', 'practice', 'fuel', 'lpg', 'pharmacy', 'jewellery', 'apparel', 'electronics', 'agri_inputs', 'dairy', 'mill', 'coldstore', 'fpo', 'agri'].map((p) => workDesk([p])!)) {
    assert.ok(en[`nav.w.${tab}` as keyof typeof en] && hi[`nav.w.${tab}` as keyof typeof hi], `label nav.w.${tab}`);
  }
});

test('Tidy my menu: the preset for the type, GST kept for a registered shop; the card is lazy', () => {
  assert.deepEqual(tidyPatch('services', false), applyBusinessType('services'));
  assert.ok(tidyPatch('kirana', true).modules!.includes('gst'));
  assert.ok(!tidyPatch('kirana', false).modules!.includes('gst'));
  assert.match(layout, /lazy\(\(\) => import\('\.\.\/components\/layout\/TidyMenuCard'\)/);
  assert.ok(!/^import [^;]*TidyMenuCard/m.test(layout), 'not a static import');
  const card = readFileSync(new URL('../src/components/layout/TidyMenuCard.tsx', import.meta.url), 'utf8');
  assert.match(card, /TIDY_MENU_KEY = 'mrchartist_tidy_menu'/, 'device-local, outside the mrchartist_inv_ prefix');
});
