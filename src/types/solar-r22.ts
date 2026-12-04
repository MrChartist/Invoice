/**
 * Round 22 (solar rooftop installers, solar EPC contractors and PM-KUSUM solar-pump vendors) — persisted shapes and
 * additive fields of R22-A … R22-D (docs/prd/round-22.md §4, §6). Existing type files are not edited: the new optional
 * fields arrive here by declaration merging. Every Round 22 snapshot on a document lives under ONE record key `so`
 * (`R22_RECORD_KEYS` in `src/store/invoice-defaults.ts`); per-line data sits in `so.lines[lineId]`. Serials reuse
 * `InvoiceItem.serials`, DISCOM fees reuse `charge_head_id: 'rule33'`. R22-A declares the sub-field types of `so` for
 * every package in one commit; B–D add their own blocks only. Types only (0 bytes). Working papers — verify with your
 * CA (docs/CA_REVIEW.md §22, SO1–SO36).
 */

/* ════════════════════════════════════════ R22-A ════════════════════════════════════════ */

/** The business picked on the wizard card "Solar installer, EPC contractor or solar-pump vendor". */
export type SolarKind = 'rooftop' | 'epc' | 'pumps' | 'multi';
/** A3: what a stock item is in a solar system. */
export type SoRole = 'module' | 'inverter' | 'structure' | 'bos' | 'battery' | 'pump' | 'meter';
/** A2: who the job is for. */
export type SoSegment = 'home' | 'rwa' | 'ci' | 'pump' | 'other';
/** A2: the scheme the job is booked under (`pmsg` = PM Surya Ghar: Muft Bijli Yojana). */
export type SoScheme = 'pmsg' | 'state' | 'kusum' | 'none';
/** A2: how the plant meets the grid (`off_grid` gets no PM Surya Ghar CFA, 6(o)). */
export type SoGrid = 'net' | 'gross' | 'net_billing' | 'behind_meter' | 'off_grid';
export type SoJobStatus = 'lead' | 'won' | 'installed' | 'commissioned' | 'closed' | 'cancelled';
/** A2: the stages of a rooftop job (`SO_STAGES` in `so-shared.ts` holds the order; order is a hint, never a block). */
export type SoStage = 'survey' | 'feasibility' | 'agreement' | 'material' | 'installed' | 'portal_upload' | 'inspection' | 'net_meter' | 'commissioned' | 'token' | 'cfa_credited';

/** A2: table `solar_jobs` (`doc.create`, dated by `date` = booking date, audited). Billed / paid state is derived. */
export interface SolarJob {
  id: string;
  /** Booking date (`YYYY-MM-DD`). */
  date: string;
  client_id: string;
  site: { address: string; state_code: string };
  discom: string;
  consumer_no: string;
  sanctioned_kw?: number;
  portal_app_no?: string;
  segment: SoSegment;
  scheme: SoScheme;
  /** RWA / GHS: houses the common facility serves (3 kWp per house, 5(h)). */
  households?: number;
  /** Special-category State (5(g)): filled from the site's State code, editable. */
  special_category: boolean;
  /** DC capacity of the modules, kWp (three decimals at most). CFA is on this, not the inverter (5(k)). */
  dc_kwp: number;
  modules?: { count: number; wp: number };
  inverter_kw?: number;
  battery_kwh?: number;
  grid: SoGrid;
  /** Any module not DCR (domestic content): no PM Surya Ghar CFA (5(m)). */
  non_dcr?: boolean;
  /** CFA capacity already taken on this connection, kWp (5(n)): reduces the 3 kWp cap. */
  prior_cfa_kw?: number;
  /** Why a second system on the same connection was allowed (5(n)). */
  dup_reason?: string;
  stages: Partial<Record<SoStage, string>>;
  cfa: { expected: number; token_amount?: number; credited_amount?: number; to: 'consumer' | 'loan' };
  loan?: { lender: string; amount: number; sanctioned_on?: string };
  status: SoJobStatus;
  notes?: string;
  /** C1: installation record (declared below). */
  install?: SoInstall;
  /** C3: the CMC contract created at commissioning. */
  cmc_id?: string;
  /** D2: the KUSUM work order this pump belongs to. */
  wo_id?: string;
  created_at?: string;
  updated_at?: string;
}

