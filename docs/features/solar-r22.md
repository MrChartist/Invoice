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

**Desk.** Tab `solar` on `/time` (`TIME_TABS`, `alsoPacks: ['kusum']`), views in `&view=`, a job in `&job=`. `SolarDesk.tsx`
loads every table once and hosts the sheets (`sheets.tsx`: a step done, money received, job bill, settings; `JobForm.tsx`);
the views are drawn from those props and share one lazy chunk. `jobs` lists phases (`so-desk.ts` `phaseOf`) and opens
`JobPage.tsx`: steps, money, papers. A step's date moves the status forward (`withStage`); a job without a subsidy has no
subsidy steps (`stagesFor`); the bill starts from the last quotation (`contractOf`); a payment after the bill fills the
oldest bill first (`spreadPay`), before it it is an advance. Help topics `time:solar`, `time:solar:jobs`;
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

## R22-B: money (job bill, advances, subsidy and loan, pipeline)

**Job bill (B1).** "Bill job" on the Money view (`so-issue-io.ts` `billJob`): one tax invoice for the job with the two
contract lines and `so = { job_id, split, lines }` through ONE `localDb.invoices.saveMany` write, then the job's open
advances (oldest first) are adjusted against it by the existing `advance_id` rows (`applyAdvance`). Billed state stays
derived: cancelling the bill frees the job.

**Advances (B1).** `receiveJobAdvance` saves an ordinary receipt voucher (`ADV`) with `so.job_id` and `share` = the
service share of the split row (0.3): GST is worked out on that share only at its rate (`soAdvanceTax`, N 66/2017, SO8).
Platform change (additive): `AdvanceInput.share` / `AdvanceTax.share`; `advanceMovements` reports the taxable value of
the share, so GSTR-1 11A / 11B and GSTR-3B carry only the service share (`tests/so-bill.test.ts`). Advances without a
share are unchanged.

**Milestones (B1).** `milestonesDue(job, plan, contract, received)`: the plan's milestones by position wait for no stage
(booking), `material`, `commissioned`; due now = contract × Σ % reached less received (shown on the Money view).

**Subsidy and loan (B2).** View `subsidy` (`subsidyRow`): CFA expected, expected by = inspection + 15 days (R7), e-token
and credited amounts with their dates (typed, saved on the job with a Save button), "Waiting for subsidy" vs overdue when
`collect_after_subsidy` is on, the collect note once credited, the loan case (nothing to collect, SO31), e-token mismatch.
No GST event.

**Pipeline (B3).** View `money`: ₹ by bucket (booked, installed not billed, billed not paid, waiting for subsidy,
inspection pending beyond the `stuck_days.inspection` setting, net meter pending) and a CSV of the jobs.

**Cuts and deviations.** B cut 1 (bell notices; the list stays on the views) and B cut 2 (DISCOM fee lines and the net
meter switch) taken. The serial annexure on the job bill waits for C1 serials (moved to Round 23). The collect-after-
subsidy reminder is a note on the Subsidy view, not a row in the follow-ups queue, and the waiting / overdue split lives
on the solar views (the receivables ageing screen is unchanged).

**Bundle.** Core 3,283.7 → 3,289.3 kB (+5.6, cap 7). First paint 179.7 kB, Hindi pack 396.0 / 400.

## R22-C (Round 23): installation record, handover pack, 5-year CMC, CMC provision

**Installation record (C1).** View `install` (`InstallView`, desk icon `Tags`). Per job: panel and inverter serials
(typed one per line, scanned, or imported from a CSV / text file: first column), the stock item of each, DCR certificates
per lot, the checklist `SO_CHECKS` (earthing, lightning arrester, ACDB, DCDB, geo-tagged photos) and the OEM warranty years.
`so-install.ts` (pure) `installCheck`: more panel serials than the job's panel count, or a serial typed twice, is refused;
fewer is a hint; serials the stock engine does not know (tracked items, `so-stock-io.ts` `serialKnown`) are listed; on a
PM Surya Ghar job a panel item marked not DCR (`StockItem.so.dcr === false`) sets `non_dcr` and the subsidy estimate goes to
0 with the reason (5(m)), DCR certificates covering fewer panels and panels not flagged ALMM List-II on a job commissioned
from 1 Jun 2026 (`ALMM_CELL_RULES`, SO14) are hints. The record lives on `solar_jobs.install`; "Bill job" prints its
serials on the kit line (`InvoiceItem.serials`, the serial annexure).

