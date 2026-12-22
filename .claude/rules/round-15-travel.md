---
paths:
  - "src/lib/travel/**"
  - "src/components/travel/**"
  - "src/lib/travel-rules.ts"
  - "src/types/*-r15*.ts"
  - "tests/tv-*.test.ts"
---

# Round 15: travel, tour & events

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/travel-r15.md`.

- Round 15 (travel, tour & events) company data: names in `src/lib/travel/tv-shared.ts` (R15-B table `travel_bookings`,
  object `travel_settings`), all backed up and synced; settings `travel_kind` (a profile under business type `services` +
  `service_kind: 'travel'`, packs `travel` / `events` — desk tab `trips` on `/time`). A trip / event IS a project cost
  centre with `CostCentre.tv`; billed state is derived from `line_ref`, never stored. Rights and audit labels are registered
  at runtime by `src/lib/travel/tv-registry.ts`: **every module that writes a Round 15 table must `import './tv-registry'`**.
  Round 15 invoice snapshots live under ONE record key `tv` (spread into `R9_RECORD_KEYS`) — never add keys; pass-through
  bookings reuse the pure-agent `charge_head_id: 'rule33'`. A supplier bill tagged to a 5 % tour-operator trip has ITC
  unticked; claiming it needs an audited reason. Rule values in `src/lib/travel-rules.ts` (lazy only, date-keyed).
  R15-A: party netting posts receipts with the existing `exchange_purchase_id` marker + `method: 'netting'`
  (`src/lib/netting.ts`, `Vendor.client_id`); audit appends are coalesced per task — call `audit.flush()` before reading the
  raw audit key outside `audit.ts`. Notes: `docs/features/travel-r15.md`.
