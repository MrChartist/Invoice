/**
 * UXC lane D (docs/prd/ux-consistency.md, "Lane D: stock, counter and work"): Counter (POS), Items & stock,
 * Production, Routes, Time, Payroll and the order pad behave like the rest of the app.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (p: string) => readFileSync(p, 'utf8');

const PAGES = ['Inventory', 'Pos', 'Manufacturing', 'Distribution', 'Time', 'Payroll', 'OrderPad'].map((p) => `src/pages/${p}.tsx`);
const DIRS = ['inventory', 'pos', 'pos-retail', 'pos-returns', 'manufacturing', 'mfg', 'production', 'distribution', 'time', 'payroll', 'masters', 'job-work', 'dispatch']
  .map((d) => `src/components/${d}`);

function walk(dir: string): string[] {
  let out: string[] = [];
  let names: string[];
  try { names = readdirSync(dir); } catch { return out; }
  for (const n of names) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out = out.concat(walk(p));
    else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}
const OWNED = [...PAGES, ...DIRS.flatMap(walk)];

/** Source without comments, so a note about the old dialog does not count. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

test('R8: no native confirm / alert / prompt in lane D files', () => {
  assert.ok(OWNED.length > 50, `owned files found (${OWNED.length})`);
  const hits = OWNED.filter((f) => /\bwindow\.(confirm|alert|prompt)\s*\(|(^|[^.\w])(confirm|alert|prompt)\s*\(/m.test(code(read(f))));
  assert.deepEqual(hits, []);
});

test('R1: POS, Payroll and Time put their head actions in HeaderActions', () => {
  for (const p of ['Pos', 'Payroll', 'Time']) {
    const src = read(`src/pages/${p}.tsx`);
    assert.match(src, /import \{[^}]*\bHeaderActions\b[^}]*\} from '\.\.\/components\/ui\/HeaderActions'/, p);
    assert.match(src, /actions=\{[\s\S]{0,400}<HeaderActions/, `${p}: the Page actions are a HeaderActions`);
  }
  const pos = read('src/pages/Pos.tsx');
  // The shift stays visible; the old scrolling tools row is gone (nothing clips at 375 px).
  assert.match(pos, /primary=\{\s*<button[\s\S]{0,200}data-pos-shift/);
  assert.ok(!pos.includes('counter.tools'), 'no sideways-scrolling tools row');
  assert.ok(!/^\.tools\b/m.test(read('src/components/pos/counter.module.css')), 'the scrolling .tools rule is gone');
  // Payroll: "Add employee" moved from the Employees card to the head.
  assert.match(read('src/pages/Payroll.tsx'), /primary=\{[\s\S]{0,300}employees\.add/);
  // The Employees card has no "Add employee" of its own at rest; only the empty state's one ink action (R10) opens
  // the head's form (onAdd), next to "Learn more".
  const emp = read('src/components/payroll/EmployeesTab.tsx');
  const empty = emp.slice(emp.indexOf('<EmptyState'), emp.indexOf('</EmptyActions>'));
  assert.match(empty, /<EmptyActions help="payroll:employees"/);
  assert.match(empty, /onClick=\{onAdd\}><Plus[^>]*\/> \{pT\('employees\.add'\)\}/, 'the empty state opens the same form');
  const rest = emp.replace(empty, '');
  assert.ok(!/className=\{controls\.btnPrimary\}[^>]*>\s*<Plus[^>]*\/>\s*\{pT\('employees\.add'\)\}/.test(rest), 'no second "Add employee" in the tab');
  assert.match(read('src/pages/Payroll.tsx'), /<EmployeesTab \{\.\.\.common\}[^\n]*onAdd=\{\(\) => setAdding\(true\)\}/);
});

/** The JSX between `<Page` and `<TabStrip` closes every div / section it opens: the strip is on the page, not in a card. */
function tabStripOnPage(src: string): boolean {
  const start = src.indexOf('<Page');
  const at = src.indexOf('<TabStrip', start);
  if (start < 0 || at < 0) return false;
  const between = src.slice(start, at).replace(/<(div|section)\b[^>]*\/>/g, '');
  const open = (between.match(/<(div|section)\b/g) ?? []).length;
  const close = (between.match(/<\/(div|section)>/g) ?? []).length;
  return open === close;
}

test('R3: Items & stock and Production render their TabStrip on the page, outside a card', () => {
  for (const p of ['Inventory', 'Manufacturing']) assert.ok(tabStripOnPage(read(`src/pages/${p}.tsx`)), p);
  // Tiles first, then the tabs (Items & stock).
  const inv = read('src/pages/Inventory.tsx');
  assert.ok(inv.indexOf('surface.statGrid') < inv.indexOf('<TabStrip'), 'tiles above the tabs');
});

