/**
 * Loop 10 (einv lane): e-Invoice schema 1.1 / e-Way bill JSON regressions.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildEInvoice } from '../src/lib/einvoice.ts';
import { buildEway } from '../src/lib/eway.ts';
import { preflightEway, validateEInvoice } from '../src/lib/einvoice-validate.ts';
import { invoice, item, sender } from './einvoice-fixtures.ts';

const NOW = new Date(2025, 5, 20);

test('e-Invoice: credit-note preceding invoice sits in RefDtls.PrecDocDtls (schema 1.1), not at the top level', () => {
  const { payload } = buildEInvoice(invoice({ doc_type: 'CREDIT_NOTE', invoice_number: 'CN/FY25-26/0001' }), {
    preceding: [{ no: 'inv/fy25-26/0001', date: '2025-06-01' }],
  });
  assert.deepEqual(payload.RefDtls, { PrecDocDtls: [{ InvNo: 'INV/FY25-26/0001', InvDt: '01/06/2025' }] });
  assert.equal('PrecDocDtls' in payload, false);
  const issues = validateEInvoice(payload, undefined, { now: NOW });
  assert.ok(!issues.some((i) => i.code === 'PRECEDING_DOC'));
});

test('e-Invoice: item description follows its own line when an unselected optional line is left out', () => {
  const rec = invoice({
    items: [
      item({ id: 'opt', name: 'Optional extended warranty', optional: true, selected: false }),
      item({ id: 'main', name: 'Laptop', quantity: 2, rate: 50000 }),
    ],
  });
  const { payload } = buildEInvoice(rec);
  assert.equal(payload.ItemList.length, 1);
  assert.equal(payload.ItemList[0].PrdDesc, 'Laptop');
  assert.equal(payload.ItemList[0].AssAmt, 100000);
});

test('e-Invoice: negative net other charges go to ValDtls.Disc (the IRP rejects a negative OthChrg)', () => {
  const rec = invoice({ other_charges: -50 });
  const { payload } = buildEInvoice(rec);
  assert.equal(payload.ValDtls.OthChrg, undefined);
  assert.equal(payload.ValDtls.Disc, 50);
  assert.equal(payload.ValDtls.TotInvVal, 1130);
  const issues = validateEInvoice(payload, undefined, { now: NOW });
  assert.ok(!issues.some((i) => i.code === 'OTHCHRG_NEG' || i.code === 'SUM_TOTAL'), JSON.stringify(issues));
});

test('e-Way: the sender PIN and city fields are used when the address text has no PIN', () => {
  const s = { ...sender, companyAddress: '12 Dalal Street, Fort', city: 'Mumbai', pin: '400001' };
  const { bill, assumptions } = buildEway(invoice({ sender: s, items: [item({ quantity: 10, rate: 10000 })] }));
  assert.equal(bill.fromPincode, 400001);
  assert.equal(bill.fromPlace, 'Mumbai');
  assert.ok(!assumptions.some((a) => a.code === 'FROM_PLACE_GUESS'));
});

test('e-Way: a saved ship-to without a State keeps the buyer State (never state code 0) and its own city', () => {
  const rec = invoice({
    items: [item({ quantity: 10, rate: 10000 })],
    ship_to: { name: 'Acme godown', address: 'Plot 4, MIDC, Bhiwandi', zip: '421302', state_code: '' },
  });
  const { bill } = buildEway(rec);
  assert.equal(bill.actToStateCode, 27);
  assert.equal(bill.toPincode, 421302);
  assert.equal(bill.toPlace, 'Bhiwandi');
});

test('e-Way: an EXPORT_LUT invoice is an export even with a State place of supply, and its port ship-to PIN is kept', () => {
  const rec = invoice({
    supply_type: 'EXPORT_LUT',
    gst_mode: 'IGST',
    place_of_supply: '27',
    client: { name: 'Globex LLC', company: 'Globex LLC', email: '', address: '1 Main St, Dubai', city: 'Dubai', zip: '', gstin: '', state_code: '' },
    items: [item({ quantity: 10, rate: 10000 })],
    ship_to: { name: 'JNPT', address: 'Jawaharlal Nehru Port, Nhava Sheva, Uran', city: 'Uran', zip: '400707', state_code: '27' },
  });
  const { bill, assumptions } = buildEway(rec);
  assert.equal(bill.subSupplyType, 3);
  assert.equal(bill.toGstin, 'URP');
  assert.equal(bill.toStateCode, 99);
  assert.equal(bill.actToStateCode, 27);
  assert.equal(bill.toPincode, 400707);
  assert.ok(!assumptions.some((a) => a.code === 'EWAY_EXPORT_PORT'));
  // Zero-rated under LUT is not "exempt goods": no "e-Way bill may not be needed" hint.
  const r = preflightEway(rec, { now: NOW });
  assert.ok(!r.warnings.some((w) => w.code === 'EWB_EXEMPT'), JSON.stringify(r.warnings));
});

test('e-Way: an export without a port ship-to asks for one and keeps PIN 999999', () => {
  const rec = invoice({
    place_of_supply: '96',
    gst_mode: 'IGST',
    client: { name: 'Globex LLC', company: 'Globex LLC', email: '', address: '1 Main St, Dubai', city: 'Dubai', zip: '123456', gstin: '', state_code: '' },
    items: [item({ quantity: 10, rate: 10000 })],
  });
  const { bill, assumptions } = buildEway(rec);
  assert.equal(bill.toPincode, 999999);
  assert.ok(assumptions.some((a) => a.code === 'EWAY_EXPORT_PORT' && /verify with your CA/.test(a.message)));
});
