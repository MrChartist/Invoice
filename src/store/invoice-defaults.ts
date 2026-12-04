/**
 * Draft factory + legacy-record normaliser.
 *
 * Records written by earlier versions have no GST fields. `normalizeRecord`
 * fills them in such a way that a legacy document still recalculates to the
 * exact total it was issued with (flat `tax_rate` + a single "Tax" line).
 */

import type {} from '../types/docs-r3'; // R3-C2: delivery_proof (RECORD_KEYS)
import type {} from '../types/trade-r4'; // R4-C1: export document fields (RECORD_KEYS)
import type {} from '../types/hotel-r7'; // R7: folio_id / reservation_id / stay / hotel_band (RECORD_KEYS)
import type {} from '../types/trade-r8'; // R8: trading record / line fields (R8_RECORD_KEYS, R8_LINE_KEYS)
import type {} from '../types/retail-r9'; // R9: retail record / line fields (R9_RECORD_KEYS, R9_LINE_KEYS)
import type {} from '../types/services-r10'; // R10: the record / line snapshot key `sv` (appended to R9's lists)
import type {} from '../types/agri-r12'; // R12: the record snapshot key `ag` (R12_RECORD_KEYS)
import type {} from '../types/mfg-r13'; // R13: the record snapshot key `mf` (R13_RECORD_KEYS)
import type {} from '../types/prof-r14'; // R14: the record snapshot key `ps` (R14_RECORD_KEYS)
import type {} from '../types/travel-r15'; // R15: the record snapshot key `tv` (R15_RECORD_KEYS)
import type {} from '../types/manpower-r17'; // R17: the record snapshot key `mp` (R17_RECORD_KEYS)
import type {} from '../types/society-r18'; // R18: the record snapshot key `hs` (R18_RECORD_KEYS)
import type {} from '../types/logistics-r19'; // R19: the record snapshot key `lg` (R19_RECORD_KEYS)
import type {} from '../types/fuel-r21'; // R21: the record snapshot key `fu` (R21_RECORD_KEYS)
import type {} from '../types/solar-r22'; // R22: the record snapshot key `so` (R22_RECORD_KEYS)
import { generateId } from '../lib/storage';
import { deriveGstMode, num } from '../lib/invoice-calc';
import { resolveStateCode } from '../lib/india-states';
import { addDaysInput, todayInput } from '../lib/utils';
import { readValues } from '../lib/custom-fields';
import { readRefs } from '../lib/attachments';
import { normalizeTransport } from '../lib/transport';
import { sanitizePartyBalance } from '../lib/party-balance';
import { normalizeSchedule, sanitizeAcceptance } from '../lib/doc-snapshots';
import type {} from '../types/sales-r2';
import type { AppSettings } from '../lib/localDb';
import type {
  AmendmentInfo,
  ChallanPurpose,
  EcoSection,
  Client,
  DocumentType,
  InvoiceItem,
  InvoiceRecord,
  SenderProfile,
  ShipTo,
} from '../types/invoice';

export function blankClient(): Client {
  return {
    name: '',
    email: '',
    address: '',
    city: '',
    zip: '',
    company: '',
    gstin: '',
    phone: '',
    state: '',
    state_code: '',
  };
}

export function blankItem(taxRate = 0): InvoiceItem {
  return {
    id: generateId(),
    name: '',
    description: '',
    type: 'Service',
    hsn: '',
    unit: 'NOS',
    quantity: 1,
    rate: 0,
    tax_rate: taxRate,
    discount_percent: 0,
    amount: 0,
  };
}

/** Sender's own state — the default place of supply (an intra-state sale). */
export function senderStateCode(sender: SenderProfile | null): string {
  if (!sender) return '';
  return resolveStateCode({ code: sender.stateCode, gstin: sender.companyGstin });
}

export interface DraftOptions {
  settings: AppSettings;
  sender: SenderProfile | null;
  docType?: DocumentType;
  templateId?: string;
}

