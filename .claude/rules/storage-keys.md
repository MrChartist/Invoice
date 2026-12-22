---
paths:
  - "src/lib/storage.ts"
  - "src/lib/localDb.ts"
  - "src/lib/idb-kv.ts"
  - "src/lib/backup.ts"
  - "src/lib/sync*.ts"
  - "src/lib/access.ts"
  - "src/lib/audit*.ts"
  - "src/lib/migrations.ts"
  - "src/lib/auth.ts"
  - "src/lib/vault.ts"
  - "src/lib/company-*.ts"
  - "src/lib/demo/**"
  - "src/components/onboarding/demo-company.ts"
  - "src/lib/keys/**"
---

# Storage keys: the full list

Moved word for word from `AGENTS.md`. Read before adding, reading or changing any storage key. Industry rounds 8 to 22 have their own rule files.

- `mrchartist_inv_*` (via `DB_PREFIX`): `clients`, `items_catalog`, `invoices`, `transactions`, plus the
  feature tables listed in `docs/ARCHITECTURE.md` (`vendors`, `purchases`, `recurring`, `doc_links`, `stock_moves`,
  `assets` …). Since schema v3 invoice/recurring sender snapshots hold `asset:<id>` for logo/signature; `getTable`
  resolves them, so read those tables through `getTable`/`localDb`, never raw JSON.
  Backup collects every `mrchartist_inv_*` key except device-local ones (PIN session, lockout, idle timer).
- `mrchartist_inv_settings` — multi-profile sender identities (array).
- `mrchartist_inv_template` — selected template id.
- `mrchartist_inv_auth` — hashed PIN credential of the Owner (legacy plaintext is migrated on first unlock). `theme` — light/dark.
- `mrchartist_inv_auth_users` / `mrchartist_inv_auth_guard_users` — local clerk/viewer users (hashed PINs) and their
  lockouts (6.21). Device-local, never in backups. Role checks: `can()` / `requireAccess()` in `src/lib/access.ts`
  (convenience access control, not security); new destructive data-layer calls should call `requireAccess`.
- `mrchartist_inv_companies` — device-local company registry (6.20); each company is its own IndexedDB database
  (`mrchartist_inv_kv`, `mrchartist_inv_kv__<id>`) with the same keys inside. A tab is pinned to the company whose
  database it opened (`activeCompanyId()`, QA7 G1): another tab's switch never changes it; the tab shows "This tab is on
  another company — reload" (`companyMoved()`, `CrossTabNotice`). Entries may carry `demo: true` + `from` (QA7 G2,
  additive, set only by `demo-company.ts`).
- Folder sync (5.7, `docs/features/sync.md`): `mrchartist_inv_sync_device` (device-local id/name), and per company
  `sync_state` / `sync_conflicts` / `sync_audit` (`SYNC_META_KEYS`: never in a backup, removed by restore/erase).
- `mrchartist_inv_lang` — device-local interface language (`en` default / `hi`, 5.4); never in backups. UI strings go
  through `t()` / `useT()` (`src/i18n/`, how-to + Hindi glossary in `docs/features/i18n.md`).
- Phase 7 company data (backed up and synced like every `mrchartist_inv_*` key):
  `mrchartist_inv_audit_archive_<0001…>` — MCA edit-log archive segments (WP-7, `AUDIT_ARCHIVE_PREFIX` in `audit.ts`;
  validated on restore, never edited in place); `mrchartist_inv_year_end` — reviewed year-end checklist steps per FY
  (WP-7); `mrchartist_inv_closing_stock` — report-time closing-stock source `{mode?, opening?, entries}` (WP-2). When
  valuation is on, closing-stock journals (year-end wizard class "Year-end closing stock") are netted off it in every
  statement (`loadStockValuer` → `netOfStockJournals`), so stock is never counted twice; use `loadStockValuer()` for
  any P&L / balance sheet so Books, the Gateway and ratios agree.
