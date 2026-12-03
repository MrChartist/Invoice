/**
 * UX-L5 first run: step 1 = six group cards + search, step 2 = the old cards of the chosen group and their kinds.
 *
 * The reference below is the OLD SetupWizard.tsx (before UX-L5), copied as it was: its card clicks, kind pickers and
 * the finish. Every old card and every kind is walked through the NEW path (group card → card → kind, and the search
 * hit for it) and must save exactly the same settings (business_type / modules / industry_packs / *_kind …) and open
 * the same route.
 */
import './helpers/shim.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { answersFrom, applyAnswers, type WizardAnswers } from '../src/lib/onboarding.ts';
import type { AppSettings } from '../src/lib/localDb.ts';
import { activePacks } from '../src/lib/industry-packs.ts';
import { normalizeUdyam } from '../src/lib/msme.ts';
import {
  ACCOUNTANT_CARD, GROUP_CARDS, OLD_CARDS, WIZARD_GROUPS, cardOf, groupOf, kindStateFrom, pickCard, pickKind, rankEntries, searchEntries, wizardSettings,
  type CardId, type KindPick, type KindState, type SearchEntry,
} from '../src/lib/onboarding-kinds.ts';
import {
  AGRI_KINDS, AGRI_PROFILES, BUSINESS_DEFAULTS, BUSINESS_TYPES, CONSTRUCTION_KINDS, CONSTRUCTION_PROFILES, FUEL_KINDS, LOGISTICS_KINDS, MANPOWER_KINDS, MANPOWER_LANDING, MFG_KINDS, MFG_PROFILES,
  PROF_KINDS, PROF_PROFILES, RETAIL_KINDS, RETAIL_PROFILES, SERVICE_KINDS, SERVICE_PROFILES, SOCIETY_KINDS, SOLAR_KINDS, TRADE_KINDS, TRADE_PROFILES, TRAVEL_KINDS, TRAVEL_LANDING,
  applyAgriKind, applyBusinessDefaults, applyConstructionKind, applyFuelKind, applyLogisticsKind, applyManpowerKind, applyMfgKind, applyProfKind, applyRetailKind, applyServiceKind, applySocietyKind,
  applySolarKind, applyTradeKind, applyTravelKind, fuelLanding, logisticsLanding, societyLanding, solarLanding,
} from '../src/lib/shop-presets.ts';
import { ENTRIES, entryLabel, entryText, searchKinds } from '../src/components/onboarding/kind-search.ts';

const fresh = (over: Partial<AppSettings> = {}): AppSettings => ({ profiles: [{ id: 'p1', companyName: '' }], activeProfileId: 'p1', onboarded: false, defaultDueDays: 14, ...over } as unknown as AppSettings);

/* ── The old wizard (before UX-L5), as it was ─────────────────────────────── */

