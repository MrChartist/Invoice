#!/usr/bin/env node
/**
 * UX-L3 (tab rule: 5 + More): every old `?tab=` id of the pages that now use TabStrip still opens its tab. Against the
 * production build (dist/), in the Demo company: for each id the strip shows that tab selected (a primary tab, the
 * "More" tab shown in the strip, or GST's second row), the page renders without a page error or the crash screen, and
 * the strip never overflows the page. Phone (375 px) and desktop (1280 px).
 *
 *   npm run build && node tests/e2e/tab-links.mjs [--shots <dir>]
 */
import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DIST, loadPlaywright, serve } from '../../scripts/lib/harness.mjs';
import * as P from '../../src/pages/page-tabs.ts';
import { GST_TABS } from '../../src/lib/gst-tabs.ts';

if (!existsSync(join(DIST, 'index.html'))) {
  console.error('dist/ missing - run `npm run build` first');
  process.exit(2);
}
const si = process.argv.indexOf('--shots');
const SHOTS = si > 0 ? resolve(process.argv[si + 1]) : '';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const ONLY_SHOTS = SHOTS && process.argv.includes('--only-shots');

const ids = (list) => list.map((t) => (typeof t === 'string' ? t : t.id));
const TDS = ['overview', 'deductions', 'challans', 'returns', '27q', 'f16a', 'traces'];
const PAGES = [
  ['/books', ids(P.BOOKS_TABS)],
  ['/gst-reports', GST_TABS.map((t) => t.id)],
  ['/inventory', [...P.INVENTORY_TABS, ...ids(P.INVENTORY_PACK_TABS)]],
  ['/payroll', [...P.PAYROLL_TABS]],
  ['/receivables', ids(P.RECEIVABLES_TABS)],
  ['/reports', ids(P.REPORTS_TABS)],
  ['/time', ids(P.TIME_TABS)],
  ['/manufacturing', [...P.MFG_TABS, ...ids(P.MFG_PACK_TABS)]],
  ['/expenses', [...P.EXPENSES_TABS]],
  ['/recurring', ids(P.RECURRING_TABS)],
  ['/distribution', ids(P.DISTRIBUTION_TABS)],
  ['/reconcile', ids(P.RECONCILE_TABS)],
  ['/tds', TDS],
];
/**
 * Inventory lists these only when the data has them (batch / multi-godown / serial items, a short book); a link to one
 * the company does not use opens Stock summary, as before UX-L3.
 */
const DATA_GATED = { '/inventory': new Set(['batches', 'godowns', 'transfers', 'serials', 'expiry', 'shortbook']) };

/** Reconcile without any bank statement draws only its first step for these (Reconcile.tsx, before UX-L3 too). */
const NO_STATEMENT = new Set(['reconcile', 'brs', 'statements', 'import']);

const { chromium } = await loadPlaywright();
const srv = await serve();
const browser = await chromium.launch();
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.setDefaultTimeout(15000);
let errors = [];
page.on('pageerror', (e) => errors.push(String(e.message ?? e)));

await page.goto(srv.origin + '/');
await page.getByLabel('Full name').fill('Asha Traders');
await page.locator('#login-pin').fill('482916');
await page.locator('#login-confirm').fill('482916');
await page.getByRole('button', { name: /Create account/ }).click();
await page.waitForFunction(() => !!localStorage.getItem('mrchartist_inv_auth'), null, { timeout: 15000 });
await page.locator('[data-wizard-demo]').first().click();
await page.waitForFunction(() => /\bDemo\b/.test(document.body.innerText), null, { timeout: 30000 });
await page.waitForTimeout(1500);
await page.evaluate(() => { localStorage.setItem('mrchartist_tips_off', '1'); localStorage.setItem('theme', 'light'); });

const fails = [];
const fallbacks = [];
let n = 0;
for (const [w, h] of [[1280, 900], [375, 812]]) {
  await page.setViewportSize({ width: w, height: h });
  for (const [route, list] of PAGES) {
    for (const id of ONLY_SHOTS ? [] : list) {
      errors = [];
      await page.goto(`${srv.origin}${route}?tab=${encodeURIComponent(id)}`);
      const strip = page.locator('main [data-tabstrip]').first();
      try {
        await strip.waitFor({ timeout: 15000 });
        await page.locator(`main [data-tabstrip] [role="tab"][aria-selected="true"]`).first().waitFor({ timeout: 15000 });
      } catch {
        // Bank with no statement yet shows its "import a statement" first step instead of the tabs (as before UX-L3).
        if (route === '/reconcile' && NO_STATEMENT.has(id)) fallbacks.push(`${w} ${route}?tab=${id}: first-step screen (no statement)`);
        else fails.push(`${w} ${route}?tab=${id}: no tab strip / selected tab`);
        continue;
      }
      await page.waitForTimeout(250);
      const r = await page.evaluate((want) => {
        const sel = [...document.querySelectorAll('main [data-tabstrip] [role="tab"][aria-selected="true"]')].map((b) => b.getAttribute('data-slot'));
        const strip = document.querySelector('main [data-tabstrip]');
        const crash = !!document.querySelector('main [role="alert"] button') && /reload/i.test(document.querySelector('main [role="alert"]')?.textContent ?? '');
        return {
          ok: sel.includes(want),
          sel,
          overflow: strip ? strip.scrollWidth > strip.clientWidth + 1 : false,
          hscroll: document.documentElement.scrollWidth > innerWidth + 1,
          crash,
          text: (document.querySelector('main')?.innerText ?? '').length,
        };
      }, id);
      n++;
      const where = `${w} ${route}?tab=${id}`;
      if (!r.ok) (DATA_GATED[route]?.has(id) && r.sel.includes('summary') ? fallbacks : fails).push(`${where}: selected ${r.sel.join(',')}`);
      if (r.crash) fails.push(`${where}: crash screen`);
      if (r.overflow) fails.push(`${where}: the strip overflows`);
      if (r.text < 40) fails.push(`${where}: nearly empty page`);
      if (errors.length) fails.push(`${where}: page error ${errors[0]}`);
    }
    if (SHOTS) {
      await page.goto(`${srv.origin}${route}`);
      await page.locator('main [data-tabstrip]').first().waitFor().catch(() => console.log(`no strip on ${route} (${page.url()})`));
      await page.waitForTimeout(1200);
      await page.locator('main [data-tabstrip]').first().evaluate((e) => e.scrollIntoView({ block: 'center' })).catch(() => {});
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(SHOTS, `${route.slice(1)}-${w}x${h}.png`) });
      const more = page.locator('main [data-tab-more] button').first();
      if (await more.count()) {
        await more.click();
        await page.waitForTimeout(500);
        await page.screenshot({ path: join(SHOTS, `${route.slice(1)}-${w}x${h}-more.png`) });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(300);
        if (await page.locator('[role="menu"]').count()) fails.push(`${w} ${route}: Escape left the More menu open`);
      }
    }
  }
}
await browser.close();
await srv.close();
console.log(`tab links: ${n} opened, ${fails.length} failed, ${fallbacks.length} data-gated fallbacks`);
if (fallbacks.length) console.log('fallbacks (pre-existing, data-gated):\n  ' + fallbacks.join('\n  '));
if (fails.length) {
  console.error('FAIL:\n  ' + fails.join('\n  '));
  process.exit(1);
}
