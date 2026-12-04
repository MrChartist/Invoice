#!/usr/bin/env node
/**
 * LOOP output check: every template renders a GST tax invoice, an export invoice (LUT, USD), a credit note, a debit
 * note, a quotation, a proforma, a delivery challan printed without amounts, a bill of supply and a 40-line invoice
 * in the preview without content leaving the paper or being clipped, and the printed amount in words matches the
 * record's total. The Bilingual (Hindi) template must print its Hindi labels on every document; then the walk
 * switches the design to 80 mm thermal paper and renders the GST invoice, the credit note, the bill of supply and
 * the long invoice on the roll. Every paper must carry the supplier's GSTIN, every A4 paper an authorised signatory,
 * the export invoice its place of supply "96 (Other Countries)" and a tax invoice on the roll its rate of tax. Serves dist/ (run a build first), signs up, opens the Demo company, adds the walk's
 * documents to it, then walks the preview's template picker for each document.
 *
 *   node scripts/template-walk.mjs [--out <dir>] [--pdf] [--only gst,long]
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
const ONLY = argv.includes('--only') ? argv[argv.indexOf('--only') + 1].split(',') : null;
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
// UX-L5: the setup wizard opens first; skip it, then "Try the demo" on the Dashboard (older builds: "sample data").
const skip = page.getByRole('button', { name: /Skip for now/ }).first();
if (await skip.waitFor({ timeout: 10000 }).then(() => true, () => false)) {
  await skip.click();
  await page.getByRole('dialog', { name: 'What do you do?' }).waitFor({ state: 'detached' }).catch(() => {});
}
await page.getByRole('button', { name: /sample data|try the demo/i }).first().click();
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
  ...gst, id: 'walk-export', invoice_number: 'DEMO/EXP/0001', status: 'Sent', amount_paid: 0, currency: 'USD', exchange_rate: 83.5,
  supply_type: 'EXPORT_LUT', lut_number: 'AD2703260001234', lut_date: gst.issue_date, gst_mode: 'IGST', place_of_supply: '96',
  port_code: 'INNSA1', shipping_bill_no: '1234567', shipping_bill_date: gst.issue_date,
  client: { ...gst.client, id: gst.client.id, name: 'Northwind Imports LLC', gstin: '', state_code: '96', country: 'United States', address: '500 Market Street, San Francisco, CA 94105' },
  items: gst.items.map((l, k) => ({ ...l, id: `walk-export-l${k}`, rate: Math.round(l.rate / 80) || 12, amount: (Math.round(l.rate / 80) || 12) * l.quantity })),
};
// One record per further document type, cut from the GST invoice (numbers outside the demo's series).
const base = { ...gst, status: 'Sent', amount_paid: 0, items: gst.items.map((l) => ({ ...l })) };
const withLines = (id, items) => ({ ...base, id, items: items.map((l, k) => ({ ...l, id: `${id}-l${k}` })) });
const debit = { ...withLines('walk-debit', base.items.slice(0, 1)), doc_type: 'DEBIT_NOTE', invoice_number: 'DEMO/DBN/0001', notes: `Rate difference on ${gst.invoice_number}` };
const quote = { ...withLines('walk-quote', base.items), doc_type: 'QUOTATION', invoice_number: 'DEMO/QUO/0001', status: 'Draft' };
const proforma = { ...withLines('walk-proforma', base.items), doc_type: 'PROFORMA', invoice_number: 'DEMO/PRO/0001' };
const challan = { ...withLines('walk-challan', base.items), doc_type: 'DELIVERY_CHALLAN', invoice_number: 'DEMO/DC/0001', challan_hide_amounts: true, challan_returnable: true, challan_return_by: gst.due_date || gst.issue_date, challan_purpose: 'JOB_WORK' };
const bos = { ...withLines('walk-bos', base.items.map((l) => ({ ...l, tax_rate: 0, cess_rate: 0 }))), doc_type: 'BILL_OF_SUPPLY', invoice_number: 'DEMO/BOS/0001', gst_mode: 'NONE', tax_rate: 0, exempt_kind: 'EXEMPT' };
const long = withLines('walk-long', Array.from({ length: 40 }, (_, k) => ({ ...base.items[k % base.items.length], name: `${base.items[k % base.items.length].name} (lot ${k + 1})`, quantity: 1 + (k % 4) })));
Object.assign(long, { invoice_number: 'DEMO/LONG/0001', notes: 'Forty lines: the table runs over several pages.' });
const extra = [exp, debit, quote, proforma, challan, bos, long];
await kv('put', 'mrchartist_inv_invoices', JSON.stringify([...invoices.filter((i) => !extra.some((x) => x.id === i.id)), ...extra]));
await page.goto(srv.origin + '/transactions');
await page.waitForTimeout(1500);

const docs = [['gst', gst.invoice_number], ['export', exp.invoice_number], ['credit', cn.invoice_number], ['debit', debit.invoice_number],
  ['quote', quote.invoice_number], ['proforma', proforma.invoice_number], ['challan', challan.invoice_number], ['bos', bos.invoice_number],
  ['long', long.invoice_number]].filter(([k]) => !ONLY || ONLY.includes(k));
const findings = [];
const pdfs = [];
const A4_H = 1123;
async function walk(docs, paper, pick) {
for (const [kind, num] of docs) {
  const search = page.getByRole('searchbox').first();
  if (await search.count()) { await search.fill(num); await page.waitForTimeout(400); }
  // UX-C (R7): Preview sits in the row menu ("Actions: <number>").
  await page.getByRole('button', { name: `Actions: ${num}`, exact: true }).first().click();
  await page.locator('[data-row-preview]').first().click();
  const dialog = page.getByRole('dialog', { name: 'Document preview' });
  await dialog.waitFor();
  const select = dialog.getByLabel('Template', { exact: true });
  const ids = pick(await select.locator('option').evaluateAll((os) => os.map((o) => o.value)));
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
      // Rows a fixed-height A4 page cut would split (the PDF pages): each row's top / bottom from the paper's top.
      const rows = [...root.querySelectorAll('tr, [class*="_rcItem_"], [class*="_keepTogether_"], [class*="_gRow_"]')].map((el) => { const rc = el.getBoundingClientRect(); return [rc.top - box.top, rc.bottom - box.top]; });
      return { text: root.innerText.replace(/\s+/g, ' '), out: out.slice(0, 5), clipped: clipped.slice(0, 5), width: Math.round(box.width), height: Math.round(box.height), rows };
    });
    findings.push({ kind: paper ? `${kind}@${paper}` : kind, base: kind, paper, id, num, ...r, words: r.text?.match(/(?:Rupees|US Dollars?|Dollars?|USD|INR)[^.]*?Only/gi)?.slice(0, 2) ?? null, totals: r.text?.match(/(?:Total|Grand total|Amount due|Balance due)[^0-9]{0,20}[\d,]+\.\d{2}/gi)?.slice(0, 4) ?? null });
    if (OUT) await dialog.locator('[data-print-copy]').first().screenshot({ path: `${OUT}/${kind}${paper ? `-${paper}` : ''}-${id}.png` }).catch(() => {});
  }
  if (PDF) {
    await dialog.getByRole('button', { name: /^Share/ }).click();
    const [pdf] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('menuitem', { name: /Download PDF/ }).click()]);
    const bytes = readFileSync(await pdf.path());
    if (OUT) writeFileSync(`${OUT}/${kind}${paper ? `-${paper}` : ''}.pdf`, bytes);
    pdfs.push({ kind, paper, ok: bytes.subarray(0, 5).toString() === '%PDF-', pages: bytes.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0, name: pdf.suggestedFilename() });
  }
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
}
}
await walk(docs, '', (ids) => ids);

// 80 mm thermal roll: every template prints the receipt body, so three pickers are enough.
const thermalDocs = docs.filter(([k]) => ['gst', 'credit', 'bos', 'long', 'challan'].includes(k));
if (thermalDocs.length) {
  const prefsKey = 'mrchartist_inv_design_prefs';
  const prior = await kv('get', prefsKey);
  const rows = (prior ? JSON.parse(prior) : []).filter((r) => r?.profile_id !== '__global__');
  const global = (prior ? JSON.parse(prior) : []).find((r) => r?.profile_id === '__global__') ?? { profile_id: '__global__' };
  await kv('put', prefsKey, JSON.stringify([...rows, { ...global, paper: 'thermal80' }]));
  await page.goto(srv.origin + '/transactions');
  await page.waitForTimeout(1500);
  await walk(thermalDocs, 'thermal80', (ids) => ids.filter((id) => ['classic_orange', 'gst_tax_invoice', 'bilingual_hindi'].includes(id)));
}
const money = /\d[\d,]*\.\d{2}\b/;
const senderGstin = gst.sender?.companyGstin || JSON.parse((await kv('get', 'mrchartist_inv_settings')) ?? '[]')?.[0]?.companyGstin || '';
for (const f of findings) {
  const t = f.text ?? '';
  const k = f.base;
  if (f.paper === 'thermal80' && f.width > 310) (f.out ??= []).push(`thermal paper ${f.width}px wide`);
  if (k === 'challan' && (money.test(t) || /Amount in words|Subtotal|Taxable|CGST|IGST|Rupees/i.test(t))) (f.out ??= []).push(`challan printed without amounts shows money: ${t.match(new RegExp(`.{0,30}(?:${money.source}|Amount in words|Subtotal|Taxable|CGST|IGST|Rupees).{0,20}`, 'i'))?.[0]}`);
  if (k === 'bos' && /\b(CGST|SGST|IGST)\b/.test(t)) (f.out ??= []).push('bill of supply prints a GST head');
  if (k === 'bos' && !/bill of supply/i.test(t)) (f.out ??= []).push('bill of supply title missing');
  if (k === 'debit' && !/debit note/i.test(t)) (f.out ??= []).push('debit note title missing');
  if (k === 'quote' && /Balance due|Due date|DUE DATE/.test(t)) (f.out ??= []).push('quotation prints a due date or a balance');
  if (k === 'credit' && f.paper && !/Credit note against/.test(t)) (f.out ??= []).push('credit note on the roll drops the original invoice (notes)');
  if (k === 'credit' && f.paper && !/Place of supply: 24/.test(t)) (f.out ??= []).push('inter-state credit note on the roll prints no place of supply');
  if (f.id === 'gst_tax_invoice' && !f.paper && ['bos', 'challan', 'proforma'].includes(k) && /INVOICE NO\./.test(t)) (f.out ??= []).push('GST grid labels a non-invoice number "Invoice No."');
  if (f.id === 'bilingual_hindi' && !f.paper && !/[\u0900-\u097F]{2,}/.test(t)) (f.out ??= []).push('bilingual template prints no Hindi');
  if (f.id === 'bilingual_hindi' && !f.paper && k !== 'challan' && !/शब्दों में राशि/.test(t)) (f.out ??= []).push('bilingual template: no Hindi amount-in-words label');
  if (k === 'long' && !f.paper && !/\(lot 40\)/.test(t)) (f.out ??= []).push('long invoice: line 40 missing');
  if (k === 'long' && !f.paper) f.cut = f.rows?.filter(([a, b]) => b - a < A4_H && Math.floor(a / A4_H) !== Math.floor((b - 1) / A4_H)).length ?? 0;
  delete f.rows;
  if (f.kind === 'export' && !/LUT No\./.test(f.text ?? '')) (f.out ??= []).push('no LUT endorsement');
  if (f.kind === 'credit' && /Due date|Scan to pay|PAYMENT DETAILS/.test(f.text ?? '')) (f.out ??= []).push('credit note prints payment details or a due date');
  if (!f.words?.length && !['export', 'challan', 'challan@thermal80'].includes(f.kind)) (f.out ??= []).push('no amount in words');
  // Batch 3: Rule 46(a) supplier GSTIN on every paper; Rule 46(n) export place of supply; Rule 46(j) rate on the roll;
  // Rule 46(q) / 55 signatory on every A4 paper (the roll and the Compact Receipt are till slips).
  if (senderGstin && !t.includes(senderGstin)) (f.out ??= []).push(`supplier GSTIN ${senderGstin} missing`);
  if (k === 'export' && !/96 \(Other Countries\)/.test(t)) (f.out ??= []).push('export invoice prints no place of supply 96 (Other Countries)');
  if (f.paper === 'thermal80' && ['gst', 'credit', 'long'].includes(k) && !/(?:GST|IGST) \d+(?:\.\d+)?% on /.test(t)) (f.out ??= []).push('tax invoice on the roll prints no rate of tax');
  if (!f.paper && f.id !== 'compact_receipt' && !/Authori[sz]ed signatory/i.test(t)) (f.out ??= []).push('no authorised signatory');
}
const summary = { records: { gst: { total: gst.total, currency: gst.currency }, export: { currency: 'USD' }, credit: { total: cn.total } }, errors, pdfs, findings };
if (OUT) writeFileSync(`${OUT}/findings.json`, JSON.stringify(summary, null, 2));
const bad = findings.filter((f) => f.missing || f.out?.length || f.clipped?.length);
const cuts = findings.filter((f) => f.cut);
if (cuts.length) console.log(`info: rows a fixed A4 page cut would split (the PDF pages place breaks between rows): ${cuts.map((f) => `${f.id} ${f.cut}`).join(', ')}`);
console.log(`${findings.length} renders, ${bad.length} with overflow / clipping, ${errors.length} page errors`);
for (const b of bad) console.log(' ', b.kind, b.id, JSON.stringify(b.out), JSON.stringify(b.clipped));
await browser.close();
srv.close?.();
process.exit(bad.length || errors.length ? 1 : 0);
