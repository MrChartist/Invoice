---
paths:
  - "src/lib/**"
  - "src/pages/**"
  - "src/store/**"
  - "src/types/**"
---

# Contracts between modules, and known tech debt

Moved word for word from `AGENTS.md` ("Known tech debt").

- `src/` compiles with `strict: true`; `tests/` are typechecked too (`tsconfig.test.json`, non-strict —
  fixtures use partial records). ESLint `no-explicit-any` stays a warning.
- `react-hooks/set-state-in-effect` kept as a warning — the app's correct localStorage-hydration
  pattern triggers it; rewriting needs care.
- Purchases are read through the shared `readPurchase` + `splitLumpTax` (`purchase-normalize.ts`);
  `gst-reports`, `books` and `export-shared` only adapt the result to their own field names.
- Statutory values that change over time (B2CL threshold, GST slabs, TDS/TCS presets) live in
  `src/lib/tax-rules.ts`, keyed by effective date — add new values there, never overwrite old ones. Package rule files
  with the same shape stay out of first paint: `src/lib/eway-validity.ts` (R3-C), `src/lib/trade/trade-rules.ts` (R4-C),
  `src/lib/transport-works-rules.ts` (R5-B), `src/lib/r5c-rules.ts` (R5-C), `src/lib/trading-rules.ts` (R8-C: 206C(1) /
  206C(1F) / 194Q buyer test / RCM notified goods / composition alerts).
  Exception: GST interest / late-fee tables live in `src/lib/gst-penalties.ts` (same date-keyed shape) so they
  stay out of the early-loading notifications chunk, and payroll statutory values (EPF / ESI / PT / TDS u/s 192) live in
  `src/lib/payroll-rules.ts` (same shape) so the lazy payroll route does not grow the first-paint bundle.
