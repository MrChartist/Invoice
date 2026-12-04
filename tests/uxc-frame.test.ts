/**
 * UX-C lane A (frame and primitives, docs/prd/ux-consistency.md): what every page inherits. Source guards on the
 * shared CSS and the ui primitives (findings 1, 2, 15 and rules R2, R4, R5, R11, R13, R15).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const src = (rel: string) => readFileSync(new URL(`../src/${rel}`, import.meta.url), 'utf8');
const noComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
/** The body of the first `@media` block whose query contains `query`. */
function mediaBlock(css: string, query: string): string {
  const at = css.indexOf(query);
  assert.ok(at >= 0, `media ${query}`);
  const open = css.indexOf('{', at);
  let depth = 0;
  for (let i = open; i < css.length; i++) {
    if (css[i] === '{') depth++;
    else if (css[i] === '}' && --depth === 0) return css.slice(open + 1, i);
  }
  throw new Error('unclosed block');
}

test('R2: phone header actions wrap, never scroll sideways or clip; the primary takes the free width', () => {
  const css = noComments(src('styles/page.module.css'));
  const phone = mediaBlock(css, '@media (width < 37.5em)');
  assert.match(phone, /\.actions\s*\{/);
  assert.doesNotMatch(phone, /overflow-x/, 'no sideways-scrolling actions row');
  assert.doesNotMatch(phone, /flex-wrap:\s*nowrap/);
  assert.doesNotMatch(phone, /flex-shrink:\s*0/, 'buttons may shrink instead of being cut off-screen');
  assert.match(phone, /\.actions > :global\(\.primary\)\s*\{[^}]*flex:\s*1 1 8rem;[^}]*min-width:\s*0;[^}]*text-overflow:\s*ellipsis/);
  assert.match(css, /\.actions\s*\{[^}]*flex-wrap:\s*wrap/);
});

