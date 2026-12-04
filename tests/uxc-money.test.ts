/**
 * UX-C lane C (money lists: Purchases & expenses, To collect, Cheques, Loans, Bank): source scans that keep the
 * screens on the consistency rules of docs/prd/ux-consistency.md (R1 head, R5 filter bar, R7 row actions,
 * R8 in-app questions, R4 tiles).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
/** Source without comments, so a note about the old native dialog does not count. */
const code = (rel: string) => read(rel).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const PAGES = ['Expenses', 'Receivables', 'Cheques', 'Loans', 'Reconcile'].map((p) => `src/pages/${p}.tsx`);
const DIRS = ['receivables', 'collections', 'advances', 'cheques', 'bank', 'interest', 'purchases'].map((d) => `src/components/${d}`);
/** Off-limits for every lane (P2 sweep): stock receipt notes. */
const NOT_OURS = new Set(['src/components/purchases/GrnModal.tsx', 'src/components/purchases/ReturnsTab.tsx']);

function walk(rel: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, rel))) {
    const r = `${rel}/${name}`;
    if (statSync(join(root, r)).isDirectory()) out.push(...walk(r));
    else if (/\.tsx?$/.test(name) && !NOT_OURS.has(r)) out.push(r);
  }
  return out;
}
const OWNED = [...PAGES, ...DIRS.flatMap(walk)];

