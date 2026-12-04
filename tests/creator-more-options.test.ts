/**
 * UX-L6 (docs/prd/ux-arrangement.md, lane "Editor default vs advanced"): the editor at rest shows the customer, the items
 * and the total with one split Save and one Preview; the rest sits under "More options", which opens by itself when the
 * document already holds a value there (nothing a saved document carries is ever hidden).
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ecoAtTop, moreOptionsFilled, type MoreDefaults, type MoreDoc } from '../src/components/creator/more-options.ts';

const DEF: MoreDefaults = { notes: 'Thank you.', terms: 'Pay in 14 days.', roundOn: true, inclusive: false, senderState: '27', senderHasGstin: true, taxEnabled: true };
const doc = (over: Partial<MoreDoc> = {}): MoreDoc => ({
  notes: 'Thank you.', terms: 'Pay in 14 days.', shipping: 0, other_charges: 0, discount_rate: 0, gst_mode: 'CGST_SGST',
  doc_type: 'INVOICE', place_of_supply: '27', round_off_enabled: true, ...over,
});
const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');

test('a fresh document has nothing under More options, so the block stays closed', () => {
  assert.deepEqual(moreOptionsFilled(doc(), DEF, true), []);
  // IGST because the buyer is in another State is what the place of supply implies, not a choice.
  assert.deepEqual(moreOptionsFilled(doc({ place_of_supply: '29', gst_mode: 'IGST' }), DEF, true), []);
  // A company whose default rate is 0 starts without GST: that is not a value either.
  assert.deepEqual(moreOptionsFilled(doc({ gst_mode: 'NONE' }), { ...DEF, taxEnabled: false }, true), []);
  // Bills of supply carry no GST treatment of their own.
  assert.deepEqual(moreOptionsFilled(doc({ doc_type: 'BILL_OF_SUPPLY', gst_mode: 'NONE' }), DEF, true), []);
});

test('each collapsed section opens the block when the document holds a value there', () => {
  const cases: [Partial<MoreDoc>, string][] = [
    [{ notes: 'Deliver to gate 2' }, 'notes'],
    [{ terms: 'Advance only' }, 'notes'],
    [{ payment_schedule: [{ id: 'a', label: 'Deposit', due_date: '2026-12-03', percent: 50 }] as MoreDoc['payment_schedule'] }, 'schedule'],
    [{ shipping: 120 }, 'charges'],
    [{ other_charges: 15 }, 'charges'],
    [{ charges_taxable: true }, 'charges'],
    [{ discount_rate: 5 }, 'discount'],
    [{ tcs_enabled: true }, 'tax'],
    [{ tds_enabled: true }, 'tax'],
    [{ supply_type: 'EXPORT_LUT' }, 'tax'],
    [{ price_includes_tax: true }, 'tax'],
    [{ round_mode: 'up' }, 'tax'],
    [{ round_off_enabled: false }, 'tax'],
    [{ gst_mode: 'SINGLE' }, 'tax'],
    [{ gst_mode: 'IGST' }, 'tax'], // IGST inside the State: overridden by hand
    [{ eco_gstin: '27AAICA3918J1CT' }, 'eco'],
    [{ attachments: [{ id: 'x', name: 'po.pdf' }] as unknown as MoreDoc['attachments'] }, 'attachments'],
  ];
  for (const [over, section] of cases) assert.ok(moreOptionsFilled(doc(over), DEF, true).includes(section as never), `${JSON.stringify(over)} → ${section}`);
  // The operator box only counts where it lives under More options.
  assert.deepEqual(moreOptionsFilled(doc({ eco_gstin: '27AAICA3918J1CT' }), DEF, false), []);
  // A company that prices tax-inclusive by default: inclusive is the default, not a value.
  assert.deepEqual(moreOptionsFilled(doc({ price_includes_tax: true }), { ...DEF, inclusive: true }, true), []);
});

test('the e-commerce operator box leads the form only with the marketplace pack', () => {
  assert.equal(ecoAtTop(['marketplace']), true);
  assert.equal(ecoAtTop([]), false);
  assert.equal(ecoAtTop(['transport', 'works']), false);
});

test('one Save (split) and one Preview: the header repeats neither, the picker became the Save menu', () => {
  const head = src('components/creator/CreatorHeader.tsx');
  assert.doesNotMatch(head, /onSave|onPreview|saveDraft|paneToggle/, 'the header holds New and Close only');
  const page = src('pages/InvoiceCreator.tsx');
  assert.doesNotMatch(page, /data-save-choice|<SelectField/, 'no separate after-save picker');
  assert.doesNotMatch(page, /TemplatePicker|AttachmentsPanel|AdvancedTaxPanel|PaymentScheduleCard/, 'the gallery and the advanced parts are not mounted by the page at rest');
  assert.equal((page.match(/data-editor-preview/g) ?? []).length, 1, 'one Preview in the summary card (the phone bar has its own)');
  assert.match(page, /dock === 'side' &&/);
  assert.match(page, /dock === 'bar' && <MobileSaveBar/);
  const split = src('components/creator/SaveSplit.tsx');
  assert.match(split, /className=\{cn\('join'/, 'a connected bar from the button system');
  assert.match(split, /data-save-opt=\{id\}/);
  for (const k of ['save', 'print', 'whatsapp', 'new', 'draft']) assert.match(split, new RegExp(`\\['${k}', `), k);
  // The remembered choice is still the device-local A4 key.
  assert.match(page, /setSaveChoice\(choice\)/);
});

test('More options mounts its fields only while open; the template is one "Design" row', () => {
  const more = src('components/creator/MoreOptions.tsx');
  assert.match(more, /\{open && \(/);
  for (const part of ['<PaymentScheduleCard', '<ChargesFields', '<GstTreatmentField', '<AdvancedTaxPanel', '<AttachmentsPanel', 'data-r3c-section="notes"', '<GstExtrasFields eco="more"']) assert.ok(more.includes(part), part);
  const summary = src('components/creator/SummaryPanel.tsx');
  assert.doesNotMatch(summary.slice(0, summary.indexOf('export function ChargesFields')), /aria-label=\{tr\('summary\.(shipping|otherCharges|extraDiscount|gstTreatment)'\)\}/, 'the summary shows sums, not those inputs');
  const row = src('components/creator/DesignRow.tsx');
  assert.match(row, /<TemplatePicker \/>/);
  assert.match(row, /templateById\(templateId\)\.name/);
});

test('section titles carry no numbers ("2 · Parties" without a 1): UX-L8 dropped them from every language file', () => {
  const keys = ['editor.parties', 'editor.items', 'editor.notesTerms', 'meta.card'];
  for (const f of ['en-pages', 'hi', 'gu', 'mr', 'ta']) {
    const text = src(`i18n/${f}.ts`);
    for (const k of keys) {
      const m = text.match(new RegExp(`'${k.replace('.', '\\.')}': '([^']*)'`));
      assert.ok(m, `${f}: ${k}`);
      assert.doesNotMatch(m![1], /^\d+ · /, `${f}: ${k} = ${m![1]}`);
    }
  }
  assert.doesNotMatch(src('i18n/areas/editor.ts'), /cfTitle: '\d+ · /);
  assert.doesNotMatch(src('components/creator/more-options.ts'), /noNum/);
});
