/** R6-A2 help topics: Settings and its sections (lazy). UX-L4: eight sections; `fields` / `activity` open inside Advanced. */
import { rel, t, type HelpTopic } from './types';

export const TOPICS: readonly HelpTopic[] = [
  t('settings', 'Settings', 'सेटिंग्स', 'Your business, invoice defaults, items, what you use, display, backups, users and advanced options. On a phone, tap a part to open it.', 'Once at start, then when something changes.', {
    related: rel(['My business', '/settings?tab=business'], ['Backup & companies', '/settings?tab=data']),
  }),
  t('settings:business', 'My business', 'मेरा कारोबार', 'Business profiles: name, GSTIN, address, bank and UPI, logo and signature. Saved invoices keep their own copy.', 'At start, and when your details change.', {
    steps: ['Fill name, GSTIN and state.', 'Add UPI or bank details so invoices carry a pay link / QR.'],
  }),
  t('settings:defaults', 'Invoice defaults', 'इनवॉइस डिफ़ॉल्ट', 'Numbering, due days, terms and notes for new documents; lock books, interest, payment terms and reminders.', 'Once, then rarely.'),
  t('settings:items', 'Items & prices', 'आइटम और दाम', 'The item catalogue: name, HSN / SAC, rate and GST rate used in the editor.', 'Before billing, or when prices change.'),
  t('settings:features', 'What I use', 'मेरी सुविधाएँ', 'Your business type, and every module, industry pack and advanced option, who needs it, whether it is on, and the switch or the screen where it is set.', 'When a screen seems missing, or to turn on something your business needs.', {
    steps: ['Search for a feature, or scroll the modules, packs and advanced options.', 'Turn on / off, then Save; "Open settings" goes to where an advanced option lives.'],
  }),
  t('settings:display', 'Display & language', 'डिस्प्ले और भाषा', 'Language, light or dark, text size, contrast and motion (this device only).', 'When the screen is hard to read.'),
  t('settings:data', 'Backup & companies', 'बैकअप और कंपनियाँ', 'Backup and restore, automatic backups, imports, folder sync, companies and storage health.', 'Take a backup every week, and before trying something new.', {
    steps: ['Download backup (or an encrypted one) and keep the file safe.', 'Restore brings everything back exactly.'],
  }),
  t('settings:security', 'Users & security', 'यूज़र और सुरक्षा', 'PIN, idle lock, local users and roles, and vault encryption.', 'At start, and when someone else uses the device.'),
  t('settings:advanced', 'Advanced', 'उन्नत', 'Custom fields, currency reference rates, Tally keys and the activity log.', 'When you need them.'),
  t('settings:fields', 'Custom fields', 'कस्टम फ़ील्ड', 'Extra fields on invoices and customers (PO number, vehicle, site …).', 'When your documents need more fields.'),
  t('settings:activity', 'Activity log', 'गतिविधि लॉग', 'The edit log: who changed what and when.', 'To check a change.'),
];
