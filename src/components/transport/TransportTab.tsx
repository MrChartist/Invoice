/**
 * Transport desk (`/distribution?tab=transport&view=&id=`, pack `transport`): LRs by where they stand (the first view)
 * with a page each, freight bills, trips with a page each, and vehicles. The sheets every view opens (book an LR, send,
 * delivered, collect, bill, receive, trip money, a vehicle, the GST option) live here once. The company's data is read
 * once per change. Nothing is read until the tab opens. Working papers: verify with your CA.
 */
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus, ReceiptText, Route, Truck } from 'lucide-react';
import { useT } from '../../i18n';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { isPackOn } from '../../lib/industry-packs';
import { keepInView } from '../../lib/keep-in-view';
import { localDb } from '../../lib/localDb';
import { todayInput } from '../../lib/utils';
import { loadLrs } from '../../lib/transport/consignment-notes';
import { loadGtaOptions } from '../../lib/transport/gta-option';
import { loadTrips } from '../../lib/transport/trips';
import { loadVehicles } from '../../lib/transport/vehicles';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { EmptyState } from '../ui/EmptyState';
import BillsView from './BillsView';
import LrForm from './LrForm';
import LrPage from './LrPage';
import LrView from './LrView';
import { BillSheet, CancelSheet, CollectSheet, PaySheet, PodSheet, SettingsSheet } from './lr-sheets';
import TripPage from './TripPage';
import TripsView from './TripsView';
import { AdvanceSheet, CloseSheet, ExpenseSheet, HireSheet, TripSheet, VehicleSheet } from './trip-sheets';
import VehiclesView from './VehiclesView';
import type { TrProps, TrSheet, TrSheetProps } from './tr-ui';

const VIEWS = { lrs: [ClipboardList, LrView], bills: [ReceiptText, BillsView], trips: [Route, TripsView], vehicles: [Truck, VehiclesView] } as const;
type View = keyof typeof VIEWS;

function Sheet({ s, ...p }: TrSheetProps & { s: TrSheet }) {
  switch (s.k) {
    case 'lr': return <LrForm {...p} lr={s.lr} />;
    case 'pod': return <PodSheet {...p} lr={s.lr} />;
    case 'cancel': return <CancelSheet {...p} lr={s.lr} />;
    case 'collect': return <CollectSheet {...p} lr={s.lr} />;
    case 'bill': return <BillSheet {...p} title={s.title} ids={s.ids} />;
    case 'pay': return <PaySheet {...p} bill={s.bill} />;
    case 'trip': return <TripSheet {...p} trip={s.trip} lr={s.lr} />;
    case 'exp': return <ExpenseSheet {...p} trip={s.trip} />;
    case 'adv': return <AdvanceSheet {...p} trip={s.trip} />;
    case 'hire': return <HireSheet {...p} trip={s.trip} />;
    case 'close': return <CloseSheet {...p} trip={s.trip} />;
    case 'vehicle': return <VehicleSheet {...p} vehicle={s.vehicle} />;
    default: return <SettingsSheet {...p} />;
  }
}

export default function TransportTab({ onDone }: { onDone: (msg: string, error?: boolean) => void }) {
  useT();
  const [params, setParams] = useSearchParams();
  const [tick, setTick] = useState(0);
  const [opened, act] = useState<TrSheet | null>(null);
  const refresh = useCallback(() => setTick((n) => n + 1), []);
  const data = useMemo(() => {
    void tick;
    return { lrs: loadLrs(), trips: loadTrips(), vehicles: loadVehicles(), options: loadGtaOptions(), clients: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c])), invoices: localDb.invoices.getAll() };
  }, [tick]);
  const asked = params.get('view') ?? '';
  const v: View = asked in VIEWS ? (asked as View) : 'lrs';
  const go = (view: string, id?: string) => setParams({ tab: 'transport', view, ...(id ? { id } : {}) }, { replace: !id });
  const props: TrProps = { ...data, today: todayInput(), notify: (m, tone) => onDone(m, tone === 'error'), refresh, go, act };
  // The bell opens the GST option by its old address (`view=settings`).
  const sheet = opened ?? (asked === 'settings' ? { k: 'settings' as const } : null);
  const close = () => { act(null); if (asked === 'settings') go('lrs'); };
  const id = params.get('id');
  const lr = v === 'lrs' ? data.lrs.find((l) => l.id === id) : undefined;
  const trip = v === 'trips' ? data.trips.find((t) => t.id === id) : undefined;
  const Body = VIEWS[v][1];
  return (
    <section className={css.desk} data-transport-tab>
      {!isPackOn(localDb.settings.get(), 'transport') && <p className={controls.hint}>{twT('packOffTransport')}</p>}
      <div className={controls.segment} role="tablist" aria-label={tdT('desk')} style={{ justifySelf: 'start', maxWidth: '100%' }}>
        {(Object.keys(VIEWS) as View[]).map((k) => {
          const Icon = VIEWS[k][0];
          return <button key={k} ref={k === v ? keepInView : undefined} type="button" role="tab" aria-selected={k === v} className={k === v ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => go(k)} data-tw-view={k}><Icon size={14} aria-hidden="true" /> {twT(`view.${k}`)}</button>;
        })}
      </div>
      {v === 'lrs' && !data.lrs.length
        ? <EmptyState icon={Truck} tone="orange" title={twT('lrEmpty')} text={tdT('noneText')} action={<button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'lr' })} data-lr-new><Plus size={16} aria-hidden="true" /> {twT('lrNew')}</button>} />
        : lr ? <LrPage key={lr.id} {...props} lr={lr} /> : trip ? <TripPage key={trip.id} {...props} trip={trip} /> : <Body {...props} />}
      <p className={controls.hint}>{twT('workingPaper')}</p>
      {sheet && <Sheet {...props} close={close} s={sheet} />}
    </section>
  );
}
