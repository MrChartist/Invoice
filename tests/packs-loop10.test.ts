/**
 * Loop 10 batch 2b lane `packs`: money defects in the industry packs' engines.
 *  - R18 society: a debit note copies the bill's `hs` snapshot (unit + heads), so the fund transfer and the mutuality
 *    split counted the bill's sinking / repair heads a second time; only bills count (HS39).
 *  - R21 fuel: a credit note made during a shift copies the POS bill's `fu.lines`, and it was ADDED to the litres
 *    already billed, so the counter bill came out short; drafts and quotations were counted too.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fundBilled } from '../src/lib/society/hs-funds.ts';
import { mutualSplit } from '../src/lib/society/hs-itax.ts';
import { billedInShift } from '../src/lib/fuel/fu-settle.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';
import type { FuelShift } from '../src/types/fuel-r21.ts';

const hsBill = (heads: [string, number][], o: Partial<InvoiceRecord> = {}) =>
  ({ issue_date: '2026-10-01', status: 'Sent', doc_type: 'BILL_OF_SUPPLY', hs: { unit: { id: 'u', code: 'A', members: [] }, heads: heads.map(([kind, amount]) => ({ kind, amount })) }, ...o }) as unknown as InvoiceRecord;

test('R18: a debit note (it copies the bill snapshot) or a quotation never adds to the funds or the mutual income', () => {
  const heads: [string, number][] = [['service', 3000], ['sinking', 500], ['repair', 1500]];
  const docs = [hsBill(heads), hsBill(heads, { doc_type: 'DEBIT_NOTE', issue_date: '2026-10-15' }), hsBill(heads, { doc_type: 'QUOTATION' }), hsBill(heads, { doc_type: 'PROFORMA' })];
  assert.deepEqual(fundBilled(docs, '2026-10-01', '2026-10-31'), { sinking: 500, repair: 1500, major_repair: 0 });
  assert.deepEqual(mutualSplit(docs, '2026-04-01', '2027-03-31'), { mutual: 5000, outsider: 0 });
  // older society bills saved without a doc_type are bills
  assert.deepEqual(fundBilled([hsBill(heads, { doc_type: undefined })], '2026-10-01', '2026-10-31'), { sinking: 500, repair: 1500, major_repair: 0 });
});

const S = { id: 'S1', date: '2026-10-29', shift_no: 1, opened_at: '2026-10-29 06:00', closed_at: '2026-10-29 14:00', status: 'closed', attendants: [], readings: [], collections: [] } as unknown as FuelShift;
const at = (h: number) => new Date(2026, 9, 29, h, 0).toISOString();
const pos = (id: string, h: number, litres: number, amount: number, extra: Partial<InvoiceRecord> = {}): InvoiceRecord =>
  ({ id, invoice_number: id.toUpperCase(), issue_date: '2026-10-29', status: 'Paid', created_at: at(h), items: [{ id: 'l1', amount }], fu: { lines: { l1: { nozzle_id: 'n1', litres } } }, ...extra }) as unknown as InvoiceRecord;

test('R21: a credit note in the shift takes its bill back off the POS-billed litres; drafts / quotations are not bills', () => {
  const sale = pos('b9', 9, 10, 1000);
  const note = pos('c10', 10, 10, 1000, { doc_type: 'CREDIT_NOTE', status: 'Sent', po_number: 'B9' });
  assert.deepEqual(billedInShift(S, [sale, note]).pos.get('n1'), { litres: 0, amount: 0 });
  // a draft or a quotation sells nothing
  assert.deepEqual(billedInShift(S, [sale, pos('d', 11, 4, 400, { status: 'Draft' }), pos('q', 12, 4, 400, { doc_type: 'QUOTATION', status: 'Sent' })]).pos.get('n1'), { litres: 10, amount: 1000 });
  // a credit note in this shift against a bill of an earlier shift: that bill was never in this shift's POS litres
  const old = pos('b0', 5, 6, 600);
  assert.deepEqual(billedInShift(S, [old, sale, pos('c11', 11, 6, 600, { doc_type: 'CREDIT_NOTE', status: 'Sent', po_number: 'B0' })]).pos.get('n1'), { litres: 10, amount: 1000 });
});
