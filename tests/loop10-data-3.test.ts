/**
 * Loop 10, batch 3, lane `data`: backups of several companies on one device (6.20).
 *
 * Each company is its own database, so its backups must be its own too: a folder backup of one company
 * must never overwrite (same file name, same day) or rotate away (retention) another company's backup
 * in the same folder, and one company's "last backup" must not make another's scheduled backup look
 * done (it would then never run).
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { resetStorage } from './helpers/shim.ts';
import { pinCompany } from '../src/lib/company-registry.ts';
import { backupFilename, getLastBackup as backupLast, markBackupDone } from '../src/lib/backup.ts';
import { filesToDelete, getLastBackup, isBackupFile, recordBackup, shouldBackup } from '../src/lib/auto-backup-schedule.ts';
import { getLastBackup as notifLast } from '../src/lib/notifications.ts';
import { collectAppData } from '../src/lib/storage.ts';

const DAY = new Date('2026-12-03T06:00:00Z');

test('each company writes its own backup file name; the main company keeps the old one', () => {
  pinCompany('default');
  const main = backupFilename(DAY);
  const mainEnc = backupFilename(DAY, true);
  assert.equal(main, 'mrchartist-invoice-backup-2026-12-03.json');
  pinCompany('b2c4');
  const other = backupFilename(DAY);
  const otherEnc = backupFilename(DAY, true);
  assert.notEqual(other, main);
  assert.notEqual(otherEnc, mainEnc);
  assert.match(other, /2026-12-03\.json$/);
  pinCompany('c9');
  assert.notEqual(backupFilename(DAY), other);
  pinCompany(null);
});

test('folder rotation keeps to the open company: another company’s files are never deleted', () => {
  const day = (d: string, co: string) => {
    pinCompany(co);
    const n = backupFilename(new Date(`${d}T06:00:00Z`));
    pinCompany(null);
    return n;
  };
  const mainFiles = ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01'].map((d) => day(d, 'default'));
  const otherFiles = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map((d) => day(d, 'b2c4'));
  const all = [...mainFiles, ...otherFiles, 'notes.json'];

  pinCompany('b2c4');
  assert.equal(isBackupFile(otherFiles[0]), true);
  assert.equal(isBackupFile(mainFiles[0]), false);
  assert.deepEqual(filesToDelete(all, 2), otherFiles.slice(0, 2).reverse());
  pinCompany('default');
  assert.equal(isBackupFile(otherFiles[0]), false);
  assert.deepEqual(filesToDelete(all, 2), mainFiles.slice(0, 2).reverse());
  pinCompany(null);
});

test('"last backup" is kept per company and never travels in a backup', () => {
  resetStorage();
  pinCompany('default');
  recordBackup(DAY);
  assert.equal(getLastBackup(), DAY.toISOString());

  pinCompany('b2c4');
  // The main company's backup says nothing about this one: its daily backup is still due.
  assert.equal(getLastBackup(), null);
  assert.equal(backupLast(), null);
  assert.equal(notifLast(), null);
  assert.equal(shouldBackup(getLastBackup(), new Date(DAY.getTime() + 3_600_000), 'daily'), true);
  const later = new Date(DAY.getTime() + 7_200_000);
  markBackupDone(later);
  assert.equal(getLastBackup(), later.toISOString());
  assert.equal(notifLast(), later.toISOString());
  // Device-local: not part of the company's data (backup / sync / restore).
  assert.equal(Object.keys(collectAppData()).some((k) => k.includes('last_backup')), true); // the main key, left out by backup.ts
  assert.equal(Object.keys(collectAppData()).some((k) => k.includes('b2c4')), false);

  pinCompany('default');
  assert.equal(getLastBackup(), DAY.toISOString());
  pinCompany(null);
});