/** A fresh, unsaved document seeded from the user's settings. */
export function makeDraft(opts: DraftOptions): InvoiceRecord {
  const { settings, sender } = opts;
  const issue = todayInput();
  const homeState = senderStateCode(sender);
  const taxRate = num(settings.defaultTaxRate);
  // Composition dealers issue Bills of Supply (no tax) by default.
  const composition = sender?.gst_scheme === 'composition';
  const docType: DocumentType = opts.docType ?? (composition ? 'BILL_OF_SUPPLY' : 'INVOICE');
  const gst_mode = docType === 'BILL_OF_SUPPLY' ? 'NONE' : deriveGstMode({
    senderStateCode: homeState,
    placeOfSupply: homeState,
    senderHasGstin: Boolean(sender?.companyGstin?.trim()),
    taxEnabled: taxRate > 0,
  });

  return {
    id: '',
    invoice_number: '',
    doc_type: docType,
    issue_date: issue,
    due_date: addDaysInput(num(settings.defaultDueDays, 14), issue),
    status: 'Draft',
    currency: settings.defaultCurrency || 'INR',
    template_id: opts.templateId || 'classic_orange',

    client: blankClient(),
    sender: sender ?? null,
    items: [blankItem(taxRate)],

    gst_mode,
    place_of_supply: homeState,
    reverse_charge: false,

    discount_type: 'PERCENT',
    discount_rate: 0,
    tax_rate: taxRate,
    shipping: 0,
    other_charges: 0,
    round_off_enabled: settings.roundOff !== false,
    amount_paid: 0,

    ...advancedTaxDefaults(),

    notes: settings.defaultNotes ?? '',
    terms: sender?.defaultTerms || settings.defaultTerms || '',
    po_number: '',

    subtotal: 0,
    discount_amount: 0,
    taxable_value: 0,
    cgst_amount: 0,
    sgst_amount: 0,
    igst_amount: 0,
    tax_amount: 0,
    round_off: 0,
    total: 0,
    balance_due: 0,
    cess_amount: 0,
    tcs_amount: 0,
    tds_amount: 0,
  };
}

/** Advanced-tax fields, all off. Legacy records fall back to the same values. */
export function advancedTaxDefaults(): Partial<InvoiceRecord> {
  return {
    supply_type: 'B2B',
    lut_number: '',
    lut_date: '',
    price_includes_tax: false,
    tcs_enabled: false,
    tcs_rate: 0,
    tcs_base: 'total',
    tcs_label: 'TCS',
    tds_enabled: false,
    tds_section: '194J',
    tds_rate: 10,
    tds_on_taxable: true,
  };
}

/**
 * R8-C (shared for TR-A / TR-B / TR-C, src/types/trade-r8.ts): additive record and line keys, kept as stored when
 * present (snapshots — never recomputed here).
 */
export const R8_RECORD_KEYS = ['cash_discount', 'price_drop_id', 'interest_run_id', 'broker_id', 'agency'] as const;
export const R8_LINE_KEYS = ['disc_chain', 'disc_per_unit', 'wt', 'charge_head_id', 'arrival_id'] as const;
/** R9 (owner RT-A, every package's keys — src/types/retail-r9.ts): delivery / KYC on the record; band, IMEI pairs, margin, jewellery breakdown on lines. R10: `sv` (src/types/services-r10.ts). */
/** R12 (AG-A, src/types/agri-r12.ts): ONE record key `ag` (the agri snapshot); weighing reuses the R8 line key `wt`. */
export const R12_RECORD_KEYS = ['ag'] as const;
/** R13 (MF-A, src/types/mfg-r13.ts): ONE record key `mf` (the manufacturing snapshot); no line key. */
export const R13_RECORD_KEYS = ['mf'] as const;
/** R14 (PS-A, src/types/prof-r14.ts): ONE record key `ps` (the professional snapshot); no line key. */
export const R14_RECORD_KEYS = ['ps'] as const;
/** R15 (R15-B, src/types/travel-r15.ts): ONE record key `tv` (the travel snapshot); no line key. */
export const R15_RECORD_KEYS = ['tv'] as const;
/** R17 (R17-A, src/types/manpower-r17.ts): ONE record key `mp` (the manpower snapshot); no line key. */
export const R17_RECORD_KEYS = ['mp'] as const;
/** R18 (R18-A, src/types/society-r18.ts): ONE record key `hs` (the housing-society snapshot); no line key. */
export const R18_RECORD_KEYS = ['hs'] as const;
/** R19 (R19-A, src/types/logistics-r19.ts): ONE record key `lg` (the logistics job snapshot); no line key. */
export const R19_RECORD_KEYS = ['lg'] as const;
/** R21 (R21-A, src/types/fuel-r21.ts): ONE record key `fu` (the pump snapshot); fuel lines reuse the R10 line key `sv`. */
export const R21_RECORD_KEYS = ['fu'] as const;
/** R22 (R22-A, src/types/solar-r22.ts): ONE record key `so` (the solar contract snapshot; per-line parts in `so.lines`). */
export const R22_RECORD_KEYS = ['so'] as const;
export const R9_RECORD_KEYS = ['delivery', 'kyc', 'sv', ...R12_RECORD_KEYS, ...R13_RECORD_KEYS, ...R14_RECORD_KEYS, ...R15_RECORD_KEYS, ...R17_RECORD_KEYS, ...R18_RECORD_KEYS, ...R19_RECORD_KEYS, ...R21_RECORD_KEYS, ...R22_RECORD_KEYS] as const; // R12 / R13 / R14 / R15 / R17 / R18 / R19 / R21 / R22: one spread token each (normalizeRecord, RECORD_KEYS)
export const R9_LINE_KEYS = ['band_rate', 'serial_pairs', 'margin', 'jw', 'sv', 'ag_class'] as const; // QA13 G7: + the R12 line class

