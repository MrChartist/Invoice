/**
 * UX-L5 first run: the setup wizard's "What do you do?" choice, kept pure so it can be tested.
 *
 * Step 1 shows six group cards (Shop, Restaurant / hotel, Wholesale / trading, Services, Manufacturing, Something else)
 * and a search box; step 2 shows the old cards of the chosen group (13 business types + 6 special cards) and their
 * sub-kinds. Every old card keeps its exact click behaviour (`pickCard`) and the finish writes exactly what it wrote
 * before (`wizardSettings`, moved here unchanged from SetupWizard.tsx): tests/onboarding-kinds.test.ts walks every old
 * card and kind through the new path and compares the saved settings with the old code's.
 *
 * Lazy only (imported by the wizard), never by the Dashboard's first paint.
 */
import type { AppSettings } from './localDb';
import type { BusinessType } from './shop-mode';
import { activePacks } from './industry-packs';
import { applyAnswers, type WizardAnswers } from './onboarding';
import { normalizeUdyam } from './msme';
import {
  AGRI_KINDS, AGRI_PROFILES, BUSINESS_DEFAULTS, BUSINESS_TYPES, CONSTRUCTION_KINDS, CONSTRUCTION_PROFILES, FUEL_KINDS, LOGISTICS_KINDS, MANPOWER_KINDS, MANPOWER_LANDING, MFG_KINDS, MFG_PROFILES,
  PROF_KINDS, PROF_PROFILES, RETAIL_KINDS, RETAIL_PROFILES, SERVICE_KINDS, SERVICE_PROFILES, SOCIETY_KINDS, SOLAR_KINDS, TRADE_KINDS, TRADE_PROFILES, TRAVEL_KINDS, TRAVEL_LANDING,
  applyAgriKind, applyBusinessDefaults, applyConstructionKind, applyFuelKind, applyLogisticsKind, applyManpowerKind, applyMfgKind, applyProfKind, applyRetailKind, applyServiceKind, applySocietyKind,
  applySolarKind, applyTradeKind, applyTravelKind, fuelLanding, isAgriKind, isConstructionKind, isFuelKind, isLogisticsKind, isManpowerKind, isMfgKind, isProfKind, isRetailKind, isServiceKind,
  isSocietyKind, isSolarKind, isTradeKind, isTravelKind, logisticsLanding, societyLanding, solarLanding,
  type AgriKindId, type ConstructionKindId, type FuelKindId, type LogisticsKindId, type ManpowerKindId, type MfgKindId, type ProfKindId, type RetailKindId, type ServiceKindId, type SocietyKindId,
  type SolarKindId, type TradeKindId, type TravelKindId,
} from './shop-presets';
import type { ProfIds } from './prof/ps-profile';

/** The old step-1 cards: the 13 business types, then the six special cards (each writes a business type by its kind). */
export type CardId = BusinessType | 'agri' | 'mfg' | 'society' | 'logistics' | 'fuel' | 'solar';
export const SPECIAL_CARDS = ['agri', 'mfg', 'society', 'logistics', 'fuel', 'solar'] as const;
export const OLD_CARDS: readonly CardId[] = [...BUSINESS_TYPES, ...SPECIAL_CARDS];

/** The six step-1 groups and the old cards under each (CA / full accounting is the "I am an accountant" link). */
export const WIZARD_GROUPS = ['shop', 'food', 'trade', 'services', 'making', 'other'] as const;
export type WizardGroup = (typeof WIZARD_GROUPS)[number];
export const GROUP_CARDS: Readonly<Record<WizardGroup, readonly CardId[]>> = {
  shop: ['kirana', 'ecommerce', 'fuel'],
  food: ['restaurant', 'hotel'],
  trade: ['wholesale', 'transport', 'logistics'],
  services: ['services', 'institution'],
  making: ['manufacturer', 'mfg', 'agri', 'contractor', 'solar'],
  other: ['property', 'nonprofit', 'society'],
};
/** The accountant link's card: every module on. */
export const ACCOUNTANT_CARD: CardId = 'full';

export const groupOf = (card: CardId): WizardGroup | null => WIZARD_GROUPS.find((g) => GROUP_CARDS[g].includes(card)) ?? null;

type LgExtra = 'courier' | 'warehouse';

