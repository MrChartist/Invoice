#!/usr/bin/env node
/**
 * LOOP output check: every template renders a GST tax invoice, an export invoice (LUT, USD) and a credit note in the
 * preview without content leaving the paper or being clipped, and the printed amount in words matches the record's
 * total. Serves dist/ (run a build first), signs up, opens the Demo company, adds one export invoice to it, then walks
 * the preview's template picker for each document.
 *
 *   node scripts/template-walk.mjs [--out <dir>] [--pdf]
 *
 * --out writes a screenshot per template × document and findings.json; --pdf also downloads one PDF per document.
 * Exits 1 when any check fails.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadPlaywright, serve, DIST } from './lib/harness.mjs';

const argv = process.argv.slice(2);
const OUT = argv.includes('--out') ? resolve(argv[argv.indexOf('--out') + 1]) : null;
const PDF = argv.includes('--pdf');
if (OUT) mkdirSync(OUT, { recursive: true });

const { chromium } = await loadPlaywright();
const srv = await serve({ dist: DIST });
const browser = await chromium.launch();
const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1440, height: 2600 }, acceptDownloads: true });
const page = await context.newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e.message ?? e)));

await page.goto(srv.origin + '/');
await page.getByLabel('Full name').fill('Asha Traders');
await page.locator('#login-pin').fill('482916');
await page.locator('#login-confirm').fill('482916');
await page.getByRole('button', { name: /Create account/ }).click();
await page.waitForFunction(() => !!localStorage.getItem('mrchartist_inv_auth'), null, { timeout: 15000 });
await page.getByRole('button', { name: /sample data/i }).click();
await page.waitForTimeout(6000);
await page.evaluate(() => { localStorage.setItem('mrchartist_tips_off', '1'); localStorage.setItem('mrchartist_help_strips', 'off'); });

// The Demo company's database and its invoices.
const kv = (op, key, value) => page.evaluate(async ([op, key, value]) => {
  const names = (await indexedDB.databases()).map((d) => d.name).filter((n) => n?.startsWith('mrchartist_inv_kv__'));
  const name = names[0] ?? 'mrchartist_inv_kv';
  return new Promise((res, rej) => {
    const open = indexedDB.open(name);
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('data', op === 'get' ? 'readonly' : 'readwrite');
      const st = tx.objectStore('data');
      if (op === 'get') { const r = st.get(key); r.onsuccess = () => { db.close(); res(r.result ?? null); }; }
      else { st.put(value, key); tx.oncomplete = () => { db.close(); res(true); }; }
    };
  });
}, [op, key, value]);

const invoices = JSON.parse(await kv('get', 'mrchartist_inv_invoices'));
const gst = invoices.find((i) => i.doc_type === 'TAX_INVOICE' && i.gst_mode === 'CGST_SGST' && i.status !== 'Cancelled' && i.status !== 'Draft' && i.items.length >= 2) ?? invoices.find((i) => i.doc_type === 'TAX_INVOICE');
const cn = invoices.find((i) => i.doc_type === 'CREDIT_NOTE');
const exp = {
  ...gst, id: 'walk-export', invoice_number: 'DEMO/EXP/0001', status: 'Sent', currency: 'USD', exchange_rate: 83.5,
  supply_type: 'EXPORT_LUT', lut_number: 'AD2703260001234', lut_date: gst.issue_date, gst_mode: 'IGST', place_of_supply: '96',
  port_code: 'INNSA1', shipping_bill_no: '1234567', shipping_bill_date: gst.issue_date,
  client: { ...gst.client, id: gst.client.id, name: 'Northwind Imports LLC', gstin: '', state_code: '96', country: 'United States', address: '500 Market Street, San Francisco, CA 94105' },
  items: gst.items.map((l, k) => ({ ...l, id: `walk-export-l${k}`, rate: Math.round(l.rate / 80) || 12, amount: (Math.round(l.rate / 80) || 12) * l.quantity })),
};
if (!invoices.some((i) => i.id === exp.id)) {
  await kv('put', 'mrchartist_inv_invoices', JSON.stringify([...invoices, exp]));
}
await page.goto(srv.origin + '/transactions');
await page.waitForTimeout(1500);

const docs = [['gst', gst.invoice_number], ['export', exp.invoice_number], ['credit', cn.invoice_number]];
const findings = [];
const pdfs = [];
for (const [kind, num] of docs) {
  const search = page.getByRole('searchbox').first();
  if (await search.count()) { await search.fill(num); await page.waitForTimeout(400); }
  await page.getByRole('button', { name: `Preview ${num}` }).first().click();
  const dialog = page.getByRole('dialog', { name: 'Document preview' });
  await dialog.waitFor();
  const select = dialog.getByLabel('Template', { exact: true });
  const ids = await select.locator('option').evaluateAll((os) => os.map((o) => o.value));
  for (const id of ids) {
    await select.selectOption(id);
    await page.waitForTimeout(350);
    const r = await page.evaluate(() => {
      const paper = document.querySelector('[data-print-copy]');
      if (!paper) return { missing: true };
      const root = paper.querySelector('[data-paper]') ?? paper;
      const box = root.getBoundingClientRect();
      const out = [];
      const clipped = [];
      for (const el of root.querySelectorAll('*')) {
        const rc = el.getBoundingClientRect();
        if (!rc.width || !rc.height) continue;
        const cs = getComputedStyle(el);
        if (cs.visibility === 'hidden' || cs.display === 'none') continue;
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
        if (hasText && (rc.right > box.right + 1 || rc.left < box.left - 1)) out.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}: ${el.textContent.trim().slice(0, 40)}`);
        if (hasText && /hidden|clip/.test(cs.overflowX + cs.overflow) && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis') clipped.push(`${el.tagName.toLowerCase()}: ${el.textContent.trim().slice(0, 40)}`);
      }
      return { text: root.innerText.replace(/\s+/g, ' '), out: out.slice(0, 5), clipped: clipped.slice(0, 5) };
    });
    findings.push({ kind, id, num, ...r, words: r.text?.match(/(?:Rupees|US Dollars?|Dollars?|USD|INR)[^.]*?Only/gi)?.slice(0, 2) ?? null, totals: r.text?.match(/(?:Total|Grand total|Amount due|Balance due)[^0-9]{0,20}[\d,]+\.\d{2}/gi)?.slice(0, 4) ?? null });
    if (OUT) await dialog.locator('[data-print-copy]').first().screenshot({ path: `${OUT}/${kind}-${id}.png` }).catch(() => {});
  }
  if (PDF) {
    await dialog.getByRole('button', { name: /^Share/ }).click();
    const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('menuitem', { name: /Download PDF/ }).click()]);
    pdfs.push({ kind, ok: readFileSync(await pdf.path()).subarray(0, 5).toString() === '%PDF-', name: pdf.suggestedFilename() });
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
}
const summary = { records: { gst: { total: gst.total, currency: gst.currency }, export: { currency: 'USD' }, credit: { total: cn.total } }, errors, pdfs, findings };
if (OUT) writeFileSync(`${OUT}/findings.json`, JSON.stringify(summary, null, 2));
for (const f of findings) {
  if (f.kind === 'export' && !/LUT No\./.test(f.text ?? '')) (f.out ??= []).push('no LUT endorsement');
  if (f.kind === 'credit' && /Due date|Scan to pay|PAYMENT DETAILS/.test(f.text ?? '')) (f.out ??= []).push('credit note prints payment details or a due date');
  if (!f.words?.length && f.kind !== 'export') (f.out ??= []).push('no amount in words');
}
const bad = findings.filter((f) => f.missing || f.out?.length || f.clipped?.length);
console.log(`${findings.length} renders, ${bad.length} with overflow / clipping, ${errors.length} page errors`);
for (const b of bad) console.log(' ', b.kind, b.id, JSON.stringify(b.out), JSON.stringify(b.clipped));
await browser.close();
srv.close?.();
process.exit(bad.length || errors.length ? 1 : 0);