type Old = KindState & { templateId: string };
function oldPickBusiness(s: Old, b: KindState['business']): Old {
  return { ...s, agOn: false, mfOn: false, hsOn: false, lgOn: false, fu: { on: false, kind: '' }, so: { on: false, kind: '', pumps: false }, business: b, templateId: BUSINESS_DEFAULTS[b].templateId };
}
function oldCard(s: Old, card: CardId): Old {
  switch (card) {
    case 'agri': return { ...s, agOn: true, mfOn: false, hsOn: false, lgOn: false };
    case 'mfg': return { ...s, mfOn: true, agOn: false, hsOn: false, lgOn: false };
    case 'society': return { ...s, hsOn: true, agOn: false, mfOn: false, lgOn: false };
    case 'logistics': return { ...s, lgOn: true, hsOn: false, agOn: false, mfOn: false, business: 'transport', templateId: 'gst_tax_invoice' };
    case 'fuel': return { ...oldPickBusiness(s, 'kirana'), retailKind: '', fu: { on: true, kind: '' } };
    case 'solar': return { ...oldPickBusiness(s, 'contractor'), cnKind: '', so: { on: true, kind: '', pumps: false } };
    default: return oldPickBusiness(s, card);
  }
}
function oldKind(s: Old, p: KindPick): Old {
  const k = p.kind as never;
  const at = <T,>(r: Readonly<Record<string, T>>): T => r[p.kind];
  const tpl = (t: string | undefined) => (t ? { templateId: t } : {});
  switch (p.parent ?? p.card) {
    case 'kirana': return { ...s, retailKind: k, ...tpl(at(RETAIL_PROFILES).templateId) };
    case 'wholesale': return { ...s, tradeKind: k };
    case 'contractor': return { ...s, cnKind: k, ...tpl(at(CONSTRUCTION_PROFILES).templateId) };
    case 'services': return { ...s, svKind: k, ...tpl(at(SERVICE_PROFILES).templateId) };
    case 'professional': { const up = oldKind(s, { card: 'services', kind: 'professional' }); return { ...up, pfKind: k, ...tpl(at(PROF_PROFILES).templateId) }; }
    case 'travel': return { ...oldKind(s, { card: 'services', kind: 'travel' }), tvKind: k };
    case 'manpower': return { ...oldKind(s, { card: 'services', kind: 'manpower' }), mpKind: k };
    case 'agri': { const a = at(AGRI_PROFILES); return { ...s, agKind: k, ...(a.type ? { business: a.type } : {}), ...tpl(a.templateId) }; }
    case 'mfg': { const m = at(MFG_PROFILES); return { ...s, mfKind: k, ...(m.type ? { business: m.type } : {}), ...tpl(m.templateId) }; }
    case 'society': return { ...s, hsKind: k };
    case 'logistics': return { ...s, lgPick: { kind: k, extra: [], lorries: false } };
    case 'fuel': return { ...s, fu: { on: true, kind: k } };
    case 'solar': return { ...s, so: { on: true, kind: k, pumps: false } };
    default: throw new Error(`no picker for ${p.card}`);
  }
}
/** The old `next()` on the last step, with `localDb.settings.get()` = `base`. */
function oldSave(base: AppSettings, a: WizardAnswers, s: Old): { saved: AppSettings; landing: string } {
  const { business, agOn, mfOn, hsOn, lgOn, lgPick, hsKind, mfKind, agKind, tradeKind, retailKind, so, cnKind, svKind, pfKind, tvKind, mpKind, fu } = s;
  const lgk = lgOn && lgPick.kind ? lgPick.kind : null;
  const soc = !lgk && hsOn && hsKind ? hsKind : null;
  const mfg = !lgk && !soc && mfOn && mfKind ? mfKind : null;
  const agri = !lgk && !soc && !mfg && agOn && agKind ? agKind : null;
  const trade = !lgk && !soc && !agri && !mfg && business === 'wholesale' && tradeKind ? tradeKind : null;
  const retail = !lgk && !soc && !agri && !mfg && business === 'kirana' && retailKind ? retailKind : null;
  const sok = so.on && so.kind && business === 'contractor' && !agOn && !mfOn && !hsOn && !lgOn ? so.kind : null;
  const cons = !sok && !lgk && !soc && !agri && !mfg && business === 'contractor' && cnKind ? cnKind : null;
  const svc = !lgk && !soc && !agri && !mfg && business === 'services' && svKind ? svKind : null;
  const prof = svc === 'professional' && pfKind ? pfKind : null;
  const travel = svc === 'travel' && tvKind ? tvKind : null;
  const manpower = svc === 'manpower' && mpKind ? mpKind : null;
  const fuk = fu.on && fu.kind && business === 'kirana' && !agOn && !mfOn && !hsOn && !lgOn ? fu.kind : null;
  const get = () => base;
  const saved = {
    ...applyBusinessDefaults(applyAnswers(get(), a), business),
    ...(trade ? { ...applyTradeKind(trade), defaultDueDays: TRADE_PROFILES[trade].defaultDueDays } : {}),
    ...(retail ? { ...applyRetailKind(retail, { registered: a.gstRegistered }), defaultDueDays: RETAIL_PROFILES[retail].defaultDueDays } : {}),
    ...(cons ? { ...applyConstructionKind(cons, { registered: a.gstRegistered }), defaultDueDays: CONSTRUCTION_PROFILES[cons].defaultDueDays } : {}),
    ...(svc ? { ...applyServiceKind(svc, { registered: a.gstRegistered, pharmacy: s.svPharmacy }), defaultDueDays: SERVICE_PROFILES[svc].defaultDueDays } : {}),
    ...(travel ? applyTravelKind(travel, { registered: a.gstRegistered, alsoTravel: s.tvAlso, currentPacks: activePacks(get()) }) : {}),
    ...(manpower ? applyManpowerKind(manpower, { registered: a.gstRegistered, currentPacks: activePacks(get()) }) : {}),
    ...(prof ? { ...applyProfKind(prof, { registered: a.gstRegistered, sub: s.pfSub, firmForm: s.pfForm, currentPacks: activePacks(get()) }), defaultDueDays: PROF_PROFILES[prof].defaultDueDays } : {}),
    ...(agri ? { ...applyAgriKind(agri, { registered: a.gstRegistered, mill_kind: s.agMill, currentPacks: activePacks(get()) }), ...(AGRI_PROFILES[agri].defaultDueDays !== undefined ? { defaultDueDays: AGRI_PROFILES[agri].defaultDueDays } : {}) } : {}),
    ...(lgk ? applyLogisticsKind(lgk, { registered: a.gstRegistered, ownLorries: lgPick.lorries, extra: lgPick.extra, currentPacks: Array.isArray(get().industry_packs) ? activePacks(get()) : [] }) : {}),
    ...(soc ? applySocietyKind(soc, { registered: a.gstRegistered, currentPacks: Array.isArray(get().industry_packs) ? activePacks(get()) : [] }) : {}),
    ...(mfg ? { ...applyMfgKind(mfg, { registered: a.gstRegistered, sub: s.mfSub, currentPacks: activePacks(get()) }), ...(MFG_PROFILES[mfg].defaultDueDays !== undefined ? { defaultDueDays: MFG_PROFILES[mfg].defaultDueDays } : {}) } : {}),
    ...(fuk ? applyFuelKind(fuk, { currentPacks: Array.isArray(get().industry_packs) ? activePacks(get()) : [] }) : {}),
    ...(sok ? applySolarKind(sok, { pumps: so.pumps, currentPacks: Array.isArray(get().industry_packs) ? activePacks(get()) : [] }) : {}),
  };
  const udyam = mfg && normalizeUdyam(s.mfUdyam.no);
  const out = udyam ? { ...saved, profiles: saved.profiles.map((p) => (p.id === saved.activeProfileId ? { ...p, msme_udyam: udyam, msme_category: s.mfUdyam.category as 'MICRO' } : p)) } : saved;
  const landing = fuk ? fuelLanding(fuk) : sok ? solarLanding(sok)
    : lgk ? logisticsLanding(lgk) : soc ? societyLanding(soc) : mfg ? MFG_PROFILES[mfg].landing : agri ? AGRI_PROFILES[agri].landing : trade ? TRADE_PROFILES[trade].landing : retail ? RETAIL_PROFILES[retail].landing : cons ? CONSTRUCTION_PROFILES[cons].landing : prof ? PROF_PROFILES[prof].landing : travel ? TRAVEL_LANDING[travel] : manpower ? MANPOWER_LANDING[manpower] : svc ? SERVICE_PROFILES[svc].landing : BUSINESS_DEFAULTS[business].landing;
  return { saved: out, landing };
}

