/**
 * LOOP §7 P2 sweep: the bulk "Remind" list (BulkCollectDialog) shows each bill's balance net of its live credit notes,
 * as the reminder message, the write-off and Receivables do; a bill its credit notes settle is not chased.
 */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { remindRows } from '../src/lib/write-off.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';

const inv = (id: string, total: number, o: Partial<InvoiceRecord> = {}) =>
  ({ id, invoice_number: id, doc_type: 'INVOICE', status: 'Sent', total, amount_paid: 0, balance_due: total, tds_amount: 0, ...o }) as InvoiceRecord;

test('remindRows: due after credit notes; settled, draft and cancelled bills left out', () => {
  const credits = new Map([['a', 300], ['b', 1000]]);
  const rows = remindRows([inv('a', 1000), inv('b', 1000), inv('c', 500, { amount_paid: 200, balance_due: 300, status: 'Partially Paid' }), inv('d', 400, { status: 'Draft' }), inv('e', 400, { status: 'Cancelled' })], credits);
  assert.deepEqual(rows.map((r) => [r.inv.id, r.due, r.credited]), [['a', 700, 300], ['c', 300, 0]]);
});

test('the dialog lists remindRows and passes the credit to the stage and the message', () => {
  const d = readFileSync(new URL('../src/components/invoicing-ux/BulkCollectDialog.tsx', import.meta.url), 'utf8');
  assert.match(d, /remindRows\(invoices, credits\)/);
  assert.match(d, /suggestStage\(inv, new Date\(\), credited\)/);
  assert.match(d, /buildReminder\(inv, stage, 'en', new Date\(\), \{ credited \}\)/);
  assert.match(d, /formatCurrency\(due, inv\.currency\)/);
  assert.doesNotMatch(d, /receivableBalance/);
});
