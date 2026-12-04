/**
 * Solar statutory and scheme values (Round 22), keyed by the date they take effect — the `Versioned` shape of
 * `tax-rules.ts`: add a new dated row, never edit an old one. Imported only by lazy Round 22 modules (`src/lib/solar/*`)
 * — never by `tax-rules.ts`, `tds-rules.ts`, `shop-mode.ts` or the shell (`tests/so-rules.test.ts` checks the import
 * graph). GST slabs, 194C / 194Q, Act labels, GST TDS u/s 51 and retention stay in their own files.
 *
 * A row is `verified: true` only when its value was read in a primary text in Round 22 (PRD §2.4: the MNRE guidelines
 * for CFA to residential consumers, June 2024 text; the source then says "Read (R22)"). GST rows are as understood from
 * secondary sources and stay `verified: false`. A recommendation is a `pending-changes.ts` note, never a row here. One
 * block per package (B–D append theirs below). Working papers — verify with your CA (docs/CA_REVIEW.md §22).
 */
import type { Versioned } from './tax-rules';

/** A dated solar rule row: `source` plus whether the value was read in a primary text this round; `to` ends a scheme. */
export type SoRule<T> = Versioned<T> & { verified: boolean; to?: string };

/** The latest row from on or before `date` (null before the first row, or after a row's `to`). */
export function soAt<T>(rows: readonly SoRule<T>[], date: string): SoRule<T> | null {
  let hit: SoRule<T> | null = null;
  for (const r of rows) if (r.from <= date) hit = r;
  return hit && (!hit.to || date <= hit.to) ? hit : null;
}

/* ── R22-A: the 70:30 split (R1, R2), standalone hints (R3), PM Surya Ghar (R4–R9), ALMM (R10), DISCOM fees (R16) ── */

/**
 * R1 / R2: a solar power generating system supplied with an entry-38 service: goods deemed `goods_pct` % of the gross
 * consideration at `goods_rate`, the service the rest at `svc_rate`. `goods_pct: null` = no deemed split (ask the user).
 */
export const SOLAR_SPLIT_RULES: readonly SoRule<{ goods_pct: number | null; goods_rate: number; svc_rate: number }>[] = [
  { from: '2017-07-01', value: { goods_pct: null, goods_rate: 5, svc_rate: 18 }, source: 'No deemed split before 2019; the user types the split (S) (SO2)', verified: false },
  { from: '2019-01-01', value: { goods_pct: 70, goods_rate: 5, svc_rate: 18 }, source: 'N 24/2018-CT(R): 70:30, goods 5 % (S) (SO2)', verified: false },
  { from: '2021-10-01', value: { goods_pct: 70, goods_rate: 12, svc_rate: 18 }, source: 'N 8/2021-CT(R): goods 12 % (S) (SO2)', verified: false },
  { from: '2025-09-22', value: { goods_pct: 70, goods_rate: 5, svc_rate: 18 }, source: 'N 9/2025-CT(R) Sch I S. No. 437 Expl. with N 11/2017-CT(R) S. No. 38 (S) (SO1)', verified: false },
];

/** R3: standalone slabs when "supplied with installation" is off (hints only; the item's own HSN slab applies). */
export const SOLAR_STANDALONE_HINTS: readonly SoRule<Readonly<Record<'module' | 'inverter' | 'structure' | 'install' | 'water_heater', { hsn: string; rate: number }>>>[] = [
  { from: '2025-09-22', value: { module: { hsn: '8541', rate: 5 }, inverter: { hsn: '8504', rate: 18 }, structure: { hsn: '7308', rate: 18 }, install: { hsn: '9954', rate: 18 }, water_heater: { hsn: '8419', rate: 5 } }, source: 'Sch I S. No. 437(h), 428; Sch II S. No. 477, 286; N 11/2017 S. No. 38 (S) (SO6, SO29)', verified: false },
];

