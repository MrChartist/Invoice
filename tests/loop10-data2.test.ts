/**
 * Loop 10, batch 3, lane `data2` (the batch 3 `data` lane's "Left" list):
 *  1. a Tally import records an `import_runs` row (kind `tally`), so the setup checklist's import step closes;
 *  2. the CSV invoice import writes new clients before the invoices: a refused clients write saves no invoice;
 *  3. an Rx photo on a held POS bill (`pos_held`) is a used file ("Clean up unused files" keeps it), and the held
 *     cart keeps the prescription and its photo until it is recalled.
 */
import './helpers/shim.ts';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { TALLY_FIXTURE } from './tally-fixture.ts';
import { setActorProvider } from '../src/lib/access.ts';
import { getTable, writeRaw } from '../src/lib/storage.ts';
import { parseTallyXml, planTallyImport } from '../src/lib/tally-import.ts';
import { applyTallyImport, loadExistingBooks } from '../src/lib/tally-import-apply.ts';
import { loadImportRuns } from '../src/lib/import-openings.ts';
import { readChecklistInputs } from '../src/lib/checklist-steps.ts';
import { createLocalSink } from '../src/lib/importers.ts';
import { ATTACHMENT_OWNER_TABLES, referencedAttachmentIds } from '../src/lib/attachments.ts';
import { POS_HELD_KEY, loadHeld, parseHeld, saveHeld } from '../src/lib/pos-hold.ts';
import type { InvoiceRecord } from '../src/types/invoice.ts';

beforeEach(() => {
  resetStorage();
  setActorProvider(null);
});

const plan = () => planTallyImport(parseTallyXml(TALLY_FIXTURE), loadExistingBooks(), { booksBegin: '2025-04-01' });

test('1. a Tally import records one import run (kind tally) and the checklist counts it', () => {
  assert.equal(readChecklistInputs().facts.importRuns, 0);
  const res = applyTallyImport(plan(), { fileName: 'DayBook.xml' });
  const runs = loadImportRuns();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].kind, 'tally');
  assert.equal(runs[0].file_name, 'DayBook.xml');
  assert.equal(runs[0].errors, res.failed.length);
  assert.ok(runs[0].created > 0, 'masters and vouchers created are counted');
  assert.equal(readChecklistInputs().facts.importRuns, 1, 'the import step is done');
  applyTallyImport(plan());
  assert.equal(loadImportRuns().length, 2, 'one row per run; the file name is optional');
  assert.equal(loadImportRuns()[1].file_name, undefined);
});

test('1. a Tally import that rolls back records no run', () => {
  const pl = plan();
  const broken = { ...pl, groups: [...pl.groups, { name: '', parent: 'nope', parentIsPrimary: false, primary: 'INDIRECT_EXPENSES' }] } as typeof pl;
  assert.throws(() => applyTallyImport(broken, { fileName: 'x.xml' }));
  assert.equal(loadImportRuns().length, 0);
});

const inv = (id: string, no: string, party: string): InvoiceRecord =>
  ({ id, invoice_number: no, issue_date: '2026-05-10', doc_type: 'TAX_INVOICE', status: 'Pending', client: { name: party, gstin: '' }, items: [], total: 100 }) as unknown as InvoiceRecord;

test('2. CSV invoices: a refused clients write saves no invoice (clients are written first)', () => {
  const ls = globalThis.localStorage;
  const realSet = ls.setItem.bind(ls);
  ls.setItem = (k: string, v: string) => {
    if (k.endsWith('_clients')) throw new DOMException('full', 'QuotaExceededError');
    realSet(k, v);
  };
  try {
    assert.throws(() => createLocalSink().invoices([inv('i1', 'INV/FY26-27/0001', 'New Party')]));
  } finally {
    ls.setItem = realSet;
  }
  assert.equal(getTable('invoices').length, 0, 'the report says the slice failed: nothing was saved');
  assert.equal(getTable('clients').length, 0);
  // the same rows go through once the store accepts them
  assert.deepEqual(createLocalSink().invoices([inv('i1', 'INV/FY26-27/0001', 'New Party')]), ['i1']);
  const c = getTable<{ id: string; name: string }>('clients');
  assert.equal(c.length, 1);
  assert.equal(getTable<InvoiceRecord>('invoices')[0].client.id, c[0].id);
});

const photo = { id: 'att-rx-1', name: 'rx.jpg', mime: 'image/jpeg' as const, size: 10, added_at: '2026-05-10T10:00:00Z' };
const cart = {
  id: 'h1', held_at: '2026-05-10T10:00:00Z', total: 10,
  items: [{ id: 'l1', name: 'Alprazolam', quantity: 1, rate: 10, amount: 10 }],
  rx: { patient: 'Asha', doctor: 'Dr Rao', image_id: photo.id },
  attachments: [photo],
};

test('3. a held POS bill keeps its prescription and Rx photo, and the photo counts as used', () => {
  assert.ok((ATTACHMENT_OWNER_TABLES as readonly string[]).includes('pos_held'));
  const [h] = parseHeld(JSON.stringify([cart]));
  assert.deepEqual(h.rx, cart.rx);
  assert.deepEqual(h.attachments, [photo]);
  saveHeld([h]);
  assert.deepEqual(loadHeld()[0].attachments, [photo]);
  assert.ok(referencedAttachmentIds().has(photo.id), '"Clean up unused files" keeps it');
  writeRaw(POS_HELD_KEY, JSON.stringify([{ ...cart, attachments: 'junk', rx: 'junk' }]));
  const [bad] = loadHeld();
  assert.equal(bad.attachments, undefined);
  assert.equal(bad.rx, undefined);
  assert.equal(referencedAttachmentIds().has(photo.id), false);
});
