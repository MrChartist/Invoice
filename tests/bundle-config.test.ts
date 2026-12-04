/**
 * R15-A1 / R16-A: the code-splitting config is pinned. vendor-react / vendor-ui keep their names (long-term caching),
 * the language packs come first (R16-A1), every first-paint app module lands in ONE `app-initial` ($initial) group,
 * the R16-A2 family and lazy-leaves groups are "safe" (graph maths tested here), and no group can capture the PDF stack.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { UI_LEAF, createGraph, cssIsLocal, cssMapGroup, familyRe, initialSet, isLeaf, leafGroup, loadEffects, safeFamilyGroup, safeSet } from '../scripts/vite-safe-groups.mjs';
import { MAP_NAME, compactMapDeps, mapDepsCompact, preloadTrim } from '../scripts/vite-preload-trim.mjs';
import { CJS_IDS, ESM_IDS, PRELOAD_HELPER, cjsNames, importedNames, vendorEsm, vendorEsmCode } from '../scripts/vite-vendor-esm.mjs';

const cfg = readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
type Group = { name: string | ((id: string, ctx?: unknown) => string | null); test?: RegExp; tags?: string[]; priority?: number; maxModuleSize?: number };
type Names = { entryFileNames: string; chunkFileNames: (c: { name: string }) => string; assetFileNames: (a: { names?: string[] }) => string };
const config = (await import('../vite.config.ts')).default as {
  build: { rolldownOptions: { output: Names & { codeSplitting: { groups: Group[] } } } };
  css: { modules: { generateScopedName: (name: string, file: string, css: string) => string } };
};
const groups = config.build.rolldownOptions.output.codeSplitting.groups;
const PDF = ['/x/node_modules/jspdf/dist/jspdf.es.min.js', '/x/node_modules/html-to-image/es/index.js'];

test('Vite 8 rolldown options with codeSplitting.groups, no manualChunks / rollupOptions', () => {
  assert.match(cfg, /rolldownOptions:/);
  assert.match(cfg, /codeSplitting:\s*\{/);
  assert.doesNotMatch(cfg, /manualChunks\s*\(/);
  assert.doesNotMatch(cfg, /rollupOptions\s*:/);
  assert.match(cfg, /plugins: \[react\(\), vendorEsm\(\{ root: [^}]+\}\), cspMeta\(\), hiSplit\(\), graphPlugin\(graph\), preload\.plugin, mapDepsCompact\(\)\]/, 'the vendor-ESM, Hindi split, graph, preload-trim and preload-list plugins are wired');
});

test('the groups, in order, with their priorities', () => {
  const families = [...cfg.matchAll(/safeFamilyGroup\(graph, '(f-[a-z]+)', familyRe\([^)]*\), (\d+)\)/g)].map((m) => [m[1], Number(m[2])]);
  assert.deepEqual(families.map(([n]) => n), ['f-hotel', 'f-trade', 'f-retail', 'f-services', 'f-cn', 'f-agri', 'f-mfg', 'f-prof', 'f-travel', 'f-manpower', 'f-society', 'f-logistics', 'f-keys', 'f-fuel', 'f-solar']); // R17-A: f-manpower; R18-A: f-society; R19-A: f-logistics; R20-A: f-keys; R21-A: f-fuel
  assert.ok(families.every(([, p]) => p === 12), 'families at priority 12');
  assert.match(cfg, /leafGroup\(graph, 'lazy-leaves', 9, \{ maxModuleSize: 3000 \}\)/);
  assert.match(cfg, /leafGroup\(graph, 'lazy-leaves-ui', 8, \{ maxModuleSize: 2500, test: UI_LEAF, pure: true, shared: true \}\)/, 'PERF-5, threshold raised in PERF-6 (lead-approved), PERF-9 shared leaves only');
  assert.match(cfg, /cssMapGroup\(graph, 'css-maps', 7, \{ maxCssSize: 2500, minImporters: 2 \}\)/, 'PERF-6');
  const names = groups.map((g) => (typeof g.name === 'string' ? g.name : g.name.name));
  assert.deepEqual(names.slice(0, 4), ['vendor-react', 'vendor-ui', 'langChunkName', 'app-initial']);
  assert.deepEqual(groups.map((g) => g.priority), [30, 30, 25, 20, ...families.map(() => 12), 13, 9, 8, 7]);
  // UX-L3: the shared tab strip, its More menu and the tab styles travel together in one chunk.
  assert.match(cfg, /name: 'ui-tabs', test: .*TabStrip\|tab-fit\|Menu\|HeaderActions.*priority: 13/, 'UX-L7: the header More menu joins it');
  assert.deepEqual(groups[3].tags, ['$initial']);
  assert.equal(groups[3].test, undefined, 'app-initial is selected by tag only');
  assert.equal(groups.at(-3)?.maxModuleSize, 3000);
  assert.equal(groups.at(-2)?.maxModuleSize, 2500);
  assert.equal(groups.at(-1)?.maxModuleSize, undefined, 'css-maps is limited by CSS source size, not module size');
});

test('every group has a filter (test, tags or a name function); none can capture the PDF stack', () => {
  for (const g of groups) {
    assert.ok(g.test || g.tags?.length || typeof g.name === 'function', `${String(g.name)} has no filter`);
    for (const id of PDF) {
      assert.ok(!g.test?.test(id), `${String(g.name)} test must not capture ${id}`);
      if (typeof g.name === 'function') assert.equal(g.name(id, { getModuleInfo: () => null }), null, `${g.name.name} must not capture ${id}`);
    }
  }
});

test('vendor tests still match their packages', () => {
  const [react, ui] = groups;
  assert.ok(react.test?.test('/x/node_modules/react-dom/index.js'));
  assert.ok(react.test?.test('C:\\x\\node_modules\\scheduler\\index.js'));
  assert.ok(ui.test?.test('/x/node_modules/lucide-react/dist/x.js'));
  assert.ok(ui.test?.test('/x/node_modules/zustand/esm/react.mjs'));
  assert.ok(ui.test?.test('/x/node_modules/clsx/dist/clsx.mjs'));
});

test('PERF-4: qrcode.react is not a first-paint vendor (only lazy templates / POS / statements import it)', () => {
  const [react, ui] = groups;
  const qr = '/x/node_modules/qrcode.react/lib/esm/index.js';
  assert.ok(!ui.test?.test(qr) && !react.test?.test(qr), 'qrcode.react must stay out of vendor-ui / vendor-react (−5.6 kB gz first paint)');
});

test('PERF-5: 7-character file hashes, first-paint files trimmed from the dynamic-import preload lists', () => {
  // PERF-10: every name still carries a 7-character hash; only vendor chunks and language packs keep their name.
  const out = config.build.rolldownOptions.output;
  assert.equal(out.entryFileNames, 'assets/c[hash:7].js');
  for (const n of ['vendor-react', 'vendor-ui', 'lang-hi-core', 'lang-regional']) assert.equal(out.chunkFileNames({ name: n }), 'assets/[name]-[hash:7].js', n);
  for (const n of ['Books', 'f-solar', 'lazy-leaves-ui', 'css-maps', 'rolldown-runtime']) assert.equal(out.chunkFileNames({ name: n }), 'assets/c[hash:7].js', n);
  assert.equal(out.assetFileNames({ names: ['Books.css'] }), 'assets/c[hash:7][extname]');
  assert.equal(out.assetFileNames({ names: ['vendor-ui.css'] }), 'assets/[name]-[hash:7][extname]');
  assert.equal(out.assetFileNames({ names: ['logo.png'] }), 'assets/[name]-[hash:7][extname]', 'only stylesheets lose their name');
  assert.match(cfg, /modulePreload: \{ resolveDependencies: preload\.resolveDependencies \}/);
  const { plugin, resolveDependencies, firstPaint } = preloadTrim();
  type Chunk = { type: 'chunk'; fileName: string; isEntry: boolean; imports: string[] };
  const chunk = (fileName: string, imports: string[] = [], isEntry = false): Chunk => ({ type: 'chunk', fileName, isEntry, imports });
  const bundle: Record<string, Chunk | { type: 'asset'; fileName: string }> = {
    'assets/index-a.js': chunk('assets/index-a.js', ['assets/rolldown-runtime-b.js', 'assets/vendor-react-c.js'], true),
    'assets/rolldown-runtime-b.js': chunk('assets/rolldown-runtime-b.js'),
    'assets/vendor-react-c.js': chunk('assets/vendor-react-c.js', ['assets/rolldown-runtime-b.js']),
    'assets/Lazy-d.js': chunk('assets/Lazy-d.js', ['assets/index-a.js', 'assets/shared-e.js']),
    'assets/shared-e.js': chunk('assets/shared-e.js', ['assets/vendor-react-c.js']),
    'assets/index-a.css': { type: 'asset', fileName: 'assets/index-a.css' },
  };
  const gen = plugin.generateBundle as { order: string; handler: (o: unknown, b: typeof bundle) => void };
  assert.equal(gen.order, 'pre', 'runs before Vite writes the preload lists');
  gen.handler({}, bundle);
  assert.deepEqual([...firstPaint].sort(), ['assets/index-a.js', 'assets/rolldown-runtime-b.js', 'assets/vendor-react-c.js']);
  const deps = ['assets/Lazy-d.js', 'assets/index-a.js', 'assets/shared-e.js', 'assets/vendor-react-c.js', 'assets/rolldown-runtime-b.js'];
  assert.deepEqual(resolveDependencies('assets/Lazy-d.js', deps, { hostId: 'assets/x.js', hostType: 'js' }), ['assets/Lazy-d.js', 'assets/shared-e.js']);
  assert.deepEqual(resolveDependencies('assets/index-a.js', deps, { hostId: 'index.html', hostType: 'html' }), deps, 'the HTML modulepreload links are untouched');
});

test('PERF-9: an import() preloads no JS file its own chunk already imports statically; CSS deps untouched', () => {
  const { plugin, resolveDependencies } = preloadTrim();
  type Chunk = { type: 'chunk'; fileName: string; isEntry: boolean; imports: string[] };
  const chunk = (fileName: string, imports: string[] = [], isEntry = false): Chunk => ({ type: 'chunk', fileName, isEntry, imports });
  const bundle: Record<string, Chunk> = {
    'assets/index-a.js': chunk('assets/index-a.js', [], true),
    'assets/Host-b.js': chunk('assets/Host-b.js', ['assets/index-a.js', 'assets/shared-c.js']),
    'assets/shared-c.js': chunk('assets/shared-c.js', ['assets/deep-d.js']),
    'assets/deep-d.js': chunk('assets/deep-d.js'),
    'assets/Target-e.js': chunk('assets/Target-e.js', ['assets/shared-c.js', 'assets/other-f.js']),
    'assets/other-f.js': chunk('assets/other-f.js'),
    'assets/Host2-g.js': chunk('assets/Host2-g.js', ['assets/other-f.js']),
  };
  (plugin.generateBundle as { handler: (o: unknown, b: typeof bundle) => void }).handler({}, bundle);
  const deps = ['assets/Target-e.js', 'assets/shared-c.js', 'assets/deep-d.js', 'assets/other-f.js'];
  assert.deepEqual(resolveDependencies('assets/Target-e.js', deps, { hostId: 'assets/Host-b.js', hostType: 'js' }), ['assets/Target-e.js', 'assets/other-f.js'], 'shared-c and (through it) deep-d are loaded with the host');
  assert.deepEqual(resolveDependencies('assets/Target-e.js', deps, { hostId: 'assets/Host2-g.js', hostType: 'js' }), ['assets/Target-e.js', 'assets/shared-c.js', 'assets/deep-d.js'], 'only the host\'s own closure');
  assert.deepEqual(resolveDependencies('assets/Target-e.js', deps, { hostId: 'assets/unknown.js', hostType: 'js' }), deps, 'an unknown host trims nothing');
});

test('PERF-9: shared leaves only: one static importer and no import() stays in its importer\'s chunk', () => {
  const g = graphOf({
    'src/main.tsx': [],
    'src/pages/A.tsx': ['src/components/one.ts', 'src/components/two.ts', 'src/components/dyn.ts'],
    'src/pages/B.tsx': ['src/components/two.ts'],
    'src/components/one.ts': [],
    'src/components/two.ts': [],
    'src/components/dyn.ts': [],
    'src/components/lazyOnly.ts': [],
  }, ['src/main.tsx']);
  g.dynamic.add(P + 'src/components/dyn.ts');
  g.dynamic.add(P + 'src/components/lazyOnly.ts');
  const u = leafGroup(g, 'lazy-leaves-ui', 8, { maxModuleSize: 2500, test: UI_LEAF, shared: true });
  assert.equal(u.name(P + 'src/components/one.ts'), null, 'one static importer');
  assert.equal(u.name(P + 'src/components/two.ts'), 'lazy-leaves-ui', 'two importers');
  assert.equal(u.name(P + 'src/components/dyn.ts'), 'lazy-leaves-ui', 'also imported with import()');
  assert.equal(u.name(P + 'src/components/lazyOnly.ts'), 'lazy-leaves-ui', 'import() only: its own chunk otherwise');
  const all = leafGroup(g, 'lazy-leaves-ui', 8, { maxModuleSize: 2500, test: UI_LEAF });
  assert.equal(all.name(P + 'src/components/one.ts'), 'lazy-leaves-ui', 'without `shared` every leaf joins');
});

test('PERF-5: CSS-module class names are `_<local>_<6-char file hash>` (no line number)', () => {
  const name = config.css.modules.generateScopedName;
  const a = '.row { color: red }\n.head { color: blue }';
  const b = '.row { color: green }';
  assert.match(name('row', '/x/a.module.css', a), /^_row_[A-Za-z0-9_-]{6}$/);
  assert.equal(name('row', '/x/a.module.css', a).slice(-6), name('head', '/x/a.module.css', a).slice(-6), 'one hash per file (compresses)');
  assert.notEqual(name('row', '/x/a.module.css', a), name('row', '/x/b.module.css', b), 'same local name in two files stays apart');
});

test('bundle-size script: entry 100 kB, initial 185 kB, ≤ 5 initial files, core 3,300, Hindi 400, regional 25, leak 36, leaves 20 / 28', () => {
  const s = readFileSync(new URL('../scripts/check-bundle-size.mjs', import.meta.url), 'utf8');
  assert.match(s, /BUDGET_INITIAL_GZ_KB', 185\)/);
  assert.match(s, /BUDGET_ENTRY_GZ_KB', 100\)/);
  assert.match(s, /BUDGET_INITIAL_FILES', 5\)/);
  assert.match(s, /BUDGET_TOTAL_GZ_KB', 3300\)/);
  assert.match(s, /BUDGET_LANG_HI_GZ_KB', 400\)/);
  assert.match(s, /BUDGET_LANG_REGIONAL_GZ_KB', 25\)/);
  assert.match(s, /BUDGET_HI_LEAK_GZ_KB', 36\)/);
  assert.match(s, /HI_LEAK_PER_CHUNK_KB = 1;/);
  assert.match(s, /LEAVES_MAX_KB = 20;/);
  assert.match(s, /LEAVES_UI_MAX_KB = 28;/, 'PERF-6: the one approved budget change (lazy-leaves-ui 20 -> 28 kB)');
  assert.match(s, /const cap = c\.name === 'lazy-leaves-ui' \? LEAVES_UI_MAX_KB : LEAVES_MAX_KB;/);
});

// ── safe-group graph maths ────────────────────────────────────────────────────────────────────────────
const P = '/app/';
const VENDOR = /node_modules[\\/]react[\\/]/;
function graphOf(edges: Record<string, string[]>, entries: string[]) {
  const g = createGraph({ vendor: [VENDOR], root: P });
  for (const [id, deps] of Object.entries(edges)) g.imports.set(P + id, deps.map((d) => (d.startsWith('/') ? d : P + d)));
  for (const e of entries) g.entries.add(P + e);
  return g;
}
const FAM = familyRe('trade', 'trading-rules', 'trade-r8');

test('R17-A: familyRe leaves the named basenames out of the family', () => {
  const re = familyRe('manpower', 'manpower-rules', 'manpower-r17', 'mp-registry');
  assert.ok(re.test('/x/src/lib/manpower/mp-regime.ts') && re.test('/x/src/lib/manpower-rules.ts') && re.test('/x/src/i18n/areas/manpower-r17a.ts'));
  assert.ok(!re.test('/x/src/lib/manpower/mp-registry.ts') && !re.test('/x/src/i18n/areas/manpower-r17a-pick.ts'));
  assert.ok(re.test('/x/src/lib/manpower/mp-registry-x.ts'), 'only the exact basename');
});
test('R18-A: the f-society family captures the engines, rules and areas; not the registry or the -pick areas', () => {
  const re = familyRe('society', 'society-rules', 'society-r18', 'hs-registry');
  assert.ok(re.test('/x/src/lib/society/hs-bill.ts') && re.test('/x/src/lib/society-rules.ts') && re.test('/x/src/i18n/areas/society-r18a.ts'));
  assert.ok(!re.test('/x/src/lib/society/hs-registry.ts') && !re.test('/x/src/i18n/areas/society-r18a-pick.ts'));
});
test('R19-A: the f-logistics family captures the engines, rules and areas; not the registry or the -pick areas', () => {
  const re = familyRe('logistics', 'logistics-rules', 'logistics-r19', 'lg-registry');
  assert.ok(re.test('/x/src/lib/logistics/lg-job.ts') && re.test('/x/src/lib/logistics-rules.ts') && re.test('/x/src/i18n/areas/logistics-r19a.ts'));
  assert.ok(!re.test('/x/src/lib/logistics/lg-registry.ts') && !re.test('/x/src/i18n/areas/logistics-r19a-pick.ts'));
});
test('R20-A: the f-keys family captures the key engine, registry and labels (the first-paint stub stays in app-initial); not components', () => {
  const re = familyRe('keys', null, 'keys-r20');
  assert.ok(re.test('/x/src/lib/keys/engine.ts') && re.test('/x/src/lib/keys/registry.ts') && re.test('/x/src/i18n/areas/keys-r20a.ts'));
  assert.ok(!re.test('/x/src/components/keys/KeysHost.tsx'), 'components import CSS modules: their own chunks');
  assert.ok(!re.test('/x/src/lib/pos-keys.ts') && !re.test('/x/src/components/creator/line-keys.ts'));
});
const fam = (id: string) => FAM.test(id);

test('$initial = static closure of the entries', () => {
  const g = graphOf({ 'src/main.tsx': ['src/lib/utils.ts'], 'src/lib/utils.ts': [], 'src/lib/books.ts': ['src/lib/utils.ts'] }, ['src/main.tsx']);
  assert.deepEqual([...initialSet(g)].sort(), [P + 'src/lib/utils.ts', P + 'src/main.tsx']);
});

test('a family module is safe only if everything it imports is first paint, vendor or a safe family module', () => {
  const g = graphOf({
    'src/main.tsx': ['src/lib/utils.ts'],
    'src/lib/utils.ts': [],
    'src/lib/books.ts': [],
    'src/lib/trade/a.ts': ['src/lib/utils.ts', '/x/node_modules/react/index.js', 'src/lib/trade/b.ts'],
    'src/lib/trade/b.ts': ['src/lib/trading-rules.ts'],
    'src/lib/trading-rules.ts': [],
    'src/lib/trade/c.ts': ['src/lib/books.ts'], // imports shared lazy code: would drag Books in
    'src/lib/trade/d.ts': ['src/lib/trade/c.ts'], // depends on an unsafe family module
    'src/i18n/areas/trade-r8a.ts': ['src/lib/utils.ts'],
    'src/i18n/areas/trade-r8-pick.ts': [], // the wizard's area: never a family member
  }, ['src/main.tsx']);
  const safe = [...safeSet(g, fam)].map((id) => id.slice(P.length)).sort();
  assert.deepEqual(safe, ['src/i18n/areas/trade-r8a.ts', 'src/lib/trade/a.ts', 'src/lib/trade/b.ts', 'src/lib/trading-rules.ts']);
});

test('cycles: a strongly connected component passes only as a whole', () => {
  const g = graphOf({
    'src/main.tsx': [],
    'src/lib/shared.ts': [],
    'src/lib/trade/x.ts': ['src/lib/trade/y.ts'],
    'src/lib/trade/y.ts': ['src/lib/trade/x.ts'],
    'src/lib/trade/p.ts': ['src/lib/trade/q.ts'],
    'src/lib/trade/q.ts': ['src/lib/trade/p.ts', 'src/lib/shared.ts'], // one member drags lazy code: both out
    'src/lib/trade/r.ts': ['src/lib/trade/p.ts'],
  }, ['src/main.tsx']);
  const safe = [...safeSet(g, fam)].map((id) => id.slice(P.length)).sort();
  assert.deepEqual(safe, ['src/lib/trade/x.ts', 'src/lib/trade/y.ts']);
});

test('group name functions: the family name for safe members, lazy-leaves for small lib leaves, else null', () => {
  const g = graphOf({
    'src/main.tsx': ['src/lib/utils.ts'],
    'src/lib/utils.ts': [],
    'src/lib/books.ts': [],
    'src/lib/leaf.ts': ['src/lib/utils.ts'],
    'src/lib/notleaf.ts': ['src/lib/books.ts'],
    'src/components/X.tsx': ['src/lib/utils.ts'],
    'src/lib/trade/a.ts': [],
  }, ['src/main.tsx']);
  const f = safeFamilyGroup(g, 'f-trade', FAM, 12);
  const l = leafGroup(g, 'lazy-leaves', 9, { maxModuleSize: 3000 });
  assert.equal(f.name(P + 'src/lib/trade/a.ts'), 'f-trade');
  assert.equal(f.name(P + 'src/lib/leaf.ts'), null);
  assert.equal(l.name(P + 'src/lib/leaf.ts'), 'lazy-leaves');
  assert.equal(l.name(P + 'src/lib/notleaf.ts'), null, 'imports lazy code');
  assert.equal(l.name(P + 'src/lib/utils.ts'), null, 'first paint');
  assert.equal(l.name(P + 'src/components/X.tsx'), null, 'src/lib only');
  assert.ok(isLeaf(g, P + 'src/lib/books.ts'), 'no imports at all is a leaf');
  assert.equal(l.maxModuleSize, 3000);
  assert.equal(g.families.get('f-trade'), FAM, 'recorded for build-meta/chunks.json');
});

test('PERF-5: lazy-leaves-ui takes small script leaves outside src/lib, never a stylesheet', () => {
  const g = graphOf({
    'src/main.tsx': ['src/lib/utils.ts'],
    'src/lib/utils.ts': [],
    'src/lib/leaf.ts': ['src/lib/utils.ts'],
    'src/components/X.tsx': ['src/lib/utils.ts'],
    'src/components/Y.tsx': ['src/components/y.module.css'],
    'src/components/y.module.css': [],
    'src/store/pick.ts': [],
    'src/hooks/useX.ts': [],
    'src/i18n/areas/nodes.ts': ['src/lib/utils.ts'],
    'src/pages/Page.tsx': [],
  }, ['src/main.tsx']);
  const u = leafGroup(g, 'lazy-leaves-ui', 8, { maxModuleSize: 2500, test: UI_LEAF });
  for (const id of ['src/components/X.tsx', 'src/store/pick.ts', 'src/hooks/useX.ts', 'src/i18n/areas/nodes.ts']) assert.equal(u.name(P + id), 'lazy-leaves-ui', id);
  assert.equal(u.name(P + 'src/components/Y.tsx'), null, 'imports a lazy CSS module');
  assert.equal(u.name(P + 'src/components/y.module.css'), null, 'a stylesheet never joins');
  assert.equal(u.name(P + 'src/lib/leaf.ts'), null, 'src/lib leaves stay in lazy-leaves');
  assert.equal(u.name(P + 'src/pages/Page.tsx'), null, 'routes stay their own chunks');
  assert.equal(u.maxModuleSize, 2500);
});

test('PERF-6: loadEffects reports top-level code that does something at load; pure leaves only in lazy-leaves-ui', () => {
  const quiet = [
    "import { x } from './x';\nexport const A = 1;\nexport type T = string;\ninterface I { a: number }",
    "export const t = defineArea({ a: 'A' } as const, { a: 'ए' });",
    "const L = lazy(() => import('./X'));\nexport default function X() { return null; }",
    "const S = new Set(['a', 'b']);\nconst M = Object.freeze({ a: [1, 2].map((n) => n * 2) });\nexport const Ctx = createContext(null);",
    'const re = /x/g;\nexport { re };\nvoid re;\nexport default memo(function Y() { return null; });',
  ];
  for (const code of quiet) assert.deepEqual(loadEffects(code, 'x.tsx'), [], code);
  const loud = [
    "document.addEventListener('x', () => {});",
    'registerThing({ a: 1 });',
    'const v = readSetting();',
    'let n = 0;\nn++;',
    "if (typeof window !== 'undefined') init();",
    'window.foo = 1;',
  ];
  for (const code of loud) assert.ok(loadEffects(code, 'x.ts').length, code);
  const g = graphOf({ 'src/main.tsx': [], 'src/components/A.tsx': [], 'src/components/B.tsx': [] }, ['src/main.tsx']);
  const src: Record<string, string> = { [P + 'src/components/A.tsx']: 'export const a = 1;', [P + 'src/components/B.tsx']: 'register();' };
  const u = leafGroup(g, 'lazy-leaves-ui', 8, { maxModuleSize: 2500, test: UI_LEAF, pure: true, read: (id: string) => src[id] });
  assert.equal(u.name(P + 'src/components/A.tsx'), 'lazy-leaves-ui');
  assert.equal(u.name(P + 'src/components/B.tsx'), null, 'a module with a load effect stays out');
});

test('PERF-6: cssIsLocal accepts only rules scoped by a class (no :global, element selectors, @page / @font-face)', () => {
  assert.ok(cssIsLocal('.a { color: red }\n.a:hover, .b > td { x: y }\n@media print { .b .c { x: y } }\n@keyframes spin { from { a: b } to { a: c } }'));
  assert.ok(cssIsLocal('/* kbd { } */ .a { background: url("x{}.png") }\n@supports (display: grid) { .g { display: grid } }'), 'comments and strings ignored');
  for (const css of [':global(.dark) .a { x: y }', '.a { } kbd { x: y }', '@media print { :root { x: y } }', '@page { size: A4 }', '@font-face { font-family: X }', '@import "x.css";', '.a, td { x: y }']) {
    assert.equal(cssIsLocal(css), false, css);
  }
});

