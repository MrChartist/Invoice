#!/usr/bin/env node
/**
 * Everyday end-to-end flows of a new small-business owner, walked in the built app (LOOP §6 batch 3, lane `flows`).
 * Build-independent: serves whatever is in dist/ (or DIST_DIR / --dist) under the real headers; run a build first.
 *
 *   node scripts/flow-walk.mjs [--out <dir>] [--only kirana,freelancer,...] [--dist <dir>]
 *
 * Each walk signs up a fresh local account in its own browser context and goes through the setup wizard the way a
 * new user does (no reload after Finish), then:
 *   freelancer (375 + 1280)  wizard → first invoice → send sheet → Share PDF → Record payment → To collect shows it paid
 *   kirana (375)             wizard → empty counter points to "Add your first item" → item → POS bill, hold, recall, save
 *   restaurant (375)         wizard → Tables → open table 1 → empty menu points to "Add items" → item → order line
 *   gst (1280)               quote → invoice, proforma → invoice, credit note (To collect nets it), purchase bill with
 *                            ITC (Purchases shows the ITC), recurring draft → issue, customer statement
 *   backup (1280)            backup → restore into a fresh profile, then switch to a second company and back
 *   hindi (375)              Hindi wizard → first invoice saves with the business on it
 *   phone (375)              bottom bar, More sheet (search, Escape) and "+" sheet for kirana / freelancer / restaurant
 * Screenshots go to --out (one per walk end, plus each failure). Exit 1 on any failed check or page error.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { DIST, isFontNoise, loadPlaywright, serve } from './lib/harness.mjs';

const argv = process.argv.slice(2);
const arg = (n) => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : undefined; };
const OUT = arg('--out') ? resolve(arg('--out')) : '';
if (OUT) mkdirSync(OUT, { recursive: true });
const ONLY = (arg('--only') ?? '').split(',').filter(Boolean);

const { chromium } = await loadPlaywright();
const srv = await serve({ dist: arg('--dist') ? resolve(arg('--dist')) : DIST });
const browser = await chromium.launch();
const failures = [];
const check = (ok, msg) => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures.push(msg);
};
const GSTIN = '27AAPFU0939F1ZV';
let current = null; // the walk's newest profile, shot and closed when a walk throws
const VENDOR_GSTIN = '27AABCU9603R1ZN';

/** A fresh browser profile: sign up, and the page lands on the setup wizard. */
async function fresh(name, w, h = w < 500 ? 812 : 900) {
  const context = await browser.newContext({ serviceWorkers: 'block', acceptDownloads: true, viewport: { width: w, height: h } });
  const page = await context.newPage();
  page.setDefaultTimeout(Number(process.env.E2E_TIMEOUT) || 10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e.message ?? e)));
  page.on('console', (m) => { if (m.type() === 'error' && !isFontNoise({ text: m.text() })) errors.push(m.text()); });
  await page.goto(srv.origin + '/');
  await page.getByLabel('Full name').fill('Asha');
  await page.locator('#login-pin').fill('482916');
  await page.locator('#login-confirm').fill('482916');
  await page.getByRole('button', { name: /Create account/ }).click();
  await page.waitForFunction(() => !!localStorage.getItem('mrchartist_inv_auth'), null, { timeout: 15000 });
  await page.locator('[data-wizard-group]').first().waitFor({ timeout: 15000 });
  await page.evaluate(() => localStorage.setItem('mrchartist_tips_off', '1'));
  current = { context, page, errors, name, w };
  return current;
}

/** Walk the setup wizard: group card, then the cards matching `picks`, then fill and Next through to Finish. */
async function wizard(page, { group, picks = [], business = 'Asha Studio', gstin }) {
  await page.locator(`[data-wizard-group="${group}"]`).click();
  for (const p of picks) await page.locator('[role=dialog] button', { hasText: p }).first().click();
  for (let i = 0; i < 12; i++) {
    const d = page.locator('[role=dialog]').last();
    await page.waitForTimeout(250);
    if (!(await d.count())) return;
    const t = await d.innerText();
    const nm = d.getByLabel('Name on invoices *');
    if ((await nm.count()) && !(await nm.inputValue())) await nm.fill(business);
    if (/GST registration/.test(t)) {
      if (gstin) {
        await d.getByRole('radio', { name: 'I have a GSTIN' }).click();
        await d.getByLabel('GSTIN', { exact: true }).fill(gstin);
      } else {
        await d.getByRole('radio', { name: /Not registered/ }).click();
        await d.getByLabel(/State of business/).selectOption('27');
      }
    }
    if (/How customers pay you/.test(t)) await d.getByLabel('UPI ID').fill('asha@okhdfcbank');
    const fin = d.getByRole('button', { name: /Finish/ });
    if (await fin.count()) {
      await fin.click();
      await d.waitFor({ state: 'detached' }).catch(() => {});
      await page.waitForTimeout(800);
      return;
    }
    await d.getByRole('button', { name: /^Next/ }).click();
  }
  throw new Error('the wizard did not finish');
}

