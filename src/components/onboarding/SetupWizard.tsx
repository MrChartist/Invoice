import { useState } from 'react';
import { ArrowLeft, ArrowRight, BriefcaseBusiness, Check, Factory, LayoutGrid, Store, Truck, Utensils, type LucideIcon } from 'lucide-react';
import { SYS, type SysColour } from '../ui/sys-colour';
import { Modal } from '../ui/Modal';
import { GstinInput } from '../ui/GstinInput';
import { ImageSlot } from '../settings/ProfileEditor';
import { TEMPLATES } from '../templates/registry';
import { INDIAN_STATES } from '../../lib/india-states';
import { localDb } from '../../lib/localDb';
import { WIZARD_STEPS, answersFrom, stepProblem, wizardDraft, type WizardAnswers } from '../../lib/onboarding';
import { ACCOUNTANT_CARD, GROUP_CARDS, WIZARD_GROUPS, cardOf, groupOf, kindStateFrom, pickCard, pickKind, wizardSettings, type CardId, type KindPick, type KindState, type Picked, type SearchEntry, type WizardGroup } from '../../lib/onboarding-kinds'; // UX-L5
import { SEARCH_AREAS, entryLabel, searchKinds } from './kind-search';
import { LANGUAGES, isLang, setLanguage, useT } from '../../i18n';
import { setupT } from '../../i18n/areas/setup';
import { reachT } from '../../i18n/areas/reach';
import { frT } from '../../i18n/areas/first-run';
import { SHOP_MODE_EVENT, type BusinessType } from '../../lib/shop-mode';
import { PROF_PROFILES } from '../../lib/shop-presets';
import { ServiceKindPicker } from '../services-r10/ServiceKindPicker'; // R10 (SV-A1)
import { AgriKindPicker } from '../agri/AgriKindPicker'; // R12 (AG-A1)
import { agPickT } from '../../i18n/areas/agri-r12-pick';
import { MfgKindPicker } from '../mfg/MfgKindPicker'; // R13 (MF-A1)
import { mfPickT } from '../../i18n/areas/mfg-r13a-pick';
import { ProfKindPicker } from '../prof/ProfKindPicker'; // R14 (PS-A1)
import { TravelKindPicker } from '../travel/TravelKindPicker'; // R15-B1
import { ManpowerKindPicker } from '../manpower/ManpowerKindPicker'; // R17-A1
import { SocietyKindPicker } from '../society/SocietyKindPicker'; // R18-A1
import { hsPickT } from '../../i18n/areas/society-r18a-pick';
import { LogisticsKindPicker } from '../logistics/LogisticsKindPicker'; // R19-A1
import { lgPickT } from '../../i18n/areas/logistics-r19a-pick';
import { FuelKindPicker } from '../fuel/FuelKindPicker'; // R21-A1
import { SolarKindPicker } from '../solar/SolarKindPicker'; // R22-A1
import { validateUdyam } from '../../lib/msme';
import { svPickT } from '../../i18n/areas/services-r10-pick';
import { ConstructionKindPicker } from '../construction/ConstructionKindPicker'; // R11 (CN-A1)
import { cnPickT } from '../../i18n/areas/construction-r11-pick';
import { TradeKindPicker } from '../trade/TradeKindPicker'; // R8-C (TR-C5)
import { RetailKindPicker } from '../retail-r9/RetailKindPicker';
import { pickT } from '../../i18n/areas/retail-r9-pick'; // R9 (RT-A1)
import { trT } from '../../i18n/areas/trade-r8c';
import { startDemoCompany, useDemoPending } from './demo-company';
import { companiesSupported } from '../../lib/companies';
import { discoverT } from '../../i18n/areas/discover-r6';
import { applyTallyAnswer } from '../../lib/keys/nav-actions'; // R20-D4
import { navT } from '../../i18n/areas/keys-r20d';
import controls from '../../styles/controls.module.css';
import styles from './SetupWizard.module.css';
import { SelectField } from '../ui/SelectField';