function normalizeItem(raw: unknown, fallbackTaxRate: number): InvoiceItem {
  const item = (raw ?? {}) as Partial<InvoiceItem>;
  const quantity = num(item.quantity, 1);
  const rate = num(item.rate);
  return {
    id: item.id || generateId(),
    name: item.name ?? '',
    description: item.description ?? '',
    type: item.type ?? 'Service',
    hsn: item.hsn ?? '',
    unit: item.unit ?? '',
    quantity,
    rate,
    tax_rate: typeof item.tax_rate === 'number' ? item.tax_rate : fallbackTaxRate,
    discount_percent: num(item.discount_percent),
    ...(num(item.cess_rate) > 0 ? { cess_rate: num(item.cess_rate) } : {}),
    ...(num(item.cess_per_unit) > 0 ? { cess_per_unit: num(item.cess_per_unit) } : {}),
    amount: num(item.amount, quantity * rate),
    ...(item.order_line_id ? { order_line_id: String(item.order_line_id) } : {}),
    // R2-B (additive): optional / alternative quotation lines, the source line a stage invoice bills.
    ...(item.optional ? { optional: true } : {}),
    ...(typeof item.selected === 'boolean' && (item.optional || item.alt_group) ? { selected: item.selected } : {}),
    ...(typeof item.alt_group === 'string' && item.alt_group.trim() ? { alt_group: item.alt_group.trim() } : {}),
    ...(item.progress_line_of ? { progress_line_of: String(item.progress_line_of) } : {}),
    ...(item.boq_ref ? { boq_ref: String(item.boq_ref) } : {}), // R5-B4: BOQ item no.
    ...(typeof item.cost_centre_id === 'string' && item.cost_centre_id ? { cost_centre_id: item.cost_centre_id } : {}),
    ...(Array.isArray(item.bill_refs) && item.bill_refs.length ? { bill_refs: item.bill_refs.map(String) } : {}),
    ...(readValues(item.custom_values).length ? { custom_values: readValues(item.custom_values) } : {}),
    // Stock tracking (6.6 / 6.10 / 6.11): absent on untracked lines so their snapshots never change.
    ...(item.batch_no ? { batch_no: String(item.batch_no) } : {}),
    ...(item.batch_expiry ? { batch_expiry: String(item.batch_expiry).slice(0, 10) } : {}),
    ...(item.batch_mfg ? { batch_mfg: String(item.batch_mfg).slice(0, 10) } : {}),
    ...(Array.isArray(item.serials) && item.serials.length ? { serials: item.serials.map(String) } : {}),
    ...(num(item.warranty_months) > 0 ? { warranty_months: num(item.warranty_months) } : {}),
    ...(item.godown_id ? { godown_id: String(item.godown_id) } : {}),
    // Pricing (6.9): absent unless a level / slab / scheme set the line.
    ...(item.price_basis ? { price_basis: String(item.price_basis) } : {}),
    ...(item.scheme_id ? { scheme_id: String(item.scheme_id) } : {}),
    ...(item.free_of ? { free_of: String(item.free_of) } : {}),
    // Alternate unit (WP-8): only on lines typed in one, so base-unit lines keep their exact shape.
    ...(num(item.unit_factor) > 0 && num(item.unit_factor) !== 1 ? { unit_factor: num(item.unit_factor) } : {}),
    // R3-C2 (additive): the catalogue photo reference the line snapshotted at save.
    ...(typeof item.image === 'string' && item.image.startsWith('asset:') ? { image: item.image } : {}),
    ...Object.fromEntries([...R8_LINE_KEYS, ...R9_LINE_KEYS].filter((k) => item[k] != null).map((k) => [k, item[k]])), // R8-C, R9
  };
}

