/** LOOP output check (scripts/template-walk.mjs): fixes found by rendering every template. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lutLine } from '../src/components/templates/parts/lut-line.ts';
import { breakSlices } from '../src/lib/page-breaks.ts';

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
  assert.match(rc, /const upiUrl = qtyOnly \? '' :/);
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
  assert.match(rc, /show\.place && invoice\.gst_mode === 'IGST' && invoice\.place_of_supply \? formatPlaceOfSupply/);
  assert.match(rc, /Place of supply: \{pos\}/);
});

test('GST grid: the number cell names the document (bill of supply, challan, proforma) and the footer says document', () => {
  const g = src('parts/GstBody.tsx');
  assert.match(g, /BILL_OF_SUPPLY: 'Bill No\.', DELIVERY_CHALLAN: 'Challan No\.', PROFORMA: 'Proforma No\.'/);
  assert.match(g, /label=\{NO_LABEL\[invoice\.doc_type\] \?\? 'Invoice No\.'\}/);
  assert.match(g, /computer generated \$\{invoice\.doc_type === 'INVOICE' \|\| invoice\.doc_type === 'TAX_INVOICE' \? 'invoice' : 'document'\}/);
});
