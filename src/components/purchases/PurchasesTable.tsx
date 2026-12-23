import { Banknote, Paperclip } from 'lucide-react';
import type { PurchaseRecord } from '../../types/purchases';
import { balanceOf, deriveStatus } from '../../lib/purchases';
import { cn, formatCurrency, formatDate } from '../../lib/utils';
import { PurchaseStatusBadge } from './PurchaseStatusBadge';
import { useT } from '../../i18n';
import { purT, purCategory } from '../../i18n/areas/purchases';
import { RowActions } from '../ui/HeaderActions';
import surface from '../../styles/surface.module.css';
import styles from './purchases.module.css';
import tabStyles from './VendorsTab.module.css';
import { useListKeys } from '../../lib/keys/use-list-keys'; // R20-D5

export interface PurchasesTableProps {
  rows: PurchaseRecord[];
  today: string;
  onPay: (p: PurchaseRecord) => void;
  onEdit: (p: PurchaseRecord) => void;
  onDelete: (p: PurchaseRecord) => void;
}

export function PurchasesTable({ rows, today, onPay, onEdit, onDelete }: PurchasesTableProps) {
  useT(); // re-render on a language switch (5.4)
  // R20-D5 (Tally keys): ↑ ↓ move, Enter opens the bill, Alt+D = the row's Delete button.
  const list = useListKeys(rows.length, (i) => onEdit(rows[i]), { del: (i) => onDelete(rows[i]) });
  return (
    <div className={surface.tableWrap}>
      <table className={surface.table}>
        <thead>
          <tr>
            <th>{purT('thVendor')}</th>
            <th>{purT('thDate')}</th>
            <th>{purT('thStatus')}</th>
            <th className={surface.numeric}>{purT('thTotal')}</th>
            <th className={surface.numeric}>{purT('thBalance')}</th>
            <th aria-label={purT('thActions')} />
          </tr>
        </thead>
        <tbody id={list.bodyId}>
          {rows.map((p, i) => {
            const status = deriveStatus(p, today);
            const balance = balanceOf(p);
            const tax = p.cgst + p.sgst + p.igst;
            const named = `${p.vendor_name} ${p.bill_number ?? ''}`.trim();
            return (
              <tr key={p.id} {...list.row(i)}>
                <td data-col="name">
                  <div className={tabStyles.name}>
                    <span className={styles.oneLine} title={p.vendor_name || undefined}>{p.vendor_name || purCategory(p.category)}</span>
                    <span className={styles.kindTag}>{p.kind === 'EXPENSE' ? purT('kindExpense') : purT('kindBill')}</span>
                    {p.attachments?.length ? (
                      <span className={styles.kindTag} title={purT(p.attachments.length === 1 ? 'attachedOne' : 'attachedMany', { n: p.attachments.length })} aria-label={purT(p.attachments.length === 1 ? 'attachedOne' : 'attachedMany', { n: p.attachments.length })}>
                        <Paperclip size={11} aria-hidden="true" /> {p.attachments.length}
                      </span>
                    ) : null}
                  </div>
                  <div className={tabStyles.sub}>{[p.vendor_name && purCategory(p.category), p.bill_number].filter(Boolean).join(' · ')}</div>
                </td>
                <td data-col="date" style={{ whiteSpace: 'nowrap' }}>
                  {formatDate(p.date)}
                  {p.due_date && p.kind === 'PURCHASE' && (
                    <div className={cn(tabStyles.sub, status === 'Overdue' && styles.overdue)}>{purT('due', { date: formatDate(p.due_date) })}</div>
                  )}
                </td>
                <td><PurchaseStatusBadge status={status} /></td>
                <td className={surface.numeric} data-col="num">
                  {formatCurrency(p.total)}
                  {tax > 0 && <div className={tabStyles.sub}>{purT('thGst')} {formatCurrency(tax)}{p.itc_eligible && <> <span className={styles.itcTag}>ITC</span></>}</div>}
                </td>
                <td className={surface.numeric} data-col="num">{balance > 0 ? formatCurrency(balance) : '-'}</td>
                <td>
                  {/* UX-C (R7): "Pay" visible while something is due; history, edit and delete in the row menu. */}
                  <RowActions
                    label={purT('thActions') + ': ' + named}
                    primary={balance > 0 && (
                      <button type="button" className="btn sm" onClick={() => onPay(p)} aria-label={purT('paymentsFor', { name: named })}>
                        <Banknote size={14} aria-hidden="true" /> {purT('recordPayment')}
                      </button>
                    )}
                    more={[
                      balance <= 0 && { label: purT('paymentHistory'), onSelect: () => onPay(p) },
                      { label: purT('edit'), onSelect: () => onEdit(p) },
                      { label: purT('delete'), destructive: true, separator: true, onSelect: () => onDelete(p) },
                    ]}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
