import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { Building2, Check, Copy, Database, Layers, ListPlus, Package, Plus, Save, ShieldCheck, SlidersHorizontal, Star, Trash2, Accessibility } from 'lucide-react';
import { Page } from '../components/ui/Page';
import { Avatar } from '../components/ui/Avatar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/useToast';
import { useT } from '../i18n';
import '../i18n/en-pages'; // page strings (5.4)
import { setT } from '../i18n/areas/settings';
import { syncT } from '../i18n/areas/sync';
import { secT } from '../i18n/areas/security';
import { intT } from '../i18n/areas/interest';
import { SETTINGS_TABS, settingsSection, type SettingsTab } from './page-tabs'; // R6-B1, UX-L4
import { LanguageSwitch } from '../components/ui/LanguageSwitch';
import { ProfileEditor } from '../components/settings/ProfileEditor';
import { AppearanceCard, DefaultsPanel } from '../components/settings/DefaultsPanel';
import { Fold } from '../components/settings/Fold';
import { CatalogPanel } from '../components/settings/CatalogPanel';
import { PricingPanel } from '../components/settings/PricingPanel';
import { LateFeeSettings } from '../components/interest';
import { DataPanel } from '../components/settings/DataPanel';
import { EncryptedBackupCard, SecurityPanel } from '../components/security/SecurityPanel';
import { CompaniesPanel } from '../components/companies/CompaniesPanel';
import { AutoBackupPanel } from '../components/pwa/AutoBackupPanel';
import { can as canDo, type AccessAction } from '../lib/access';
import { blankProfile, localDb, type AppSettings } from '../lib/localDb';
import { SHOP_MODE_EVENT } from '../lib/shop-mode';
import { checkGstin } from '../lib/gstin';
import { isValidIfsc, isValidPan, isValidUpi } from '../lib/validators';
import type { SenderProfile } from '../types/invoice';
import controls from '../styles/controls.module.css';
import surface from '../styles/surface.module.css';
import styles from '../components/settings/Settings.module.css';
import tabs from '../styles/tabs.module.css';
import page from '../styles/page.module.css';
import { errText } from '../i18n/lib-msg';

// The activity log is only needed on its own tab, so it stays out of the Settings chunk.
const CustomFieldsPanel = lazy(() => import('../components/custom-fields/CustomFieldsPanel').then((m) => ({ default: m.CustomFieldsPanel })));
// Folder sync (5.7): the panel brings the whole sync engine, so it loads only on the Data tab.
const SyncPanel = lazy(() => import('../components/sync/SyncPanel').then((m) => ({ default: m.SyncPanel })));
// The 8H masters (currency rates) load with the Advanced section only (UX-L4; the business type lives in What I use).
const CurrencyRatesPanel = lazy(() => import('../components/settings/CurrencyRatesPanel').then((m) => ({ default: m.CurrencyRatesPanel })));
const ActivityPanel = lazy(() => import('../components/audit/ActivityPanel').then((m) => ({ default: m.ActivityPanel })));
const DisplayPanel = lazy(() => import('../components/settings/DisplayPanel')); // R2-C6 (Display & language, UX-L4)
// R2-A: payment terms / settlement settings and the reminder schedule, loaded with Invoice defaults.
const PaymentTermsPanel = lazy(() => import('../components/settings/PaymentTermsPanel'));
const ReminderSchedulePanel = lazy(() => import('../components/settings/ReminderSchedulePanel'));

// R6-B5: Settings → What I use (business type, every module, pack and advanced option in one list) — its own chunk.
const FeaturesPanel = lazy(() => import('../components/settings/FeaturesPanel'));
const KeysSwitch = lazy(() => import('../components/keys/KeysHost').then((m) => ({ default: m.KeysSwitch }))); // R20-A1: the Tally keys switch (one row)
const RetailChecks = lazy(() => import('../components/retail-r9/rt-a-hub').then((m) => ({ default: m.RetailChecks }))); // R9 (RT-A2)

type Tab = SettingsTab;
type Section = Exclude<Tab, 'fields' | 'activity'>;

// R6-B1: the ids, labels and roles live in page-tabs.ts (Ctrl+K indexes them); the icons stay here. UX-L4: eight
// sections; the rows with `in` (older ids) are not drawn in the strip, `settingsSection` sends them to their section.
const TAB_ICON: Record<Section, typeof Building2> = {
  business: Building2,
  defaults: SlidersHorizontal,
  items: Package,
  features: Layers,
  display: Accessibility,
  data: Database,
  security: ShieldCheck,
  advanced: ListPlus,
};
const ALL_TABS: { id: Section; label: () => string; icon: typeof Building2; need: AccessAction }[] = SETTINGS_TABS.flatMap((t) =>
  'in' in t ? [] : [{ id: t.id, need: t.need, label: () => setT(t.label), icon: TAB_ICON[t.id] }],
);
/** May this role open the part an older id points at (custom fields are owner-only)? */
const partAllowed = (id: string | undefined): boolean => !id || canDo(SETTINGS_TABS.find((t) => t.id === id)?.need ?? 'view');

