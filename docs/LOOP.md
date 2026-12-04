# Completion loop: work queue

A self-paced loop works through this file, one item per tick, top to bottom. Each tick:

1. Read this file and `AGENTS.md`. Take the **first unchecked item** (`- [ ]`). If it is marked `BLOCKED`, take the next.
2. Read the item's sources (PRD section, feature note, code) and check in `src/` that it is still open. If it is already
   done, tick it with a one-line note naming the file that does it, and move to the next item in the same tick.
3. Build it to the spec, inside the item's size cap. Follow every Critical Rule in `AGENTS.md` (local-first, no Tailwind,
   snapshotting, FY numbering, type system, button system, no em dash, registries, help topic per tab, lazy rule files).
4. Verify: `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` (runs `postbuild`), `npm run check:size`.
   All green or the item is not done. Fix what you broke; never skip, disable or loosen a test or a budget to get green.
5. Tick the item (`- [x]`) with the commit-level note (what, where, sizes, cuts), add a `docs/PROGRESS.md`-style line to
   the item's feature note, commit on `claude/beautiful-keller-ynjsfx`, push.
6. If the item cannot be finished in this tick, commit the green part, split the rest into a new unchecked item directly
   below, and push. If it cannot be finished at all (needs the owner, a CA answer, a network call), mark it
   `BLOCKED: <reason>` and move on.

**Stop** when every item is ticked or `BLOCKED`, or after two ticks in a row that could not reach green.

## Queue

