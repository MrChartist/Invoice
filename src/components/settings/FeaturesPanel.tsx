import { lazy, Suspense, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Search, SlidersHorizontal, Store } from 'lucide-react';
import type { AppSettings } from '../../lib/localDb';
import { ALL_MODULES, type BusinessType, type ModuleId } from '../../lib/shop-mode';
import { PACK_IDS, activePacks, type PackId } from '../../lib/industry-packs';
import { FEATURE_ROWS, featureState, type FeatureRow, type FeatureSection } from '../../lib/features-catalog';
import { featureText } from './feature-text';
import { TradeKindPicker } from '../trade/TradeKindPicker'; // R8-C (TR-C5)
import { BUSINESS_TYPES, applyBusinessType, applyConstructionKind, applyRetailKind, applyServiceKind, applyTradeKind, isBusinessType } from '../../lib/shop-presets';
import { ServiceKindPicker } from '../services-r10/ServiceKindPicker'; // R10 (SV-A1)
import { AgriKindPicker } from '../agri/AgriKindPicker'; // R12 (AG-A1)
import { agPickT } from '../../i18n/areas/agri-r12-pick';
import { applyAgriKind, applyMfgKind } from '../../lib/shop-presets';
import { MfgKindPicker } from '../mfg/MfgKindPicker'; // R13 (MF-A1)
import { mfPickT } from '../../i18n/areas/mfg-r13a-pick';
import { svPickT } from '../../i18n/areas/services-r10-pick';
import { applyProfKind } from '../../lib/shop-presets';
import { ProfKindPicker } from '../prof/ProfKindPicker'; // R14 (PS-A1)
import { psPickT } from '../../i18n/areas/prof-r14a-pick';
import { applyTravelKind } from '../../lib/shop-presets';
import { TravelKindPicker } from '../travel/TravelKindPicker'; // R15-B1
import { tvT } from '../../i18n/areas/travel-r15b';
import { applyManpowerKind } from '../../lib/shop-presets';
import { ManpowerKindPicker } from '../manpower/ManpowerKindPicker'; // R17-A1
import { mpPickT } from '../../i18n/areas/manpower-r17a-pick';
import { applySocietyKind } from '../../lib/shop-presets'; // R18-A1
import { SocietyKindPicker } from '../society/SocietyKindPicker';
import { hsPickT } from '../../i18n/areas/society-r18a-pick';
import { applyLogisticsKind } from '../../lib/shop-presets'; // R19-A1
import { LogisticsKindPicker } from '../logistics/LogisticsKindPicker';
import { lgPickT } from '../../i18n/areas/logistics-r19a-pick';
import { applyFuelKind } from '../../lib/shop-presets'; // R21-A1
import { FuelKindPicker } from '../fuel/FuelKindPicker';
import { fuPickT } from '../../i18n/areas/fuel-r21a-pick';
import { applySolarKind } from '../../lib/shop-presets'; // R22-A1
import { SolarKindPicker } from '../solar/SolarKindPicker';
import { soPickT } from '../../i18n/areas/solar-r22a-pick';
import { ConstructionKindPicker } from '../construction/ConstructionKindPicker'; // R11 (CN-A1)
const ConstructionSettingsForm = lazy(() => import('../construction/ConstructionSettingsForm')); // R11 (CN-A1, PENDING #22)
import { DB_PREFIX, getJson } from '../../lib/storage';
import { cnPickT } from '../../i18n/areas/construction-r11-pick';
import { RetailKindPicker } from '../retail-r9/RetailKindPicker';
import { pickT } from '../../i18n/areas/retail-r9-pick'; // R9 (RT-A1)
import { trT } from '../../i18n/areas/trade-r8c';
import { can } from '../../lib/access';
import { useT } from '../../i18n';
import { discoverT } from '../../i18n/areas/discover-r6';
import { reachT } from '../../i18n/areas/reach';
import { setT } from '../../i18n/areas/settings';
import { SelectField } from '../ui/SelectField';
import { Fold } from './Fold';
import styles from './Settings.module.css';
import shop from './ShopModePanel.module.css'; // 8H shop-mode row layout (shared with Loans)
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';

interface Props {
  settings: AppSettings;
  onChange: (patch: Partial<AppSettings>) => void;
}

type DKey = Parameters<typeof discoverT>[0];

