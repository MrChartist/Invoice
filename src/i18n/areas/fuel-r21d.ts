/** R21-D: credit slips, Rule 42 for pumps (OMC account cut at the D cap) and the LPG view (D4, `lpT`) (shared pump words live in `fuel-r21a.ts`). */
import { defineArea } from '../area';

export const dT = defineArea(
  {
    r42: 'Pump duties left out of E and F: ₹{d} (excise + VAT on {l} L; {m} L without a typed build-up). Verify with your CA.', r42off: 'Pump duties left in E and F.', r42x: 'Fuel sales ₹{f} differ from GSTR-3B 3.1(e) non-GST ₹{g}.', leaveIn: 'Leave duties in (pumps)',
    day: 'Date', slipNo: 'Slip no.', customer: 'Customer', vehicle: 'Vehicle no.', driver: 'Driver', amount: 'Amount (₹)', addSlip: 'Add slip', through: 'Bill slips up to', bill: 'Bill slips', billed: '{n} bills issued.', unbilled: 'Slips not billed yet: {n}', noSlips: 'No slips waiting for a bill.', nSlips: 'Slips: {n}', limits: 'Vehicles and limits', saveNext: 'Save slip', done: 'Done', perMonth: '{v} a month', noLimit: 'No limit',
    limitL: 'Limit L / month', limitA: 'Limit ₹ / month', addVehicle: 'Add vehicle',
  } as const,
  {
    r42: 'E और F से पंप शुल्क हटाए: ₹{d} ({l} L पर उत्पाद शुल्क + VAT; {m} L बिना दर-विवरण)। अपने CA से जाँच कराएँ।', r42off: 'पंप शुल्क E और F में रखे गए।', r42x: 'ईंधन बिक्री ₹{f} GSTR-3B 3.1(e) गैर-GST ₹{g} से अलग है।', leaveIn: 'शुल्क शामिल रखें (पंप)',
    day: 'तारीख़', slipNo: 'पर्ची नं.', customer: 'ग्राहक', vehicle: 'गाड़ी नं.', driver: 'ड्राइवर', amount: 'राशि (₹)', addSlip: 'पर्ची जोड़ें', through: 'इस तारीख़ तक की पर्चियाँ', bill: 'पर्चियों का बिल बनाएँ', billed: '{n} बिल बने।', unbilled: 'बिना बिल पर्चियाँ: {n}', noSlips: 'बिल के लिए कोई पर्ची बाकी नहीं।', nSlips: 'पर्चियाँ: {n}', limits: 'गाड़ियाँ और सीमा', saveNext: 'पर्ची सहेजें', done: 'हो गया', perMonth: '{v} प्रति माह', noLimit: 'कोई सीमा नहीं',
    limitL: 'सीमा L / माह', limitA: 'सीमा ₹ / माह', addVehicle: 'गाड़ी जोड़ें',
  },
);