/** Everything the "What do you do?" screens hold (the old wizard's separate states, unchanged in meaning). */
export interface KindState {
  business: BusinessType;
  tradeKind: TradeKindId | '';
  retailKind: RetailKindId | '';
  cnKind: ConstructionKindId | '';
  cnGov: boolean;
  svKind: ServiceKindId | '';
  svPharmacy: boolean;
  pfKind: ProfKindId | '';
  pfSub: string;
  pfForm: string;
  pfIds: ProfIds;
  tvKind: TravelKindId | '';
  tvBsp: boolean;
  tvAlso: boolean;
  mpKind: ManpowerKindId | '';
  mpForm: string;
  agOn: boolean;
  agKind: AgriKindId | '';
  agMill: string;
  mfOn: boolean;
  mfKind: MfgKindId | '';
  mfSub: string;
  mfUdyam: { no: string; category: string };
  hsOn: boolean;
  hsKind: SocietyKindId | '';
  lgOn: boolean;
  lgPick: { kind: LogisticsKindId | ''; extra: LgExtra[]; lorries: boolean };
  fu: { on: boolean; kind: FuelKindId | '' };
  so: { on: boolean; kind: SolarKindId | ''; pumps: boolean };
}

/** The wizard's opening state, read from the stored settings (a draft left for the Demo company comes back). */
export function kindStateFrom(s: AppSettings): KindState {
  return {
    business: s.business_type ?? 'full',
    tradeKind: isTradeKind(s.trade_kind) ? (s.trade_kind as TradeKindId) : '',
    retailKind: isRetailKind(s.retail_kind) ? (s.retail_kind as RetailKindId) : '',
    cnKind: isConstructionKind(s.construction_kind) ? (s.construction_kind as ConstructionKindId) : '',
    cnGov: false,
    svKind: isServiceKind(s.service_kind) ? (s.service_kind as ServiceKindId) : '',
    svPharmacy: false,
    pfKind: isProfKind(s.prof_kind) ? (s.prof_kind as ProfKindId) : '',
    pfSub: s.prof_sub ?? '',
    pfForm: 'proprietorship',
    pfIds: {},
    tvKind: isTravelKind(s.travel_kind) ? (s.travel_kind as TravelKindId) : '',
    tvBsp: false,
    tvAlso: false,
    mpKind: isManpowerKind(s.manpower_kind) ? (s.manpower_kind as ManpowerKindId) : '',
    mpForm: 'proprietorship',
    agOn: isAgriKind(s.agri_kind),
    agKind: isAgriKind(s.agri_kind) ? (s.agri_kind as AgriKindId) : '',
    agMill: s.mill_kind ?? 'rice',
    mfOn: isMfgKind(s.mfg_kind),
    mfKind: isMfgKind(s.mfg_kind) ? (s.mfg_kind as MfgKindId) : '',
    mfSub: s.mfg_sub ?? '',
    mfUdyam: { no: '', category: 'MICRO' },
    hsOn: isSocietyKind(s.society_kind),
    hsKind: isSocietyKind(s.society_kind) ? (s.society_kind as SocietyKindId) : '',
    lgOn: isLogisticsKind(s.logistics_kind),
    lgPick: { kind: isLogisticsKind(s.logistics_kind) ? s.logistics_kind! : '', extra: [], lorries: false },
    fu: { on: isFuelKind(s.fuel_kind), kind: isFuelKind(s.fuel_kind) ? s.fuel_kind : '' },
    so: { on: isSolarKind(s.solar_kind), kind: isSolarKind(s.solar_kind) ? s.solar_kind : '', pumps: isSolarKind(s.solar_kind) && s.solar_kind === 'multi' && activePacks(s).includes('kusum') },
  };
}

/** The card shown as chosen (the special cards win over the business type they write). */
export function cardOf(s: KindState): CardId {
  if (s.lgOn) return 'logistics';
  if (s.hsOn) return 'society';
  if (s.mfOn) return 'mfg';
  if (s.agOn) return 'agri';
  if (s.fu.on && s.business === 'kirana') return 'fuel';
  if (s.so.on && s.business === 'contractor') return 'solar';
  return s.business;
}

/** A state change plus, when the choice suggests one, the invoice design (the old cards set it the same way). */
export interface Picked { state: KindState; templateId?: string }