test('PERF-6: css-maps takes the class maps of small, local, lazy, shared CSS modules only', () => {
  const g = graphOf({
    'src/main.tsx': ['src/styles/first.module.css'],
    'src/styles/first.module.css': [],
    'src/components/a.module.css': [],
    'src/components/big.module.css': [],
    'src/components/glob.module.css': [],
    'src/components/A.tsx': ['src/components/a.module.css', 'src/components/big.module.css', 'src/components/glob.module.css', 'src/components/one.module.css'],
    'src/components/B.tsx': ['src/components/a.module.css', 'src/components/big.module.css', 'src/components/glob.module.css'],
    'src/components/one.module.css': [],
    'src/components/plain.css': [],
  }, ['src/main.tsx']);
  const css: Record<string, string> = {
    [P + 'src/styles/first.module.css']: '.f { x: y }',
    [P + 'src/components/a.module.css']: '.a { x: y }',
    [P + 'src/components/one.module.css']: '.o { x: y }',
    [P + 'src/components/big.module.css']: `.b { x: ${'y'.repeat(3000)} }`,
    [P + 'src/components/glob.module.css']: ':global(#root) { display: none }',
  };
  const c = cssMapGroup(g, 'css-maps', 7, { maxCssSize: 2500, minImporters: 2, read: (id: string) => css[id] });
  assert.equal(c.name(P + 'src/components/a.module.css'), 'css-maps');
  assert.equal(c.name(P + 'src/components/one.module.css'), null, 'one importer: stays in its screen chunk');
  assert.equal(c.name(P + 'src/components/big.module.css'), null, 'over the size cap');
  assert.equal(c.name(P + 'src/components/glob.module.css'), null, 'a global rule never joins');
  assert.equal(c.name(P + 'src/styles/first.module.css'), null, 'first paint stays in app-initial');
  assert.equal(c.name(P + 'src/components/A.tsx'), null, 'scripts never join');
  assert.equal(c.name(P + 'src/components/plain.css'), null, 'plain stylesheets never join');
  for (const id of PDF) assert.equal(c.name(id), null);
});

