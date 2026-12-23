/**
 * R6-B4: the extra sample rows of each business profile, one chunk per profile (a kirana never downloads the works
 * dataset). The transport and works rows are built only while their pack is on. Pure builders; `loadDemoData`
 * (`opts.extras`) writes them.
 */
import type { DemoDataset, DemoExtras, DemoProfile, DemoShop } from '../demo-data';
import type { SocietySettings } from '../../types/society-r18';
import type { LogisticsSettings } from '../../types/logistics-r19';

import { manpowerExtras } from './profile-manpower'; // R22-P: static, the chunk already loads it (no namespace object).
import { societyExtras } from './profile-society';
export interface ProfileContext {
  /** Local day the dataset is anchored on (YYYY-MM-DD). */
  today: string;
  base: DemoDataset;
  /** The Demo company's industry packs. */
  packs: readonly string[];
  /** R9: the Demo company's business type (a kirana counter gets the grocery rows). */
  businessType?: string;
}

/** Trades with a business of their own in the Demo company: name, catalogue, customers and desk rows. */
export type DemoTrade = 'hotel' | 'fuel' | 'lpg' | 'solar' | 'clinic' | 'salon' | 'fitness' | 'workshop' | 'fees' | 'leases' | 'restaurant';

/** Packs whose own block builds on the base dataset: they keep it even beside a pack below. */
const OWN_BASE = ['society', 'logistics', 'practice', 'travel', 'events', 'manpower', 'security', 'agri', 'shopfloor', 'transport'];
const TRADE_OF_PACK: readonly (readonly [string, DemoTrade])[] = [
  ['hotel', 'hotel'], ['fuel', 'fuel'], ['lpg', 'lpg'], ['solar', 'solar'], ['kusum', 'solar'],
  ['clinic', 'clinic'], ['salon', 'salon'], ['fitness', 'fitness'], ['workshop', 'workshop'], ['fees', 'fees'], ['leases', 'leases'],
];

/** The trade a Demo company shows (undefined: the profile's own rows over the base dataset). */
export function demoTrade(ctx: Pick<ProfileContext, 'packs' | 'businessType'>): DemoTrade | undefined {
  if (ctx.packs.some((p) => OWN_BASE.includes(p))) return undefined;
  return TRADE_OF_PACK.find(([p]) => ctx.packs.includes(p))?.[1] ?? (ctx.businessType === 'restaurant' ? 'restaurant' : undefined);
}

/** The trade's shop and its rows; the base dataset is rebuilt with the shop first, so the rows name its customers. */
async function tradeExtras(trade: DemoTrade, ctx: ProfileContext): Promise<{ ctx: ProfileContext; extras: DemoExtras }> {
  const { buildDemoDataset } = await import('../demo-data');
  const use = (shop: DemoShop, build: (c: ProfileContext) => DemoExtras) => {
    const next = { ...ctx, base: buildDemoDataset(ctx.today, shop) };
    return { ctx: next, extras: { ...build(next), shop } };
  };
  switch (trade) {
    case 'hotel': return import('./profile-hotel').then((m) => use(m.HOTEL_SHOP, m.hotelExtras));
    case 'fuel': return import('./profile-fuel').then((m) => use(ctx.packs.includes('lpg') ? m.PUMP_LPG_SHOP : m.PUMP_SHOP, m.fuelExtras));
    case 'lpg': return import('./profile-fuel').then((m) => use(m.LPG_SHOP, m.lpgExtras));
    case 'solar': return import('./profile-solar').then((m) => use(m.SOLAR_SHOP, m.solarExtras));
    case 'restaurant': return import('./profile-restaurant').then((m) => use(m.RESTAURANT_SHOP, m.restaurantExtras));
    case 'leases': return import('./profile-institution').then((m) => use(m.LEASES_SHOP, m.leasesExtras));
    case 'fees': {
      const coaching = ctx.businessType === 'services'; // the service kind "Coaching": 18 %; an institution is exempt
      return import('./profile-institution').then((m) => use(m.feesShop(ctx.today, coaching), (c) => m.feesExtras(c, coaching)));
    }
    default: return import('./profile-desks').then((m) => use(m.deskShop(trade, ctx.today), (c) => m.deskExtras(trade, c)));
  }
}

