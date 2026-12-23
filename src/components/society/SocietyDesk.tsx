/**
 * R18 Society desk (`/recurring?tab=society&view=`, pack `society`): A's views `units` (units and members, import) and
 * `heads` (tariff, State defaults, preview) are in this chunk; B (`bills`, `gst`), C (`dues`) and D (`funds`,
 * `registers`) add one entry each in their block of `VIEWS`. Nothing is read until the tab opens.
 * Working papers — verify with your CA.
 */
import { Suspense, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useT } from '../../i18n';
import { hsT } from '../../i18n/areas/society-r18a';
import { hsbT } from '../../i18n/areas/society-r18b';
import { hscT } from '../../i18n/areas/society-r18c';
import { hsdT } from '../../i18n/areas/society-r18d';
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import desk from '../services-r10/services.module.css';
import UnitsView from './UnitsView';
import HeadsView from './HeadsView';
import BillsView from './BillsView';
import GstView from './GstView';
import DuesView from './DuesView';
import FundsView from './FundsView';
import RegistersView from './RegistersView';
import type { HsViewProps } from './hs-ui';

type View = { label: () => string; C: ComponentType<HsViewProps> | LazyExoticComponent<ComponentType<HsViewProps>> };
const VIEWS: Record<string, View> = {
  // R18-A
  units: { label: () => hsT('units'), C: UnitsView },
  heads: { label: () => hsT('heads'), C: HeadsView },
  // R18-B (in the desk chunk: one chunk saves the wrappers of five small ones)
  bills: { label: () => hsbT('bills'), C: BillsView },
  gst: { label: () => hsbT('gst'), C: GstView },
  // R18-C
  dues: { label: () => hscT('dues'), C: DuesView },
  // R18-D
  funds: { label: () => hsdT('funds'), C: FundsView },
  registers: { label: () => hsdT('registers'), C: RegistersView },
};

export default function SocietyDesk({ view, notify }: HsViewProps & { view?: string }) {
  useT();
  const [, setParams] = useSearchParams();
  const ids = Object.keys(VIEWS);
  const v = ids.includes(view ?? '') ? view! : 'units';
  const C = VIEWS[v].C;
  const [fresh, setFresh] = useState(false); // "New unit" on another view's empty state
  const go = (k: string, startNew = false) => { setFresh(startNew); setParams({ tab: 'society', view: k }, { replace: true }); };
  return (
    <section className={desk.stack} data-society-desk>
      <div className={controls.segment} role="tablist">
        {ids.map((k) => (
          <button key={k} type="button" role="tab" aria-selected={k === v} className={k === v ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => go(k)}>{VIEWS[k].label()}</button>
        ))}
      </div>
      <div className={surface.card}><div className={surface.cardBody}><Suspense fallback={null}><C notify={notify} startNew={fresh} onNewUnit={() => go('units', true)} /></Suspense></div></div>
      <p className={controls.hint}>{hsT('wp')}</p>
    </section>
  );
}
