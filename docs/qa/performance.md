# Performance, offline and security-header QA

Measured on the production build (`vite build`, Vite 8 / rolldown) at base commit `c9dfa2f`, headless
Chromium 1194 via Playwright 1.56, served from loopback with the headers in `public/_headers`.
Re-run everything with:

```bash
npm run build
npm run check:size                 # bundle budgets (gzip)
node scripts/verify-offline.mjs    # service worker / offline / update / CSP-on-routes (exit 1 on failure)
node tests/perf/run.mjs            # load, memory (300 invoices), typing latency, CSP sweep (PDF, QR, logo, SW)
THROTTLE=1 node tests/perf/run.mjs # same under ~Fast 4G (40 ms RTT, 1.6 Mbit/s) + 4x CPU slowdown
DIST_DIR=/path/to/other/dist node tests/perf/run.mjs   # compare another build
```

None of these are part of `npm test`. Playwright is deliberately not a project dependency (resolved
from the global install, or `npm i -D playwright` locally).

## 1. Bundle size

The "457 kB main chunk" in the brief does not exist at this commit: the entry chunk was 130 kB. The real
problem was different: `InvoicePreview.tsx` statically imports `jspdf` + `html-to-image` and the old
`manualChunks` put them into `vendor-pdf` (613 kB raw / 181 kB gz), which `index.html` then
`modulepreload`ed. So the **PDF stack was downloaded and parsed on every first paint**, even on the login page.
`framer-motion` was named in `manualChunks` but is neither installed nor imported (dead reference, removed).

| JS needed before first paint | raw | gzip |
|---|---|---|
| Before (HEAD) | 1001 kB | 295 kB |
| After `vite.config.ts` change only (this branch) | 807 kB | 241 kB |
| After config + the two `src/` diffs below (measured on a scratch copy) | 277 kB | ~90 kB |

Total JS (everything, incl. lazy chunks) is ~345-361 kB gz in all variants; it simply is no longer on the
critical path.

