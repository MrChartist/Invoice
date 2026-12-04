/**
 * UX-L5 wizard search: the label of every searchable choice (its own area, English and Hindi) and the text a typed word
 * is matched against (labels + the search words in `first-run.ts`). Lazy: only the setup wizard imports it.
 */
import { rankEntries, searchEntries, type CardId, type SearchEntry } from '../../lib/onboarding-kinds';
import { reachT } from '../../i18n/areas/reach';
import { frT } from '../../i18n/areas/first-run';
import { agPickT } from '../../i18n/areas/agri-r12-pick';
import { mfPickT } from '../../i18n/areas/mfg-r13a-pick';
import { psPickT } from '../../i18n/areas/prof-r14a-pick';
import { tvT } from '../../i18n/areas/travel-r15b';
import { mpPickT } from '../../i18n/areas/manpower-r17a-pick';
import { hsPickT } from '../../i18n/areas/society-r18a-pick';
import { lgPickT } from '../../i18n/areas/logistics-r19a-pick';
import { fuPickT } from '../../i18n/areas/fuel-r21a-pick';
import { soPickT } from '../../i18n/areas/solar-r22a-pick';
import { svPickT } from '../../i18n/areas/services-r10-pick';
import { cnPickT } from '../../i18n/areas/construction-r11-pick';
import { pickT } from '../../i18n/areas/retail-r9-pick';
import { trT } from '../../i18n/areas/trade-r8c';

/** An area translator read loosely (labels in English and Hindi, whichever the device has loaded). */
export type Area = ((key: string) => string) & { en: Record<string, string>; hi: Record<string, string>; load: () => Promise<void> };
const A = (t: unknown) => t as Area;
const SPECIAL_LABEL: Partial<Record<CardId, Area>> = { agri: A(agPickT), mfg: A(mfPickT), society: A(hsPickT), logistics: A(lgPickT), fuel: A(fuPickT), solar: A(soPickT) };
const KIND_AREA: Record<string, [Area, string]> = {
  kirana: [A(pickT), 'kind'], wholesale: [A(trT), 'trade'], contractor: [A(cnPickT), 'kind'], services: [A(svPickT), 'kind'], professional: [A(psPickT), 'kind'], travel: [A(tvT), 'kind'],
  manpower: [A(mpPickT), 'kind'], agri: [A(agPickT), 'kind'], mfg: [A(mfPickT), 'kind'], society: [A(hsPickT), 'kind'], logistics: [A(lgPickT), 'kind'], fuel: [A(fuPickT), 'kind'], solar: [A(soPickT), 'kind'],
};

/** The label of a search entry: its area and key. */
export function entryLabel(e: SearchEntry): [Area, string] {
  if (e.kind) {
    const [t, prefix] = KIND_AREA[e.parent ?? e.card];
    return [t, `${prefix}.${e.kind}`];
  }
  const special = SPECIAL_LABEL[e.card];
  return special ? [special, 'card'] : [A(reachT), `type.${e.card}`];
}

export const ENTRIES = searchEntries();

/** What a typed word is matched against: the label in English and Hindi, and the entry's search words. */
export const entryText = (e: SearchEntry): string => {
  const [t, key] = entryLabel(e);
  const kw = `kw.${e.id}`;
  return [t.en[key], t.hi[key], A(frT).en[kw], A(frT).hi[kw]].filter(Boolean).join(' ');
};

/** Every area the search reads: fetched once when Hindi is typed on a device set to another language. */
export const SEARCH_AREAS: Area[] = [...new Set([A(frT), A(reachT), ...Object.values(SPECIAL_LABEL).map((x) => x!), ...Object.values(KIND_AREA).map((x) => x[0])])];

/** The best matches for what was typed (at most eight). */
export const searchKinds = (query: string): SearchEntry[] => rankEntries(query, ENTRIES, entryText);