async function shot(s, label) {
  if (OUT) await s.page.screenshot({ path: join(OUT, `${s.name}-${s.w}-${label}.png`) }).catch(() => {});
}
const mainText = async (page) => (await page.locator('main').innerText()).replace(/\s+/g, ' ');

/** In-app navigation (no reload): the sidebar on a wide screen, else a client-side history push. */
async function go(page, path) {
  await page.evaluate((p) => { window.history.pushState({}, '', p); window.dispatchEvent(new PopStateEvent('popstate')); }, path);
  await page.waitForTimeout(700);
}

async function closeSheet(page) {
  const sheet = page.locator('[data-send-sheet]');
  if (await sheet.count()) {
    await page.keyboard.press('Escape');
    await sheet.waitFor({ state: 'detached' });
  }
}

/** The phone backup nudge must not sit on the editor's save bar (loop10 flows). */
async function saveBarClear(page, label) {
  const r = await page.evaluate(() => {
    const save = document.querySelector('[data-save-main]');
    const nudge = [...document.querySelectorAll('[role="region"]')].find((e) => getComputedStyle(e.parentElement).position === 'fixed');
    if (!save || !nudge) return null;
    const a = save.getBoundingClientRect();
    const b = nudge.getBoundingClientRect();
    return { overlap: a.bottom > b.top && a.top < b.bottom && a.right > b.left && a.left < b.right };
  });
  if (r) check(!r.overlap, `${label}: the backup nudge does not cover the Save button`);
}

async function firstInvoice(s, { client, item, rate }) {
  const { page } = s;
  // The wizard opens the editor for a service business; no reload in between (the store's first draft predates it).
  if (!/\/invoice/.test(page.url())) await go(page, '/invoice');
  await page.getByLabel('Customer name').fill(client);
  await page.getByLabel('Item 1 name').fill(item);
  await page.getByLabel('Item 1 rate').fill(String(rate));
  check(await page.getByText('Add your business details first').count() === 0, `${s.name} ${s.w}: the editor shows the business the wizard saved`);
  await page.getByRole('button', { name: /^Save/ }).first().click();
  const sheet = page.locator('[data-send-sheet]');
  const saved = await sheet.waitFor({ timeout: 8000 }).then(() => true, () => false);
  if (!saved) await shot(s, 'save-refused');
  check(saved, `${s.name} ${s.w}: the first invoice after the wizard saves (${saved ? '' : await page.locator('[role=status], [role=alert]').allInnerTexts().catch(() => '')})`);
  return sheet;
}

