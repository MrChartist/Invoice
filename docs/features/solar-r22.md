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