/* ── Every old card and kind ───────────────────────────────────────────────── */

const KINDS: Partial<Record<CardId | 'professional' | 'travel' | 'manpower', readonly string[]>> = {
  kirana: RETAIL_KINDS, wholesale: TRADE_KINDS, contractor: CONSTRUCTION_KINDS, services: SERVICE_KINDS, professional: PROF_KINDS, travel: TRAVEL_KINDS, manpower: MANPOWER_KINDS,
  agri: AGRI_KINDS, mfg: MFG_KINDS, society: SOCIETY_KINDS, logistics: LOGISTICS_KINDS, fuel: FUEL_KINDS, solar: SOLAR_KINDS,
};
/** Each walk: an old card alone, or with one of its kinds. */
function walks(): KindPick[] {
  const out: KindPick[] = OLD_CARDS.map((card) => ({ card, kind: '' }));
  for (const card of OLD_CARDS) for (const kind of KINDS[card] ?? []) out.push({ card, kind });
  for (const parent of ['professional', 'travel', 'manpower'] as const) for (const kind of KINDS[parent]!) out.push({ card: 'services', kind, parent });
  return out;
}

/** The new path: the group card (state unchanged), the card, the kind; or the accountant link. */
function newPath(start: KindState, w: KindPick): { state: KindState; templateId: string } {
  let templateId = 'classic_orange';
  const g = groupOf(w.card);
  if (!g) assert.equal(w.card, ACCOUNTANT_CARD, `${w.card}: only the accountant card is outside the six groups`);
  else assert.ok(GROUP_CARDS[g].includes(w.card));
  const c = pickCard(start, w.card);
  templateId = c.templateId ?? templateId;
  if (!w.kind) return { state: c.state, templateId };
  const k = pickKind(c.state, w);
  return { state: k.state, templateId: k.templateId ?? templateId };
}

