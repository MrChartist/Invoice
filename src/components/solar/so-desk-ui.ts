/** Solar desk: small words and actions its screens share. */
import { soList } from '../../i18n/areas/solar-r22a';
import { dT } from '../../i18n/areas/solar-desk';
import { SO_STAGES } from '../../lib/solar/so-shared';
import { downloadText } from '../../lib/download';
import { printHtmlDocument } from '../../lib/voucher-print';
import type { SoSplit } from '../../lib/solar/so-split';
import type { Notify } from './so-ui';

export const BASES = ['inclusive', 'exclusive'] as const;
export const METHODS = ['UPI', 'Bank transfer', 'Cheque', 'Cash'];
export const stageName = (s: string) => soList('stageList', SO_STAGES, s);
export const basisName = (b: (typeof BASES)[number]) => dT(b === 'inclusive' ? 'incl' : 'excl');
const r2 = (n: number) => Math.round(n * 100) / 100;
/** A split's price with GST. */
export const withGst = (sp: SoSplit) => r2(sp.gross + r2((sp.goods.value * sp.goods.rate) / 100) + r2((sp.service.value * sp.service.rate) / 100));
export const printPage = (html: string, name: string) => printHtmlDocument(html, (h) => downloadText(name, h, 'text/html'));

/** Run `fn` (its text is the message); a refusal shows as an error. Returns whether it worked. */
export function attempt(notify: Notify, fn: () => string | void, tone: 'success' | 'info' = 'success'): boolean {
  try {
    const m = fn();
    if (m) notify(m, tone);
    return true;
  } catch (e) {
    notify(e instanceof Error ? e.message : String(e), 'error');
    return false;
  }
}
