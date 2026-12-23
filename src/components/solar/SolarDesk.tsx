/**
 * R22 Solar desk (`/time?tab=solar&view=`, packs `solar` / `kusum`). Views are mounted by file name
 * (`import.meta.glob` over `./*View.tsx`, each its own lazy chunk) except `jobs`, which ships in the desk chunk with the
 * helpers later views share (`so-ui.tsx`). A wrote every view's label, icon and pack here (PRD §1.3, §1.5); B–D add
 * `*View.tsx` files only. A view whose file is missing or whose pack is off is not listed (its URL still opens it, when
 * the file exists). Nothing is read until the tab opens. Working papers — verify with your CA.
 */
import { lazy, Suspense, useState, type ComponentType } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Calculator, ClipboardList, FileText, Landmark, ShieldCheck, Tags, Wallet, Zap } from 'lucide-react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { activePacks, type PackId } from '../../lib/industry-packs';
import { localDb } from '../../lib/localDb';
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import desk from '../services-r10/services.module.css';
import JobsView from './JobsView';
import type { SoViewProps } from './so-ui';

const FILES = import.meta.glob<{ default: ComponentType<SoViewProps> }>(['./*View.tsx', '!./{Jobs,Quote,Money,Subsidy,Install,Cmc}View.tsx']);
// The daily views share one lazy chunk; any other view is lazy by file name.
const job = (k: 'quote' | 'money' | 'subsidy' | 'install' | 'cmc') => lazy(() => import('./job-views').then((m) => ({ default: m[k] })));
const AboutStrip = lazy(() => import('../help/AboutStrip'));
/** Every Round 22 view in desk order, with its icon (PRD §1.5) and pack. */
const ORDER = [['jobs', ClipboardList, 'solar'], ['quote', Calculator, 'solar'], ['money', Wallet, 'solar'], ['subsidy', Landmark, 'solar'], ['install', Tags, 'solar'], ['cmc', ShieldCheck, 'solar'], ['kusum', Zap, 'kusum'], ['statutory', FileText, 'solar']] as const satisfies readonly (readonly [string, unknown, PackId])[];
type View = (typeof ORDER)[number][0];
const load = (v: string) => FILES[`./${v[0].toUpperCase()}${v.slice(1)}View.tsx`];
const VIEWS: Record<string, ComponentType<SoViewProps>> = { ...Object.fromEntries(ORDER.filter(([v]) => v !== 'jobs' && load(v)).map(([v]) => [v, lazy(load(v))])), jobs: JobsView, quote: job('quote'), money: job('money'), subsidy: job('subsidy'), install: job('install'), cmc: job('cmc') };

export default function SolarDesk({ view, notify }: { view?: string } & SoViewProps) {
  useT();
  const [, setParams] = useSearchParams();
  const on = activePacks(localDb.settings.get());
  const ids = ORDER.filter(([v, , p]) => VIEWS[v] && (v === view || on.includes(p) || (p === 'solar' && on.includes('kusum'))));
  const v = (VIEWS[view ?? ''] ? view : 'jobs') as View;
  const Body = VIEWS[v];
  const [fresh, setFresh] = useState(false); // "New job" on another view's empty state
  const go = (k: string, startNew = false) => { setFresh(startNew); setParams({ tab: 'solar', view: k }, { replace: true }); };
  return (
    <section className={desk.stack} data-solar-desk>
      <Suspense fallback={null}><AboutStrip /></Suspense>
      <div className={controls.segment} role="tablist">
        {ids.map(([k, Icon]) => (
          <button key={k} type="button" role="tab" aria-selected={k === v} className={k === v ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => go(k)} data-solar-view={k}><Icon size={14} /> {soT(k)}</button>
        ))}
      </div>
      <div className={surface.card}><div className={surface.cardBody}><Suspense fallback={null}><Body notify={notify} startNew={fresh} onNewJob={() => go('jobs', true)} /></Suspense></div></div>
      <p className={controls.hint}>{soT('wp')}</p>
    </section>
  );
}