**Handover pack (C2).** "Handover pack" on the Installation view prints (`escHtml`, A4, `printHtmlDocument`) the model of
`so-handover.ts`: customer, site, DISCOM and consumer no., capacity, commissioning and net-meter dates, subsidy status, the
installer's contacts, serials by item, DCR certificates, warranties (typed, else the items' warranty months) and the CMC
terms. Labels are English + Hindi (the area's two tables, loaded on print; no Hindi in the English chunk).

**5-year CMC (C3).** Saving a job with its commissioning date creates ONE `amc_contracts` row (`so-recv-io.ts`
`ensureCmc`, idempotent by `AmcContract.so.job_id`): `value: 0`, from commissioning for `cmc_years`, `cmc_visits` a year,
`so = { job_id, kind: 'cmc' }`; the job keeps `cmc_id`. The AMC reminders, Dashboard tile and renewal are unchanged. View
`cmc` (`CmcView`): "Create CMC" for commissioned jobs without one, each CMC's next visit, open complaints and end, the
reminders, a visit / complaint log (`AmcVisit.kind: 'complaint'` with `resolved`), the OEM warranty swap
(`so-stock-io.ts` `swapSerial`: old serial back in, new serial out, both at no value, stock count unchanged; the job's
serial list swaps; SO17) and the renewal hint (`CMC_RENEWAL_HINTS`, SO16). Platform change (one line): `amc.ts`
`contractStatus` counts only non-complaint visits, so a complaint uses up no scheduled visit.

**CMC provision (C4).** Off unless `solar_settings.cmc_provision_per_kwp` is set (owner, on the CMC view). "Bill job" then
posts a journal (class "CMC provision", `saveVoucher`): Dr CMC expense, Cr Provision for CMC = kWp × rate; "Post releases
due" posts one release per FY per job on each anniversary of commissioning (else the bill date), evenly over the CMC years
(`so-provision.ts` `provisionPlan`). Posted journals are recorded on the job (`cmc_prov.posted`, FY label → voucher id), so
none posts twice; a refused journal (period lock, rights) leaves the earlier ones recorded. Ledgers "CMC expense"
(indirect expenses) and "Provision for CMC" (provisions) are created on first use. SO15 ★ and the new SO37 (release method).

**Deviations.** Photos are not stored on the job: the checklist ticks "Geo-tagged photos" and the photos go on the job
bill's attachments (registering `solar_jobs` as an attachment owner would have touched first paint). Warranty years are
typed on the installation record (defaulting from the items' warranty months), not new item fields. Visits and
complaints are logged with today's date.

**Data.** No new table, object key or series: `solar_jobs.install` / `cmc_id` / `cmc_prov` (C block of
`types/solar-r22.ts`), `AmcContract.so`, `AmcVisit.kind` / `resolved` (additive), `solar_settings.cmc_provision_per_kwp`
(declared by A). Bridges `so-stock-io.ts` (stock tracking, warranty swap) and `so-recv-io.ts` (AMC rows, provision
journals) join `so-issue-io.ts` (3 of 4). Help topics `time:solar:install`, `time:solar:cmc`; `PACK_TABS` rows
`r22.solar.install`, `r22.solar.cmc`. Tests `so-install`, `so-cmc`.

**Bundle.** Core 3,227.8 → 3,237.6 kB (+9.8 against the PRD's 7 kB C cap; under the loop ceiling 3,285, so no cut was
taken: the lead's brief kept the provision). First paint 178.3 kB (unchanged), entry 90.0, Hindi pack 397.1 → 398.0 / 400,
Hindi in core 10.1, lazy-leaves 17.9 / 20, lazy-leaves-ui 22.3 / 28. The pure engines (`so-install`, `so-cmc`,
`so-provision`, `so-handover`) sit in `f-solar`; `saveInstall` lives in `so-save.ts` (the writer) so `so-install.ts` stays
in the family.