/** Suggested starting designs (the full gallery stays in the editor and Design Studio). */
const PICKS = ['classic_orange', 'corporate_navy', 'minimal_clean', 'modern_teal', 'freelancer_light', 'tech_startup', 'retail_receipt', 'gst_tax_invoice'];

const GROUP_LOOK: Readonly<Record<WizardGroup, readonly [LucideIcon, SysColour]>> = {
  shop: [Store, 'green'], food: [Utensils, 'orange'], trade: [Truck, 'teal'], services: [BriefcaseBusiness, 'blue'], making: [Factory, 'indigo'], other: [LayoutGrid, 'purple'],
};
function GroupTile({ group }: { group: WizardGroup }) {
  const [Icon, colour] = GROUP_LOOK[group];
  return <i className={`tile ${SYS[colour]}`} aria-hidden="true"><Icon size={20} /></i>;
}

const KIND_STEP = WIZARD_STEPS.indexOf('kind');
const BUSINESS_STEP = WIZARD_STEPS.indexOf('business');

const FRESH = 'fresh';

export interface SetupWizardProps {
  open: boolean;
  /** `finished` = saved (true, or the route to open next, e.g. '/pos' for a kirana counter); false = skipped. */
  onClose: (finished: boolean | string) => void;
}

/**
 * First-run setup: what you do (UX-L5: six group cards + search, then the kinds under the chosen group), then four
 * short steps that fill the active sender profile. The choice of kind is pure (`lib/onboarding-kinds.ts`).
 */