/** D4: the LPG distributor's view (Delete / Saved live in `fuel-r21a.ts`; Save / Cancel in the shell catalogue). */
export const lpT = defineArea(
  {
    emptyT: 'Count your cylinders once', emptyP: 'Type what is in the godown now. After that, stock follows every plant load and delivery.', first: 'Enter cylinders in hand',
    date: 'Date', kg: '{s} kg', sizes: 'Sizes you sell',
    f: 'Filled', e: 'Empty', d: 'Defective', inStock: '{n} filled in stock',
    out: 'Send out for delivery', load: 'Plant load', count: 'Count stock', bad: 'Mark defective',
    staff: '{n} out with staff', due: '{n} empties to come', match: 'Count matches', miss: '{k}: {n} missing', more: '{k}: {n} extra', money: '{g} handed in of {d}', none: 'Not counted yet', neg: 'More went out than you had. Check the plant load or the count.',
    how: 'See the working', 'p.open': 'opening', 'p.plant': 'from plant', 'p.out': 'sent out', 'p.back': 'brought back', 'p.bad': 'defective', 'p.coll': 'collected', 'p.sent': 'to plant', 'p.found': 'found',
    trips: 'Deliveries', noTrips: 'Nobody sent out on this day.', who: 'Delivery person', settle: 'Settle', edit: 'Edit', outNow: 'Out now', took: '{n} taken', other: 'Other entries', opening: 'Opening stock',
    'l.f': 'Filled received', 'l.e': 'Empties sent', 'l.d': 'Defective sent', ref: 'Challan no.',
    'q.out': 'Filled taken', 'q.back': 'Filled returned', 'q.e': 'Empties collected', 'q.fresh': 'New connections', 'q.price': 'Price each (₹)',
    cash: 'Cash', upi: 'UPI / online', credit: 'On credit', sold: '{n} sold', bring: 'To hand in: {a}', short: '{a} short', extra: '{a} extra', ok: 'Settled',
    note: 'This checks cylinders and refill money only. Make the GST bills at the counter.', counter: 'Open the counter',
    eDate: 'Check the date.', eNum: 'Type whole numbers.', eSome: 'Type at least one cylinder.', eWho: 'Type the name of the delivery person.', eBack: 'More filled came back than went out.', eNew: 'New connections are more than the cylinders sold.', ePrice: 'Type the price of the {s} kg cylinder.', eMoney: 'Check the money typed.',
  } as const,
  {
    emptyT: 'एक बार सिलेंडर गिनें', emptyP: 'गोदाम में अभी जो है वह लिखें। फिर स्टॉक हर प्लांट लोड और डिलीवरी से चलेगा।', first: 'मौजूद सिलेंडर लिखें',
    date: 'तारीख़', kg: '{s} kg', sizes: 'आप कौन से साइज़ बेचते हैं',
    f: 'भरे', e: 'खाली', d: 'ख़राब', inStock: 'स्टॉक में {n} भरे',
    out: 'डिलीवरी पर भेजें', load: 'प्लांट लोड', count: 'स्टॉक गिनें', bad: 'ख़राब लिखें',
    staff: '{n} स्टाफ़ के पास', due: '{n} खाली आने बाकी', match: 'गिनती सही', miss: '{k}: {n} कम', more: '{k}: {n} ज़्यादा', money: '{d} में से {g} जमा', none: 'अभी गिनती नहीं', neg: 'स्टॉक से ज़्यादा गए। प्लांट लोड या गिनती जाँचें।',
    how: 'हिसाब देखें', 'p.open': 'शुरू', 'p.plant': 'प्लांट से', 'p.out': 'भेजे', 'p.back': 'वापस', 'p.bad': 'ख़राब', 'p.coll': 'मिले', 'p.sent': 'प्लांट को', 'p.found': 'मिले',
    trips: 'डिलीवरी', noTrips: 'इस दिन कोई नहीं गया।', who: 'डिलीवरी वाला', settle: 'हिसाब करें', edit: 'बदलें', outNow: 'बाहर है', took: '{n} ले गया', other: 'बाकी एंट्री', opening: 'शुरुआती स्टॉक',
    'l.f': 'भरे मिले', 'l.e': 'खाली भेजे', 'l.d': 'ख़राब भेजे', ref: 'चालान नं.',
    'q.out': 'भरे ले गया', 'q.back': 'भरे वापस', 'q.e': 'खाली मिले', 'q.fresh': 'नए कनेक्शन', 'q.price': 'दर (₹)',
    cash: 'नकद', upi: 'UPI / ऑनलाइन', credit: 'उधार', sold: '{n} बिके', bring: 'जमा करने हैं: {a}', short: '{a} कम', extra: '{a} ज़्यादा', ok: 'हिसाब पूरा',
    note: 'यहाँ सिर्फ़ सिलेंडर और रिफ़िल का पैसा जाँचें। GST बिल काउंटर पर बनाएँ।', counter: 'काउंटर खोलें',
    eDate: 'तारीख़ जाँचें।', eNum: 'पूरी संख्या लिखें।', eSome: 'कम से कम एक सिलेंडर लिखें।', eWho: 'डिलीवरी वाले का नाम लिखें।', eBack: 'गए से ज़्यादा भरे वापस हैं।', eNew: 'नए कनेक्शन बिके सिलेंडर से ज़्यादा हैं।', ePrice: '{s} kg सिलेंडर की दर लिखें।', eMoney: 'पैसे की रकम जाँचें।',
  },
);
