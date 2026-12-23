# Round 21 — petrol pumps, CNG stations and LPG distributors

PRD: `docs/prd/round-21.md`. CA items: `docs/CA_REVIEW.md` §21 (FU1–FU30). Working papers — verify with your CA.

## R21-A — Fuel core (profile, plumbing, tanks and nozzles, dated prices, POS fuel line, paper, e-Way guard)

### What it does

- **Profile (A1).** A wizard card "Petrol pump, CNG station or LPG distributor" (not a business type) and a Settings →
  Features "Fuel profile" row (every `kirana` company and any company that has one; "Custom" clears it, nothing is
  deleted). `applyFuelKind(kind, { currentPacks })` (`shop-presets.ts`) writes business type `kirana`, **explicit**
  `modules` = the kirana preset ∪ `accounts`, `banking`, `gst`, `tds`, `payroll`, `fuel_kind` and an **explicit**
  `industry_packs` list = the company's ∪ `fuel` (`pump`, `cng`, `pump_cng`), `lpg` (`lpg`) or both (`pump_lpg`). It
  never writes `retail_kind` (no retail desk). Landing `/inventory?tab=fuel&view=shift` (`lpg` → `&view=lpg`; until B /
  D add those views the desk opens the first view it has). `PACK_OF_TYPE`, `PACK_OF_TYPE_INLINE` and `PACK_ROUTES` are
  unchanged. The R5-C `common-credit` GST tab (and its Ctrl+K row) lists `fuel` (D2's Rule 42 run).
- **Desk.** One `INVENTORY_PACK_TABS` row `fuel` (pack `fuel`, `alsoPacks` `lpg`; Inventory now filters its pack desks
  with `visiblePackTabs`, which reads `alsoPacks`), mounted lazily from `Inventory.tsx`. `components/fuel/FuelDesk.tsx`
  mounts views **by file name** (`import.meta.glob('./*View.tsx')`): A ships `TanksView` and `PricesView`; B adds
  `ShiftView` / `DsrView`, C `DipsView` / `StockView`, D `CreditView` / `OmcView` / `LpgView` — files only. The desk
  already holds every view's label (`fuel-r21a.ts` `v.*`), icon (PRD §1.5, all reused) and pack (`lpg` for the LPG view,
  `fuel` for the rest); a view whose file is missing or whose pack is off is not listed (its URL still opens it). The
  "About this tab" strip reads the help topic of the view.
- **Plumbing.** Names in `fuel/fu-shared.ts` (tables `fuel_nozzles`, `fuel_prices` (A), `fuel_shifts` (B),
  `fuel_tank_logs` (C), `fuel_slips` (D); object `fuel_settings`; packs; dated map). `fuel/fu-registry.ts` registers the
  rights and audit labels of **every** Round 21 table at runtime (B–D never edit it); `sync-engine.ts` and
  `trust/recycle-bin.ts` import it; all five tables are backed up, in the open export, and the four dated ones are
  synced by `date`. `fuel_settings` (`fu-settings.ts`, owner only, audited on save; `fuDefaultsFor(kind)` fills two
  shifts from 06:00 / 14:00 — one from 09:00 for an LPG agency — prices at 06:00, a 5 L test and monthly credit bills).
  Types: `src/types/fuel-r21.ts` (one block per package; A declared every sub-field). Rules: `src/lib/fuel-rules.ts`
  (lazy, date-keyed, `verified`): GST status of MS / HSD / branded / CNG (non-GST, FU1), the lubricant hint (FU2),
  Rule 138(14) (FU3), the MDG density tolerance, daily records, nozzle test, variation band and records retention
  (FU15–FU19, `verified: true` — read in the HPCL MDG 2012 Ver. 7 text) and W&M re-verification (FU24).
- **Tanks and nozzles (A2).** A tank is an ordinary saleable **godown** with `Godown.fu` = product, capacity, calibration
  chart `[mm, litres][]`, calibration due (no new `Godown.kind`). "Add tank" creates the godown and marks the product's
  stock item (`StockItem.fu = { product, unit }`); with no product picked it uses (or creates) the stock item named after
  the kind ("Petrol (MS)", litres; CNG in kg). The chart is typed or pasted as "mm, litres" rows (`parseChart` skips a
  heading); `chartIssue` refuses a chart that does not rise in both columns; `dipToLitres(chart, mm)` interpolates
  linearly (three decimals) and refuses a dip outside the chart. CNG cascades have no chart. `fuel_nozzles`
  (`master.edit`, audited, recycle bin): DU no., nozzle no. ("2-B"), tank, product = the tank's product (checked),
  opening totaliser, W&M stamping due, active; labels unique among active nozzles.
