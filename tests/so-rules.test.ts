/**
 * Round 22 rule file and the `f-solar` family: `solar-rules.ts` is reached only by Round 22 modules (never by
 * `tax-rules.ts`, `tds-rules.ts`, `shop-mode.ts` or the shell); every row carries a date, a source and `verified` (true
 * exactly for the PM Surya Ghar rows read in the MNRE guideline this round, PRD §2.4 R4–R9); append-only in date order.
 * Engines in `src/lib/solar/` import only first-paint modules, the rule file, the Round 22 areas and each other; bridges
 * are exactly `so-*-io.ts` (≤ 4). After a build, `f-solar` holds every pure engine and the rule file, never the registry.
 * The record key `so` is the round's only token.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import * as rules from '../src/lib/solar-rules.ts';
import { R22_RECORD_KEYS, R9_RECORD_KEYS } from '../src/store/invoice-defaults.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const LIB = readdirSync(new URL('../src/lib/solar/', import.meta.url)).filter((f) => f.endsWith('.ts'));
/** First-paint modules an engine may import (`build-meta/chunks.json` initial set). */
const FIXED = ['storage', 'access', 'audit', 'audit-edits', 'tax-rules', 'dates', 'localDb', 'utils', 'invoice-calc', 'period-lock', 'solar-rules'];

test('nothing first-paint imports the rule file or a Round 22 module', () => {
  for (const f of ['lib/tax-rules.ts', 'lib/tds-rules.ts', 'lib/shop-mode.ts', 'App.tsx', 'main.tsx', 'lib/storage.ts', 'lib/access.ts', 'lib/audit-edits.ts', 'lib/industry-packs.ts', 'layouts/DashboardLayout.tsx', 'store/invoice-defaults.ts', 'store/useInvoiceStore.ts', 'components/templates/paper-helpers.ts', 'lib/no-cash.ts', 'lib/ita2025.ts', 'lib/dates.ts', 'lib/eway.ts']) {
    assert.ok(!/from '[^']*(solar-rules|solar\/so-)/.test(src(f)), `${f} stays free of Round 22 code`);
  }
  assert.ok(!/from '[^']*(tds-rules|ita2025|r5c-rules)'/.test(src('lib/solar-rules.ts')), 'values that live elsewhere stay there');
});

test('the rule file is imported only by Round 22 modules', () => {
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
  for (const f of files) if (/from '[./]*solar-rules'/.test(src(f))) assert.match(f, /^lib\/solar\//, `${f} imports solar-rules`);
});

test('engines import only first-paint / family modules; bridges are exactly so-*-io.ts (≤ 4); f-solar after a build', () => {
  const bridges = LIB.filter((f) => /^so-[a-z-]+-io\.ts$/.test(f));
  assert.ok(bridges.length <= 4, bridges.join());
  for (const f of LIB.filter((x) => !bridges.includes(x))) {
    for (const m of src(`lib/solar/${f}`).matchAll(/^import (?!type )[^'\n]*'([^']+)'/gm)) {
      const p = m[1];
      const ok = /^\.\/so-[a-z-]+$/.test(p) ? !p.endsWith('-io') : /^\.\.\/\.\.\/i18n\/areas\/solar-r22[a-d]$/.test(p) || FIXED.includes(p.replace(/^\.\.\//, ''));
      assert.ok(ok, `${f} imports ${p}`);
    }
  }
  const meta = new URL('../build-meta/chunks.json', import.meta.url);
  if (!existsSync(meta)) return; // checked after `vite build`
  const j = JSON.parse(readFileSync(meta, 'utf8')) as { families: Record<string, string>; chunks: Record<string, { name: string; modules: string[] }> };
  const fam = Object.values(j.chunks).find((c) => c.name === 'f-solar');
  if (!j.families['f-solar'] || !fam) return; // a build from before R22
  // Writers import the registry (a leaf outside the family), so they are not captured; every pure engine is.
  for (const f of LIB.filter((x) => !bridges.includes(x) && x !== 'so-registry.ts' && !src(`lib/solar/${x}`).includes("import './so-registry'"))) assert.ok(fam.modules.includes(`src/lib/solar/${f}`), `${f} in f-solar`);
  assert.ok(!fam.modules.includes('src/lib/solar/so-registry.ts'), 'the registry stays out (sync / recycle bin load it)');
  assert.ok(fam.modules.includes('src/lib/solar-rules.ts'));
  assert.ok(fam.modules.includes('src/i18n/areas/solar-r22a.ts'));
});

test('every rule row has a date, a source and `verified`; verified rows are exactly the MNRE rows read this round', () => {
  const verified: string[] = [];
  for (const [name, v] of Object.entries(rules).filter(([, x]) => Array.isArray(x))) {
    (v as readonly { from: string; to?: string; source?: string; verified?: boolean }[]).forEach((r, i, a) => {
      assert.match(r.from, /^\d{4}-\d{2}-\d{2}$/);
      if (r.to) assert.ok(r.to > r.from);
      assert.ok(r.source?.trim());
      assert.match(r.source ?? '', /\(SO\d+/, `${name}: the CA item`);
      if (r.verified) {
        assert.match(r.source ?? '', /Read \(R22\)/, 'a verified row names the text read');
        if (!verified.includes(name)) verified.push(name);
      } else {
        assert.equal(r.verified, false);
        assert.doesNotMatch(r.source ?? '', /Read \(R22\)/, `${name}: an unverified row does not claim a reading`);
      }
      if (i) assert.ok(r.from > a[i - 1].from, 'append-only, in date order');
    });
  }
  assert.deepEqual(verified.sort(), ['PMSG_CFA_RULES', 'PMSG_CMC_RULES', 'PMSG_ELIGIBILITY_RULES', 'PMSG_PROCESS_RULES', 'PMSG_SPECIAL_STATES'], 'PRD §2.4 R4–R9');
  for (const n of ['SOLAR_SPLIT_RULES', 'SOLAR_STANDALONE_HINTS', 'ALMM_CELL_RULES', 'DISCOM_FEE_RULES'] as const) assert.ok(rules[n].every((r) => !r.verified), `${n}: not read in a primary text`);
});

test('date lookup: 70:30 from 2019; goods 12 % from 1 Oct 2021, 5 % from 22 Sep 2025; no split before 2019; CFA ends with the scheme', () => {
  assert.equal(rules.soAt(rules.SOLAR_SPLIT_RULES, '2018-06-01')?.value.goods_pct, null);
  assert.equal(rules.soAt(rules.SOLAR_SPLIT_RULES, '2025-09-21')?.value.goods_rate, 12);
  assert.equal(rules.soAt(rules.SOLAR_SPLIT_RULES, '2025-09-22')?.value.goods_rate, 5);
  assert.equal(rules.soAt(rules.SOLAR_SPLIT_RULES, '2026-12-03')?.value.goods_pct, 70);
  assert.equal(rules.soAt(rules.PMSG_CFA_RULES, '2024-02-12'), null);
  assert.equal(rules.soAt(rules.PMSG_CFA_RULES, '2026-12-03')?.value.first2, 30000);
  assert.equal(rules.soAt(rules.PMSG_CFA_RULES, '2027-04-01'), null, 'past the scheme end, no CFA unless a new row is appended');
});

test('one record key `so`, spread into the record keys; no line key', () => {
  assert.deepEqual([...R22_RECORD_KEYS], ['so']);
  assert.ok((R9_RECORD_KEYS as readonly string[]).includes('so'));
  assert.ok(!/R22_LINE_KEYS/.test(src('store/invoice-defaults.ts')));
});