export async function demoExtras(profile: DemoProfile, given: ProfileContext): Promise<DemoExtras & { societySettings?: SocietySettings; logisticsSettings?: LogisticsSettings }> {
  const trade = demoTrade(given);
  if (trade) {
    const own = await tradeExtras(trade, given);
    // A solar contractor with the works pack keeps the works rows too; the studio's and the grocer's never come.
    if (profile !== 'works' || !given.packs.includes('works')) return own.extras;
    const [works, { mergeExtras }] = await Promise.all([profileExtras('works', own.ctx), import('./profile-retail')]);
    return { ...own.extras, ...mergeExtras(own.extras, works) };
  }
  const ctx = given;
  const base = await profileExtras(profile, ctx);
  // R12: an agri Demo company (any profile with the `agri` pack) adds its rows (`profile-agri.ts`, by pack).
  const agri = ctx.packs.includes('agri') ? (await import('./profile-agri')).agriExtras(ctx) : {};
  // R13: a manufacturing Demo company (pack `shopfloor`) adds its rows (`profile-mfg.ts`, by pack; stock items appended).
  const mfg = ctx.packs.includes('shopfloor') ? (await import('./profile-mfg')).mfgExtras(ctx) : {};
  // R14: a professional Demo company (pack `practice`) adds its rows (`profile-prof.ts`, by pack; time entries appended).
  const prof = ctx.packs.includes('practice') ? (await import('./profile-prof')).profExtras(ctx) : {};
  // R15: a travel Demo company (pack `travel` / `events`) adds its rows (`profile-travel.ts`, by pack; trip cost centres appended).
  const travel = ctx.packs.some((p) => p === 'travel' || p === 'events') ? (await import('./profile-travel')).travelExtras(ctx) : {};
  // R17: a manpower Demo company (pack `manpower` / `security`) adds its sites (`profile-manpower.ts`; cost centres appended).
  const manpower = ctx.packs.some((p) => p === 'manpower' || p === 'security') ? manpowerExtras(ctx) : {};
  // R18: a society Demo company (pack `society`) adds its units (`profile-society.ts`) and its tariff (written by fillDemo).
  const society = ctx.packs.includes('society') ? societyExtras(ctx) : undefined;
  // R19: a logistics Demo company (pack `logistics`) adds its job and agent (`profile-logistics.ts`) and its heads (written by fillDemo).
  const logistics = ctx.packs.includes('logistics') ? (await import('./profile-logistics')).logisticsExtras(ctx) : undefined;
  if (!agri.tables && !mfg.tables && !prof.tables && !travel.tables && !manpower.tables && !society && !logistics) return base;
  const stock = [...(base.tables?.stock_items ?? []), ...(agri.tables?.stock_items ?? []), ...(mfg.tables?.stock_items ?? [])];
  const time = [...(base.tables?.time_entries ?? []), ...(prof.tables?.time_entries ?? [])];
  const centres = [...(prof.tables?.cost_centres ?? []), ...(travel.tables?.cost_centres ?? []), ...(manpower.tables?.cost_centres ?? [])];
  const staff = [...(base.tables?.service_staff ?? []), ...(prof.tables?.service_staff ?? [])];
  // R16-C4: the travel profile also adds a TCS invoice
  return { ...base, ...(society ? { societySettings: society.societySettings } : {}), ...(logistics ? { logisticsSettings: logistics.logisticsSettings } : {}), ...(travel.invoices ? { invoices: [...(base.invoices ?? []), ...travel.invoices] } : {}), tables: { ...base.tables, ...agri.tables, ...mfg.tables, ...prof.tables, ...travel.tables, ...society?.tables, ...logistics?.tables, ...(centres.length ? { cost_centres: centres } : {}), ...(stock.length ? { stock_items: stock } : {}), ...(time.length ? { time_entries: time } : {}), ...(staff.length ? { service_staff: staff } : {}) } };
}

async function profileExtras(profile: DemoProfile, ctx: ProfileContext): Promise<DemoExtras> {
  switch (profile) {
    case 'counter': { // R9 (RT-A1): plus the retail shop's rows (grocery, or the retail pack's block)
      const [{ counterExtras }, retail] = await Promise.all([import('./profile-counter'), import('./profile-retail')]);
      return retail.mergeExtras(counterExtras(ctx), retail.retailExtras(ctx));
    }
    case 'services':
      return (await import('./profile-services')).servicesExtras(ctx);
    case 'transport':
      return ctx.packs.includes('transport') ? (await import('./profile-transport')).transportExtras(ctx) : {};
    case 'works':
      return ctx.packs.includes('works') ? (await import('./profile-works')).worksExtras(ctx) : {};
    case 'trading': // R8-C: the trading packs' rows (agency now; distributor / commodity from TR-A / TR-B)
      return ['distributor', 'commodity', 'agency'].some((p) => ctx.packs.includes(p)) ? (await import('./profile-trading')).tradingExtras(ctx) : {};
    default:
      return {};
  }
}
