---
paths:
  - "src/lib/logistics/**"
  - "src/components/logistics/**"
  - "src/lib/logistics-rules.ts"
  - "src/types/*-r19*.ts"
  - "tests/lg-*.test.ts"
---

# Round 19: freight forwarders, customs brokers (CHA), courier franchisees & 3PL warehouses

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/logistics-r19.md`.

- Round 19 (freight forwarders, customs brokers (CHA), courier franchisees & 3PL warehouses) company data: names in
  `src/lib/logistics/lg-shared.ts` (R19-A table `lg_jobs` (dated by `date`, `doc.create`, series `JOB` — `JOB/FY26-27/0001`,
  branch prefix `JOB-BOM`), object `logistics_settings` (`settings.manage`, audited on save, a singleton; absent = nothing
  logistics — `lgDefaultsFor` fills what is not stored); R19-D table `lg_manifests` (one row per account customer × month,
  dockets inside, dated by the month end, `doc.create`; `lg_storage` was cut at the R19-D cap — not registered)),
  all backed up and synced. **A job is a `lg_jobs` row, never a cost centre**; documents point at it by `lg.job_id`.
  Settings `logistics_kind` (`forwarder` / `cha` / `courier` / `warehouse` / `multi`): a wizard card, not a business type —
  business type `transport` with EXPLICIT `modules` (the transport preset ∪ `time`; unregistered drops `gst`) and an
  EXPLICIT `industry_packs` list from `logistics` / `customs` / `courier` / `warehouse` (the R5-B `transport` pack only when
  "We also run our own lorries" is ticked). Desk tab `shipments` on `/time` (`TIME_TABS`, mounted by file name through
  `import.meta.glob` over `components/logistics/*Desk.tsx`; views in `&view=`: A `jobs` / `rates`; B `billing` / `costing`,
  C `customs`, D `agents` / `courier` (listed only with the `courier` pack) / `reports` — views, never tabs); the R14 `exportsvc` tab takes `logistics` in
  `alsoPacks`; `PACK_OF_TYPE` / `PACK_ROUTES` unchanged. Rights and audit labels are registered at runtime by
  `src/lib/logistics/lg-registry.ts`: **every module that writes a Round 19 table must `import './lg-registry'`**, and so do
  `sync-engine.ts` and `trust/recycle-bin.ts` (`tests/lg-registry.test.ts`). Round 19 invoice snapshots live under ONE
  record key `lg` (`R19_RECORD_KEYS`, spread into `R9_RECORD_KEYS`) — never add keys; pure-agent recoveries reuse
  `charge_head_id: 'rule33'`, the SAC sits in `hsn`, each line's head in `lg.heads[lineId]`. Build group `f-logistics`
  (`vite.config.ts`, `familyRe('logistics', 'logistics-rules', 'logistics-r19', 'lg-registry')` — the registry a lazy leaf):
  engines in `src/lib/logistics/` import only first-paint modules, `logistics-rules.ts` and each other; shared lazy code
  goes through bridges `lg-*-io.ts` (≤ 4: issue / tax / books / recv). Batch billers (month-end jobs, courier manifests)
  use `localDb.invoices.saveMany`; a manifest's billed state is derived from `lg.manifest_id` (undo = cancel the bills).
  R19-D agents are vendors with `Vendor.lg` + `client_id`; an agent's bill keeps its foreign amount in `PurchaseRecord.lg.fx`
  (booked in ₹); agent netting reuses the R15-A markers on foreign-currency receipts with `realised_rate` = the bill's rate,
  and `exchangeSettled` values such a row at that rate. R19-C adds no table: a disbursement is a `purchases` expense with
  `lg.on_behalf` (0 %, no ITC, pure agent, billable; billed while a live invoice line's `bill_refs` names it), a duty
  deposit an advance with `pass_through` + `lg.job_id` (applied by the existing `advance_id` row), through the one C
  bridge `lg-recv-io.ts`; B's "Bill job" bills them through `billExtras` (`disbCharges`, billed by row via `bill_refs`). Rule values in `src/lib/logistics-rules.ts` (lazy only, date-keyed, keyed rows
  read with `keyedAt`, `tests/lg-rules.test.ts`); GTA rates, the intermediary rule, TDS sections and Act labels stay in
  their own files, read through `lg-tax-io.ts`. CA ids `LG1`–`LG44` (`LG` sits before `G` in every CA-id regex). R19-B: job bills via `lg-issue-io.ts`
  (one `saveMany`; regimes `lg-regime.ts`; C / D add lines only through `billExtras` in `lg-bill.ts`); a POS-96 document with
  `lg.regime: 'export_freight'` and a valid client GSTIN is B2B, not EXP, in `gst-reports.ts` / `einvoice.ts` (LG15). Notes:
  `docs/features/logistics-r19.md`.
