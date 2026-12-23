/**
 * R6-B1: the palette's lazy "Tabs" and "Features" groups. Loaded on the palette's first open (one dynamic import),
 * so the tab registries, synonyms and titles never reach first paint.
 */
import { searchAll, type SearchResult, type StaticEntry } from '../../lib/search';
import { localDb } from '../../lib/localDb';
import { TAB_PAGES, buildTabIndex, offForBusiness, tabAllowed, withSynonyms } from '../../lib/palette/tab-index';
import { can, type AccessAction } from '../../lib/access';
import { FEATURE_ROWS } from '../../lib/features-catalog';
import { featureText } from '../settings/feature-text';
import { loadKhataReport } from '../../lib/khata-actions';
import { formatCurrency } from '../../lib/utils';
import { khataT } from '../../i18n/areas/khata';
import { reachT } from '../../i18n/areas/reach';
import { t } from '../../i18n/index';
import { tabsT } from '../../i18n/areas/discover-r6-tabs';

export { withSynonyms };

/**
 * A customer found by name opens their own statement with the balance beside the name, and the best match offers
 * "Payment in" and "New invoice" for them. One closure per palette open: the balances are worked out on the first
 * customer hit, never while typing something else. A customer with no entries yet opens their details.
 */
export function partyDesk(allow: (a: AccessAction) => boolean = can): (found: readonly SearchResult[]) => SearchResult[] {
  let parties: Map<string, number> | null = null;
  const net = (id: string) => (parties ??= new Map(loadKhataReport().report.parties.map((p) => [p.key, p.net]))).get(id);
  return (found) => {
    let first = true;
    return found.flatMap((r) => {
      const id = r.group === 'clients' && !r.company && r.id.startsWith('client:') ? r.id.slice(7) : '';
      if (!id || !localDb.clients.getById(id)) return [r];
      const due = net(id);
      const balance = due === undefined ? '' : due > 0.004 ? khataT('toCollect', { amount: formatCurrency(due) }) : due < -0.004 ? khataT('advance', { amount: formatCurrency(-due) }) : khataT('settled');
      const row: SearchResult = {
        ...r,
        subtitle: [balance, r.subtitle].filter(Boolean).join(' · '),
        href: due === undefined ? (allow('master.edit') ? `/clients?edit=${encodeURIComponent(id)}` : r.href) : `/receivables?tab=statements&party=${encodeURIComponent(id)}`,
      };
      if (!first) return [row];
      first = false;
      const act = (key: string, title: string, href: string): SearchResult => ({ id: `${key}:${id}`, group: 'clients', title: `${title}: ${r.title}`, icon: 'action', href, score: r.score, ranges: [] });
      return [
        row,
        ...(allow('payment.record') ? [act('receive', reachT('qa.payment'), `/clients?receive=${encodeURIComponent(id)}`)] : []),
        ...(allow('doc.create') ? [act('bill', t('nav.newInvoice'), `/invoice?party=${encodeURIComponent(id)}`)] : []),
      ];
    });
  };
}

/** Every tab of every page this role may open (QA7 G8), marked "(hidden)" where shop mode hides its screen. */
export function tabDestinations(allow: (a: AccessAction) => boolean = can): StaticEntry[] {
  return buildTabIndex(localDb.settings.get(), allow);
}

/**
 * UX-L8: is this deep link offered for the company's kind of business? A page it never uses (a kirana's Tables or
 * Production) is left out of the search rows; "All tools" (Go To) still lists the page itself.
 */
export function offeredHere(): (href: string) => boolean {
  const s = localDb.settings.get();
  return (href) => !offForBusiness(href, s);
}

/**
 * Settings → Features rows (modules, packs, advanced options); each opens the Features tab filtered to it. QA7 G8:
 * offered only while the role may open that tab.
 */
export function featureDestinations(allow: (a: AccessAction) => boolean = can): StaticEntry[] {
  const settings = TAB_PAGES.find((p) => p.key === 'settings');
  if (settings && !tabAllowed(settings, 'features', allow)) return [];
  return FEATURE_ROWS.map((row) => {
    const { title, who } = featureText(row);
    return {
      id: `feat:${row.id}`,
      title,
      subtitle: `${tabsT('group.features')} · ${who}`,
      icon: 'page',
      href: `/settings?tab=features&q=${encodeURIComponent(title)}`,
      keywords: ['feature', 'switch on', 'enable', row.id.split('.')[1]],
    };
  });
}

/** A help topic as the palette needs it (`helpIndex()` rows). */
export interface HelpIndexRow {
  id: string;
  title: string;
  hiTitle?: string;
}

/** R6-A2: every help topic (lazy registry + topic chunks), loaded once; `helpRows` maps it per open. */
export const loadHelpIndex = async (hi = false): Promise<HelpIndexRow[]> => (await import('../../lib/help/registry')).helpIndex({ hi });

/** QA7 G9: help rows in the language of THIS open (the titles used to keep the language of the first open). */
export function helpRows(rows: readonly HelpIndexRow[], lang: string): StaticEntry[] {
  const hi = lang === 'hi';
  return rows.map((r) => ({
    id: `help:${r.id}`,
    title: hi && r.hiTitle ? r.hiTitle : r.title,
    icon: 'page',
    href: `help:${r.id}`,
    keywords: [(hi ? r.title : r.hiTitle) ?? '', r.id.replace(/[:-]/g, ' ')],
  }));
}

/** Scores static rows only (no documents are read): the palette's extra groups. */
export function searchRows(query: string, rows: StaticEntry[], perGroup = 6): SearchResult[] {
  if (!rows.length || !query.trim()) return [];
  return searchAll(query, { data: { pages: rows, actions: [], invoices: [], clients: [], items: [] }, perGroup });
}

export const discoverLabels = () => ({ tabs: tabsT('group.tabs'), help: tabsT('group.help'), features: tabsT('group.features'), tryHint: tabsT('try') });