- **Prices and the POS fuel line (A3).** `fuel_prices` (`master.edit`, dated by `date`, audited): product, date, time
  (`HH:MM`), RSP, optional excise / VAT / dealer price / margin per litre typed from the OMC build-up (D2 reads them). The
  price of a sale is `priceAt(rows, item, day, time)` — the latest row at or before that moment (05:59 takes
  yesterday's, 06:00 today's, a mid-day revision from its time). A second row for the same moment replaces the first;
  "Copy yesterday" copies each product's price in force at the end of yesterday. The prices view shows the board now and
  the history. POS: with the `fuel` pack on, `components/fuel/NozzleChip.tsx` (lazy) shows, under a bill line whose item
  is a pump product, the nozzle chip (that product's nozzles; one is picked for you) and a ₹ box: ₹500 at ₹94.72 →
  5.279 L with the line rate worked back so the amount stays ₹500.00 (FU8, `litresFor`); without ₹ the typed litres sell
  at the price in force. MS / HSD / CNG lines take `tax_rate: 0` and the R10 line key `sv.exempt: 'NON_GST'` (GSTR-1
  Table 8 non-GST, GSTR-3B 3.1(e)); lubricants keep their slab. The document patch (`fuDocPatch`): a fuel-only bill is a
  **Bill of Supply** (`exempt_kind: 'NON_GST'`); a mixed bill to a buyer without a GSTIN takes the Rule 46A title
  (`sv.rule46a`, "Invoice-cum-Bill of Supply"); a mixed bill to a GSTIN buyer is refused at the counter with "bill the
  fuel and the other items separately" (`fuSplit` returns the two documents for B / D batch writers). No price in force
  refuses the save with the reason. The POS change is one lazy strip, one state, one guard and the record patch.
- **e-Way (A3).** `eway.ts` leaves non-GST lines (`sv.exempt: 'NON_GST'`, or every line of a non-GST Bill of Supply) out
  of the item list and the value — a diesel + lubricant bill's e-Way value is the lubricant only — and a document of
  non-GST goods only gets the warning "e-Way bill not needed — Rule 138(14) … (verify with your CA)". Documents without
  non-GST lines are unchanged. (The hook is generic — every non-GST supply is in the Rule 138(14) annexure — so `eway.ts`
  imports no Round 21 code.)
- **Paper (A4).** `parts/FuelLines.tsx` (lazy, every layout incl. receipts) prints one row per fuel line from the `fu`
  snapshot only: "Petrol (MS) — Nozzle 2-B · 41.230 L @ ₹94.72 (price of 29-10-2026 06:00)", plus vehicle / slip no.
  when D fills them. A later price or nozzle change never reprints an old bill. Documents without `fu` print as before.
- **Help, Ctrl+K.** Topics `inventory:fuel`, `…:tanks`, `…:prices` (B–D add theirs); Ctrl+K title `inventory.fuel`;
  palette labels `r21.*` (PACK_TABS rows for the desk, tanks and prices).

### Cuts (PRD §3)

- **Cut 1 — demo rows** (two tanks, four nozzles, three days of prices in the Demo company): not built; the A cap.
- **Cut 2 — chart import from a CSV / XLSX file**: not built; the chart box takes pasted "mm, litres" rows instead.
- **Split on save for a GSTIN buyer** (A3): the POS refuses a mixed bill to a GSTIN buyer with the reason instead of
  saving two documents (payments, numbering and the PENDING 48 / 50 POS work); `fuSplit` is the pure split for the
  batch writers of B / D.
- The bridges `fu-issue-io.ts` / `fu-tax-io.ts` are not created by A: nothing in A reaches shared lazy code from an
  engine (the e-Way hook is generic, see above). B creates `fu-issue-io.ts`, D `fu-tax-io.ts` / `fu-recv-io.ts`, C
  `fu-stock-io.ts` (≤ 4 in all; `tests/fu-rules.test.ts`).

### API for B / C / D

- `fu-shared.ts` `FU_TABLES` / `FU_OBJECTS` / `FU_DATED`; every table is registered — writers `import './fu-registry'`.
- `fu-settings.ts` `readFuelSettings`, `fuDefaultsFor(kind)`, `saveFuelSettings(patch)` (owner; add your keys to the
  `FuelSettings` interface in your block of `src/types/fuel-r21.ts`).
- `fu-tank.ts` `dipToLitres(chart, mm)`, `chartIssue`, `parseChart`, `readNozzles`, `saveNozzle`, `removeNozzle`,
  `nozzleIssue`; tanks are `godownsDb.stored().filter((g) => g.fu)` (read them in a bridge / view: `godowns.ts` is not
  first paint).
- `fu-line.ts` (pure, `f-fuel`): `priceAt(rows, itemId, day, time)`, `nozzleLabel`, `isNonGst(product, day)`,
  `litresFor(amount, rsp)`, `fuelLine(line, { product, unit, price, nozzle, amount, day })` → `{ line, fu }`,
  `fuDocPatch(record, lines)` → `{ patch, split }`, `fuSplit(record)`.
- `fu-price.ts` `readPrices`, `savePrice`, `copyYesterday`.
- Snapshot: `InvoiceRecord.fu` (`FuSnapshot`: `lines[lineId]` = `FuLine` {nozzle_id, nozzle, litres, price_id, rsp, at,
  unit, vehicle, slip_no}, `shift_id` (B), `slip_ids` (D), `lpg_use` (D)). One record key; fuel lines reuse `sv.exempt`.
- The five daily views (shift, dsr, dips, stock, credit) share one lazy chunk, `components/fuel/day-views.ts`.
- Desk: add `src/components/fuel/<Name>View.tsx` with `export default function ({ onDone })`; the id is the file name
  (`ShiftView` → `shift`). Labels / icons / packs are already in the desk and `fuel-r21a.ts`.
- Strings: shared pump words (`shift`, `test`, `density`, `meter`, `slip`, `variation`, `attendant`, `litres`, `dip`) live
  in `fuel-r21a.ts`; add your own area `fuel-r21b.ts` … `fuel-r21d.ts` (literal Hindi).
- Help: add `inventory:fuel:<view>` topics in `topics-packs.ts` and `PACK_TABS` rows / palette labels if you want Ctrl+K
  rows for your views; append your words to `inventory.fuel` in `discover-r6-tabs.ts`.

### Sizes (gz)

| | `4695f54` (measured) | R21-A on `4695f54` (measured) | R21-A merged with `685ce27` (measured) |
|---|---|---|---|
| Initial JS | 177.9 kB | 177.9 kB | 177.9 kB |
| Entry chunk | 89.5 kB | 89.6 kB | 89.6 kB |
| Core precache | 3,254.5 kB | 3,262.2 kB (**+7.7**, cap 8) | 3,266.8 kB (#115 recorded 3,256.5) |
| Hindi pack | 373.2 kB | 374.6 kB | 375.6 kB |
| Hindi in core | 21.8 kB | 21.8 kB | 21.8 kB |
| `f-fuel` / `FuelDesk` (incl. tanks + prices views) / `NozzleChip` / `FuelLines` | — | 1.9 / 3.7 / 1.2 / 0.5 kB | same |

First build (each view, writer and form helper its own chunk) measured +10.9 kB; A's two views and the tank / price writers
now ship in the desk chunk and the POS strip reads its two tables directly (−3.2 kB). The +10.3 kB against #115's recorded
3,256.5 kB includes #115's own growth as measured in this checkout (its row was recorded before its final merge).

`room` at A's first commit (PRD §1.4): 3,300 − 3,254.5 − 20 (R20-B / C / D caps, not merged) − 5 = **20.5 kB** (R21-P not
merged on this base). Round 21's cap = min(29, 20.5) = 20.5 kB: ≥ 20, so package D stays in Round 21; A's own cap is 8 kB.

## R21-B — Shifts, attendants and the day close

### What it does

- **Shift (B1).** `fuel_shifts` (`doc.create`, dated by `date`, audited; one row per day × shift number), view `shift`.
  "Open shift" takes the shift number, start time and the attendants (comma separated; with more than one, a picker per
  nozzle says who holds it); a reading per held nozzle is created with the **opening carried** from the latest earlier
  closed shift (else the nozzle's totaliser start) and the daily test litres (`fuel_settings.test_litres`, 5). An opening
  that differs from the carried one needs a reason and is audited. Litres sold = closing − opening − test (the test goes
  back to the tank, never sold); a totaliser past its maximum wraps (`FuReading.max`, default 10⁷; a wrap is accepted
  only within a tenth of the dial, otherwise "closing below opening" is refused); a negative sale is refused. Value = the
  price in force at the shift's opening; with a price change inside the shift and a typed reading at the change
  (`FuReading.splits`, one per change) the litres split at it (FU9). Moments are local "YYYY-MM-DD HH:MM"; a closing time
  earlier than the start closes on the next day. Pure maths in `fu-shift.ts`, the store in `fu-dayclose.ts`.
- **Settlement (B2, `fu-settle.ts`, pure).** Per attendant: expected = value of their nozzles' litres − the amount of
  POS bills made from those nozzles during the shift (bills with `fu.lines[...].nozzle_id`, created between open and
  close; cancelled bills, day-close bills and slip bills left out); collections typed by mode (cash, UPI, card, fleet card,
  OMC loyalty, credit slips); short (−) / excess (+) = collected − expected. A shortage on a posted shift is settled by
  "Recover in cash" (a cash receipt on the shift's bill) or "Write off" (the existing `write_off` row, note "Shortage at
  pump — <name>", owner only like every write-off; `movedNoCash` skips it). Salary recovery is not built (FU10).
- **Day close (B3, `fu-issue-io.ts`).** Every closed shift of the day → ONE non-GST Bill of Supply of its **counter
  litres** (meter litres less POS bills and D's credit slips of the shift), lines per tank × product with
  `godown_id` = the tank (stock leaves the right tank), `sv.exempt: 'NON_GST'`, `exempt_kind: 'NON_GST'`, client
  `fuel_settings.counter_client_id` or "Counter sales — fuel", `fu.shift_id`, no round-off (the meter value is exact) —
  all of the day's bills in **one `localDb.invoices.saveMany`**. Receipts by mode: cash → cash; UPI → the bank picked
  on the bar (real banks only, `pickableBankAccounts('payout')`); card → "Card settlements clearing"; fleet card / OMC
  loyalty → "Fleet-card receivable (OMC)" (clearing accounts created on first use, `clearing: true`, so cheque / e-payment
  / BRS pickers never offer them). Credit-slip collections are not receipts (D bills the slips). Receipts never exceed the
  bill. Undo = the bill's receipts removed, the bill cancelled (its number stays used), status back to `closed`.
- **DSR (B4, `fu-dsr.ts` pure + `DsrView`).** Per shift × nozzle opening / closing / test / sold / rate(s) / value; per
  product litres, average rate, value; collections by mode; credit-slip sales; short / excess per attendant. Print window
  A4 landscape (script-free, `escHtml`; a blocked pop-up saves the HTML).
- **Help, Ctrl+K.** Topics `inventory:fuel:shift` and `inventory:fuel:dsr` live in `topics-purchase.ts` (Inventory's
  area: a pack-area topic needs a `PACK_TABS` row, which is A's file); the `inventory.fuel` Ctrl+K title lists the new
  words. Strings in `fuel-r21b.ts` (literal Hindi). e2e: the R21-B step (1000 → 1250, test 5 → 245 L × ₹94.72, cash
  ₹23,206.40, close, day close → one Bill of Supply with a cash receipt, DSR prints).

### Cuts and deviations

- **Cut 1 — DSR CSV** (PRD §11): not built; print only.
- **Cut 2 — "Excess at pump" journal**: not built. An excess is kept out of the receipts (taken off the attendant's
  collections, cash first) and shown on the shift as a note: "post it in Books to Excess at pump (other income)" (FU29).
- No `fuel-rules.ts` B block: the meter maximum is a device convention, not a rule.
- Help topics in `topics-purchase.ts`, not `topics-packs.ts` (see above); no `PACK_TABS` / palette rows for the two
  views (`industry-packs.ts` is A's file); the Ctrl+K row is A's `inventory.fuel` with B's words appended.
- The bridge and the shift view read `fuel_nozzles` / `fuel_prices` / `fuel_settings` directly (`fuData`, `fuCfg`), so
  A's writers stay in the desk chunk.
- Rollback lists leave out `series_counters` (`tests/fu-registry.test.ts`: Round 21 names no series); a failed day close
  can therefore leave a number reserved, as a deleted document does.

### Sizes (gz)

| | `67ccabd` (master, measured) | R21-B on `67ccabd` (measured) |
|---|---|---|
| Initial JS | 177.8 kB | 177.8 kB |
| Entry chunk | 89.5 kB | 89.5 kB |
| Core precache | 3,277.2 kB | 3,288.7 kB (**+11.5**, cap 7) |
| Hindi pack | 376.6 kB | 377.7 kB (`lang-hi-fuel` +1.0) |
| Hindi in core | 21.9 kB | 21.9 kB |
| New / grown chunks | — | `f-fuel` +2.8, `fu-issue-io` 2.7 (bridge + shift store), `ShiftView` 2.5, `DsrView` 1.3, `fu-ui` 0.4 (now shared), `topics-purchase` +0.3, `FuelDesk` +0.2 |

The chunks sum to +10.2 kB; `check-bundle-size` reports +11.5 kB for the core (the precache list / manifest and per-file
overhead of four more files). **Over the B cap of 7 kB after both stop-rule cuts.** Measured on the way: first build
+10.9 kB on `2737c99`; reading A's tables directly (A's writers back in the desk chunk) and cuts 1 /
2 took ≈ 1 kB off; the final +11.5 is measured against `67ccabd` (the chunk sum, +10.2 kB, is the package itself).
The core total stays under the 3,300 kB budget; no cut beyond the PRD's stop rule was made — the lead decides.

## R21-C — Tanks, dips, density and the stock register

### What it does

- **Dips and density (C1).** Table `fuel_tank_logs` (`doc.create`, dated by `date`, period-locked by it, audited; deletes
  to the recycle bin) written only by `fuel/fu-dips.ts` (`saveLog`, `removeLog`; imports `./fu-registry`). A `dip` row
  stores the litres from the tank's chart (`dipLitres` over A's `dipToLitres`, whole mm); the water dip is shown
  (`water_l`) and **subtracted** from the product litres unless `fuel_settings.dip_water` is `show` (the chart is
  product-only — FU16 default "subtract"). A CNG cascade (no chart) takes typed stock. A `density` row is per tank or per
  nozzle, at 15 °C (500–1,100 kg/m³ accepted). The morning checklist (`morningChecklist`, MDG cl. 1.3 / 1.4, FU16 / FU17):
  every tank dipped, every active nozzle tested (a reading with `test_l > 0` in that day's `fuel_shifts`, B's table), a
  morning density per product — what is missing is listed, never a block. View `dips` (`DipsView.tsx`): date / time / tank,
  dip, density, receipt, the checklist and the density register (date, time, tank / nozzle, product, invoice density,
  observed density, difference; rows outside the tolerance flagged).
- **Tank-lorry receipt (C2).** A `receipt` row on the same table: the OMC bill (`purchase_id`, picked from the bills that
  carry the tank's product — `fu-stock-io.ts` `omcBills` reads `purchases` through `readPurchase` / `readPurchaseLines`,
  litres by item id else name, alternate units converted with `unitFactor`; purchases contract test added), dips before /
  after (litres from the chart), litres sold while decanting, invoice litres and invoice / observed density.
  `fu-receipt.ts` (pure): `receiptCheck` flags a density outside **± 3.0 kg/m³** (`densityTol` = `MDG_DENSITY_RULES`, FU15);
  short receipt = invoice litres − (after − before + sold while decanting); `debitFor` suggests a debit note to the OMC at
  the bill's rate — shown in the save message, **never posted**.
- **Daily stock register (C3).** `fu-register.ts` (pure): per tank per day from 1 April of the FY — opening = the day's
  first dip; receipts = invoice litres of the day's receipt rows; sales = meter litres − test litres of the tank's nozzles
  in that day's shifts (`meterSales` over B's `soldLitres`: a totaliser that wrapped adds its maximum); book = opening + receipts −
  sales; physical = the next morning's first dip (else a later dip the same day); variation, % of sales, month-to-date and
  year-to-date. `mdgBand` (FU18, `MDG_VARIATION_RULES`): evaporation allowance = rate % × litres sold this month (MS 0.75 % /
  HSD 0.25 %, 0.60 % / 0.20 % when the outlet's annual sales exceed 600 KL — typed `fuel_settings.annual_kl`, else this FY's
  sales annualised) plus 4 % of tank stock; outside = |month-to-date variation| > allowance + band (a hint with the numbers).
  "Post the month's loss / gain" (`fu-stock-io.ts` `postVariation`) saves a **Physical Stock voucher** for the tank's
  product in the tank godown, counted = the month's last physical figure, narration "Normal loss — evaporation /
  handling: <tank>, <month>" (`FU_LOSS_CLASS`) and `PhysicalStockVoucher.fu = { tank_id, month }`: **one per tank per
  month** — posting again edits the same voucher (same number). The view shows the stock summary's quantity in the tank
  beside it (`stockBook`, the engine's book through `physicalLines`), so register and stock summary can be compared. View
  `stock` (`StockView.tsx`).
- **Licences and due dates (C4).** `fuel_settings.licences` (`FuLicence`: PESO, W&M, fire NOC, calibration, dealership,
  other; typed on the stock view, owner only through `saveFuelSettings`). `dueList` lists them with each active nozzle's W&M
  stamping due and each tank's calibration due, soonest first, with the days left; within `WM_REVERIFY_RULES.alert_days`
  (30) or past they are flagged ⚠ (FU24, FU25).
- **Types / names.** C block of `src/types/fuel-r21.ts`: `FuelTankLog` gains `water_l`, `before_mm` / `after_mm`,
  `before_l` / `after_l`, `sold_l`, `note`, `created_at`; `FuelSettings` gains `dip_water`, `annual_kl`, `licences`;
  `PhysicalStockVoucher.fu`. C block of `fu-shared.ts`: `FU_LOSS_CLASS`. No new table, series, device key
  or `Godown.kind`. Help topics `inventory:fuel:dips` / `inventory:fuel:stock` (in `topics-purchase.ts`: the help registry
  files a topic under `packs` only when it has a `PACK_TABS` row, and C adds none); Ctrl+K words appended to
  `inventory.fuel`. Strings `src/i18n/areas/fuel-r21c.ts` (literal Hindi, in `lang-hi-fuel`).
- **Bridge.** `fu-stock-io.ts` is the one C bridge (godowns, stock engine, physical stock vouchers, purchases). Round 21
  bridges with B's `fu-issue-io.ts`: 2 of 4.

### Cuts and deviations

- **Cut 1 — the bell** (PRD §3): no `fu-alerts.ts` and no `NotificationBell.tsx` gate line; the due dates are a list on
  the `stock` view (the PRD names the tanks view, which is A's file — the stock view holds the licence form, so the list
  sits beside it).
- **Cut 2 — compartments**: one dip pair and one invoice row per receipt. The stored shape keeps A's `compartments` array
  (one element), and `receiptCheck` / the density register read any number of them, so compartments can return as a
  view-only change.
- Register receipts are the **invoice litres** of the receipt rows (what the purchase bill puts into stock); a short
  receipt therefore shows up as variation as well as on the receipt.
- The MDG 600 KL step is read as annual sales (PRD §2.4 R16 wording); the base is typed (`annual_kl`) or this FY's
  sales annualised (FU18).
- A tank's evaporation band exists for MS / HSD (and branded) only; CNG / auto-LPG show no band.

### Sizes (gz)

| | `67ccabd` (measured) | R21-C on `67ccabd` (measured) |
|---|---|---|
| Initial JS / entry | 177.8 / 89.5 kB | 177.8 / 89.5 kB |
| Core precache | 3,277.0 kB | 3,285.3 kB (**+8.3**, cap 7) |
| Hindi pack | 376.6 kB | 377.5 kB (`lang-hi-fuel` +0.9) |
| Hindi in core | 21.9 kB | 21.9 kB |
| C chunks (gz) | — | `DipsView` 1.8, `StockView` 1.6, `fu-stock-io` 1.4 (bridge + `fu-dips`), `f-fuel` +≈2.2 (`fu-receipt`, `fu-register`, English strings), A's `fu-tank` / `fu-settings` / `fu-ui` now shared with the C views (moved out of `FuelDesk`, ≈ +0.7 of per-chunk overhead), `topics-purchase` +0.2 |

After the merge with R21-B and PERF-6 (`a8d34e7`) the whole build measures 3,284.4 kB core (budget 3,300), Hindi pack
391.4 kB, Hindi in core 9.8 kB, `lazy-leaves-ui` 27.7 / 28 kB.

The first build (with the bell provider and compartments, on `2737c99`) measured +9.3 kB; cut 1 (bell) and cut 2
(compartments) plus shorter strings took ≈ 1.0 kB off. **Still over the C cap of 7 kB after both stop-rule cuts**; no
cut beyond the PRD's stop rule was made — the lead decides. The rest of the overrun is the split of A's shared helpers
(tank chart, settings, form bits) into their own chunk once a second view uses them; keeping them in the desk chunk
would need copies of that code in C's files.

## R21-D — Credit customers and Rule 42 for pumps (OMC account and LPG cut at the D cap)

### What it does

- **Credit slips (D1).** View `credit` (`components/fuel/CreditView.tsx`). Table `fuel_slips` (`doc.create`, dated by
  `date`, audited, registered by A): slip no. typed and unique per company (case and spaces ignored), date, customer,
  vehicle no. (stored upper case), driver, product, litres, amount (filled from the price in force for the slip day,
  editable). `fu-slips.ts`: `slipIssue`, `saveSlip`, `removeSlip` (a slip on a live bill is changed only by cancelling
  that bill), `vehicleWarning` — vehicle-wise monthly limits on `Client.fu.vehicles` (litres and / or ₹; a warning, never
  a block; "Add vehicle" on the screen) — and the party-level `creditCheck` of `credit-limit.ts` (unbilled slips + the
  new slip against the client's credit limit / days). "Bill slips up to <date>" (`fu-recv-io.ts` `billSlips`) bills every
  unbilled slip dated on or before that day in **one** `localDb.invoices.saveMany`: per customer one **Bill of Supply**
  (`exempt_kind: 'NON_GST'`, lines per product × price row in force on the slip day, amounts exact, `sv.exempt:
  'NON_GST'`, `fu.lines[lineId]` with `price_id` so the Rule 42 working sees the duty) and, when a non-fuel item
  (lubricant) is on slips, one tax invoice at the item's slab (GST-inclusive amounts). Each carries `fu.slip_ids` and the
  **vehicle-wise annexure** in the existing `annexure` field (who = vehicle, project = "Slip n", the R7 hotel pattern).
  Billed state is derived from `fu.slip_ids` on non-cancelled documents (`billedSlipIds`); cancelling the bill frees the
  slips. Monthly billing = the month-end date (FU7); daily billing = today's date — same button.
- **Rule 42 for pumps (D2).** `institutions/common-credit.ts` `turnoverOf(g3, adjust?)`: the one change — an optional
  `adjust(E, F) → { E, F, note }` applied after E / F are read (default none: the result is unchanged, `{ E, F }`).
  `CommonCreditView` (GST → Common credit) loads `fuel/fu-rule42.ts` only with the `fuel` pack on: `dutyOf` sums
  (excise + VAT per litre of the price row each non-GST fuel line was sold at) × litres of the period (credit notes
  subtract; lines without a typed build-up are counted as "without a build-up"), `dutyAdjust` takes it off both E and F
  (never below 0; `RULE42_DUTY_EXCLUSION_RULES`, `verified: false`, FU11 / FU12 ★) with the working shown under the
  figures, and the checkbox **"Leave duties in"** switches it off. The monthly run, the true-up and the posted figures use
  the adjusted E / F. `check31e`: the period's fuel sales value vs GSTR-3B 3.1(e) non-GST outward — a mismatch is listed.
- **Help.** `inventory:fuel:credit` lives in `topics-purchase.ts` (the inventory area) because a view without a
  `PACK_TABS` row resolves there — adding pack-tab rows would put bytes in first paint; the desk's Ctrl+K row
  `inventory.fuel` lists "credit slips".

- **LPG distributor's day (D4, Dec 2026).** View `lpg` (`components/fuel/LpgView.tsx`, pure sums + writer
  `fu-lpg.ts`, strings `lpT` in `fuel-r21d.ts`). Entries are `fuel_tank_logs` rows of kind `cyl` (`FuelTankLog.cyl`; no new
  table or key): an opening / evening count, a plant load, a defect and a delivery trip (sent out, settled on `back_on`).
  Per size: filled = opening + from plant - sent out + returned - defective; empty = opening + collected - to plant;
  defective = opening + found - to plant. An evening count shows the difference and opens the next day. Settling checks
  cash + UPI + credit against cylinders sold x the typed price. **Nothing is billed or posted**: GST bills are made at the
  counter. On this view Inventory drops its stock tiles and card frame. Still out: customer LPG use and its rate
  (`LPG_RATE_RULES`, FU20), security deposits and forfeits (FU21), delivery charge (FU23).

### Cuts and deviations (PRD §3, §11 stop rule)

First build with all four items measured **+14.2 kB** core (cap 7): splitting `deposits`, `netting` and `credit-limit`
out of their screens' chunks cost ~2 kB on its own. Cuts in the PRD order:

- **Cut 1 — LPG (D4)** (the daily view came back in Dec 2026, above): `fu-lpg.ts`, `LpgView`, `LPG_RATE_RULES` / `LPG_FORFEIT_RULES`, the refill bill and the
  cylinder deposit / forfeit (R5-C6) were built and tested, then removed (−5.6 kB with two import fixes that kept `fu-price` / `fu-settings` in the desk chunk → +8.6 kB). `Client.fu.lpg_use` and
  `FuSnapshot.lpg_use` stay declared (A) and unused. Round 22 candidate.
- **Cut 2 — OMC account (D3)**: statement CSV matching and the netting set-off (`fu-omc.ts`, `OmcView`, the
  `no-cash-readers` entry for its money reader) removed (−2.5 kB → +6.1 kB). Interplay to settle before it returns: B3
  posts fleet-card / loyalty money to a clearing *bank* account, which a netting receipt (Dr OMC creditor / Cr OMC
  debtor) cannot clear; the cut build netted the OMC's open documents as a customer instead.
- **194Q hint on OMC bills**: went with the OMC view (cut 2).
- No bridge `fu-tax-io.ts`: `fu-rule42.ts` is pure and the common-credit screen loads it; `fu-recv-io.ts` is D's only bridge.
- `billSlips` calls `saveMany` without `withTablesRollback`: `saveMany` validates and numbers every document before its
  one write, and A's `fu-registry` test forbids naming the series table inside `src/lib/fuel/`.
- `fuel-r21.ts` and `fu-shared.ts` needed no D block (A declared every D shape and the `fuel_slips` name).

### Sizes (gz)

| | `67ccabd` (measured) | R21-D on `67ccabd` (measured) |
|---|---|---|
| Initial JS | 177.8 kB | 177.8 kB |
| Entry chunk | 89.5 kB | 89.5 kB |
| Core precache | 3,277.2 kB | 3,283.3 kB (**+6.1**, cap 7) |
| Hindi pack | 376.6 kB | 377.0 kB |
| Hindi in core | 21.9 kB | 21.9 kB |
| `f-fuel` / `FuelDesk` / `CreditView` (incl. `fu-recv-io`) / `credit-limit` split / `fu-ui` split | 1.9 / 3.7 / — / — / — | 2.8 / 3.8 / 3.6 / 1.3 (−0.9 from `credit-policy`) / 0.4 |

Merged with B, C, R21-P and the type / button systems: core 3,288.1 kB on `8d70791` (recorded base ~3,284.4) and
3,288.5 kB on `7e1334c`; initial JS 177.5 kB, Hindi pack 391.7 kB, Hindi in core 9.8 kB, lazy-leaves-ui 27.7 / 28 kB.

### QA round 25

Fixes W1–W6 (`docs/prd/qa-round-25.md`): a slip is linked to its shift and nozzle (`linkSlip`; refused on a
day-closed shift), POS and slip-bill fuel lines leave the tank (`tankOf`), the day-close bill carries `fu.lines` per price
row (`counterLines` splits by price segment), a water dip above the product dip is refused, a nozzle with shifts is
deactivated instead of deleted, and the monthly loss voucher counts dip + unbilled slip litres (refused while a shift of
the month is not day-closed; `booksLag`).
