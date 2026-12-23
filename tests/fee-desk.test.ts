/** The Fees desk's sums: dues per student, a payment to the oldest fee first, who is left to bill, next year's copy. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { duesByStudent, instalmentAmounts, monthsOn, nextYearLabel, spreadFee, stillHere, unbilledCounts } from '../src/lib/institutions/fee-desk.ts';
import type { DueRow } from '../src/lib/institutions/fee-dues.ts';
import type { FeePlan } from '../src/types/institutions-r5.ts';

const plan = { id: 'p', name: 'JEE', year_label: '2026-27', heads: [{ name: 'Tuition', amount: 1000, tax: 'exempt', frequency: 'per_instalment' }, { name: 'Admission', amount: 200, tax: 'exempt', frequency: 'once' }], instalments: [{ label: 'I', due_date: '2026-06-10', share: 50 }, { label: 'II', due_date: '2026-10-10', share: 50 }] } as FeePlan;
const row = (id: string, idx: number, due: number, days: number) => ({ student: { id, name: id }, plan, idx, label: plan.instalments[idx].label, due_date: plan.instalments[idx].due_date, docs: [{ id: `${id}${idx}`, invoice_number: `N${idx}`, total: due, amount_paid: 0 }], due, days, fine: 0, fined: false }) as unknown as DueRow;

test('one row per student, the longest late first, their oldest instalment first', () => {
  const out = duesByStudent([row('b', 1, 500, 5), row('a', 1, 500, 5), row('b', 0, 700, 120)]);
  assert.deepEqual(out.map((s) => [s.student.id, s.due, s.days, s.rows.map((r) => r.idx)]), [['b', 1200, 120, [0, 1]], ['a', 500, 5, [1]]]);
});

test('a payment clears the oldest fee first; the rest is left to the caller as an advance', () => {
  const { rows } = duesByStudent([row('b', 1, 500, 5), row('b', 0, 700, 120)])[0];
  assert.deepEqual(spreadFee(900, rows).map((a) => [a.bill_id, a.amount]), [['b0', 700], ['b1', 200]]);
  assert.equal(spreadFee(2000, rows).reduce((s, a) => s + a.amount, 0), 1200);
  assert.deepEqual(spreadFee(0, rows), []);
});

test('who is still to be billed: not the billed, not a student who left with a refund; a cancelled bill counts as none', () => {
  const s = (id: string, x = {}) => ({ id, name: id, enrolments: [{ plan_id: 'p', from: '2026-06-01', concessions: [], ...x }] }) as never;
  const students = [s('a'), s('b'), s('gone', { refund: { requested: '', leave: '', due: '', amount: 1, note_ids: [] } })];
  const bill = (id: string, idx: number, status: string, x = {}) => ({ fee_plan_id: 'p', fee_instalment: idx, status, client: { id }, ...x }) as never;
  assert.equal(stillHere(students[2], 'p'), false);
  assert.deepEqual(unbilledCounts(plan, students, [bill('a', 0, 'Sent'), bill('b', 0, 'Cancelled'), bill('b', 1, 'Sent', { late_fee_for: 'x' })]), [1, 2]);
});

test('what each instalment comes to after a concession', () => {
  assert.deepEqual(instalmentAmounts(plan), [700, 500]);
  assert.deepEqual(instalmentAmounts(plan, [{ kind: 'pct', value: 10, reason: 'Sibling' }]), [630, 450]);
});

test('dates move by local months and stop at the month end; the year label moves on', () => {
  assert.equal(monthsOn('2026-01-31', 1), '2026-02-28');
  assert.equal(monthsOn('2028-02-29', 12), '2029-02-28');
  assert.equal(monthsOn('2026-11-05', 3), '2027-02-05');
  assert.equal(nextYearLabel('2026-27'), '2027-28');
  assert.equal(nextYearLabel('2098-99'), '2099-00');
  assert.equal(nextYearLabel('Batch B'), 'Batch B');
});
