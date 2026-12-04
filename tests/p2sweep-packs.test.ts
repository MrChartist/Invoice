/**
 * LOOP §7 P2 sweep, packs: the Claims / Workshop screens read a claim's billed state from its live bills (a cancelled
 * or deleted bill no longer makes it "billed"), as `billClaim` and the repair-job `loadJobs` already do.
 */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { claimLiveBills } from '../src/lib/services/sv-claims.ts';
import type { PayerClaim } from '../src/types/services-r10.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const claim = (o: Partial<PayerClaim>) => ({ id: 'c', number: 'CLM/1', ...o }) as PayerClaim;

test('claimLiveBills: only bills that still stand count (cancelled / deleted ones read as unbilled)', () => {
  const live = new Set(['p1', 'b1', 'r1']);
  assert.deepEqual(claimLiveBills(claim({ payer_invoice_id: 'p1', beneficiary_invoice_id: 'b1' }), live), { payer: 'p1', beneficiary: 'b1', rebill: undefined });
  assert.deepEqual(claimLiveBills(claim({ payer_invoice_id: 'pX', beneficiary_invoice_id: 'bX' }), live), { payer: undefined, beneficiary: undefined, rebill: undefined });
  assert.deepEqual(claimLiveBills(claim({ payer_invoice_id: 'pX', rebill_invoice_id: 'r1' }), live), { payer: undefined, beneficiary: undefined, rebill: 'r1' });
  assert.deepEqual(claimLiveBills(claim({}), live), { payer: undefined, beneficiary: undefined, rebill: undefined });
});

test('a rejected claim re-billed to the beneficiary is not billed a second time; a claim whose bills are cancelled can be deleted', async () => {
  const { resetStorage } = await import('./helpers/shim.ts');
  const { BUYER_MH, installSettings } = await import('./helpers/world.ts');
  const { localDb } = await import('../src/lib/localDb.ts');
  const { cancelDocument } = await import('../src/lib/documents.ts');
  const { billClaim, deleteClaim, loadClaims, rejectAndRebill, saveClaim } = await import('../src/lib/services/sv-claims.ts');
  resetStorage();
  installSettings();
  const insurer = localDb.clients.upsert({ name: 'Star TPA', gstin: BUYER_MH, state_code: '27' });
  const line = () => [{ id: `l${Math.random()}`, name: 'Surgery', type: 'Service', quantity: 1, rate: 8000, amount: 8000, tax_rate: 0, discount_percent: 0 }] as never;
  const c = saveClaim({ date: '2026-10-05', kind: 'health_tpa', payer_id: insurer, payer_name: 'Star TPA', beneficiary_name: 'Mrs Das', estimate: 8000, approved: 8000 } as never);
  const r = billClaim(c.id, line(), { approved: 8000, total: 8000 }, '2026-10-05');
  assert.ok(r.payer && !r.beneficiary);
  rejectAndRebill(c.id, 'Not covered', '2026-10-20');
  // the payer bill is cancelled, the re-bill stands: still billed
  assert.throws(() => billClaim(c.id, line(), { approved: 8000, total: 8000 }, '2026-10-21'), /already billed/);
  assert.throws(() => deleteClaim(c.id), /has bills/);

  const c2 = saveClaim({ date: '2026-10-05', kind: 'health_tpa', payer_id: insurer, payer_name: 'Star TPA', beneficiary_name: 'Mr Rao', estimate: 5000, approved: 5000 } as never);
  const r2 = billClaim(c2.id, line(), { approved: 8000, total: 8000 }, '2026-10-05');
  cancelDocument(localDb.invoices.getById(r2.payer!.id)!, 'Wrong patient');
  deleteClaim(c2.id);
  assert.equal(loadClaims().some((x) => x.id === c2.id), false, 'its bill cancelled, the claim can be deleted');
});

test('the Claims desk, the IPD claim picker and the Workshop split read live bills, not stored ids', () => {
  const cv = src('components/services-r10/ClaimsView.tsx');
  assert.doesNotMatch(cv, /c\.payer_invoice_id|c\.beneficiary_invoice_id/);
  assert.match(cv, /claimLiveBills\(c, live\)/);
  assert.match(src('components/services-r10/ClinicDesk.tsx'), /loadClaims\(\)\.filter\(\(c\) => !claimLiveBills\(c, live\)\.payer\)/);
  assert.doesNotMatch(src('components/services-r10/WorkshopDesk.tsx'), /\?\.payer_invoice_id/);
  // the Devices desk lists jobs through loadJobs, whose billed state already follows the live bill
  assert.match(src('components/retail-r9/DevicesDesk.tsx'), /loadJobs\(\)\.filter/);
});
