/**
 * UX-C lane E (accounts, tax, Home and Settings): one period control, saved views behind "More actions", the TDS and
 * GST slot order, one CA note, StatCard tiles with ₹, one ink button on For your CA, Settings on the shared TabStrip,
 * switches for settings that apply at once, `data-col` on report tables and no native dialogs in the lane's files.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const root = join(import.meta.dirname, '..');
const src = (p: string) => readFileSync(join(root, 'src', p), 'utf8');

const PAGES = ['Books', 'Reports', 'GstReports', 'Tds', 'Exports', 'Practice', 'Gateway', 'Dashboard', 'Settings'].map((p) => `pages/${p}.tsx`);
const DIRS = ['books', 'reports', 'gst-reports', 'tds', 'exports', 'practice', 'gateway', 'dashboard', 'settings', 'year-end', 'voucher-types',
  'cost-centres', 'einvoice', 'companies', 'security', 'sync', 'trust', 'vault', 'import'].map((d) => `components/${d}`);

function walk(dir: string): string[] {
  const abs = join(root, 'src', dir);
  return readdirSync(abs).flatMap((f) => {
    const p = join(abs, f);
    return statSync(p).isDirectory() ? walk(relative(join(root, 'src'), p)) : /\.tsx?$/.test(f) ? [relative(join(root, 'src'), p)] : [];
  });
}
const OWNED = [...PAGES, ...DIRS.flatMap(walk), 'components/invoicing-ux/ReportViewsBar.tsx'];
/** Code only: comments may name the old ways. */
const code = (p: string) => src(p).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