const answers = (registered: boolean): WizardAnswers => ({ ...answersFrom(null, 'classic_orange'), companyName: 'Asha Stores', stateCode: '27', gstRegistered: registered, companyGstin: registered ? '27AAPFU0939F1ZV' : '' });

test('the six groups hold every old card once; CA / full accounting is the accountant link', () => {
  const grouped = WIZARD_GROUPS.flatMap((g) => GROUP_CARDS[g]);
  assert.equal(new Set(grouped).size, grouped.length, 'no card in two groups');
  assert.deepEqual([...grouped, ACCOUNTANT_CARD].sort(), [...OLD_CARDS].sort());
  assert.equal(OLD_CARDS.length, 19, '13 business types + 6 special cards');
  assert.equal(WIZARD_GROUPS.length, 6);
});

test('every old card and kind, walked through the new path, saves exactly what the old wizard saved', () => {
  const bases = [fresh(), fresh({ industry_packs: ['marketplace'] } as Partial<AppSettings>)];
  let n = 0;
  for (const base of bases) {
    for (const registered of [true, false]) {
      const a0 = answers(registered);
      for (const w of walks()) {
        const start = kindStateFrom(base);
        const old0: Old = { ...start, templateId: a0.templateId };
        const old = w.kind ? oldKind(oldCard(old0, w.card), w) : oldCard(old0, w.card);
        const neu = newPath(start, w);
        const label = `${w.parent ?? w.card}${w.kind ? `.${w.kind}` : ''} (registered ${registered})`;
        assert.equal(neu.templateId, old.templateId, `${label}: design`);
        const want = oldSave(base, { ...a0, templateId: old.templateId }, old);
        const got = wizardSettings(base, { ...a0, templateId: neu.templateId }, neu.state);
        assert.deepEqual(got.saved, want.saved, `${label}: saved settings`);
        assert.equal(got.landing, want.landing, `${label}: first screen`);
        if (w.kind) assert.equal(cardOf(neu.state), w.card, `${label}: its card stays chosen on the kinds screen`);
        n++;
      }
    }
  }
  assert.ok(n > 300, `walked ${n}`);
});

test('a search hit chooses exactly what clicking its card and kind chooses', () => {
  const start = kindStateFrom(fresh());
  for (const e of ENTRIES) {
    if (e.card === ACCOUNTANT_CARD) continue;
    const byClick = newPath(start, { card: e.card, kind: e.kind ?? '', parent: e.parent });
    const p = pickCard(start, e.card);
    const q = e.kind ? pickKind(p.state, e as KindPick) : p;
    assert.deepEqual(q.state, byClick.state, e.id);
  }
});

