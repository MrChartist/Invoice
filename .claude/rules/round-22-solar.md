---
paths:
  - "src/lib/solar/**"
  - "src/components/solar/**"
  - "src/lib/solar-rules.ts"
  - "src/types/*-r22*.ts"
  - "tests/so-*.test.ts"
---

# Round 22: solar rooftop installers, EPC contractors & PM-KUSUM pump vendors

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/solar-r22.md`.

- Round 22 (solar rooftop installers, EPC contractors & PM-KUSUM pump vendors) company data: names in
  `src/lib/solar/so-shared.ts` (R22-A table `solar_jobs` (`doc.create`, dated by the booking `date`), object
  `solar_settings` (`settings.manage`, audited on save, a singleton; absent = nothing solar — `soDefaultsFor`); D reserves
  `solar_work_orders`), all backed up and synced. Settings `solar_kind` (`rooftop` / `epc` / `pumps` / `multi`): a wizard
  card, not a business type — business type `contractor` with EXPLICIT `modules` and `industry_packs` ∪ `solar` (+ `works`,
  `kusum`). Desk tab `solar` on `/time` (`alsoPacks` `kusum`), views in `components/solar/*View.tsx` (never tabs) drawn from
  `SolarDesk.tsx`'s props (`SoViewProps`: load nothing in a view that the desk already loads). Billed / received state of a job is derived from live documents with
  `so.job_id`, never stored. Rights and audit labels are registered at runtime by `src/lib/solar/so-registry.ts`: **every
  module that writes a Round 22 table must `import './so-registry'`**, and so do `sync-engine.ts` and
  `trust/recycle-bin.ts` (`tests/so-registry.test.ts`). Round 22 invoice snapshots live under ONE record key `so`
  (`R22_RECORD_KEYS`, spread into `R9_RECORD_KEYS`) — never add keys. Build group `f-solar`. Rule values in
  `src/lib/solar-rules.ts` (lazy only, date-keyed, `verified` per row, `tests/so-rules.test.ts`). CA ids `SO1`–`SO37`.
  Shipped in 3.3.0: A (jobs, quote, 70:30 contract via `so-split.ts`, the editor's `SolarContractPanel`, paper part
  `SolarSplit`) and B (Money / Subsidy views); C (installation record `so-install.ts`, handover pack `so-handover.ts`, 5-year CMC on `amc_contracts` linked
  to the job, optional CMC provision, off by default) shipped in Round 23; D moved on. One bridge `so-issue-io.ts` (quotation, "Bill job"
  through ONE `saveMany` then `applyAdvance`, job advances). A job advance is taxed on the service share only:
  `AdvanceInput.share` → `AdvanceTax.share`, and `advanceMovements` reports the taxable value of that share (11A / 11B).
  Notes: `docs/features/solar-r22.md`.
