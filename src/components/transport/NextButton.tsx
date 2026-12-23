/** The one thing to do now for an LR: send it, mark it delivered, collect the freight or make its bill. */
import { tdT } from '../../i18n/areas/transport-desk';
import { payerId } from '../../lib/transport/consignment-notes';
import { nextOfLr } from '../../lib/transport/lr-desk';
import type { ConsignmentNote } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import type { TrProps } from './tr-ui';

export function NextButton({ lr, invoices, clients, act, small }: Pick<TrProps, 'invoices' | 'clients' | 'act'> & { lr: ConsignmentNote; small?: boolean }) {
  const n = nextOfLr(lr, invoices);
  if (!n) return null;
  const run = () => act(n === 'send' ? { k: 'trip', lr } : n === 'bill' ? { k: 'bill', title: clients.get(payerId(lr))?.name ?? '', ids: [lr.id] } : { k: n, lr });
  return <button type="button" className={small ? `${controls.btnOutline} ${controls.btnSm}` : controls.btnPrimary} aria-label={small ? `${tdT(`n.${n}`)}: ${lr.number}` : undefined} onClick={run} data-lr-next={n}>{tdT(`n.${n}`)}</button>;
}
