/**
 * R22-A: solar core strings (Solar desk, jobs, quote, the 70:30 split). Words used by more than one package (solar plant,
 * panel / module, inverter, kWp, subsidy, DISCOM, net meter, installation, commissioning, job, stage, CMC) live here once;
 * B–D import them and add their own. Lists (`segments`, `schemes`, `grids`, `statuses`, `stages`) are comma-separated,
 * in the order of their ids. Installers' own words in Hindi: सोलर प्लांट, पैनल, इन्वर्टर, सब्सिडी, नेट मीटर, डिस्कॉम.
 */
import { defineArea } from '../area';

export const soT = defineArea(
  {
    // desk and views
    jobs: 'Jobs', quote: 'Quote', money: 'Money', subsidy: 'Subsidy', install: 'Installation', cmc: 'CMC', kusum: 'KUSUM pumps', statutory: 'Statutory',
    wp: 'Subsidy and GST figures are estimates and working papers: verify with your CA.',
    // shared words
    plant: 'Solar plant', module: 'Panel (module)', inverter: 'Inverter', kwp: 'kWp', discom: 'DISCOM', netMeter: 'Net meter', job: 'Job', stage: 'Stage',
    // job fields
    newJob: 'New job', open: 'Open', save: 'Save', cancel: 'Cancel', del: 'Delete', back: 'Back', all: 'All', total: 'Total', none: 'No solar jobs yet. Add the first one with "New job".',
    date: 'Booking date', client: 'Customer', address: 'Site address', state: 'Site State', consumerNo: 'Consumer no.', sanctioned: 'Sanctioned load (kW)', portalNo: 'Portal application no.',
    segment: 'Segment', scheme: 'Scheme', households: 'Houses served (RWA)', special: 'Special-category State', dcKwp: 'DC capacity (kWp)', modCount: 'Panels (count)', modWp: 'Panel rating (Wp)',
    invKw: 'Inverter (kW)', batt: 'Battery (kWh)', grid: 'Grid connection', nonDcr: 'A panel is not DCR (domestic content)', prior: 'Subsidy capacity already taken here (kWp)', dupReason: 'Why a second system on this connection',
    status: 'Status', stages: 'Stage dates', cfaExp: 'Subsidy expected', cfaTo: 'Subsidy goes to', cfaToList: 'Customer\'s bank account,Loan account', lender: 'Lender', loanAmt: 'Loan amount', notes: 'Notes',
    month: 'Month', billed: 'Billed', paid: 'Received', due: 'Due', stuck: 'Stuck: {stage} waiting {d} days', pipeline: 'Pipeline',
    segments: 'Home,RWA / housing society,C&I,Solar pump,Other', schemes: 'PM Surya Ghar,State scheme,PM-KUSUM,No subsidy',
    grids: 'Net metering,Gross metering,Net billing,Behind the meter,Off-grid', statuses: 'Lead,Won,Installed,Commissioned,Closed,Cancelled',
    stageList: 'Survey,Feasibility,Agreement,Material at site,Installed,Portal upload,DISCOM inspection,Net meter,Commissioned,Subsidy e-token,Subsidy credited',
    // errors and hints
    eClient: 'Pick the customer.', eSite: 'Type the site address and its State.', eDiscom: 'Type the DISCOM and the consumer no.', eKwp: 'Type the DC capacity in kWp (more than 0, three decimals at most).',
    eDup: 'Another live job has DISCOM {d}, consumer no. {c} (job of {date}). Type why a second system is allowed here.', ePortal: 'Another live job has portal application no. {n}.',
    eNoJob: 'Job not found.', eBilled: 'This job has a live document; cancel it first.', saved: 'Job saved.', deleted: 'Job deleted (in the recycle bin).',
    hOrder: '{b} is dated before {a}: check the stage dates.', hInverter: 'Subsidy is on the panels\' DC capacity, not the inverter.', hDelAsk: 'Delete this job?',
  } as const,
  {
    jobs: 'जॉब', quote: 'कोटेशन', money: 'पैसा', subsidy: 'सब्सिडी', install: 'इंस्टॉलेशन', cmc: 'CMC', kusum: 'KUSUM पंप', statutory: 'वैधानिक',
    wp: 'सब्सिडी और GST के आँकड़े अनुमान और कार्य-पत्र हैं: अपने CA से जाँच लें।',
    plant: 'सोलर प्लांट', module: 'पैनल (मॉड्यूल)', inverter: 'इन्वर्टर', kwp: 'kWp', discom: 'डिस्कॉम', netMeter: 'नेट मीटर', job: 'जॉब', stage: 'चरण',
    newJob: 'नई जॉब', open: 'खोलें', save: 'सहेजें', cancel: 'रद्द करें', del: 'हटाएँ', back: 'वापस', all: 'सभी', total: 'कुल', none: 'अभी कोई सोलर जॉब नहीं। "नई जॉब" से पहली जोड़ें।',
    date: 'बुकिंग तारीख', client: 'ग्राहक', address: 'साइट का पता', state: 'साइट का राज्य', consumerNo: 'उपभोक्ता सं.', sanctioned: 'स्वीकृत लोड (kW)', portalNo: 'पोर्टल आवेदन सं.',
    segment: 'वर्ग', scheme: 'योजना', households: 'घरों की संख्या (RWA)', special: 'विशेष श्रेणी राज्य', dcKwp: 'DC क्षमता (kWp)', modCount: 'पैनल (संख्या)', modWp: 'पैनल रेटिंग (Wp)',
    invKw: 'इन्वर्टर (kW)', batt: 'बैटरी (kWh)', grid: 'ग्रिड कनेक्शन', nonDcr: 'कोई पैनल DCR (घरेलू) नहीं है', prior: 'यहाँ पहले ली गई सब्सिडी क्षमता (kWp)', dupReason: 'इस कनेक्शन पर दूसरा सिस्टम क्यों',
    status: 'स्थिति', stages: 'चरणों की तारीखें', cfaExp: 'अपेक्षित सब्सिडी', cfaTo: 'सब्सिडी किसे', cfaToList: 'ग्राहक का बैंक खाता,लोन खाता', lender: 'ऋणदाता', loanAmt: 'लोन राशि', notes: 'टिप्पणी',
    month: 'महीना', billed: 'बिल किया', paid: 'प्राप्त', due: 'बकाया', stuck: 'अटका: {stage} {d} दिन से', pipeline: 'पाइपलाइन',
    segments: 'घर,RWA / हाउसिंग सोसाइटी,C&I,सोलर पंप,अन्य', schemes: 'पीएम सूर्य घर,राज्य योजना,PM-KUSUM,कोई सब्सिडी नहीं',
    grids: 'नेट मीटरिंग,ग्रॉस मीटरिंग,नेट बिलिंग,मीटर के पीछे,ऑफ़-ग्रिड', statuses: 'लीड,मिली,इंस्टॉल,कमीशन,बंद,रद्द',
    stageList: 'सर्वे,व्यवहार्यता,अनुबंध,साइट पर सामान,इंस्टॉल,पोर्टल अपलोड,डिस्कॉम निरीक्षण,नेट मीटर,कमीशनिंग,सब्सिडी ई-टोकन,सब्सिडी जमा',
    eClient: 'ग्राहक चुनें।', eSite: 'साइट का पता और राज्य लिखें।', eDiscom: 'डिस्कॉम और उपभोक्ता सं. लिखें।', eKwp: 'DC क्षमता kWp में लिखें (0 से अधिक, अधिकतम तीन दशमलव)।',
    eDup: 'एक और चालू जॉब में डिस्कॉम {d}, उपभोक्ता सं. {c} है ({date} की जॉब)। लिखें कि यहाँ दूसरा सिस्टम क्यों।', ePortal: 'एक और चालू जॉब में पोर्टल आवेदन सं. {n} है।',
    eNoJob: 'जॉब नहीं मिली।', eBilled: 'इस जॉब का एक दस्तावेज़ चालू है; पहले उसे रद्द करें।', saved: 'जॉब सहेजी गई।', deleted: 'जॉब हटाई गई (रीसायकल बिन में)।',
    hOrder: '{b} की तारीख {a} से पहले है: चरणों की तारीखें जाँचें।', hInverter: 'सब्सिडी पैनलों की DC क्षमता पर है, इन्वर्टर पर नहीं।', hDelAsk: 'यह जॉब हटाएँ?',
  },
);

/** Item `id` of a comma-separated list `key`, in the order of `ids` (the R19 `lgList` shape). */
export function soList<K extends 'segments' | 'schemes' | 'grids' | 'statuses' | 'stageList' | 'cfaToList'>(key: K, ids: readonly string[], id: string): string {
  const i = ids.indexOf(id);
  return i < 0 ? id : (soT(key).split(',')[i] ?? id);
}
