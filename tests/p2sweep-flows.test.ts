/** LOOP §7 P2 sweep, flows: leftovers of the batch 3 flows lane (scripts/flow-walk.mjs walks them in the built app). */
import './helpers/shim.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { proformaState, quoteState, wasConverted } from '../src/lib/quote-status.ts';
import { tilesT } from '../src/i18n/areas/extras.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('the document preview joins the dialog stack (html[data-modal], Escape only when it is the top dialog)', () => {
  const p = src('components/preview/InvoicePreview.tsx');
  assert.match(p, /const unstack = pushModal\(token\);/);
  assert.match(p, /if \(!isTopModal\(token\)\) return;/);
  assert.match(p, /unstack\(\);/);
});

test('a proforma converted to an invoice reads "Converted" (derived from the link), like a quotation', () => {
  const links = [{ from_id: 'pf', relation: 'converted' }, { from_id: 'q', relation: 'revised' }];
  assert.equal(wasConverted('pf', links), true);
  assert.equal(wasConverted('q', links), false);
  assert.equal(proformaState({ id: 'pf', doc_type: 'PROFORMA', status: 'Sent' }, links), 'Converted');
  assert.equal(proformaState({ id: 'pf', doc_type: 'PROFORMA', status: 'Cancelled' }, links), null);
  assert.equal(proformaState({ id: 'pf2', doc_type: 'PROFORMA', status: 'Sent' }, links), null);
  assert.equal(proformaState({ id: 'pf', doc_type: 'INVOICE', status: 'Sent' }, links), null);
  assert.equal(quoteState({ id: 'pf', status: 'Sent', due_date: '2099-01-01' }, links), 'Converted', 'quotations unchanged');
  assert.match(src('pages/Transactions.tsx'), /proformaState\(inv, links\) \? \(\s*<StatusBadge status=\{stateLabel\('Converted'\)\} tone=\{quoteTone\('Converted'\)\} \/>/);
});

test('Recurring "New schedule" with no customers offers "Add customer"', () => {
  assert.match(src('components/recurring/RecurringEditor.tsx'), /\{!clients\.length && <Link to="\/clients\?new=1" className=\{controls\.link\} data-rec-add-client>\{actT\('addClient'\)\}<\/Link>\}/);
});

test('the phone Save says "Save" for a plain save (the long document name stays its accessible name)', () => {
  const s = src('components/creator/SaveSplit.tsx');
  assert.match(s, /const main = !big && choice === 'save' \? t\('common\.save'\) : full;/);
  assert.match(s, /aria-label=\{main === full \? undefined : full\}/);
  // the bar's total label styles no longer reach the Save button's label
  const css = src('pages/InvoiceCreator.module.css');
  assert.doesNotMatch(css, /^\.mobileBar span \{/m);
  assert.match(css, /^\.mobileBar > div > span \{/m);
});

test('the Dashboard tile says "To collect" like the menu (Hindi "लेना बाकी")', () => {
  assert.equal(tilesT.en.receivables, 'To collect');
  assert.equal(tilesT.hi.receivables, 'लेना बाकी');
});
