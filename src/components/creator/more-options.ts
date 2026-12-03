/**
 * UX-L6: what the editor keeps under "More options" and when that block opens by itself. Pure, so the rules are unit
 * tested (`tests/creator-more-options.test.ts`). The block is closed at rest and opens when the document already holds a
 * value in one of its sections (an older document never hides what it carries).
 */
import { deriveGstMode } from '../../lib/invoice-calc';
import type { GstMode, InvoiceRecord, RoundMode } from '../../types/invoice';
import { defineArea } from '../../i18n/area';

/** The words of "More options" and the Design row (kept here, with the rules, so the editor chunk holds them). */
export const moT = defineArea(
  {
    moreOptions: 'More options',
    moreHint: 'Notes & terms, payment schedule, charges, discount, tax, attachments',
    moreTax: 'Tax',
    moreCharges: 'Charges & discount',
    design: 'Design',
    change: 'Change',
  } as const,
  {
    moreOptions: 'और विकल्प',
    moreHint: 'नोट और शर्तें, भुगतान किस्तें, शुल्क, छूट, कर, अटैचमेंट',
    moreTax: 'कर',
    moreCharges: 'शुल्क और छूट',
    design: 'डिज़ाइन',
    change: 'बदलें',
  },
);

export type MoreSection = 'notes' | 'schedule' | 'charges' | 'discount' | 'tax' | 'eco' | 'attachments';

/**
 * Section titles without their old step numbers ("2 · Parties" had no 1). The numbers stay in the language files for
 * now (en-pages / hi / gu / mr / ta are shared by hundreds of chunks: editing them re-hashes every importer), so the
 * editor drops them where it prints a title.
 */
export const noNum = (title: string): string => title.replace(/^\d+ · /, '');

/** The fields the rules read (a slice of the editor state). */
export type MoreDoc = Pick<InvoiceRecord, 'notes' | 'terms' | 'shipping' | 'other_charges' | 'discount_rate' | 'gst_mode' | 'doc_type' | 'place_of_supply' | 'round_off_enabled'>
  & Partial<Pick<InvoiceRecord, 'payment_schedule' | 'attachments' | 'charges_taxable' | 'tcs_enabled' | 'tds_enabled' | 'supply_type' | 'price_includes_tax' | 'round_mode' | 'eco_gstin'>>;

/** What a fresh document of this company starts with (from `makeDraft`), plus the sender's GST facts. */
export interface MoreDefaults {
  notes: string;
  terms: string;
  roundOn: boolean;
  inclusive: boolean;
  senderState: string;
  senderHasGstin: boolean;
  /** The company's default GST rate is above 0 (a fresh document then charges GST). */
  taxEnabled: boolean;
}

const trim = (v: unknown) => String(v ?? '').trim();

/** The GST treatment the place of supply implies, or null when any treatment is the user's own choice. */
function impliedGstMode(doc: MoreDoc, def: MoreDefaults): GstMode | null {
  if (doc.doc_type === 'BILL_OF_SUPPLY' || doc.doc_type === 'DELIVERY_CHALLAN') return null;
  return deriveGstMode({ senderStateCode: def.senderState, placeOfSupply: doc.place_of_supply, senderHasGstin: def.senderHasGstin, taxEnabled: true });
}

/** Sections of "More options" that hold a value on this document (empty: the block may stay closed). */
export function moreOptionsFilled(doc: MoreDoc, def: MoreDefaults, ecoInside: boolean): MoreSection[] {
  const out: MoreSection[] = [];
  if (trim(doc.notes) !== trim(def.notes) || trim(doc.terms) !== trim(def.terms)) out.push('notes');
  if (doc.payment_schedule?.length) out.push('schedule');
  if (Number(doc.shipping) || Number(doc.other_charges) || doc.charges_taxable) out.push('charges');
  if (Number(doc.discount_rate) > 0) out.push('discount');
  const round: RoundMode = doc.round_mode ?? (doc.round_off_enabled ? 'nearest' : 'none');
  const implied = impliedGstMode(doc, def);
  if (
    doc.tcs_enabled || doc.tds_enabled || (doc.supply_type ?? 'B2B') !== 'B2B'
    || !!doc.price_includes_tax !== def.inclusive
    || round !== (def.roundOn ? 'nearest' : 'none')
    || (implied !== null && doc.gst_mode !== implied && !(doc.gst_mode === 'NONE' && !def.taxEnabled))
  ) out.push('tax');
  if (ecoInside && trim(doc.eco_gstin)) out.push('eco');
  if (doc.attachments?.length) out.push('attachments');
  return out;
}

/**
 * The e-commerce operator box leads the form only for a marketplace seller; everyone else finds it under "More options",
 * which opens by itself when the document names an operator (`eco` above).
 */
export function ecoAtTop(packs: readonly string[]): boolean {
  return packs.includes('marketplace');
}
