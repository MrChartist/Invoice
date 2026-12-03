# QA round 26: Round 22 (solar rooftop installers, EPC contractors, pump vendors)

Status: findings fixed in the same pass, with regression tests in `tests/qa26-solar.test.ts` (W1–W4, W6; the file does
not pass on `a8528dc`'s `src/`: `tagSolarItem` is new and every other test asserts the fixed behaviour). Baseline:
`a8528dc` (R22-A1/A2, A3/A4, B and the 3.3.0 close-out). R22-C and R22-D moved to Round 23 and are not audited.

Method: the spec (`docs/prd/round-22.md`, CA items SO1–SO36) and the notes (`docs/features/solar-r22.md`) were read
against `src/lib/solar/*`, `solar-rules.ts`, `types/solar-r22.ts`, `components/solar/*`, `parts/SolarSplit.tsx`, the
e-Way note, the advance share (`advances.ts`, `advance-tax.ts`) and the wizard / Features card. Money paths were walked at
the data layer: quote → quotation, job advance → edit on the Advances screen → Bill job (adjustment) → 11A / 11B, the
editor's Solar contract panel on discounted and GST-inclusive bills, job delete.

Severity: **P0** money or data wrong, data lost, security; **P1** a flow broken, an invariant broken, or a tax figure
wrong; **P2** friction, a working-paper figure off, cosmetic.

## 1. Summary

| # | Sev | Area | Finding | Fix | Test |
|---|---|---|---|---|---|
| W1 | P1 | Advance edit | Editing a solar job advance on the Advances screen (which passes no `share`) recomputed GST on the whole amount: 11A / 3.1(a) jumped from the service share to the full advance. | `saveAdvance` keeps `prev.tax.share` when the input has none. | W1 |
| W2 | P0 | Bill job | `billJob` threw when an advance adjustment failed **after** the invoice was written; the Money view kept "Bill job" enabled (no refresh on error) and a second click billed the job **twice**. Nothing in the bridge refused a job that already had a live bill. | `billJob` refuses a job with a live (non-quotation, non-draft) document ("cancel it first"); adjustment errors are collected in `failed` and shown with the saved message. | W2 |
| W3 | P1 | Solar contract panel | `contractGross` ignored line discounts (the split was on the list price), and applying the split on a bill typed GST-inclusive kept `price_includes_tax`, so the exclusive shares were treated as inclusive (GST taken out of them again). | Line value after its discount; `applyContract` returns `price_includes_tax: false` and the panel patches it. | W3 |
| W4 | P1 | Kit kWp | The quote reads kWp from the kit's module components (`StockItem.so`), but no screen could set `so` on a stock item: kit kWp was always 0 and the kit picker did nothing. | Quote view lists the picked kit's BOM parts: tick "Panel", type Wp, tick DCR (`tagSolarItem`, `master.edit`). | W4 |
| W5 | P2 | Money view | Advances received for a job were not shown anywhere on the Money view before the bill (billed / received / due all 0). | An "Advances" column (sum of the job's receipt vouchers). | view only |
| W6 | P2 | Job delete | A job with a receipt voucher tagged to it could be deleted, leaving the advance pointing at nothing. | `deleteSolarJob` refuses while an advance names the job. | W6 |

## 2. Paths walked and found right

- **Money once.** Billed state is derived from live revenue documents with `so.job_id` (quotations and drafts excluded,
  credit notes netted); advances count once (adjusted through the existing `advance_id` rows, proportional tax share).
- **GST split.** `soSplit` shares always sum to the gross; rate by document date; the paper prints the stored snapshot.
  GSTR-1 HSN summary shows the goods HSN and the service SAC; e-Way value is the goods share (+ its GST); e-Invoice
  unchanged.
- **11A / 11B.** A job advance reports the service share's taxable value and tax, received and adjusted, and an
  ordinary advance is unchanged (`tests/advances.test.ts`).
- **Registry, backup, sync, recycle bin.** `solar_jobs` / `solar_settings` in both backup lists, `solar_jobs` dated in
  `sync-engine.ts`, `so-registry` imported by every writer, `sync-engine.ts` and `trust/recycle-bin.ts`; a deleted job
  goes to the recycle bin. Record key `so` in `R22_RECORD_KEYS` (kept by `normalizeRecord`).
- **Hindi.** Every Round 22 area is `defineArea(en, hi)` with literal Hindi; the paper sentence is English like other parts.
- **Phone width.** Desk rows wrap (`flexWrap`), tables sit in `tableWrap`.

## 3. Bundle

Fixes are inside the solar chunks and `advances.ts` / `advance-tax.ts` (one line each); figures in `docs/LOOP.md`.
