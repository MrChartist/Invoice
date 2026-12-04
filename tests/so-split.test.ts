/**
 * R22-A4 the 70:30 split: exclusive / inclusive, shares always sum to the gross, the goods rate by date (21 Sep 2025 →
 * 12 %, 22 Sep 2025 → 5 %), 2018 asks, separate-supply and Rule 33 lines stay outside the contract, the contract lines
 * and the GSTR-1 HSN summary (two rows: goods HSN, service SAC).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyContract, contractGross, contractLines, isSplit, soSplit, splitSnap, type SoSplit } from '../src/lib/solar/so-split.ts';
import { buildGstReport, type ReportPeriod } from '../src/lib/gst-reports.ts';
import { gstinChecksumChar } from '../src/lib/gstin.ts';
import type { InvoiceItem, InvoiceRecord } from '../src/types/invoice.ts';

let n = 0;
const newId = () => `id${++n}`;
const opts = { kitName: '3 kW rooftop kit', kitHsn: '8541', sac: '9954', contract: 'c1', newId };
const sp = (a: number, b: 'inclusive' | 'exclusive', d: string) => soSplit(a, b, d) as SoSplit;

test('exclusive: the PRD paper example (₹1,74,472 → 1,22,130.40 + 52,341.60)', () => {
  const s = sp(174472, 'exclusive', '2026-11-01');
  assert.equal(s.goods.value, 122130.4);
  assert.equal(s.service.value, 52341.6);
  assert.deepEqual([s.goods.rate, s.service.rate, s.rule_from], [5, 18, '2025-09-22']);
});

test('inclusive: grossed down by 1.089 from 22 Sep 2025; shares always sum to the gross', () => {
  const s = sp(190000, 'inclusive', '2026-11-01');
  assert.equal(s.gross, Math.round((190000 / 1.089) * 100) / 100);
  for (const a of [1, 99999.99, 123456.78, 174472, 3333.33]) for (const b of ['inclusive', 'exclusive'] as const) {
    const x = sp(a, b, '2026-01-01');
    assert.equal(Math.round((x.goods.value + x.service.value) * 100), Math.round(x.gross * 100));
  }
});

test('goods rate by date; 2018 asks the user', () => {
  assert.equal(sp(100, 'exclusive', '2025-09-21').goods.rate, 12);
  assert.equal(sp(100, 'exclusive', '2025-09-22').goods.rate, 5);
  assert.equal(sp(100, 'exclusive', '2019-06-01').goods.rate, 5);
  const old = soSplit(100, 'exclusive', '2018-06-01');
  assert.ok(old && 'ask' in old && !isSplit(old));
  assert.equal(soSplit(100, 'exclusive', '2017-01-01'), null);
});

const line = (id: string, rate: number, x: Partial<InvoiceItem> = {}): InvoiceItem => ({ id, name: id, type: 'Goods', quantity: 1, rate, amount: rate, ...x });

test('separate supply and Rule 33 lines stay outside the contract gross; the re-split replaces the rest', () => {
  const items = [line('kit', 100000), line('cable', 5000), line('amc', 8000), line('fee', 1500, { charge_head_id: 'rule33' } as Partial<InvoiceItem>)];
  const lines = { amc: { part: 'outside' as const, contract: 'c1', reason: 'Separate AMC' } };
  const g = contractGross(items, lines);
  assert.deepEqual([g.gross, g.join, g.outside], [105000, ['kit', 'cable'], ['amc', 'fee']]);
  const done = applyContract(items, lines, sp(g.gross, 'exclusive', '2026-11-01'), opts);
  assert.deepEqual(done.items.map((i) => i.name), ['3 kW rooftop kit', 'Installation and commissioning', 'amc', 'fee']);
  assert.equal(done.items[0].rate + done.items[1].rate, 105000);
  assert.equal(done.lines.amc.part, 'outside');
  assert.deepEqual(Object.values(done.lines).map((l) => l.part).sort(), ['goods', 'outside', 'service']);
});

test('contract lines and snapshot; GSTR-1 HSN summary shows two rows (8541 at 5 %, 9954 at 18 %)', () => {
  const s = sp(174472, 'exclusive', '2026-11-01');
  const made = contractLines(s, { ...opts, kwp: 3.24 });
  assert.deepEqual(made.items.map((i) => [i.hsn, i.rate, i.tax_rate]), [['8541', 122130.4, 5], ['9954', 52341.6, 18]]);
  assert.deepEqual(splitSnap(s, 'exclusive', 3.24), { gross: 174472, goods_pct: 70, goods_rate: 5, svc_rate: 18, rule_from: '2025-09-22', basis: 'exclusive', kwp: 3.24 });
  const FILER = '27AAAAA0000A1Z' + gstinChecksumChar('27AAAAA0000A1Z');
  const doc = {
    id: 'd1', invoice_number: 'INV/1', doc_type: 'INVOICE', status: 'Sent', issue_date: '2026-11-05', due_date: '2026-11-05', currency: 'INR', gst_mode: 'CGST_SGST', place_of_supply: '27',
    sender: { companyGstin: FILER, stateCode: '27', companyName: 'Me' }, client: { name: 'Home', email: '', address: '', city: '', zip: '' }, items: made.items, so: { split: splitSnap(s, 'exclusive') },
  } as unknown as InvoiceRecord;
  const period: ReportPeriod = { kind: 'month', fyStart: 2026, month: 11 };
  const g1 = buildGstReport([doc], [], { period, gstin: FILER }).gstr1;
  assert.deepEqual(g1.hsn.map((h) => [h.hsn, h.taxable]).sort(), [['8541', 122130.4], ['9954', 52341.6]]);
});
