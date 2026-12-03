# Whole-app usability arrangement (UX-A)

Owner request, 3 Dec 2026: "arrange the whole app in the best possible way ... make it user-friendly". Design review by
Fable (evidence: Playwright walk of `dist/`, Demo company + fresh kirana + fresh unregistered freelancer, 375 / 1280 px).

## Owner decisions (3 Dec 2026)

1. Renames approved, all of them (labels only; printed papers unchanged; Ctrl+K keeps the old words as synonyms):
   Clients → Customers, Receivables → To collect, Expenses → Purchases & expenses, Inventory → Items & stock,
   Reconcile → Bank, Exports → For your CA, Gateway → Tally screen, Distribution → Routes & delivery,
   Practice desk → CA desk. GST / TDS / TCS / HSN / e-Way / ledger / voucher / trial balance stay as the law uses them.
2. Existing companies (no `modules`): a one-time, dismissible "Tidy my menu" offer; nothing changes unless accepted.
3. Businesses without a GSTIN: GST and TDS & TCS rows hidden by default (under "All tools"; back once a GSTIN exists).
4. Setup step 1: 6 big cards + search; sub-kinds on the next screen; "I am an accountant, show everything" as a link.
5. Coordinator defaults (Fable's recommendations): phone bottom bar Home · Invoices / Counter · + · Money · More;
   regional languages keep their current words until reviewed, Hindi gets the new names now.

## Review
## 1. Top confusion problems (ranked by users hurt)

1. **Shop mode leaks, so even a "simple" shop sees the wrong things.** A fresh kirana gets Tables, Distribution and Manufacturing in the sidebar (`kirana/12-more-menu.png`) because `PATH_MODULE` in `src/lib/shop-mode.ts` ties `/tables` to `pos` and `/distribution`, `/manufacturing` to `inventory`. An unregistered freelancer gets TDS & TCS, GST reports and Exports (`services/11-dashboard-full.png`). The full sidebar is 30 entries in 4 groups; "Accounts & GST" alone holds 12 (`DashboardLayout.tsx` `NAV_GROUPS`; `tall/dashboard-light-1280x2600.png`).
2. **Phone "More" is just the whole desktop sidebar in a drawer** (`kirana/12-more-menu.png`): a long scroll, no search, no "most used". The bottom bar gives Clients a slot, but not Stock or Money.
3. **Tab overload inside pages.** Live counts: GST 32, Books 18, Payroll 13, Inventory 10 base (15 in code + 11 pack desks), Manufacturing 14 + 7, Time 6 + 16 pack desks, Receivables 9 to 12, Reports 10, Expenses 5 + 3 sub-filters. On a phone only 3 fit (`demo/books-light-375x812.png`: "Day book, Cash & bank, Vouchers, Le…"). Three different tab styles are in use (underline, pill, segment); 62 files draw their own `role="tablist"`.
4. **Headers stacked with actions before any content.** GST: 7 export buttons + period + turnover fields before the first number; the phone's first screen is all form (`demo/gst-light-375x812.png`). Inventory: 4 header buttons + 6 chips + tabs (`demo/inventory-light-1280x900.png`). Receivables: 5 bulk actions.
5. **Invoice editor: 29 inputs, 62 buttons at rest.** Seven save / preview controls ("Save draft", "Save", "Save invoice" + "Just save" dropdown, "Save & new", "Preview", "Show live preview", "Preview & download PDF"); 26 template cards in the side column of every invoice; "Sold through an e-commerce operator" is the first control for every business; the sections are numbered "2 · Parties, 3 · Items, 4 · …" with no 1; the payment schedule is always open (`tall/editor-light-1280x2600.png`).
6. **First run asks an expert question first.** Step 1 shows 19 business cards (13 types + 6 special cards), then 6 to 11 more sub-kinds once you pick; names overlap ("Manufacturer" vs "Factory / manufacturing"; "Transport company / GTA" vs "Freight forwarding…"; "Contractor / works" vs "Solar installer…"). On a phone only 5.5 cards are visible (`kirana/03-wizard-1-start-full.png`). After Finish the checklist says "0 of 7 done" (`kirana/11-dashboard-full.png`), and the demo-company card text is clipped at 375 px.
7. **Settings: "Defaults" is a junk drawer.** 106 inputs and 6,268 px on a phone, holding Shop mode, document defaults, Tally keys, currency rates, payment terms and reminders. The business type / modules / packs choice appears twice (Defaults → Shop mode and Features, `services/29`, `services/30`). Display (text size, contrast) hides under Security. The sidebar's "12 more features: Show" link opens Features, not the features.
8. **Jargon in navigation**: Gateway, Accounts Info, Receivables, Distribution, Reconcile, Exports (means Tally / CSV export, clashes with export sales), Practice desk, Time (hosts clinic, trips, solar, shipments), Recurring (hosts society and school fees).

## 2. Target arrangement

**Sidebar (desktop), 6 groups, at most 12 visible rows per business type; no route changes.**
- Home
- **Sell**: New invoice · Counter (POS) · Invoices · Customers
- **Money**: To collect (`/receivables`) · Purchases & expenses · Bank & cheques (`/reconcile`, with Cheques and Loans as tabs-by-link)
- **Stock**: Items & stock · Production (only `manufacturer` or an mfg pack) · Routes & delivery (`/distribution`, only wholesale / trading / transport packs) · Tables or Front desk (only restaurant / hotel)
- **Your work** (pack-aware, one row, labelled by the active pack): "Clinic", "Trips", "Sites", "Shipments", "Solar jobs", "Society", "Fees"; opens the existing desk tab. Falls back to "Time & projects" / "Repeat bills".
- **Accounts & tax**: Books · Reports · GST · TDS & TCS · Payroll · For your CA (`/exports`)
- Foot: Settings. **Tally screen** (Gateway), Accounts Info, Design studio, Practice desk move to an "All tools" row that opens Ctrl+K pre-filtered to pages (no new screen, no shell bytes); they appear in the sidebar only for `full` / CA or when Tally keys are on.

**Defaults per type**: kirana = Home, Counter, Invoices, Customers, To collect, Purchases, Items & stock, Reports (8). Freelancer = Home, New invoice, Invoices, Customers, To collect, Expenses, Time & projects, Reports (8); GST / TDS rows only when a GSTIN exists or the user switches them on. Fix `PATH_MODULE` with a pack / type test for `/tables`, `/distribution`, `/manufacturing`.

**Phone**: bottom bar Home · Invoices (or Counter) · + · Money (`/receivables`) · More. "More" becomes a sheet: search box on top, the same 6 groups as a 2-column grid of the visible rows, then "All tools".

**Tabs: one rule for every page.** At most 5 primary tabs + a "More" menu holding the rest (same ids, same `?tab=`); a deep link to a "More" tab still selects it and shows its name in the strip.
- Books: Day book · Cash & bank · Ledger · Profit & loss · Balance sheet | More (13).
- GST: Overview · GSTR-1 · GSTR-3B · Match purchases (2B) | More; the existing four groups become the second level; export buttons collapse to one "Download" menu.
- Inventory: Stock · Movement · Low & dead · [pack desk] | More. Payroll: Employees · Attendance · Run payroll · Payments | More. Receivables: Who owes · Statements · Follow-ups · Advances | More. Reports: By customer · By item · By month · Profit | More. Time, Manufacturing: the pack desk first.
- Header actions: one primary button + an overflow menu on every page.

**Settings**: My business · Invoice defaults (numbering, due days, terms, payment terms, reminders) · Items & prices · What I use (the single home of business type, modules, packs; the Features content) · Display & language · Backup & companies · Users & security · Advanced (custom fields, currency rates, Tally keys, activity log). Old ids (`defaults`, `features`, `fields`, `activity`, `data`, `security`) redirect.

**Renames (labels only; Hindi and the six regional files follow)**: Clients → Customers (ग्राहक); Receivables → To collect (लेना बाकी); Expenses → Purchases & expenses (खरीद और खर्च); Inventory → Items & stock (माल / स्टॉक); Reconcile → Bank (बैंक मिलान); Exports → For your CA (CA के लिए फ़ाइलें); Gateway → Tally screen; Distribution → Routes & delivery; Practice desk → CA desk. Keep GSTR-1, GSTR-3B, TDS, TCS, HSN, e-Way, ledger, voucher, trial balance exactly as they are.

**First run**: Step 1 = 6 big cards (Shop, Restaurant / hotel, Wholesale / trading, Services, Manufacturing, Something else) with a search box ("pharmacy", "petrol pump", "society") that jumps to the right kind; sub-kinds on a second screen; the accountant option is a link ("I am an accountant, show everything"). The checklist counts the wizard's answers as done and has one highlighted "Next step" button; "Try the demo" becomes one short line.

**Empty states**: every list uses `EmptyState` with one primary action, one import action, one "Learn more" (Inventory already does this well; copy it).

**Editor**: default = Customer, Items, Total, one split "Save" button (the menu holds Save & new, Save draft, Save & share), one "Preview". Collapsed under "More options": payment schedule, attachments, shipping / other charges, extra discount, advanced tax, e-commerce operator (shown open only with the marketplace pack), template (one row "Design: Classic Orange · Change"). Fix the section numbering.

## 3. Constraints honoured

No storage-key or route changes; every `?tab=` id keeps resolving (labels and order only; `tests/gst-filing.test.ts`, `tests/palette-tabs.test.ts`). Help topics stay keyed by route / tab id (`tests/help-registry.test.ts`); Ctrl+K titles in `discover-r6-tabs.ts` updated with the renames; synonyms keep the old words so "Receivables" still finds the page. Key rows stay in `src/lib/keys/registry.ts`, no new keydown listeners. Shell: the regrouping is data in `NAV_GROUPS` (net fewer strings); "All tools" reuses the palette; the More sheet must be lazy (like `QuickCreateSheet`). Zero new lucide icons (drop `FolderTree`, `Keyboard`, `Building2` from the shell if unused elsewhere). `.btn` / `.seg` / `.chip` classes only; no text under 12 px; no em dash; `defineArea(en, hi)` with literal Hindi; renames replace strings, so the Hindi pack (396.1 / 400 kB) should not grow, but each lane must report its delta.

## 4. Lanes

| # | Lane | Owns (exclusive) | Proof | Bytes | Order |
|---|---|---|---|---|---|
| L1 | Nav model: groups, visibility fix, renames | `DashboardLayout.tsx` + `.module.css`, `shop-mode.ts`, `shop-presets.ts`, nav keys in `i18n/en.ts`, `hi.ts`, regional files | `tests/industry-packs.test.ts`, `keys-nav`, `i18n`, sidebar screenshots for kirana / services / full | First paint: must be ≤ 0 | First, after the perf lane lands |
| L2 | Phone bottom bar + lazy "More" sheet | new `components/layout/MoreSheet.tsx` + css, `QuickCreateSheet.tsx` | 375 px screenshots, `ios-ui`, modal-stack Escape | Lazy chunk; +1 preload name | After L1 |
| L3 | Tab rule: 5 + More | new `components/ui/TabStrip.tsx`, `page-tabs.ts`, `gst-tabs.ts`, the tab-strip block of each page in `src/pages/` except Settings | `palette-tabs`, `gst-filing`, `help-registry`, deep-link e2e for every old `?tab=` | Core: shared strip replaces 15 copies, expect a saving | Independent |
| L4 | Settings regroup | `pages/Settings.tsx`, `components/settings/*`, `topics-settings.ts` | old-tab redirect test, `help-registry`, phone height of each tab under 2,500 px | Lazy only | Independent; must keep L3's tab ids for Settings |
| L5 | First run + checklist + dashboard start | `SetupWizard.tsx` + css, `lib/onboarding.ts`, `checklist-steps.ts`, `help/SetupChecklistPanel.tsx`, `dashboard/DashboardStart.tsx` + `start.module.css` | `tests/onboarding.test.ts`, wizard walk screenshots, no sideways scroll at 375 | Lazy; Hindi pack +1 to 2 kB (watch the cap) | Independent |
| L6 | Editor default vs advanced | `components/creator/*`, `pages/InvoiceCreator.tsx` + css | `editor-keys`, e2e smoke, counts: ≤ 12 inputs and ≤ 15 buttons at rest | Lazy (editor chunk) | Independent |
| L7 | Page headers: one primary + overflow; empty states | `ui/PageHeader.tsx`, `ui/EmptyState.tsx`, header blocks via props only | `button-system`, before / after screenshots of GST, Inventory, Receivables | Core: small | After L3 (same page files: L7 passes props, L3 owns the pages; hand L7's page edits to L3 if they collide) |
| L8 | Words: Ctrl+K titles, synonyms, help titles, glossary | `lib/palette/*`, `discover-r6-tabs.ts`, `lib/help/topics-*.ts` (except settings), `glossary.ts` | `help-registry`, `help-hi-split`, `no-em-dash`, palette finds both old and new names | Hindi pack: neutral | After L1 fixes the names |

**Owner decisions needed before building**
1. Approve the rename list, above all "Clients → Customers" and "Receivables → To collect" (they touch documents' on-screen wording, not printed papers).
2. May existing companies (no `modules`, so "full") be offered a one-time "Tidy my menu" prompt, or must their sidebar stay exactly as it is today?
3. Unregistered businesses: hide GST / TDS rows by default (recommended)?
4. Bottom bar: replace Clients with Money (recommended), or keep Clients?
5. Regional languages (bn, gu, kn, mr, ta, te): translate the renames now, or let them fall back to English until reviewed?
6. Wizard: 6 cards + search (recommended), or keep all 19 cards and only regroup them under headings?