const walks = {
  async freelancer(w) {
    const s = await fresh('freelancer', w);
    const { page } = s;
    await wizard(page, { group: 'services', picks: [/Services \/ freelancer/, /Professional services/], business: 'Asha Studio' });
    check(/\/invoice/.test(page.url()), `freelancer ${w}: the wizard opens the editor (${new URL(page.url()).pathname})`);
    const sheet = await firstInvoice(s, { client: 'Ravi Media', item: 'Logo design', rate: 5000 });
    const head = await sheet.innerText();
    check(/INV\/FY\d\d-\d\d\/0001 saved/.test(head) && /5,000\.00/.test(head), `freelancer ${w}: sheet names the number and ₹5,000 (no GST, unregistered)`);
    const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), sheet.getByRole('button', { name: 'Share PDF' }).click()]);
    check(/\.pdf$/.test(pdf.suggestedFilename()), `freelancer ${w}: Share PDF without a share sheet downloads the PDF (${pdf.suggestedFilename()})`);
    // Without a share sheet the PDF is made in the preview, which stays open: close it, then take the money.
    const preview = page.getByRole('dialog', { name: 'Document preview' });
    if (await preview.count()) {
      // P2 sweep: the preview is in the dialog stack, so floating banners (the phone backup nudge) stay under it.
      check(await page.evaluate(() => document.documentElement.hasAttribute('data-modal')), `freelancer ${w}: the open preview sets html[data-modal]`);
      await page.keyboard.press('Escape');
      await preview.waitFor({ state: 'detached' });
    }
    await closeSheet(page);
    if (w < 500) await saveBarClear(page, `freelancer ${w}`);
    await go(page, '/transactions');
    await page.getByRole('button', { name: /^Record payment for INV/ }).first().click();
    const pay = page.getByRole('dialog', { name: 'Record payment' });
    await pay.waitFor();
    check((await pay.getByLabel('Amount').inputValue()) === '5000', `freelancer ${w}: Record payment offers the full balance`);
    await pay.getByRole('button', { name: 'Record payment' }).click();
    await pay.getByText('Paid in full').waitFor();
    await page.keyboard.press('Escape');
    await pay.waitFor({ state: 'detached' }).catch(() => {});
    await go(page, '/receivables');
    await page.locator('main').getByText('Net outstanding').waitFor();
    const rec = await mainText(page);
    check(/Net outstanding ₹0\.00/.test(rec) && /0 open bills/.test(rec), `freelancer ${w}: To collect shows nothing owed after the payment`);
    await go(page, '/transactions');
    const row = page.locator('main tr, main li').filter({ hasText: 'Ravi Media' }).first();
    await row.waitFor();
    check(/Paid/.test(await row.innerText()), `freelancer ${w}: Invoices list marks it Paid`);
    await shot(s, 'end');
    return s;
  },

  async kirana() {
    const s = await fresh('kirana', 375);
    const { page } = s;
    await wizard(page, { group: 'shop', picks: [/Kirana/, /Grocery/], business: 'Asha Kirana' });
    check(/\/pos/.test(page.url()), `kirana: the wizard opens the counter (${new URL(page.url()).pathname})`);
    const add = page.locator('[data-pos-add-items]');
    check(await add.count() === 1, 'kirana: the empty counter points to "Add your first item"');
    if (await add.count()) await add.click();
    else await go(page, '/inventory?new=1');
    const form = page.getByRole('dialog', { name: 'Add stock item' });
    const opened = await form.waitFor({ timeout: 5000 }).then(() => true, () => false);
    check(opened, 'kirana: /inventory?new=1 opens the new-item form');
    if (!opened) await page.getByRole('button', { name: /Add first item|Add item/ }).first().click();
    await form.getByLabel('Item name *').fill('Sugar 1kg');
    await form.getByLabel('Sale rate').fill('50');
    await form.getByLabel('Opening qty').fill('100');
    await form.getByRole('button', { name: 'Add item' }).click();
    await form.waitFor({ state: 'detached' });
    await go(page, '/pos');
    const scan = page.locator('#pos-scan');
    await scan.fill('sug');
    await page.getByRole('option', { name: /Sugar 1kg/ }).first().waitFor();
    await scan.press('Enter');
    await page.waitForFunction(() => /50\.00/.test(document.querySelector('[data-pos-total]')?.textContent ?? ''));
    await page.getByRole('button', { name: /Hold & new/ }).click();
    await page.waitForFunction(() => /0\.00/.test(document.querySelector('[data-pos-total]')?.textContent ?? ''));
    await page.getByRole('button', { name: /On hold/ }).click();
    await page.getByRole('dialog', { name: 'Bills on hold' }).getByRole('button', { name: 'Recall' }).first().click();
    await page.waitForFunction(() => /50\.00/.test(document.querySelector('[data-pos-total]')?.textContent ?? ''));
    check(true, 'kirana: hold, then recall brings the ₹50 bill back');
    await page.locator('#pos-Cash').fill('50');
    await page.getByRole('button', { name: /Save bill/ }).click();
    await page.getByText(/INV\/FY\d\d-\d\d\/\d{4} saved/).first().waitFor();
    await go(page, '/transactions');
    const row = page.locator('main tr, main li').filter({ hasText: 'Walk-in' }).first();
    await row.waitFor();
    check(/Paid/.test(await row.innerText()), 'kirana: the counter bill is a paid invoice');
    await shot(s, 'end');
    return s;
  },

  async restaurant() {
    const s = await fresh('restaurant', 375);
    const { page } = s;
    await wizard(page, { group: 'food', picks: [/Restaurant/], business: 'Asha Dhaba', gstin: GSTIN });
    check(/\/tables/.test(page.url()), `restaurant: the wizard opens Tables (${new URL(page.url()).pathname})`);
    await page.locator('main button[aria-label^="Table 1:"]').first().click();
    await page.getByRole('button', { name: 'Open order' }).click();
    const add = page.locator('[data-order-add-items]');
    await add.waitFor({ timeout: 5000 }).catch(() => {});
    check(await add.count() === 1, 'restaurant: an order with no menu points to "Add items"');
    if (await add.count()) await add.click();
    else await go(page, '/inventory?new=1');
    const form = page.getByRole('dialog', { name: 'Add stock item' });
    await form.waitFor();
    await form.getByLabel('Item name *').fill('Dal fry');
    await form.getByLabel('Sale rate').fill('180');
    await form.getByRole('button', { name: 'Add item' }).click();
    await form.waitFor({ state: 'detached' });
    await go(page, '/tables');
    await page.locator('main button[aria-label^="Table 1:"]').first().click();
    const q = page.locator('#order-search');
    await q.fill('dal');
    await page.getByRole('option', { name: /Dal fry/ }).first().waitFor();
    await q.press('Enter');
    await page.locator('[data-order-line="Dal fry"]').waitFor();
    check(true, 'restaurant: the new dish goes on the table order');
    // P2 sweep: the Tables header fits a 375 px phone (no sideways scroll).
    await go(page, '/tables');
    await page.locator('[data-page-head]').first().waitFor();
    const over = await page.evaluate(() => [...document.querySelectorAll('[data-page-head], [data-page-head] *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible').map((e) => e.className || e.tagName)
      .concat(document.documentElement.scrollWidth > innerWidth + 1 ? ['page'] : []));
    check(!over.length, `restaurant: the Tables header does not scroll sideways at 375 px (${over.join(', ')})`);
    await shot(s, 'end');
    return s;
  },

  async gst() {
    const s = await fresh('gst', 1280);
    const { page } = s;
    await wizard(page, { group: 'trade', picks: [/Wholesale/], business: 'Asha Traders', gstin: GSTIN });
    // Quote → invoice.
    await go(page, '/invoice?type=QUOTATION');
    await page.getByLabel('Customer name').fill('Kiran Exports');
    await page.getByLabel('Item 1 name').fill('Rice bag');
    await page.getByLabel('Item 1 quantity').fill('10');
    await page.getByLabel('Item 1 rate').fill('1000');
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.locator('[data-send-sheet]').waitFor();
    await closeSheet(page);
    const convert = async (target) => {
      await page.getByRole('button', { name: /^Convert/ }).first().click();
      await page.getByRole('menuitem', { name: target }).first().click();
      await page.waitForURL(/\/invoice\/[^?]+/);
      await page.waitForTimeout(500);
      await page.getByRole('button', { name: /^Save/ }).first().click();
      const sheet = page.locator('[data-send-sheet]');
      await sheet.waitFor();
      const t = await sheet.innerText();
      await closeSheet(page);
      return t;
    };
    const inv1 = await convert(/Convert to Tax Invoice/);
    check(/INV\/FY\d\d-\d\d\/0001 saved/.test(inv1) && /11,800\.00/.test(inv1), 'gst: quote → tax invoice INV/…/0001 for ₹11,800');
    // Proforma → invoice.
    await go(page, '/invoice?type=PROFORMA');
    await page.getByLabel('Customer name').fill('Mehta Stores');
    await page.getByLabel('Item 1 name').fill('Wheat bag');
    await page.getByLabel('Item 1 quantity').fill('5');
    await page.getByLabel('Item 1 rate').fill('1000');
    await page.getByRole('button', { name: /^Save/ }).first().click();
    await page.locator('[data-send-sheet]').waitFor();
    await closeSheet(page);
    const inv2 = await convert(/Convert to Tax Invoice/);
    check(/INV\/FY\d\d-\d\d\/0002 saved/.test(inv2) && /5,900\.00/.test(inv2), 'gst: proforma → tax invoice INV/…/0002 for ₹5,900');
    // P2 sweep: the converted proforma reads "Converted" in the list, like a quotation.
    const inv2Url = new URL(page.url()).pathname;
    await go(page, '/transactions?type=PROFORMA');
    const pfRow = page.locator('main tr').filter({ hasText: 'Mehta Stores' }).first();
    await pfRow.waitFor();
    check(/Converted/.test(await pfRow.innerText()), `gst: the converted proforma reads Converted (${(await pfRow.innerText()).replace(/\s+/g, ' ')})`);
    await go(page, inv2Url);
    await page.getByRole('button', { name: /^Convert/ }).first().waitFor();
    // Credit note on the second invoice: 2 of 5 bags back.
    await page.getByRole('button', { name: /^Convert/ }).first().click();
    await page.getByRole('menuitem', { name: 'Create credit note' }).click();
    const cn = page.getByRole('dialog', { name: 'Create credit note' });
    await cn.getByLabel('Quantity to credit for Wheat bag').fill('2');
    await cn.getByRole('button', { name: 'Create credit note' }).click();
    await cn.waitFor({ state: 'detached' });
    await go(page, '/receivables');
    await page.locator('main').getByText('Net outstanding').waitFor();
    const rec = await mainText(page);
    check(/Net outstanding ₹15,340\.00/.test(rec), `gst: To collect nets the ₹2,360 credit note (11,800 + 5,900 − 2,360 = ₹15,340) (${rec.match(/Net outstanding ₹[\d,.]+/)?.[0]})`);
    // Purchase bill with ITC.
    await go(page, '/expenses');
    await page.getByRole('button', { name: 'Add bill' }).first().click();
    const bill = page.getByRole('dialog', { name: 'Add purchase bill' });
    await bill.getByRole('button', { name: 'New supplier' }).click();
    await bill.getByLabel('Supplier name').fill('Shree Suppliers');
    await bill.getByLabel('GSTIN (optional)').fill(VENDOR_GSTIN);
    await bill.getByRole('button', { name: 'Save supplier' }).click();
    await bill.getByLabel('Bill number').fill('SS-101');
    await bill.getByLabel('Line 1 item').fill('Rice bag');
    await bill.getByLabel('Line 1 quantity').fill('20');
    await bill.getByLabel('Line 1 rate').fill('800');
    await bill.getByLabel('Line 1 GST rate').selectOption('5');
    check(await bill.getByLabel('Claim input tax credit on this bill').isChecked(), 'gst: a registered supplier bill claims ITC by default');
    await bill.getByRole('button', { name: 'Save bill' }).click();
    await bill.waitFor({ state: 'detached' });
    const exp = await mainText(page);
    check(/GST you can claim \(ITC\) ₹800\.00/.test(exp) && /To pay ₹16,800\.00/.test(exp), 'gst: Purchases shows ₹800 ITC and ₹16,800 payable');
    await go(page, '/gst-reports');
    await page.getByRole('heading', { name: 'GST reports' }).first().waitFor();
    check(true, 'gst: the GST page opens after a bill');
    // Recurring draft → issue.
    await go(page, '/recurring');
    await page.getByRole('button', { name: 'New schedule' }).first().click();
    const rd = page.getByRole('dialog', { name: 'New recurring invoice' });
    await rd.getByLabel('Customer').selectOption({ label: 'Kiran Exports' });
    await rd.getByLabel('Item 1 name').fill('Monthly supply {month}');
    await rd.getByLabel('Item 1 rate').fill('2000');
    await rd.getByText('Create a Draft to review').click();
    await rd.getByRole('button', { name: 'Create schedule' }).click();
    await rd.waitFor({ state: 'detached' });
    await go(page, '/transactions');
    const draft = page.locator('main tr').filter({ hasText: 'Draft' }).filter({ hasText: 'Kiran Exports' }).first();
    await draft.waitFor();
    await draft.getByRole('button', { name: /^Actions:/ }).first().click(); // UX-C R7: Edit is in the row menu
    await page.getByRole('menuitem', { name: 'Edit' }).click();
    await page.waitForURL(/\/invoice\//);
    await page.getByRole('button', { name: /^Save/ }).first().click();
    const sheet = page.locator('[data-send-sheet]');
    await sheet.waitFor();
    check(/INV\/FY\d\d-\d\d\/0003 saved/.test(await sheet.innerText()), 'gst: the recurring draft is numbered on issue (INV/…/0003)');
    await closeSheet(page);
    // Customer statement.
    await go(page, '/receivables?tab=statements');
    await page.locator('main').getByText(/Ledger for/).first().waitFor();
    check(/Closing/.test(await mainText(page)), 'gst: the statement shows a closing balance');
    await shot(s, 'end');
    return s;
  },

  async backup() {
    const s = await fresh('backup', 1280);
    const { page } = s;
    await wizard(page, { group: 'services', picks: [/Services \/ freelancer/, /Professional services/], business: 'Asha Consult' });
    await firstInvoice(s, { client: 'Ravi Media', item: 'Retainer', rate: 20000 });
    await closeSheet(page);
    await go(page, '/settings?tab=data');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Download backup/ }).click()]);
    const file = await dl.path();
    const t = await fresh('restore', 1280);
    await t.page.getByRole('button', { name: /Skip for now/ }).first().click();
    await go(t.page, '/settings?tab=data');
    const [chooser] = await Promise.all([t.page.waitForEvent('filechooser'), t.page.getByRole('button', { name: /^Restore from file/ }).click()]);
    await chooser.setFiles(file);
    const ask = t.page.getByRole('dialog', { name: 'Restore this backup?' });
    await ask.waitFor();
    check(/1 invoice\(s\) and 1 customer\(s\)/.test(await ask.innerText()), 'backup: the restore dialog counts what the file holds');
    await Promise.all([t.page.waitForEvent('load', { timeout: 20000 }).catch(() => {}), ask.getByRole('button', { name: 'Restore', exact: true }).click()]);
    await t.page.waitForTimeout(1500);
    await go(t.page, '/transactions');
    await t.page.locator('main').getByText('Ravi Media').first().waitFor();
    check(true, 'backup: the fresh profile shows the restored invoice');
    t.errors.length && check(false, `restore: page errors ${t.errors.join(' | ')}`);
    await t.context.close();
    // Second company: add, switch, it is empty, switch back.
    await page.getByLabel('New company').fill('Asha Second');
    await page.getByRole('button', { name: 'Add company' }).click();
    await Promise.all([page.waitForEvent('load'), page.getByRole('listitem').filter({ hasText: 'Asha Second' }).getByRole('button', { name: 'Switch' }).click()]);
    await page.locator('#company-switch').waitFor({ timeout: 15000 });
    await go(page, '/transactions');
    await page.waitForTimeout(500);
    check(await page.locator('main').getByText('Ravi Media').count() === 0, 'backup: the second company starts empty');
    await Promise.all([page.waitForEvent('load'), page.locator('#company-switch').selectOption('default')]);
    await go(page, '/transactions');
    await page.locator('main').getByText('Ravi Media').first().waitFor();
    check(true, 'backup: switching back shows the first company again');
    await shot(s, 'end');
    return s;
  },

  async hindi() {
    const s = await fresh('hindi', 375);
    const { page } = s;
    await page.locator('[role=dialog]').last().getByLabel('Language / भाषा').selectOption('hi');
    await page.locator('[data-wizard-group="services"]').click();
    await page.locator('[role=dialog] button[aria-checked]').first().click();
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(300);
      const d = page.locator('[role=dialog]').last();
      if (!(await d.count())) break;
      const t = await d.innerText();
      if (/चरण 3/.test(t)) await d.getByLabel('इनवॉइस पर नाम *').fill('आशा कंसल्ट');
      if (/चरण 4/.test(t)) {
        await d.getByRole('radio').nth(1).click();
        await d.locator('select').first().selectOption('27');
      }
      const done = d.getByRole('button', { name: 'पूरा करें' });
      if (await done.count()) { await done.click(); break; }
      await d.getByRole('button', { name: 'आगे' }).click();
    }
    await page.waitForURL(/\/invoice/);
    await page.getByLabel('ग्राहक का नाम').waitFor();
    check(await page.getByText('पहले अपने व्यवसाय का विवरण जोड़ें').count() === 0, 'hindi: the editor shows the business the Hindi wizard saved');
    await page.getByLabel('ग्राहक का नाम').fill('रवि मीडिया');
    await page.getByLabel('आइटम 1 का नाम').fill('डिज़ाइन');
    await page.getByLabel('आइटम 1 की दर').fill('3000');
    await page.locator('[data-save-main]').click();
    const sheet = page.locator('[data-send-sheet]');
    check(await sheet.waitFor({ timeout: 8000 }).then(() => true, () => false), 'hindi: the first invoice saves');
    await shot(s, 'end');
    return s;
  },

  async phone() {
    const kinds = { kirana: ['shop', [/Kirana/, /Grocery/], 'Counter (POS)'], freelancer: ['services', [/Services \/ freelancer/, /Professional services/], 'Invoices'], restaurant: ['food', [/Restaurant/], 'Counter (POS)'] };
    let last;
    for (const [kind, [group, picks, second]] of Object.entries(kinds)) {
      const s = await fresh(`phone-${kind}`, 375);
      const { page } = s;
      await wizard(page, { group, picks, business: 'Asha Co' });
      await go(page, '/');
      const bar = page.getByRole('navigation', { name: 'Quick navigation' });
      const labels = (await bar.innerText()).split('\n').map((x) => x.trim()).filter(Boolean);
      check(labels.join('|') === `Home|${second}|New|To collect|More`, `phone ${kind}: bottom bar Home · ${second} · + · To collect · More (${labels.join(' · ')})`);
      await bar.getByRole('button', { name: 'More' }).click();
      const more = page.getByRole('dialog').last();
      await more.getByRole('link', { name: 'Settings' }).waitFor();
      await more.getByRole('searchbox').first().fill('collect');
      check(await more.getByRole('link', { name: 'To collect' }).count() > 0, `phone ${kind}: More sheet search finds To collect`);
      await page.keyboard.press('Escape');
      await more.waitFor({ state: 'detached' });
      await bar.getByRole('button', { name: 'New' }).click();
      const create = page.getByRole('dialog', { name: 'Create new' });
      await create.getByRole('link', { name: 'Sale invoice' }).click();
      await page.waitForURL(/\/invoice/);
      await page.getByLabel('Customer name').waitFor();
      check(await page.getByText('Add your business details first').count() === 0, `phone ${kind}: "+" → Sale invoice opens with the business filled in`);
      if (kind === 'freelancer') {
        // P2 sweep: a long document name does not cut the phone Save label ("Save deliv…").
        await go(page, '/invoice?type=DELIVERY_CHALLAN');
        await page.getByLabel('Customer name').waitFor();
        const cut = await page.evaluate(() => [...document.querySelectorAll('[data-save-main] .trunc')].filter((e) => e.getClientRects().length).map((e) => [e.textContent, e.scrollWidth > e.clientWidth + 1]));
        check(cut.length > 0 && cut.every(([, c]) => !c), `phone ${kind}: the Save label of a delivery challan is not cut (${JSON.stringify(cut)})`);
        // Dashboard tile word follows the menu.
        await go(page, '/');
        check(await page.locator('main').getByText('Receivables', { exact: true }).count() === 0, `phone ${kind}: the Dashboard says To collect, not Receivables`);
        // Recurring with no customers offers "Add customer".
        await go(page, '/recurring');
        await page.getByRole('button', { name: 'New schedule' }).first().click();
        const rd = page.getByRole('dialog', { name: 'New recurring invoice' });
        await rd.waitFor();
        check(await rd.locator('[data-rec-add-client]').count() === 1, `phone ${kind}: Recurring with no customers offers Add customer`);
        await page.keyboard.press('Escape');
        await rd.waitFor({ state: 'detached' });
      }
      await s.context.close();
      if (s.errors.length) check(false, `phone ${kind}: page errors ${s.errors.join(' | ')}`);
      last = null;
    }
    return last;
  },
};

const plan = [['freelancer', 375], ['freelancer', 1280], ['kirana'], ['restaurant'], ['gst'], ['backup'], ['hindi'], ['phone']]
  .filter(([n]) => !ONLY.length || ONLY.includes(n));
try {
  for (const [name, w] of plan) {
    let s;
    try {
      s = await walks[name](w);
    } catch (err) {
      check(false, `${name}${w ? ` ${w}` : ''}: ${String(err?.message ?? err).split('\n')[0]}`);
      if (current) {
        console.log(`      url: ${current.page.url()}`);
        await shot(current, 'failed');
        await current.context.close().catch(() => {});
      }
    }
    current = null;
    if (s) {
      if (s.errors.length) check(false, `${name}: page errors ${s.errors.join(' | ')}`);
      await s.context.close();
    }
  }
} finally {
  await browser.close();
  await srv.close();
}
console.log(failures.length ? `\n${failures.length} flow check(s) failed` : '\nAll flow checks passed');
process.exit(failures.length ? 1 : 0);