test('PERF-6: check-bundle-size re-checks every css-maps module with cssIsLocal', () => {
  const s = readFileSync(new URL('../scripts/check-bundle-size.mjs', import.meta.url), 'utf8');
  assert.match(s, /import \{ cssIsLocal, loadEffects \} from '\.\/vite-safe-groups\.mjs';/);
  assert.match(s, /if \(c\.name === 'css-maps'\)/);
});

test('R21-A: the f-fuel family captures the engines, rules and areas; not the registry or the -pick areas', () => {
  const re = familyRe('fuel', 'fuel-rules', 'fuel-r21', 'fu-registry');
  assert.ok(re.test('/x/src/lib/fuel/fu-tank.ts') && re.test('/x/src/lib/fuel-rules.ts') && re.test('/x/src/i18n/areas/fuel-r21a.ts'));
  assert.ok(!re.test('/x/src/lib/fuel/fu-registry.ts') && !re.test('/x/src/i18n/areas/fuel-r21a-pick.ts'));
});

test('R22-A: the f-solar family captures the engines, rules and areas; not the registry or the -pick areas', () => {
  const re = familyRe('solar', 'solar-rules', 'solar-r22', 'so-registry');
  assert.ok(re.test('/x/src/lib/solar/so-split.ts') && re.test('/x/src/lib/solar-rules.ts') && re.test('/x/src/i18n/areas/solar-r22a.ts'));
  assert.ok(!re.test('/x/src/lib/solar/so-registry.ts') && !re.test('/x/src/i18n/areas/solar-r22a-pick.ts'));
});