/** The first problem that should block saving, or '' when the profile is fine. */
function profileProblem(p: SenderProfile): string {
  if (!p.companyName.trim()) return setT('errName');
  if (p.companyGstin && !checkGstin(p.companyGstin).valid) return setT('errGstin');
  if (p.pan && !isValidPan(p.pan)) return setT('errPan');
  if (p.ifsc && !isValidIfsc(p.ifsc)) return setT('errIfsc');
  if (p.upiId && !isValidUpi(p.upiId)) return setT('errUpi');
  return '';
}

export function Settings() {
  const { notify, toastNode } = useToast();
  const { t } = useT();
  const [params] = useSearchParams();
  const { hash } = useLocation();
  // The signed-in user only changes at the PIN screen, which unmounts this page.
  const [TABS] = useState(() => ALL_TABS.filter((t) => canDo(t.need)));
  /** UX-L4: `?tab=<id>` (old ids too) → its section and the part to open; `#<part>` names a part directly. */
  const land = (id: string | null, anchor: string) => {
    const to = settingsSection(id);
    const part = to?.fold ?? (anchor.replace(/^#/, '') || undefined);
    return to && TABS.some((x) => x.id === to.tab) && partAllowed(to.fold) ? { tab: to.tab as Section, part } : null;
  };
  const [tab, setTab] = useState<Section>(() => land(params.get('tab'), hash)?.tab ?? TABS[0].id);
  const [part, setPart] = useState<string | undefined>(() => land(params.get('tab'), hash)?.part);
  // R6-B2: a link to another section while Settings is open (the sidebar, Ctrl+K, a notification) switches the section.
  const urlTab = params.get('tab');
  const [seenTab, setSeenTab] = useState(`${urlTab}${hash}`);
  if (`${urlTab}${hash}` !== seenTab) {
    setSeenTab(`${urlTab}${hash}`);
    const to = land(urlTab, hash);
    if (to) {
      setTab(to.tab);
      setPart(to.part);
    }
  }
  // UX-L4: open the part a link names (a fold `fold-<id>`, or an anchor such as `#export` inside one) and scroll to it.
  useEffect(() => {
    if (!part) return;
    const go = () => {
      const el = document.getElementById(`fold-${part}`) ?? document.getElementById(part);
      for (let d = el?.closest('details'); d; d = d.parentElement?.closest('details')) d.open = true;
      el?.scrollIntoView?.({ block: 'start' });
    };
    const t = [window.setTimeout(go, 80), window.setTimeout(go, 600)]; // lazy parts (the export card) draw a little later
    return () => t.forEach((x) => window.clearTimeout(x));
  }, [tab, part]);
  useEffect(() => {
    document.getElementById(`settings-tab-${tab}`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [tab]);
  const pick = (id: Section) => {
    setTab(id);
    setPart(undefined);
  };
  const [settings, setSettings] = useState<AppSettings>(() => localDb.settings.get());
  const [editingId, setEditingId] = useState(() => localDb.settings.get().activeProfileId);
  const [dirty, setDirty] = useState(false);
  const [deleting, setDeleting] = useState<SenderProfile | null>(null);

  const editing = useMemo(
    () => settings.profiles.find((p) => p.id === editingId) ?? settings.profiles[0],
    [settings.profiles, editingId],
  );

  // Warn before a refresh/close throws away unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const patchSettings = (patch: Partial<AppSettings>) => {
    setSettings((s) => ({ ...s, ...patch }));
    setDirty(true);
  };

  const patchProfile = (patch: Partial<SenderProfile>) => {
    setSettings((s) => ({ ...s, profiles: s.profiles.map((p) => (p.id === editing.id ? { ...p, ...patch } : p)) }));
    setDirty(true);
  };

  const addProfile = () => {
    const fresh = blankProfile();
    setSettings((s) => ({ ...s, profiles: [...s.profiles, fresh] }));
    setEditingId(fresh.id!);
    setDirty(true);
  };

  const removeProfile = (id: string) => {
    setSettings((s) => {
      const profiles = s.profiles.filter((p) => p.id !== id);
      return { ...s, profiles, activeProfileId: s.activeProfileId === id ? profiles[0].id! : s.activeProfileId };
    });
    setEditingId((cur) => (cur === id ? settings.profiles.find((p) => p.id !== id)!.id! : cur));
    setDirty(true);
  };

  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    pick(TABS[next].id);
    document.getElementById(`settings-tab-${TABS[next].id}`)?.focus();
  };

  const duplicateProfile = () => {
    const copy: SenderProfile = { ...blankProfile(), ...editing, id: blankProfile().id, companyName: setT('copySuffix', { name: editing.companyName || setT('untitled') }) };
    setSettings((s) => ({ ...s, profiles: [...s.profiles, copy] }));
    setEditingId(copy.id!);
    setDirty(true);
  };

  const save = () => {
    for (const p of settings.profiles) {
      const problem = profileProblem(p);
      if (problem) {
        setEditingId(p.id!);
        setTab('business');
        // UX-L4: open the folded group that holds the field (GSTIN / PAN under Tax, IFSC / UPI under Payment).
        const fold = !p.companyName.trim() ? '' : [setT('errIfsc'), setT('errUpi')].includes(problem) ? 'payment' : 'tax';
        if (fold) window.setTimeout(() => document.getElementById(`fold-${fold}`)?.setAttribute('open', ''), 50);
        return notify(problem, 'error');
      }
    }
    try {
      localDb.settings.save({ ...settings, onboarded: true });
      setSettings((s) => ({ ...s, onboarded: true }));
      setDirty(false);
      window.dispatchEvent(new Event(SHOP_MODE_EVENT)); // 8H: the sidebar re-reads the shop mode
      notify(t('settings.saved'));
    } catch (err) {
      notify(errText(err), 'error');
    }
  };

  const discard = () => {
    const fresh = localDb.settings.get();
    setSettings(fresh);
    setEditingId(fresh.activeProfileId);
    setDirty(false);
  };

  return (
    <Page
      title={t('settings.title')}
      subtitle={canDo('settings.manage') ? t('settings.subOwner') : t('settings.subOther')}
      actions={
        <div className={styles.langBox} title={t('settings.languageHint')}>
          <span className={styles.langLabel}>{t('common.language')}</span>
          <LanguageSwitch className={styles.langSwitch} />
        </div>
      }
    >


      <div className={page.sideNav}>
      <div className={`${tabs.tabStrip} ${tabs.tabStripSide}`} role="tablist" aria-label={setT('sections')} onKeyDown={onTabKey}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            id={`settings-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls="settings-panel"
            tabIndex={tab === id ? 0 : -1}
            className={tabs.tabItem}
            onClick={() => pick(id)}
          >
            <Icon size={16} aria-hidden="true" /> {label()}
          </button>
        ))}
      </div>

      <div id="settings-panel" role="tabpanel" aria-labelledby={`settings-tab-${tab}`} className={styles.panel}>
      {tab === 'business' && editing && (
        <div className={styles.layout}>
          <section className={surface.card}>
            <div className={surface.cardHead}>
              <span>{setT('profiles')}</span>
              <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={addProfile}>
                <Plus size={14} /> {setT('add')}
              </button>
            </div>
            <div className={styles.profileList}>
              {settings.profiles.map((p) => (
                <button key={p.id} type="button" className={styles.profileRow} aria-current={p.id === editing.id ? 'true' : undefined} onClick={() => setEditingId(p.id!)}>
                  <Avatar name={p.companyName || setT('newProfile')} size={29} square src={p.logo} />
                  <span className={styles.profileText}>
                    <strong>{p.companyName || setT('untitled')}</strong>
                    <span>{p.companyGstin || setT('noGstin')}</span>
                  </span>
                  {p.id === settings.activeProfileId && <Star size={14} fill="currentColor" color="var(--tint)" aria-label={setT('defaultProfile')} />}
                </button>
              ))}
            </div>
          </section>

          <section className={surface.card}>
            <div className={surface.cardHead}>
              <div className={styles.editorHead}>
                <span>{editing.companyName || setT('untitled')}</span>
                <div className={surface.pageActions}>
                  {editing.id === settings.activeProfileId ? (
                    <span className={styles.defaultTag}><Check size={12} aria-hidden="true" /> {setT('defaultProfile')}</span>
                  ) : (
                    <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => patchSettings({ activeProfileId: editing.id! })}>
                      <Star size={14} /> {setT('makeDefault')}
                    </button>
                  )}
                  <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={duplicateProfile}>
                    <Copy size={14} /> {setT('duplicate')}
                  </button>
                  {settings.profiles.length > 1 && (
                    <button type="button" className={controls.btnDanger} onClick={() => setDeleting(editing)} aria-label={setT('deleteProfile')}>
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className={surface.cardBody}>
              <p className={surface.sectionNote}>
                {setT('snapshotNote')}
              </p>
              <ProfileEditor profile={editing} onChange={patchProfile} onError={(m) => notify(m, 'error')} />
            </div>
          </section>
        </div>
      )}

      {tab === 'items' && (
        <>
          <CatalogPanel notify={notify} />
          <PricingPanel notify={notify} />
          <Suspense fallback={null}><RetailChecks notify={notify} /></Suspense>
        </>
      )}
      {tab === 'defaults' && (
        <>
          <DefaultsPanel settings={settings} onChange={patchSettings} />
          <Fold id="interest" title={intT('title')} dedupe>
            <LateFeeSettings
              profileId={settings.activeProfileId}
              profileName={settings.profiles.find((p) => p.id === settings.activeProfileId)?.companyName}
            />
          </Fold>
          {/* R2-A: payment terms master + settlement settings, reminder schedule & templates */}
          <Suspense fallback={null}>
            <PaymentTermsPanel notify={notify} />
            <ReminderSchedulePanel notify={notify} />
          </Suspense>
        </>
      )}
      {tab === 'features' && (
        <Suspense fallback={null}>
          <FeaturesPanel settings={settings} onChange={patchSettings} />
        </Suspense>
      )}
      {tab === 'display' && (
        <>
          <section className={surface.card} aria-labelledby="settings-language">
            <div className={surface.cardHead} id="settings-language">{t('common.language')}</div>
            <div className={surface.cardBody}>
              <LanguageSwitch />
              <p className={surface.sectionNote}>{t('settings.languageHint')}</p>
            </div>
          </section>
          <AppearanceCard />
          <Suspense fallback={null}><DisplayPanel /></Suspense>
        </>
      )}
      {tab === 'data' && (
        <>
          <DataPanel notify={notify}>
          {/* Roles (6.21): full backups and folder sync are owner-only (the library checks too). */}
          {canDo('data.backup') && (
            <Fold id="encrypted" title={secT('encryptedBackup')}>
              <EncryptedBackupCard notify={notify} />
            </Fold>
          )}
          {canDo('data.backup') && (
            <Fold id="auto" title={syncT('autoTitle')} dedupe>
              <AutoBackupPanel onNotify={notify} />
            </Fold>
          )}
          {canDo('settings.manage') && (
            <Fold id="sync" title={syncT('syncFolder')} dedupe>
              <Suspense fallback={null}>
                <SyncPanel notify={notify} />
              </Suspense>
            </Fold>
          )}
          <Fold id="companies" title={syncT('companiesTitle')} dedupe>
            <CompaniesPanel notify={notify} />
          </Fold>
          </DataPanel>
        </>
      )}
      {tab === 'security' && <SecurityPanel notify={notify} onLock={() => window.location.reload()} />}
      {tab === 'advanced' && (
        <>
          {canDo('settings.manage') && (
            <Fold id="fields" title={setT('tabFields')} dedupe>
              <Suspense fallback={null}>
                <CustomFieldsPanel notify={notify} />
              </Suspense>
            </Fold>
          )}
          {canDo('settings.manage') && (
            <Suspense fallback={null}>
              <CurrencyRatesPanel notify={notify} />
            </Suspense>
          )}
          <Suspense fallback={null}>
            <section className={surface.card} id="keys">
              <div className={surface.cardBody}>
                <KeysSwitch hint />
              </div>
            </section>
          </Suspense>
          <Fold id="activity" title={setT('tabActivity')} dedupe>
            <Suspense fallback={<p className={surface.sectionNote}>{setT('loadingActivity')}</p>}>
              <ActivityPanel />
            </Suspense>
          </Fold>
        </>
      )}

      </div>
      </div>

      {dirty && (
        <div className={styles.saveBar} role="region" aria-label={setT('unsavedRegion')}>
          <span>{t('settings.unsaved')}</span>
          <div className={styles.saveActions}>
            <button type="button" className={controls.btnOutline} onClick={discard}>{t('common.discard')}</button>
            <button type="button" className={controls.btnPrimary} onClick={save}>
              <Save size={16} /> {t('settings.save')}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!deleting}
        destructive
        title={setT('deleteProfileTitle')}
        message={setT('deleteProfileMsg', { name: deleting?.companyName || setT('untitled') })}
        confirmLabel={setT('deleteProfileBtn')}
        onConfirm={() => deleting && removeProfile(deleting.id!)}
        onClose={() => setDeleting(null)}
      />
      {toastNode}
    </Page>
  );
}