export function SetupWizard({ open, onClose }: SetupWizardProps) {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<WizardAnswers>(() => answersFrom(localDb.settings.activeProfile(), localDb.template.get()));
  const [error, setError] = useState('');
  const [from, setFrom] = useState(''); // where the records are now: '' = not answered (R20-D4: 'Tally' also turns the Tally keys on)
  // Shop mode (8H) and every profile picker (R8-C … R22-A1): one state holding the old wizard's fields.
  const [k, setK] = useState<KindState>(() => kindStateFrom(localDb.settings.get()));
  // UX-L5: the step-1 group (null = none yet, or the accountant link) and the search box.
  const [group, setGroup] = useState<WizardGroup | null>(() => groupOf(cardOf(k)));
  const [query, setQuery] = useState('');
  const [, setLoaded] = useState(0);
  const { lang } = useT();
  const upd = (patch: Partial<KindState>) => setK((s) => ({ ...s, ...patch }));
  const apply = (p: Picked) => {
    setK(p.state);
    if (p.templateId) setA((prev) => ({ ...prev, templateId: p.templateId! }));
    setError('');
  };
  const choose = (pk: KindPick) => apply(pickKind(k, pk));
  const card = cardOf(k);
  const [demoBusy, setDemoBusy] = useState(false);
  // "Explore with sample data instead": a separate Demo company (when this browser supports companies).
  const exploreDemo = () => {
    setDemoBusy(true);
    try {
      // QA-3 F20: keep what was typed for the user's own company (still not set up, so the wizard returns prefilled).
      // (R6-B4: sample data only ever goes to a separate Demo company; a browser without one gets none.)
      const draft = companiesSupported() ? wizardDraft(localDb.settings.get(), a) : null;
      if (draft) localDb.settings.save(draft);
      // F27: the company left behind is labelled with the typed business name, not "Main business".
      if (!startDemoCompany(a.companyName.trim() || undefined)) throw new Error(discoverT('sampleNoCompanies'));
    } catch (err) {
      setError((err as Error).message);
      setDemoBusy(false);
    }
  };
  const current = WIZARD_STEPS[step];
  useDemoPending(onClose);
  const last = step === WIZARD_STEPS.length - 1;
  const set = (patch: Partial<WizardAnswers>) => {
    setA((prev) => ({ ...prev, ...patch }));
    setError('');
  };

  /** "I am an accountant, show everything": CA / full accounting, straight to the business details. */
  const accountant = () => {
    apply(pickCard(k, ACCOUNTANT_CARD));
    setGroup(null);
    setQuery('');
    setStep(BUSINESS_STEP);
  };
  const openGroup = (g: WizardGroup) => {
    setGroup(g);
    setError('');
    setStep(KIND_STEP);
  };
  /** A search hit: its card (and kind) exactly as if clicked, then the kinds screen with it chosen. */
  const pickEntry = (e: SearchEntry) => {
    const g = groupOf(e.card);
    if (!g) return accountant();
    const p = pickCard(k, e.card);
    const q = e.kind ? pickKind(p.state, e as KindPick) : p;
    apply({ state: q.state, templateId: q.templateId ?? p.templateId });
    setQuery('');
    openGroup(g);
  };
  const onQuery = (v: string) => {
    setQuery(v);
    // Hindi typed on an English device: fetch the Hindi labels once, then search them too.
    if (/[ऀ-ॿ]/.test(v)) void Promise.all(SEARCH_AREAS.map((t) => t.load())).then(() => setLoaded((n) => n + 1)).catch(() => undefined);
  };
  const hits = current === 'start' && query.trim() ? searchKinds(query) : [];

  const back = () => {
    setError('');
    setStep((s) => (current === 'business' && !group ? 0 : s - 1));
  };

  const next = () => {
    if (current === 'start') {
      if (!group) return setError(frT('pickGroup'));
      return openGroup(group);
    }
    if (current === 'kind' && (!group || !GROUP_CARDS[group].includes(card))) return setError(frT('pickCard'));
    const problem = stepProblem(current, a);
    if (problem) return setError(problem);
    if (!last) return setStep((s) => s + 1);
    try {
      const { saved, landing, r } = wizardSettings(localDb.settings.get(), a, k);
      const { mfg, agri, svc, prof, travel, manpower, cons, retail } = r;
      if (mfg && k.mfUdyam.no.trim() && validateUdyam(k.mfUdyam.no)) return setError(validateUdyam(k.mfUdyam.no));
      localDb.settings.save(saved);
      if (mfg) void import('../../lib/mfg/mf-profile').then((m) => m.applyMfgSwitches(mfg, k.mfSub || undefined)).catch(() => undefined);
      if (agri) void import('../../lib/agri/ag-profile').then((m) => m.applyAgriSwitches(agri)).catch(() => undefined);
      if (svc) void import('../../lib/services/sv-profile').then((m) => m.applyServiceSwitches(svc)).catch(() => undefined);
      if (prof) void import('../../lib/prof/ps-profile').then((m) => { m.applyProfSwitches(prof, k.pfSub || undefined, k.pfIds); m.writeFirmForm(k.pfForm as 'proprietorship'); }).catch(() => undefined);
      if (travel) void import('../../lib/travel/tv-profile').then((m) => m.applyTravelSwitches(travel, k.tvBsp)).catch(() => undefined);
      if (manpower) void Promise.all([import('../../lib/manpower/mp-settings'), import('../../lib/prof/ps-profile')]).then(([m, p]) => { m.applyManpowerDefaults(manpower); p.writeFirmForm(k.mpForm as 'proprietorship'); }).catch(() => undefined);
      if (cons) void import('../../lib/construction/cn-profile').then((m) => m.applyConstructionSwitches(cons, { government: k.cnGov })).catch(() => undefined);
      if (retail) void import('../../lib/retail/rt-profile').then((m) => m.applyRetailSwitches(retail)).catch(() => undefined);
      window.dispatchEvent(new Event(SHOP_MODE_EVENT));
      localDb.template.set(a.templateId);
      applyTallyAnswer(from ? from === 'Tally' : null);
      onClose(!from || from === FRESH ? landing : `/settings?tab=data&import=${from === 'Tally' ? 'tally' : '1'}`);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const skip = () => {
    try {
      localDb.settings.save({ ...localDb.settings.get(), onboarded: true });
    } catch {
      /* the wizard simply shows again next time */
    }
    onClose(false);
  };

  /** One old card on the kinds screen (its click is the old step 1's). */
  const renderCard = (c: CardId) => {
    const radio = (label: string, hint: string, data?: Record<string, string>) => (
      <button key={c} type="button" role="radio" aria-checked={card === c} className={styles.shopCard} onClick={() => apply(pickCard(k, c))} {...data}>
        <strong>{label}</strong>
        <span>{hint}</span>
      </button>
    );
    switch (c) {
      case 'agri': return radio(agPickT('card'), agPickT('cardHint'), { 'data-wizard-agri-card': '' }); // R12 (AG-A1): not a business type, its kind writes one
      case 'mfg': return radio(mfPickT('card'), mfPickT('cardHint'), { 'data-wizard-mfg-card': '' }); // R13 (MF-A1): its kind writes `manufacturer`
      case 'society': return radio(hsPickT('card'), hsPickT('cardHint')); // R18-A1: its kind writes `nonprofit` (or `services` for an agency)
      case 'logistics': return radio(lgPickT('card'), lgPickT('cardHint'), { 'data-wizard-logistics-card': '' }); // R19-A1: its kind writes `transport`
      case 'fuel': return <FuelKindPicker key={c} card={{ on: card === 'fuel', pick: () => apply(pickCard(k, 'fuel')) }} value={k.fu.kind} onPick={(v) => upd({ fu: { on: true, kind: v } })} cardClass={styles.shopCard} />; // R21-A1: its kind writes `kirana`
      case 'solar': return <SolarKindPicker key={c} card={{ on: card === 'solar', pick: () => apply(pickCard(k, 'solar')) }} value={k.so} onPick={(v) => upd({ so: { on: true, ...v } })} cardClass={styles.shopCard} />; // R22-A1: its kind writes `contractor`
      default: return radio(reachT(`type.${c as BusinessType}`), reachT(`hint.${c as BusinessType}`));
    }
  };
  /** A kind picker shows under its card while that card is chosen on this group's screen. */
  const under = (c: CardId) => card === c && !!group && GROUP_CARDS[group].includes(c);

  return (
    <Modal
      open={open}
      onClose={skip}
      size="md"
      title={current === 'start' ? reachT('title.shop') : current === 'kind' ? frT('title.kind') : setupT(`title.${current}`)}
      subtitle={setupT('stepOf', { n: step + 1, total: WIZARD_STEPS.length })}
      footer={
        <div className={styles.footer}>
          <button type="button" className={controls.btnGhost} onClick={skip}>
            {setupT('skip')}
          </button>
          <span className={styles.spacer} />
          {step > 0 && (
            <button type="button" className={controls.btnOutline} onClick={back}>
              <ArrowLeft size={16} /> {setupT('back')}
            </button>
          )}
          <button type="button" className={controls.btnPrimary} onClick={next}>
            {last ? <><Check size={16} /> {setupT('finish')}</> : <>{setupT('next')} <ArrowRight size={16} /></>}
          </button>
        </div>
      }
    >
      <div className={styles.steps} aria-hidden="true">
        {WIZARD_STEPS.map((s, i) => (
          <span key={s} className={i <= step ? `${styles.dot} ${styles.dotDone}` : styles.dot} />
        ))}
      </div>

      <form
        className={styles.body}
        onSubmit={(e) => {
          e.preventDefault();
          if (hits.length) return pickEntry(hits[0]); // Enter in the search box takes the best match
          next();
        }}
      >
        {current === 'business' && (
          <>
            <label className={controls.field}>
              <span className={controls.label}>{setupT('nameOnInvoices')}</span>
              <input className={controls.input} autoFocus value={a.companyName} onChange={(e) => set({ companyName: e.target.value })} placeholder={setupT('namePh')} />
            </label>
            <label className={controls.field}>
              <span className={controls.label}>{setupT('address')}</span>
              <textarea className={controls.textarea} rows={2} value={a.companyAddress} onChange={(e) => set({ companyAddress: e.target.value })} placeholder={setupT('addressPh')} />
            </label>
            <div className={controls.row}>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('city')}</span>
                <input className={controls.input} value={a.city} onChange={(e) => set({ city: e.target.value })} />
              </label>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('pin')}</span>
                <input className={controls.input} inputMode="numeric" maxLength={6} value={a.pin} onChange={(e) => set({ pin: e.target.value.replace(/\D/g, '') })} />
              </label>
            </div>
            <div className={controls.row}>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('phone')}</span>
                <input className={controls.input} type="tel" value={a.companyPhone} onChange={(e) => set({ companyPhone: e.target.value })} />
              </label>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('email')}</span>
                <input className={controls.input} type="email" value={a.companyEmail} onChange={(e) => set({ companyEmail: e.target.value })} />
              </label>
            </div>
          </>
        )}

        {current === 'start' && (
          <>
            <label className={controls.field}>
              <span className={controls.label}>{lang === 'en' ? `${reachT('language')} / भाषा` : reachT('language')}</span>
              <SelectField className={controls.select} value={lang} onChange={(e) => isLang(e.target.value) && void setLanguage(e.target.value).catch(() => undefined)}>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code} lang={l.code}>{l.native}</option>)}
              </SelectField>
            </label>
            {/* UX-L5: the search jumps to the right kind ("pharmacy", "petrol pump", "society", "CA" …, Hindi words too) */}
            <label className={controls.field}>
              <span className={controls.label}>{frT('find')}</span>
              <input className={controls.input} type="search" value={query} onChange={(e) => onQuery(e.target.value)} placeholder={frT('findPh')} autoComplete="off" data-wizard-search />
            </label>
            {query.trim() && (hits.length ? (
              <ul className={styles.hits} data-wizard-hits>
                {hits.map((e) => {
                  const [t, key] = entryLabel(e);
                  const g = groupOf(e.card);
                  return (
                    <li key={e.id}>
                      <button type="button" className={styles.shopCard} onClick={() => pickEntry(e)} data-wizard-hit={e.id}>
                        <strong>{t(key)}</strong>
                        <span>{g ? frT(`group.${g}`) : frT('accountant')}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : <p className={controls.hint} role="status">{frT('noMatch')}</p>)}
            <div className={styles.groupGrid} role="radiogroup" aria-label={reachT('title.shop')}>
              {WIZARD_GROUPS.map((g) => (
                <button key={g} type="button" role="radio" aria-checked={group === g} className={styles.groupCard} onClick={() => openGroup(g)} data-wizard-group={g} data-autofocus={g === WIZARD_GROUPS[0] || undefined}>
                  <GroupTile group={g} />
                  <strong>{frT(`group.${g}`)}</strong>
                  <span>{frT(`groupHint.${g}`)}</span>
                </button>
              ))}
            </div>
            <p className={styles.links}>
              <button type="button" className={controls.link} onClick={accountant} data-wizard-accountant>{frT('accountant')}</button>
            </p>
            {/* QA-3 F20: the demo choice belongs on the first step, before any required field (UX-L5: one short line). */}
            <p className={styles.links}>
              <button type="button" className={controls.link} onClick={exploreDemo} disabled={demoBusy} data-wizard-demo>{frT('demo')}</button>
              <span className={controls.hint}>{frT('demoHint')}</span>
            </p>
          </>
        )}

        {current === 'kind' && group && (
          <>
            <p className={controls.hint}>{frT('kindLede')}</p>
            <div className={styles.shopGrid} role="radiogroup" aria-label={frT(`group.${group}`)} data-wizard-cards={group}>
              {GROUP_CARDS[group].map(renderCard)}
            </div>
            {under('logistics') && (
              <div className={controls.field} data-wizard-logistics>
                <span className={controls.label}>{lgPickT('title')}</span>
                <LogisticsKindPicker value={k.lgPick} onPick={(v) => upd({ lgPick: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('society') && (
              <div className={controls.field}>
                <span className={controls.label}>{hsPickT('title')}</span>
                <SocietyKindPicker value={k.hsKind} onPick={(v) => upd({ hsKind: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('mfg') && (
              <div className={controls.field} data-wizard-mfg>
                <span className={controls.label}>{mfPickT('title')}</span>
                <span className={controls.hint}>{mfPickT('lede')}</span>
                <MfgKindPicker value={k.mfKind} onPick={(v) => (v ? choose({ card: 'mfg', kind: v }) : upd({ mfKind: '' }))} sub={k.mfSub} onSub={(v) => upd({ mfSub: v })} udyam={k.mfUdyam} onUdyam={(v) => upd({ mfUdyam: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('agri') && (
              <div className={controls.field} data-wizard-agri>
                <span className={controls.label}>{agPickT('title')}</span>
                <span className={controls.hint}>{agPickT('lede')}</span>
                <AgriKindPicker value={k.agKind} onPick={(v) => (v ? choose({ card: 'agri', kind: v }) : upd({ agKind: '' }))} mill={k.agMill} onMill={(v) => upd({ agMill: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('wholesale') && (
              <div className={controls.field} data-wizard-trade>
                <span className={controls.label}>{trT('tradeTitle')}</span>
                <span className={controls.hint}>{trT('tradeLede')}</span>
                <TradeKindPicker value={k.tradeKind} onPick={(v) => upd({ tradeKind: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('kirana') && (
              <div className={controls.field} data-wizard-retail>
                <span className={controls.label}>{pickT('retailTitle')}</span>
                <span className={controls.hint}>{pickT('retailLede')}</span>
                <RetailKindPicker value={k.retailKind} onPick={(v) => (v ? choose({ card: 'kirana', kind: v }) : upd({ retailKind: '' }))} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('contractor') && (
              <div className={controls.field} data-wizard-construction>
                <span className={controls.label}>{cnPickT('title')}</span>
                <span className={controls.hint}>{cnPickT('lede')}</span>
                <ConstructionKindPicker value={k.cnKind} onPick={(v) => (v ? choose({ card: 'contractor', kind: v }) : upd({ cnKind: '' }))} government={k.cnGov} onGovernment={(v) => upd({ cnGov: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
              </div>
            )}
            {under('services') && (
              <div className={controls.field} data-wizard-service>
                <span className={controls.label}>{svPickT('title')}</span>
                <span className={controls.hint}>{svPickT('lede')}</span>
                <ServiceKindPicker value={k.svKind} onPick={(v) => (v ? choose({ card: 'services', kind: v }) : upd({ svKind: '' }))} pharmacy={k.svPharmacy} onPharmacy={(v) => upd({ svPharmacy: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />
                {k.svKind === 'professional' && <ProfKindPicker value={k.pfKind} onPick={(v) => { upd({ pfKind: v }); const t = v ? PROF_PROFILES[v].templateId : undefined; if (t) set({ templateId: t }); }} sub={k.pfSub} onSub={(v) => upd({ pfSub: v })} form={k.pfForm} onForm={(v) => upd({ pfForm: v })} ids={k.pfIds} onIds={(v) => upd({ pfIds: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />}
                {k.svKind === 'travel' && <TravelKindPicker value={k.tvKind} onPick={(v) => upd({ tvKind: v })} bsp={k.tvBsp} onBsp={(v) => upd({ tvBsp: v })} alsoTravel={k.tvAlso} onAlsoTravel={(v) => upd({ tvAlso: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />}
                {k.svKind === 'manpower' && <ManpowerKindPicker value={k.mpKind} onPick={(v) => upd({ mpKind: v })} form={k.mpForm} onForm={(v) => upd({ mpForm: v })} gridClass={styles.shopGrid} cardClass={styles.shopCard} />}
              </div>
            )}
          </>
        )}

        {current === 'gst' && (
          <>
            <div className={styles.choice} role="radiogroup" aria-label={setupT('gstAria')}>
              <button type="button" role="radio" aria-checked={a.gstRegistered} className={a.gstRegistered ? controls.btnPrimary : controls.btnOutline} onClick={() => set({ gstRegistered: true })}>
                {setupT('haveGstin')}
              </button>
              <button type="button" role="radio" aria-checked={!a.gstRegistered} className={!a.gstRegistered ? controls.btnPrimary : controls.btnOutline} onClick={() => set({ gstRegistered: false })}>
                {setupT('notRegistered')}
              </button>
            </div>
            {a.gstRegistered ? (
              <div className={controls.field}>
                <label className={controls.label} htmlFor="wizard-gstin">GSTIN</label>
                <GstinInput id="wizard-gstin" value={a.companyGstin} onChange={(v) => set({ companyGstin: v })} onStateCode={(code) => set({ stateCode: code })} />
                <span className={controls.hint}>{setupT('stateFromGstin')}</span>
                <label className={controls.check}>
                  <input type="checkbox" checked={!!a.composition} onChange={(e) => set({ composition: e.target.checked })} /> {reachT('composition')}
                </label>
              </div>
            ) : (
              <label className={controls.field}>
                <span className={controls.label}>{setupT('stateReq')}</span>
                <SelectField className={controls.select} value={a.stateCode} onChange={(e) => set({ stateCode: e.target.value })}>
                  <option value="">{setupT('choose')}</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s.code} value={s.code}>{s.name}</option>
                  ))}
                </SelectField>
                <span className={controls.hint}>{setupT('noGstHint')}</span>
              </label>
            )}
          </>
        )}

        {current === 'payment' && (
          <>
            <label className={controls.field}>
              <span className={controls.label}>UPI ID</span>
              <input className={controls.input} value={a.upiId} onChange={(e) => set({ upiId: e.target.value.trim() })} placeholder="name@okhdfcbank" />
              <span className={controls.hint}>{setupT('upiHint')}</span>
            </label>
            <div className={controls.row}>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('bankName')}</span>
                <input className={controls.input} value={a.bankName} onChange={(e) => set({ bankName: e.target.value })} />
              </label>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('accountHolder')}</span>
                <input className={controls.input} value={a.accountName} onChange={(e) => set({ accountName: e.target.value })} placeholder={a.companyName} />
              </label>
            </div>
            <div className={controls.row}>
              <label className={controls.field}>
                <span className={controls.label}>{setupT('accountNumber')}</span>
                <input className={controls.input} inputMode="numeric" value={a.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} />
              </label>
              <label className={controls.field}>
                <span className={controls.label}>IFSC</span>
                <input className={controls.input} value={a.ifsc} onChange={(e) => set({ ifsc: e.target.value.toUpperCase() })} placeholder="HDFC0001234" />
              </label>
            </div>
            <p className={controls.hint}>{setupT('allOptional')}</p>
          </>
        )}

        {current === 'look' && (
          <>
            <ImageSlot
              label={setupT('logo')}
              hint={setupT('logoHint')}
              value={a.logo}
              maxDimension={480}
              onPick={(logo) => set({ logo })}
              onClear={() => set({ logo: '' })}
              onError={setError}
            />
            <div className={controls.field}>
              <span className={controls.label}>{setupT('design')}</span>
              <div className={styles.templates}>
                {TEMPLATES.filter((t) => PICKS.includes(t.id)).map((t) => (
                  <button key={t.id} type="button" className={styles.template} aria-pressed={a.templateId === t.id} onClick={() => set({ templateId: t.id })}>
                    {/* The swatch shows the template's own accent, which is data, not a theme colour. */}
                    <span className={styles.swatch} style={{ background: t.accent }} aria-hidden="true" />
                    {t.name}
                  </button>
                ))}
              </div>
              <span className={controls.hint}>{setupT('designsAvailable', { n: TEMPLATES.length })}</span>
            </div>
            <div className={controls.field}>
              <span className={controls.label} id="wizard-tally">{navT('qTally')}</span>
              <div className={styles.choice} role="radiogroup" aria-labelledby="wizard-tally">
                {[FRESH, 'Tally', 'Excel', 'Vyapar', 'Zoho', 'Busy', 'Marg'].map((v) => (
                  <button key={v} type="button" role="radio" aria-checked={from === v} className={from === v ? controls.btnPrimary : controls.btnOutline} onClick={() => setFrom(v)} data-wizard-from={v}>
                    {v === FRESH ? navT('qFresh') : v}
                  </button>
                ))}
              </div>
              <span className={controls.hint}>{navT('qHint')}</span>
            </div>
            <div className={controls.field}>
              <button type="button" className={controls.btnOutline} onClick={exploreDemo} disabled={demoBusy}>
                {reachT('demoCta')}
              </button>
              <span className={controls.hint}>{reachT('demoHint')}</span>
            </div>
          </>
        )}

        {error && (
          <p className={controls.error} role="alert">
            {error}
          </p>
        )}
        <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
      </form>
    </Modal>
  );
}