test('PERF-7: preload lists in the short form, same files for the same calls', () => {
  const list = ['assets/A-1.js', 'assets/b-2.css'];
  const code = `const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=${JSON.stringify(list)})))=>i.map(i=>d[i]);\nimport{a as e}from"./index-x.js";var t=()=>e(()=>import("./A-1.js"),__vite__mapDeps([0,1])),n=()=>e(()=>import("./C.js"),__vite__mapDeps([1]));`;
  const out = compactMapDeps(code, 'x.js')!;
  assert.ok(out.startsWith(`const ${MAP_NAME}=(i,d=["A-1.js","b-2.css"])=>i.map(i=>"assets/"+d[i]);`));
  assert.doesNotMatch(out, /__vite__mapDeps/);
  // Evaluate both helpers: identical file lists for every call.
  const run = (src: string, name: string) => new Function(`${src.split('\n')[0]}; return [${name}([0,1]), ${name}([1]), ${name}([])];`)();
  assert.deepEqual(run(out, MAP_NAME), run(code, '__vite__mapDeps'));
  assert.equal(compactMapDeps('import"./a.js";', 'y.js'), null, 'a chunk without a list is left alone');
  assert.throws(() => compactMapDeps('const __vite__mapDeps=(i)=>[];__vite__mapDeps([0])', 'z.js'), /expected form/);
  assert.throws(() => compactMapDeps(code.replace('var t', `var ${MAP_NAME}`), 'w.js'), /already uses/);
  assert.throws(() => compactMapDeps(code.replace('assets/A-1.js', 'other/A-1.js'), 'v.js'), /outside assets/);
  const gen = mapDepsCompact().generateBundle as { order: string; handler: (o: unknown, b: Record<string, unknown>) => void };
  assert.equal(gen.order, 'post', 'runs after Vite wrote the lists');
  const bundle = { 'assets/x.js': { type: 'chunk', fileName: 'assets/x.js', code }, 'assets/y.css': { type: 'asset', fileName: 'assets/y.css', source: 'a{}' } };
  gen.handler({}, bundle);
  assert.equal((bundle['assets/x.js'] as { code: string }).code, out);
});