- Recommended but not yet notified changes (57th GST Council …) are notes, never rule rows: `src/lib/pending-changes.ts`
  (R16-D4, lazy, shown by `components/ui/PendingNote.tsx` and Help → What's new). No rule file or reader imports it
  (`tests/pending-changes.test.ts`); on notification append the dated rule row and set the row's `notified`.
- Income-tax Act 2025 (from 1 Apr 2026): screens and exports label TDS / TCS sections and forms by the document /
  transaction date through `src/lib/ita2025.ts` (date-keyed, append-only); stored codes (`194C-1`, `26Q:2026-Q1` …)
  are never renamed.
- Industry packs (`src/lib/industry-packs.ts`): an explicit `settings.industry_packs` list wins, else the packs implied
  by `business_type`, else none. Pack screens are lazy, listed in `PACK_TABS`, and read nothing while their pack is off.
- Clearing bank accounts (`BankAccount.clearing`: marketplace settlements, "RA deductions clearing") are not real banks:
  cheque / e-payment / BRS pickers must use `pickableBankAccounts`, which never offers them.
- Recycle bin (R4-C4): deletes go through data-layer calls (`setTable` on a watched table, `localDb.invoices.remove`,
  `deleteVoucher`), which copy the row to `recycle_bin`; never delete by `writeRaw` or resurrect rows by hand. A
  deleted invoice / voucher number stays reserved in `series_counters`.
- Help (Round 6): **a new route or tab needs a help topic** in `src/lib/help/topics-*.ts` — `tests/help-registry.test.ts`
  walks every route, sidebar entry, GST / pack tab and every list in `src/pages/page-tabs.ts` (page tab lists live
  there; a new tab also needs its Ctrl+K title in `discover-r6-tabs.ts`). Open Help from anywhere with
  `openHelp(topic)` (`src/lib/help-event.ts`); F1 opens it except on `/pos` and in fields (R20-A: also on `/gateway`).
- Version (Round 6): `__APP_VERSION__` comes from `package.json`; **the newest `WHATS_NEW` entry
  (`src/lib/whats-new.ts`) must match the package.json version** (`scripts/check-whats-new.mjs` fails `postbuild`).
- Sample data goes only into the separate Demo company (`startDemoCompany` / `SampleDataChooser`), never a real one.
  The Demo company is identified by a durable marker, never by its name (QA7 G1/G2): `demo: true` on its registry entry
  AND `settings.demo_company: true` inside its own database, both written only by `demo-company.ts`. `loadDemoData`
  refuses (`not_demo_company`) unless `demoDatabaseOpen()` — `confirm` never bypasses it. The Demo company does not count
  as one of the user's companies (`realCompanies()`: Practice desk, All companies search).
- Dialogs (QA7 G3): every `Modal` registers in `src/lib/modal-stack.ts`; only the top one acts on Escape / Tab, and F1
  does nothing while an `[aria-modal]` dialog is open.
- Every lucide icon lands in the first-paint `vendor-ui` chunk: reuse an icon that is already imported somewhere
  instead of adding a new name.
- `/practice` reads other companies' databases through `peekCompliance` (`company-peek.ts`): a version-less,
  read-only open that aborts any upgrade, so a missing or older database is never created or upgraded. Keep it that way.
- `Godown.kind` (`src/types/stock.ts`) is a shared, append-only union (`'van' | 'expiry' | 'wip' | 'qc' | 'transit' |
  'site' | 'consignment' | 'used'`); `nonSaleableGodowns` (`godowns.ts`) treats expiry / wip / qc / transit / site /
  consignment as non-saleable (a sale line naming its agency lot `arrival_id` may still sell from consignment) — decide
  that for any new kind. R9: `'used'` (second-hand goods bought by exchange / buy-back, old gold) is **saleable**; a sale
  from it is flagged for the margin scheme (`usedGoodsGodowns`, RT-D3 / RT-E3).
- Batch issuing (R18 platform fix): `localDb.invoices.saveMany(list)` validates, numbers and holds each document exactly
  like `save` but writes the invoices table once (`save(x)` = `saveMany([x])[0]`); `issueBatch` uses it for service-only
  batches (stock batches still save one by one); so do the marketplace sales import, freight bills and agency
  commission bills (QA21 W10). Any new bulk writer must use it, never a loop of `save`. A society bill's place of supply
  is the building's State (`BatchContext.pos`, QA21 W2).
- Recurring schedules in draft mode create **unnumbered** drafts; the number is taken on issue (`numberOnIssue` in
  `localDb.ts`), so no gap reaches GSTR-1 Table 13. Drafts numbered before QA round 3 keep their numbers.
- Financial credit notes (`note_kind: 'financial'`, `FCN/FY…`, R2-A) carry no GST by default: GST / e-Invoice / e-Way
  readers skip them via `isNonGstFinancialNote` (`financial-note.ts`) — new GST outputs must do the same.
- Landed-cost vouchers (R4-A) reach the stock engine through `liveInputs()` (engine copies of bills / GRNs); readers
  that take raw bills (the editor margin chip, insights) do not see them yet.
- The bill / PO / GRN line editor sets `PurchaseLine.item_id` when a stock item is picked (WP-8) and the stock engine
  matches on it first; older lines (and typed names) still match by name + HSN, so keep that fallback.
- Alternate units: a line typed in another unit keeps quantity / rate as typed and snapshots `unit_factor` (invoice,
  bill / GRN / return, POS, stock move, stock transfer, stock journal and job-work lines); every stock reader must
  convert with `lineFactor` / `PurchaseLineCore.unitFactor` (`src/lib/units.ts`).
- Receipt rows that moved no money: `gift_voucher_id` (R4-B, settles against "Gift vouchers outstanding"),
  `deposit_adjustment_id` (R5-C6, settled from a security deposit), `ra_journal_id` (R5-B5, GST TDS / labour cess on
  an RA bill), `exchange_purchase_id` (R9, settled by the customer's old device / old gold on a URD purchase voucher —
  "Sundry creditors — exchange"), plus `write_off` and `advance_id`. (R9 COD cash tagged `rider_id` DID move: it posts to
  the "Cash with riders" ledger until the rider settles — not a no-cash row.) Every cash / bank reader (cash book, Today, bank reco, cash tally, payment
  modes, Z report, Tally / CSV receipts, collection lag) must skip them with the ONE predicate `movedNoCash(p)`
  (`src/lib/no-cash.ts`, imported via `advance-tax.ts`), never its own marker checks; `tests/no-cash-readers.test.ts`
  guards new readers.
- Credit notes are linked to invoices through the `doc_links` table; GSTR credit/debit-note sections
  treat them as standalone documents.
- A 4-6 digit PIN is a lock screen, not encryption of the stored data; optional vault mode (`src/lib/vault.ts`) encrypts the IndexedDB store at rest. Never write the `__vault__` record or sealed (`mcv1:`) values outside `storage.ts`.
- PERF-3: a big `invoices` table (≥ 128 rows) is stored in IndexedDB as `rows:<key>` head + `rows:<key>:<i>` chunks
  (IndexedDB version 4); the logical key / JSON is unchanged. Only `storage.ts` writes them (`company-peek.ts` reads
  them); the two layouts are exclusive, and if both exist boot merges them by `id` (chunk rows kept). **Any build with
  DB_VERSION ≥ 4 must read the `rows:` layout: a revert must never lower `DB_VERSION` or drop the reader.** For "did it change?" checks use `rawStamp(key)`, not `readRaw`
  (which builds the whole text of a chunked table). Notes: `docs/ARCHITECTURE.md` → Row-level storage.
- `.xlsx` is handled by our own minimal reader/writer (`src/lib/zip.ts` + `src/lib/xlsx.ts`, native
  `DecompressionStream`/`CompressionStream`): no `.ods`/encrypted/ZIP64 workbooks, no styles beyond a bold
  header row on export. Imports read the first non-empty sheet. Keep it out of the shell (dynamic import).
  Old `.xls`, HTML / XML `.xls`, OFX and QIF are read-only through `src/lib/statement-file.ts` (`docs/features/import.md`).
