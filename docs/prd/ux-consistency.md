# UX consistency pass (UX-C)

Owner request, 4 Dec 2026: "review the UI/UX and make it consistent and user-friendly in all possible ways, clean and effective". Design review by Fable. Evidence: 27 screens of the Demo company at 375x812 and 1280x900, light theme, plus `audit.json` (54 rows: no page-level sideways scroll, no text under 12px, one low-contrast hit: the disabled "Save invoice" label at 3.17:1). Screenshot names below are files in the review folder `uxreview/`. Dark theme was not shot; every lane re-shoots its screens in dark as part of its proof.

This builds on `docs/prd/ux-arrangement.md` (navigation, tabs 5 + More, Settings sections, one primary + "More actions", `EmptyActions`, renames). That pass arranged the app; this one makes the screens behave alike.

Not verified by me: byte effects (nothing was built), and which of the `src/styles` rules are dead (Lane A must find its own offsets).

## 1. Rules

Each rule is one line and can be checked by a source scan or a screenshot.

| # | Rule |
|---|---|
| R1 | **Page head**: title (the sidebar's word for the page), one subtitle of at most 90 characters and one sentence, then at most one ink primary button plus "More actions" (`HeaderActions`). No second ink button anywhere on the page at rest. |
| R2 | **Phone head**: header actions never scroll sideways or clip. They wrap, and the primary takes the free width. |
| R3 | **Slot order on every list or report page**: head, KPI tiles, tabs, filter bar, content. Tabs sit on the page, never inside a card. The period control is part of the filter bar. |
| R4 | **KPI tiles**: `StatCard` only, 2 columns on a phone (4 on desktop), at most 4 at rest. Money always carries ₹ with no space. A zero is never red or green. The same metric keeps one name and one tile colour on every page. |
| R5 | **Filter bar**: one row in a fixed order: search (leading, with the glass, no label above), one `.seg` for status (2 to 5 choices that replace each other), selects, the From and To dates as one unbreakable pair, export or print trailing. Independent on/off filters are `.chip`s. |
| R6 | **Period**: one control everywhere (`PeriodBar`): plain presets "This month, Last month, This quarter, This year, Last year, Custom". No MTD / QTD / YTD. A page that needs only a year or a month uses the same control with fewer presets. |
| R7 | **Row actions**: a row shows at most one labelled action; everything else is in a "⋯" row menu. Delete is the last menu item, red, and never a bare icon in the row. Action columns line up on every row. |
| R8 | **Destructive and blocking questions**: always the in-app `ConfirmDialog` (through `useAsk`), never `window.confirm`, `window.alert` or `window.prompt`. The confirm button names the act ("Delete invoice"), uses `danger`, and is not focused first. |
| R9 | **Feedback**: a finished action is a toast (`useToast`, with Undo where one exists). A field problem is inline text under the field. A page-level condition is one notice in the `notices` slot. A button is never disabled without a visible reason next to it. |
| R10 | **Empty states**: `EmptyState` with a title "No <things> yet" (never the page title), one sentence, one ink action, at most one import, then "Learn more". An empty table inside a card uses the same component, not bare text or a coloured box. One explanation per screen: subtitle, About strip and empty state never repeat each other. |
| R11 | **Dialog footers**: Cancel (secondary) leading, the one primary trailing, a destructive act in `danger`. Sizes only `sm` / `md` / `lg` / `xl`. On phones the footer is the sticky bar. |
| R12 | **Forms**: a visible label above every field (a placeholder is an example, never the label). Optional fields say "(optional)"; required fields carry no star. Help is one 12px line under the field. A setting that applies at once is a `Toggle`; a checkbox is only for picking rows or including items. |
| R13 | **Tables**: dates, document numbers and GSTINs never wrap. Money is right-aligned with two decimals. A party name gets one line with an ellipsis and a `title`. Nothing to show is a plain "-". Percentages show at most one decimal. |
| R14 | **Words**: one word per thing on screen: Customer (not client), Supplier (not vendor), Items & stock (not Inventory), CA desk (not practice desk), "To collect" and "To pay". Sentence case, a verb on every button, no code words (`gt`, `cur_gt`, UTF-8 BOM, SKU, DSO) without a plain phrase first. Download buttons read "Download CSV" / "Download Excel" / "Print". |
| R15 | **Status and notes**: status pills are sentence case with a dot. "Verify with your CA" is drawn one way (the indigo note pill). Cards are borderless; a bordered box is only for a group nested inside a card. |

## 2. Findings

P1 = friction (a user is slowed, misled or stuck). P2 = polish.

| # | Screen | Issue | Rule | Sev | Evidence |
|---|---|---|---|---|---|
| 1 | Invoices, To collect, Purchases, Items & stock, Cheques, Reports, Recurring, Time (phone) | KPI tiles stack one per row, so 3 to 4 tiles fill the whole first screen and the list starts below the fold. The page frame is 343px wide and `.statGrid` goes to 2 columns only from 360px. | R4 | P1 | `transactions-light-375x812.png`, `receivables-light-375x812.png`, `inventory-light-375x812.png`, `cheques-light-375x812.png` |
| 2 | To collect, Cheques, POS (phone) | Header actions are clipped with no hint that the row scrolls: "Remind all overdu", "Cheq", "Custo". `page.module.css` sets `overflow-x: auto` with the scrollbar hidden. | R2 | P1 | `receivables-light-375x812.png`, `cheques-light-375x812.png`, `pos-light-375x812.png` |
| 3 | Customers, editor, Invoices, top bar, checklist | The page is "Customers" but the button is "Add client", the editor says "Find client", "Client name *", "Client GSTIN", the Invoices column is "Client", the search says "Search invoices, clients, pages", the checklist says "Add your first client". | R14 | P1 | `clients-light-1280x900.png`, `editor-light-1280x900.png`, `transactions-light-1280x900.png`, `dashboard-light-1280x900.png` |
| 4 | Whole app | 44 `window.confirm` and 26 `window.alert` / `window.prompt` calls sit next to the in-app `ConfirmDialog` (48 files use it). The same delete asks in two different ways depending on the screen (Invoices and Purchases with warnings, Advances, Recycle bin, the pack desks). | R8 | P1 | source scan (`grep -rn "window.confirm(" src`) |
| 5 | Invoices, Customers, Purchases, Recurring | Row actions differ on every list: Invoices shows 4 or 5 unlabelled icons (the count changes per row, so columns do not line up), Customers shows 2 buttons + 5 icons on two lines, Purchases 3 icons, Recurring 4 buttons + a checkbox-like "End" + a bare red bin. A red bin is always one slip from Edit. | R7 | P1 | `transactions-light-1280x900.png`, `clients-light-1280x900.png`, `expenses-light-1280x900.png`, `recurring-light-1280x900.png` |
| 6 | Invoices, Purchases, Customers, Cheques, Items & stock, Books | Six filter bars, six layouts. Invoices: search, status `.seg`, type select, dates. Purchases: search, kind `.seg`, status select, category select, dates that wrap to a third row at 1280. Customers: search, chips, an unlabelled "Balance" sort select. Cheques: `.seg`, a labelled select, then search last with a label above and no glass. Books: single-choice chips where others use `.seg`. | R5 | P1 | `expenses-light-1280x900.png`, `cheques-light-1280x900.png`, `clients-light-1280x900.png`, `books-light-1280x900.png` |
| 7 | Books, Reports, GST, TDS, For your CA, Time | Five period pickers: 9 chips with MTD / QTD / YTD next to "This month" (Books, Reports), `.seg` + two selects (GST), a "Financial year" select above the tabs (TDS), a "Period" select in a card (For your CA), a week stepper (Time). On a phone Books shows saved views + 9 chips before any tab. | R6, R3 | P1 | `books-light-375x812.png`, `reports-light-375x812.png`, `gst-light-1280x900.png`, `tds-light-1280x900.png`, `exports-light-1280x900.png` |
| 8 | Editor (phone) | "Save invoice" is disabled and pale (3.17:1) with no reason shown. A new user cannot tell that the customer name is missing. | R9 | P1 | `editor-light-375x812.png`, `audit.json` |
| 9 | TDS, Payroll | The same explanation appears three times (subtitle, About strip, empty state). On a phone the first real control is below the fold. On TDS the KPI tiles come after the empty state and a note touches the card above it. | R10, R3 | P1 | `tds-light-375x812.png`, `tds-light-1280x900.png`, `payroll-light-375x812.png` |
| 10 | Tiles and tables | Jargon a shopkeeper will not know: "DSO (90 days)", "Collection efficiency", "Top debtors", "Payables", "ITC available", "SKUs", "Negative stock: All balances valid", "Vch type", "Vch no.", "Particulars", "Masters" (tab), "Returns & GRN", "Filer GSTIN", "Written to the JSON as gt / cur_gt", "UTF-8 BOM", "Tally-style". | R14 | P1 | `receivables-light-1280x900.png`, `expenses-light-1280x900.png`, `inventory-light-1280x900.png`, `books-light-1280x900.png`, `gst-light-1280x900.png`, `exports-light-375x812.png` |
| 11 | Time, For your CA, Payroll, Bank, Recurring | Primary button rule broken: Time has two ink buttons ("Add time", "Start timer"); For your CA has two ("1. Masters XML", "2. Vouchers XML"); Payroll's primary is inside a card, not the head; Bank has no head action and two "add account" buttons; each Recurring card has its own ink "Run now". | R1 | P1 | `time-light-1280x900.png`, `exports-light-1280x900.png`, `payroll-light-1280x900.png`, `reconcile-light-1280x900.png`, `recurring-light-1280x900.png` |
| 12 | Editor, POS | Placeholder used as the label ("Client name *", "Phone", "Name (optional)"). A star marks required here while Settings writes "(optional)" and a star on the same form. | R12 | P1 | `editor-light-1280x900.png`, `pos-light-1280x900.png`, `settings-light-1280x900.png` |
| 13 | Loans, TDS, Items & stock, Manufacturing, Time, Bank | Empty states differ: Loans repeats the page title and has no action; TDS uses a secondary button; Items & stock shows 3 buttons + link; Manufacturing shows a pink box reading "Add stock items in Inventory first. Inventory"; Time shows bare text in a table; Bank has an empty state and a second add button below. | R10 | P1 | `empty-loans-light-375x812.png`, `tds-light-1280x900.png`, `inventory-light-1280x900.png`, `manufacturing-light-1280x900.png`, `time-light-1280x900.png`, `reconcile-light-1280x900.png` |
| 14 | Money figures | "₹ 0.00" with a space on Items & stock vs "₹0.00" elsewhere; GST tiles and the ageing buckets show no ₹ while Reports and Invoices tiles do; a zero is red on Cheques ("Issued, not cleared") and Customers ("You'll give"); "Top-3 customer share" is red for no stated reason; percentages show 73.09%, 28.61%, 70.9%, 87%. | R4, R13 | P2 | `inventory-light-375x812.png`, `gst-light-1280x900.png`, `receivables-light-1280x900.png`, `cheques-light-1280x900.png`, `clients-light-375x812.png`, `reports-light-1280x900.png` |
| 15 | Books, Reports, CA desk, Purchases | Dates wrap inside cells ("11 Jun / 2026", "15 Oct / 2026", "25 Nov / 2026"); supplier and customer names wrap to 3 or 4 lines on Purchases and Reports while Invoices truncates them; "17 Sept" beside three-letter months. | R13 | P2 | `books-light-1280x900.png`, `reports-light-1280x900.png`, `practice-light-1280x900.png`, `expenses-light-1280x900.png` |
| 16 | Same metric, different look | "Billed" is a blue tile on Home and gray on Invoices; "Outstanding" (Home, Invoices) is "Net outstanding" on To collect with a different icon and colour; "You'll get" on Customers is the same number again. | R4 | P2 | `dashboard-light-1280x900.png`, `transactions-light-1280x900.png`, `receivables-light-1280x900.png`, `clients-light-1280x900.png` |
| 17 | Supplier / vendor, old names | "Supplier bills" (subtitle), "Vendors" (tab), "Owed to vendors" (tile), "Unknown vendor" (Books); "Inventory" button on Manufacturing; "practice desk" in the CA desk text; sidebar "POS" vs page "POS quick bill"; sidebar "Dashboard" vs phone "Home"; sidebar "Manufacturing" vs page "Manufacturing & stock vouchers"; "Aging" tab. | R14 | P2 | `expenses-light-1280x900.png`, `manufacturing-light-1280x900.png`, `practice-light-375x812.png`, `pos-light-1280x900.png`, `receivables-light-1280x900.png` |
| 18 | Download words | "CSV", "Export CSV", "Excel", "XLSX", "Download", "Print" for the same act, in four places on the page (head, toolbar, card, table bar). | R14, R5 | P2 | `books-light-1280x900.png`, `time-light-1280x900.png`, `practice-light-1280x900.png`, `cheques-light-1280x900.png` |
| 19 | Items & stock | A second toolbar sits between the tiles and the tabs (costing select, a checkbox, 5 buttons) although "More actions" exists; the tabs are inside a card (also on Manufacturing) while every other page has them on the page. | R1, R3 | P2 | `inventory-light-1280x900.png`, `manufacturing-light-1280x900.png` |
| 20 | Settings | Its tab strip has icons and scrolls sideways (the 7th tab is cut) while every other page uses 5 + More without icons; delete profile is a bare red bin. | R3, R7 | P2 | `settings-light-1280x900.png`, `settings-light-375x812.png` |
| 21 | Tally screen, Items & stock, For your CA | Settings that apply at once are native checkboxes ("Tally terms", "Tally keys", "Delivery challans reduce stock", "UTF-8 BOM"), 13px on the Tally screen. The app has 382 checkboxes and 5 `Toggle`s. | R12 | P2 | `gateway-light-1280x900.png`, `inventory-light-1280x900.png`, `exports-light-1280x900.png` |
| 22 | "Verify with your CA" | Drawn four ways: gold pill (Books), shield row with a disclosure triangle (GST), plain sentence (TDS, CA desk, Tally screen). | R15 | P2 | `books-light-1280x900.png`, `gst-light-1280x900.png`, `tds-light-1280x900.png`, `gateway-light-1280x900.png` |
| 23 | CA desk, GST steps, Routes "Areas / Routes", Help | Bordered cards beside the standard borderless ones; the GST step cards are uneven; the Help dialog has a stray search glass above the "Search help" label. | R15, R12 | P2 | `practice-light-1280x900.png`, `gst-light-1280x900.png`, `distribution-light-1280x900.png`, `help-light-375x812.png` |
| 24 | Home | "₹ ₹ Payment in" (icon plus the sign in the label); "Skip" hangs alone under the next-step button on a phone. | R14 | P2 | `dashboard-light-375x812.png`, `dashboard-light-1280x900.png` |
| 25 | Recurring, Time | Status pill "active" in lower case; label "Rate default rate"; four unlabelled-looking empty fields above the timer on a phone. | R15, R12 | P2 | `recurring-light-1280x900.png`, `time-light-375x812.png` |
| 26 | Editor | Three link styles in one column: bold text ("Cash sale (walk-in)", "More details"), underlined ("+ Amount received", "Change", "Show live preview"), and a capsule ("Find client"). | R1 | P2 | `editor-light-1280x900.png` |

## 3. Lanes (seven)

### How the lanes stay parallel

- **Order**: Lane A lands step **A0** first (new API and inert CSS hooks only, a small diff). B to G and the rest of A then run at the same time from that commit. Lane F merges last (it carries the app-wide dialog guard).
- **Contracts A0 ships**
  - `useAsk()` in `src/components/ui/ConfirmDialog.tsx`, shaped like `useToast`:
    `const { ask, askNode } = useAsk(); if (!(await ask({ title, message, confirmLabel, destructive: true }))) return;` then render `{askNode}`.
  - `RowActions` in `src/components/ui/HeaderActions.tsx` (already in the `ui-tabs` chunk group, so `vite.config.ts` is not touched):
    `<RowActions label="Actions for INV/…" primary={<button className="btn sm">…</button>} more={[…MenuItem, { label: 'Delete', destructive: true, separator: true, onSelect }]} />`. Trigger: `.btn icon sm quiet` with the text glyph "⋯" (no new lucide icon).
  - `EmptyState` gains `size="sm"` for empties inside a card or table.
  - `Field` in `src/components/ui/TypedInput.tsx` (or the existing label helper if one is there): label above, "(optional)" suffix, help line, error line with `aria-describedby`. Used by F; others may adopt it.
  - CSS hooks that do nothing until A's CSS exists: `data-filter-bar`, `data-filter-dates`, `data-filter-end`, `data-col="date" | "id" | "num" | "name"`.
- **Strings**: only Lane G edits `src/i18n/**`. Other lanes reuse existing keys; a new string goes in a `defineArea(en, hi)` block in the lane's own component file (literal Hindi) and counts against that lane's 0.1 kB. A lane that wants an existing string reworded lists it in its hand-back for G, it does not edit it.
- **Tests**: one file per lane (`tests/uxc-<lane>.test.ts`).
- **Nobody edits**: `src/layouts/DashboardLayout.tsx` and its CSS, `src/lib/utils.ts`, `src/main.tsx`, `src/App.tsx`, and the off-limits list in section 4.
- **Proof for every lane**: re-run the review walk for its screens at 375 and 1280, light and dark; `typecheck`, `lint`, `test`; one shared build at merge with `check:size`.
- **Bytes, every lane**: first paint 0; core ≤ +1.5 kB; Hindi ≤ +0.1 kB (G: replace, never add; report the delta against 398.4 / 400 kB).

### Lane A: frame and primitives

- **Owns**: `src/components/ui/**`, `src/styles/**`, `src/lib/modal-stack.ts`, `tests/uxc-frame.test.ts`, the R4 / R5 / R11 notes in `docs/theme/IOS-UI.md`.
- **Goal**: fix what every page inherits (findings 1, 2, 15), and give F and G the dialog and focus behaviour they rely on.
- **Changes**
  1. A0: the contracts above.
  2. `.statGrid`: 2 columns from a 300px container; the figure scales with the tile (container units, floor 17px) so "₹12,04,756.00" fits a 150px tile; a lone last tile spans the row.
  3. Phone `.actions` (`page.module.css`): remove `overflow-x: auto`; wrap; the primary grows into the free width, label truncates.
  4. CSS for `[data-filter-bar]` (search grows, then `.seg`, selects, the date pair kept together, `[data-filter-end]` trailing; on a phone search is row one) and for `[data-col]` (date / id no-wrap, num right-aligned tabular, name one line with an ellipsis).
  5. `Modal`: one footer layout (Cancel leading, primary trailing, sticky bar on phones); focus goes to the first field (or the dialog title when there is none), never to a destructive button, and returns to the opener on close. `Menu` and `RowActions`: arrow keys, Home / End, Escape returns focus to the trigger.
  6. `StatusBadge`: any label, rendered sentence case. `Toggle`: label + optional help line as one row, so pages stop hand-building it.
- **Verify**: re-shoot Invoices, To collect, Cheques, Items & stock, Reports at 375 (tiles in 2 columns, a list row visible on Invoices, no clipped head button). `tests/uxc-frame.test.ts`: phone `.actions` has no `overflow-x`; `.statGrid` has the 2-column floor; `useAsk` and `RowActions` are exported; no native dialog in `src/components/ui`. Keep `button-system`, `ios-ui`, `type-system`, `a11y-dialogs`, `tab-strip` green.
- **Bytes note**: most of these files are first paint; pay for added CSS by removing rules in the same files (the table container queries that sit in both `page.module.css` and `surface.module.css` are a candidate, not checked by me).

### Lane B: selling lists

- **Owns**: `src/pages/{Transactions,Clients,Recurring}.tsx` and their `.module.css`; `src/components/{clients,khata}/**`; `src/components/recurring/**` except `RecurringEditor.tsx`; `src/components/invoicing-ux/**` except `BulkCollectDialog.tsx` and `ReportViewsBar.tsx`; `tests/uxc-sell.test.ts`.
- **Goal**: Invoices, Customers and Recurring read as one family (findings 5, 6, 11, 14, 16, 25).
- **Changes**
  1. Filter bars to R5 (`data-filter-bar`): Invoices as the model; Customers' sort select gets the visible label "Sort by" and sits after the chips.
  2. `RowActions`: Invoices keeps "Record payment" visible (the slot stays when nothing is due, so columns line up); Customers keeps "₹ Received"; a Recurring card keeps "Run now" as a secondary and moves Pause, Skip next, Edit, End, Delete into the menu.
  3. Customers' summary card: "Remind all overdue" and "Send everyone their balance" move into More actions; a zero "You'll give" is not red.
  4. Same tile name, icon and colour as Home for Billed, Received, Outstanding; `data-col` on cells; party names one line.
  5. Native dialogs in owned files to `useAsk` / toast.
- **Verify**: re-shoot the three pages at both sizes. Test: zero native dialogs in owned files; the three pages render `HeaderActions` and `data-filter-bar`; no `Trash2` rendered outside a `more=[…]` list. Keep `quiet-customers`, `phone-bar`, e2e smoke green.

### Lane C: money lists

- **Owns**: `src/pages/{Expenses,Receivables,Cheques,Loans,Reconcile}.tsx` and their `.module.css`; `src/components/{receivables,collections,advances,cheques,bank,interest}/**`; `src/components/purchases/**` except `GrnModal.tsx` and `ReturnsTab.tsx`; `tests/uxc-money.test.ts`.
- **Goal**: findings 2 (page side), 4 to 6, 11, 13, 14.
- **Changes**
  1. Purchases filter bar to R5: status becomes the `.seg`, kind and category selects follow, dates as one pair (no third row at 1280); `RowActions` with "Pay" visible.
  2. Cheques: `HeaderActions` (primary "Cheque received"; "Issue cheque" and the download in More actions); search first with the glass, no label above.
  3. Bank: primary "Import statement" in the head, one "Add account", one empty block. Loans: empty title "No loans yet" with the action inside.
  4. To collect: ₹ on the ageing buckets; percentages one decimal; no red on a zero (also Cheques).
  5. Native dialogs in owned files (`AdvancesTab`, `WriteOffRegister`, `settle-actions.ts`' default, `EpayConfirmPanel`, Purchases' "Delete anyway?") to `useAsk` / toast, keeping the warning text.
  6. `data-col` on cells; supplier names one line.
- **Verify**: re-shoot the five pages at both sizes. Test: zero native dialogs in owned files; Expenses, Receivables, Cheques, Reconcile, Loans render `HeaderActions`; Expenses and Cheques have `data-filter-bar`. Keep `no-cash-readers`, money and purchase-contract tests green.

### Lane D: stock, counter and work

- **Owns**: `src/pages/{Inventory,Pos,Manufacturing,Distribution,Time,Payroll,OrderPad}.tsx` and their `.module.css`; `src/components/{inventory,pos,pos-retail,pos-returns,manufacturing,mfg,production,distribution,time,payroll,masters,job-work,dispatch}/**`; `tests/uxc-work.test.ts`.
- **Goal**: findings 11, 13, 19, 25 and the POS head.
- **Changes**
  1. POS: head to `HeaderActions` ("Open shift" visible, the rest in More actions), nothing clips at 375; visible labels on the customer fields; key hints stay.
  2. Items & stock: Godowns, Groups & categories, Units, Distribution, "Import from catalogue" into More actions; costing and "Delivery challans reduce stock" as one quiet row under the tabs with a `Toggle`; tabs out of the card (also Manufacturing); empty state one primary + one import; "₹ 0.00" without the space (also `StockQueryTab.tsx`).
  3. Time: one ink button ("Add time" in the head; "Start timer" secondary); timer-row labels fixed; empty timesheet uses `EmptyState size="sm"`.
  4. Payroll: "Add employee" to the head. Manufacturing: the pink box becomes an `EmptyState` with "Add an item" to `/inventory?new=1`. Routes: the "Areas" / "Routes" boxes follow the nested-group look.
  5. Native dialogs in owned files to `useAsk` / toast; `data-col` on cells.
- **Verify**: re-shoot POS, Items & stock, Manufacturing, Time, Payroll, Routes at both sizes. Test: zero native dialogs in owned files; `Pos.tsx`, `Payroll.tsx`, `Time.tsx` use `HeaderActions`; `Inventory.tsx` and `Manufacturing.tsx` render `TabStrip` outside a card (scan the `tabs=` prop of `<Page>`). Keep `phone-counter`, `check:flows`, e2e smoke green.

### Lane E: accounts, tax, Home and Settings

- **Owns**: `src/pages/{Books,Reports,GstReports,Tds,Exports,Practice,Gateway,Dashboard,Settings}.tsx` and their `.module.css`; `src/components/{books,reports,gst-reports,tds,exports,practice,gateway,dashboard,settings,year-end,voucher-types,cost-centres,einvoice,companies,security,sync,trust,vault,import}/**`; `src/components/invoicing-ux/ReportViewsBar.tsx`; `tests/uxc-accounts.test.ts`.
- **Goal**: findings 7, 9 (page side), 14, 15, 18, 20 to 23.
- **Changes**
  1. Period to R6: `PeriodBar` shows six plain presets (the MTD / QTD / YTD chips go; their keyboard rows keep working through the registry). TDS and For your CA use `PeriodBar` with the year presets; GST keeps month / quarter / year but takes the same look and sits in the filter slot. On phones the bar collapses to one button showing the chosen range that opens the presets as a sheet.
  2. Saved views (`ReportViewsBar`): becomes one "Saved views" item in More actions on Books and Reports; the bar is not on the page at rest.
  3. Slot order to R3 on TDS (tiles above the tabs, the Act note inside the notices slot) and GST (the turnover fields move under "More actions → Turnover for the JSON", with a plain label first: "Last year's sales (₹)").
  4. One CA note: the indigo pill from IOS-UI 2.7 on Books, GST, TDS, CA desk, Tally screen.
  5. Tiles: ₹ on GST tiles; no meaning colour on "Top-3 customer share"; For your CA's count tiles use `StatCard`; one ink button there ("Download for Tally", a `.join` or menu holding Masters and Vouchers).
  6. Download words to R14 and into `[data-filter-end]` or More actions; Reports and Books get no page primary (reading pages), only More actions.
  7. Settings: the shared `TabStrip` (5 + More, no icons); delete profile into a menu with `useAsk`. Tally screen and Items-style switches to `Toggle`. Borderless cards on CA desk; equal GST step cards.
  8. `data-col` on all report tables; native dialogs in this territory to `useAsk`.
- **Verify**: re-shoot Books, Reports, GST, TDS, For your CA, CA desk, Tally screen, Settings, Home at both sizes; on a phone the first Books row is visible without scrolling past chips. Test: only `PeriodBar` renders period presets; zero native dialogs in owned files; `Settings.tsx` imports `TabStrip`. Keep `settings-sections`, `gst-filing`, `palette-tabs`, `tab-strip`, `help-registry`, `tests/e2e/tab-links.mjs` green. Dashboard is first paint: net 0 there.

### Lane F: forms, dialogs and confirmations

- **Owns**: the editor: `src/pages/InvoiceCreator.tsx` + `.module.css`, `src/components/{creator,scan,capture}/**`; the shared form dialogs: `src/components/{modals,documents}/**`; the pack and leftover desks: `src/components/{agri,amc,approvals,attachments,audit,branches,brand,construction,custom-fields,demo,extras7u,fuel,hotel,institutions,logistics,loyalty,manpower,marketplace,nonprofit,onboarding,prof,property,pwa,restaurant,retail,share,society,solar,split,transport,travel,works}/**`; `src/components/retail-r9/**` except `DevicesDesk.tsx`; `src/components/services-r10/**` except `WorkshopDesk.tsx` and `ClaimsView.tsx`; `src/components/trade/**` except `ClaimsTab.tsx`; `tests/uxc-forms.test.ts` and the app-wide `tests/uxc-dialogs.test.ts`.
- **Goal**: findings 4 (the largest share: about 45 of the 70 native dialogs are here), 8, 12, 26, and R11 / R12 across every form dialog.
- **Changes**
  1. Editor: Save is always enabled; pressing it with gaps shows the store's messages inline under the fields and scrolls to the first (R9). Visible labels above "Customer name", "GSTIN (optional)", "Phone (optional)". One link style in the side column (`.lk`). The editor's own `alert` (`InvoiceCreator.tsx`, `DocumentActions.tsx`) becomes a toast or inline text.
  2. `ClientFormModal`, `PaymentModal`, credit / debit note, cancel, amend and write-off style dialogs: labels above fields, "(optional)" instead of stars, one help line, errors inline; footer Cancel + one primary; sizes from the four tokens only; the confirm button names the act ("Cancel invoice", "Record payment").
  3. Every `window.confirm` / `alert` / `prompt` in the owned desks: confirm to `useAsk` (destructive ones in `danger` with the object named: "Delete tag KT-014?"); alert to toast (done) or inline text (problem); prompt to a small `Modal` with one labelled field.
  4. Settings that apply at once inside these desks: `Toggle`, not a checkbox (only where the switch saves on change).
  5. `tests/uxc-dialogs.test.ts` (merged last): scans all of `src/**` for native dialogs; the allow-list holds only the off-limits files (reason "P2 sweep"), `boot-unavailable.ts` and `storage.ts` (no React at that point).
- **Verify**: re-shoot the editor at both sizes plus four dialogs opened (add customer, record payment, cancel invoice, credit note) at 375 and 1280. `tests/uxc-forms.test.ts`: in `creator/**` and `modals/**` no `<input` has a `placeholder` without a label (by `htmlFor` / `aria-labelledby`); no `*` inside a label string of the owned files' local areas; every `footer={` in owned files ends with a primary or danger button. Keep `editor-keys`, `a11y-dialogs`, pack tests, e2e smoke green; the editor's at-rest counts (12 inputs, 15 buttons) must not rise.

### Lane G: words, Hindi, keyboard and focus

- **Owns**: `src/i18n/**` (English, Hindi, six regional files, all areas); `src/lib/help/**`; `src/components/help/**`; `src/components/layout/HelpModal.*`; `src/lib/palette/**`, `src/lib/discover-r6-tabs.ts`, `src/components/{command,discover}/**`; `src/lib/keys/**` and `src/components/keys/**`; `tests/uxc-words.test.ts`, `tests/e2e/uxc-focus.mjs`.
- **Goal**: findings 3, 9 (strip side), 10, 17, 18 (words), 23 (Help), 24; one voice in English and Hindi; every screen usable from the keyboard.
- **Changes: words**
  1. Customer everywhere on screen ("Add customer", "Find customer", "Customer name", "Customer" column, "Search invoices, customers, pages", "Add your first customer"). Printed papers and stored field names do not change. The regional files key on the English text: each changed English string moves its key in `bn`, `gu`, `kn`, `mr`, `ta`, `te` in the same commit.
  2. Supplier everywhere on screen; "Items & stock" for "Inventory" leftovers; "CA desk" for "practice desk"; "Ageing"; sidebar "Counter (POS)" and the page title the same; Manufacturing title "Production"; "Payment in" without the second ₹.
  3. Plain tile and column words, the term kept in the hint: "Average days to get paid" (DSO), "Collected out of billed", "Biggest dues", "To pay", "GST you can claim (ITC)", "Items" (SKUs), "Type" / "Number" / "Details" (Vch type, Vch no., Particulars), "Setup" (Masters tab label, id unchanged), "Returns & goods received", "Keep ₹ readable in Excel". Subtitles: one sentence under 90 characters.
  4. Sentence case and verbs: every button label starts with a verb ("Download CSV", "Download Excel", "Print", "Add account"); no title case; "Hide strips" becomes "Hide these notes".
  5. Hindi: the same thing gets the same Hindi word everywhere (ग्राहक, सप्लायर, माल / स्टॉक, लेना बाकी, देना बाकी); renames replace strings, so the pack must not grow. Where a Hindi line is longer than its old one, shorten another line in the same area.
  6. `AboutStrip`: never on a tab that shows its empty state; one line with "More" on phones. Help dialog: the search glass inside the field, topic cards borderless.
- **Changes: keyboard and focus**
  7. Key registry labels follow the new words; the removed MTD / QTD / YTD chips keep their rows working (coordinate ids with Lane E through the registry, no new listeners).
  8. `tests/e2e/uxc-focus.mjs`: a Playwright walk over the 27 review screens: Tab reaches the primary button within 12 stops from the page top; every focus stop has a visible ring and an accessible name (icon buttons included); a row menu opens with Enter, moves with arrows and returns focus on Escape; a dialog traps Tab, closes on Escape and returns focus to its opener; a confirm never starts on the destructive button. Defects in other lanes' files are reported to that lane (or to A for `Modal` / `Menu`), not edited.
- **Verify**: re-shoot Customers, Editor, Purchases, To collect, Help, TDS, Payroll at both sizes, plus Home and Invoices in Hindi. `tests/uxc-words.test.ts` scans English values in `src/i18n/**`: none matches `/\bclients?\b/i`, `/\bvendors?\b/i`, `/\binventory\b/i`, "practice desk", `MTD|QTD|YTD`, `₹ ₹` (allow-list by key with a reason: printed papers, Tally XML labels, ledger names); no subtitle key over 90 characters; button-label keys (`*.add`, `*.btn*`, `*.download*`) do not start with a capitalised second word. Keep `no-em-dash`, `palette-words`, `help-registry`, `help-hi-split`, `i18n`, `keys-stub`, `type-system` green; Ctrl+K still finds "clients", "vendors", "inventory" through synonyms.
- **Bytes note**: nav, shell and key-stub strings are first paint: same length or shorter.


## 4. Off-limits for all seven lanes

- Build and budgets: `vite.config.ts`, `scripts/vite-*.mjs`, `scripts/check-bundle-size.mjs`.
- The P2 sweep's spots: `src/components/templates/**`, `InvoicePreview.tsx`, the restaurant Tables header (`src/pages/Tables.tsx` stays untouched), the Dashboard "Receivables" tile word (Lane D and Lane E leave that tile label and its key alone), the Recurring new-schedule dialog (`src/components/recurring/RecurringEditor.tsx`), stock receipt notes (`src/components/purchases/GrnModal.tsx`, `ReturnsTab.tsx`, `src/lib/receipt-notes.ts`), `src/components/invoicing-ux/BulkCollectDialog.tsx`, and the Claims / Workshop / Devices desks (`trade/ClaimsTab.tsx`, `services-r10/ClaimsView.tsx`, `services-r10/WorkshopDesk.tsx`, `retail-r9/DevicesDesk.tsx`).
- Unchanged by design: routes, `?tab=` ids, storage keys, printed papers, the Tally screen's own vocabulary and key hints, GST / TDS / HSN / e-Way terms the law uses.

Native dialogs left in off-limits files are listed in Lane F's `tests/uxc-dialogs.test.ts` allow-list with the reason 'P2 sweep', to be removed when that sweep lands.

## Owner decisions

1. **Supplier or vendor?** The plan uses "Supplier" on screen (the subtitle already says it, and GST law uses it). Say so if "Vendor" should win.
2. **Row actions**: one visible action plus a "⋯" menu means View, Edit and Duplicate on Invoices move one tap further away. The gain is that Delete can no longer be hit by mistake and rows line up. Say so if Edit should stay visible on desktop.
3. **Editor Save**: always enabled, with the missing fields named on press, instead of a disabled button.
4. **MTD / QTD / YTD chips removed** from Books and Reports (the Tally keys still work).

## Appendix: what moved from the five-lane plan

- Old B split into B (selling lists) and C (money lists).
- Old C lost the editor to F and is now D; old D is E.
- Old E split: the pack desks' native-dialog sweep, the editor's form fixes and the shared form dialogs (`modals`, `documents`) are F; words, help and palette are G, which also takes `lib/keys` + `components/keys` (from old D) and the focus walk.
- Not verified: the exact count of native dialogs per lane after the split (the total of 70 comes from a source scan; the per-lane shares are estimates from the file list).