Per-chunk, before: `index` 130.5 / 29.8 gz, `vendor-react` 229.8 / 73.4, `vendor-ui` 27.4 / 10.1,
`vendor-pdf` 613.1 / 181.5, `index.es` (jspdf's canvg) 151.4 / 48.9, `purify` 22.4 / 8.8.
After config+src: `index` 17.0 / 5.0, `vendor-react` 230.9 / 73.8, `vendor-ui` 28.3 / 10.5, five route chunks
(2-21 kB gz each), `jspdf` 399.6 / 129.7, `html2canvas` 199.6 / 46.8, `index.es` 151.4 / 48.9, `purify` 22.4 / 8.8
(the last four are loaded only on first "Download PDF").

### What changed in `vite.config.ts`
- Vendor chunks only for `react*` and `lucide-react`/`zustand`/`clsx` (long-term cacheable). `qrcode.react` was in
  `vendor-ui` until PERF-4 (2026-10-29), see the end of this file.
- **No manual chunk for the PDF stack.** Tried it: rolldown hoists a shared CJS-interop helper into
  `vendor-pdf`, so `vendor-react` imports from it and the PDF chunk is preloaded anyway (+180 kB gz).
  Letting `import()` split it naturally gives clean lazy chunks.
- `target: 'es2022'`, `chunkSizeWarningLimit` raised to 650 (jspdf is lazy); real budgets live in
  `scripts/check-bundle-size.mjs` (initial 100 kB gz, entry 6 kB gz, total 400 kB gz, ~10 % over the
  optimised result). `rolldownOptions` retained.

### REQUIRED `src/` diffs (lead applies; CI budget check fails until they land)

1. `src/components/preview/InvoicePreview.tsx` - load the PDF libs on demand:
```diff
-import { toPng } from 'html-to-image';
-import { jsPDF } from 'jspdf';
@@ const handleExportPDF = async () => {
     if (!previewRef.current) return;
     try {
+      const [{ toPng }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
       const dataUrl = await toPng(previewRef.current, { quality: 1, pixelRatio: 3, cacheBust: true });
```
2. `src/App.tsx` - route-level code splitting (all pages are currently eager):
```diff
-import { useState } from 'react';
+import { lazy, Suspense, useState } from 'react';
-import { Dashboard } from './pages/Dashboard';
-import { Transactions } from './pages/Transactions';
-import { InvoiceCreator } from './pages/InvoiceCreator';
-import { Clients } from './pages/Clients';
-import { Settings } from './pages/Settings';
+const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
+const Transactions = lazy(() => import('./pages/Transactions').then(m => ({ default: m.Transactions })));
+const InvoiceCreator = lazy(() => import('./pages/InvoiceCreator').then(m => ({ default: m.InvoiceCreator })));
+const Clients = lazy(() => import('./pages/Clients').then(m => ({ default: m.Clients })));
+const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
@@
-      <Routes>
+      <Suspense fallback={null}><Routes>
@@
-      </Routes>
+      </Routes></Suspense>
```
(Better: put `<Suspense>` inside `DashboardLayout` around its children so the sidebar stays mounted while a
route chunk loads. `react-refresh/only-export-components` is unaffected.) Because `sw.js` precaches every
chunk, lazy routes still work offline.

3. **Register the service worker** (nothing in `src/` or `index.html` registers it today - verified: "app registers
   sw by itself: false"). In `src/main.tsx`, after `render(...)`:
```ts
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      // A new build is installed and waiting: tell the user, and on "Reload" do
      //   reg.waiting?.postMessage('SKIP_WAITING'); then location.reload() on 'controllerchange'.
      reg.addEventListener('updatefound', () => { /* optional toast */ });
    }).catch(() => { /* offline support is optional */ });
  });
}
```
   Without the toast the new version simply activates on the next full close/reopen of all tabs.

### Recommended `src/` follow-ups (not required for the budgets)
- **Third-party avatars break offline, leak the user's name and the "no network calls" rule**:
  `src/layouts/DashboardLayout.tsx:96` and `src/pages/InvoiceCreator.tsx:286` load
  `https://api.dicebear.com/7.x/.../svg?seed=<name>`. Under the CSP (`img-src 'self' data: blob:`) they are
  blocked (11-36 violations per session). Replace with a local initials circle, e.g.
  `<span className="avatar">{(name||'?').slice(0,2).toUpperCase()}</span>`. If you must keep it, add
  `https://api.dicebear.com` to `img-src` in all four header files and accept that it is offline-broken.
- `src/index.css:7` `@import url(fonts.googleapis.com...)` duplicates the `<link>` in `index.html` (two requests,
  render-blocking CSS chain). Delete the `@import`. Better still: self-host the 5 font families under
  `public/fonts` (woff2) to make first paint independent of Google and let CSP drop the Google origins.
- `/transactions` with 300 invoices produces 235-280 ms long tasks (unvirtualised table). Window/paginate the list
  (e.g. render 50 rows, "show more"), and memoise the row component.

## 2. Runtime measurements (loopback, desktop CPU)

Load (median of 3 cold loads, no service worker), `/` and `/invoice`:

| | FCP | LCP | CLS | transfer |
|---|---|---|---|---|
| Before, unthrottled | 308-400 / 336-424 ms | 740-816 / 768-872 ms | 0 | 1002 kB |
| After config+src, unthrottled | 536-620 / 560-692 ms | 968-1084 / 988-1124 ms | 0 | 305-364 kB |
| Before, Fast 4G + 4x CPU | 5880 / 6120 ms | 6328 / 6580 ms | 0 | 1002 kB |
| After config+src, Fast 4G + 4x CPU | 2600 / 3416 ms | 3080 / 3984 ms | 0 | 305-364 kB |

Honest caveat: on loopback (zero latency, unlimited bandwidth) the lazy version is ~150-250 ms *slower* to FCP, because
routes now load as a request waterfall (entry, then route chunk, then its shared chunks) and nothing is saved by
sending fewer bytes. On the throttled profile (the realistic one) first paint drops from ~5.9 s to ~2.6 s (-56 %). With
the service worker installed, repeat visits are served from cache and the waterfall disappears. If the loopback
regression matters, mitigate by adding `import('./pages/Dashboard')` prefetch in an idle callback after first render,
or keep `Dashboard` eager and lazy-load only the other routes. CLS is 0 on both
screens. Google Fonts are unreachable in this sandbox (expected, requests aborted by the harness).

SPA route transitions (click nav link to painted route): 80-125 ms before; 110-210 ms after lazy routes on the first visit to
each route (one chunk fetch), then instant. Use `<Suspense>` inside the layout to avoid a blank flash.

300 invoices (seeded via localStorage, 422 kB JSON): JS heap 7.0 MB on `/`, 9.8-10.3 MB on `/transactions`,
6.6 MB on `/clients` (empty-store baseline 5.8-6.3 MB). No leaks or page errors. Long tasks: `/` 54 ms, `/clients` 72 ms,
`/transactions` 180-280 ms (see follow-up above). Reading and `JSON.parse`-ing the whole table on every render is
the likely cost; cache the parsed table in the store.

**Typing latency, `/invoice` with 20 line items** (keydown to next painted frame, 48 keystrokes):
median 14.9-17.7 ms, p95 23-40 ms, max 34-53 ms (budget 50 ms: met). With 4x CPU throttling median 52 ms, p95 73-75 ms.
Cause of the headroom problem: **the whole editor re-renders on every keystroke** because
`src/pages/InvoiceCreator.tsx:14` does `const invoice = useInvoiceStore();` (no selector, subscribes to the
entire store) and `src/components/preview/InvoicePreview.tsx:58` does the same even while the preview modal is
closed (`return null` happens after the hooks, so it also re-renders and re-runs its `useMemo`). Every `updateItem`
produces a new store object, so all 20 rows, the client form and the totals re-render for one character.
Suggested fix (src, not required): split rows into `React.memo(ItemRow)` that select their own item
(`useInvoiceStore(s => s.items.find(i => i.id === id))`, with `useShallow` where an object is returned),
select actions individually (`useInvoiceStore(s => s.updateItem)`), and render `<InvoicePreviewModal>` only when
`isPreviewOpen` (or split it into a wrapper that does not subscribe until open).

## 3. Service worker audit

`public/sw.js` did not exist at this base commit, so it was written from scratch (and `public/offline.html`):

- **Install**: fetches `/precache-manifest.json` (emitted by `scripts/gen-precache.mjs`, run by the npm
  `postbuild` hook) and caches every file in `dist/assets` plus `/`, `/offline.html`, `/manifest.json`,
  `/logo.png`, `/icons.svg` (13 files, ~1.1 MB with the logo). `addAll` is atomic; on any failure
  (404, offline, quota) the half-filled cache is deleted and the install fails, leaving the old worker in charge.
  This was a real bug found by the test (a failed install left a stray `mci-...` cache) and fixed.
- **Every route works offline after the first visit**, including `/invoice/abc` deep links and lazy route chunks
  that were never visited online (all chunks precached). Decision: yes, precache all chunks (JS+CSS total
  ~0.5 MB gz) rather than runtime-cache lazily.
- **Navigations** are network-first (fresh deploys win), fall back to the cached shell `/`, then `/offline.html`.
  The shell is stored under `/` (not `/index.html`) so a host that redirects `/index.html` to `/` cannot poison the
  cache with a redirected response.
- **Assets** cache-first; runtime cache only for same-origin 200s under `/assets/`; `cache.put` wrapped in try/catch (storage full never breaks a response).
- **Never cached / never intercepted**: `/sw.js`, `/precache-manifest.json`, non-GET, cross-origin (Google Fonts).
  Offline the font CSS fails, text renders in fallback fonts; verified the app renders (tests abort font hosts).
- **Updates**: `sw.js` is stamped with a content hash (`__BUILD_ID__`, includes the worker source itself), cache name
  `mci-<build>`. New worker installs and **waits** (a running page keeps the hashed chunks it needs); it takes over on
  `postMessage('SKIP_WAITING')` or when all tabs close; `activate` deletes older `mci-*` caches and claims clients.

`node scripts/verify-offline.mjs` (25 checks, all pass): registration, control, precache completeness, naming,
sw.js/manifest not cached, offline reload of 7 routes with the origin server *refusing connections* (Chromium's
`setOffline` does not cover service-worker fetches, so the harness drops sockets itself), no CSP violations or page
errors, update-waits, old-cache cleanup, broken-deploy rejection (manifest lists a 404) keeps old worker + cache.

Limits: real `QuotaExceededError` on install cannot be forced in headless Chromium; it is covered by the same
code path as the 404 case. iOS Safari evicts caches after ~7 days without use (backups remain the user's
safety net, see `docs/features/pwa-backup.md` if present on the lead's branch).

## 4. Content-Security-Policy

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com;
font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:;
connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; worker-src 'self'; manifest-src 'self';
frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'
```
Deviations from the brief, both required by real behaviour found in testing:
- `connect-src` additionally allows the two Google Fonts hosts: **`html-to-image` `fetch()`es the Google Fonts CSS/woff2
  to embed fonts in the PDF** - with `connect-src 'self'` the PDF export logged 4 violations (and would drop the fonts).
- `font-src` allows `data:` (embedded fonts produced by html-to-image) and `manifest-src 'self'` is explicit.
`'unsafe-inline'` is needed in `style-src` only because React uses `style={{...}}` attributes widely; scripts are
fully locked down (the only inline `<script>` is `type="application/ld+json"`, which is data and not blocked).

Delivered in `public/_headers` (Netlify/Cloudflare Pages), `vercel.json`, `netlify.toml`, `public/.htaccess`
(Apache), together with nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP, HSTS, immutable
caching for `/assets/*` and `no-cache` for `index.html`, `sw.js`, `precache-manifest.json`, `manifest.json`.
Keep the four copies in sync.

**Meta alternative** (for hosts that cannot send headers; `frame-ancestors` is ignored in meta). Put it first in `<head>` of `index.html`:
```html
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com; worker-src 'self'; manifest-src 'self'; base-uri 'self'; form-action 'self'; object-src 'none'">
```

**Verification** (production build, served with these headers, `tests/perf/run.mjs` + `verify-offline.mjs`):
0 violations on `/`, `/invoice`, `/invoice/abc`, `/transactions`, `/clients`, `/settings`; service worker registers
(`worker-src`); logo upload produces a `data:image/png` that loads; the UPI QR renders (canvas); PDF export
downloads `Invoice_draft.pdf` with no violations and no page errors. The only violations anywhere are the dicebear
avatars (section 1 follow-up), reported separately and excluded from the pass/fail.
Google Fonts themselves cannot be loaded in the sandbox, so allowance for those origins was verified by the absence
of violations when the harness aborts them at the network layer (a CSP block would be reported first).

## 5. CI

`.github/workflows/ci.yml`: npm cache (setup-node), `npm ci`, typecheck, lint, test, build (runs `postbuild`),
`check:size` budget, upload `dist` artifact (14 days), concurrency cancel, 10 min timeout, read-only
permissions, no secrets. Separate non-blocking `audit` job (`npm audit --omit=dev --audit-level=high`).
**The budget step fails until the src diffs in section 1 are applied** (initial JS 241 kB gz vs budget 100).
Override with `BUDGET_*_GZ_KB` env vars if you want to stage the rollout.

## 6. Dependency audit

- `npm audit --omit=dev` found 4 issues: `react-router`/`react-router-dom` (high; open redirect in `<Link>`/`useNavigate`
  is reachable in this SPA), `dompurify` and `fflate` (moderate, via jspdf). `npm audit fix --omit=dev` updated
  `package-lock.json` only (no `package.json` range changes) and now reports 0 vulnerabilities; build, lint, tests and
  all QA scripts pass on the fixed lockfile.
- Unused: `uuid` is in `dependencies` but never imported (`src/lib/storage.ts` has its own `generateId`) - remove
  it. `framer-motion` was referenced only in the old `manualChunks` (not installed). `clsx` is used in one file (fine).
- Duplicates in `npm ls --all`: none that matter (`semver`, `ignore`, `eslint-visitor-keys`, `@rolldown/pluginutils`
  are dev-only). Optional peer warnings (esbuild, jiti, less...) are Vite's optional peers.
- `engines.node >=22` added to `package.json` (needed by `node --test` with `--experimental-strip-types`).

---

## Post-merge measurements (lead, on the integrated build)

The numbers above were taken on the older base. On the merged v3 build (every module wired in):

| | before | after lazy-loading |
|---|---|---|
| entry chunk (gz) | 138.6 kB | **81.8 kB** |
| initial JS (gz) | 226.6 kB | **173.0 kB** |
| total JS (gz) | 529.7 kB | 540.6 kB |

What changed: Transactions, Clients and Settings are `React.lazy` routes; the invoice preview modal, command palette, shortcuts overlay and Help modal load on first use; the Dashboard loads the books and inventory modules after first paint and reads credit links straight from storage.

CI budgets in `scripts/check-bundle-size.mjs` were reset to the achieved result plus ~7 % headroom (initial 185, entry 90, total 580 kB gz).

Already fixed in src before this report was written (no action needed): dicebear avatar calls removed, duplicate Google Fonts `@import` removed, jspdf/html-to-image loaded with dynamic `import()`, service worker registered in `main.tsx`.

Integration notes: `public/sw.js` merges the PWA module's worker with the build-stamped precache manifest. A manifest listing a failing file rejects the install (old worker keeps serving); no manifest at all falls back to discovering assets from `index.html`. The inline theme script moved to `public/theme-init.js` so the CSP can stay `script-src 'self'`. `node scripts/verify-offline.mjs` passes against the merged build.

---

## Long tables (Roadmap 4.3, 2026-10-24)

Measured with `PERF_ONLY=tables node tests/perf/run.mjs` (production build, headless Chromium, 1366x800,
desktop CPU, median of 3 runs). The harness seeds n invoices across n/3 parties, unlocks the PIN session
(earlier "300 invoices" rows in section 2 waited for `#root > *`, which can be the PIN screen), then:
long tasks during load, rows in the DOM, scrolling `main#main` 20 screens (one frame per step), and
clicking the "Client" sort header until the next frame.

| | max long task on load | DOM rows | longest task while scrolling | sort click |
|---|---|---|---|---|
| `/transactions` @300, before | 174 ms (193 / 229 ms tasks) | 300 | 52 ms | 574 ms |
| `/transactions` @300, after | 110 ms | 12 | 0 | 89 ms |
| `/transactions` @1000, before | 507 ms | 1000 | 56 ms | 1516 ms |
| `/transactions` @1000, after | 127 ms | 12 | 0 | 101 ms |
| `/receivables` @300 (100 parties), before | 61 ms | 100 | 0 | — |
| `/receivables` @300, after | 0 (no task over 50 ms) | 100 (under threshold) | 0 | — |
| `/receivables` @1000 (334 parties), before | 144 ms | 334 | 0 | — |
| `/receivables` @1000, after | 89 ms | 10 | 0 | — |

Two changes produce this:
1. **`Intl` formatters are cached** (`src/lib/utils.ts`). `formatCurrency`, `formatMoney`, `formatQuantity` and
   `formatDate` built a new `Intl.NumberFormat` / `DateTimeFormat` on every call; a CPU profile of the scroll test
   showed them at ~750 ms self time, far ahead of React. With only this change (virtualisation off):
   `/transactions` @300 161 ms max task, sort 483 ms; @1000 524 ms, sort 1081 ms; `/receivables` @300 62 ms.
   `formatDate` formats the local calendar day in UTC so a cached formatter is safe across time-zone changes.
2. **Row windowing** (`src/hooks/useVirtualRows.ts` + pure maths in `src/lib/virtual-window.ts`, no dependency) on the
   invoice list, the receivables party table, each party's expanded bill list and the statement ledger. It
   turns the sort click from ~0.5-1 s into ~0.1 s and keeps the DOM at a screenful at any list size.

How the windowing behaves:
- Only lists **over 100 rows** are windowed; smaller ones render exactly as before (no extra attributes).
- Real `<table>` markup stays; unmounted runs are replaced by `aria-hidden` spacer rows. Windowed tables set
  `aria-rowcount` and each row `aria-rowindex` (counting header, opening-balance, expanded detail and footer rows).
- Row heights are measured after render (keyed by row id, so re-sorting keeps them), so the 640px card layout and
  expanded receivables rows need no configuration. It follows the real scroll container (`main#main`), falling back
  to the window, and re-measures on resize via `ResizeObserver`.
- The row holding keyboard focus stays mounted when scrolled away, so Tab order and focus are never lost.
  Selection, "select all" and bulk actions operate on the data, not the DOM, so they cover off-screen rows.
- Printing renders every row (`beforeprint`).
- **Known trade-off:** browser find-in-page (Ctrl+F) only finds rows currently mounted; the page's own search box
  searches everything.

Not changed: the remaining ~100 ms task on `/transactions` is reading and parsing the invoice table plus the
route chunk; caching the parsed table in the store (section 2) is the next step.

## Component split (Roadmap 4.4, 2026-10-24)

Pure refactor of `ImportWizard` and `InvoiceCreator`. Typing latency, `/invoice` with 20 lines
(`PERF_ONLY=typing node tests/perf/run.mjs`, the section now unlocks the session and uses the current
"Item N name" labels), 5 alternating runs each against a build of the previous commit: median of run medians
20.4 ms before / 17.5 ms after, p95 31.9 / 28.0 ms — within run-to-run noise (single runs range 17-24 ms), so no
regression. `DocumentMetaCard` subscribes to its own store slice, so typing in a line no longer re-renders the
document fields. Bundle: initial JS 182.1 -> 181.6 kB gz, entry 85.0 -> 84.6 kB gz (the split itself cost
~0.25 kB; recovered with `store/pick.ts` for the long `useShallow` selectors and by loading the closed
client/item picker modals as lazy chunks right after the editor renders).

## jsPDF optional imports stubbed (Phase 6)

`html2canvas`, `canvg` (+ core-js) and `dompurify` are jsPDF's optional dynamic imports, used only by
`doc.html()` / `addSvgAsImage()`, which the app never calls (html-to-image rasterises pages). `vite.config.ts`
aliases them to `src/lib/stubs/jspdf-optional.ts` (throws if ever reached). Total JS 736.9 → 633.3 kB gz,
precache 155 → 152 files; initial JS unchanged (154.7 kB). PDF download/share verified by the e2e journey.

## Shell trim + total budget (Phase 6)

Backup actions (`auto-backup.ts` → `backup.ts`, encryption, folder writing) load on demand: the shell imports only
`auto-backup-schedule.ts` (nudge timing and config), `AutoBackupRunner` imports the runner at its first run, and the
Forgot-PIN erase imports its helpers when used. Initial JS 172.5 → 168.5 kB gz (entry 65.7 → 61.7). Lazy-loading the
reminder composer was tried and reverted: it shares `useReminderLog` with the Dashboard card, so rolldown created an
entry ↔ chunk import cycle for a ~3 kB gain. `check-bundle-size.mjs` now de-duplicates the initial list (Vite emits
the entry twice when a cycle exists). The total (offline precache) budget is 900 kB; the 185 kB initial budget is
unchanged.

## Notification bell after first paint (Phase 6)

`NotificationBellSlot` lazy-loads the bell (notification engine, compliance calendar, cheque / interest reminders)
right after first paint, showing a same-sized inert bell meanwhile; the Dashboard imports `RemindersPanel` directly
instead of through the `components/share` barrel (which pulled `ShareMenu` and the share helpers into the entry).
Initial JS 178.3 → 173.3 kB gz (entry 68.6 → 64.2).

## Initial-module chunk group (R15-A1, 2026-10-27)

`vite.config.ts` replaces `manualChunks` with rolldown's `output.codeSplitting.groups`: `vendor-react` and `vendor-ui`
(priority 30, names kept for long-term caching) and **`app-initial`** (`tags: ['$initial']`, priority 20), which puts
every module statically reachable from the entry into ONE chunk (rolldown folds it into the entry chunk). Before, ten
small first-paint app modules (`storage`, `dates`, `gstin`, `invoice-calc`, `tax-rules`, `validators`, two CSS-module
chunks …) shipped as separate chunks that every lazy chunk re-imported one by one.

| Build (gz -9, KiB) | Chunks | Initial | Entry | Total | Initial files | Cross-chunk `import{…}from` |
|---|---|---|---|---|---|---|
| Before (`manualChunks`, `d15cae9`) | 997 | 184.8 | 71.2 | 3,425.6 | 13 | 7,234 |
| After (`codeSplitting.groups`) | 988 | 182.5 | 88.4 | 3,382.2 | 4 | 5,768 |

`check-bundle-size.mjs`: the entry budget is 100 kB (the entry now *is* the first-paint app code, so the 185 kB
initial budget is the binding limit) and a new check allows at most 5 initial files. `tests/bundle-config.test.ts`
pins the three groups, the `$initial` tag and that no group can capture `jspdf` / `html-to-image`. Trade-off: any edit
to a first-paint module now invalidates one ~88 kB chunk instead of one of ten; the PWA precaches the whole release
anyway. Rejected variants (per-folder groups, a "tiny modules" group, `maxSize` splits) are measured in
`docs/prd/round-15.md` §2.7.

## R16-A — size recovery (2026-10-28)

Four levers (`docs/prd/round-16.md` §4 R16-A), measured with `npx vite build` + `scripts/check-bundle-size.mjs`
(gzip -9, KiB). "Core" = every JS file except the language packs in `dist/lang-manifest.json`: what an English device
installs and updates.

| Build | Chunks | Initial | Entry | Core precache | Hindi pack | Regional pack | Initial files |
|---|---|---|---|---|---|---|---|
| Baseline `0521a90` | 1,009 | 182.6 | 88.6 | 3,429.3 (all JS, Hindi inside) | — | — | 4 |
| A1 + A2 (hi-split, packs, safe groups, leaves) | 1,004 | 182.1 | 88.0 | 3,086.0 | 338.9 (93 files) | 20.7 | 4 |
| + A3 (`escHtml` only, cut 1) and QA18 merge | 1,004 | 182.1 | 88.1 | **3,085.6 (−343.7)** | **338.6** | **20.7** | 4 |

- **A1 Hindi split.** `scripts/vite-hi-split.mjs` (build only) rewrites the `hi` argument of all 212 `defineArea(en, hi)`
  calls into `() => import('virtual:hi/<family>/<file>~<hash>')`; the `lang-hi-<family>` group collects them (92
  family chunks + `lang-hi-core` = `hi.ts`, `lang-regional` = `regional.ts`). Hindi left in English chunks: 21.3 kB
  (help glossary / topics, keymap, WhatsApp texts, bilingual prints — allow-listed), cap 36.
- **A2 safe groups.** `scripts/vite-safe-groups.mjs`: nine `f-*` family chunks (6.6–19.7 kB) and `lazy-leaves`
  (16.7 kB, src/lib modules ≤ 3,000 B whose imports are all first paint / vendor). Safety is computed over strongly
  connected components; `check-bundle-size.mjs` re-checks every `f-*` module against its family regex and every
  leaves module's imports from `build-meta/chunks.json`.
- **A3 shared helpers.** `escHtml` (`src/lib/html-esc.ts`, escapes `'` too) replaced 25 local copies; 5 family-local
  copies that missed `'` were fixed in place (a family module importing a lazy helper would no longer be "safe").
  Measured +1.2 kB core for the esc unification and +0.1 kB more for the day-maths call sites, so per the stop rule
  only the escape was kept; `src/lib/day-math.ts` ships as a tested lazy module with no migrated call sites yet.
- **A4 budgets.** Core precache 3,300 (was "total JS" 3,500), Hindi pack 400, regional 25, Hindi-in-core 36 (1 kB per
  chunk unless allow-listed), lazy-leaves 20, initial 185 / entry 100 / ≤ 5 initial files unchanged.

Service worker: English devices never download a language pack. The page posts `{type:'lang'}` on boot and on every
switch; the worker caches the pack and keeps the choice in `mci-lang` `/__lang__`, and each install re-caches the
pack of a Hindi device. Asset cache-first no longer trims at runtime (a pack chunk fetched on a miss used to be able
to evict the precached core: `trim(…, 160)`). `scripts/verify-offline.mjs` covers the English install (no pack), the
offline switch (message, stays English), the online switch (93 / 93 cached), the offline Hindi reload and the update
re-caching a dropped pack file.

### QA round 19 (2026-10-28)

- **Stale build assets.** R16-A stopped the runtime trim of `mci-assets`, so every release used to add ≈ 3.1 MB that was
  never removed. `activate` now prunes `/assets/` files that neither the new build nor the one it replaces lists (core +
  the device's language pack; every pack while the language is unknown); a replaced shell without a manifest copy (a
  pre-R16 build) means nothing is pruned on that activation (`docs/prd/qa-round-19.md` U2, `verify-offline.mjs`).
- **One-time cost of U1.** A device upgrading from a pre-R16 worker downloads the language packs once (Hindi 340.6 kB +
  regional 20.7 kB) because that worker never recorded the language; an English device drops them on its next update.
- **`perf.test.ts` audit cap.** The R15-A2 test timed 13–16 `payments.record` calls on a 5,000-invoice table (each
  rewrites the invoices table, ≈ 40–80 ms; PERF-3 row-level storage is deferred) and capped them at 4 s; under a loaded
  parallel run it measured 4.6 s. Profiled: `audit.record` + the batch write take ≈ 6–10 ms of ≈ 1.2 s, identical on the
  R16 baseline (`0521a90`: 1,112–1,149 ms; head: 1,137–1,185 ms) — CI noise, not a regression. The test now caps the
  audit work itself (1 s) and still asserts one write per task; the saves keep their own cap in the test above (U6).
- Size: first paint 182.1 → 182.2 kB (the `controllerchange` listener and the ack wait in `src/i18n/index.ts`), entry
  88.1 → 88.2 kB, core 3,103.0 → 3,104.1 kB, Hindi pack 340.6 kB unchanged.

### PERF-3 row-level storage of `invoices` (PENDING 3, 2026-10-29)

- **Decision.** A physical chunked layout in IndexedDB (chunks of 16 rows + a head, from 128 rows on) rather than
  write coalescing: coalescing still re-serialises and re-writes the whole table on every flush (and seals all of it in
  vault mode), so it only spreads the cost. Chunks make a save O(16 rows) in both serialisation and IndexedDB write
  while the logical value (key + JSON text) stays exactly as before, so no reader, backup or sync format changes. Design
  and guarantees: [`ARCHITECTURE.md`](../ARCHITECTURE.md) → Storage layer → Row-level storage.
- **Why chunks, not one record per row.** Position chunks need no per-row manifest (a row list of 20,000 ids would be
  re-written on every append) and the chunk text is a slice of the table's JSON, so the logical text is a join, byte
  for byte. Deleting or re-ordering rows rewrites the chunks after that point (rare, and no worse than before).
- **Timings** (Node, fake IndexedDB, rows ≈ 7 KB each like the perf-round-4 dataset, median of 5; `setTable` + flush /
  `payments.record`): 5,000 invoices: save 93 + 45 ms → 1.0 + 2.6 ms, payment 103 → 1.9 ms; 20,000 invoices: save
  1,061 + 616 ms → 2.0 + 2.7 ms, payment 466 → 2.8 ms. `tests/storage-rows.test.ts` asserts one changed record per
  in-place save / payment at 2,000 and 16,000 rows and a size-independent time (generous bound).
- **One-time cost.** The first save of a big table after an update, a restore or a sync merge writes every chunk once
  (the old cost, once). In memory a chunked table holds its chunk texts instead of one string; its full text is built
  only for whole-table readers (backup, sync, open export, storage health) and kept until the next write.

### PERF-4 first-paint headroom (2026-10-29)

First paint was 184.8 / 185 kB, so no change to `storage.ts`, `localDb.ts` or the shell could land. Attribution
(sourcemap build, bytes per source module in each initial chunk) showed the largest single item that first paint does
not use was **`qrcode.react` inside `vendor-ui`** (15.8 kB raw): `VENDOR_UI` named it, so the QR library shipped with
every first paint although only lazy modules import it (invoice templates, IRN block, statements, POS UPI QR, order
pad, bundle tickets, farmer cards, customer display). The fix is one token in `vite.config.ts`: `qrcode.react` left
the `VENDOR_UI` regex; rolldown now emits it as its own lazy chunk (`esm-*.js`, one module), loaded with the first
template / QR screen (it is precached like every core chunk, so offline use is unchanged). The `Pos.tsx` comment
"qrcode.react loads only once a UPI amount is typed" is now true. `tests/bundle-config.test.ts` asserts that neither
vendor group captures `qrcode.react` (and that `vendor-ui` still matches `zustand` / `clsx`).

Both columns built with `npx vite build` in the same checkout (the preload-map order, and so a few bytes of the
entry, depend on the directory the build runs in). Before = base `b8a1a33` (same tree as `312b827`, PENDING 41 / 44 /
47); after = that base + PERF-4. On the earlier base `f395942` the change measured the same: 184.8 → 179.2 initial,
core 3,265.4 → 3,265.0.

| Chunk (gz -9, KiB) | Before `b8a1a33` | After |
|---|---|---|
| `index` (entry = app-initial) | 90.83 | 90.84 |
| `vendor-react` | 72.13 | 72.13 |
| `vendor-ui` | 21.46 (69.2 raw) | **15.81** (53.4 raw) |
| `rolldown-runtime` | 0.41 | 0.41 |
| **First paint (initial JS)** | **184.8** | **179.2 (−5.7)** |
| `esm` (`qrcode.react`, lazy) | — | 5.85 |
| Core precache | 3,270.2 | 3,269.2 (−1.0) |
| JS files | 1,059 | 1,060 |

Measured and rejected: moving `tax-rules.ts` out of first paint (it is there only because `src/types/invoice.ts`
evaluates `TDS_SECTIONS` / `TCS_PRESETS` at load and re-exports `GST_SLABS`, none used by `src/`). First paint
−3.2 kB, but `tax-rules` became a shared chunk imported by 202 lazy chunks: core **+15.8 kB** (3,265.4 → 3,280.3, on
`f395942`). A widely shared first-paint module costs one `import{…}from` per importing chunk once it leaves the entry; only modules with
few importers (like `qrcode.react`) are worth moving. Next candidates, in the same spirit: lucide icons used only on
lazy screens (every imported `lucide-react` icon still lands in `vendor-ui`, most of its 15.8 kB) — a policy change for
`AGENTS.md`, not done here.

### PERF-5 core headroom (2026-10-29)

Core precache was 3,274.6 / 3,300 kB. The bundle has no duplicated module (rolldown places each module in exactly one
chunk; checked over `build-meta/chunks.json`), so the reclaim came from what every chunk repeats: file names in
import statements and in Vite's `__vite__mapDeps` preload lists (≈ 76 kB gz over 259 lists before), CSS-module class
names, a second zlib library in the PDF chunk, and per-file overhead of tiny shared chunks. No change alters what the
app does; one adds lazy code to a shared chunk (4 below).

Each step measured with `npx vite build` + `gen-precache` + `check-bundle-size` in the same checkout, cumulative, on
base `438a13f` (tree = `f7be189`).

| # | Change | Core (gz kB) | Saved | First paint |
|---|---|---|---|---|
| 0 | base | 3,274.6 | — | 179.2 |
| 1 | `[hash:7]` file names (entry / chunk / asset; default 8) | 3,264.6 | −10.0 | 178.7 |
| 2 | first-paint files left out of the preload lists (`scripts/vite-preload-trim.mjs`) | 3,258.1 | −6.5 | 178.6 |
| 3 | `pako` aliased to `src/lib/stubs/pako-fflate.ts` | 3,245.7 | −12.4 | 178.6 |
| 4 | CSS-module names `_<local>_<file hash>` (no line number) | 3,238.1 | −7.6 | 178.0 |
| 5 | `lazy-leaves-ui` group | 3,229.7 | −8.4 | 177.8 |
| | **total** | **3,229.7** | **−44.9** | **177.8 (−1.4)** |

1. **7-character hashes.** A hash character does not compress, and every chunk name appears in ~10,000 import
   statements / preload entries. 7 is rolldown's minimum while a build has fewer than 4,096 chunks (its hash
   placeholder needs the room); it fails the build loudly, never silently, if that ever changes. 42 bits of
   content hash, per chunk name, is ample for cache busting.
2. **Preload trim.** Vite lists a dynamic import's whole static closure, so the runtime, the entry, `vendor-react` and
   `vendor-ui` were named in ~260 lists. They are always loaded before any `import()` runs (the entry is the page's
   script, the rest its `<link rel="modulepreload">`s), and `__vitePreload` skips them at run time, so dropping them
   changes no request. The plugin records the entry's static closure in a `generateBundle` (`order: 'pre'`) hook,
   before Vite writes the lists; `resolveDependencies` filters only `hostType: 'js'`, so the HTML's modulepreload links
   are untouched, and CSS deps never reach it.
3. **pako → fflate.** `fast-png` (jsPDF's PNG decoder for `addImage(…, 'PNG')`, used by letterhead bands) was the only
   importer of `pako` (20 kB gz). jsPDF already ships `fflate`; the stub implements the `Inflate` / `inflate` surface
   fast-png drives (collect IDAT chunks, inflate once on `result`) with pako's Adler-32 check, so corrupt data still
   throws. `tests/pako-fflate.test.ts` compares it with pako (chunked streams, levels 0–9, corrupt / truncated input);
   PDFs with PNG images from the jsPDF chunk of both builds were byte-identical in Chromium (4 canvases, with and
   without alpha). The PDF chunk went 125.5 → 112.5 kB gz.
4. **CSS-module names.** Vite's default `_<local>_<hash5>_<line>` puts a different line number in every class of the
   class-map objects; `generateScopedName` now gives `_<local>_<6 base64url chars of the file's SHA-256>`, one suffix
   per file (compresses). Class names are opaque: nothing in `src/`, the e2e smoke or the scripts selects by them.
5. **`lazy-leaves-ui`.** `leafGroup` takes an optional `test`; the new group (priority 8, `maxModuleSize: 1500`,
   `UI_LEAF` = `src/components|store|hooks|i18n/areas`, `.ts/.tsx` only) holds 64 small leaves that were 29 tiny shared
   chunks (`store/pick.ts`, `transport/Field.tsx`, area files…). Same safety rule as `lazy-leaves` (imports only first
   paint / vendor) and, checked by `check-bundle-size`, no stylesheet (a CSS module's styles would load with the group)
   and the same 20 kB cap: 13.2 kB. None of its modules runs code at load (top-level statements checked). Screens that
   used one of these leaves now load the 13.2 kB group (precached; ≤ 1.5 kB raw each). 2,500 bytes saved another 3.5 kB
   but made a 27 kB group; 1,000 saved 2.9 kB less.

Re-measured after merging PENDING 51 (base `d715f44` = `b1b33c2`, which adds the `lib-msg` chunk): core 3,279.7 →
**3,232.9 (−46.8)**, first paint 179.3 → 177.9, entry 90.9 → 89.5, Hindi pack 369.5 → 369.4, `lazy-leaves-ui` 13.3 kB.

Other numbers (on `438a13f`), before → after: entry 90.8 → 89.5, `vendor-react` / `vendor-ui` unchanged (72.13 / 15.81 → 15.80),
initial files 4 → 4, Hindi pack 361.5 → 361.4, regional 20.7 → 20.7, Hindi in core 21.7 → 21.7, `lazy-leaves` 17.7 →
17.6, JS files 1,059 → 1,030 (core 960 → 931).

Looked at and left: CSS-module JS chunks in one group (58 chunks, 15.4 kB gz) — rejected, some of those files carry
global print rules (`:global(#root)` in `InvoicePreview` / `pos`), which would apply on every screen that loads the group;
dropping preload lists altogether (`modulePreload: false`) — a load-time change, and it removes the HTML preloads the
first-paint budget measures; react-router's `development` build in `vendor-react` — same size as `production`
(NODE_ENV-guarded); jsPDF itself (118 kB gz, a prebuilt minified bundle, not tree-shakable).

### PERF-6 core-precache reclaim (2026-10-29, R21-P)

Round 21 needs ≈ 30 kB of core and R20 B–D hold 20 kB more, against 45.5 kB of headroom (`docs/prd/round-21.md`
§1.4), so this package reclaims core with no change to what the app does. Every column below was built with
`npx vite build` + `gen-precache` + `check-bundle-size` in the same checkout, cumulative, on base `182d364`
(`origin/master` `4695f54` + the Round 21 PRD, docs only).

| # | Change | Core (gz kB) | Saved | First paint | Entry | Hindi pack | Hindi in core |
|---|---|---|---|---|---|---|---|
| 0 | base (measured) | 3,254.5 | — | 177.9 | 89.5 | 373.2 | 21.8 |
| P1 | help topics / glossary / tips Hindi → `lang-hi-help` | 3,244.4 | −10.1 | 177.9 | 89.6 | 385.4 | **9.7** |
| P2 | `css-maps`: class maps of small, shared, local CSS modules | 3,240.7 | −3.7 | 177.5 | 89.2 | 385.4 | 9.7 |
| P3 | `lazy-leaves-ui` 1,500 → 2,500 B (cap 20 → 28 kB, lead-approved) | 3,235.4 | −5.3 | 177.5 | 89.1 | 385.4 | 9.7 |
| P4 | dead lazy code | — | dropped (< 0.5 kB) | | | | |
| | **total** | **3,235.4** | **−19.1** | **177.5 (−0.4)** | **89.1 (−0.4)** | 385.4 (+12.2) | **9.7 (−12.1)** |

Re-measured after merging `origin/master` `67ccabd` (R21-A fuel core, R20-D, PENDING 40 / 48 / 50), both builds in this
checkout: core **3,277.0 → 3,258.6 (−18.4)**, first paint 177.8 → 177.4, entry 89.5 → 89.0, Hindi pack 376.6 → 388.9,
Hindi in core 21.9 → 9.8, `lazy-leaves` 17.7 → 18.6, `lazy-leaves-ui` 14.0 → **27.7 / 28**, `css-maps` 3.7 kB JS + 10.0 kB
gz CSS, JS files 1,049 → 1,004. **`lazy-leaves-ui` then has 0.3 kB headroom:** the next small UI leaf of R20 / R21 can
fail `check-bundle-size`; the lead decides between a 2,000 B threshold (less saving) and a higher cap.

Other numbers (on `182d364`), before → after: initial files 4 → 4, `lazy-leaves` 17.6 → 18.5 kB (P1: `tips.ts`, now under 3,000 B,
and `hi-tables.ts` joined), `lazy-leaves-ui` 13.4 → **27.0 / 28 kB** (64 → 90 modules), regional 20.7 → 20.7, JS files
1,038 → 994 (core 937 → 893).

1. **Help Hindi out of the English chunks (P1).** The help topics pass their Hindi title positionally
   (`t(id, title, hiTitle, …)`), the glossary its Hindi definition (`g(term, def, app, hiDef, hiApp)`), the tips a `hi`
   field: 11.8 kB gz of Devanagari in English chunks, allow-listed in `HI_LEAK_ALLOW`. `splitHelp`
   (`scripts/vite-hi-split.mjs`, `HELP_SPLIT`) now blanks those arguments at build time and emits one
   `virtual:hi/help/<file>~<hash>` module per file (`{ id: hindi }`) into `lang-hi-help`; the data module gains
   `export const loadHi`. `src/lib/help/hi-tables.ts` (`withHindi`) puts the Hindi back: registered with the language
   switch (Hindi on → loaded at once; `setLanguage('hi')` awaits it) and awaited before a topic / term / tip renders in
   Hindi. The Help search and the Ctrl+K "Help topics" group fetch the titles on an English device only when the query
   is typed in Devanagari (search then awaits the pack; offline without it, English results only). The source files
   are unchanged (dev and tests keep the Hindi inline, `tests/help-registry.test.ts` unchanged); the build fails loud on
   a non-literal Hindi, a dynamic or duplicate key, or a listed file with no rows (`tests/help-hi-split.test.ts`). The
   help entries left `HI_LEAK_ALLOW`; the Hindi pack grew by what left the core (+12.2 kB, 385.4 / 400).
2. **`css-maps` (P2).** PERF-5 rejected one group of all CSS-module class maps because some files carry global rules.
   `cssMapGroup` takes only a lazy CSS module of ≤ 2,500 bytes with two or more importers (one importer: it sits in that
   screen's chunk anyway) whose every rule is local: `cssIsLocal` (`scripts/vite-safe-groups.mjs`) requires a class in
   every selector of every style rule (also inside `@media` / `@supports` / `@container` / `@layer`), no `:global`, no
   `@page` / `@font-face` / `@import`; `@keyframes` names are scoped. It rejects 11 of 150 files today (e.g.
   `HelpModal`'s bare `kbd`, `StatementViewer`'s `@page`, `bankdocs`' `:global(#root)` print rule). 53 class maps
   (3.7 kB gz JS) now share one chunk and one stylesheet (61.7 kB raw / 9.9 kB gz), so a screen that uses one loads the
   others' styles too: they can only match their own hashed classes. `check-bundle-size` re-checks every `css-maps`
   module with `cssIsLocal`. Measured and left: all 82 small local modules (no importer rule) saved 5.5 kB but loaded
   91 kB of CSS with the group.
3. **`lazy-leaves-ui` at 2,500 bytes (P3).** As measured in PERF-5 (−3.5 kB then; −5.3 kB now, the group having more
   candidates). The cap is 28 kB for this group only (`LEAVES_UI_MAX_KB`; `lazy-leaves` keeps 20). The safety rules
   are kept and the "no side effect" rule is now automatic: `loadEffects` (a conservative top-level statement check —
   declarations, imports / exports and values built from literals, functions, `defineArea`, `lazy`, `createContext`,
   `new Set / Map` pass; any other call, assignment or update is reported) keeps a module with a load effect out of the
   group (`leafGroup(…, { pure: true })`) and `check-bundle-size` fails if one gets in. **Headroom is small (1.0 kB here,
   0.3 kB on `67ccabd`):** a new small UI leaf joins automatically, so the next package may need the threshold lowered
   (2,000) or the cap raised by the lead.
4. **Dead lazy code (P4), dropped.** Nothing in `build-meta/chunks.json` is unreachable: rolldown includes only
   imported modules, and the PRD's example `day-math.ts` is test-only already (no `src/` importer, not in `dist/`).
   Unused exports do ship from modules loaded with a dynamic `import()` whose namespace is passed on (e.g.
   `balanceSheetCsv` in the `books` chunk, via `Dashboard.tsx` `Promise.all([import('../lib/books'), …])`); the ones with
   no importer in `src/`, `tests/` or `scripts/` total ≈ 4.7 kB of source (≈ 1 kB gz at most) across 13 feature files
   that R20 B–D / Round 21 may start calling (`PERIOD_PRESET_LABELS`, `paiseToRupees` …), so the stop rule (< 0.5 kB
   per safe step) applies. Unbundled orphans (`R8Stub` … `R13Stub`, `payroll/index.ts`) cost 0 bytes.

### PERF-7 core-precache reclaim (2026-10-30)

Core was 3,297.0 / 3,300 kB after the iOS UI (#130–#138), and Round 22 plus the iOS date picker need room. The bundle
has no duplicated module (PERF-5), so this round measured what every lazy chunk *repeats*. Each chunk is gzipped on its
own, so a few dozen bytes of boilerplate per chunk cost tens of kB over ~910 core files. On `99ea41d` (scratch script
over `dist/`): cross-chunk `import{…}from"…"` statements cost ≈ 175 kB gz, the `__vite__mapDeps` preload lists ≈ 71 kB,
`export{…}` statements ≈ 33 kB. No lever changes what the app does or when it loads anything. All three are build-time
rewrites of how chunks refer to code that is already loaded.

Every row below was built with `npx vite build` + `gen-precache` + `check-bundle-size` in the same checkout,
cumulative, on base `f544d3f` (`origin/master` after #138).

| # | Change | Core (gz kB) | Saved | First paint | Entry |
|---|---|---|---|---|---|
| 0 | base `f544d3f` | 3,297.0 | — | 178.8 | 90.5 |
| L1 | `react` / `react/jsx-runtime` / `react-dom` and Vite's preload helper as entry-chunk ES bindings | 3,261.5 | −35.5 | 179.0 | 90.6 |
| L2 | the same for `react-router-dom` | 3,260.0 | −1.5 | 179.1 | 90.7 |
| L3 | preload lists in a short form (`mapDepsCompact`) | 3,253.9 | −6.1 | 178.9 | 90.5 |
| | **total** | **3,253.9** | **−43.1** | **178.9 (+0.1)** | **90.5 (±0)** |

Earlier bases, same levers: on `99ea41d` (#128) 3,291.6 → 3,247.1 (−44.5: L1 −36.0, L2 −2.4, L3 −6.1); on
`a711585` 3,285.2 → 3,240.7 (React −34.0, preload helper −2.2, router −2.3, preload lists −6.0). On `f544d3f`:
Hindi pack 391.9 → 391.9, Hindi in core 9.9 → 10.0, `lazy-leaves` 19.1 → 19.0, `lazy-leaves-ui` 27.8 → **27.5 / 28**,
initial files 4 → 4, JS files 1,017 → 1,017.

1. **React as ES bindings (L1, `scripts/vite-vendor-esm.mjs`).** React and react-dom ship as CommonJS. In every chunk
   that used them, rolldown wrote `import{r as e}from"./rolldown-runtime-….js";…var p=e(t(),1)` (the `__toESM` interop,
   ~420 chunks), and every use was a property read through that wrapper: `(0,m.jsx)(…)` and `(0,p.useState)(…)`, about
   37,000 JSX calls. `vendorEsm()` (build only, `resolveId` `order: 'pre'`, importers under `src/` only) resolves the
   three ids to a virtual module, `import M from 'react'; export default M; export const { useState, … } = M`. The names
   are read from the installed production build at config time, with internal `__…` names left out. Because the shell
   imports it, it lands in the entry (`$initial`). Lazy chunks then import `jsx` / `useState` from the entry like any other
   first-paint export and call them directly (`n(…)`). The values are the same functions and objects (React never
   reassigns an export). Node modules (react-dom, react-router) keep requiring the originals. Vite's preload helper
   (`\0vite/preload-helper.js`) sits in `vendor-react` because react-router has an `import()`. That meant ~170 chunks
   imported `vendor-react` for it alone. As an entry binding (`export const __vitePreload = p`) it joins the entry
   import those chunks already have.
2. **Router (L2).** For ESM ids, the same plugin re-exports only the names that `src/` imports. It scans with
   `parseAst` at build start, skips `type` specifiers, keeps only names the package exports, and refuses a namespace or
   default import. One import statement fewer in ~130 chunks.
3. **Short preload lists (L3, `mapDepsCompact` in `scripts/vite-preload-trim.mjs`, `generateBundle` `order: 'post'`).**
   Vite writes `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["assets/a.js",…])))=>i.map(i=>d[i]);` and
   `__vite__mapDeps([0,3])` at each `import()`. The rewrite gives
   `const __vmd=(i,d=["a.js",…])=>i.map(i=>"assets/"+d[i]);` and `__vmd([0,3])`: the same files for every call. The array
   is rebuilt per call instead of memoised, a few strings per dynamic import. The rewrite is exact-text: it fails the
   build if Vite changes the form, if a list names a file outside `assets/`, if `__vmd` is already used in the chunk, or if
   `__vite__mapDeps` appears other than as a call. `check-bundle-size` fails if any long list is left.
   `tests/bundle-config.test.ts` evaluates both helpers and compares their output.

Measured and rejected:
- **`lucide-react` through the same plugin.** Core ±0.0, first paint +2.6 kB: the icons' bindings move into the entry.
  Left in `vendor-ui`.
- **`zustand/react/shallow`.** Core +0.4 kB (only 33 importers, most already import `vendor-ui`).
- **The rolldown runtime inside `vendor-react`** (so `__exportAll` users import one chunk fewer). Rolldown keeps
  `\0rolldown/runtime.js` in its own chunk whatever the group says. ±0.
- **Rule-row `source` citations in a lazy side table** (Round 22 PRD author's suggestion). The 401 long citations in
  the `*-rules.ts` modules weigh 12.2 kB gz inline. As one JSON side table they gzip to 12.0 kB, and that table is
  still core precache (offline). The key per row and an async read in the readers that show or copy them (`lg-heads`,
  retail made-ups, rule cards) would cost more than the 0.2 kB. Net ≈ 0.
- **Namespace objects of mixed static + dynamic imports.** 171 chunks build `__exportAll({…})` objects because one
  module is both `import()`ed and statically imported elsewhere (rolldown's INEFFECTIVE_DYNAMIC_IMPORT warnings). Upper
  bound ≈ 19.8 kB gz. Removing them means changing those imports in `src/` (a load-time change per screen), so it is
  left as the next candidate, one importer at a time, each measured.

Checks on the merged tree: `tsc -b`, `eslint .` (0 errors), 4,314 / 4,314 tests, `gen-precache` + `check-whats-new` +
`check-bundle-size`, `verify-offline` (all passed), e2e smoke (all passed). A Hindi walk of the production build passed:
13 routes (`f544d3f` + PERF-7), the B2CL glossary popover, Help and What's new all in Devanagari, no CSP violations or page errors.

### PERF-8 core-precache reclaim (2026-12-03, R22-P)

Round 22 needs 29 kB of core (`docs/prd/round-22.md` §5), and the measured room on `4a24f8b` (master `602da61` + the
completion loop) was 26.7 kB, so R22-P ran with a target of at least −2.3 kB. PERF-7's levers (React / router as entry
bindings, short preload lists) were not touched, and neither was the rule-source side table PERF-7 rejected. The lever
is the one PERF-7 left as the next candidate: **namespace objects of mixed static + dynamic imports**. Every column was
built with `npm run build` (`gen-precache`) + `check-bundle-size` in the same checkout, cumulative.

| # | Change | Core (gz kB) | Saved | First paint | Entry | `lazy-leaves` |
|---|---|---|---|---|---|---|
| 0 | base `4a24f8b` (measured) | 3,273.3 | - | 180.0 | 91.6 | 19.2 |
| N1 | `ledger/load.ts`: `tally-tds` lazy-loads the two loaders, not the `ledger/index` barrel (a 210-name namespace object that kept every ledger export alive) | 3,272.7 | −0.6 | 179.9 | 91.6 | 19.2 |
| N2 | lazy imports whose target the importing chunk already loads statically, made static (manpower payroll bridge in `MusterView` / `SiteForm`, `purchase-approvals`, `companies` on Login, `lut-register` on GST, `stock-timeline` on Transactions, the manpower / society demo profiles) | 3,267.3 | −5.4 | 179.7 | 91.3 | 17.5 |
| | **total** | **3,267.3** | **−6.0** | **179.7 (−0.3)** | **91.3 (−0.3)** | 17.5 (−1.7) |

Hindi pack 392.6 → 392.6, `lazy-leaves-ui` 27.7 → 27.6, initial files 4 → 4. Room for Round 22: **32.7 kB** (29 needed).

1. **How a site qualifies (N2).** A scratch script maps each `import('./x')` in `src/` to its chunk via
   `build-meta/chunks.json`, and the chunk's static import closure from `dist/`. A site is load-neutral when the target's
   chunk is the importer's own chunk, in its static closure, or in first paint: the bytes are loaded already, so a static
   import changes only when the module body runs (at the importer's load, not on the click). When every dynamic site of a
   module is neutral, rolldown drops its namespace object, the `import()` / preload list at the call site goes, and the
   modules that sat in `lazy-leaves` only for that `import()` move into their one importer's chunk (−1.7 kB there).
2. **Kept lazy on purpose.** Pack code imported by a host stays `import()` even where the build happens to load it
   already, because the pack gates test the source (`tests/mf-pack-gate.test.ts`, `tv-pack-gate.test.ts`,
   `sv-deferred.test.ts`): `mf-jobcards` in `OutputDialog`, `tv-profile` in the wizard and Features, `sv-classes` in the
   fee-plan form, `sv-tax` / `sv-settings` in Common credit. Measured: they add nothing once N2 is in (3,267.4 with them,
   3,267.3 without). `boot-unavailable.ts` → `storage`, the palette destinations and `LeadTimeRow` (`React.lazy`, gated by
   `mf-pack-gate`) are left too.
3. **Left.** About 160 namespace objects remain (≈ 25 kB raw) because at least one `import()` of their module comes from
   a chunk that does not load it yet; making those static would load code earlier, so each needs its own decision.

Checks: `tsc -b`, `eslint .` (0 errors), 4,325 / 4,325 tests, `check-bundle-size`, `verify-offline`, e2e smoke (all passed).

### PERF-9 core-precache reclaim (2026-12-03, before Round 23)

Core was 3,293.4 / 3,300 kB (measured on `f098f44`) and `lazy-leaves-ui` 28.0 / 28 kB (full), so Round 23 had no room.
Target: core at least −15 kB and 2 kB of room in `lazy-leaves-ui`, with no budget number moved and no change to what
the app does. Both levers are build-config only (no `src/` change). Each row: `npm run build` (`gen-precache`) +
`check-bundle-size`, cumulative, in the same checkout.

| # | Change | Core (gz kB) | Saved | First paint | Entry | `lazy-leaves-ui` | Hindi pack |
|---|---|---|---|---|---|---|---|
| 0 | base `f098f44` (measured) | 3,293.4 | - | 179.8 | 91.4 | 28.0 | 396.1 |
| Q1 | preload lists leave out JS the importing chunk already imports statically | 3,265.9 | −27.5 | 179.8 | 91.4 | 28.0 | 396.1 |
| Q2 | `lazy-leaves-ui` takes shared leaves only (`leafGroup(…, { shared: true })`) | 3,265.6 | −0.3 | 179.8 | 91.4 | **22.4** | 396.1 |
| | **total** | **3,265.6** | **−27.8** | 179.8 (±0) | 91.4 (±0) | 22.4 (−5.6) | 396.1 (±0) |

Other numbers: initial files 4 → 4, regional 20.7 → 20.7, Hindi in core 10.2 → 10.3, `lazy-leaves` 18.0 → 18.0,
JS files 1,036 → 1,036 (core 929). Room for Round 23: **34.4 kB** core, 5.6 kB `lazy-leaves-ui`.

1. **Importer-closure preload trim (Q1, `scripts/vite-preload-trim.mjs`).** Vite lists the whole static closure of a
   dynamic-import target and skips only the importing chunk itself, so a screen that `import()`s a dialog named again
   every shared chunk the screen had already loaded (books, vouchers, ledgers …). A static import is fetched, linked and
   evaluated before the importing chunk's code runs, so for those files `__vitePreload` could only add a
   `<link rel="modulepreload">` for a module already in the module map: no request, no ordering change. PERF-5 dropped
   first-paint files from the lists; `resolveDependencies` now also drops every JS file in the static closure of the
   importing chunk (`hostId`, from the bundle recorded in the same `generateBundle` `pre` hook, memoised per host). CSS
   deps are untouched (Vite appends them after the hook): a scratch comparison of every list of both builds showed the
   same CSS files per chunk, no JS file added, 1,929 JS entries removed. Tested in `tests/bundle-config.test.ts`.
2. **Shared leaves only (Q2, `scripts/vite-safe-groups.mjs`).** Rolldown puts every module a group's `name()` accepts
   into the group, also a leaf with a single importer. 31 of the 96 `lazy-leaves-ui` modules had one importing chunk
   (palette destination lists of `CommandPalette`, `PageHeader` / `useBottomBarInset` of the editor, single-screen
   areas …): in the group they made their one importer load the whole group, and filled its cap. `shared: true` leaves
   out a module with fewer than two static importers and no `import()` (it goes into its importer's chunk); a module
   some `import()` loads stays (it would otherwise be its own small chunk). The graph now records `dynamic` (modules with
   a dynamic importer). Applied to `lazy-leaves` too it cost +0.9 kB core and +0.1 kB entry (more of its single-importer
   lib leaves sit under shared code), so only `lazy-leaves-ui` uses it.

Measured and left: the same importer-closure trim for CSS deps (the host's closure CSS was preloaded by whatever loaded
the host, but the saving is small and CSS loading is functional, not a hint). Not needed after Q1: source-level
dedupe of small helpers (`daysBetween`, `addMonths`, `r2` … repeated in 10–20 files, ≈ 2–3 kB gz upper bound).

Checks: `tsc -b`, `eslint .` (0 errors), 4,440 / 4,440 tests, `check-bundle-size`, `verify-offline`, e2e smoke (all passed).

### PERF-10 core-precache reclaim (2026-12-04, before Round 23)

Core was 3,281.1 / 3,300 kB (measured on `383311b` in this checkout; 3,281.7 in the lead's), against the loop ceiling of
3,285, and first paint 180.6 kB. Target: core at least −15 kB (≤ 3,270) with no change to what the app does, and first
paint back to ≤ 179.9 kB. One lever, build-config only (no `src/` change): **file names**. Each row: `npx vite build` +
`gen-precache` + `check-bundle-size` in the same checkout; the final row is `npm run build` + `check:size`.

| # | Change | Core (gz kB) | Saved | First paint | Entry | Hindi pack | `lazy-leaves-ui` |
|---|---|---|---|---|---|---|---|
| 0 | base `383311b` (measured) | 3,281.1 | - | 180.6 | 92.2 | 398.4 | 22.6 |
| F1 | ungrouped chunks and their stylesheets named `c<hash:7>` (groups, entry, runtime keep their name) | 3,243.1 | −38.0 | 178.5 | 90.1 | 398.4 | 22.1 |
| F2 | the same for the entry, the runtime, the `f-*`, `lazy-leaves*`, `css-maps`, `ui-tabs` groups (only `vendor-react` / `vendor-ui` and `lang-*` keep their name) | 3,227.8 | −15.3 | 178.3 | 90.0 | 397.1 | 22.1 |
| | **total** | **3,227.8** | **−53.3** | **178.3 (−2.3)** | **90.0 (−2.2)** | 397.1 (−1.3) | 22.1 (−0.5) |

Other numbers: initial files 4 → 4, regional 20.5 → 20.5, Hindi in core 10.2 → 10.1, `lazy-leaves` 17.9 → 17.9,
JS files 1,039 → 1,039 (core 930). Room under the loop ceiling (3,285): **57.2 kB**; under the budget: 72.2 kB.

1. **Why names cost so much.** Every chunk is gzipped on its own, so a name in an `import{…}from"./x.js"` statement or a
   `__vmd` preload list costs its literal bytes once per chunk that names it. On the base, 9,469 such references held
   91 kB of name text (`InvoiceCreator`, `purchase-normalize`, `index` in 852 chunks, `lazy-leaves` in 365, `vendor-ui`
   in 252 …). PERF-5 already cut the hash to 7 characters (−10 kB); the names were the rest.
2. **What changed (`vite.config.ts`).** `entryFileNames` is `assets/c[hash:7].js`; `chunkFileNames` / `assetFileNames`
   are functions: a chunk or stylesheet whose name matches `KEEP_NAME` (`vendor-react`, `vendor-ui`, `lang-*`) keeps
   `[name]-[hash:7]`, every other chunk and stylesheet is `c[hash:7]`; other assets (none today) keep their name. Names are
   opaque to the app: the service worker, the precache manifest, `_headers` / `.htaccess` / `netlify.toml` /
   `vercel.json` all go by the `/assets/` prefix, and `check-bundle-size` reads group names from
   `build-meta/chunks.json` (`chunk.name`, unchanged), not from file names. The language packs keep `lang-` because
   `check-bundle-size` fails any `lang-*` file missing from `lang-manifest.json`; the vendor chunks keep theirs as the
   long-term-cached files `tests/bundle-config.test.ts` names. For debugging, `build-meta/chunks.json` maps every file to
   its group name and modules. `tests/bundle-config.test.ts` evaluates the three name settings.
3. **First paint (secondary goal) came with it.** The entry's preload map names lazy chunks, so it shrank too
   (180.6 → 178.3). No correctness check had to move: `localDb.ts` refusals, the reminders check, the erase / per-company
   backup keys and `forgetCompanySync` stay where they are.

Measured and rejected:
- **Hash-only names (`[hash:7]`, no prefix).** 2.3 kB less core than `c[hash:7]` (F1 scope: 3,240.8), but the hash
  alphabet is base64url: 4 files started with `_` and 5 with `-`. Jekyll (GitHub Pages without `.nojekyll`) does not
  serve files starting with `_`, and a leading `-` reads as an option to shell tools; the `c` costs 2.3 kB.
- **Dropping the vendor chunks' names too.** `vendor-ui` is named in 252 chunks (≈ 1 kB), but those two files are the
  long-term-cached ones the config test pins by name; not worth the reader's loss.
- Not needed after F1 / F2 (left for a later round): the ≈ 160 remaining namespace objects of mixed static + dynamic
  imports (PERF-8 §3), moving `companies.ts` / the company switcher off first paint, small-helper dedupe.

Checks: `tsc -b`, `eslint .` (0 errors), `npm test` 4,547 / 4,548 (the one miss, `hs-run` "2,000 units … under 3 s", is a
timing check that ran under load beside lint; alone it passes 7 / 7 in 1.3 s; no `src/` file changed), `npm run build` + `check:size`, `verify-offline`, e2e smoke,
`check:templates` (249 renders, 0 overflow), `check:flows` (all passed).
