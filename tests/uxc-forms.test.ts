/**
 * UX-C lane F (forms, dialogs and confirmations; docs/prd/ux-consistency.md R8, R9, R11, R12): source scans over the
 * editor, the shared form dialogs and the pack desks.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

function walk(rel: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, rel))) {
    const r = `${rel}/${name}`;
    if (statSync(join(root, r)).isDirectory()) out.push(...walk(r));
    else if (/\.tsx?$/.test(name)) out.push(r);
  }
  return out;
}

const DESKS = 'agri,amc,approvals,attachments,audit,branches,brand,construction,custom-fields,demo,extras7u,fuel,hotel,institutions,logistics,loyalty,manpower,marketplace,nonprofit,onboarding,prof,property,pwa,restaurant,retail,share,society,solar,split,transport,travel,works,retail-r9,services-r10,trade'.split(',');
/** docs/prd/ux-consistency.md §4: the P2 sweep's desks inside lane F's folders. */
const OFF_LIMITS = new Set(['src/components/retail-r9/DevicesDesk.tsx', 'src/components/services-r10/WorkshopDesk.tsx', 'src/components/services-r10/ClaimsView.tsx', 'src/components/trade/ClaimsTab.tsx']);
const OWNED = ['src/pages/InvoiceCreator.tsx', ...['creator', 'scan', 'capture', 'modals', 'documents', ...DESKS].flatMap((d) => walk(`src/components/${d}`))].filter((f) => !OFF_LIMITS.has(f));

/** The JSX opening tags `<name …>` of a source (braces and quotes balanced, so `=>` inside a prop does not end it). */
function tags(src: string, name: string): { at: number; text: string }[] {
  const out: { at: number; text: string }[] = [];
  for (const m of src.matchAll(new RegExp(`<${name}\\b`, 'g'))) {
    let depth = 0;
    let q: string | null = null;
    let i = m.index! + 1;
    for (; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === q && src[i - 1] !== '\\') q = null; continue; }
      if (depth === 0 && (c === '"' || c === "'")) { q = c; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      else if (c === '>' && depth === 0) break;
    }
    out.push({ at: m.index!, text: src.slice(m.index!, i + 1) });
  }
  return out;
}

/** The `{…}` expression starting at `at` (an opening brace). */
function braced(src: string, at: number): string {
  let depth = 0;
  for (let i = at; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return src.slice(at, i + 1);
  }
  return src.slice(at);
}

const lineOf = (src: string, at: number) => src.slice(0, at).split('\n').length;

test('the scan covers lane F: the editor, the form dialogs and the pack desks', () => {
  assert.ok(OWNED.length > 300, `${OWNED.length} files`);
  for (const f of ['src/components/modals/ClientFormModal.tsx', 'src/components/modals/PaymentModal.tsx', 'src/components/documents/CancelDialog.tsx', 'src/components/creator/PartiesSection.tsx']) assert.ok(OWNED.includes(f), f);
});

