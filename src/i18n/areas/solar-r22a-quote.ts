/**
 * R22-A3 / A4: the quote calculator and the editor's "Solar contract" panel. Shared words (subsidy, kWp, job …) stay in
 * `solar-r22a.ts`. `basisList` is comma-separated in the order inclusive, exclusive.
 */
import { defineArea } from '../area';

export const soQT = defineArea(
  {
    price: 'Contract price (₹)', basis: 'Price is', basisList: 'Including GST,Excluding GST', kit: 'System kit', noKit: 'No kit (type the kWp)', jobOpt: 'Job', noJob: 'No job',
    gross: 'Contract value (before GST)', goods: 'Deemed goods {p} % at {r} %', service: 'Deemed installation {p} % at {r} %', gst: 'GST', withTax: 'Price with GST', cfa: 'Subsidy estimate', net: 'Your net cost after subsidy',
    make: 'Make quotation', made: 'Quotation {n} saved.', needJob: 'Pick a job: the quotation goes to its customer.', ask: 'No deemed split on this date: type the two lines yourself.',
    rScheme: 'No subsidy: the job is not under PM Surya Ghar.', rOff: 'No subsidy: off-grid systems get none.', rDcr: 'No subsidy: a panel is not DCR.', rSeg: 'No subsidy: only homes and RWA / housing societies.', rDate: 'No subsidy on this date (outside the scheme rows).', rUsed: 'No subsidy: the 3 kW of this connection is already used.',
    panel: 'Solar contract (supply with installation)', lede: 'Splits the contract into two lines: the kit at the goods share and installation at the service share. Other lines join the contract unless marked "Separate supply"; pure-agent lines never join.',
    withInstall: 'Supplied with installation (70:30 split)', standalone: 'Without installation each line takes its own slab: panels 8541 at 5 %, inverter 8504 at 18 %, structure 7308 at 18 %, installation 9954 at 18 %.',
    amount: 'Contract amount (₹)', apply: 'Split into two lines', separate: 'Separate supply', reason: 'Reason', joins: '{n} lines join the contract.', applied: 'Split: goods {g}, installation {s}.', current: 'On this bill: contract {g}, rule of {d}.',
    tagLede: 'The kit\'s parts: tick the panels and type their rating (Wp) to read the kWp from the kit.', wp: 'Wp', dcr: 'DCR', isModule: 'Panel',
  } as const,
  {
    price: 'अनुबंध मूल्य (₹)', basis: 'मूल्य', basisList: 'GST सहित,GST रहित', kit: 'सिस्टम किट', noKit: 'कोई किट नहीं (kWp लिखें)', jobOpt: 'जॉब', noJob: 'कोई जॉब नहीं',
    gross: 'अनुबंध मूल्य (GST से पहले)', goods: 'मानित माल {p} % पर {r} %', service: 'मानित इंस्टॉलेशन {p} % पर {r} %', gst: 'GST', withTax: 'GST सहित मूल्य', cfa: 'सब्सिडी अनुमान', net: 'सब्सिडी के बाद आपकी लागत',
    make: 'कोटेशन बनाएँ', made: 'कोटेशन {n} सहेजा गया।', needJob: 'जॉब चुनें: कोटेशन उसके ग्राहक को जाएगा।', ask: 'इस तारीख पर मानित बँटवारा नहीं: दोनों लाइनें खुद लिखें।',
    rScheme: 'सब्सिडी नहीं: जॉब पीएम सूर्य घर में नहीं है।', rOff: 'सब्सिडी नहीं: ऑफ़-ग्रिड पर नहीं मिलती।', rDcr: 'सब्सिडी नहीं: कोई पैनल DCR नहीं है।', rSeg: 'सब्सिडी नहीं: केवल घर और RWA / हाउसिंग सोसाइटी।', rDate: 'इस तारीख पर सब्सिडी नहीं (योजना की पंक्तियों से बाहर)।', rUsed: 'सब्सिडी नहीं: इस कनेक्शन के 3 kW पहले ही लिए जा चुके।',
    panel: 'सोलर अनुबंध (इंस्टॉलेशन सहित आपूर्ति)', lede: 'अनुबंध को दो लाइनों में बाँटता है: माल के हिस्से पर किट और सेवा के हिस्से पर इंस्टॉलेशन। बाकी लाइनें अनुबंध में जुड़ती हैं जब तक "अलग आपूर्ति" न हों; प्योर-एजेंट लाइनें कभी नहीं जुड़तीं।',
    withInstall: 'इंस्टॉलेशन सहित आपूर्ति (70:30 बँटवारा)', standalone: 'इंस्टॉलेशन के बिना हर लाइन अपनी दर पर: पैनल 8541 पर 5 %, इन्वर्टर 8504 पर 18 %, स्ट्रक्चर 7308 पर 18 %, इंस्टॉलेशन 9954 पर 18 %।',
    amount: 'अनुबंध राशि (₹)', apply: 'दो लाइनों में बाँटें', separate: 'अलग आपूर्ति', reason: 'कारण', joins: '{n} लाइनें अनुबंध में जुड़ती हैं।', applied: 'बँटवारा: माल {g}, इंस्टॉलेशन {s}।', current: 'इस बिल पर: अनुबंध {g}, {d} का नियम।',
    tagLede: 'किट के हिस्से: पैनलों पर टिक करें और उनकी रेटिंग (Wp) लिखें, ताकि kWp किट से पढ़ा जाए।', wp: 'Wp', dcr: 'DCR', isModule: 'पैनल',
  },
);
