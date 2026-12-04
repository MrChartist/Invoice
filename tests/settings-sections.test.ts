/**
 * UX-L4: Settings in eight sections. Every older `?tab=` id keeps working: it lands on the section that now holds its
 * content (and opens that part), every `/settings?tab=` link in the app resolves, and the moved settings are drawn
 * exactly once in their new home.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SETTINGS_TABS, settingsSection } from '../src/pages/page-tabs.ts';

const root = join(import.meta.dirname, '..');
const src = (p: string) => readFileSync(join(root, 'src', p), 'utf8');

const SECTIONS = ['business', 'defaults', 'items', 'features', 'display', 'data', 'security', 'advanced'];

/** The ids Settings had before UX-L4, and where each lands now (section, part opened). */
const OLD: Record<string, [string, string | undefined]> = {
  business: ['business', undefined],
  items: ['items', undefined],
  fields: ['advanced', 'fields'],
  defaults: ['defaults', undefined],
  features: ['features', undefined],
  data: ['data', undefined],
  activity: ['advanced', 'activity'],
  security: ['security', undefined],
};

test('eight sections, in the owner-approved order', () => {
  assert.deepEqual(SETTINGS_TABS.filter((t) => !('in' in t)).map((t) => t.id), SECTIONS);
});

test('every old tab id redirects to the section that now holds its content', () => {
  for (const [id, [tab, fold]] of Object.entries(OLD)) {
    assert.deepEqual(settingsSection(id), fold ? { tab, fold } : { tab }, `?tab=${id}`);
  }
  for (const id of SECTIONS) assert.equal(settingsSection(id)?.tab, id, `?tab=${id} is its own section`);
  assert.equal(settingsSection('nope'), null);
  assert.equal(settingsSection(null), null);
});

test('old ids keep their role rule (a viewer still cannot reach custom fields)', () => {
  const need = Object.fromEntries(SETTINGS_TABS.map((t) => [t.id, t.need]));
  assert.equal(need.fields, 'settings.manage');
  assert.equal(need.activity, 'view');
  assert.equal(need.defaults, 'settings.manage');
  assert.equal(need.data, 'data.restore');
  assert.equal(need.features, 'view');
  assert.equal(need.items, 'master.edit');
});

test('every /settings?tab= link in src resolves to a section', () => {
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.(ts|tsx)$/.test(f)) files.push(p);
    }
  };
  walk(join(root, 'src'));
  let n = 0;
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(/\/settings\?tab=([a-z]+)/g)) {
      n++;
      assert.ok(settingsSection(m[1]), `${f}: /settings?tab=${m[1]} does not resolve`);
    }
  }
  assert.ok(n > 30, `read ${n} links`);
});

test('moved settings are drawn once, in their new section', () => {
  const page = src('pages/Settings.tsx');
  const block = (id: string) => {
    const i = page.indexOf(`{tab === '${id}' && (`);
    assert.ok(i > 0, `section ${id} has a block`);
    const next = page.indexOf('{tab === ', i + 10);
    return page.slice(i, next > 0 ? next : undefined);
  };
  // Business type, modules and packs: only under What I use (the Shop mode copy under Defaults is gone).
  assert.ok(!page.includes('ShopModePanel'), 'no Shop mode panel left in Settings');
  assert.match(src('components/settings/FeaturesPanel.tsx'), /reachT\('businessType'\)[\s\S]*applyBusinessType/);
  assert.doesNotMatch(block('defaults'), /KeysSwitch|CurrencyRatesPanel|FeaturesPanel/);
  // Display: language, theme and display prefs (out of Security and Defaults).
  assert.match(block('display'), /LanguageSwitch[\s\S]*AppearanceCard[\s\S]*DisplayPanel/);
  assert.doesNotMatch(src('components/settings/DefaultsPanel.tsx').split('export function AppearanceCard')[0], /useTheme\(\)/);
  assert.equal((page.match(/<DisplayPanel/g) ?? []).length, 1);
  // Advanced: custom fields, currency rates, Tally keys, activity log; the old ids open their part.
  const adv = block('advanced');
  for (const x of ['<Fold id="fields"', 'CurrencyRatesPanel', 'KeysSwitch', '<Fold id="activity"', 'ActivityPanel', 'CustomFieldsPanel']) assert.ok(adv.includes(x), `Advanced draws ${x}`);
  // Invoice defaults: numbering / due days / terms (DefaultsPanel), payment terms, reminders, interest.
  for (const x of ['DefaultsPanel', 'PaymentTermsPanel', 'ReminderSchedulePanel', 'LateFeeSettings']) assert.ok(block('defaults').includes(x), `Invoice defaults draws ${x}`);
  // Backup & companies: the encrypted backup card moved here from Security.
  assert.match(block('data'), /EncryptedBackupCard/);
  assert.doesNotMatch(src('components/security/SecurityPanel.tsx').split('export function EncryptedBackupCard')[0], /<EncryptedBackup /);
});

test('every section has its help topic and a Ctrl+K title', async () => {
  const { TOPICS } = await import('../src/lib/help/topics-settings.ts');
  const ids = new Set(TOPICS.map((x) => x.id));
  for (const t of SETTINGS_TABS) assert.ok(ids.has(`settings:${t.id}`), `settings:${t.id}`);
  const titles = src('i18n/areas/discover-r6-tabs.ts');
  for (const t of SETTINGS_TABS) assert.ok(titles.includes(`'settings.${t.id}':`), `Ctrl+K title settings.${t.id}`);
});