const offAll = (s: KindState): KindState => ({ ...s, agOn: false, mfOn: false, hsOn: false, lgOn: false, fu: { on: false, kind: '' }, so: { on: false, kind: '', pumps: false } });

/** One old card's click, exactly as the old step 1 did it. */
export function pickCard(s: KindState, card: CardId): Picked {
  switch (card) {
    case 'agri': return { state: { ...s, agOn: true, mfOn: false, hsOn: false, lgOn: false } };
    case 'mfg': return { state: { ...s, mfOn: true, agOn: false, hsOn: false, lgOn: false } };
    case 'society': return { state: { ...s, hsOn: true, agOn: false, mfOn: false, lgOn: false } };
    case 'logistics': return { state: { ...s, lgOn: true, hsOn: false, agOn: false, mfOn: false, business: 'transport' }, templateId: 'gst_tax_invoice' };
    case 'fuel': {
      const p = pickCard(s, 'kirana');
      return { state: { ...p.state, retailKind: '', fu: { on: true, kind: '' } }, templateId: p.templateId };
    }
    case 'solar': {
      const p = pickCard(s, 'contractor');
      return { state: { ...p.state, cnKind: '', so: { on: true, kind: '', pumps: false } }, templateId: p.templateId };
    }
    default: return { state: { ...offAll(s), business: card }, templateId: BUSINESS_DEFAULTS[card].templateId };
  }
}

/** A sub-kind under a card (for `services`, `parent` names professional / travel / manpower). */
export interface KindPick { card: CardId; kind: string; parent?: ServiceKindId }

/** One sub-kind's click, as the old pickers did it (assumes its card is already chosen). */
export function pickKind(s: KindState, p: KindPick): Picked {
  const k = p.kind;
  switch (p.card) {
    case 'kirana': return { state: { ...s, retailKind: k as RetailKindId }, templateId: RETAIL_PROFILES[k as RetailKindId].templateId };
    case 'wholesale': return { state: { ...s, tradeKind: k as TradeKindId } };
    case 'contractor': return { state: { ...s, cnKind: k as ConstructionKindId }, templateId: CONSTRUCTION_PROFILES[k as ConstructionKindId].templateId };
    case 'services': {
      if (p.parent) {
        const up = pickKind(s, { card: 'services', kind: p.parent });
        if (p.parent === 'professional') return { state: { ...up.state, pfKind: k as ProfKindId }, templateId: PROF_PROFILES[k as ProfKindId].templateId ?? up.templateId };
        if (p.parent === 'travel') return { state: { ...up.state, tvKind: k as TravelKindId }, templateId: up.templateId };
        return { state: { ...up.state, mpKind: k as ManpowerKindId }, templateId: up.templateId };
      }
      return { state: { ...s, svKind: k as ServiceKindId }, templateId: SERVICE_PROFILES[k as ServiceKindId].templateId };
    }
    case 'agri': {
      const a = AGRI_PROFILES[k as AgriKindId];
      return { state: { ...s, agKind: k as AgriKindId, ...(a.type ? { business: a.type } : {}) }, templateId: a.templateId };
    }
    case 'mfg': {
      const m = MFG_PROFILES[k as MfgKindId];
      return { state: { ...s, mfKind: k as MfgKindId, ...(m.type ? { business: m.type } : {}) }, templateId: m.templateId };
    }
    case 'society': return { state: { ...s, hsKind: k as SocietyKindId } };
    case 'logistics': return { state: { ...s, lgPick: { kind: k as LogisticsKindId, extra: [], lorries: false } } };
    case 'fuel': return { state: { ...s, fu: { on: true, kind: k as FuelKindId } } };
    case 'solar': return { state: { ...s, so: { on: true, kind: k as SolarKindId, pumps: false } } };
    default: return { state: s };
  }
}