/** Object `solar_settings` (`settings.manage`, audited on save, a singleton). Absent = nothing solar. */
export interface SolarSettings {
  svc_sac?: string;
  goods_hsn?: string;
  /** How a contract price is typed: GST inclusive (homes) or exclusive. */
  price_basis?: 'inclusive' | 'exclusive';
  /** B2: the customer pays the subsidy part only after it is credited (ageing starts then). */
  collect_after_subsidy?: boolean;
  /** B1: milestone plan (advance, material, commissioning …), percentages summing to 100. */
  milestones?: { label: string; pct: number }[];
  cmc_years?: number;
  cmc_visits?: number;
  /** C4: CMC provision per kWp (off when absent). */
  cmc_provision_per_kwp?: number;
  /** A2: typical days per stage before a job shows "stuck". */
  stuck_days?: Partial<Record<SoStage, number>>;
  /** D3: vendor registrations, licences, bank guarantees. */
  registrations?: SoRegistration[];
  /** D2: KUSUM defaults. */
  kusum?: { agency?: string; benchmark_per_hp?: number };
  updated_at?: string;
}

/** A3: a stock item's role in a solar system. A system kit is an ordinary `kit` item with a BOM. */
export interface SoItem {
  role: SoRole;
  /** Module rating, Wp. */
  wp?: number;
  /** Domestic content (DCR) module. */
  dcr?: boolean;
  almm?: 'list1' | 'list1_2' | 'none';
  model?: string;
}

/** A4: per-line part of a solar contract (`outside` = a separate supply, with a reason, SO3). */
export interface SoLine { part: 'goods' | 'service' | 'outside'; contract: string; reason?: string }

/** A4: the 70:30 split stamped on the document (an old bill prints its own split after a rule change). */
export interface SoSplitSnap {
  gross: number;
  goods_pct: number;
  goods_rate: number;
  svc_rate: number;
  rule_from: string;
  basis: 'inclusive' | 'exclusive';
  /** DC capacity printed in the paper sentence. */
  kwp?: number;
}

/** The ONE record key `so` (A–D). */
export interface SoSnapshot {
  job_id?: string;
  split?: SoSplitSnap;
  lines?: Record<string, SoLine>;
  /** A3: the quotation's estimate. */
  quote?: { kwp: number; cfa: number; net: number };
  /** B1: milestone / advance this bill settles. */
  milestone?: string;
  /** D1: the RA bill the split applies to. */
  ra?: { no: number };
  /** D2: KUSUM batch bill. */
  wo_id?: string;
}

/* ════════════════════ Sub-field types of B–D (declared here so B–D never edit A's block) ════════════════════ */

/** C1: installation record on the job. */
export interface SoInstall {
  date?: string;
  serials?: { item_id: string; serial: string; role: SoRole }[];
  dcr_lots?: { item_id: string; cert_no: string; qty: number }[];
  photos?: string[];
  /** C1: typed ticks of `SO_CHECKS` (earthing, lightning arrester, ACDB, DCDB, geo-tagged photos). */
  checks?: Record<string, boolean>;
  /** C2: OEM warranties printed on the handover pack, years (panel product, panel performance, inverter). */
  warranty?: { module?: number; perf?: number; inverter?: number };
}

/** D3: a vendor registration / licence / bank guarantee with its expiry. */
export interface SoRegistration {
  id: string;
  kind: 'mnre_vendor' | 'discom' | 'state_agency' | 'electrical_licence' | 'bank_guarantee' | 'other';
  ref: string;
  issued_on?: string;
  valid_to?: string;
  amount?: number;
  notes?: string;
}

declare module './invoice' {
  interface InvoiceRecord {
    /** Round 22 record snapshot (see `SoSnapshot`). */
    so?: SoSnapshot;
  }
}

declare module '../lib/localDb' {
  interface AppSettings {
    /** A1: solar profile (business type `contractor`); absent = no solar desk. */
    solar_kind?: SolarKind;
  }
}

declare module './advances' {
  interface AdvanceRecord {
    /** B1: the solar job this advance is for (tax on the service share only, `tax.share`). */
    so?: { job_id: string; milestone?: string };
  }
}

declare module '../lib/inventory' {
  interface StockItem {
    /** A3: a solar component. */
    so?: SoItem;
  }
}

/* ════════════════════════════════════════ R22-C ════════════════════════════════════════ */

export interface SolarJob {
  /** C4: the CMC provision of this job (off unless `cmc_provision_per_kwp` is set): amount, release start, posted journals (`create` / FY label → voucher id). */
  cmc_prov?: { amount: number; start: string; posted: Record<string, string> };
}

declare module '../lib/amc' {
  interface AmcContract {
    /** C3: the free 5-year CMC of a solar job (`value: 0`, from the commissioning date). */
    so?: { job_id: string; kind: 'cmc' };
  }
  interface AmcVisit {
    /** C3: a complaint does not use up a scheduled visit; `resolved` = the day it was put right. */
    kind?: 'visit' | 'complaint';
    resolved?: string;
  }
}
