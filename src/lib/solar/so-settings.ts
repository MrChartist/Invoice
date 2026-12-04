/**
 * R22-A1: the company object `mrchartist_inv_solar_settings` (SAC / HSN, price basis, milestones, CMC terms; B–D add
 * theirs). Owner only (`settings.manage`), audited on save, synced as a singleton, backed up. Absent = nothing solar, so
 * existing companies see no change; `soDefaultsFor` fills what is not stored when the desk reads it, so picking the
 * profile writes nothing here. Keys this package does not know (B–D sub-fields) are kept as stored.
 */
import './so-registry';
import { DB_PREFIX, getJson, setJson } from '../storage';
import { requireAccess } from '../access';
import { audit } from '../audit';
import type { SolarKind, SolarSettings, SoStage } from '../../types/solar-r22';
import { SO_OBJECTS } from './so-shared';

export const SOLAR_SETTINGS_KEY = `${DB_PREFIX}${SO_OBJECTS.settings}`;

export function readSolarSettings(): SolarSettings {
  const r = getJson<SolarSettings | null>(SOLAR_SETTINGS_KEY, null);
  return r && typeof r === 'object' ? r : {};
}

/** Typical days a stage waits before the job shows "stuck" (a hint; the owner changes them). */
export const SO_STUCK_DAYS: Readonly<Partial<Record<SoStage, number>>> = { survey: 7, feasibility: 15, agreement: 15, material: 15, installed: 10, portal_upload: 7, inspection: 30, net_meter: 30, commissioned: 15, token: 15, cfa_credited: 30 };

/**
 * The profile's defaults (pure; a stored value wins): SAC 9954 (works contract / installation), HSN 8541 (modules),
 * homes typed GST inclusive and C&I exclusive, a 30 / 60 / 10 milestone plan, the 5-year / 2-visit CMC of 7(d).
 */
export const soDefaultsFor = (kind?: SolarKind, cur: SolarSettings = readSolarSettings()): Required<Pick<SolarSettings, 'svc_sac' | 'goods_hsn' | 'price_basis' | 'collect_after_subsidy' | 'milestones' | 'cmc_years' | 'cmc_visits' | 'stuck_days'>> & SolarSettings => ({
  svc_sac: '9954',
  goods_hsn: '8541',
  price_basis: kind === 'epc' ? 'exclusive' : 'inclusive',
  collect_after_subsidy: false,
  milestones: [{ label: 'Advance', pct: 30 }, { label: 'Material at site', pct: 60 }, { label: 'Commissioning', pct: 10 }],
  cmc_years: 5,
  cmc_visits: 2,
  stuck_days: { ...SO_STUCK_DAYS },
  ...cur,
});

/** Owner only: merge `patch` into the solar settings (audited). Milestones without a label or with a negative share are dropped. */
export function saveSolarSettings(patch: Partial<SolarSettings>): SolarSettings {
  requireAccess('settings.manage');
  const next: SolarSettings = { ...readSolarSettings(), ...patch, updated_at: new Date().toISOString() };
  if (next.milestones) next.milestones = next.milestones.filter((m) => m.label.trim() && m.pct >= 0).map((m) => ({ label: m.label.trim(), pct: m.pct }));
  setJson(SOLAR_SETTINGS_KEY, next);
  try {
    audit.record({ entity: 'settings', entity_id: SO_OBJECTS.settings, action: 'update', summary: `Solar settings: ${Object.keys(patch).join(', ')}` });
  } catch {
    /* logging never blocks */
  }
  return next;
}