test('the extra answers under a kind still reach the save (sub-kinds, firm form, own lorries, KUSUM pumps, Udyam)', () => {
  const base = fresh();
  const a = answers(true);
  const start = kindStateFrom(base);
  const mill = { ...newPath(start, { card: 'agri', kind: 'mill' }).state, agMill: 'flour' };
  assert.equal(wizardSettings(base, a, mill).saved.mill_kind, 'flour');
  const lorries = { ...newPath(start, { card: 'logistics', kind: 'multi' }).state };
  lorries.lgPick = { ...lorries.lgPick, lorries: true, extra: ['courier'] };
  const lg = wizardSettings(base, a, lorries).saved;
  assert.ok(activePacks(lg).includes('transport') && activePacks(lg).includes('courier'), 'own lorries add the transport pack, courier its pack');
  const pumps = { ...newPath(start, { card: 'solar', kind: 'multi' }).state };
  pumps.so = { ...pumps.so, pumps: true };
  assert.ok(activePacks(wizardSettings(base, a, pumps).saved).includes('kusum'));
  const udyam = { ...newPath(start, { card: 'mfg', kind: 'engineering' }).state, mfUdyam: { no: 'udyam-mh-26-0012345', category: 'SMALL' } };
  const p = wizardSettings(base, a, udyam).saved.profiles[0] as { msme_udyam?: string; msme_category?: string };
  assert.equal(p.msme_udyam, 'UDYAM-MH-26-0012345');
  assert.equal(p.msme_category, 'SMALL');
});

test('search: the words people type find the right kind, in English, Hinglish and Hindi', () => {
  const top = (q: string) => searchKinds(q)[0]?.id;
  assert.equal(top('pharmacy'), 'kirana.pharmacy');
  assert.equal(top('chemist'), 'kirana.pharmacy');
  assert.equal(top('दवा'), 'kirana.pharmacy');
  assert.equal(top('petrol pump'), 'fuel', 'the petrol pump card (its kinds come next)');
  assert.ok(searchKinds('petrol pump').slice(0, 3).some((e) => e.id === 'fuel.pump'));
  assert.equal(top('पेट्रोल'), 'fuel');
  assert.equal(top('society'), 'society');
  assert.equal(top('सोसाइटी'), 'society');
  assert.equal(top('solar'), 'solar');
  assert.deepEqual(searchKinds('clinic').slice(0, 2).map((e) => e.id).sort(), ['institution', 'services.clinic'], 'both clinic choices (fees card, clinic profile)');
  assert.equal(top('dhaba'), 'restaurant');
  assert.equal(top('kirana'), 'kirana');
  assert.ok(searchKinds('CA').slice(0, 3).some((e) => e.id === 'professional.ca'), 'CA finds the CA firm');
  assert.ok(searchKinds('accountant').some((e) => e.id === ACCOUNTANT_CARD), 'the accountant choice is searchable too');
  assert.deepEqual(searchKinds('   '), []);
  assert.deepEqual(searchKinds('zzzz'), []);
  assert.ok(searchKinds('a').length <= 8, 'at most eight hits');
});

test('search: every business type, card and kind is found by its own label (English and Hindi)', () => {
  const kinds = new Set(searchEntries().map((e) => e.id));
  for (const b of BUSINESS_TYPES) assert.ok(kinds.has(b), b);
  for (const e of ENTRIES) {
    const [t, key] = entryLabel(e);
    for (const label of [t.en[key], t.hi[key]]) {
      assert.ok(label && label !== key, `${e.id}: label`);
      assert.ok(rankEntries(label, ENTRIES, entryText, 50).some((x) => x.id === e.id), `${e.id}: "${label}" finds it`);
    }
  }
});

test('ranking: a whole word beats a prefix; the card wins a tie with its kinds', () => {
  const list: SearchEntry[] = [{ id: 'a', card: 'kirana', kind: 'x' }, { id: 'b', card: 'kirana' }, { id: 'c', card: 'kirana', kind: 'y' }];
  const text: Record<string, string> = { a: 'pumpkin seller', b: 'pump shop', c: 'pump repair' };
  assert.deepEqual(rankEntries('pump', list, (e) => text[e.id]).map((e) => e.id), ['b', 'c', 'a']);
});
