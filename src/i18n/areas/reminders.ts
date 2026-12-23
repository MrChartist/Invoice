/**
 * Payment reminders panel (Dashboard, first paint — keep this file small) and the reminder tone
 * names shared with the reminder dialog. The messages sent to clients are not here: they have
 * their own English / Hinglish variants in src/lib/reminders.ts.
 */
import { defineArea } from '../area';

export const remindT = defineArea(
  {
    aria: 'Payment reminders',
    title: 'Payments to chase',
    none: 'Nothing to chase today. Every invoice is paid, snoozed or not yet due.',
    client: 'Customer',
    clientLower: 'customer',
    priorityTitle: 'Priority {score}/100: {reasons}',
    high: 'High priority',
    medium: 'Medium priority',
    low: 'Low priority',
    dueInOne: 'Due in 1 day',
    dueInMany: 'Due in {n} days',
    dueToday: 'Due today',
    lateOne: '1 day overdue',
    lateMany: '{n} days overdue',
    reminded: 'Reminded {n}x, last {date}',

    upcoming: 'Upcoming',
    due: 'Due',
    overdue: 'Overdue',
    remind: 'Remind',
    remindAria: 'Remind {client} about {number}',
    more: '+{n} more invoices need a nudge.',
    'stage.upcoming': 'Upcoming (friendly)',
    'stage.due_today': 'Due today',
    'stage.overdue_polite': 'Overdue 1–7 days (polite)',
    'stage.overdue_firm': 'Overdue 8–30 days (firm)',
    'stage.overdue_final': 'Overdue 30+ days (final notice)',
    'stage.thank_you': 'Thank you (paid)',
  } as const,
  {
    aria: 'भुगतान रिमाइंडर',
    title: 'वसूली के लिए भुगतान',
    none: 'आज वसूली के लिए कुछ नहीं। हर इनवॉइस का भुगतान हो चुका है, स्नूज़ है या अभी देय नहीं।',
    client: 'ग्राहक',
    clientLower: 'ग्राहक',
    priorityTitle: 'प्राथमिकता {score}/100: {reasons}',
    high: 'ऊँची प्राथमिकता',
    medium: 'मध्यम प्राथमिकता',
    low: 'कम प्राथमिकता',
    dueInOne: '1 दिन में देय',
    dueInMany: '{n} दिन में देय',
    dueToday: 'आज देय',
    lateOne: '1 दिन से समय सीमा पार',
    lateMany: '{n} दिन से समय सीमा पार',
    reminded: '{n} बार याद दिलाया, आख़िरी {date}',

    upcoming: 'आने वाला',
    due: 'देय',
    overdue: 'समय सीमा पार',
    remind: 'याद दिलाएँ',
    remindAria: '{client} को {number} की याद दिलाएँ',
    more: '+{n} और इनवॉइस पर याद दिलाना बाकी है।',
    'stage.upcoming': 'आने वाला (दोस्ताना)',
    'stage.due_today': 'आज देय',
    'stage.overdue_polite': '1–7 दिन से बकाया (विनम्र)',
    'stage.overdue_firm': '8–30 दिन से बकाया (सख़्त)',
    'stage.overdue_final': '30+ दिन से बकाया (अंतिम सूचना)',
    'stage.thank_you': 'धन्यवाद (भुगतान प्राप्त)',
  },
);
