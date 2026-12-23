/**
 * R22-C: solar installation record, handover pack and the 5-year CMC. Shared words (panel, inverter, DISCOM, CMC …) stay
 * in `solar-r22a.ts`. `checks` follows `SO_CHECKS`, `warr` the order panel product, panel performance, inverter.
 */
import { defineArea } from '../area';

export const soCT = defineArea(
  {
    instOn: 'Installed on', item: 'Stock item', serials: 'Serials (one per line)', lots: 'DCR certificates',
    cert: 'Certificate no.', qty: 'Panels', checks: 'Earthing,Lightning arrester,ACDB,DCDB,Geo-tagged photos (attach to the job bill)',
    pack: 'Handover pack', saved: 'Installation saved.',
    eDup: 'Typed twice: {s}.', eCount: '{n} panel serials for {c} panels on the job.', hCount: '{n} of {c} panel serials recorded.', hStock: 'Not in stock: {s}.',
    hDcr: 'No subsidy: a panel is not DCR (5(m)).', hLots: 'DCR certificates cover {n} of {c} panels.', hAlmm: 'List-II cells needed for CFA installations commissioned from 1 Jun 2026: {m}.',
    hChecks: 'Checklist open: {l}.', made: 'CMC {s} to {e} saved.',
    visit: 'Log visit', complaint: 'Log complaint', fixed: 'Resolved', swap: 'Warranty swap', old: 'Old serial', new: 'New serial',
    warr: 'Panel warranty (years),Performance (years),Inverter warranty (years)', terms: 'Free repairs and maintenance for {y} years from commissioning ({s} to {e}); OEM warranties pass to you.', swapped: 'Swapped at no value (stock out and in; verify with your CA).',
    renew: 'After the free CMC a renewal is a paid AMC at {r} % GST.', prov: 'CMC provision (₹ per kWp, blank = off)', posted: '{n} journals posted.',
    provNote: 'Optional: Dr CMC expense, Cr Provision for CMC at the job bill, released evenly each year. Your CA decides (SO15).', installer: 'Installer', on: 'Commissioned on',
  } as const,
  {
    instOn: 'इंस्टॉल तारीख', item: 'स्टॉक आइटम', serials: 'सीरियल (हर लाइन में एक)', lots: 'DCR प्रमाणपत्र',
    cert: 'प्रमाणपत्र सं.', qty: 'पैनल', checks: 'अर्थिंग,लाइटनिंग अरेस्टर,ACDB,DCDB,जियो-टैग फ़ोटो (जॉब बिल पर लगाएँ)',
    pack: 'हैंडओवर पैक', saved: 'इंस्टॉलेशन सहेजा।',
    eDup: 'दो बार लिखा: {s}।', eCount: 'जॉब पर {c} पैनल के लिए {n} सीरियल।', hCount: '{c} में से {n} पैनल सीरियल दर्ज।', hStock: 'स्टॉक में नहीं: {s}।',
    hDcr: 'सब्सिडी नहीं: कोई पैनल DCR नहीं (5(m))।', hLots: 'DCR प्रमाणपत्र {c} में से {n} पैनल के।', hAlmm: '1 जून 2026 से कमीशन CFA इंस्टॉलेशन में List-II सेल चाहिए: {m}।',
    hChecks: 'चेकलिस्ट बाकी: {l}।', made: 'CMC {s} से {e} सहेजा।',
    visit: 'विज़िट दर्ज', complaint: 'शिकायत दर्ज', fixed: 'ठीक हुई', swap: 'वारंटी बदली', old: 'पुराना सीरियल', new: 'नया सीरियल',
    warr: 'पैनल वारंटी (वर्ष),परफ़ॉर्मेंस (वर्ष),इन्वर्टर वारंटी (वर्ष)', terms: 'कमीशनिंग से {y} वर्ष मुफ़्त मरम्मत और रखरखाव ({s} से {e}); OEM वारंटी आपको।', swapped: 'बिना मूल्य बदला (स्टॉक बाहर और अंदर; अपने CA से जाँचें)।',
    renew: 'मुफ़्त CMC के बाद नवीनीकरण {r} % GST पर सशुल्क AMC है।', prov: 'CMC प्रावधान (₹ प्रति kWp, खाली = बंद)', posted: '{n} जर्नल पोस्ट।',
    provNote: 'वैकल्पिक: जॉब बिल पर Dr CMC खर्च, Cr CMC प्रावधान, हर वर्ष बराबर रिलीज़। निर्णय आपके CA का (SO15)।', installer: 'इंस्टॉलर', on: 'कमीशनिंग तारीख',
  },
);

/** Item `id` of the comma-separated list `key`, in the order of `ids`. */
export const soCList = (key: 'checks', ids: readonly string[], id: string): string => soCT(key).split(',')[ids.indexOf(id)] ?? id;