test('UX-C R8: no native confirm / alert / prompt in the money lists', () => {
  const hits = OWNED.filter((f) => /\bwindow\.(confirm|alert|prompt)\s*\(|(^|[^.\w])(confirm|alert|prompt)\s*\(\s*[`'"]/m.test(code(f)));
  assert.deepEqual(hits, [], `native dialogs left in: ${hits.join(', ')}`);
  assert.ok(OWNED.length > 40, 'the scan found the owned files');
});

test('UX-C R1: the five money pages draw their head actions with HeaderActions', () => {
  for (const f of PAGES) assert.match(code(f), /<HeaderActions\b/, `${f} renders HeaderActions`);
});

test('UX-C R5: Purchases and Cheques have one filter bar, search first, Purchases status as the .seg', () => {
  for (const f of ['src/pages/Expenses.tsx', 'src/pages/Cheques.tsx']) {
    const src = code(f);
    assert.match(src, /data-filter-bar/, `${f} marks its filter bar`);
    const bar = src.slice(src.indexOf('data-filter-bar'));
    assert.ok(bar.indexOf('type="search"') >= 0 && bar.indexOf('type="search"') < bar.indexOf('controls.segment'), `${f}: search leads the bar`);
  }
  const exp = code('src/pages/Expenses.tsx');
  assert.match(exp, /\['ALL', \.\.\.PURCHASE_STATUSES\]/, 'Purchases status is the .seg');
  assert.match(exp, /data-filter-dates/, 'the From / To dates are one pair');
  // Cheques: no label above the search (the glass and an aria-label instead).
  const chq = code('src/pages/Cheques.tsx');
  assert.doesNotMatch(chq, /chqT\('search'\)\}<\/span>/, 'no visible label above the cheque search');
  assert.match(chq, /<Search size=/, 'the cheque search has the glass');
});

test('UX-C R1: one ink button in the Cheques head; Issue cheque and the download live in More actions', () => {
  const chq = code('src/pages/Cheques.tsx');
  const head = chq.slice(chq.indexOf('<HeaderActions'), chq.indexOf(']}', chq.indexOf('more={[')));
  assert.equal(head.match(/btnPrimary/g)?.length, 1);
  assert.match(head, /chqT\('issue'\)/);
  assert.match(head, /dlT\('csv'\)/, 'the download is named as the act (Download CSV)');
});

test('UX-C R7: no bare delete bin in the money lists; Delete sits in a row menu', () => {
  const files = ['src/pages/Cheques.tsx', 'src/pages/Loans.tsx', 'src/components/purchases/PurchasesTable.tsx', 'src/components/advances/AdvancesTab.tsx', 'src/components/bank/BankAccountsCard.tsx'];
  for (const f of files) {
    const src = code(f);
    assert.doesNotMatch(src, /<Trash2\b/, `${f}: no bin icon in a row`);
    assert.match(src, /<RowActions\b/, `${f}: rows use RowActions`);
    assert.match(src, /destructive: true, separator: true/, `${f}: Delete is the last, red menu item`);
  }
});

test('UX-C R10: Loans empty state is "No loans yet" with the action inside; Bank has one Add account', () => {
  const loans = code('src/pages/Loans.tsx');
  assert.match(read('src/i18n/areas/loans.ts'), /emptyTitle: 'No loans yet',\n\s+emptyText: 'Add a term/, 'title and sentence are two keys');
  assert.match(loans, /title=\{loansT\('emptyTitle'\)\} text=\{loansT\('emptyText'\)\}/);
  assert.doesNotMatch(loans, /loanUxT|emptyText\(\)/, 'no split of one sentence at run time');
  // The delete toast says what was done, not the button word.
  assert.match(loans, /deleteLoan\(loan\.id\), loansT\('deleted'\)/);
  assert.match(loans, /<EmptyActions help="loans"/);
  const rec = code('src/pages/Reconcile.tsx');
  assert.doesNotMatch(rec, /reconAccount/, 'the empty state no longer repeats "Add bank account"');
  assert.match(rec, /action=\{<EmptyActions help="reconcile" data-recon-empty \/>\}/, 'the shared empty actions (Learn more)');
  assert.doesNotMatch(read('src/i18n/areas/discover-r6.ts'), /reconAccount/, 'the unused string is gone');
  assert.match(code('src/components/advances/AdvancesTab.tsx'), /styles\.open : ''\}`\} data-col="num">\{money\(b\.open\)\}/, 'the open cell is a number column');
});

test('UX-C R4 / R13: no red on a zero, ₹ on the ageing buckets, one decimal on percentages', () => {
  const chq = code('src/pages/Cheques.tsx');
  assert.doesNotMatch(chq, /tone="loss"\s+value=\{inr\(summary\.issuedOpen/, 'Issued, not cleared is not red at zero');
  assert.match(chq, /summary\.issuedOpen\.amount > 0 \? 'loss'/);
  const rcv = code('src/pages/Receivables.tsx');
  assert.match(rcv, /report\.totals\.overdue > 0\.004 \? 'loss'/, 'Overdue is not red at zero');
  assert.doesNotMatch(rcv, /`\$\{(r\.)?efficiency\}%`/, 'efficiency goes through pct1');
  const charts = code('src/components/receivables/Charts.tsx');
  assert.match(charts, /legendValue\}>\{formatCurrency\(buckets\[b\]/, 'bucket amounts carry ₹');
});

test('UX-C R14: one download word: the money lists use dlT("csv"), no area keeps its own exportCsv', () => {
  for (const f of ['src/pages/Expenses.tsx', 'src/pages/Receivables.tsx', 'src/components/receivables/TdsTab.tsx', 'src/components/bank/BrsView.tsx', 'src/pages/Cheques.tsx']) {
    assert.match(code(f), /dlT\('csv'\)/, f);
    assert.doesNotMatch(code(f), /T\('exportCsv'\)/, f);
  }
  for (const a of ['purchases', 'receivables', 'bank']) assert.doesNotMatch(read(`src/i18n/areas/${a}.ts`), /exportCsv:/, a);
  // Strings live in areas: the cheque note and the Purchases status "All" (not the kind's word).
  assert.match(code('src/pages/Cheques.tsx'), /chqT\('linkGone'\)/);
  assert.doesNotMatch(code('src/pages/Cheques.tsx'), />Linked payment/);
  assert.doesNotMatch(code('src/pages/Expenses.tsx'), /kindAll/);
  assert.match(code('src/pages/Expenses.tsx'), /confirmLabel: purT\('deleteAnyway'\)/, 'the stock-warning delete names the act');
});

test('UX-C: the settlement offer has no native default', () => {
  const src = code('src/components/collections/settle-actions.ts');
  assert.match(src, /export async function askCancelSettlement/);
  assert.doesNotMatch(src, /window\./);
});
