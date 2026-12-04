/**
 * Round 22 (solar) table registrations that live in first-paint maps. `TABLE_ACTIONS` (access.ts) and
 * `WATCHED_TABLES` (audit-edits.ts) ship with the shell, so the Round 22 rows are added here, at runtime, by a lazy
 * chunk (the R19 `lg-registry.ts` / R21 `fu-registry.ts` pattern; first-paint budget 0). Every module that writes a
 * Round 22 table imports this file for its side effect (`import './so-registry'`), and so do the lazy writers that touch
 * every table: the folder-sync engine (`sync-engine.ts`) and the recycle bin (`trust/recycle-bin.ts`). This file stays a
 * lazy leaf outside the `f-solar` family (`familyRe(…, 'so-registry')`). A registers EVERY Round 22 table in one commit
 * (PRD §6); a table a cut drops stays registered and unused. `tests/so-registry.test.ts` pins both maps and the importers.
 */
import { TABLE_ACTIONS, type AccessAction } from '../access';
import { WATCHED_TABLES, type WatchedTable } from '../audit-edits';

/** Role needed to write each Round 22 table / object (`requireTableWrite`). */
export const SO_TABLE_ACTIONS: Readonly<Record<string, AccessAction>> = {
  solar_settings: 'settings.manage',
  solar_jobs: 'doc.create',
  solar_work_orders: 'doc.create', // R22-D
};

/** Audited tables (every row change logged; deletes go to the recycle bin). `solar_settings` is audited on save. */
export const SO_WATCHED: Readonly<Record<string, WatchedTable>> = {
  solar_jobs: { entity: 'invoice', label: 'Solar job' },
  solar_work_orders: { entity: 'invoice', label: 'KUSUM work order' }, // R22-D
};

/** Idempotent: adds the rows once (never overwrites a row another module set). */
export function registerSolarTables(): void {
  const actions = TABLE_ACTIONS as Record<string, AccessAction | readonly AccessAction[]>;
  const watched = WATCHED_TABLES as Record<string, WatchedTable>;
  for (const [t, a] of Object.entries(SO_TABLE_ACTIONS)) if (!actions[t]) actions[t] = a;
  for (const [t, w] of Object.entries(SO_WATCHED)) if (!watched[t]) watched[t] = w;
}

registerSolarTables();
