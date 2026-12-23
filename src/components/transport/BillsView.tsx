/**
 * R5-B2 freight bills: what is ready to bill, grouped by who pays, with one button each (or one for everyone), then
 * the bills made with what is still to receive, a reminder, and their LR list to print or save.
 */
import { useNavigate } from 'react-router-dom';
import { Download, Ellipsis, FileText, MessageCircle, Printer } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { invoiceOpen } from '../../lib/advances';
import { whatsappLink } from '../../lib/share';
import { formatCurrency, formatDate } from '../../lib/utils';
import { payerId } from '../../lib/transport/consignment-notes';
import { pickableLrs } from '../../lib/transport/freight-bill';
import type { ConsignmentNote } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { Menu } from '../ui/Menu';
import { annexure, freightSum, r2 } from './tr-desk-ui';
import type { TrProps } from './tr-ui';

export default function BillsView({ lrs, clients, invoices, today, act }: TrProps) {
  const navigate = useNavigate();
  const ready = new Map<string, ConsignmentNote[]>();
  for (const l of pickableLrs(lrs, invoices)) ready.set(payerId(l), [...(ready.get(payerId(l)) ?? []), l]);
  const got = (l: ConsignmentNote[]) => l.filter((x) => x.pod);
  const rows = [...ready].sort(([, a], [, b]) => freightSum(got(b)) - freightSum(got(a)));
  const delivered = rows.flatMap(([, l]) => got(l));
  const bills = invoices.filter((i) => i.lr_ids?.length && i.status !== 'Cancelled').map((b) => ({ b, due: r2(invoiceOpen(b)) }))
    .sort((x, y) => Number(y.due > 0) - Number(x.due > 0) || (x.due > 0 ? x.b.due_date.localeCompare(y.b.due_date) : y.b.issue_date.localeCompare(x.b.issue_date)));
  const sum = (l: typeof bills) => formatCurrency(r2(l.reduce((s, x) => s + x.due, 0)));
  const many = rows.filter(([, l]) => got(l).length).length > 1;
  return (
    <>
      <dl className={css.figures}>
        <div><dt>{tdT('toBillAmt')}</dt><dd data-fb-ready>{formatCurrency(freightSum(delivered))}</dd></div>
        <div><dt>{tdT('owedAmt')}</dt><dd data-fb-owed>{sum(bills)}</dd></div>
        <div><dt>{tdT('overdue')}</dt><dd>{sum(bills.filter((x) => x.b.due_date < today))}</dd></div>
        <div><dt>{tdT('monthAmt')}</dt><dd>{formatCurrency(r2(bills.filter((x) => x.b.issue_date.slice(0, 7) === today.slice(0, 7)).reduce((s, x) => s + (Number(x.b.taxable_value) || 0), 0)))}</dd></div>
      </dl>
      <div className={css.group}>
        <div className={css.tools}><h2>{tdT('readyT')}</h2><span className={css.gap} />{many && <button type="button" className={controls.btnPrimary} onClick={() => act({ k: 'bill', title: tdT('billAll'), ids: delivered.map((l) => l.id) })} data-fb-all>{tdT('billAll')}</button>}</div>
        <ul className={css.sheet}>
          {!rows.length && <li className={css.none}>{tdT('noReady')}</li>}
          {rows.map(([id, l]) => {
            const name = clients.get(id)?.name ?? '-', road = l.length - got(l).length;
            return (
              <li key={id} className={`${css.row} ${css.wrap}`} data-fb-party={name}>
                <span className={css.lead}><Avatar name={name} size={32} /><span className={css.who}><strong>{name}</strong><span>{tdT('nLr', { n: l.length })}{road > 0 && ` · ${tdT('notYet', { n: road })}`}</span></span></span>
                <span className={css.meta}><strong>{formatCurrency(freightSum(l))}</strong></span>
                <button type="button" className={`${!many && got(l).length ? controls.btnPrimary : controls.btnOutline} ${controls.btnSm}`} aria-label={`${tdT('n.bill')}: ${name}`} onClick={() => act({ k: 'bill', title: name, ids: l.map((x) => x.id) })} data-fb-make>{tdT('n.bill')}</button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className={css.group}>
        <h2>{tdT('madeT')}</h2>
        <ul className={css.sheet}>
          {!bills.length && <li className={css.none}>{tdT('noBills')}</li>}
          {bills.slice(0, 200).map(({ b, due }) => {
            const who = b.client?.name ?? '-', late = due > 0 && b.due_date < today;
            return (
              <li key={b.id} className={`${css.row} ${css.wrap}`} data-fb-bill={b.invoice_number}>
                <button type="button" className={css.open} onClick={() => navigate(`/invoice/${b.id}`)}>
                  <span className={css.who}><strong>{who}</strong><span>{b.invoice_number} · {formatDate(b.issue_date)} · {tdT('nLr', { n: b.lr_ids!.length })}{b.reverse_charge ? ` · ${twT('rcm')}` : ''}</span></span>
                </button>
                <span className={css.meta}><strong>{formatCurrency(due > 0 ? due : b.total)}</strong><span className={late ? css.alert : undefined}>{due > 0 ? (late ? tdT('overdue') : formatDate(b.due_date)) : tdT('settled')}</span></span>
                {due > 0 && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${tdT('receive')}: ${b.invoice_number}`} onClick={() => act({ k: 'pay', bill: b })} data-fb-receive>{tdT('receive')}</button>}
                <Menu label={b.invoice_number} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${tdT('more')}: ${b.invoice_number}`} triggerClassName="btn ghost icon" items={[
                  { label: tdT('openDoc'), icon: <FileText size={16} />, onSelect: () => navigate(`/invoice/${b.id}`) },
                  ...(due > 0 ? [{ label: tdT('whats'), icon: <MessageCircle size={16} />, onSelect: () => window.open(whatsappLink(clients.get(b.client?.id ?? '')?.phone ?? b.client?.phone, tdT('remind', { who, a: formatCurrency(due), n: b.invoice_number })), '_blank', 'noopener') }] : []),
                  { label: twT('annexure'), icon: <Printer size={16} />, onSelect: () => annexure(b, lrs, 'print') },
                  { label: tdT('csv'), icon: <Download size={16} />, onSelect: () => annexure(b, lrs, 'csv') },
                ]} />
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}