/** Every searchable choice: each old card, and each sub-kind (except the catch-all "other" kinds). */
export interface SearchEntry extends Partial<KindPick> { id: string; card: CardId }
export function searchEntries(): SearchEntry[] {
  const out: SearchEntry[] = OLD_CARDS.map((card) => ({ id: card, card }));
  const add = (card: CardId, kinds: readonly string[], parent?: ServiceKindId) => {
    for (const kind of kinds) if (kind !== 'other') out.push({ id: `${parent ?? card}.${kind}`, card, kind, ...(parent ? { parent } : {}) });
  };
  add('kirana', RETAIL_KINDS);
  add('wholesale', TRADE_KINDS);
  add('contractor', CONSTRUCTION_KINDS);
  add('services', SERVICE_KINDS);
  add('services', PROF_KINDS, 'professional');
  add('services', TRAVEL_KINDS, 'travel');
  add('services', MANPOWER_KINDS, 'manpower');
  add('agri', AGRI_KINDS);
  add('mfg', MFG_KINDS);
  add('society', SOCIETY_KINDS);
  add('logistics', LOGISTICS_KINDS);
  add('fuel', FUEL_KINDS);
  add('solar', SOLAR_KINDS);
  return out;
}

const words = (s: string): string[] => s.toLocaleLowerCase().normalize('NFC').split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

/**
 * Best matches first: every typed word must start a word of the entry's text (its labels in English and Hindi plus its
 * search words); a whole-word hit scores higher, a card above its kinds on a tie. At most `max`.
 */
export function rankEntries<E extends { id: string; kind?: string }>(query: string, entries: readonly E[], text: (e: E) => string, max = 8): E[] {
  const q = words(query);
  if (!q.length) return [];
  const scored: { e: E; score: number; i: number }[] = [];
  entries.forEach((e, i) => {
    const hay = words(text(e));
    let score = 0;
    for (const t of q) {
      if (hay.includes(t)) score += 3;
      else if (hay.some((w) => w.startsWith(t))) score += 1;
      else return;
    }
    scored.push({ e, score: score + (e.kind ? 0 : 0.5), i });
  });
  return scored.sort((x, y) => y.score - x.score || x.i - y.i).slice(0, max).map((x) => x.e);
}

/** Which profile wins, in the old wizard's order. */
export function resolveKinds(s: KindState) {
  const { business } = s;
  const lgk = s.lgOn && s.lgPick.kind ? s.lgPick.kind : null; // R19-A1: the logistics profile, like the society card
  const soc = !lgk && s.hsOn && s.hsKind ? s.hsKind : null; // R18-A1: the society profile, like the agri / manufacturing cards
  const mfg = !lgk && !soc && s.mfOn && s.mfKind ? s.mfKind : null; // R13 (MF-A1)
  const agri = !lgk && !soc && !mfg && s.agOn && s.agKind ? s.agKind : null; // R12 (AG-A1): the agri profile wins over the type's own picker
  const trade = !lgk && !soc && !agri && !mfg && business === 'wholesale' && s.tradeKind ? s.tradeKind : null; // R8-C
  const retail = !lgk && !soc && !agri && !mfg && business === 'kirana' && s.retailKind ? s.retailKind : null; // R9 (RT-A1)
  const sok = s.so.on && s.so.kind && business === 'contractor' && !s.agOn && !s.mfOn && !s.hsOn && !s.lgOn ? s.so.kind : null; // R22-A1: the solar profile wins over the construction picker
  const cons = !sok && !lgk && !soc && !agri && !mfg && business === 'contractor' && s.cnKind ? s.cnKind : null; // R11 (CN-A1)
  const svc = !lgk && !soc && !agri && !mfg && business === 'services' && s.svKind ? s.svKind : null; // R10 (SV-A1)
  const prof = svc === 'professional' && s.pfKind ? s.pfKind : null; // R14 (PS-A1)
  const travel = svc === 'travel' && s.tvKind ? s.tvKind : null; // R15-B1
  const manpower = svc === 'manpower' && s.mpKind ? s.mpKind : null; // R17-A1
  const fuk = s.fu.on && s.fu.kind && business === 'kirana' && !s.agOn && !s.mfOn && !s.hsOn && !s.lgOn ? s.fu.kind : null; // R21-A1: the fuel profile wins over the retail picker
  return { lgk, soc, mfg, agri, trade, retail, sok, cons, svc, prof, travel, manpower, fuk };
}
export type ResolvedKinds = ReturnType<typeof resolveKinds>;

/**
 * The settings the wizard saves on Finish, and the route it opens next. `base` is the stored settings before the save
 * (the old code read `localDb.settings.get()` at every use; nothing writes in between).
 */
