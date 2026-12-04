/**
 * Round 22 (solar) shared names — one place for the tables, objects, packs and stage order of R22-A … R22-D, so B–D
 * build on the names A registered (backup, sync, open-export schema, rights, audit labels). Round 22 adds no series:
 * jobs are not numbered documents, bills use the existing series. Data only; no imports. See docs/features/solar-r22.md.
 */
import type { SoStage } from '../../types/solar-r22';

/** Company tables (`mrchartist_inv_<table>`): backed up, synced, audited, rights in `so-registry.ts`. */
export const SO_TABLES = {
  // R22-A: rooftop / EPC / pump jobs (dated by `date`, the booking date)
  jobs: 'solar_jobs',
  // R22-D: PM-KUSUM work orders (registered by A, PRD §6; unused until D)
  workOrders: 'solar_work_orders',
} as const;

/** Company objects (singletons). */
export const SO_OBJECTS = {
  settings: 'solar_settings', // R22-A: SAC / HSN, price basis, milestones, CMC terms (B–D: theirs)
} as const;

/** The Round 22 packs (`industry-packs.ts`): switched on by the solar profile, never by a business type. */
export const SO_PACKS = ['solar', 'kusum'] as const;

/** The date field each dated table is synced / period-locked by (mirrors the `sync-engine.ts` DATED rows). */
export const SO_DATED: Readonly<Record<string, string>> = { solar_jobs: 'date', solar_work_orders: 'date' };

/** A2: the stages of a rooftop job in order (dates out of this order show a hint, never a block). */
export const SO_STAGES = ['survey', 'feasibility', 'agreement', 'material', 'installed', 'portal_upload', 'inspection', 'net_meter', 'commissioned', 'token', 'cfa_credited'] as const satisfies readonly SoStage[];

/* ── R22-B ── */
/* ── R22-C ── */
/** C1: the installation checklist (typed ticks): earthing, lightning arrester, ACDB, DCDB, geo-tagged photos. */
export const SO_CHECKS = ['earthing', 'la', 'acdb', 'dcdb', 'photos'] as const;
/** C4: voucher class and the two ledgers of the optional CMC provision (SO15). */
export const SO_CMC = { cls: 'CMC provision', expense: 'CMC expense', provision: 'Provision for CMC' } as const;
/* ── R22-D ── */
