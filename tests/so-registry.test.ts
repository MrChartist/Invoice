/**
 * Round 22 shared registrations (R22-A): the runtime registry adds every Round 22 table (D's included) to the
 * first-paint maps, which carry none themselves; the tables and the settings object are backed up and in the open
 * export; dated tables are synced by their date; every writer, the sync engine and the recycle bin import the registry;
 * Round 22 adds no series.
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { TABLE_ACTIONS } from '../src/lib/access.ts';
import { WATCHED_TABLES } from '../src/lib/audit-edits.ts';
import { SO_TABLE_ACTIONS, SO_WATCHED } from '../src/lib/solar/so-registry.ts';
import { SO_DATED, SO_OBJECTS, SO_PACKS, SO_TABLES } from '../src/lib/solar/so-shared.ts';
import { TABLE_MEANING } from '../src/lib/trust/open-export-schema.ts';
import { BACKUP_RECORD_TABLES } from '../src/lib/backup.ts';
import { PACK_IDS } from '../src/lib/industry-packs.ts';

const src = (f: string) => readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
const TABLES = Object.values(SO_TABLES) as string[];

test('R22-A registers every Round 22 table: rights, audit labels, backup, open export — at runtime only', () => {
  assert.deepEqual(SO_TABLE_ACTIONS, { solar_settings: 'settings.manage', solar_jobs: 'doc.create', solar_work_orders: 'doc.create' });
  for (const [t, a] of Object.entries(SO_TABLE_ACTIONS)) assert.equal(TABLE_ACTIONS[t], a, t);
  assert.deepEqual(Object.keys(SO_WATCHED).sort(), [...TABLES].sort());
  assert.equal(WATCHED_TABLES.solar_jobs?.label, 'Solar job');
  assert.equal(SO_OBJECTS.settings, 'solar_settings');
  for (const t of [...TABLES, SO_OBJECTS.settings]) assert.ok(TABLE_MEANING[t], `${t} in the open export`);
  for (const t of TABLES) assert.ok(BACKUP_RECORD_TABLES.includes(t), `${t} backed up`);
  for (const f of ['lib/access.ts', 'lib/audit-edits.ts']) assert.ok(!/solar_jobs|solar_settings/.test(src(f)), `${f}: only at runtime`);
  for (const p of SO_PACKS) assert.ok(PACK_IDS.includes(p), p);
});

test('every writer, the sync engine and the recycle bin import the registry; dated tables synced by date; no series', () => {
  const lib = readdirSync(new URL('../src/lib/solar/', import.meta.url)).filter((f) => f.endsWith('.ts'));
  for (const f of lib) {
    const s = src(`lib/solar/${f}`);
    if (/\bsetTable\(|setJson\(/.test(s)) assert.match(s, /import '\.\/so-registry';/, `${f} writes a Round 22 table`);
  }
  assert.match(src('lib/sync-engine.ts'), /import '\.\/solar\/so-registry';/);
  assert.match(src('lib/trust/recycle-bin.ts'), /import '\.\.\/solar\/so-registry';/);
  const sync = src('lib/sync-engine.ts');
  for (const [t, d] of Object.entries(SO_DATED)) assert.ok(sync.includes(`[\`\${DB_PREFIX}${t}\`]: '${d}'`), `${t} dated by ${d}`);
  assert.ok(!/series_counters|nextSeriesNumber|recordSeries/.test(lib.map((f) => src(`lib/solar/${f}`)).join('\n')), 'Round 22 adds no series');
});