export function wizardSettings(base: AppSettings, a: WizardAnswers, s: KindState): { saved: AppSettings; landing: string; r: ResolvedKinds } {
  const r = resolveKinds(s);
  const { lgk, soc, mfg, agri, trade, retail, sok, cons, svc, prof, travel, manpower, fuk } = r;
  const explicitPacks = Array.isArray(base.industry_packs) ? activePacks(base) : [];
  const saved: AppSettings = {
    ...applyBusinessDefaults(applyAnswers(base, a), s.business),
    ...(trade ? { ...applyTradeKind(trade), defaultDueDays: TRADE_PROFILES[trade].defaultDueDays } : {}),
    ...(retail ? { ...applyRetailKind(retail, { registered: a.gstRegistered }), defaultDueDays: RETAIL_PROFILES[retail].defaultDueDays } : {}),
    ...(cons ? { ...applyConstructionKind(cons, { registered: a.gstRegistered }), defaultDueDays: CONSTRUCTION_PROFILES[cons].defaultDueDays } : {}),
    ...(svc ? { ...applyServiceKind(svc, { registered: a.gstRegistered, pharmacy: s.svPharmacy }), defaultDueDays: SERVICE_PROFILES[svc].defaultDueDays } : {}),
    ...(travel ? applyTravelKind(travel, { registered: a.gstRegistered, alsoTravel: s.tvAlso, currentPacks: activePacks(base) }) : {}),
    ...(manpower ? applyManpowerKind(manpower, { registered: a.gstRegistered, currentPacks: activePacks(base) }) : {}),
    ...(prof ? { ...applyProfKind(prof, { registered: a.gstRegistered, sub: s.pfSub, firmForm: s.pfForm, currentPacks: activePacks(base) }), defaultDueDays: PROF_PROFILES[prof].defaultDueDays } : {}),
    ...(agri ? { ...applyAgriKind(agri, { registered: a.gstRegistered, mill_kind: s.agMill, currentPacks: activePacks(base) }), ...(AGRI_PROFILES[agri].defaultDueDays !== undefined ? { defaultDueDays: AGRI_PROFILES[agri].defaultDueDays } : {}) } : {}),
    // R19-A1 / R18-A1: only an explicit pack list is carried (the transport / nonprofit type's implied pack is not switched on)
    ...(lgk ? applyLogisticsKind(lgk, { registered: a.gstRegistered, ownLorries: s.lgPick.lorries, extra: s.lgPick.extra, currentPacks: explicitPacks }) : {}),
    ...(soc ? applySocietyKind(soc, { registered: a.gstRegistered, currentPacks: explicitPacks }) : {}),
    ...(mfg ? { ...applyMfgKind(mfg, { registered: a.gstRegistered, sub: s.mfSub, currentPacks: activePacks(base) }), ...(MFG_PROFILES[mfg].defaultDueDays !== undefined ? { defaultDueDays: MFG_PROFILES[mfg].defaultDueDays } : {}) } : {}),
    ...(fuk ? applyFuelKind(fuk, { currentPacks: explicitPacks }) : {}), // R21-A1
    ...(sok ? applySolarKind(sok, { pumps: s.so.pumps, currentPacks: explicitPacks }) : {}), // R22-A1
  };
  // R13 (MF-A1): the Udyam number and category go on the active sender profile (snapshotted on every document).
  const udyam = mfg && normalizeUdyam(s.mfUdyam.no);
  const out = udyam ? { ...saved, profiles: saved.profiles.map((p) => (p.id === saved.activeProfileId ? { ...p, msme_udyam: udyam, msme_category: s.mfUdyam.category as 'MICRO' } : p)) } : saved;
  const landing = fuk ? fuelLanding(fuk) : sok ? solarLanding(sok)
    : lgk ? logisticsLanding(lgk) : soc ? societyLanding(soc) : mfg ? MFG_PROFILES[mfg].landing : agri ? AGRI_PROFILES[agri].landing : trade ? TRADE_PROFILES[trade].landing : retail ? RETAIL_PROFILES[retail].landing : cons ? CONSTRUCTION_PROFILES[cons].landing : prof ? PROF_PROFILES[prof].landing : travel ? TRAVEL_LANDING[travel] : manpower ? MANPOWER_LANDING[manpower] : svc ? SERVICE_PROFILES[svc].landing : BUSINESS_DEFAULTS[s.business].landing;
  return { saved: out, landing, r };
}