test('R4: the KPI grid is 2 columns from a 300px container, the figure scales down to 17px, a lone last tile spans', () => {
  const css = noComments(src('styles/surface.module.css'));
  const grid = /\.statGrid\s*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  assert.match(grid, /max\(\(18\.75rem - var\(--stat-gap\)\) \/ 2,/, '2-column floor: two tiles + gap fit 300px');
  assert.doesNotMatch(grid, /10\.75rem/, 'the old 172px floor kept phones at one column');
  assert.match(css, /\.statValue\s*\{[^}]*font-size:\s*clamp\(1\.0625rem,\s*\d+(\.\d+)?cqi,\s*1\.75rem\)/);
  assert.match(css, /\.statGrid > :nth-child\(odd\):last-child\s*\{\s*grid-column:\s*1 \/ -1;/);
  // 13 characters of tabular figures at 17px (about 0.55em each) fit a 150px tile's 118px of content.
  assert.ok(13 * 0.55 * 17 <= 150 - 2 * 16 + 4);
});

test('R5 / R13: the filter bar and the four column kinds are styled; payroll data-col values are never touched', () => {
  const css = noComments(src('styles/surface.module.css'));
  assert.match(css, /\[data-filter-bar\]\s*\{[^}]*display:\s*flex;[^}]*flex-wrap:\s*wrap/);
  assert.match(css, /\[data-filter-bar\] > :has\(input\[type='search'\]\)\s*\{[^}]*flex:\s*1 1/);
  assert.match(css, /\[data-filter-dates\]\s*\{[^}]*display:\s*flex/);
  assert.doesNotMatch(/\[data-filter-dates\]\s*\{([^}]*)\}/.exec(css)?.[1] ?? '', /flex-wrap:\s*wrap/, 'the date pair never splits');
  assert.match(css, /\[data-filter-end\]\s*\{[^}]*margin-inline-start:\s*auto/);
  assert.match(mediaBlock(css, '(max-width: 37.4375em)'), /\[data-filter-bar\] > :has\(input\[type='search'\]\)\s*\{[^}]*flex-basis:\s*100%/);
  assert.match(css, /:is\(\[data-col='date'\], \[data-col='id'\]\)\s*\{\s*white-space:\s*nowrap/);
  assert.match(css, /\.numeric,\s*\[data-col='num'\]\s*\{[^}]*text-align:\s*right;[^}]*tabular-nums/);
  assert.match(css, /\[data-col='name'\]\s*\{[^}]*white-space:\s*nowrap;[^}]*text-overflow:\s*ellipsis/);
  // Payroll grids use data-col with other values for keyboard moves: only the four kinds are selected anywhere.
  for (const f of ['styles/surface.module.css', 'styles/page.module.css', 'index.css', 'styles/ios.css']) {
    for (const m of noComments(src(f)).matchAll(/\[data-col(=['"]?(\w+)['"]?)?\]/g)) {
      assert.ok(m[2] && ['date', 'id', 'num', 'name'].includes(m[2]), `${f}: ${m[0]}`);
    }
  }
});

test('R11: one dialog footer layout and a safe first focus', () => {
  const css = noComments(src('components/ui/Modal.module.css'));
  assert.match(css, /\.foot\s*\{[^}]*justify-content:\s*flex-end/);
  assert.match(css, /\.foot > :is\(:global\(\.primary\), :global\(\.danger\):not\(:global\(\.quiet\)\)\)\s*\{\s*order:\s*1;/, 'primary / destructive trailing');
  assert.match(mediaBlock(css, '(max-width: 37.4375em)'), /\.foot > \*\s*\{\s*flex:\s*1;/, 'phone footer: a full-width bar');
  const tsx = src('components/ui/Modal.tsx');
  assert.match(tsx, /size\?: 'sm' \| 'md' \| 'lg' \| 'xl';/, 'four sizes only');
  assert.match(tsx, /const isDestructive = \(el: Element\) => el\.matches\('\.danger, \.sell, \[data-destructive\]'\);/);
  assert.match(tsx, /\.find\(\(el\) => isShown\(el\) && !isDestructive\(el\)\)/, 'an autofocus on a destructive button is ignored');
  assert.match(tsx, /querySelector<HTMLElement>\('h2\[tabindex\]'\)/, 'no field: the title takes the focus');
  assert.match(tsx, /<h2 className=\{styles\.title\} id=\{titleId\} tabIndex=\{-1\}>/);
  assert.doesNotMatch(tsx, /body\?\.querySelectorAll<HTMLElement>\(FOCUSABLE\)/, 'a body button is no longer the first focus');
  assert.match(tsx, /restoreFocusTo\.current = lastOutsideFocus/, 'focus returns to the opener');
  assert.match(src('components/ui/ConfirmDialog.tsx'), /data-autofocus=\{requireText \? undefined : true\}/, 'a confirm starts on Cancel');
});

test('menus and RowActions: arrows, Home / End, Escape back to the trigger; the trigger opens with arrows', () => {
  const tsx = src('components/ui/Menu.tsx');
  assert.match(tsx, /function moveFocus\(/);
  assert.match(tsx, /\{ ArrowDown: i \+ 1, ArrowUp: i < 0 \? -1 : i - 1, Home: 0, End: -1 \}/);
  assert.match(tsx, /closeRef\.current\(e\.key === 'Escape'\)/, 'Escape refocuses the trigger, Tab does not');
  assert.match(tsx, /if \(refocus\) triggerRef\.current\?\.focus/);
  assert.match(tsx, /e\.key !== 'ArrowDown' && e\.key !== 'ArrowUp'/, 'menu button pattern on the trigger');
  assert.match(tsx, /className=\{styles\.sheetList\} onKeyDown=\{\(e\) => moveFocus\(e\.currentTarget, e\)\}/, 'phone action sheet moves too');
  assert.match(tsx, /data-autofocus=\{sheet && i === firstAt \? true : undefined\}/, 'the action sheet starts on an item');
  assert.match(src('components/ui/HeaderActions.tsx'), /export function RowActions\([\s\S]*?<Menu label=\{label\} triggerLabel=\{label\}/);
});

test('primitives: useAsk and RowActions exported; StatusBadge sentence case with a dot; Toggle as one row', () => {
  assert.match(src('components/ui/ConfirmDialog.tsx'), /export function useAsk\(/);
  assert.match(src('components/ui/HeaderActions.tsx'), /export function RowActions\(/);
  const badge = src('components/ui/StatusBadge.tsx');
  assert.match(badge, /text\.charAt\(0\)\.toUpperCase\(\) \+ text\.slice\(1\)/);
  assert.match(badge, /\?\? styles\.badgeDraft/, 'an unknown tone still gets the gray dot');
  assert.match(badge, /label\?: string/);
  const toggle = src('components/ui/Toggle.tsx');
  assert.match(toggle, /aria-describedby=\{described\}/);
  assert.match(toggle, /<span className=\{styles\.hint\} id=\{hintId\}>/);
});

test('no native dialog in src/components/ui', () => {
  const dir = new URL('../src/components/ui/', import.meta.url);
  const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 10);
  for (const f of files) {
    assert.doesNotMatch(readFileSync(new URL(f, dir), 'utf8'), /\b(?:window\.)?(?:confirm|alert|prompt)\(/, f);
  }
});

test('dead frame rules stay gone (they paid for the rules above)', () => {
  assert.doesNotMatch(src('styles/page.module.css'), /^\.(measure|pinned|nowrap)\b/m);
  assert.doesNotMatch(src('styles/surface.module.css'), /^\.(ident|cardBodyFlush)\b/m);
  assert.doesNotMatch(src('styles/controls.module.css'), /\.money(Wrap|Symbol|Input)\b/);
});

test('useAskText lives beside useAsk: labelled by useId, empty answer shown inline, help line and optional flag', () => {
  const s = src('components/ui/ConfirmDialog.tsx');
  assert.match(s, /export function useAskText\(/);
  assert.match(s, /const id = useId\(\);/);
  assert.doesNotMatch(s, /"ask-text"/, 'no fixed id');
  assert.match(s, /if \(v \|\| req\?\.optional\) return close\(v\);\s*setEmpty\(true\);/, 'an empty required value says why instead of doing nothing');
  assert.match(s, /\{empty && <span id=\{`\$\{id\}-err`\} className=\{controls\.error\} role="alert">\{askT\('empty'\)\}<\/span>\}/);
  assert.match(s, /\{req\.help && <span id=\{`\$\{id\}-help`\} className=\{controls\.hint\}>/);
  assert.match(s, /optional\?: boolean;/);
  assert.throws(() => readFileSync(new URL('../src/components/masters/useAskText.tsx', import.meta.url)), 'one copy only');
});

test('RowActions keep the trigger slot so rows line up; Page has a tiles slot between head and tabs', () => {
  const h = src('components/ui/HeaderActions.tsx');
  assert.match(h, /justifyContent: 'flex-end'/);
  assert.match(h, /<span aria-hidden="true" data-row-slot style=\{\{ flex: 'none', width: '2\.25rem' \}\} \/>/);
  assert.match(src('components/ui/Page.tsx'), /\{tiles\}\s*\{tabs\}/);
});
