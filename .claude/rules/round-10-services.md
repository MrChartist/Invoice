---
paths:
  - "src/lib/services/**"
  - "src/lib/service-rules.ts"
  - "src/types/*-r10*.ts"
  - "tests/sv-*.test.ts"
---

# Round 10: services

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/services-r10.md`.

- Round 10 (services) company data: names in `src/lib/services/sv-shared.ts` (SV-A tables `appointments`,
  `service_staff`, `commission_plans`, `staff_payouts`, `payer_claims` (series `CLM`; `OPD` / `IPD` / `LAB` / `MEM` reserved),
  object `service_settings`), all backed up and synced; settings `service_kind` (profile under business type `services`,
  packs `clinic` / `salon` / `fitness` / `workshop` — desk tabs on `/time`; `PACK_OF_TYPE` / `PACK_ROUTES` unchanged).
  Rights and audit labels are registered at runtime by `src/lib/services/sv-registry.ts`: **every module that writes a
  Round 10 table must `import './sv-registry'`** (`tests/sv-registry.test.ts`). Round 10 document snapshots live under ONE
  record key `sv` and ONE line key `sv` (`src/types/services-r10.ts`, appended to `R9_RECORD_KEYS` / `R9_LINE_KEYS`) —
  never add keys. A 0% line with `sv.exempt` is reported in its own Table 8 column (exempt / nil / non-GST); without it,
  nil-rated as before. Rule values in `src/lib/service-rules.ts` (lazy only, `tests/sv-rules.test.ts`). Notes:
  `docs/features/services-r10.md`.