const MNRE = 'MNRE guidelines, CFA to residential consumers, PM Surya Ghar (June 2024 text)';
/** R4 / R9: CFA per kWp for homes (first 2 kWp, next 1 kWp, nothing beyond 3 kWp) and RWA / GHS common facilities. */
export const PMSG_CFA_RULES: readonly SoRule<{ first2: number; next1: number; cap_kw: number; special: [number, number]; rwa_per_kw: number; rwa_special: number; kw_per_house: number; rwa_cap_kw: number }>[] = [
  { from: '2024-02-13', to: '2027-03-31', value: { first2: 30000, next1: 18000, cap_kw: 3, special: [33000, 19800], rwa_per_kw: 18000, rwa_special: 19800, kw_per_house: 3, rwa_cap_kw: 500 }, source: `${MNRE} 5(h), 1(a). Read (R22) (SO11)`, verified: true },
];

/** R5: special-category States / UTs by GST State code (J&K, HP, Uttarakhand, Ladakh, the North-East incl. Sikkim, A&N, Lakshadweep). */
export const PMSG_SPECIAL_STATES: readonly SoRule<readonly string[]>[] = [
  { from: '2024-02-13', value: ['01', '02', '05', '11', '12', '13', '14', '15', '16', '17', '18', '31', '35', '38'], source: `${MNRE} 5(g); State-code mapping by the developers. Read (R22) (SO12)`, verified: true },
];

/** R6: eligibility (CFA on DC kWp, not the inverter; DCR modules; prior CFA counts towards 3 kW; once only; no off-grid). */
export const PMSG_ELIGIBILITY_RULES: readonly SoRule<{ on: 'dc_kwp'; dcr_required: true; prior_counts: true; off_grid: false }>[] = [
  { from: '2024-02-13', value: { on: 'dc_kwp', dcr_required: true, prior_counts: true, off_grid: false }, source: `${MNRE} 5(k)–(p), 6(o). Read (R22) (SO13)`, verified: true },
];

/** R7: process (deemed feasible up to 10 kW; CFA within 15 days of DISCOM approval; to the loan account when a loan was taken). */
export const PMSG_PROCESS_RULES: readonly SoRule<{ cfa_days: number; deemed_feasible_kw: number }>[] = [
  { from: '2024-02-13', value: { cfa_days: 15, deemed_feasible_kw: 10 }, source: `${MNRE} 6(h), (k), (p), (s), (t). Read (R22) (SO10, SO31)`, verified: true },
];

/** R8: registered vendors repair and maintain the plant free for 5 years from commissioning (CMC). */
export const PMSG_CMC_RULES: readonly SoRule<{ years: number }>[] = [
  { from: '2024-02-13', value: { years: 5 }, source: `${MNRE} 7(d). Read (R22) (SO15)`, verified: true },
];

/** R10: ALMM List-II (cells) for PM Surya Ghar CFA installations commissioned from this date (a hint on the install check). */
export const ALMM_CELL_RULES: readonly SoRule<{ list: 'list1_2' }>[] = [
  { from: '2026-06-01', value: { list: 'list1_2' }, source: 'ALMM List-II for CFA installations; Give It Up exempt till 31 Mar 2027 (S) (SO14)', verified: false },
];

/** R16: DISCOM fees paid in the customer's name, recovered at actual, are pure-agent lines (Rule 33). */
export const DISCOM_FEE_RULES: readonly SoRule<{ charge_head_id: 'rule33' }>[] = [
  { from: '2017-07-01', value: { charge_head_id: 'rule33' }, source: 'Rule 33 CGST Rules, existing R8 / R14 pure-agent rows (SO18)', verified: false },
];

/* ── R22-B ── */
/* ── R22-C ── */

/** SO16: a renewal after the free CMC is a paid AMC (a hint on the CMC view; the bill takes the SAC typed). */
export const CMC_RENEWAL_HINTS: readonly SoRule<{ rate: number }>[] = [
  { from: '2017-07-01', value: { rate: 18 }, source: 'Paid AMC after the free CMC: 18 %, SAC typed (SO16)', verified: false },
];
/* ── R22-D ── */