const SECTIONS: { id: FeatureSection; title: DKey }[] = [
  { id: 'modules', title: 'featModules' },
  { id: 'packs', title: 'featPacks' },
  { id: 'advanced', title: 'featAdvanced' },
];

/**
 * Settings → What I use (R6-B5, UX-L4): the single home of the business type (8H shop mode, formerly also under
 * Defaults), its kind pickers, and every module, industry pack and advanced option with who needs it, whether it is
 * on, and a switch (modules, packs — saved with the page's Save bar — and the pharma flag) or a link to where it is set.
 * On a phone the kind pickers and the three lists start folded.
 */
export default function FeaturesPanel({ settings, onChange }: Props) {
  useT();
  const owner = can('settings.manage');
  const [params] = useSearchParams();
  const [q, setQ] = useState(() => params.get('q') ?? ''); // Ctrl+K opens the tab filtered to one row
  const [tick, setTick] = useState(0);
  const [cnGov, setCnGov] = useState(() => getJson<{ government?: boolean } | null>(`${DB_PREFIX}construction_settings`, null)?.government === true); // R11
  const [busy, setBusy] = useState('');
  const [svPharmacy, setSvPharmacy] = useState(() => settings.service_kind === 'clinic' && activePacks(settings).includes('pharmacy')); // R10

  const modulesOn = useMemo(() => new Set<ModuleId>(Array.isArray(settings.modules) ? settings.modules : ALL_MODULES), [settings.modules]);
  const packsOn = activePacks(settings);
  const toggleModule = (m: ModuleId) => onChange({ modules: ALL_MODULES.filter((x) => (x === m ? !modulesOn.has(m) : modulesOn.has(x))) });
  const togglePack = (p: PackId) => onChange({ industry_packs: PACK_IDS.filter((x) => (x === p ? !packsOn.includes(p) : packsOn.includes(x))) });
  // 8H: the business type and its preset (moved here from Defaults → Shop mode).
  const pickType = (v: string) => {
    if (!v) return onChange({ business_type: undefined, modules: undefined });
    if (isBusinessType(v)) onChange(applyBusinessType(v as BusinessType));
  };

  const rows = useMemo(() => {
    void tick;
    const needle = q.trim().toLowerCase();
    return FEATURE_ROWS.map((row) => ({ row, ...featureText(row) })).filter((r) => !needle || `${r.title} ${r.who}`.toLowerCase().includes(needle));
  }, [q, tick]);

  const state = (row: FeatureRow): boolean | 'n/a' => featureState(row, settings);
  const action = (row: FeatureRow, on: boolean | 'n/a') => {
    const [kind, id] = row.id.split('.');
    if (owner && kind === 'mod') return <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => toggleModule(id as ModuleId)}>{discoverT(on ? 'featTurnOff' : 'featTurnOn')}</button>;
    if (owner && kind === 'pack') return <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => togglePack(id as PackId)}>{discoverT(on ? 'featTurnOff' : 'featTurnOn')}</button>;
    if (owner && row.toggle) {
      return (
        <button
          type="button"
          className={`${controls.btnOutline} ${controls.btnSm}`}
          disabled={busy === row.id}
          onClick={() => {
            setBusy(row.id);
            void row.toggle!(!on).catch(() => undefined).finally(() => {
              setBusy('');
              setTick((n) => n + 1);
            });
          }}
        >
          {discoverT(on ? 'featTurnOff' : 'featTurnOn')}
        </button>
      );
    }
    return <Link to={row.href} className={`${controls.btnGhost} ${controls.btnSm}`}>{discoverT('featOpen')}</Link>;
  };

  return (
    <div className={styles.panel} data-features-panel>
    <section className={surface.card} id="shop-mode">
      <div className={surface.cardHead}>
        <span className={surface.cardHeadIcon}>
          <Store size={16} aria-hidden="true" /> {reachT('businessType')}
        </span>
        {owner && Array.isArray(settings.modules) && (
          <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => onChange({ modules: undefined })}>
            {discoverT('featShowAll')}
          </button>
        )}
      </div>
      <div className={surface.cardBody}>
        <p className={surface.sectionNote}>{reachT('panelSub')}</p>
        {!owner && <p className={controls.hint} role="note">{discoverT('featReadOnly')}</p>}
        <div className={controls.row}>
          <label className={controls.field}>
            <span className={controls.label}>{reachT('businessType')}</span>
            <SelectField className={controls.select} value={settings.business_type ?? ''} disabled={!owner} onChange={(e) => pickType(e.target.value)}>
              <option value="">{reachT('notSet')}</option>
              {BUSINESS_TYPES.map((b) => (
                <option key={b} value={b}>{reachT(`type.${b}`)}</option>
              ))}
            </SelectField>
          </label>
          {owner && settings.business_type && settings.business_type !== 'full' && (
            <div className={shop.actions}>
              <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => onChange(applyBusinessType(settings.business_type!))}>
                {reachT('applyPreset')}
              </button>
            </div>
          )}
        </div>
        <Fold id="kinds" title={setT('kinds')} flat>
        {settings.business_type === 'wholesale' && (
          <div className={controls.field} data-features-trade>
            <span className={controls.label}>{trT('tradeTitle')}</span>
            <TradeKindPicker value={settings.trade_kind} custom disabled={!owner} onPick={(k) => onChange(k ? applyTradeKind(k) : { trade_kind: undefined })} />
          </div>
        )}
        {settings.business_type === 'kirana' && (
          <div className={controls.field} data-features-retail>
            <span className={controls.label}>{pickT('retailTitle')}</span>
            <RetailKindPicker
              value={settings.retail_kind}
              custom
              disabled={!owner}
              onPick={(k) => {
                if (!k) return onChange({ retail_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyRetailKind(k, { registered }));
                // The profile's switches (retail checks; pharma for a medical store) apply at once — they only turn checks on.
                void import('../../lib/retail/rt-profile').then((m) => m.applyRetailSwitches(k)).catch(() => undefined);
              }}
            />
          </div>
        )}
        {settings.business_type === 'contractor' && (
          <div className={controls.field} data-features-construction>
            <span className={controls.label}>{cnPickT('title')}</span>
            <ConstructionKindPicker
              value={settings.construction_kind}
              custom
              disabled={!owner}
              government={cnGov}
              onGovernment={(on) => {
                setCnGov(on);
                const k = settings.construction_kind;
                if (on && k) void import('../../lib/construction/cn-profile').then((m) => m.applyConstructionSwitches(k, { government: true })).catch(() => undefined);
              }}
              onPick={(k) => {
                if (!k) return onChange({ construction_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyConstructionKind(k, { registered }));
                // The profile's switches only add Works views and paper options; changing the profile deletes nothing.
                void import('../../lib/construction/cn-profile').then((m) => m.applyConstructionSwitches(k, { government: cnGov })).catch(() => undefined);
              }}
            />
            {/* Keyed by the profile: a new profile's switches show when the form is opened again. */}
            <Suspense fallback={null}><ConstructionSettingsForm key={settings.construction_kind ?? ''} disabled={!owner} /></Suspense>
          </div>
        )}
        {settings.business_type === 'services' && (
          <div className={controls.field} data-features-service>
            <span className={controls.label}>{svPickT('title')}</span>
            <ServiceKindPicker
              value={settings.service_kind}
              custom
              disabled={!owner}
              pharmacy={svPharmacy}
              onPharmacy={(on) => {
                setSvPharmacy(on);
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                if (settings.service_kind) onChange(applyServiceKind(settings.service_kind, { registered, pharmacy: on }));
              }}
              onPick={(k) => {
                if (!k) return onChange({ service_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyServiceKind(k, { registered, pharmacy: svPharmacy }));
                // The profile's switches only fill unset ones; changing the profile deletes nothing.
                void import('../../lib/services/sv-profile').then((m) => m.applyServiceSwitches(k)).catch(() => undefined);
              }}
            />
          </div>
        )}
        {/* R14 (PS-A1): "Professional profile" for every services company (+ Custom); the firm form is set in the wizard / annual pack */}
        {settings.business_type === 'services' && (
          <div className={controls.field} data-features-prof>
            <span className={controls.label}>{psPickT('title')}</span>
            <ProfKindPicker
              value={settings.prof_kind}
              custom
              disabled={!owner}
              sub={settings.prof_sub}
              onSub={(x) => settings.prof_kind && onChange({ prof_sub: x })}
              onPick={(k) => {
                if (!k) return onChange({ prof_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyProfKind(k, { registered, sub: settings.prof_sub, currentPacks: packsOn }) as Partial<typeof settings>);
                // The profile's switches only fill unset ones; changing the profile deletes nothing.
                void import('../../lib/prof/ps-profile').then((m) => m.applyProfSwitches(k, settings.prof_sub)).catch(() => undefined);
              }}
            />
          </div>
        )}
        {/* R15-B1: "Travel profile" for every services company (+ Custom); changing it deletes nothing */}
        {settings.business_type === 'services' && (
          <div className={controls.field} data-features-travel>
            <span className={controls.label}>{tvT('title')}</span>
            <TravelKindPicker
              value={settings.travel_kind}
              custom
              disabled={!owner}
              onPick={(k) => {
                if (!k) return onChange({ travel_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyTravelKind(k, { registered, currentPacks: packsOn }) as Partial<typeof settings>);
                void import('../../lib/travel/tv-profile').then((m) => m.applyTravelSwitches(k)).catch(() => undefined);
              }}
            />
          </div>
        )}
        {/* R17-A1: "Manpower profile" for every services company (+ Custom); changing it deletes nothing */}
        {settings.business_type === 'services' && (
          <div className={controls.field} data-features-manpower>
            <span className={controls.label}>{mpPickT('title')}</span>
            <ManpowerKindPicker
              value={settings.manpower_kind}
              custom
              disabled={!owner}
              onPick={(k) => {
                if (!k) return onChange({ manpower_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applyManpowerKind(k, { registered, currentPacks: packsOn }) as Partial<typeof settings>);
                void import('../../lib/manpower/mp-settings').then((m) => m.applyManpowerDefaults(k)).catch(() => undefined);
              }}
            />
          </div>
        )}
        {/* R18-A1: "Society profile" for every non-profit and services company (+ Custom); changing it deletes nothing */}
        {(settings.business_type === 'nonprofit' || settings.business_type === 'services' || !!settings.society_kind) && (
          <div className={controls.field} data-features-society>
            <span className={controls.label}>{hsPickT('title')}</span>
            <SocietyKindPicker
              value={settings.society_kind}
              custom
              disabled={!owner}
              onPick={(k) => {
                if (!k) return onChange({ society_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                onChange(applySocietyKind(k, { registered, currentPacks: Array.isArray(settings.industry_packs) ? packsOn : [] }) as Partial<typeof settings>); // explicit packs only: the type's implied donations pack is not carried
              }}
            />
          </div>
        )}
        {/* R19-A1: "Logistics profile" for every transport company (+ Custom); the ticks follow the packs; changing it deletes nothing */}
        {(settings.business_type === 'transport' || !!settings.logistics_kind) && (
          <div className={controls.field} data-features-logistics>
            <span className={controls.label}>{lgPickT('title')}</span>
            <LogisticsKindPicker
              value={{ kind: settings.logistics_kind ?? '', extra: packsOn.filter((p): p is 'courier' | 'warehouse' => p === 'courier' || p === 'warehouse'), lorries: Array.isArray(settings.industry_packs) && packsOn.includes('transport') }}
              custom
              disabled={!owner}
              onPick={(v) => {
                if (!v.kind) return onChange({ logistics_kind: undefined });
                const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
                const keep = (Array.isArray(settings.industry_packs) ? packsOn : []).filter((p) => !['transport', 'customs', 'courier', 'warehouse'].includes(p)); // the picker decides these four
                onChange(applyLogisticsKind(v.kind, { registered, ownLorries: v.lorries, extra: v.extra, currentPacks: keep }) as Partial<typeof settings>);
              }}
            />
          </div>
        )}
        {/* R21-A1: "Fuel profile" for every kirana company (+ Custom); the packs follow the kind; changing it deletes nothing */}
        {(settings.business_type === 'kirana' || !!settings.fuel_kind) && (
          <div className={controls.field} data-features-fuel>
            <span className={controls.label}>{fuPickT('title')}</span>
            <FuelKindPicker value={settings.fuel_kind ?? ''} custom disabled={!owner} onPick={(k) => onChange(k ? (applyFuelKind(k, { currentPacks: (Array.isArray(settings.industry_packs) ? packsOn : []).filter((p) => p !== 'fuel' && p !== 'lpg') }) as Partial<typeof settings>) : { fuel_kind: undefined })} />
          </div>
        )}
        {/* R22-A1: "Solar profile" for every contractor company (+ Custom); the packs follow the kind; changing it deletes nothing */}
        {(settings.business_type === 'contractor' || !!settings.solar_kind) && (
          <div className={controls.field} data-features-solar>
            <span className={controls.label}>{soPickT('title')}</span>
            <SolarKindPicker
              value={{ kind: settings.solar_kind ?? '', pumps: packsOn.includes('kusum') }}
              custom
              disabled={!owner}
              onPick={(v) => onChange(v.kind ? (applySolarKind(v.kind, { pumps: v.pumps, currentPacks: Array.isArray(settings.industry_packs) ? packsOn : [] }) as Partial<typeof settings>) : { solar_kind: undefined })}
            />
          </div>
        )}
        {/* R12 (AG-A1): "Agriculture profile" for every company (a trader may add cold storage, a kirana inputs) */}
        <div className={controls.field} data-features-agri>
          <span className={controls.label}>{agPickT('title')}</span>
          <AgriKindPicker
            value={settings.agri_kind}
            custom
            disabled={!owner}
            mill={settings.mill_kind}
            onMill={(m) => settings.agri_kind === 'mill' && onChange({ mill_kind: m as typeof settings.mill_kind })}
            onPick={(k) => {
              if (!k) return onChange({ agri_kind: undefined });
              const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
              onChange(applyAgriKind(k, { registered, mill_kind: settings.mill_kind, currentPacks: packsOn }) as Partial<typeof settings>);
              // The profile's switches only fill unset ones; changing the profile deletes nothing.
              void import('../../lib/agri/ag-profile').then((m) => m.applyAgriSwitches(k)).catch(() => undefined);
            }}
          />
        </div>
        {/* R13 (MF-A1): "Manufacturing profile" for every company (a trader who assembles may turn on the shop floor only) */}
        <div className={controls.field} data-features-mfg>
          <span className={controls.label}>{mfPickT('title')}</span>
          <MfgKindPicker
            value={settings.mfg_kind}
            custom
            disabled={!owner}
            sub={settings.mfg_sub}
            onSub={(x) => settings.mfg_kind && onChange({ mfg_sub: x as typeof settings.mfg_sub })}
            onPick={(k) => {
              if (!k) return onChange({ mfg_kind: undefined });
              const registered = Boolean(settings.profiles?.find((p) => p.id === settings.activeProfileId)?.companyGstin?.trim());
              onChange(applyMfgKind(k, { registered, sub: settings.mfg_sub, currentPacks: packsOn }) as Partial<typeof settings>);
              // The profile's switches only fill unset ones; changing the profile deletes nothing.
              void import('../../lib/mfg/mf-profile').then((m) => m.applyMfgSwitches(k, settings.mfg_sub)).catch(() => undefined);
            }}
          />
        </div>
        </Fold>
      </div>
    </section>

    <section className={surface.card} aria-labelledby="features-title">
      <div className={surface.cardHead}>
        <span className={surface.cardHeadIcon} id="features-title">
          <SlidersHorizontal size={16} aria-hidden="true" /> {discoverT('featTitle')}
        </span>
      </div>
      <div className={surface.cardBody}>
        <p className={surface.sectionNote}>{discoverT('featSub')}</p>
        <label className={controls.field} style={{ maxWidth: 360 }}>
          <span className={controls.label}>
            <Search size={14} aria-hidden="true" /> {discoverT('featSearch')}
          </span>
          <input className={controls.input} type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {rows.length === 0 && <p className={controls.hint}>{discoverT('featNoMatch', { q: q.trim() })}</p>}
        {SECTIONS.map((sec) => {
          const list = rows.filter((r) => r.row.section === sec.id);
          if (!list.length) return null;
          return (
            <Fold key={sec.id} id={sec.id} title={`${discoverT(sec.title)} (${list.length})`} flat open={q.trim() ? true : undefined}>
            <div className={surface.tableWrap}>
              <table className={surface.table} aria-label={discoverT(sec.title)}>
                <tbody>
                  {list.map(({ row, title, who }) => {
                    const on = state(row);
                    return (
                      <tr key={row.id} data-feature={row.id}>
                        <td>
                          <strong>{title}</strong>
                          <br />
                          <small>{who}</small>
                        </td>
                        <td>
                          <span className={`${surface.badge} ${on === true ? surface.badgePaid : surface.badgeDraft}`}>
                            {on === 'n/a' ? discoverT('featNa') : on ? discoverT('featOn') : discoverT('featOff')}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>{action(row, on)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            </Fold>
          );
        })}
      </div>
    </section>
    </div>
  );
}
