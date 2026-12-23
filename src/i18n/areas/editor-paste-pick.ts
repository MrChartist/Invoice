/**
 * The button that opens "Paste an order" (editor and counter); the dialog's own words are in `editor-paste.ts`.
 * The `editor` prefix puts the Hindi in the editor's language pack.
 */
import { defineArea } from '../area';

export const poPickT = defineArea({ open: 'Paste an order' } as const, { open: 'ऑर्डर पेस्ट करें' });