### 0. Baseline
- [x] `npm install`; typecheck, lint, test, build, check:size all green. Two tests broke with the calendar (today
      2026-12-03), fixed in the tests only: `ps-disb` reports the bill's own month (`periodForDate`), `integrity-review`
      dates its credit note before the resale. Baseline: initial JS 180.0 / 185 kB, entry 91.6 / 100, **core
      3,273.3 / 3,300 kB (room 26.7 kB, below the 29 kB Round 22 needs, so R22-P runs: target at least -2.3 kB)**, Hindi
      pack 392.6 / 400 kB (room 7.4 kB against R22's 7 kB), lazy-leaves 19.2 / 20, lazy-leaves-ui 27.7 / 28. 4,325 tests.

### 1. Docs truth (`PENDING.md` is stale)
- [x] Done: `PENDING.md` re-swept 3 Dec 2026 (new §1 summary with today's bundle and CA counts: 806 items / 207 ★,
      176 `verified: false` rows; §2.1 rows 1–8 closed with the file that does each; §6 note), `ROADMAP.md` status
      line now names Rounds 19–21, PERF-7, the iOS interface and Round 22. `BETA_GUIDE.md` §8 was already fixed (#15).
      Original item: re-sweep `docs/PENDING.md` against `src/`: Round 19 is built (`src/lib/logistics/`), Round 21 is built, rows 3,
      6, 10, 16–25, 27–29, 34–39, 41, 45–49, 52 say done. Rewrite §1 summary and §2 so only open rows remain; add
      Round 22 as the top row. Fix the `ROADMAP.md` status line (PENDING #15) and `BETA_GUIDE.md` §8.

### 2. Round 22: solar installers, EPC and KUSUM (`docs/prd/round-22.md`)
- [x] **R22-P** done as PERF-8 (`docs/qa/performance.md`): core 3,273.3 → **3,267.3 kB (−6.0, target −2.3)**, room
      **32.7 kB**; first paint 180.0 → 179.7, entry 91.6 → 91.3. Lever: namespace objects of mixed static + dynamic
      imports (PERF-7's named next candidate): `ledger/load.ts` + load-neutral `import()` made static. Pack-gated
      imports kept lazy (their tests read the source). Rule-source side table not retried (PERF-7 measured ≈ 0).
- [x] **R22-A1** profile card, packs, `solar_settings`, `so-registry`, `solar-rules.ts`, `f-solar` build group, desk shell,
      help topic, Ctrl+K titles, `tests/so-registry.test.ts`.
- [x] **R22-A2** jobs: `solar_jobs`, stages, pipeline view, CFA expected. Done with A1: core 3,267.3 → 3,276.0 kB
      (+8.7 vs A cap 8: A3/A4 takes the PRD's A cuts); first paint unchanged 179.7; tests 4,341 green.
      `docs/features/solar-r22.md` A section and the AGENTS.md paragraph written now.
- [x] **R22-A3/A4** `cfaFor` + `kitKwp`, quote view + "Make quotation" (`so-issue-io.ts`), `soSplit` / `applyContract`,
      editor `SolarContractPanel`, e-Way note, `SolarSplit` paper part; tests so-cfa, so-split, so-eway (4,353 green).
      Cuts 1 + 2 taken (demo rows, quotation print block). Core 3,276.0 → 3,283.7 kB; room 11.3 < 15 → C, D move.
- [x] **R22-B** job bill (`saveMany`) + advances, subsidy and loan tracker, money pipeline + bell gate, DISCOM fees.
      Done: `billJob` / `receiveJobAdvance` (GST on the service share, `AdvanceTax.share`), Money + Subsidy views; cuts 1 + 2
      taken (bell, DISCOM fees). Core 3,283.7 → 3,289.3 kB (+5.6, cap 7); tests so-bill, so-subsidy; 4,361 green.
- [x] BLOCKED (moved to Round 23 by the PRD stop rule, room 11.3 kB < 15) **R22-C** installation record, handover pack print, 5-year CMC, CMC provision (off by default).
- [x] BLOCKED (moved to Round 23, room < 22) **R22-D** C&I EPC 70:30 on RA bills, KUSUM work orders + batch bills, statutory list, job profit
      (whole D moves out if room < 22 kB after C).
- [x] Round 22 close-out: e2e steps (PRD §7, A + B; C / D steps move with their packages) in `tests/e2e/smoke.mjs`:
      839 checks pass (9 solar); `verify:offline` passes; `WHATS_NEW` 3.3.0 + `package.json` 3.3.0; `CA_REVIEW.md` §22
      built / moved note; `ROADMAP.md` status. Core 3,289.2 kB, first paint 179.7, Hindi pack 396.0.

### 3. QA round on Round 22
- [x] Audit Round 22 the way QA round 25 audited fuel (`docs/prd/qa-round-25.md` shape): money twice / never, GST split,
      registry and backup coverage, sync, recycle bin, Hindi, phone width. Write `docs/prd/qa-round-26.md`, fix every
      W-item that is code, re-verify.
      Done: `docs/prd/qa-round-26.md` W1–W6 (P0 double bill, P1 advance-edit share, discount / inclusive split, kit
      tagging; P2 advances column, delete guard) fixed; `tests/qa26-solar.test.ts`; 4,366 green; core 3,290.1 kB.

### 4. Open backlog rows still open in code
- [x] Already done in code (`hs-units-import.ts`): PENDING #2 society unit import (CSV / XLSX, `import_runs` kind `society_units`).
- [x] Already done in code (`deleteUnit` (`hs-units-save.ts`)): PENDING #4 society unit delete through `setTable` (recycle bin).
- [x] Already done in code (`hs-tariff.ts`): PENDING #5 `per_inlet` / `per_lifted_unit` in the billing engine (form field exists; check the engine).
- [x] Already done in code (`ComplianceView.tsx`): PENDING #7 manpower compliance proof attachments (`AttachmentsPanel`).
- [x] Already done in code (`localDb.ts` cancelled-booking guard): PENDING #8 deleting a travel cancellation's credit note: refuse or un-cancel.
- [x] Already done in code (`folioToBill`): PENDING #9 hotel check-out: "Bill the folio" from Reservations / night audit.
- [x] Already done in code (`EwayDispatchFrom.tsx`): PENDING #11 garments e-Way "dispatch from" on the invoice e-Way dialog.
- [x] Already done in code (`pos-serving.ts`): PENDING #12 customer display "Now serving" on the POS display.
- [x] Already done in code (`tv-annexure.ts`): PENDING #13 travel ticket annexure page + CSV of statement differences.
- [x] Already done in code (`cn-realty-extras.ts`): PENDING #14 realty desk broker commission (194H) + follow-up reminders.

### 5. Whole-app polish
- [x] Production build + Playwright walk of the 15 most-used screens (Dashboard, editor, preview / PDF, Transactions,
      Clients, Receivables, Books, GST, Inventory, POS, Settings, Login, Expenses, Recurring, Help) at 390 px and
      1440 px, light and dark: console errors, overflow, text < 12 px, contrast. Fix what is found.
      Done with `node scripts/ui-shots.mjs --audit` (new flag: console / page errors, sideways scroll, text < 12 px,
      contrast < 4.5 sampled through a canvas so `color-mix()` resolves) on 14 screens × 390 / 1440 × light / dark /
      high contrast (84 views) + Login (4): no errors, no sideways scroll, no low contrast. One fix: Dashboard top-items
      count `× n` was 11.7 px (`small`), now `--text-xs`.
- [x] Invoice output check: every one of the 26 templates renders a GST invoice, an export invoice and a credit note
      to PDF without clipping; amount in words and totals match. Fix what is found.
  Done: `npm run check:templates` (`scripts/template-walk.mjs`, against dist/) renders 78 papers (26 templates × GST
  invoice, LUT export in USD, credit note) in the preview and downloads one PDF each: no text outside the paper, no
  clipped text, no page errors, amount in words = total everywhere. Fixed: credit notes printed the bank block, a
  "Scan to pay" UPI QR and a due date (all layouts); the GST Tax Invoice and Compact Receipt layouts had no Rule 46
  LUT endorsement (shared `parts/lut-line.ts`); the LUT date printed as raw ISO; the GST layout labelled a credit /
  debit note number "Invoice No.". Guard: `tests/template-output.test.ts`.
- [x] Final: `PENDING.md`, `PROGRESS.md` and this file agree; open the PR only if the owner asks.
  Done: PENDING §1 / bundle line / row 1 and a PROGRESS row for this branch match the queue (Round 22 A + B shipped,
  C / D in Round 23, bundle on `337d3fb`). No PR opened: waiting for the owner.

## 6. Ten-lane batches (owner, 3 Dec 2026: "appoint a 10-agent and keep working in a loop")

Each batch runs 10 agents in parallel, one lane each, in isolated worktrees on local branches `loop10-<lane>`. The
coordinator merges every branch into `claude/beautiful-keller-ynjsfx`, runs the full gate (typecheck, lint, test,
build, check:size, e2e, check:templates), pushes, and starts the next batch with the lanes that still find defects.
A lane that comes back with nothing twice in a row is retired. Stop when every lane is retired.

Lanes: `calc` (invoice maths) · `gstr` (GSTR-1 / 3B) · `einv` (e-Invoice / e-Way JSON) · `paper` (printed documents)
· `books` (accounts consistency) · `data` (backup / import / recycle bin) · `a11y` (keyboard, labels, dialogs) ·
`mobile` (375 px on every route) · `money` (receivables, payments, credit notes) · `perf` (core reclaim for Round 23).

- [x] Batch 1 (10 lanes, stopped early). Merged 8 lanes, 44 fixes: calc 5, gstr 5, einv 7, paper 7 (walk now covers
  debit note, quote, proforma, challan, bill of supply, 40 lines, Hindi, 80 mm), books 4, data 6, a11y 5, money 5;
  2 older tests aligned with intended changes. Stopped `mobile` and `perf`: every worktree had been cut from `602da61`
  (master), not this branch, so no lane saw Round 22 and `perf` measured the wrong baseline. Gate green (4,438 tests,
  e2e). Core 3,292.6 kB.

### Arrangement from batch 2 on (Fable review, 3 Dec 2026)

- Worktrees start from this branch's HEAD; every agent's first step is `git merge-base --is-ancestor <HEAD> HEAD`
  or abort. At most 3 agents at once (4 CPUs). Node-only lanes run their own tests + typecheck, never a build.
- Lane = empty when it has no P0 / P1 fix (wrong money / tax, data loss, blocked task); two empty batches retire it.
  "Not fixed" items are triaged each batch into: next batch, PENDING §3 (owner), `CA_REVIEW.md`, or dropped.
- Budget: the loop's own ceiling is core 3,285 kB (room kept for Round 23); first-paint files frozen unless net-zero;
  no new lucide icons; new helpers go in existing lazy modules (`lazy-leaves-ui` is full). `check:size` after each merge.
- File owners (others report, not edit): `crossdoc` books.ts / invoice-calc.ts · `exports` gst-reports / einvoice /
  eway / gstr-json · `money` localDb / receivables / advances · `perf` vite.config / scripts/vite-* · `ui` Modal / CSS.
- Retired after batch 1: `calc` (rest needs CA / owner). Merged: `gstr` + `einv` → `exports`; `a11y` + `mobile` →
  `ui`; `books` → `crossdoc`. New: `stock`, `packs`, `flows`.

- [x] Batch 2a: `perf` alone (core reclaim ≥ 15 kB, `lazy-leaves-ui` ≥ 2 kB, no behaviour change), merge, measure.
  Done as PERF-9 (`docs/qa/performance.md`): core 3,293.4 → 3,265.6 kB (−27.8; preload lists skip files the importer
  already loads statically), `lazy-leaves-ui` 28.0 → 22.4 kB (shared leaves only). First paint, entry, Hindi unchanged.
- [x] Batch 2b: `crossdoc`, `money`, `exports`, `stock`, `packs` (node-only, 3 at a time), merged smallest diff first.
  Gate after all five: 4,515 tests, e2e green, 249 template renders clean; first paint 179.9 → 180.2 kB (money's
  delete / receipt / reminder checks sit in first-paint modules; correctness over the freeze, noted), core 3,280.3 kB.
  - [x] `crossdoc` (5 P1): negative other charges posted signed; customer TDS booked on the receipt that clears an
    invoice after a part credit note (ledger, receipt stamp, Tally XML); cancel refused while a live credit / debit note
    hangs on the invoice; debit-note rates before GST. `tests/crossdoc-loop10.test.ts`. CA: XD1–XD3.
  - [x] `money` (6 P1): money on a since-cancelled bill held on account; GST-free advances apply to a Bill of Supply;
    receipt "balance after" nets credit notes; recycle-bin restore cannot reuse an advance; converted proformas not
    chased twice; delete refused while a live note is linked. `tests/loop10-money-2b.test.ts`. CA: XD4–XD5.
  - [x] `exports` (2 P1 + 3 P2): 3B-vs-books recon nets supplier-note ITC; GSTR-1A B2CS cess; Table 12 UQC aliases;
    value-only credit notes carry no HSN quantity; `NOTE_ON_CANCELLED` error. `tests/exports-loop10b.test.ts`. CA: XD6–XD11.
  - [x] `stock` (5 P1 + 2 P2): unselected optional / alternative kit lines no longer issue components; tracking, expiry
    and MRP gates skip unselected lines; free units on a bill count as billed against the GRN; bill serial checks
    match by `item_id` and base unit; stock ageing after negative stock; shortfall warning. `tests/loop10-stock.test.ts`.
  - [x] `packs` (7 P1): society funds / mutuality count bills only; fuel shift counts live sales net of that shift's
    credit notes; agri set-offs refuse cancelled and net credited input bills; prof client money capped at the due
    after credit notes; services lab / IPD / OPD / claims and repair jobs bill again after their bill is cancelled
    (state derived from live documents, warranty parts issued once); logistics agent notes net credit notes.
    `tests/packs-loop10.test.ts`. CA: XD12–XD13.
  - Carry-over to the next batch (P2): write-off row on a cancelled bill still credits the party in books; Books "Net
    GST payable" ignores supplier notes (needs a net figure beside the gross one 9C reads); GSTR-9 HSN keeps its own
    `toUqc`; interest / late fees count draft credit notes (`creditNotesFor`); interest runs on bills marked Paid with
    no payment rows; `collections.receiptsByParty` should use `movedNoCash`; realised rate settable on a write-off row;
    3B Table 5 NONGST row always 0; zero-tax RCM purchase in 3.1(d); e-Way doc type for a debit note; BulkCollectDialog
    balance without credit notes (display); "Add client" label (regional packs key on the English text); stock:
    trade `lotIssues` reads `goods_returned` only, GRN status assumes the bill line keeps the GRN unit; packs: Claims /
    Workshop / Devices UI still gate on stored ids, manpower `billMonth` saves in a loop and `mp-tds-recv` counts drafts,
    zero-margin travel booking shows unbilled, `lg-costing` counts drafts / quotes, works deduction on a cancelled RA
    bill, marketplace "owed" ignores credit notes, solar due ignores TDS, `localDb.payments.record` on a cancelled bill.
- [x] Batch 3: `ui`, `paper`, `flows`, `data` (build lanes on one shared prebuilt dist/, rebuilds serialised).
  - `ui`: absorbed by the UX lanes L1–L8 below.
  - [x] `data` (4 P1): per-company backup file names, rotation and last-backup stamp (`lastBackupKey`, `backupFileTag`;
    the main company keeps its names and key); folder sync merges `series_counters` marks upward (a deleted number is
    never issued again); Forgot-PIN and "Erase this device" erase every other company's database (no PIN-less company
    left). `tests/loop10-data-3*.test.ts`. Left: Tally import writes no `import_runs` row; CSV import writes invoices
    before clients; held POS Rx photos not in `ATTACHMENT_OWNER_TABLES`; `deleteCompany` leaves device-local leftovers.
  - [x] `carry` (15 of 16 carry-over items): ledger / P&L leave out write-offs on cancelled bills; Books shows GST payable
    net of supplier notes (`netPayableNet`, 9C keeps the gross); GSTR-9 Table 18 shares `hsnLineQty` and nets supplier
    notes (CA XD14); interest skips draft notes and unpaid "Paid" bills; promises kept only by money (`movedNoCash`); no
    realised rate on write-offs; payments refused on a cancelled bill; nil-rated RCM bills to Table 5 (CA XD15); e-Way
    debit note `OTH`; trade lots read the link reason; manpower `saveMany`; logistics / works / solar / travel fixes.
    Skipped: 3B Table 5 NONGST (no purchase-line marker; owner). Coordinator kept draft arrears notes in the manpower
    TDS receivable (QA20 V6 e2e). Gate: 4,536 tests, e2e green; first paint 180.3, core 3,281.3 kB.
  - [x] `data2`: Tally imports write an `import_runs` row (`ImportRunKind`); CSV invoice import saves clients first;
    held POS bills keep their Rx details and photo (`pos_held` in `ATTACHMENT_OWNER_TABLES`); deleting a company or
    erasing the device removes its device-local leftovers (`forgetCompanySync`, `lastBackupKeyOf`, tidy-menu id).
  - [x] `paper` (1 P0, 3 P1, 1 P2, Rule 46): band headers print the supplier address / GSTIN / PAN; export place of
    supply "96 (Other Countries)" (`posText`); the 80 mm roll prints the rate per slab (`rateLines`); every A4 paper
    has "For <supplier> / Authorised signatory" (`SignatureBlock`); bilingual Hindi title only under its own title.
    The template walk now fails on a missing supplier GSTIN, signatory, export POS or roll rate. Coordinator tightened
    the signatory row and copy banner so a nearly full bill with copy labels stays one page per copy (e2e).
    Left: shipping bill / port not printed and letterhead artwork hiding the GSTIN (owner, PENDING §3); GST layout
    has no "Less: TDS"; roll "Scan to pay" on a paid bill; IGST multi-rate slab table; refund voucher POS 96.
  - [x] `flows` (1 P0, 2 P1): the first invoice after the wizard no longer says "Add your business details first"
    (the boot-time draft is rebuilt from the saved settings); empty POS / table order point to "Add your first item"
    and `/inventory?new=1` opens the item form; the phone backup banner sits above the editor's Save bar and Save keeps
    its label. `npm run check:flows` (`scripts/flow-walk.mjs`, 50 checks: freelancer, kirana, restaurant, GST
    documents, backup / restore / switch company, Hindi, phone bar). Left (P2): preview not in `modal-stack`, default
    terms say 14 days while the wizard sets 15 / 30, a converted proforma stays "Sent", Recurring needs a customer
    first, long phone Save label, Dashboard tile word "Receivables", Tables header scrolls at 375 px.
- [x] Whole-app usability arrangement (owner, 3 Dec 2026: "arrange the whole app in the best possible way ... make it
  user-friendly"): Fable design review of navigation, per-business-type defaults, tab consolidation, Settings, plain
  names, first run and next steps, empty states, editor default vs advanced fields; becomes its own lanes (own files,
  old URLs redirect, help topics kept, nav shell must not grow) ahead of batch 3, whose `ui` lane it absorbs.
  Plan and owner decisions: [`prd/ux-arrangement.md`](prd/ux-arrangement.md). Lanes (exclusive files there):
  - [x] UX-L5 first run: 6 group cards + search (English / Hinglish / Hindi), accountant link, kinds on step 2 (every
    old card / kind saves deep-equal settings, 300+ walks in `tests/onboarding-kinds.test.ts`), checklist counts the
    wizard + one "Next step", demo as one line. Core +3.4, Hindi +1.3 kB.
  - [x] UX-L6 editor: at rest 30 inputs / 58 buttons → 12 / 15; one split Save (choices in its menu) + one Preview;
    "More options" (opens itself when the document has values there); one Design row; section numbers fixed. Core +3.2.
  - [x] UX-L4 Settings: 8 sections (My business, Invoice defaults, Items & prices, What I use, Display & language,
    Backup & companies, Users & security, Advanced) with collapsible parts (`Fold`); every old `?tab=` id redirects
    (`settingsSection`), phone heights 10,598 → 1,332 px (defaults), 9,374 → 1,086 (features); F11 / Tally-screen /
    Ctrl+K display / shared-backup links moved to the new sections; `tests/settings-sections.test.ts`.
  - [x] UX-L3 tabs: one `TabStrip` (5 visible + More, `tab-fit.ts`), 13 pages converted, GST exports in one Download
    menu, `ui-tabs` chunk group; `tests/tab-strip.test.ts`, `tests/e2e/tab-links.mjs`. Gate after L3 + L4: 4,473 tests,
    e2e green, 249 template renders clean; first paint 179.8, core 3,275.1, Hindi 398.2 kB.
  - [x] UX-L1 nav: 6 groups + All tools (the Ctrl+K "Go To" list), owner-approved renames (en + hi), kirana no longer
    sees Tables / Routes / Manufacturing, GST / TDS / For your CA hidden until a GSTIN exists, one-time "Tidy my menu"
    card (`mrchartist_tidy_menu`). Rows: kirana 12 → 8, freelancer 13 → 8, restaurant 11 → 8, hotel 21 → 15; full
    unchanged. First paint −8 B, core +2.0 kB, Hindi +0.5 kB. Left for L2 / L8: bottom bar slot, palette type filter,
    old words in Ctrl+K titles / help.
  - [x] UX-L2 phone bar: Home · Invoices (POS for counter-only companies) · + · To collect · More; More opens a lazy
    searchable sheet (6 groups, All tools, Settings) sharing the "+" sheet's lazy import; floating banners hide while a
    dialog is open (`html[data-modal]`); `tests/phone-bar.test.ts`. Gate green, first paint 179.9, core 3,276.1 kB.
  - [x] UX-L7 headers: one primary button + "More actions" (`ui/HeaderActions.tsx`, in the `ui-tabs` group) on
    Invoices, Customers, Purchases, To collect, Items & stock, Books, Time; empty lists get one primary, one import and
    "Learn more" (`EmptyActions`); GST's period card under the tiles on a phone. First paint ±0, core +1.4, Hindi +0.2.
  - [x] UX-L8 words: Ctrl+K titles and help topics use the new names, old names stay as synonyms (`PAGE_OLD_NAMES`),
    Settings words land on the L4 sections, the palette leaves out pages the business type never uses
    (`offForBusiness`), editor section numbers and `noNum` gone. Hindi −8 B, core −0.9 kB.
- [x] BLOCKED Round 23 (R22-C, then D): core is 3,281.7 kB against the loop's 3,285 ceiling (needs ≥ 15 kB room); the
  lanes' correctness fixes used the room PERF-9 freed. Next step is another core reclaim, then Round 23.
- [x] Every lane ticked or retired: PR opened for the owner's review.

## 7. After the PR (owner, 4 Dec 2026: "keep going")

Commits keep landing on this branch, so PR #142 carries them. Same rules as §6 (pinned worktrees, at most 3 agents,
full gate after each merge).

- [x] PERF-10: core reclaim ≥ 15 kB under the loop ceiling (3,285 kB) with no behaviour change, and first paint back
  to ≤ 179.9 kB if it can be done without moving correctness checks out of the paths that need them.
  Done (f56fc5c): chunk / stylesheet files named `c[hash:7]` (vendor and `lang-*` keep names). Core 3,281.1 → 3,227.8 kB
  (−53.3), first paint 180.6 → 178.3, entry 90.0, Hindi 397.1. Notes: `docs/qa/performance.md` → PERF-10.
- [x] P2 sweep: the leftovers listed in §6 (paper, flows, data, packs, UI) that need no owner / CA answer.
  Done (d48ab67): stock (GRN billed quantity in base units), packs (claims read live bills, no double billing of a
  re-billed claim), flows (preview in the modal stack, converted proforma, Recurring Add customer, phone Save label,
  To collect tile), paper and data items; flow-walk checks for each. Native dialogs it left in ClaimsTab / DevicesDesk /
  WorkshopDesk are allow-listed in `tests/uxc-dialogs.test.ts` ("P2 sweep").
- [x] Round 23 = R22-C (installation record, handover pack, CMC) after PERF-10, then R22-D if room stays ≥ 15 kB.
  R22-C done (be9fb8f): C1–C4, CA note SO37, core +9.8 kB (PRD cap 7: the optional CMC provision was kept on
  purpose). R22-D DEFERRED (owner, 4 Dec 2026: "finish the work as soon as possible"): left for the next round,
  room ≈ 38 kB under the 3,285 ceiling.
- [x] UX-C consistency pass (owner, 4 Dec 2026: "review the UI/UX and make it consistent"): plan in
  `docs/prd/ux-consistency.md` (Fable). A0 contracts first, then lanes A–G as Opus agents; F merges last.
  Done: A0 contracts (`useAsk` / `useAskText`, `RowActions`, `Field`, filter-bar and column hooks, Page `tiles`),
  A frame and primitives, B lists, C money screens, D counter and stock, E reports and tax, G words (Customer /
  Supplier, sentence case), F editor, form dialogs and native dialogs in pack desks (F merged last, 6f52d2b); a
  Fable-reviewed polish lane for C / D / E (2ff46de). Guards: `tests/uxc-frame.test.ts`, `uxc-forms`, `uxc-dialogs`.
  Dialogs focus a field, else a non-destructive body button, else the title (R11); key menus (F10, Alt+Y, company)
  focus their first item so letter keys work. Core about +10 kB across all lanes (3,248.0 kB after every merge, first paint 178.2).
- [x] Final gate, docs (PENDING / PROGRESS / What's new) and the PR body updated.
  Gate green after every merge: tsc, lint (0 errors, 34 warnings), 4,652 tests, build, check:size (178.2 / 3,248.0),
  e2e, check:templates (249 renders, 0 issues), check:flows. What's new unchanged (3.3.0 entry; no version bump).
