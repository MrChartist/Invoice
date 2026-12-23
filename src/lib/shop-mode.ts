/**
 * Shop mode / business-type presets (8H, roadmap 8.120) — progressive disclosure.
 *
 * A company may say what it does (Kirana / retail, wholesale, services, manufacturer, CA / full
 * accounting). That picks a preset list of MODULES; the sidebar (NAV_ITEMS) and the Dashboard tiles
 * then show only what that business uses. Nothing is removed: every screen stays reachable through
 * Ctrl+K and its URL, and Settings → Defaults → "Show all features" turns the filter off.
 *
 * Stored on the company settings (`mrchartist_inv_settings`, additive fields `business_type` and
 * `modules`), so it is backed up and synced with the company. ABSENT `modules` = FULL: existing
 * companies see exactly what they saw before.
 *
 * Data-driven and dependency-free on purpose: this file is part of the shell, so it must stay tiny;
 * presets, tiles and the business-type list live in `shop-presets.ts` (lazy screens only).
 * A path or tile this table does not know is always shown (new screens never vanish by accident).
 */

export type BusinessType =
  | 'kirana' | 'wholesale' | 'services' | 'manufacturer' | 'full' | 'restaurant'
  // R5-A1 industry packs (type only; presets in `shop-presets.ts`, packs in `industry-packs.ts`)
  | 'ecommerce' | 'transport' | 'contractor' | 'institution' | 'nonprofit' | 'property'
  | 'hotel'; // R7-A

/** Optional modules (invoices, clients, receivables, dashboard and settings are always on). */
export type ModuleId =
  | 'pos'
  | 'recurring'
  | 'time'
  | 'purchases'
  | 'inventory'
  | 'accounts'
  | 'banking'
  | 'tds'
  | 'payroll'
  | 'reports'
  | 'gst'
  | 'loans'
  | 'design';

export const ALL_MODULES: readonly ModuleId[] = ['pos', 'recurring', 'time', 'purchases', 'inventory', 'accounts', 'banking', 'tds', 'payroll', 'reports', 'gst', 'loans', 'design'];

/** Route (path without query) → module. Paths not listed are core and always visible. */
const PATH_MODULE: Readonly<Record<string, ModuleId>> = {
  '/pos': 'pos',
  '/tables': 'pos',
  '/recurring': 'recurring',
  '/time': 'time',
  '/expenses': 'purchases',
  '/inventory': 'inventory',
  '/manufacturing': 'inventory',
  '/distribution': 'inventory', // R6-B2
  '/gateway': 'accounts',
  '/books': 'accounts',
  '/reconcile': 'banking',
  '/cheques': 'banking',
  '/tds': 'tds',
  '/payroll': 'payroll',
  '/reports': 'reports',
  '/gst-reports': 'gst',
  '/exports': 'gst',
  '/loans': 'loans',
  '/design': 'design',
};

const isModule = (v: unknown): v is ModuleId => typeof v === 'string' && (ALL_MODULES as readonly string[]).includes(v);

/** What the company settings carry (additive, all optional). */
export interface ShopModeSettings {
  business_type?: BusinessType;
  /** Absent = full (every module). */
  modules?: ModuleId[];
}

/** The enabled modules, or null for "everything" (no filter). Unknown ids are dropped. */
export function enabledModules(s: ShopModeSettings | null | undefined): ReadonlySet<ModuleId> | null {
  if (!s || !Array.isArray(s.modules)) return null;
  return new Set(s.modules.filter(isModule));
}

