---
paths:
  - "src/lib/trade/**"
  - "src/components/trade/**"
  - "src/lib/trading-rules.ts"
  - "src/types/*-r8*.ts"
  - "tests/tr-*.test.ts"
---

# Round 8: trading

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/trading-r8.md`.

- Round 8 (trading) company data: names in `src/lib/trade/tr-shared.ts` (tables / objects of all three packages, series
  `TCL`, `PDR`, `ARR`, `PAT`, `IND`), all backed up and synced; record / line fields in `src/types/trade-r8.ts` (kept by
  `R8_RECORD_KEYS` / `R8_LINE_KEYS`). Their `TABLE_ACTIONS` rights and audit labels are registered at runtime by
  `src/lib/trade/tr-registry.ts` (kept off first paint): **every module that writes a Round 8 table must
  `import './tr-registry'`** (`tests/tr-registry.test.ts`). Trade profile = business type `wholesale` + packs
  `distributor` / `commodity` / `agency` (tabs on `/distribution`). Agency (arhatiya) sales post as normal sales and the
  bikri patti journal moves them to the principal; principals' goods sit in `consignment` godowns outside stock costing.
