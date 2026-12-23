---
paths:
  - "src/styles/**"
  - "src/**/*.css"
  - "src/components/ui/**"
  - "src/components/layout/**"
  - "src/fonts.css"
  - "src/lib/print-fonts.ts"
  - "docs/theme/**"
---

# Design system: type, buttons, interface

**Read `docs/theme/THEME.md` first** ("Glass", Dec 2026): it decides colour, buttons and page layout, and wins
over the older documents below where they differ.

- **Brand source of truth**: mrchartist.com (logo `public/branding/*`, tokens in `src/index.css`; app palette = gray page with white cards on phones, white window with gray group boxes on computers, blue main action, deep-blue money panel with marigold, orange kept only for the logo and the Ember template).
  **Type system** (`docs/theme/TYPE-SYSTEM.md`, licences `docs/theme/type/LICENSE.md`): three self-hosted OFL fonts only —
  Chartist Sans Flex (text / UI / numbers, `--font-body`, `--font-num`), Chartist Sans (headings 600, `--font-heading` =
  `--font-display`), Chartist Serif (italic accent, `--font-accent`); files + `OFL.txt` in `public/fonts/chartist-*`,
  `@font-face` in `src/fonts.css`, standalone print documents use `src/lib/print-fonts.ts`. Noto Sans Devanagari stays as
  the Devanagari-only script fallback. No text below 12px, no weight above 600 (`tests/type-system.test.ts`; printed-paper
  exceptions allow-listed there). Owner deviations: Indian comma grouping stays (invoice app).
  No em dash (U+2014) in visible text: sentences use a comma, colon, full stop or brackets, an empty cell is a plain "-",
  a place of supply prints "27 (Maharashtra)"; `tests/no-em-dash.test.ts` scans every string / template / JSX text token
  in `src/` (allow-list = ledger names and voucher classes matched by name, each with its reason); readers of old stored
  text keep accepting "—".
  Buttons follow the Mr Chartist button system (`docs/theme/BUTTON-SYSTEM.md`): every pressable kind (`.btn` + intent /
  size, `.join`, `.seg`, `.chip`, `.lk`) is drawn by `src/styles/buttons.css` (first paint, after `index.css`); the
  `controls.btn*` / `segment*` module classes only compose it, primary = blue with white
  text (one per section), a pressed toggle = ink, destructive = `danger` (loss red), no other coloured buttons; `tests/button-system.test.ts` guards it. `<Button>` in `src/components/ui/Button.tsx` for new code.
  **iOS-grade interface** (`docs/theme/IOS-UI.md`): tokens in `src/styles/ios.css` (old `index.css` names are aliases), contrast + per-package ratchets in `tests/ios-ui.test.ts`.
