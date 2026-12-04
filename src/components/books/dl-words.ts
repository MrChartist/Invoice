import { defineArea } from '../../i18n/area';

/** UX-C R14: one word for a download, on the CA desk and the report toolbars ("Download CSV" / "Download Excel"). */
export const dlT = defineArea({ csv: 'Download CSV', excel: 'Download Excel' } as const, { csv: 'CSV डाउनलोड', excel: 'Excel डाउनलोड' });
