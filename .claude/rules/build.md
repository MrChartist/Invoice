---
paths:
  - "vite.config.ts"
  - "scripts/**"
  - "package.json"
  - "src/main.tsx"
  - "src/lib/help/**"
  - "src/i18n/**"
---

# Build, chunks and bundle budgets

Moved word for word from `AGENTS.md`.

Chunking (R15-A / R16-A): `codeSplitting.groups` = vendor-react, vendor-ui, app-initial (`$initial`), nine "safe" family
groups `f-*`, `lazy-leaves` and `lazy-leaves-ui` (`scripts/vite-safe-groups.mjs` — a module joins only if nothing it imports
can be dragged in; PERF-5 `lazy-leaves-ui` = small script leaves outside `src/lib`, never a stylesheet). PERF-5 also: `[hash:7]`
file names (PERF-10: `c[hash:7]`; only `vendor-react` / `vendor-ui` / `lang-*` keep their name, `build-meta/chunks.json`
maps files to groups), first-paint files trimmed from preload lists (`scripts/vite-preload-trim.mjs`), `pako` aliased to
`src/lib/stubs/pako-fflate.ts`, CSS-module names `_<local>_<file hash>` (`docs/qa/performance.md`). Hindi strings are split out at build time (`scripts/vite-hi-split.mjs`): every `defineArea(en, hi)` must pass a
literal Hindi object; Hindi lives in `lang-hi-*` packs (plus `lang-regional`) listed under `langs` in
`dist/lang-manifest.json`, precached only on devices set to that language. PERF-6 (R21-P): the help topics' / glossary's /
tips' positional Hindi moves too (`splitHelp`, `HELP_SPLIT`; read back through `src/lib/help/hi-tables.ts` — keep
their Hindi literal); `css-maps` groups class maps of small shared CSS modules whose every rule is local (`cssIsLocal`:
never a `:global`, element or `@page` rule); `lazy-leaves-ui` takes leaves ≤ 2,500 B with no load effect
(`loadEffects`), cap 28 kB. PERF-7: `src/` imports of `react`, `react/jsx-runtime`, `react-dom`, `react-router-dom` and
Vite's preload helper resolve to entry-chunk ES re-exports (`scripts/vite-vendor-esm.mjs`, build only; only named imports
of the ESM ids; no per-chunk CommonJS interop); `mapDepsCompact` (`vite-preload-trim.mjs`) writes the preload lists as
`__vmd` without the `assets/` prefix (exact-text rewrite, fails loud). Budgets: first paint 185 kB, core 3,340 kB,
Hindi pack 410 kB, Hindi left in English chunks ≤ 36 kB, leaves 20 / 28 kB (`scripts/check-bundle-size.mjs`). HTML escaping: `escHtml`
(`src/lib/html-esc.ts`, escapes `'` too).