test('R6: PeriodBar shows the six plain presets, no MTD / QTD / YTD chip', async () => {
  const bar = src('components/books/PeriodBar.tsx');
  const m = /PERIOD_PRESETS: readonly PeriodPreset\[\] = \[([^\]]*)\]/.exec(bar);
  assert.ok(m, 'PERIOD_PRESETS is declared');
  assert.deepEqual(m![1].split(',').map((s) => s.trim().replace(/'/g, '')), ['this_month', 'last_month', 'this_quarter', 'this_fy', 'last_fy', 'custom']);
  assert.doesNotMatch(code('components/books/PeriodBar.tsx'), /'(mtd|qtd|ytd)'/);
  // Phones: one button with the range that opens the presets as a sheet.
  assert.match(bar, /data-period-toggle/);
  assert.match(bar, /<Modal open=\{sheet\}/);
  assert.match(src('components/books/books.module.css'), /\.periodToggle \{ display: inline-flex;/);
});

test('R6: only PeriodBar renders the report period presets; TDS and For your CA use it with the year presets', () => {
  for (const f of OWNED) {
    if (f === 'components/books/PeriodBar.tsx') continue;
    assert.doesNotMatch(code(f), /presetLabel\(/, `${f} draws its own period presets`);
  }
  for (const f of ['pages/Books.tsx', 'pages/Reports.tsx', 'pages/Tds.tsx', 'components/exports/ExportCenter.tsx']) {
    assert.match(src(f), /<PeriodBar\b/, `${f} uses PeriodBar`);
  }
  // TDS applies a whole FY: the bar offers only years (this, last and the older years with data), never Custom.
  const tdsBar = src('pages/Tds.tsx').slice(src('pages/Tds.tsx').indexOf('<PeriodBar'));
  assert.match(tdsBar, /presets=\{\['this_fy', 'last_fy'\]\} years=\{olderYears\}/);
  assert.doesNotMatch(tdsBar.slice(0, tdsBar.indexOf('onChange')), /'custom'/, 'TDS offers no Custom range it would not apply');
  assert.match(src('pages/Tds.tsx'), /for \(const r of \[\.\.\.data\.rows, \.\.\.data\.tcs\]\) if \(r\.fy < now\.fy - 1\) set\.add\(r\.fy\)/);
  // For your CA keeps Custom and lists every older year with invoices.
  assert.match(src('components/exports/ExportCenter.tsx'), /presets=\{\['this_fy', 'last_fy', 'custom'\]\} years=\{olderYears\}/);
  const bar = code('components/books/PeriodBar.tsx');
  assert.match(bar, /years\.map\(\(y\) => \(/, 'year chips are drawn by PeriodBar');
  assert.match(bar, /if \(!e\.altKey \|\| e\.key !== 'F2' \|\| !presets\.includes\('custom'\)\) return;/, 'Alt+F2 opens Custom only where the bar offers it');
  assert.match(bar, /const customOn = presets\.includes\('custom'\)/, 'the date pair shows only where Custom is offered');
  // A stored MTD / QTD / YTD view lights "Custom" with its range.
  assert.match(bar, /\(preset === 'custom' \|\| !presets\.includes\(preset\)\)/);
  assert.doesNotMatch(src('pages/Tds.tsx'), /tdsT\('fy'\)/, 'no separate "Financial year" select on TDS');
  assert.doesNotMatch(src('components/exports/ExportCenter.tsx'), /id="ex-period-sel"/, 'no separate period select on For your CA');
  // GST keeps month / quarter / year, drawn as the same chips and in the filter bar.
  assert.match(src('components/gst-reports/PeriodPicker.tsx'), /'chip on' : 'chip'/);
  assert.match(src('pages/GstReports.tsx'), /data-gst-filters data-filter-bar/);
});

test('saved views: one "More actions" item on Books and Reports, nothing on the page at rest', () => {
  for (const f of ['pages/Books.tsx', 'pages/Reports.tsx']) {
    const s = src(f);
    assert.match(s, /'data-saved-views': true/, `${f}: Saved views in More actions`);
    assert.match(s, /\(viewsOpen \|\| params\.get\('view'\)\) && \(/, `${f}: the views dialog mounts only when asked (or a linked view)`);
    assert.doesNotMatch(s, /className=\{controls\.btnPrimary\}[^\n]*\n?[^\n]*HeaderActions primary/, `${f}: a reading page has no primary`);
  }
  const bar = src('components/invoicing-ux/ReportViewsBar.tsx');
  assert.match(bar, /<Modal open=\{open\}/);
  assert.doesNotMatch(bar, /surface\.card/);
});

test('R3: TDS tiles sit above the tabs and the Act note is a notice; GST turnover lives in More actions', () => {
  const tds = src('pages/Tds.tsx');
  assert.ok(tds.indexOf('<TdsTiles') < tds.indexOf('<TabStrip') && tds.indexOf('<TabStrip') < tds.indexOf('<PeriodBar'), 'TDS: tiles, tabs, filter bar');
  assert.ok(tds.indexOf('data-ita2025-note') < tds.indexOf('<TdsTiles'), 'the Act note is in the notices slot');
  assert.match(tds, /className=\{controls\.btnPrimary\}>\{helpT\('addBillTds'\)\}/, 'the TDS empty state has an ink action');
  assert.match(tds, /\{!empty && <Suspense fallback=\{null\}><AboutStrip \/>/, 'no About strip over the empty state');
  assert.doesNotMatch(code('components/tds/TdsTabs.tsx').split('export function OverviewTab')[1].split('export function')[0], /statGrid/);
  const gst = src('pages/GstReports.tsx');
  assert.match(gst, /'data-gst-turnover': true/);
  const filters = gst.slice(gst.indexOf('data-gst-filters data-filter-bar'), gst.indexOf('<FilingStrip'));
  assert.doesNotMatch(filters, /lastFyTurnover|thisFyTurnover/, 'no turnover fields in the filter bar');
  assert.ok(gst.indexOf('surface.statGrid') < gst.indexOf('<TabStrip label={gstT(\'sections\')}') && gst.indexOf('<TabStrip label') < gst.indexOf('data-gst-filters'), 'GST: tiles, tabs, filter bar');
  assert.doesNotMatch(gst, /className=\{local\.tabStrip\}/, 'the GST tabs are on the page, not inside the card');
});

test('R15: one CA note (the indigo pill) on Books, GST, TDS, CA desk and the Tally screen', () => {
  const pill = src('components/books/CaNote.tsx');
  assert.match(pill, /--sys-indigo-soft/);
  assert.match(pill, /surface\.sysIndigo/, 'indigo ink from the shared badge');
  assert.match(src('components/books/books.module.css'), /\.indicative \{ composes: badge sysIndigo from '\.\.\/\.\.\/styles\/surface\.module\.css';/);
  for (const f of ['pages/GstReports.tsx', 'components/tds/TdsTabs.tsx', 'pages/Practice.tsx', 'components/gateway/GatewayMenu.tsx']) {
    assert.match(src(f), /<CaNote\b/, `${f} draws the CA note pill`);
  }
  assert.doesNotMatch(src('pages/GstReports.tsx'), /<details>\s*<summary>\{helpT\('workingPaper'\)\}/, 'no shield row with a disclosure triangle');
});

test('R4: StatCard tiles with ₹; no meaning colour on "Top-3 customer share"; a zero is not green', () => {
  const gst = src('pages/GstReports.tsx');
  assert.match(gst, /<StatCard key=\{x\.label\}/);
  assert.match(gst, /value: `₹\$\{formatMoney\(t\.taxable\)\}`/);
  const rep = src('pages/Reports.tsx');
  const top3 = rep.slice(rep.indexOf("label={repT('statTop3')}"), rep.indexOf('/>', rep.indexOf("label={repT('statTop3')}")));
  assert.doesNotMatch(top3, /tone=/);
  assert.match(rep, /tone=\{modes\.total \? 'profit' : 'default'\}/);
  const ex = src('components/exports/ExportCenter.tsx');
  assert.equal((ex.match(/<StatCard\b/g) ?? []).length, 4, 'four count tiles');
  assert.equal((code('components/exports/ExportCenter.tsx').match(/controls\.btnPrimary/g) ?? []).length, 0, 'the one main button of the page is the month card\'s');
  assert.equal((code('components/exports/CaMonthCard.tsx').match(/controls\.btnPrimary/g) ?? []).length, 1);
  assert.match(ex, /uxcExpT\('tally'\)/);
});

test('R14: download words, in the filter bar end or More actions', () => {
  for (const f of OWNED) {
    const s = code(f);
    assert.doesNotMatch(s, />\s*(CSV|XLSX|Excel)\s*<\/button>/, `${f}: a bare "CSV" / "XLSX" button`);
    assert.doesNotMatch(s, /\{\w+T\('(exportCsv|exportExcel|xlsx)'\)\}/, `${f}: "Export CSV" / ".xlsx" words (use dlT)`);
  }
  assert.match(src('components/books/dl-words.ts'), /csv: 'Download CSV', excel: 'Download Excel'/);
  assert.match(src('components/books/ledger/shared.tsx'), /data-filter-end/);
  const practice = src('pages/Practice.tsx');
  assert.match(practice, /<HeaderActions more=\{\[/);
  assert.doesNotMatch(practice, /btnPrimary[\s\S]*HeaderActions primary/);
});

test('Settings: the shared TabStrip (five + More, no icons); delete profile in a menu; switches apply at once', () => {
  const s = src('pages/Settings.tsx');
  assert.match(s, /import \{ TabStrip \} from '\.\.\/components\/ui\/TabStrip'/);
  assert.match(s, /<TabStrip side label=\{setT\('sections'\)\} idPrefix="settings" panelId="settings-panel"/);
  assert.doesNotMatch(s, /TAB_ICON|role="tablist"/);
  assert.match(s, /destructive: true, separator: true, onSelect: \(\) => setDeleting\(editing\)/);
  assert.doesNotMatch(s, /className=\{controls\.btnDanger\}[^>]*aria-label=\{setT\('deleteProfile'\)\}/, 'no bare red bin');
  // A setting that applies at once is a Toggle (Tally screen, For your CA).
  assert.match(src('components/gateway/GatewayMenu.tsx'), /<Toggle rowClassName=\{styles\.toggle\}/);
  assert.doesNotMatch(code('components/gateway/GatewayMenu.tsx'), /type="checkbox"/);
  const ex = code('components/exports/ExportCenter.tsx');
  for (const k of ['bom', 'includeDrafts', 'includeInventory']) assert.match(ex, new RegExp(`<Toggle checked=\\{prefs\\.${k}\\}`), k);
});

test('R15 / R13: borderless CA desk cards, equal GST step cards, data-col on report tables', () => {
  assert.match(src('components/practice/practice.module.css'), /\.section \{[^}]*border: var\(--card-edge\)/);
  assert.match(src('components/gst-reports/filing.module.css'), /\.strip \{[^}]*display: grid;[^}]*grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 11rem\), 1fr\)\)/);
  assert.match(src('components/gst-reports/DataTable.tsx'), /data-col=\{colOf\(c\)\}/);
  // Numeric cells keep the shared .numeric / .num class (right-aligned, tabular, one line: what data-col="num" asks
  // for); date cells of the lane's report tables name their column kind.
  for (const f of OWNED.filter((f) => /components\/(books|reports|tds|gst-reports)\//.test(f))) {
    const bare = src(f).match(/<td>\{formatDate\(/g) ?? [];
    assert.equal(bare.length, 0, `${f}: date cells without data-col`);
  }
  assert.match(src('components/gst-reports/desks-r3.module.css'), /\.num \{[^}]*white-space: nowrap/);
  assert.match(src('pages/Practice.tsx'), /<td data-col="date">\{r\.lastVoucher/);
});

test('zero native dialogs (window.confirm / alert / prompt) in the lane\'s files', () => {
  for (const f of OWNED) {
    assert.doesNotMatch(code(f), /\bwindow\.(confirm|alert|prompt)\(|(^|[^.\w])(confirm|alert|prompt)\(/m, `${f} uses a native dialog`);
  }
});

test('Home stays first-paint lean: no new static import in Dashboard.tsx', () => {
  const d = src('pages/Dashboard.tsx');
  assert.doesNotMatch(d, /from '\.\.\/components\/books\//);
  assert.match(d, /const DashboardStart = lazy\(/);
});

test('GST turnover: a Done footer, plain labels first, and the JSON check names an empty turnover', () => {
  const gst = src('pages/GstReports.tsx');
  const modal = gst.slice(gst.indexOf('<Modal open={turnoverOpen}'), gst.indexOf('</Modal>', gst.indexOf('<Modal open={turnoverOpen}')));
  assert.match(modal, /footer=\{<button type="button" className=\{controls\.btnPrimary\}[^\n]*data-turnover-done>\{uxcGstT\('done'\)\}/, 'R11: the dialog has a footer');
  const area = src('i18n/areas/gst.ts');
  assert.match(area, /lastFyTurnover: "Last year's sales \(₹\)"/);
  assert.match(area, /thisFyTurnover: "This year's sales so far \(₹\)"/);
  assert.match(gst, /hasData && !turnover\.gt \? \[\{ id: 'TURNOVER_EMPTY', code: 'TURNOVER_EMPTY', severity: 'warning', message: noTurnoverText \}\]/);
  assert.match(gst, /const noTurnoverText = uxcGstT\('noTurnover'\);/);
  assert.match(gst, /issues: \[\.\.\.issues, \.\.\.psIssues, \.\.\.noGt\]/, 'the warning goes into the download check');
  // Money tiles carry money glyphs, not file glyphs.
  const tiles = gst.slice(gst.indexOf('const tiles = ['), gst.indexOf('];', gst.indexOf('const tiles = [')));
  assert.doesNotMatch(tiles, /icon: (FileJson|FileSpreadsheet)/);
  // The scope text has a visible affordance and no marker in any browser.
  assert.match(gst, /className=\{`lk \$\{local\.caScope\}`\}>\{helpT\('scope'\)\}/);
  assert.match(src('components/gst-reports/gst-reports.module.css'), /\.caMore > summary::marker \{ content: ''; \}/);
});

test('For your CA: a disabled Tally item says why (R9)', () => {
  const ex = code('components/exports/ExportCenter.tsx');
  assert.match(ex, /const why = \(n: number\) => \(noCompany \? uxcExpT\('needName'\) : n === 0 \? booksT\('noVouchersTitle'\) : undefined\);/);
  const menu = ex.slice(ex.indexOf("label: expT('mastersXml')"), ex.indexOf(']}', ex.indexOf("label: expT('mastersXml')")));
  assert.equal((menu.match(/disabled: /g) ?? []).length, 3);
  assert.equal((menu.match(/hint: why\(/g) ?? []).length, 3, 'every disabled item carries its reason');
});

test('R8: the import "no undo copy" ask and deleting a saved view use the in-app confirm with the act named', () => {
  for (const f of ['components/import/ImportWizard.tsx', 'components/import/TallyImport.tsx']) {
    assert.match(src(f), /title: `\$\{vtT\('importAnyway'\)\}\?`, message: vtT\('noUndoCopy'\), confirmLabel: vtT\('importAnyway'\), destructive: true/, f);
  }
  assert.doesNotMatch(src('components/import/ImportWizard.tsx'), /title: 'Import anyway\?'/, 'no hard-coded English');
  const bar = src('components/invoicing-ux/ReportViewsBar.tsx');
  assert.match(bar, /const \{ ask, askNode \} = useAsk\(\);/);
  assert.match(bar, /confirmLabel: act, destructive: true \}\)\) setViews\(deleteView\(v\.id\)\)/, 'deleting a view asks first');
  assert.doesNotMatch(bar, /onClick=\{\(\) => setViews\(deleteView/, 'no delete on one click');
  assert.match(bar, /className=\{cn\(controls\.btnIcon, controls\.btnSm\)\}[^\n]*data-view-delete><Trash2 size=\{14\}/, 'a sized icon button');
});