/** A stored amendment marker, or undefined when it is missing or unusable. */
function normalizeAmends(raw: unknown): AmendmentInfo | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const a = raw as Partial<AmendmentInfo>;
  const original_number = String(a.original_number ?? '').trim();
  const original_date = String(a.original_date ?? '').slice(0, 10);
  const amended_on = String(a.amended_on ?? '').slice(0, 10);
  if (!original_number || !/^\d{4}-\d{2}-\d{2}$/.test(original_date) || !/^\d{4}-\d{2}-\d{2}$/.test(amended_on)) return undefined;
  return {
    original_number,
    original_date,
    period: String(a.period ?? ''),
    amended_on,
    ...(a.reason ? { reason: String(a.reason) } : {}),
    ...(a.original && typeof a.original === 'object' ? { original: a.original } : {}),
  };
}

const CHALLAN_PURPOSES = new Set(['JOB_WORK', 'APPROVAL', 'LIQUID_GAS', 'OTHER_THAN_SUPPLY', 'ANTICIPATION']);

/** E-commerce operator fields: kept only with a GSTIN; the section only when it is a known one. */
function ecoFields(gstin: unknown, section: unknown): { eco_gstin?: string; eco_section?: EcoSection } {
  const g = typeof gstin === 'string' ? gstin.trim().toUpperCase() : '';
  if (!g) return {};
  return { eco_gstin: g, ...(section === 'TCS_52' || section === 'PAY_9_5' ? { eco_section: section } : {}) };
}

/** Upgrade any stored record (old or new) to the current `InvoiceRecord` shape. */
/** R5-B additive record keys: kept by `normalizeRecord`, listed in `RECORD_KEYS` (one spread line). */
export const R5B_RECORD_KEYS = ['lr_ids', 'ra_no', 'ra_final', 'boq_id', 'ra_deductions', 'ra_net_payable', 'retention_release_on', 'boq_terms'] as const;
/** R7 hotel additive record keys (src/types/hotel-r7.ts): kept by `normalizeRecord`, listed in `RECORD_KEYS`. */
export const R7_RECORD_KEYS = ['folio_id', 'reservation_id', 'stay', 'hotel_band'] as const;