test('PERF-7: React / router / preload helper reach src/ through first-paint ES re-exports', async () => {
  const p = vendorEsm({ root: '/nowhere' }) as unknown as { apply: string; resolveId: { order: string; handler: (s: string, i?: string) => string | null }; load: (id: string) => { code: string } | null };
  assert.equal(p.apply, 'build', 'dev and tests keep the packages as they are');
  assert.equal(p.resolveId.order, 'pre');
  const r = (s: string, i?: string) => p.resolveId.handler(s, i);
  for (const id of [...Object.keys(CJS_IDS), ...ESM_IDS, PRELOAD_HELPER]) assert.equal(r(id, '/app/src/pages/X.tsx'), `\0vendor-esm:${id}`);
  assert.equal(r('react', '/app/node_modules/react-dom/index.js'), null, 'node modules keep the originals');
  assert.equal(r('react', '\0vendor-esm:react'), null, 'the re-export module itself reads the original');
  assert.equal(r('react', undefined), null);
  assert.equal(r('lucide-react', '/app/src/a.tsx'), null, 'icons stay in vendor-ui (measured: first paint +2.6 kB, core ±0)');
  assert.equal(r('zustand/react/shallow', '/app/src/a.tsx'), null);
  // CommonJS: every public export of the production build, never the internals.
  const names = cjsNames('react');
  for (const n of ['useState', 'useEffect', 'lazy', 'Suspense', 'createContext', 'Fragment']) assert.ok(names.includes(n), n);
  assert.ok(!names.some((n) => n.startsWith('__')));
  assert.deepEqual(cjsNames('react/jsx-runtime').sort(), ['Fragment', 'jsx', 'jsxs']);
  assert.ok(cjsNames('react-dom').includes('createPortal'));
  assert.equal(vendorEsmCode('react', ['a', 'b'], { cjs: true }), 'import M from "react";\nexport default M;\nexport const { a, b } = M;\n');
  assert.equal(vendorEsmCode('react-router-dom', ['Link', 'useNavigate']), 'import { Link as v0, useNavigate as v1 } from "react-router-dom";\nexport const Link = v0, useNavigate = v1;\n');
  // ESM names: the value imports src makes (type-only specifiers skipped); namespace / default imports refused.
  const got = importedNames("import { Link, type NavigateFunction, useNavigate } from 'react-router-dom';\nimport type { Location } from 'react-router-dom';\nimport { X } from 'lucide-react';", 'a.tsx', ESM_IDS);
  assert.deepEqual([...(got.get('react-router-dom') ?? [])].sort(), ['Link', 'useNavigate']);
  assert.throws(() => importedNames("import * as R from 'react-router-dom';", 'b.ts', ESM_IDS), /named imports/);
  // The re-exported values are the very same functions / objects the packages export.
  const jsx = await import('react/jsx-runtime');
  const mod = { exports: {} as Record<string, unknown> };
  new Function('M', 'module', vendorEsmCode('react/jsx-runtime', cjsNames('react/jsx-runtime'), { cjs: true }).replace(/^import M from .*\nexport default M;\nexport const (\{[^}]*\}) = M;\n$/, 'const $1 = M; module.exports = { jsx, jsxs, Fragment };'))(jsx, mod);
  assert.equal(mod.exports.jsx, jsx.jsx);
  assert.equal(mod.exports.Fragment, jsx.Fragment);
  assert.equal(p.load('\0vendor-esm:' + PRELOAD_HELPER)!.code, `import { __vitePreload as p } from ${JSON.stringify(PRELOAD_HELPER)};\nexport const __vitePreload = p;\n`);
  assert.equal(p.load('/app/src/x.ts'), null);
});
