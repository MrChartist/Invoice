/**
 * The ledger loaders (R22-P): everything the ledger needs, read from storage, and the built ledger. Re-exported by
 * `./index`; lazy readers that need only these import this file, so their `import()` does not pin every ledger export.
 */

import type { Client } from '../../types/invoice';
import { loadBooksData, toIsoDate, type BooksData } from '../books';
import { loadChallans } from '../tds-payables';
import { loadOpeningBills } from '../opening-bills';
import { getTable } from '../storage';
import type { CreditLinkRow } from '../amount-due';
import { loadUserAccounts } from './accounts';
import { loadAssets } from './assets';
import { loadBooksBegin, loadOpenings } from './openings';
import { buildLedger, type Ledger, type LedgerInput } from './postings';
import type { OpeningsInput } from './postings-openings';
import { loadVouchers } from './vouchers';
import { loadPayrollPayments, loadRuns } from '../payroll/records';
import { loadBranches } from '../branch';

/** Everything the ledger needs, read from storage (fail-soft: empty tables give an empty ledger). */
export function loadLedgerInput(books: BooksData = loadBooksData(), today: string = toIsoDate(new Date())): LedgerInput & OpeningsInput {
  return {
    ...books,
    userAccounts: loadUserAccounts(),
    manual: loadVouchers(),
    assets: loadAssets(),
    today,
    challans: loadChallans(),
    // WP-1 openings
    ledgerOpenings: loadOpenings(),
    openingBills: loadOpeningBills(),
    booksBegin: loadBooksBegin(today),
    clients: getTable<Client>('clients'),
    payrollRuns: loadRuns(),
    payrollPayments: loadPayrollPayments(),
    branches: loadBranches(), // WP-9: lets the reports narrow to a branch (`branch-books.ts`)
    links: getTable<CreditLinkRow>('doc_links'), // Loop 10: credit notes lower the cash due before the customer's TDS is booked
  };
}

export function loadLedger(): Ledger {
  return buildLedger(loadLedgerInput());
}