export function normalizeRecord(raw: unknown, fallbackTemplateId = 'classic_orange'): InvoiceRecord {
  const r = (raw ?? {}) as Partial<InvoiceRecord> & Record<string, unknown>;
  const flatTaxRate = num(r.tax_rate);
  const isLegacy = r.gst_mode === undefined;

  const gst_mode: InvoiceRecord['gst_mode'] = isLegacy
    ? flatTaxRate > 0
      ? 'SINGLE'
      : 'NONE'
    : (r.gst_mode as InvoiceRecord['gst_mode']);

  const sender = (r.sender as SenderProfile | null) ?? null;
  const client = { ...blankClient(), ...((r.client as Client) ?? {}) };
  const items = Array.isArray(r.items) ? r.items : [];

  return {
    id: r.id ?? '',
    invoice_number: r.invoice_number ?? '',
    doc_type: (r.doc_type as DocumentType) ?? 'INVOICE',
    issue_date: r.issue_date ?? todayInput(),
    due_date: r.due_date ?? todayInput(),
    status: r.status ?? 'Draft',
    currency: r.currency ?? 'INR',
    template_id: r.template_id ?? fallbackTemplateId,

    client,
    sender,
    items: items.length ? items.map((i) => normalizeItem(i, flatTaxRate)) : [blankItem(flatTaxRate)],

    gst_mode,
    place_of_supply:
      r.place_of_supply ??
      resolveStateCode({ gstin: client.gstin, name: client.state }) ??
      '',
    reverse_charge: Boolean(r.reverse_charge),
    // Only stored on reverse-charge documents calculated without the tax in the total (src/lib/rcm.ts).
    ...(r.reverse_charge && r.rcm_tax_excluded ? { rcm_tax_excluded: true } : {}),
    ...(typeof r.goods_returned === 'boolean' ? { goods_returned: r.goods_returned } : {}),
    // WP-9 (additive): approval state, branch, loyalty redemption.
    ...(r.approval && typeof r.approval === 'object' ? { approval: r.approval as InvoiceRecord['approval'] } : {}),
    ...(typeof r.branch_id === 'string' && r.branch_id ? { branch_id: r.branch_id } : {}),
    ...(typeof r.branch_transfer_id === 'string' && r.branch_transfer_id ? { branch_transfer_id: r.branch_transfer_id } : {}),
    ...(r.loyalty_redeem && typeof r.loyalty_redeem === 'object' && Number((r.loyalty_redeem as { points?: unknown }).points) > 0
      ? { loyalty_redeem: { points: Number((r.loyalty_redeem as { points: number }).points), value: Number((r.loyalty_redeem as { value?: number }).value) || 0 } }
      : {}),
    // P1-13 (additive): user voucher type and its print title snapshot.
    ...(typeof r.voucher_type_id === 'string' && r.voucher_type_id ? { voucher_type_id: r.voucher_type_id } : {}),
    ...(typeof r.print_title === 'string' && r.print_title.trim() ? { print_title: r.print_title.trim() } : {}),
    // 7U (additive): sales agent, bill-value offer, prescription (pharma pack).
    ...(typeof r.agent_id === 'string' && r.agent_id ? { agent_id: r.agent_id } : {}),
    ...(r.offer && typeof r.offer === 'object' && Number((r.offer as { value?: unknown }).value) > 0 ? { offer: r.offer as InvoiceRecord['offer'] } : {}),
    ...(r.rx && typeof r.rx === 'object' ? { rx: r.rx as InvoiceRecord['rx'] } : {}),
    // 8.5 (additive): party balance frozen on the bill at first issue.
    ...(() => {
      const snap = sanitizePartyBalance(r.party_balance_snapshot);
      return snap ? { party_balance_snapshot: snap } : {};
    })(),
    // 8G (additive): instalments and the quote acceptance snapshot.
    ...(() => {
      const sched = normalizeSchedule(r.payment_schedule);
      return sched.length ? { payment_schedule: sched } : {};
    })(),
    ...(() => {
      const acc = sanitizeAcceptance(r.acceptance);
      return acc ? { acceptance: acc } : {};
    })(),
    // Round 2 (R2-A, additive): financial credit notes and the payment-term snapshot.
    ...(r.note_kind === 'financial' ? { note_kind: 'financial' as const } : {}),
    ...(typeof r.financial_reason === 'string' && r.financial_reason ? { financial_reason: r.financial_reason as InvoiceRecord['financial_reason'] } : {}),
    ...(typeof r.financial_account === 'string' && r.financial_account ? { financial_account: r.financial_account } : {}),
    ...(r.payment_terms && typeof r.payment_terms === 'object' && typeof (r.payment_terms as { name?: unknown }).name === 'string'
      ? { payment_terms: r.payment_terms as InvoiceRecord['payment_terms'] }
      : {}),

    // R2-B (additive): milestones, stage marks, quotation revisions / proposal sections, Kind attn.
    ...(Array.isArray(r.milestones) && r.milestones.length ? { milestones: r.milestones as InvoiceRecord['milestones'] } : {}),
    ...(r.progress_of && typeof r.progress_of === 'object' ? { progress_of: r.progress_of as InvoiceRecord['progress_of'] } : {}),
    ...(typeof r.revision_of === 'string' && r.revision_of ? { revision_of: r.revision_of } : {}),
    ...(num(r.revision_no) > 0 ? { revision_no: num(r.revision_no) } : {}),
    ...(Array.isArray(r.proposal_sections) && r.proposal_sections.length ? { proposal_sections: r.proposal_sections as InvoiceRecord['proposal_sections'] } : {}),
    ...(r.attention && typeof r.attention === 'object' && (r.attention as { name?: unknown }).name ? { attention: r.attention as InvoiceRecord['attention'] } : {}),
    // R3-A (additive): the table order a POS bill settled, and its split part.
    ...(typeof r.table_order_id === 'string' && r.table_order_id ? { table_order_id: r.table_order_id } : {}),
    ...(r.split_of && typeof r.split_of === 'object' ? { split_of: r.split_of as InvoiceRecord['split_of'] } : {}),
    // R3-B4 (additive): the timesheet annexure snapshot travels with the document unchanged (Critical Rule 3).
    ...(r.annexure && typeof r.annexure === 'object' && Array.isArray((r.annexure as { rows?: unknown }).rows) ? { annexure: r.annexure as InvoiceRecord['annexure'] } : {}),
    // R3-C2 (additive): receiver signature snapshot (proof of delivery).
    ...(r.delivery_proof && typeof r.delivery_proof === 'object' && (r.delivery_proof as { receiver?: unknown }).receiver ? { delivery_proof: r.delivery_proof as InvoiceRecord['delivery_proof'] } : {}),
    // R4-C1 (additive): export document fields, absent on legacy rows.
    ...Object.fromEntries((['incoterm', 'port_of_loading', 'port_of_discharge', 'country_of_origin', 'country_of_destination', 'pre_carriage', 'vessel_flight', 'marks_numbers', 'export_payment_terms'] as const).filter((k) => typeof r[k] === 'string' && r[k]).map((k) => [k, r[k]])),
    // R5-A3 (additive): marketplace order link survives an edit (idempotent re-import).
    ...(typeof r.channel_id === 'string' ? { channel_id: r.channel_id, channel_order_id: r.channel_order_id as string, channel_import_id: r.channel_import_id as string } : {}),
    ...(Array.isArray(r.channel_order_ids) ? { channel_order_ids: (r.channel_order_ids as unknown[]).filter((x): x is string => typeof x === 'string') } : {}),
    // R5-C1 (additive): fee plan / instalment of a fee document (idempotency of a billing run).
    ...(typeof r.fee_plan_id === 'string' ? { fee_plan_id: r.fee_plan_id, fee_instalment: r.fee_instalment as number } : {}),
    // R5-B (additive): freight-bill LRs, RA bill number / deductions / retention day, BOQ terms survive an edit.
    ...Object.fromEntries(R5B_RECORD_KEYS.filter((k) => r[k] != null).map((k) => [k, r[k]])),
    ...Object.fromEntries(R7_RECORD_KEYS.filter((k) => r[k] != null).map((k) => [k, r[k]])), // R7
    ...Object.fromEntries([...R8_RECORD_KEYS, ...R9_RECORD_KEYS].filter((k) => r[k] != null).map((k) => [k, r[k]])), // R8-C, R9

    discount_type: r.discount_type ?? 'PERCENT',
    discount_rate: num(r.discount_rate),
    tax_rate: flatTaxRate,
    shipping: num(r.shipping),
    other_charges: num(r.other_charges),
    round_off_enabled: Boolean(r.round_off_enabled),
    amount_paid: num(r.amount_paid),

    ...advancedTaxDefaults(),
    ...(r.supply_type ? { supply_type: r.supply_type } : {}),
    lut_number: r.lut_number ?? '',
    lut_date: r.lut_date ?? '',
    price_includes_tax: Boolean(r.price_includes_tax),
    // round_mode stays undefined for legacy rows: round_off_enabled decides.
    ...(r.round_mode ? { round_mode: r.round_mode } : {}),
    tcs_enabled: Boolean(r.tcs_enabled),
    tcs_rate: num(r.tcs_rate),
    tcs_base: r.tcs_base === 'taxable' ? 'taxable' : 'total',
    tcs_label: r.tcs_label || 'TCS',
    tds_enabled: Boolean(r.tds_enabled),
    tds_section: r.tds_section || '194J',
    tds_rate: num(r.tds_rate, 10),
    tds_on_taxable: r.tds_on_taxable !== false,

    notes: r.notes ?? '',
    terms: r.terms ?? '',
    po_number: r.po_number ?? '',
    recurring_id: r.recurring_id,
    recurring_date: r.recurring_date,
    batch_run_id: r.batch_run_id,

    subtotal: num(r.subtotal),
    discount_amount: num(r.discount_amount),
    taxable_value: num(r.taxable_value),
    cgst_amount: num(r.cgst_amount),
    sgst_amount: num(r.sgst_amount),
    igst_amount: num(r.igst_amount),
    tax_amount: num(r.tax_amount),
    round_off: num(r.round_off),
    total: num(r.total),
    balance_due: num(r.balance_due, num(r.total) - num(r.amount_paid)),
    cess_amount: num(r.cess_amount),
    tcs_amount: num(r.tcs_amount),
    tds_amount: num(r.tds_amount),

    ...(r.quote_status === 'Accepted' || r.quote_status === 'Declined' ? { quote_status: r.quote_status } : {}),
    ...(r.ship_to && typeof r.ship_to === 'object' ? { ship_to: { ...(r.ship_to as ShipTo) } } : {}),
    // Additive fields stay absent on legacy rows so their snapshots never change.
    ...(r.charges_taxable ? { charges_taxable: true } : {}),
    ...(num(r.exchange_rate) > 0 ? { exchange_rate: num(r.exchange_rate) } : {}),
    ...(r.shipping_bill_no ? { shipping_bill_no: String(r.shipping_bill_no) } : {}),
    ...(r.shipping_bill_date ? { shipping_bill_date: String(r.shipping_bill_date).slice(0, 10) } : {}),
    ...(r.port_code ? { port_code: String(r.port_code).toUpperCase() } : {}),
    ...(typeof r.late_fee_for === 'string' && r.late_fee_for ? { late_fee_for: r.late_fee_for } : {}),
    ...(r.sales_order_id ? { sales_order_id: String(r.sales_order_id) } : {}),
    ...(r.order_closed_on ? { order_closed_on: String(r.order_closed_on).slice(0, 10) } : {}),
    ...(typeof r.cost_centre_id === 'string' && r.cost_centre_id ? { cost_centre_id: r.cost_centre_id } : {}),
    ...(readValues(r.custom_values).length ? { custom_values: readValues(r.custom_values) } : {}),
    ...(readRefs(r.attachments).length ? { attachments: readRefs(r.attachments) } : {}),
    ...(r.exempt_kind === 'NIL' || r.exempt_kind === 'EXEMPT' || r.exempt_kind === 'NON_GST' ? { exempt_kind: r.exempt_kind } : {}),
    ...(normalizeAmends(r.amends) ? { amends: normalizeAmends(r.amends) } : {}),
    ...(r.pos === true ? { pos: true } : {}),
    ...ecoFields(r.eco_gstin, r.eco_section),
    ...(CHALLAN_PURPOSES.has(String(r.challan_purpose)) ? { challan_purpose: r.challan_purpose as ChallanPurpose } : {}),
    // 8H delivery challan toggles (additive).
    ...(r.challan_hide_amounts === true ? { challan_hide_amounts: true } : {}),
    ...(r.challan_returnable === true ? { challan_returnable: true } : {}),
    ...(typeof r.challan_return_by === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.challan_return_by) ? { challan_return_by: r.challan_return_by } : {}),
    ...(() => {
      const transport = normalizeTransport(r.transport);
      return transport ? { transport } : {};
    })(),

    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

/** The client fields an invoice copies from a directory entry (shared by the picker and the typeahead). */
export function clientToParty(c: Partial<Client>): Partial<Client> {
  return {
    name: c.name ?? '',
    company: c.company ?? '',
    email: c.email ?? '',
    phone: c.phone ?? '',
    address: c.address ?? '',
    city: c.city ?? '',
    state: c.state ?? '',
    state_code: c.state_code ?? '',
    zip: c.zip ?? '',
    gstin: c.gstin ?? '',
    // QA23 W2 (8.66): composition dealer / UIN holder — GSTR-1 / 3B Table 3.2 read it from the document's snapshot.
    // Always set (undefined clears the previous client's kind when another client is picked).
    gst_reg_type: c.gst_reg_type,
    // Party custom-field values (6.23): the store copies them into the document snapshot and
    // never keeps this map on the invoice's client copy.
    custom_fields: c.custom_fields ?? {},
  };
}
