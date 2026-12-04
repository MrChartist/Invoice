/** R22-A1: the solar picker's strings (setup wizard card and Settings → Features; kept out of the `f-solar` chunk). */
import { defineArea } from '../area';

export const soPickT = defineArea(
  {
    card: 'Solar installer, EPC contractor or solar-pump seller', cardHint: 'Rooftop jobs, 70:30 bills, subsidy tracker, CMC.',
    title: 'Solar profile', custom: 'Custom', pumps: 'We also supply PM-KUSUM solar pumps',
    'kind.rooftop': 'Rooftop installer (homes, RWAs)', 'kind.epc': 'C&I / ground-mount EPC', 'kind.pumps': 'Solar-pump seller (KUSUM)', 'kind.multi': 'Rooftop and EPC',
  } as const,
  {
    card: 'सोलर इंस्टॉलर, EPC ठेकेदार या सोलर पंप विक्रेता', cardHint: 'रूफ़टॉप जॉब, 70:30 बिल, सब्सिडी ट्रैकर, CMC।',
    title: 'सोलर प्रोफ़ाइल', custom: 'कस्टम', pumps: 'हम PM-KUSUM सोलर पंप भी देते हैं',
    'kind.rooftop': 'रूफ़टॉप इंस्टॉलर (घर, RWA)', 'kind.epc': 'C&I / ग्राउंड-माउंट EPC', 'kind.pumps': 'सोलर पंप विक्रेता (KUSUM)', 'kind.multi': 'रूफ़टॉप और EPC',
  },
);
