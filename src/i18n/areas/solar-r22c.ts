/**
 * R22-C: solar installation record, handover pack and the 5-year CMC. Shared words (panel, inverter, DISCOM, CMC …) stay
 * in `solar-r22a.ts`. `checks` follows `SO_CHECKS`, `warr` the order panel product, panel performance, inverter.
 */
import { defineArea } from '../area';

export const soCT = defineArea(
  {
    pick: 'Pick a job', instOn: 'Installed on', item: 'Stock item', serials: 'Serials (one per line)', imp: 'Import (CSV / text)', lots: 'DCR certificates',
    cert: 'Certificate no.', qty: 'Panels', add: 'Add', checks: 'Earthing,Lightning arrester,ACDB,DCDB,Geo-tagged photos (attach to the job bill)',
    warr: 'Panel warranty (years),Performance (years),Inverter warranty (years)', pack: 'Handover pack', saved: 'Installation saved.',
    eDup: 'Typed twice: {s}.', eCount: '{n} panel serials for {c} panels on the job.', hCount: '{n} of {c} panel serials recorded.', hStock: 'Not in stock: {s}.',
    hDcr: 'No subsidy: a panel is not DCR (5(m)).', hLots: 'DCR certificates cover {n} of {c} panels.', hAlmm: 'List-II cells needed for CFA installations commissioned from 1 Jun 2026: {m}.',
    hChecks: 'Checklist open: {l}.', none: 'No CMC yet: a job gets one when its commissioning date is saved.', make: 'Create CMC', made: 'CMC {s} to {e} saved.',
    next: 'Next visit', open: 'Open complaints', visit: 'Log visit', complaint: 'Log complaint', fixed: 'Resolved', ends: 'Ends', swap: 'Warranty swap', old: 'Old serial', new: 'New serial',
    swapped: 'Swapped at no value (stock out and in; verify with your CA).', terms: 'Free repairs and maintenance for {y} years from commissioning ({s} to {e}); OEM warranties pass to you.',
    renew: 'After the free CMC a renewal is a paid AMC at {r} % GST.', prov: 'CMC provision (₹ per kWp, blank = off)', post: 'Post releases due', posted: '{n} journals posted.',
    provNote: 'Optional: Dr CMC expense, Cr Provision for CMC at the job bill, released evenly each year. Your CA decides (SO15).', installer: 'Installer', on: 'Commissioned on',
  } as const,
  {
    pick: 'जॉब चुनें', instOn: 'इंस्टॉल तारीख', item: 'स्टॉक आइटम', serials: 'सीरियल (हर लाइन में एक)', imp: 'आयात (CSV / टेक्स्ट)', lots: 'DCR प्रमाणपत्र',
    cert: 'प्रमाणपत्र सं.', qty: 'पैनल', add: 'जोड़ें', checks: 'अर्थिंग,लाइटनिंग अरेस्टर,ACDB,DCDB,जियो-टैग फ़ोटो (जॉब बिल पर लगाएँ)',
    warr: 'पैनल वारंटी (वर्ष),परफ़ॉर्मेंस (वर्ष),इन्वर्टर वारंटी (वर्ष)', pack: 'हैंडओवर पैक', saved: 'इंस्टॉलेशन सहेजा।',
    eDup: 'दो बार लिखा: {s}।', eCount: 'जॉब पर {c} पैनल के लिए {n} सीरियल।', hCount: '{c} में से {n} पैनल सीरियल दर्ज।', hStock: 'स्टॉक में नहीं: {s}।',
    hDcr: 'सब्सिडी नहीं: कोई पैनल DCR नहीं (5(m))।', hLots: 'DCR प्रमाणपत्र {c} में से {n} पैनल के।', hAlmm: '1 जून 2026 से कमीशन CFA इंस्टॉलेशन में List-II सेल चाहिए: {m}।',
    hChecks: 'चेकलिस्ट बाकी: {l}।', none: 'अभी कोई CMC नहीं: कमीशनिंग तारीख सहेजने पर जॉब को CMC मिलता है।', make: 'CMC बनाएँ', made: 'CMC {s} से {e} सहेजा।',
    next: 'अगली विज़िट', open: 'खुली शिकायतें', visit: 'विज़िट दर्ज', complaint: 'शिकायत दर्ज', fixed: 'ठीक हुई', ends: 'समाप्ति', swap: 'वारंटी बदली', old: 'पुराना सीरियल', new: 'नया सीरियल',
    swapped: 'बिना मूल्य बदला (स्टॉक बाहर और अंदर; अपने CA से जाँचें)।', terms: 'कमीशनिंग से {y} वर्ष मुफ़्त मरम्मत और रखरखाव ({s} से {e}); OEM वारंटी आपको।',
    renew: 'मुफ़्त CMC के बाद नवीनीकरण {r} % GST पर सशुल्क AMC है।', prov: 'CMC प्रावधान (₹ प्रति kWp, खाली = बंद)', post: 'देय रिलीज़ पोस्ट करें', posted: '{n} जर्नल पोस्ट।',
    provNote: 'वैकल्पिक: जॉब बिल पर Dr CMC खर्च, Cr CMC प्रावधान, हर वर्ष बराबर रिलीज़। निर्णय आपके CA का (SO15)।', installer: 'इंस्टॉलर', on: 'कमीशनिंग तारीख',
  },
);

/** Item `id` of the comma-separated list `key`, in the order of `ids`. */
export const soCList = (key: 'checks' | 'warr', ids: readonly string[], id: string): string => soCT(key).split(',')[ids.indexOf(id)] ?? id;
