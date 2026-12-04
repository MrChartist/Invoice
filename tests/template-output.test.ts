/** LOOP output check (scripts/template-walk.mjs): fixes found by rendering every template. */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lutLine } from '../src/components/templates/parts/lut-line.ts';
import { breakSlices } from '../src/lib/page-breaks.ts';
import { posText, rateLines } from '../src/components/templates/paper-helpers.ts';
import type { CalcTotals } from '../src/lib/invoice-calc.ts';

const fmt = (v: string) => `d(${v})`;
const src = (f: string) => readFileSync(new URL(`../src/components/templates/${f}`, import.meta.url), 'utf8');

test('the LUT endorsement prints for export / SEZ under LUT only, with the date formatted', () => {
  assert.equal(lutLine({ supply_type: 'EXPORT_LUT', lut_number: 'AD27', lut_date: '2026-06-10' }, fmt), 'Supply meant for export/SEZ under LUT/bond without payment of IGST: LUT No. AD27 dated d(2026-06-10).');
  assert.equal(lutLine({ supply_type: 'SEZ_WITHOUT_PAYMENT' }, fmt), 'Supply meant for export/SEZ under LUT/bond without payment of IGST.');
  assert.equal(lutLine({ supply_type: 'EXPORT_WITH_PAYMENT', lut_number: 'X' }, fmt), null);
  assert.equal(lutLine({}, fmt), null);
});

test('every layout prints the LUT endorsement', () => {
  for (const f of ['parts/FooterBlocks.tsx', 'parts/GstBody.tsx', 'parts/ReceiptBody.tsx']) assert.match(src(f), /lutLine\(invoice, date\)/, f);
});

test('a credit note prints no payment block, no pay QR and no due date', () => {
  assert.match(src('TemplateEngine.tsx'), /noPay = invoice\.doc_type === 'CREDIT_NOTE'[\s\S]*qr: false, bank: false/);
  for (const f of ['parts/PartyPanel.tsx', 'parts/GstBody.tsx', 'parts/PaperHeader.tsx']) assert.match(src(f), /doc_type !== 'CREDIT_NOTE' &&/, f);
});

/* ── Walk 2 (debit note, quotation, proforma, challan without amounts, bill of supply, 40 lines, Hindi, 80 mm) ── */

const libSrc = (f: string) => readFileSync(new URL(`../src/lib/${f}`, import.meta.url), 'utf8');
const A4 = 1123;
/** 40 item rows of 30 px from y = 300. */
const rows: [number, number][] = Array.from({ length: 40 }, (_, k) => [300 + k * 30, 330 + k * 30]);

test('PDF pages break between rows: no cut runs through an item row, pages cover the paper exactly', () => {
  const total = 2600;
  const slices = breakSlices(total, A4, rows);
  let at = 0;
  for (const s of slices) {
    assert.equal(s.top, at, 'no gap or overlap');
    assert.ok(s.height <= A4 && s.height > 0);
    at += s.height;
  }
  assert.equal(at, total);
  for (const s of slices.slice(0, -1)) {
    const cut = s.top + s.height;
    assert.ok(!rows.some(([a, b]) => a < cut && b > cut), `cut at ${cut} splits a row`);
  }
  // The fixed cut (1123) fell inside row [1110, 1140]: page 1 now ends at that row's top.
  assert.equal(slices[0].height, 1110);
});

test('a cut inside a row inside a keep-together block moves above the block; a huge block is cut where it falls', () => {
  assert.equal(breakSlices(2000, A4, [[1000, 1200], [1110, 1140]])[0].height, 1000);
  // Moving above a block that starts near the top would leave the page under half full: cut as before.
  assert.equal(breakSlices(2000, A4, [[300, 1300]])[0].height, A4);
  // Blocks taller than a page are ignored; a short paper is one page; no page height is one slice.
  assert.equal(breakSlices(3000, A4, [[100, 1500]])[0].height, A4);
  assert.deepEqual(breakSlices(800, A4, rows), [{ top: 0, height: 800 }]);
  assert.deepEqual(breakSlices(5000, 0, rows), [{ top: 0, height: 5000 }]);
});