/** Module a route belongs to (the first path segment), or undefined for core / unknown routes. */
export function moduleOfPath(path: string): ModuleId | undefined {
  const seg = '/' + (path.split(/[?#]/)[0].split('/')[1] ?? '');
  return Object.prototype.hasOwnProperty.call(PATH_MODULE, seg) ? PATH_MODULE[seg] : undefined;
}

/**
 * R6-B2: a route that hosts a tab of an active industry pack stays visible when shop mode hides its module. Inline
 * copy of `PACK_TABS` / `PACK_OF_TYPE` (`industry-packs.ts` stays out of the shell); `tests/industry-packs.test.ts`
 * pins both copies.
 */
export const PACK_ROUTES: Readonly<Record<string, readonly string[]>> = {
  '/distribution': ['transport', 'distributor', 'commodity', 'agency'], // R8-C
  '/time': ['works'],
  '/recurring': ['fees', 'leases'],
  '/books': ['nonprofit'],
  '/gst-reports': ['fees', 'nonprofit', 'leases', 'hotel'], // R7-C1: common credit + Hotel GST
  '/tables': ['hotel'], // R7-A
};
export const PACK_OF_TYPE_INLINE: Readonly<Record<string, string>> = { ecommerce: 'marketplace', transport: 'transport', contractor: 'works', institution: 'fees', nonprofit: 'nonprofit', property: 'leases', hotel: 'hotel' }; // R7-A: hotel

/** The company's packs: the explicit `industry_packs` list, else the one its business type implies. */
export function impliedPacks(s: { business_type?: string; industry_packs?: unknown } | null | undefined): string[] {
  if (!s) return [];
  if (Array.isArray(s.industry_packs)) return s.industry_packs.filter((p): p is string => typeof p === 'string');
  const t = s.business_type;
  const p = t && Object.prototype.hasOwnProperty.call(PACK_OF_TYPE_INLINE, t) ? PACK_OF_TYPE_INLINE[t] : '';
  return p ? [p] : [];
}

/**
 * UX-L1: screens only some kinds of business use, by business type or pack (types and pack ids in one list). A
 * kirana's `pos` / `inventory` modules no longer bring Tables, Production or Routes & delivery into its sidebar.
 */
export const TYPE_ROUTES: Readonly<Record<string, readonly string[]>> = {
  '/tables': ['restaurant', 'hotel'],
  '/distribution': ['wholesale', 'transport', 'distributor', 'commodity', 'agency'],
  '/manufacturing': ['manufacturer', 'shopfloor', 'fabrication', 'garments', 'plastics', 'press', 'foodmfg'],
};

/**
 * Shown by shop mode? `type` (the business type) turns on the `TYPE_ROUTES` test; without it (or for `full`) a path
 * is decided by its module and the packs alone, as before.
 */
export function isPathVisible(path: string, modules: ReadonlySet<ModuleId> | null, packs?: readonly string[], type?: string): boolean {
  if (!modules) return true;
  const seg = '/' + (path.split(/[?#]/)[0].split('/')[1] ?? '');
  const gate = TYPE_ROUTES[seg];
  if (type && type !== 'full' && gate && !gate.some((x) => x === type || !!packs?.includes(x))) return false;
  const m = moduleOfPath(path);
  if (!m || modules.has(m)) return true;
  const hosts = PACK_ROUTES[seg];
  return !!packs && !!hosts && hosts.some((p) => packs.includes(p));
}

/** R6-B2: how many of `paths` (sidebar entries) shop mode hides — the sidebar's "N more features" link. */
export const countHidden = (paths: readonly string[], modules: ReadonlySet<ModuleId> | null, packs?: readonly string[]): number =>
  paths.filter((p) => !isPathVisible(p, modules, packs)).length;

/** Fired (on window) after the shop mode changes so the shell re-reads it without a reload. */
export const SHOP_MODE_EVENT = 'mrc:shop-mode';

/* ── UX-L1: the sidebar's rows (DashboardLayout) ── */

/** What the sidebar rule reads from the company settings (all optional). */
export interface NavSettings extends ShopModeSettings {
  industry_packs?: unknown;
  profiles?: readonly { companyGstin?: string }[];
}

/** Tally-style and set-up rows: in the sidebar for a full (CA) company or while Tally keys are on. */
const EXPERT_ROWS = ['/gateway', '/books?tab=coa&m=menu', '/design', '/practice'];
/** A tailored company sees these only with a GSTIN (owner decision 3); they come back once one is saved. */
const GSTIN_ROWS = ['/gst-reports', '/tds', '/exports'];
/** Reached through Bank or All tools in a tailored sidebar. */
const TAILOR_OFF = ['/cheques', '/loans'];

/**
 * Is this sidebar row shown (before the role check and the one-row "Your work" rule)? A company without `modules`
 * (full) keeps every row it had; `tally` = Tally keys on; `many` = the practice desk's "full or several companies".
 * Every hidden row stays one "All tools" click away (Ctrl+K, pages only).
 */
export function sidebarRow(path: string, s: NavSettings, tally: boolean, many: boolean): boolean {
  const modules = enabledModules(s);
  const type = s.business_type;
  if (!isPathVisible(path, modules, impliedPacks(s), type)) return false;
  if (EXPERT_ROWS.includes(path)) return (!modules || tally) && (many || path !== '/practice');
  if (!modules) return true;
  if (TAILOR_OFF.includes(path) || (!s.profiles?.some((p) => !!p.companyGstin?.trim()) && GSTIN_ROWS.includes(path))) return false;
  // A shop, restaurant or hotel bills at the counter: New invoice moves to All tools while POS shows.
  return !(path === '/invoice' && /^(kirana|restaurant|hotel)$/.test(type ?? '') && modules.has('pos'));
}

/**
 * "Your work": the first active pack with a desk names the row. Each entry is `packs:tab` (comma-separated packs; a lone
 * pack is its own tab id); the first three are billing desks on /recurring, the rest desks on /time.
 */
const WORK_DESKS = 'society fees leases solar,kusum:solar logistics,customs,courier,warehouse:shipments travel,events:trips manpower,security:deploy works clinic workshop fitness:members salon:appointments practice:matters'
  .split(' ')
  .map((d) => d.split(':'));

/** Desks that are tabs of Items & stock (retail, fuel, farm packs), `pack:tab:label` form; used when none above is on. */
const STOCK_DESKS = 'fuel lpg:fuel&view=lpg:gas pharmacy jewellery apparel electronics:devices agri_inputs:inputs dairy mill coldstore:cold fpo:members agri:farm'
  .split(' ')
  .map((d) => d.split(':'));

/** The active pack's desk as [href, label id] (its label is `nav.w.<id>`), or undefined. */
export function workDesk(packs: readonly string[]): [string, string] | undefined {
  const i = WORK_DESKS.findIndex(([ps]) => ps.split(',').some((p) => packs.includes(p)));
  if (i < 0) {
    const d = STOCK_DESKS.find(([p]) => packs.includes(p));
    return d && [`/inventory?tab=${d[1] ?? d[0]}`, d[2] ?? d[1] ?? d[0]];
  }
  const tab = WORK_DESKS[i][1] ?? WORK_DESKS[i][0];
  return [`/${i < 3 ? 'recurring' : 'time'}?tab=${tab}`, tab];
}

/* ── The trade's own words and first job (sidebar, Home, phone bar) ── */

/** Where this trade's day starts: tables, the counter, or a new invoice. */
export function mainJob(s: NavSettings): '/tables' | '/pos' | '/invoice' {
  const pos = !!s.modules?.includes('pos');
  if (pos && /^(restaurant|hotel)$/.test(s.business_type ?? '')) return '/tables';
  return pos && !sidebarRow('/invoice', s, false, false) ? '/pos' : '/invoice';
}

const PARTY_WORDS = 'clinic:patients fitness:members society:members hotel:guests fees:students'.split(' ').map((d) => d.split(':'));

/** What this trade calls its customers: a catalogue key (`nav.clients` = Customers for everyone else). */
export function partyKey(s: NavSettings): 'nav.clients' | 'nav.p.patients' | 'nav.p.members' | 'nav.p.guests' | 'nav.p.students' {
  const packs = impliedPacks(s);
  const w = s.modules && PARTY_WORDS.find(([p]) => packs.includes(p));
  return w ? (`nav.p.${w[1]}` as 'nav.p.patients') : 'nav.clients';
}