test('Items & stock: masters in More actions, settings row with a Toggle, one primary + one import when empty, ₹ without a space', () => {
  const inv = read('src/pages/Inventory.tsx');
  const more = inv.slice(inv.indexOf('<HeaderActions'), inv.indexOf('notices='));
  for (const k of ["setGodownsOpen(true)", "setMastersOpen('groups')", "setMastersOpen('units')", "navigate('/distribution')", 'importCatalogue']) {
    assert.ok(more.includes(k), `More actions holds ${k}`);
  }
  assert.ok(!/className=\{cn\(controls\.btnOutline, controls\.btnSm\)\} onClick=\{\(\) => setGodownsOpen/.test(inv), 'no second toolbar of buttons');
  assert.match(inv, /<Toggle[^>]*label=\{invT\('challans'\)\}/);
  assert.ok(!/type="checkbox" checked=\{settings\.includeChallans\}/.test(inv));
  const empty = inv.slice(inv.indexOf('<EmptyState'), inv.indexOf('</EmptyActions>'));
  assert.match(empty, /<EmptyActions help="inventory">/);
  assert.equal((empty.match(/controls\.btnPrimary/g) ?? []).length, 1, 'one primary');
  for (const f of ['src/pages/Inventory.tsx', 'src/components/inventory/StockQueryTab.tsx']) {
    assert.ok(!/₹ (\$\{|\{)formatMoney/.test(read(f)), `${f}: ₹ sits next to the figure`);
  }
  assert.match(inv, /data-col="num"/);
});

test('Time: one ink button, labelled timer fields, small empty state for an empty week', () => {
  const timer = read('src/components/time/TimerCard.tsx');
  assert.match(timer, /<button type="submit" className=\{controls\.btnOutline\}>/, '"Start timer" is a secondary');
  assert.ok(!/<label[^>]*htmlFor="tm-rate"[^>]*>[^<]*<RateSourceTag/.test(timer), 'the rate source is not part of the label');
  const time = read('src/pages/Time.tsx');
  assert.match(time, /<EmptyState size="sm" icon=\{Clock\} title=\{timeT\('noTime'\)\}/);
  assert.ok(!/colSpan=\{9\}[^>]*>\{timeT\('noTime'\)\}/.test(time), 'no bare text row');
  assert.ok(!/controls\.btnPrimary, controls\.btnSm\)\} onClick=\{\(\) => setBillTarget/.test(time), 'row "Bill" is not ink');
});

test('Production: the empty notice is an EmptyState whose action opens the new-item form', () => {
  const m = read('src/pages/Manufacturing.tsx');
  assert.match(m, /<EmptyState size="sm"[\s\S]{0,300}to="\/inventory\?new=1"/);
  assert.ok(!m.includes('styles.notice'), 'no tinted notice box');
});

test('POS: visible labels above the customer fields; hold and recall stay by Save bill with their key hints', () => {
  const pos = read('src/pages/Pos.tsx');
  for (const id of ['pos-customer', 'pos-walkin-name', 'pos-walkin-phone']) assert.match(pos, new RegExp(`htmlFor="${id}"`), id);
  assert.match(pos, /title="Shift\+F8" data-pos-hold/);
  assert.match(pos, /title="F1" data-pos-held/);
  assert.match(pos, /data-pos-whatsapp/);
});

test('Routes: the Areas / Routes boxes are nested groups (the well look, no border)', () => {
  const css = read('src/components/distribution/dist.module.css');
  const day = /\.day \{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.ok(!/border:/.test(day), 'no border');
  assert.match(day, /--bg-grouped-3/);
});

test('Items & stock rows: "Edit item" visible on every row, Adjust stock in the row menu', () => {
  const inv = read('src/pages/Inventory.tsx');
  const row = inv.slice(inv.indexOf('<RowActions'), inv.indexOf('/>', inv.indexOf("invT('deleteItem')")));
  assert.match(row, /primary=\{<button type="button" className="btn sm" aria-label=\{`\$\{invT\('editItem'\)\}/, 'the same visible action on every row');
  assert.ok(!/primary=\{p\.item\.track_stock/.test(row), 'the visible action does not change per row');
  assert.match(row, /p\.item\.track_stock && \{ label: invT\('adjust'\)/, 'Adjust stock in the menu');
});

test('POS: the "not available today" ask is the question with "Add anyway"; no "Added" before or after a declined ask', () => {
  const pos = read('src/pages/Pos.tsx');
  assert.match(pos, /ask\(\{ title: rPosT\('unavailable', \{ name: source\.name \}\), message: rPosT\('unavailableText'\), confirmLabel: rPosT\('addAnyway'\) \}\)\)\) return false;/);
  assert.match(read('src/i18n/areas/restaurant-pos.ts'), /unavailable: 'Add \{name\} anyway\?',\n\s+unavailableText: 'Marked not available today\.',\n\s+addAnyway: 'Add anyway',/);
  assert.match(pos, /const addPicked = async \(source: InvoiceItem, qty\?: number, rate\?: number\): Promise<boolean \| null>/);
  const scan = pos.slice(pos.indexOf('const asks = hit.row.unavailable_on === day86;'));
  assert.match(scan, /^const asks[\s\S]{0,260}if \(asks\) \{\s*void added\.then\(\(ok\) => ok && notify\(posT\('added'/, '"Added" only once the line is on the bill');
  assert.match(scan, /return \{ ok: true, message: '' \};/);
  // "Print after save" applies at once: a switch.
  assert.match(pos, /<Toggle checked=\{autoPrint\} onChange=\{setAutoPrint\} label=\{posT\('autoPrint'\)\}/);
  assert.ok(!/type="checkbox" checked=\{autoPrint\}/.test(pos));
});

test('Time: the rename-column field is labelled "New name"', () => {
  const board = read('src/components/time/ProjectsBoard.tsx');
  assert.match(board, /askText\(\{ title: svcT\('renameColumn'\), label: svcT\('newName'\)/);
  assert.match(read('src/i18n/areas/service-r3.ts'), /newName: 'New name',/);
});
