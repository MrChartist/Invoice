/**
 * UX-C lane F, app-wide (docs/prd/ux-consistency.md R8): every question, warning and typed answer is the in-app
 * dialog (`useAsk` / `useAskText` in src/components/ui/ConfirmDialog.tsx, toast or inline text), never the browser's
 * own `confirm`, `alert` or `prompt`. The allow-list names each file left with a reason; an exact-file entry must
 * still hold a native dialog, so a fixed file leaves the list.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
/** Source without comments, so a note about the old native dialog does not count. */
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');
/** ...and without the text of plain string literals ("Expiry alert (days)" is a word, not a call). */
const noStrings = (s: string) => s.replace(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"/g, "''");

function walk(rel: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, rel))) {
    const r = `${rel}/${name}`;
    if (statSync(join(root, r)).isDirectory()) out.push(...walk(r));
    else if (/\.tsx?$/.test(name) && !/\.d\.ts$/.test(name)) out.push(r);
  }
  return out;
}

const NAMES = ['confirm', 'alert', 'prompt'] as const;

/** The native dialogs a file calls: `window.confirm(…)` and friends, or a bare `confirm(…)` the file does not bind itself. */
function nativeDialogs(src: string): string[] {
  const c = noStrings(code(src));
  const hits = [...c.matchAll(/\b(?:window|globalThis|self)\s*\.\s*(confirm|alert|prompt)\s*\(/g)].map((m) => `window.${m[1]}`);
  for (const n of NAMES) {
    // A parameter, variable or function of that name (settle-actions' `confirm` callback) is the file's own.
    const bound = new RegExp(`(?:const|let|var|function)\\s+${n}\\b|[({,]\\s*${n}\\s*[?:=,)]`).test(c);
    if (bound) continue;
    // `prompt(): Promise<void>` in an interface is a declaration, not a call.
    for (const m of c.matchAll(new RegExp(`(^|[^.\\w$])${n}\\s*\\((?!\\s*\\)\\s*:)`, 'gm'))) {
      if (!/function\s*$/.test(c.slice(Math.max(0, (m.index ?? 0) - 12), (m.index ?? 0) + m[1].length))) hits.push(n);
    }
  }
  return hits;
}

/** Files allowed to keep a native dialog, each with its reason. A trailing `/` is a folder (prefix). */
const ALLOWED: Record<string, string> = {
  // No React at that point: the boot fallback page and the storage layer's last-chance reload question.
  'src/boot-unavailable.ts': 'no React at that point',
  'src/lib/storage.ts': 'no React at that point',
  // docs/prd/ux-consistency.md §4: the off-limits desks, fixed by the P2 sweep.
  'src/components/trade/ClaimsTab.tsx': 'P2 sweep',
  'src/components/retail-r9/DevicesDesk.tsx': 'P2 sweep',
  'src/components/services-r10/WorkshopDesk.tsx': 'P2 sweep',
  // Lane B's files (selling lists): its own sweep lands with its merge; the entries go when it does.
  'src/pages/Transactions.tsx': 'lane B, merging separately',
  'src/pages/Clients.tsx': 'lane B, merging separately',
  'src/pages/Recurring.tsx': 'lane B, merging separately',
  'src/components/clients/': 'lane B, merging separately',
  'src/components/khata/': 'lane B, merging separately',
  'src/components/recurring/': 'lane B, merging separately',
  'src/components/invoicing-ux/': 'lane B, merging separately',
};
/** Lane B's folder entries do not cover the shared saved-views bar (lane E's). */
const NOT_LANE_B = new Set(['src/components/invoicing-ux/ReportViewsBar.tsx']);

const allowed = (f: string) =>
  !NOT_LANE_B.has(f) && Object.keys(ALLOWED).some((k) => (k.endsWith('/') ? f.startsWith(k) : f === k));

test('the scanner: native calls count, method calls, own callbacks, declarations, words and comments do not', () => {
  assert.deepEqual(nativeDialogs("if (!window.confirm('Delete?')) return;"), ['window.confirm']);
  assert.deepEqual(nativeDialogs('const why = window.prompt(t("reason"));'), ['window.prompt']);
  assert.deepEqual(nativeDialogs("onClick={() => { alert('x'); }}"), ['alert']);
  assert.deepEqual(nativeDialogs('globalThis.alert(msg);'), ['window.alert']);
  assert.deepEqual(nativeDialogs('await ask({ title }); dialog.confirm(); x.prompt();'), []);
  assert.deepEqual(nativeDialogs('export async function f(id: string, confirm: (t: string) => boolean) { if (!(await confirm(id))) return; }'), []);
  assert.deepEqual(nativeDialogs('interface E { prompt(): Promise<void>; }'), []);
  assert.deepEqual(nativeDialogs("const k = { expiryAlert: 'Expiry alert (days)', note: \"confirm (TR13)\" };"), []);
  assert.deepEqual(nativeDialogs('// was: window.confirm(text)\n/* window.alert(x) */ const a = 1;'), []);
});

test('UX-C R8: no native confirm / alert / prompt anywhere in src outside the allow-list', () => {
  const files = walk('src');
  assert.ok(files.length > 1000, 'the scan walked all of src');
  const hits = files.filter((f) => !allowed(f)).map((f) => [f, nativeDialogs(read(f))] as const).filter(([, h]) => h.length);
  assert.deepEqual(hits.map(([f, h]) => `${f}: ${h.join(', ')}`), [], 'use useAsk / useAskText, a toast or inline text');
});

test('the allow-list stays tight: every exact-file entry still holds a native dialog and has a reason', () => {
  for (const [f, why] of Object.entries(ALLOWED)) {
    assert.match(why, /^(no React at that point|P2 sweep|lane B, merging separately)$/, `${f}: reason`);
    if (f.endsWith('/') || why === 'lane B, merging separately') continue;
    assert.ok(nativeDialogs(read(f)).length > 0, `${f} has no native dialog left: remove it from the allow-list`);
  }
});

test('settle-actions: the receipt-removal question comes from the caller, with no native default', () => {
  const src = code(read('src/components/collections/settle-actions.ts'));
  assert.doesNotMatch(src, /\bwindow\s*\./, 'no window.* in the settlement actions');
  assert.match(src, /export async function askCancelSettlement\(invoiceId: string, confirm: \(text: string\) => boolean \| Promise<boolean>\)/, 'the confirm callback is required');
  assert.doesNotMatch(src, /confirm\s*(?::[^,)]*)?=\s*/, 'no default for the confirm callback');
});

test('useAsk / useAskText are the one in-app question: no second prompt dialog is built', () => {
  const ui = read('src/components/ui/ConfirmDialog.tsx');
  assert.match(ui, /export function useAsk\(\)/);
  assert.match(ui, /export function useAskText\(\)/);
  // Every converted prompt uses the shared hook, never its own one-field Modal named like it.
  const own = walk('src').filter((f) => f !== 'src/components/ui/ConfirmDialog.tsx' && /function use(Ask|AskText|Prompt|TextPrompt)\b/.test(read(f)));
  assert.deepEqual(own, [], 'a second prompt hook');
});