test('the PDF and the page images use the row-aware breaks (artwork bands and the roll keep theirs)', () => {
  assert.match(libSrc('pdf-batch.ts'), /art \? pageSlices\(height, design, art\.bands\) : size\.autoHeight \? null : breakSlices\(height, size\.height, keepRanges\(node\)\)/);
  assert.match(libSrc('pdf-batch.ts'), /slice && !art && slice\.height \* pxToMm < place\.pageHmm[\s\S]*?rect\(0, slice\.height \* pxToMm/);
  assert.match(libSrc('share-image.ts'), /: breakSlices\(height, size\.height, keepRanges\(node\)\)\.slice\(0, MAX_IMAGE_PAGES\)/);
});

test('a challan printed without amounts stays on the roll (80 mm / compact receipt), quantities only', () => {
  const engine = src('TemplateEngine.tsx');
  assert.match(engine, /if \(layout === 'receipt' && hideAmounts\) return <ReceiptBody [^>]*qtyOnly \/>/);
  const rc = src('parts/ReceiptBody.tsx');
  assert.match(rc, /const upiUrl = qtyOnly \|\| !paysOnPaper\(totals\) \? '' :/);
  assert.match(rc, /\{!qtyOnly && <> × \{money\(line\.rate, cur\)\}<\/>\}/);
  assert.match(rc, /\{!qtyOnly && <span className=\{styles\.rcStrong\}>/);
  // Subtotal, tax, total, words and the pay block sit in the money branch only.
  const branch = rc.slice(rc.indexOf('{qtyOnly ? ('), rc.indexOf('data-receipt-notes'));
  for (const s of ['label="Subtotal"', 'TOTAL', 'amountInWords', 'QRCodeCanvas', 'A/c {sender.accountNumber}']) assert.ok(branch.includes(s), s);
  assert.ok(branch.indexOf('Total quantity') < branch.indexOf('label="Subtotal"'));
  // No money note under a challan printed without amounts on any layout.
  for (const n of ['rcmNote', 'cdNote', 'exch']) assert.match(engine, new RegExp(`\\{${n} && !hideAmounts && <SupplyDeclaration`), n);
  assert.match(engine, /\{!hideAmounts && <PartyBalanceBlock/);
});

test('80 mm roll: notes (a credit / debit note\'s original invoice), the B2B address and an inter-state place of supply print', () => {
  const rc = src('parts/ReceiptBody.tsx');
  assert.match(rc, /\{invoice\.notes && <div [^>]*data-receipt-notes>\{invoice\.notes\}<\/div>\}/);
  assert.match(rc, /const toAddress = c\.gstin \?/);
  assert.match(rc, /show\.place && invoice\.gst_mode === 'IGST' && invoice\.place_of_supply \? posText/);
  assert.match(rc, /Place of supply: \{pos\}/);
});

test('GST grid: the number cell names the document (bill of supply, challan, proforma) and the footer says document', () => {
  const g = src('parts/GstBody.tsx');
  assert.match(g, /BILL_OF_SUPPLY: 'Bill No\.', DELIVERY_CHALLAN: 'Challan No\.', PROFORMA: 'Proforma No\.'/);
  assert.match(g, /label=\{NO_LABEL\[invoice\.doc_type\] \?\? 'Invoice No\.'\}/);
  assert.match(g, /computer generated \$\{invoice\.doc_type === 'INVOICE' \|\| invoice\.doc_type === 'TAX_INVOICE' \? 'invoice' : 'document'\}/);
});

/* ── Walk 3 (batch 3): supplier GSTIN, export place of supply, rate on the roll, signatory, Hindi title ── */

test('place of supply: a State prints "27 (Maharashtra)", an export / foreign recipient "96 (Other Countries)"', () => {
  assert.equal(posText('27'), '27 (Maharashtra)');
  assert.equal(posText('96'), '96 (Other Countries)');
  assert.equal(posText(' 99 '), '96 (Other Countries)');
  assert.equal(posText(''), '');
  assert.equal(posText(undefined), '');
  for (const f of ['parts/PartyPanel.tsx', 'parts/GstBody.tsx', 'parts/ReceiptBody.tsx']) {
    assert.match(src(f), /posText\(invoice\.place_of_supply\)/, f);
    assert.doesNotMatch(src(f), /formatPlaceOfSupply/, f);
  }
});

test('the roll prints the rate of tax per slab (Rule 46(j)); nothing without tax', () => {
  const slab = (rate: number, taxable: number, igst = 0) => ({ rate, taxable, cgst: igst ? 0 : (taxable * rate) / 200, sgst: igst ? 0 : (taxable * rate) / 200, igst, tax: igst || (taxable * rate) / 100, total: 0 });
  const m = (n: number) => n.toFixed(2);
  const two = { slabs: [slab(12, 2700), slab(18, 18000)], tax_amount: 3564 } as unknown as CalcTotals;
  assert.deepEqual(rateLines('CGST_SGST', two, m), ['GST 12% on 2700.00: CGST 6% 162.00 + SGST 6% 162.00', 'GST 18% on 18000.00: CGST 9% 1620.00 + SGST 9% 1620.00']);
  const ig = { slabs: [slab(18, 1000, 180), { rate: 0, taxable: 500, cgst: 0, sgst: 0, igst: 0, tax: 0, total: 500 }], tax_amount: 180 } as unknown as CalcTotals;
  assert.deepEqual(rateLines('IGST', ig, m), ['IGST 18% on 1000.00: 180.00']);
  assert.deepEqual(rateLines('NONE', two, m), []);
  assert.deepEqual(rateLines('IGST', { slabs: [], tax_amount: 0 } as unknown as CalcTotals, m), []);
  assert.match(src('parts/ReceiptBody.tsx'), /rateLines\(invoice\.gst_mode, totals,[^\n]*data-receipt-rate/);
});

test('the band headers (Corporate, Ember) print the supplier address and GSTIN (Rule 46(a))', () => {
  const h = src('parts/PaperHeader.tsx');
  assert.match(h, /export function SenderLines[\s\S]*companyGstin[\s\S]*export function SenderIdentity/);
  const band = h.slice(h.indexOf("if (layout === 'corporate')"), h.indexOf("if (layout === 'minimal')"));
  assert.equal(band.match(/<BandSender sender=\{sender\} withName=\{logoInline && !!sender\.companyName\} \/>/g)?.length, 2);
});

test('every A4 paper prints "For <supplier>" and the authorised signatory, a challan without amounts too', () => {
  const f = src('parts/FooterBlocks.tsx');
  assert.match(f, /export function SignatureBlock[\s\S]*if \(!show\.signature\) return null;[\s\S]*For \{sender\.companyName[\s\S]*sender\.signature \? <img[\s\S]*: <div className=\{styles\.signSpace\} \/>[\s\S]*t\('signatory'\)/);
  // In the footer's left column (under payment / notes), printed with or without amounts, never inside the totals.
  const footer = src('TemplateEngine.tsx').match(/<div className=\{cn\(styles\.footer, styles\.keepTogether\)\}>[\s\S]*?\{!hideAmounts && <TotalsBlock invoice=\{invoice\} totals=\{totals\} \/>\}/)?.[0] ?? '';
  assert.match(footer, /<NotesBlock invoice=\{invoice\} \/>\n {12}<\/div>[\s\S]*\n {12}<SignatureBlock sender=\{sender\} \/>\n {10}<\/div>/);
  assert.doesNotMatch(f.slice(f.indexOf('export function TotalsBlock'), f.indexOf('export function SignatureBlock')), /<SignatureBlock|t\('signatory'\)/);
});

test('bilingual title: the Hindi line prints only under the document type\'s own English title', () => {
  const h = src('parts/PaperHeader.tsx');
  assert.match(h, /function hiTitle[\s\S]*!svDocTitle\(invoice\) && \(invoice\.print_title \|\| label\) === label/);
  assert.doesNotMatch(h, /\{DOC_TITLE_HI\[invoice\.doc_type\]\}/);
});

test('breakSlices: a 1-2 px sliver past a full page (sub-pixel rounding) is not a blank page of its own', () => {
  assert.equal(breakSlices(1124, 1123).length, 1);
  assert.equal(breakSlices(1125, 1123).length, 1);
  assert.equal(breakSlices(1126, 1123).length, 2);
  assert.equal(breakSlices(2248, 1123).length, 2);
  assert.equal(breakSlices(1, 1123).length, 1);
});
