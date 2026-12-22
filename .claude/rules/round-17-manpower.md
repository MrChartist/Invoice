---
paths:
  - "src/lib/manpower/**"
  - "src/components/manpower/**"
  - "src/lib/manpower-rules.ts"
  - "src/types/*-r17*.ts"
  - "tests/mp-*.test.ts"
---

# Round 17: security, facility-management & manpower agencies

Moved word for word from `AGENTS.md`. Loads when a session touches this area. Full notes: `docs/features/manpower-r17.md`.

- Round 17 (security, facility-management & manpower agencies) company data: names in `src/lib/manpower/mp-shared.ts`
  (object `manpower_settings`; B / C add `site_musters` / `site_compliance`), all backed up and synced; settings
  `manpower_kind` (a profile under business type `services` + `service_kind: 'manpower'`, packs `manpower` / `security` —
  desk tab `deploy` on `/time`, mounted by file name through `import.meta.glob` over `components/manpower/*Desk.tsx`;
  `PACK_OF_TYPE` / `PACK_ROUTES` unchanged). A site IS a project cost centre with `CostCentre.mp` (posts inside); the firm
  form is the annual pack's entity type, never a second field. Rights and audit labels are registered at runtime by
  `src/lib/manpower/mp-registry.ts`: **every module that writes a Round 17 table must `import './mp-registry'`**
  (`tests/mp-registry.test.ts`). Round 17 invoice snapshots live under ONE record key `mp` (`R17_RECORD_KEYS`, spread
  into `R9_RECORD_KEYS`) — never add keys; Sl. 66 lines reuse the R10 line key `sv.exempt`, RCM bills the existing
  `reverse_charge` / `rcm_tax_excluded` (one regime per invoice: `mp-regime.ts` `splitPosts`). Build group `f-manpower`
  (`vite.config.ts`; `mp-registry.ts` excluded, a lazy leaf, since sync / recycle bin import it): engines in `src/lib/manpower/` import only first-paint modules, `manpower-rules.ts` and each
  other; anything else goes through a bridge `mp-*-io.ts` (≤ 4; `mp-payroll-io.ts` is the only Round 17 writer of payroll
  tables — by the store's rules through `storage.ts`, never importing `payroll/store.ts`, which would split the shared
  payroll chunk and grow the entry preload map). R17-B musters: one `site_musters` row per site × month (rows inside,
  dated `date` = month end); billing and the payroll push read locked musters only; billed state is derived from
  `mp.muster_id` / `mp.muster_ids` (`billsOf` leaves credit / debit notes out). R17-C `site_compliance` (one per site × month,
  shares of the FINAL payroll run by duties, read by `mp-payroll-io.ts` `readRunForMonth`; UAN last four, never bank fields;
  a client hold is shown, never posted). R17-D arrears go through `createDebitNote` (DBN, `doc_links`) with `mp.arrear`
  and no `muster_id`; licence notices come from `mp-alerts.ts` behind the bell's `manpower` gate. Rule values in `src/lib/manpower-rules.ts` (lazy only, `tests/mp-rules.test.ts`; no wage amounts). Notes:
  `docs/features/manpower-r17.md`.
