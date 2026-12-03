/** UX-L1: the shell's Ctrl+K quick actions (lazy `components/layout/shell-actions.ts`, loaded with the palette; was `palette.*` in en.ts). */
import { defineArea } from '../area';

export const actT = defineArea(
  {
    newInvoice: 'New invoice',
    newQuotation: 'New quotation',
    newSalesOrder: 'New sales order',
    salesOrders: 'Open sales orders',
    purchaseOrders: 'Purchase orders',
    addClient: 'Add customer',
    addExpense: 'Add expense or purchase bill',
    recordPayment: 'Record a payment',
    gst: 'Open GST reports',
    brs: 'Bank reconciliation statement',
    topCustomers: 'Top customers report',
    settings: 'Go to Settings',
    backup: 'Download backup',
    language: 'Switch language: English / हिन्दी',
  } as const,
  {
    newInvoice: 'नया इनवॉइस',
    newQuotation: 'नया कोटेशन',
    newSalesOrder: 'नया बिक्री ऑर्डर',
    salesOrders: 'खुले बिक्री ऑर्डर',
    purchaseOrders: 'खरीद ऑर्डर',
    addClient: 'ग्राहक जोड़ें',
    addExpense: 'खर्च या खरीद बिल जोड़ें',
    recordPayment: 'भुगतान दर्ज करें',
    gst: 'GST रिपोर्ट खोलें',
    brs: 'बैंक मिलान विवरण (BRS)',
    topCustomers: 'शीर्ष ग्राहक रिपोर्ट',
    settings: 'सेटिंग्स पर जाएँ',
    backup: 'बैकअप डाउनलोड करें',
    language: 'भाषा बदलें: English / हिन्दी',
  },
);
