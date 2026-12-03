/** LOOP output check (scripts/template-walk.mjs): fixes found by rendering every template. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lutLine } from '../src/components/templates/parts/lut-line.ts';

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