test('R12: in the editor and the shared pickers a placeholder is an example, never the label', () => {
  const bad: string[] = [];
  for (const f of OWNED.filter((x) => /^src\/(components\/(creator|modals)\/|pages\/InvoiceCreator)/.test(x) && x.endsWith('.tsx'))) {
    const src = code(f);
    for (const n of ['input', 'textarea']) {
      for (const t of tags(src, n)) {
        const ph = t.text.match(/\splaceholder=(\{[^}]*\}|"[^"]*")/)?.[1];
        if (!ph) continue;
        const before = src.slice(Math.max(0, t.at - 600), t.at);
        const open = Math.max(before.lastIndexOf('<label'), before.lastIndexOf('<Field'));
        const close = Math.max(before.lastIndexOf('</label>'), before.lastIndexOf('</Field>'));
        const labelled = /\saria-labelledby=|\sid=/.test(t.text) || open > close || /\saria-label=/.test(t.text);
        const aria = t.text.match(/\saria-label=(\{[^}]*\}|"[^"]*")/)?.[1];
        if (!labelled) bad.push(`${f}:${lineOf(src, t.at)} no label`);
        else if (aria && aria === ph && open <= close) bad.push(`${f}:${lineOf(src, t.at)} the placeholder is the label (${ph})`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test('R12: the editor names Customer name, GSTIN and Phone above their fields, "(optional)" instead of a star', () => {
  const p = code('src/components/creator/PartiesSection.tsx');
  assert.match(p, /<Field label=\{t\('parties\.clientName'\)\} error=\{nameError\}>\s*<Typeahead/, 'a visible label above the customer name, the store message under it');
  assert.match(p, /<Field label=\{t\('parties\.clientGstinPh'\)\}>\s*<GstinInput/);
  assert.match(p, /<Field label=\{t\('parties\.phone'\)\} optional>/);
  assert.doesNotMatch(p, /placeholder=\{t\('parties\.(clientNamePh|clientGstinPh|phone|companyPh|billingAddress|city|email|consigneeName|deliveryAddress|pin|consigneeGstinPh)'\)\}/, 'no placeholder doubles as a label');
});

test('R12: no star marks a required field in lane F\'s own strings', () => {
  const bad: string[] = [];
  for (const f of OWNED) {
    const src = code(f);
    // A label with a trailing star ("Reason *"); a bare footnote marker (' *') is not a label.
    for (const m of src.matchAll(/'([^'\n]*[\p{L})]\s\*)'|"([^"\n]*[\p{L})]\s\*)"/gu)) bad.push(`${f}:${lineOf(src, m.index!)} ${m[0]}`);
  }
  assert.deepEqual(bad, []);
  assert.doesNotMatch(code('src/components/documents/DebitNoteModal.tsx'), /salesT\('dn\.reason'\)/, 'the debit note reads "Reason", not "Reason *"');
});

test('R11: every dialog footer in lane F is Cancel first, one primary or destructive act last', () => {
  const ACT = /btnPrimary|btnDestructive|btnDanger|\bprimary\b|\bdanger\b|\bB\.p\b|variant="(primary|danger)"/;
  const bad: string[] = [];
  let n = 0;
  for (const f of OWNED.filter((x) => x.endsWith('.tsx'))) {
    const src = code(f);
    for (const m of src.matchAll(/\bfooter=\{/g)) {
      n++;
      const foot = braced(src, m.index! + 7);
      const btns = ['button', 'Button', 'a', 'Link'].flatMap((t) => tags(foot, t)).sort((a, b) => a.at - b.at).map((t) => t.text);
      if (btns.length < 2) continue; // a Close-only footer
      if (!ACT.test(btns[btns.length - 1])) bad.push(`${f}:${lineOf(src, m.index!)} ends with ${btns[btns.length - 1].slice(0, 80)}`);
      if (ACT.test(btns[0]) && !/btnDanger|quiet/.test(btns[0])) bad.push(`${f}:${lineOf(src, m.index!)} starts with the act`);
    }
  }
  assert.ok(n > 30, `${n} footers scanned`);
  assert.deepEqual(bad, []);
});

test('R9: Save, Cancel document and Create credit note are never disabled for a gap; the gap is named inline', () => {
  const save = code('src/components/creator/SaveSplit.tsx');
  assert.match(save, /data-save-main/);
  for (const d of save.matchAll(/disabled=\{([^}]*)\}/g)) assert.equal(d[1], 'readOnly', 'Save is only disabled on a locked document (its title says why)');
  const ed = code('src/pages/InvoiceCreator.tsx');
  assert.match(ed, /const errorField = /, 'store messages map to their field');
  assert.match(ed, /nameError=\{errors\.find\(\(e\) => errorField\(e\) === 'party'\)\}/, 'the name message shows under the name');
  assert.match(ed, /errorField\(e\) === 'items'\)\.map\(\(e\) => <p key=\{e\} className=\{cn\(controls\.error/, 'item messages show under the lines');
  assert.match(ed, /el\.scrollIntoView\?\.\(\{ block: 'center' \}\)/, 'the first message scrolls into view');
  const cancel = code('src/components/documents/CancelDialog.tsx');
  assert.doesNotMatch(cancel, /disabled=\{disabled\}/);
  assert.match(cancel, /gap === 'reason' && error && <span id="cancel-reason-err" className=\{controls\.error\}>/);
  assert.match(cancel, /salesT\('cn\.cancelTitle', \{ doc: label\.toLowerCase\(\) \}\)/, 'the button names the act: "Cancel tax invoice"');
  assert.doesNotMatch(code('src/components/documents/CreditNoteModal.tsx'), /disabled=\{!rec/);
  assert.doesNotMatch(code('src/components/modals/PaymentModal.tsx'), /disabled=\{balance <= 0 \|\| locked\}/);
});

test('R8: the editor and the document actions ask in-app: no browser alert, the lot override is useAskText', () => {
  const ed = code('src/pages/InvoiceCreator.tsx');
  assert.match(ed, /await askText\(\{ title: t\('editor\.sellAnyway'\), label: uxT\('bkReason'\)/);
  assert.match(ed, /\{askTextNode\}/);
  for (const f of ['src/components/creator/DocumentActions.tsx', 'src/components/documents/OrderFulfilment.tsx']) assert.match(code(f), /<p className=\{controls\.error\} role="alert">/, `${f}: a refused action is inline text`);
  assert.match(code('src/components/documents/CancelDialog.tsx'), /await ask\(\{ title: `\$\{salesT\('cn\.cancelDoc'\)\}\?`, message: err\.message, confirmLabel: salesT\('cn\.cancelDoc'\), destructive: true \}\)/);
});

test('R8: a destructive question in the desks is a danger confirm; a reason is asked with one labelled field', () => {
  let asks = 0;
  let texts = 0;
  for (const f of OWNED) {
    const src = code(f);
    for (const m of src.matchAll(/\bask\(\{/g)) {
      const o = braced(src, m.index! + 4);
      asks++;
      if (/confirmLabel: [^,]*\b(del|delete|remove|undo\w*)\b/i.test(o)) assert.match(o, /destructive: true/, `${f}: ${o.slice(0, 120)}`);
      assert.match(o, /confirmLabel:/, `${f}: the confirm names the act`);
    }
    for (const m of src.matchAll(/\baskText\(\{/g)) {
      const o = braced(src, m.index! + 8);
      texts++;
      assert.match(o, /label: /, `${f}: the field has a label`);
      assert.match(o, /confirmLabel: /, `${f}: the confirm names the act`);
      assert.doesNotMatch(o, /confirmLabel: (trT|iT|W)\('cancel'\)/, `${f}: a confirm never reads just "Cancel" beside Cancel`);
    }
  }
  assert.ok(asks >= 20 && texts >= 10, `${asks} asks, ${texts} typed answers`);
});

test('R12: a desk setting that saves on change is a Toggle, not a checkbox', () => {
  for (const [f, n] of [['src/components/extras7u/PharmaPanel.tsx', 4], ['src/components/retail-r9/RetailChecks.tsx', 1], ['src/components/society/FundsView.tsx', 1], ['src/components/agri/ShareRegisterView.tsx', 1], ['src/components/services-r10/ClinicDesk.tsx', 1]] as const) {
    assert.equal(code(f).match(/<Toggle\b/g)?.length ?? 0, n, f);
  }
});

test('Modal (lane F hooks): a field-less dialog starts on its first safe body button; Shift+Tab from the title wraps', () => {
  const m = code('src/components/ui/Modal.tsx');
  const order = ["'[data-autofocus], [autofocus]'", "'input:not([disabled])", "'button:not([disabled])'", "'h2[tabindex]'"].map((s) => m.indexOf(s));
  assert.ok(order.every((i) => i > 0) && order.every((i, k) => k === 0 || i > order[k - 1]), 'autofocus, field, safe body button, then title');
  assert.match(m, /body\?\.querySelectorAll<HTMLElement>\('button:not\(\[disabled\]\)'\) \?\? \[\]\)\.find\(\(el\) => isShown\(el\) && !isDestructive\(el\)\)/);
  assert.match(m, /const top = document\.activeElement === first \|\| \(document\.activeElement instanceof HTMLElement && !items\.includes\(document\.activeElement\)/);
  assert.match(m, /if \(event\.shiftKey && top\) \{\s*event\.preventDefault\(\);\s*last\.focus\(\);/);
  assert.match(code('src/components/ui/Modal.module.css'), /\.foot > :global\(\.danger\.quiet\) \{ order: 1; \}/, 'a quiet destructive act trails too');
});
