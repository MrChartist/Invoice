---
paths:
  - "src/lib/prof/**"
  - "src/components/prof/**"
  - "src/lib/prof-rules.ts"
  - "src/types/*-r14*.ts"
  - "tests/ps-*.test.ts"
---

# Round 14: professional firms

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/prof-r14.md`.

- Round 14 (professional firms) company data: names in `src/lib/prof/ps-shared.ts` (PS-A tables `engagements` (series
  `ENG`), `conflict_checks`, object `prof_settings`; `CMV` reserved for PS-B), all backed up and synced; settings `prof_kind` /
  `prof_sub` (a profile under business type `services` + `service_kind: 'professional'`, packs `practice` / `cafirm` / `legal` /
  `design` / `media` / `svcexport` / `partners` — desk tabs on `/time`, mounted by file name through `import.meta.glob` over
  `components/prof/*Desk.tsx`; `PACK_OF_TYPE` / `PACK_ROUTES` unchanged). The firm form is the annual pack's entity type
  (`notes_to_accounts.entity_type`), never a second field. A matter IS a project cost centre with `CostCentre.ps`. Rights and
  audit labels are registered at runtime by `src/lib/prof/ps-registry.ts`: **every module that writes a Round 14 table must
  `import './ps-registry'`** (`tests/ps-registry.test.ts`). Round 14 invoice snapshots live under ONE record key `ps`
  (`R14_RECORD_KEYS`, spread into `R9_RECORD_KEYS`; per-line particulars in `ps.lines[lineId]`) — never add keys; pure-agent
  disbursement lines carry `charge_head_id: 'rule33'`. Write-downs are derived from `bill_refs` (`ps-writedown.ts`), never a
  per-entry table; a WIP write-off stamps `TimeEntry.ps.wo` / `PurchaseRecord.ps.wo` (the Unbilled list leaves them out).
  Rule values in `src/lib/prof-rules.ts` (lazy only, `tests/ps-rules.test.ts`). Notes and the B–D API: `docs/features/prof-r14.md`.
