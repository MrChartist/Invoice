/** "Close my day": one place for the day's figures, the cash count, the counter's Z report and the backup. */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { backedUpOn, closeDayText, counterOpen } from '../src/lib/close-day.ts';

const s = { day: '2026-12-23', sales: 500, bills: 2, cash: 300, upi: 200, bank: 0, udhaar: 0, expenses: 50, cashInHand: 1000 };

test('the summary carries the count only when the cash was counted', () => {
  assert.doesNotMatch(closeDayText(s, 'Asha', null), /counted/);
  assert.match(closeDayText(s, 'Asha', { counted: 1000, difference: 0 }), /Cash counted: ₹1,000\.00 \(tallies\)$/);
  assert.match(closeDayText(s, 'Asha', { counted: 950, difference: -50 }), /\(short ₹50\.00\)$/);
  assert.match(closeDayText(s, 'Asha', { counted: 1010, difference: 10 }), /\(excess ₹10\.00\)$/);
});

test('the counter is open while today has a live POS bill and no Z report', () => {
  const bill = { pos: {}, issue_date: s.day, status: 'Paid' };
  assert.equal(counterOpen(s.day, [bill], []), true);
  assert.equal(counterOpen(s.day, [bill], [{ day: s.day }]), false);
  assert.equal(counterOpen(s.day, [{ ...bill, status: 'Cancelled' }, { issue_date: s.day }], []), false);
});

test('a backup counts for the local day it was made', () => {
  assert.equal(backedUpOn(s.day, new Date(2026, 11, 23, 0, 30).toISOString()), true);
  assert.equal(backedUpOn(s.day, new Date(2026, 11, 22, 23, 30).toISOString()), false);
  assert.equal(backedUpOn(s.day, null), false);
  assert.equal(backedUpOn(s.day, 'junk'), false);
});
