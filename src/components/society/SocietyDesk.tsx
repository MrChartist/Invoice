/**
 * R18 Society desk (`/recurring?tab=society&view=`, pack `society`), one chunk: `dues` (who owes, the first view),
 * `bills`, `units`, `heads` (tariff), `funds`, `gst`, `registers`. Nothing is read until the tab opens.
 * Working papers — verify with your CA.
 */
import { useState, type ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { BookOpen, Building2, IndianRupee, Landmark, PiggyBank, ReceiptText, Tags, type LucideIcon } from 'lucide-react';
import { useT } from '../../i18n';
import { hsT } from '../../i18n/areas/society-r18a';
import { hsbT } from '../../i18n/areas/society-r18b';
import { hscT } from '../../i18n/areas/society-r18c';
import { hsdT } from '../../i18n/areas/society-r18d';
import { keepInView } from '../../lib/keep-in-view';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import UnitsView from './UnitsView';
import HeadsView from './HeadsView';
import BillsView from './BillsView';
import GstView from './GstView';
import DuesView from './DuesView';
import FundsView from './FundsView';
import RegistersView from './RegistersView';
import type { HsViewProps } from './hs-ui';

const VIEWS: Record<string, { label: () => string; Icon: LucideIcon; C: ComponentType<HsViewProps> }> = {
  dues: { label: () => hscT('dues'), Icon: IndianRupee, C: DuesView },
  bills: { label: () => hsbT('bills'), Icon: ReceiptText, C: BillsView },
  units: { label: () => hsT('units'), Icon: Building2, C: UnitsView },
  heads: { label: () => hsT('heads'), Icon: Tags, C: HeadsView },
  funds: { label: () => hsdT('funds'), Icon: PiggyBank, C: FundsView },
  gst: { label: () => hsbT('gst'), Icon: Landmark, C: GstView },
  registers: { label: () => hsdT('registers'), Icon: BookOpen, C: RegistersView },
};

export default function SocietyDesk({ view, notify }: HsViewProps & { view?: string }) {
  useT();
  const [, setParams] = useSearchParams();
  const ids = Object.keys(VIEWS);
  const v = ids.includes(view ?? '') ? view! : 'dues';
  const C = VIEWS[v].C;
  const [fresh, setFresh] = useState(false); // "New unit" on another view's empty state
  const go = (k: string, startNew = false) => { setFresh(startNew); setParams({ tab: 'society', view: k }, { replace: true }); };
  return (
    <section className={css.desk} data-society-desk={v}>
      <div className={controls.segment} role="tablist" aria-label={hsT('desk')} style={{ justifySelf: 'start', maxWidth: '100%' }}>
        {ids.map((k) => {
          const { Icon, label } = VIEWS[k];
          return <button key={k} ref={k === v ? keepInView : undefined} type="button" role="tab" aria-selected={k === v} className={k === v ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => go(k)}><Icon size={14} aria-hidden="true" /> {label()}</button>;
        })}
      </div>
      <C key={v} notify={notify} startNew={fresh} onNewUnit={() => go('units', true)} go={go} />
      <p className={controls.hint}>{hsT('wp')}</p>
    </section>
  );
}
