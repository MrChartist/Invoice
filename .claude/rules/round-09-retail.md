---
paths:
  - "src/lib/retail/**"
  - "src/components/retail/**"
  - "src/lib/retail-rules.ts"
  - "src/types/*-r9*.ts"
  - "tests/rt-*.test.ts"
---

# Round 9: retail

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/retail-r9.md`.

- Round 9 (retail) company data: names in `src/lib/retail/rt-shared.ts` (12 tables of RT-A … RT-E, object
  `retail_settings`, series `URD`, `ALT`, `SVC`, `KAR`), all backed up and synced; record / line fields in
  `src/types/retail-r9.ts` (kept by `R9_RECORD_KEYS` / `R9_LINE_KEYS`). Rights and audit labels are registered at runtime by
  `src/lib/retail/rt-registry.ts`: **every module that writes a Round 9 table must `import './rt-registry'`**
  (`tests/rt-registry.test.ts`). Retail profile = business type `kirana` + `settings.retail_kind` + packs `pharmacy` /
  `apparel` / `electronics` / `jewellery` (one desk tab each on `/inventory`; `PACK_OF_TYPE` / `PACK_ROUTES` unchanged).
  Rule values in `src/lib/retail-rules.ts` (lazy only). `PurchaseLine.free_qty`: stock = paid + free, cost spread over
  both, GST / ITC on the paid value (`readPurchaseLines` `quantity` / `paidQty` / `freeQty`, docs/features/retail-r9.md).