- Device-local viewing preferences, outside the `mrchartist_inv_` prefix (never backed up or synced):
  `mrchartist_report_prefs` (F12 report options per report) and `mrchartist_report_period` (shared report period,
  Alt+F2); `mrchartist_tally_terms` (Gateway "Tally terms"); POS counter prefs `mrchartist_pos_printer`, `mrchartist_pos_scale`
  (weighing-scale profile) and `mrchartist_pos_keys` (function-key overrides, 8E).
  `mrchartist_report_views` / `mrchartist_report_pack` (8G saved
  views and month-end pack schedule). `mrchartist_inv_save_choice` (editor split-Save choice) is in `DEVICE_LOCAL_KEYS`.
  `mrchartist_plus_one_tap` (phone "+" opens a new invoice
  directly, 8H) and `mrchartist_demo_pending` (wizard "explore with sample data" across the Demo-company reload, 8H).
  Rounds 2–3: `mrchartist_statement_prefs` (statement style + ageing strip, R2-A), `mrchartist_display_prefs` (text size /
  contrast / motion, applied before first paint by `public/theme-init.js`, R2-C), `mrchartist_kot_printers` (KOT printer
  per kitchen station, R3-A), `mrchartist_editor_layout` (live-preview toggle, R3-C) and `mrchartist_checklist_default`
  (practice-desk default checklist, R3-C); `mrchartist_pos_branch` (POS "This counter is branch", R4-B).
  `mrchartist_ageing_prefs` (Receivables Aging tab: age by due / bill date, user slabs, interest column; PENDING 34).
  iOS PL: `mrchartist_sidebar` (`rail` / `full`: the tablet-and-up sidebar collapsed to its icon rail).
  UX-L1: `mrchartist_tidy_menu` (company ids that answered the one-time "Tidy my menu" card, comma-separated).
  Round 20 (R20-A): `mrchartist_tally_keys` (`off` / `on` / `on:collapsed` — the "Tally keys" switch; absent → decided once:
  off on a fresh device, on for a device used before) and `mrchartist_tally_layout` (`prime` / `erp9` key layout). Key
  rows live in ONE registry `src/lib/keys/registry.ts` (labels in `keys-r20a`); screens handle rows with
  `useKeyActions(scope, { [rowId]: fn })`, never a new keydown listener; first paint holds only `src/lib/keys/stub.ts`
  (its `KEY_CLAIMS` is generated: `tests/keys-stub.test.ts`). Notes and the B–D API: `docs/features/tally-keys.md`.
  Round 6 (R6-A): `mrchartist_help_strips` ("About this tab" strips on / off), `mrchartist_whats_new_seen` (last What's-new
  version shown), `mrchartist_feedback_draft` (unsent "Report a problem" draft), `mrchartist_tips_seen` /
  `mrchartist_tips_off` (one-time screen tips). R6-B: `mrchartist_demo_pending` may carry `id|business_type|pack,pack`
  (a plain id still reads).
- Round 6 company data: `mrchartist_inv_setup_progress` — object `{skipped, hidden_at?, byUser?}` (R6-A1 setup checklist v3;
  top level = the owner's; QA7 G10 `byUser[<local user id>]` = each clerk's own skips / Hide;
  backed up, synced as a singleton, not audited, `TABLE_ACTIONS` `doc.create`; done-ness is derived from data).
  R6-C3 table `import_runs` (one row per import run of every kind; backed up, synced, audited, in `TABLE_ACTIONS` and the
  open-export schema; the checklist's import step reads it). R6-C4 compliance rows carry `downloaded_at` (portal file
  downloaded, survives reload); only a filled filed date counts as filed. Vendor payment allocations may carry
  `opening_bill_id` (settles a supplier opening bill, R6-C2).
- 8H company data: `business_type` / `modules` on the settings object (shop mode, absent = full), tables `business_loans`
  and `currency_rates`; finer user rights live on the device-local user record (`rights`, never backed up).
- Rounds 2–5 company data (backed up and synced; each registered in `backup.ts`, `access.ts` `TABLE_ACTIONS`,
  `audit-edits.ts` and, when dated / numbered, `sync-engine.ts`; rows in `docs/ARCHITECTURE.md`):
  R2-A `payment_terms`, `collection_notes`, `write_off_recoveries` + objects `reminder_settings`, `collection_settings`;
  R2-B `batch_runs`, `proposal_snippets`; R2-C `notes_to_accounts`, `deferrals`, `packing_lists`, `package_types`;
  R3-A `dining_areas`, `dining_tables`, `table_orders`, `modifier_groups` + object `restaurant_settings`;
  R3-B `work_types`, `project_tasks`, `retainers` + objects `project_settings`, `quiet_settings`;
  R3-C `gst_portal_files`, `dsc_register`, `client_checklist` + object `checklist_template`;
  R4-A `production_orders`, `qc_results`, `recall_notices`, `landed_cost_vouchers` + object `qc_settings`;
  R4-B `gift_vouchers`, `branch_prices`, `transfer_requests` + object `gift_voucher_settings`;
  R4-C `lut_register`, `export_irms`, `export_incentives`, `export_writeoffs`, `recycle_bin` (backed up, **not synced**,
  no `TABLE_ACTIONS` entry) + object `bin_settings`;
  R5-A `sales_channels`, `channel_skus`, `marketplace_imports`, `settlements`, `eco_credits`, `marketplace_returns`;
  R5-B `consignment_notes`, `gta_options`, `vehicles`, `trips`, `ra_measurements`, `boq_coefficients`;
  R5-C `fee_plans`, `fee_runs`, `common_credit_runs`, `donations`, `form_10bd_filings`, `form_10be`, `properties`,
  `leases`, `security_deposits`. Settings fields `industry_packs`, `npo_admin_accounts`, `npo_accumulated`.
  New `series_counters` series: `FCN` (financial credit notes), `PKL`, `WO`, `LCV`, `GV`, `TRQ`, `LR`, `TRP`, `DON`. Additive record fields come by
  declaration merging in each package's types file (`src/types/{sales-r2,contacts,books-r2,restaurant,service-r3,docs-r3,production-r4,stores-r4,trade-r4,marketplace-r5,transport-works-r5,institutions-r5}.ts`),
  e.g. `InvoiceRecord.annexure` / `delivery_proof` / `table_order_id`, `Client.doc_defaults` / `contacts`,
  `TimeEntry.work_type_id / task_id / retainer_id / retainer_period` (R2-A's `payment_terms`, `note_kind` … sit in
  `src/types/invoice.ts`). New `InvoiceRecord` keys must also go into `RECORD_KEYS` and `normalizeRecord`.
