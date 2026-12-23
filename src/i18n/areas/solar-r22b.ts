/**
 * R22-B: solar money (job bill, advances, the subsidy and loan tracker, the money pipeline). Shared words stay in
 * `solar-r22a.ts`. `buckets` is comma-separated in the order of `MONEY_BUCKETS`.
 */
import { defineArea } from '../area';

export const soBT = defineArea(
  {
    amount: 'Amount', csv: 'Download CSV',
    contract: 'Contract (₹)', billed: 'Bill {n} saved; {a} adjusted from advances.', method: 'Received by',

    token: 'e-token amount', on: 'on', waiting: 'Waiting for subsidy', late: 'Late',
    loan: 'Loan: the subsidy goes to the loan account ({l}).', mismatch: 'e-token differs from the expected subsidy by {a}.', saved: 'Saved.',

  } as const,
  {
    amount: 'राशि', csv: 'CSV डाउनलोड',
    contract: 'अनुबंध (₹)', billed: 'बिल {n} सहेजा; अग्रिम से {a} समायोजित।', method: 'भुगतान का तरीका',

    token: 'ई-टोकन राशि', on: 'को', waiting: 'सब्सिडी की प्रतीक्षा', late: 'देर',
    loan: 'लोन: सब्सिडी लोन खाते में जाती है ({l})।', mismatch: 'ई-टोकन अपेक्षित सब्सिडी से {a} अलग है।', saved: 'सहेजा।',

  },
);
