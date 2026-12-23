# Glass: the app theme

_23 Dec 2026. This file decides colour, buttons and page layout for the invoice app. Where `IOS-UI.md`, `TYPE-SYSTEM.md`
or `BUTTON-SYSTEM.md` say something else about those, this file wins. Printed invoices are not part of it: templates keep
their own accents._

## The idea

The app should feel like a good iPhone or iPad app: glass panels that float over a quiet gray page, white rounded cards,
coloured icon tiles as in Settings, and one blue capsule that says what to do next.

| Part | Token or class | Rule |
|---|---|---|
| Page | `--bg-grouped` (#f2f2f7, black in dark) | Never white behind white cards. |
| Card | `surface.card`, `--r-20`, no border, no shadow | A block inside a card uses `--bg-grouped-3`; `--card-edge` inside a card turns into a hairline by itself. |
| Sidebar, phone tab bar, sheets, menus | `.material` + `--elev-2` | They float: a margin all round, large corners. |
| Menu row, everyday action, figure | `.tile` colours (`--sys-*-tile`) | One colour per place, set in `NAV_COLOURS` (`DashboardLayout.tsx`) and `SYS`. A colour is never the only signal. |
| Main action | `.btn.primary` (`--btn-main`) | One blue capsule per screen section. |
| Links, focus, selected row or tab | `--tint`, `--tint-soft` | Selected = tint text on a soft tint capsule. |
| The money: Home balance, invoice total, till dock, lock screen | `.on-navy` / `--navy`, `--navy-2`, with `--marigold` for the figure or the till's Save | The one deep-blue panel on a screen. A popover opened inside it needs `.off-navy`. |
| Good, waiting, late | `--sys-green`, `--sys-orange`, `--sys-red` | Always next to a word or a figure. |

Light, dark (true black) and high-contrast values live in `src/styles/ios.css`; components use tokens only.

## Type

The fonts stay: Chartist Sans for headings, Chartist Sans Flex for text and figures. Money reads first: figures are 600,
the page title is 2rem, the Home balance goes up to 3.75rem. The font files stop at weight 600, so nothing asks for more.

## Shape

Buttons and chips are capsules, icon buttons are circles, segmented controls are a gray track with a raised white thumb,
fields are filled gray with 10px corners and no outline, cards are 20px, the sidebar is 28px.
A button that is not ready is gray, never a dim blue.

## Page rules

1. **Money or work first.** Home opens with what customers owe; the editor opens with the customer and the items.
2. **One next step.** Setup shows a single step; the rest are behind "n of n done".
3. **Say a thing once.** No second link, badge or name for something already on the screen.
4. **Rows keep their action in view.** When a table is narrow, columns fold under each other before an action is cut off.
5. **Rare filters fold away** behind "Filters"; search and status stay out.
6. **Phones:** one column, the main action within thumb reach, no text cut by a button.
7. **The till never scrolls away.** On the counter, the total, change, Save, hold and recall sit in a deep-blue dock that stays
   at the bottom of the window. Cash, UPI and Card show; cheque and wallet open on request or with their key.

## The trade shapes the app

The company's type and packs decide this; there is no extra setting. A company that chose no trade sees the usual app.

| What | Decided by | Where it shows |
|---|---|---|
| First job: tables, counter or new invoice | `mainJob` (`src/lib/shop-mode.ts`) | Home's main button, the phone bar |
| Own desk: Clinic, Pump, Society, Pharmacy ... | `workDesk` | First sidebar group after Home, first Home tile |
| What customers are called: patients, guests, members, students (customers for everyone else) | `partyKey` | Sidebar row, page title |
| Everyday actions and their order | `homeActionIds`, `tradeJobs`, `sheetActionIds` (`src/lib/quick-create.ts`) | Home tiles, the phone "+" sheet |

A new trade adds its desk to `WORK_DESKS` or `STOCK_DESKS`, a `nav.w.*` label in English and Hindi, and a row in
`tests/trade-home.test.ts`.

## Icons and dates
- **Actions wear an icon plus a word** when they sit in a page's action row (Edit = pencil, load = package, count = clipboard). Never an icon alone unless the row is a compact table.
- **Each trade's desk has its own icon** (`src/components/layout/desk-icons.ts`), used by the menu and Home.
- **Day screens use `DayStepper`** (back a day, the date, forward a day, Today); forms use `DateField`. The calendar shows the day, how far it is from today, and its financial year and quarter; Sundays are red; today wears a small bar.
