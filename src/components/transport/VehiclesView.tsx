/** R5-B3 vehicles: which are free and which are out, papers that end soon first; a row opens the vehicle to change it. */
import { Plus, Truck } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { formatDate } from '../../lib/utils';
import { docAlerts } from '../../lib/transport/vehicles';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { EmptyState } from '../ui/EmptyState';
import type { TrProps } from './tr-ui';

export default function VehiclesView({ vehicles, trips, today, go, act }: TrProps) {
  const add = <button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'vehicle' })} data-veh-new><Plus size={16} aria-hidden="true" /> {twT('vehicleNew')}</button>;
  if (!vehicles.length) return <EmptyState icon={Truck} title={twT('vehicleEmpty')} action={add} />;
  const due = docAlerts(vehicles, today);
  const out = (id: string) => trips.find((t) => t.vehicle_id === id && t.status === 'open');
  const first = (id: string) => due.find((a) => a.vehicle.id === id)?.doc.expires_on ?? '9';
  const rows = [...vehicles].sort((a, b) => first(a.id).localeCompare(first(b.id)) || a.reg_no.localeCompare(b.reg_no));
  return (
    <>
      <dl className={css.figures} style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
        <div><dt>{tdT('freeV')}</dt><dd>{vehicles.filter((v) => !out(v.id)).length}</dd></div>
        <div><dt>{tdT('road')}</dt><dd>{vehicles.filter((v) => out(v.id)).length}</dd></div>
        <div><dt>{tdT('dueP')}</dt><dd className={due.length ? css.alert : undefined} data-veh-due>{due.length}</dd></div>
      </dl>
      <div className={css.tools}><h2 className={css.head}>{tdT('allV')}</h2><span className={css.gap} />{add}</div>
      <ul className={css.sheet}>
        {rows.map((v) => {
          const t = out(v.id), mine = due.filter((a) => a.vehicle.id === v.id);
          const next = [...v.docs].sort((a, b) => a.expires_on.localeCompare(b.expires_on)).find((d) => d.expires_on >= today);
          return (
            <li key={v.id} className={css.row} data-veh-row={v.reg_no}>
              <button type="button" className={css.open} onClick={() => act({ k: 'vehicle', vehicle: v })}>
                <Truck size={20} aria-hidden="true" />
                <span className={css.who}>
                  <strong>{v.reg_no}</strong>
                  <span>{[tdT(v.own ? 'ownV' : 'hiredV'), v.type, v.capacity_kg && tdT('kg', { n: v.capacity_kg.toLocaleString('en-IN') })].filter(Boolean).join(' · ')}</span>
                  {mine.length ? mine.map((a) => <span key={a.doc.kind} className={css.alert}>{tdT(a.expired ? 'docOver' : 'docDue', { k: twT(`doc.${a.doc.kind}`), d: formatDate(a.doc.expires_on) })}</span>)
                    : <span>{next ? tdT('docDue', { k: twT(`doc.${next.kind}`), d: formatDate(next.expires_on) }) : tdT('noDocs')}</span>}
                </span>
              </button>
              {t ? <button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} aria-label={tdT('away', { t: t.number })} onClick={() => go('trips', t.id)}>{tdT('road')}</button> : <span className={css.free}>{tdT('freeV')}</span>}
            </li>
          );
        })}
      </ul>
    </>
  );
}
