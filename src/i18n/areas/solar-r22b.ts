/**
 * R22-B: solar money (job bill, advances, the subsidy and loan tracker, the money pipeline). Shared words stay in
 * `solar-r22a.ts`. `buckets` is comma-separated in the order of `MONEY_BUCKETS`.
 */
import { defineArea } from '../area';

export const soBT = defineArea(
  {
    buckets: 'Booked,Installed, not billed,Billed, not paid,Waiting for subsidy,Inspection pending,Net meter pending', amount: 'Amount', csv: 'Download CSV',
    contract: 'Contract (₹)', bill: 'Bill job', billed: 'Bill {n} saved; {a} adjusted from advances.', advance: 'Receive advance', method: 'Received by', advSaved: 'Advance {n} saved: GST {t} on the service share {s}.',
    advNote: 'GST on a solar advance is on the installation share only ({p} % at {r} %); the goods share carries none.', dueNow: 'Due now (milestones)', reached: 'Reached: {m}',
    expectedBy: 'Subsidy expected by', token: 'e-token amount', credited: 'Subsidy credited', on: 'on', waiting: 'Waiting for subsidy', overdue: 'Overdue', late: 'Late',
    collect: 'Collect {a}: subsidy credited on {d}.', loan: 'Loan: the subsidy goes to the loan account ({l}).', mismatch: 'e-token differs from the expected subsidy by {a}.', saved: 'Saved.',
    none: 'No jobs with a subsidy yet.', advances: 'Advances',
  } as const,
  {
    buckets: 'बुक,इंस्टॉल पर बिल नहीं,बिल पर भुगतान नहीं,सब्सिडी की प्रतीक्षा,निरीक्षण बाकी,नेट मीटर बाकी', amount: 'राशि', csv: 'CSV डाउनलोड',
    contract: 'अनुबंध (₹)', bill: 'जॉब का बिल', billed: 'बिल {n} सहेजा; अग्रिम से {a} समायोजित।', advance: 'अग्रिम प्राप्त करें', method: 'भुगतान का तरीका', advSaved: 'अग्रिम {n} सहेजा: सेवा हिस्से {s} पर GST {t}।',
    advNote: 'सोलर अग्रिम पर GST केवल इंस्टॉलेशन हिस्से पर ({p} % पर {r} %); माल के हिस्से पर नहीं।', dueNow: 'अभी देय (माइलस्टोन)', reached: 'पूरे: {m}',
    expectedBy: 'सब्सिडी अपेक्षित तारीख', token: 'ई-टोकन राशि', credited: 'सब्सिडी जमा', on: 'को', waiting: 'सब्सिडी की प्रतीक्षा', overdue: 'अतिदेय', late: 'देर',
    collect: '{a} वसूलें: सब्सिडी {d} को जमा हुई।', loan: 'लोन: सब्सिडी लोन खाते में जाती है ({l})।', mismatch: 'ई-टोकन अपेक्षित सब्सिडी से {a} अलग है।', saved: 'सहेजा।',
    none: 'अभी सब्सिडी वाली कोई जॉब नहीं।', advances: 'अग्रिम',
  },
);
