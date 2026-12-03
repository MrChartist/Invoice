# Round 22: solar rooftop installers, EPC contractors and PM-KUSUM pump vendors

PRD: `docs/prd/round-22.md`. Working papers: subsidy and GST figures are estimates, verify with your CA
(`docs/CA_REVIEW.md` §22, SO1–SO36).

## R22-A: profile, desk, jobs

**Profile.** Wizard card "Solar installer, EPC contractor or solar-pump vendor" (`SolarKindPicker`), not a business type:
`settings.solar_kind` = `rooftop` / `epc` / `pumps` / `multi` on business type `contractor`, with EXPLICIT `modules`
(contractor preset ∪ recurring) and EXPLICIT `industry_packs` ∪ `solar` (+ `works` for `epc` / `multi`, + `kusum` for
`pumps` or `multi` with pumps ticked). Other packs the company had stay. `applySolarKind` / `solarLanding` in
`shop-presets.ts`; Settings → Features shows a "Solar profile" row. `PACK_OF_TYPE` / `PACK_ROUTES` unchanged.

**Data.** Names in `src/lib/solar/so-shared.ts`: table `solar_jobs` (`doc.create`, dated by `date` = booking date),
`solar_work_orders` (reserved for D2), object `solar_settings` (`settings.manage`, audited on save; absent = nothing
solar, `soDefaultsFor` fills what is not stored). All backed up and synced. Rights and audit labels are registered at
runtime by `so-registry.ts` (a lazy leaf); every module that writes a Round 22 table imports it, and so do
`sync-engine.ts` and `trust/recycle-bin.ts` (`tests/so-registry.test.ts`). Record key `so` (`R22_RECORD_KEYS`, spread
into `R9_RECORD_KEYS`); never add keys. Types in `src/types/solar-r22.ts` (B–D sub-field types declared there too).

**Desk.** Tab `solar` on `/time` (`TIME_TABS`, `alsoPacks: ['kusum']`), views in `&view=` mounted by file name through
`import.meta.glob` over `components/solar/*View.tsx` (A ships `jobs`). Help topics `time:solar`, `time:solar:jobs`;
Ctrl+K title `time.solar`.

**Jobs (A2).** `so-job.ts` (pure): cleaning, validation (DISCOM + consumer no. and portal application no. unique among
live jobs; a second system on one connection needs a reason, 5(n)), special-category State from the site's State code
(5(g)), stage-order hints (never blocks), "stuck" stages against `solar_settings.stuck_days`, the pipeline, and the
billed / received state derived from live documents with `so.job_id` (never stored). `so-save.ts`: save under
`requireAccess` + period lock; delete refuses while a live document names the job (recycle bin captures the row).

**Rules.** `src/lib/solar-rules.ts` (lazy only, date-keyed `SoRule` rows with `verified`): 70:30 split (R1/R2, not
verified), standalone slab hints, PM Surya Ghar CFA, special States, eligibility, process and CMC rows (verified, read in
the MNRE June 2024 text), ALMM cells, DISCOM fees (Rule 33).

**Bundle.** Build group `f-solar` (`familyRe('solar', 'solar-rules', 'solar-r22', 'so-registry')`). First paint
unchanged (179.7 kB). Core precache 3,267.3 → 3,276.0 kB after A1/A2 (+8.7 against A's 8 kB cap): the PRD's A cuts
(demo rows, quote print block) are taken in A3/A4. Deviation: `PACK_TABS` rows are added only for views that ship.

## R22-A3 / A4: quote, the 70:30 contract line, e-Way, paper

**Subsidy (A3).** `so-cfa.ts` `cfaFor(job, date)` (pure): homes 30,000 / kW for the first 2 kW and 18,000 for the third
(special category 33,000 / 19,800), nothing beyond 3 kW, capacity already subsidised on the connection counts towards the
3 kW (5(n)); RWA / GHS `min(houses × 3, DC kWp, 500)` at 18,000 (19,800). Zero with the reason: other scheme, off-grid,
non-DCR, C&I / pump segment, outside the rule rows, 3 kW already used. `kitKwp` reads the module components of a kit's
default BOM (count × Wp ÷ 1,000; `StockItem.so.role = 'module'`, `wp`).

**Quote (A3).** View `quote`: job (optional), kit, kWp (from the kit, else the job, editable), price including or
excluding GST, the two shares with their GST, the subsidy estimate and "Your net cost after subsidy". "Make quotation"
(`so-issue-io.ts`, the one A bridge) saves a `QUOTATION` (`QTN`) to the job's customer with the two contract lines and
`so = { job_id, split, lines, quote: { kwp, cfa, net } }`; place of supply = the site's State.

**Split (A4).** `so-split.ts` `soSplit(amount, basis, date)` from `SOLAR_SPLIT_RULES`: inclusive prices are grossed down
by the weighted rate (÷ 1.089 from 22 Sep 2025); goods = round2(gross × 70 %), service = the rest, so the two always sum
(SO5); before 2019 `{ ask: true }`. `contractGross` sums every line except "Separate supply" (`so.lines[id].part =
'outside'`, with a reason) and pure-agent (`charge_head_id: 'rule33'`) lines; `applyContract` replaces the joining lines
with the kit (goods share, HSN of the kit or `goods_hsn`) and "Installation and commissioning" (SAC `svc_sac`, 18 %).
Editor: the lazy `SolarContractPanel` (DocumentMetaCard; solar pack on or a document with `so`). Unticking "Supplied with
installation" removes the split; each line then keeps its own slab (the standalone hint, SO6).

**e-Way.** `eway.ts` adds one note for a document with `so.split` ("e-Way value = goods share … verify with your CA");
the installation line is already left out by its SAC, so the value is the goods share plus its GST
(`tests/so-eway.test.ts`). e-Invoice unchanged. Deviation: the note is inline in `eway.ts` (one string), not through a
`so-tax-io.ts` bridge, which would have loaded solar code into the e-Way chunk for nothing.

**Paper.** `parts/SolarSplit.tsx` (lazy, every layout, from the `so.split` snapshot only, pack on or off): the 70:30
sentence with the notification of the split row's date.

**Cuts taken.** A cut 1 (demo rows) and A cut 2 (the quotation print block). Optional loan figure on the quote not built.

**Bundle.** Core 3,276.0 → 3,283.7 kB (+7.7; whole A +16.4 against its 8 kB cap, as the calibration warned). Room after
A = 3,300 − 3,283.7 − 5 (lead reserve) = **11.3 kB < 15**: by the PRD's stop rule (§2) **C and D move to Round 23**;
Round 22 ships A + B. First paint 179.8 kB, Hindi pack 395.6 / 400, lazy-leaves-ui unchanged.
