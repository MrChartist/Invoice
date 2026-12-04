import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Banknote, CalendarClock, Download, Search, Wallet } from 'lucide-react';
import {
  chequeSummary,
  chequesCsv,
  deleteCheque,
  filterCheques,
  loadCheques,
  linkedPaymentMissing,
  nextStatuses,
  type ChequeFilter,
} from '../lib/cheques';
import { isPostDated, validUntil } from '../lib/cheque-reminders';
import { localDb } from '../lib/localDb';
import { purchasesDb } from '../lib/purchases';
import { downloadText } from '../lib/download';
import { formatDate, formatMoney, todayInput } from '../lib/utils';
import type { Cheque, ChequeDirection, ChequeStatus } from '../types/cheques';
import { Page } from '../components/ui/Page';
import { StatCard } from '../components/ui/StatCard';
import { EmptyState } from '../components/ui/EmptyState';
import { HeaderActions, RowActions } from '../components/ui/HeaderActions';
import { defineArea } from '../i18n/area';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/useToast';
import { ChequeFormModal } from '../components/cheques/ChequeFormModal';
import { ChequeActionModal } from '../components/cheques/ChequeActionModal';
import { ChequePrintModal } from '../components/cheques/ChequePrintModal';
import controls from '../styles/controls.module.css';
import surface from '../styles/surface.module.css';
import styles from '../components/cheques/Cheques.module.css';
import { useT } from '../i18n';
import { chqT } from '../i18n/areas/cheques';
import { SelectField } from '../components/ui/SelectField';

const actionLabel = (s: ChequeStatus): string =>
  s === 'deposited' || s === 'presented' || s === 'cleared' || s === 'bounced' || s === 'cancelled' ? chqT(`act.${s}`) : chqT(`st.${s}`);

const STATUS_TONE: Record<ChequeStatus, string> = {
  received: surface.badgeSent,
  issued: surface.badgeSent,
  deposited: surface.badgePartial,
  presented: surface.badgePartial,
  cleared: surface.badgePaid,
  bounced: surface.badgeOverdue,
  cancelled: surface.badgeCancelled,
};

const inr = (n: number) => `₹${formatMoney(n)}`;

/** UX-C (R14): the register download, named as the act. */
const chqUxT = defineArea({ dlCsv: 'Download CSV' } as const, { dlCsv: 'CSV डाउनलोड करें' });

/** Cheque register & PDC tracking, cheque printing (roadmap 6.26). */
export function Cheques() {
  const { lang } = useT(); // re-render on a language switch (5.4); `docLabel` depends on it (QA19 U4)
  const [params, setParams] = useSearchParams();
  const dirParam = params.get('dir');
  const direction: ChequeDirection | 'all' = dirParam === 'received' || dirParam === 'issued' ? dirParam : 'all';
  const status = (params.get('status') ?? 'open') as ChequeFilter['status'];
  const [query, setQuery] = useState('');
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState<{ open: boolean; direction: ChequeDirection; cheque: Cheque | null }>({ open: false, direction: 'received', cheque: null });
  const [action, setAction] = useState<{ cheque: Cheque; to: ChequeStatus } | null>(null);
  const [printing, setPrinting] = useState<Cheque | null>(null);
  const [deleting, setDeleting] = useState<Cheque | null>(null);
  const { notify, toastNode } = useToast();
  const today = todayInput();

  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const all = useMemo(() => loadCheques(), [version]);
  const rows = useMemo(() => filterCheques(all, { direction, status, query }, today), [all, direction, status, query, today]);
  const summary = useMemo(() => chequeSummary(all, today), [all, today]);
  // Cheques whose recorded payment was deleted with its invoice / bill: shown, and editable / deletable again.
  const missing = useMemo(() => new Set(all.filter((c) => (c.payment_id || c.purchase_payment_id) && linkedPaymentMissing(c)).map((c) => c.id)), [all]);
  const bouncedParties = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of all) if (c.direction === 'received' && (c.bounce_count ?? 0) > 0) m.set(c.client_id || c.party_name.toLowerCase(), (m.get(c.client_id || c.party_name.toLowerCase()) ?? 0) + (c.bounce_count ?? 0));
    return m;
  }, [all]);
  const docLabel = useMemo(() => {
    const inv = new Map(localDb.invoices.getAll().map((i) => [i.id, i.invoice_number]));
    const bills = new Map(purchasesDb.all().map((b) => [b.id, b.bill_number || chqT('billWord')]));
    return (c: Cheque) =>
      c.invoice_id ? { text: inv.get(c.invoice_id) ?? chqT('deletedInvoice'), to: inv.has(c.invoice_id) ? `/invoice/${c.invoice_id}` : undefined }
      : c.purchase_id ? { text: bills.get(c.purchase_id) ?? chqT('deletedBill'), to: bills.has(c.purchase_id) ? '/expenses' : undefined }
      : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version, lang]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    setParams(next, { replace: true });
  };
  const refresh = () => setVersion((v) => v + 1);

  const remove = (c: Cheque) => {
    try {
      deleteCheque(c.id);
      refresh();
      notify(chqT('deleted', { number: c.number }));
    } catch (err) {
      notify((err as Error).message, 'error');
    }
  };

  return (
    <Page
      title={chqT('title')}
      subtitle={chqT('subtitle')}
      actions={
        // UX-C (R1): one primary (Cheque received) + "More actions": issue a cheque, download the register.
        <HeaderActions
          primary={
            <button type="button" className={controls.btnPrimary} onClick={() => setForm({ open: true, direction: 'received', cheque: null })}>
              <ArrowDownLeft size={16} /> {chqT('receivedBtn')}
            </button>
          }
          more={[
            { label: chqT('issue'), icon: <ArrowUpRight size={16} />, onSelect: () => setForm({ open: true, direction: 'issued', cheque: null }) },
            { label: chqUxT('dlCsv'), icon: <Download size={16} />, separator: true, disabled: !all.length, onSelect: () => downloadText(`cheque-register-${today}.csv`, chequesCsv(rows), 'text/csv') },
          ]}
        />
      }
    >

      <div className={surface.statGrid}>
        <StatCard label={chqT('inHand')} icon={Wallet} value={inr(summary.inHand.amount)} hint={chqT('toDeposit', { n: summary.inHand.count })} />
        <StatCard label={chqT('pdc')} icon={CalendarClock} tone={summary.postDatedIn.amount > 0 ? 'warning' : undefined} value={inr(summary.postDatedIn.amount)} hint={chqT('pdcHint', { n: summary.postDatedIn.count })} />
        <StatCard label={chqT('inClearing')} icon={Banknote} tone="brand" value={inr(summary.inClearing.amount)} hint={chqT('nDeposited', { n: summary.inClearing.count })} />
        <StatCard label={chqT('issuedOpen')} icon={ArrowUpRight} tone={summary.issuedOpen.amount > 0 ? 'loss' : undefined} value={inr(summary.issuedOpen.amount)} hint={summary.issuedOpen.count === 1 ? chqT('nChequesOne') : chqT('nChequesMany', { n: summary.issuedOpen.count })} />
        {summary.bounced.count > 0 && <StatCard label={chqT('bounced')} icon={AlertTriangle} tone="loss" value={inr(summary.bounced.amount)} hint={chqT('followUp', { n: summary.bounced.count })} />}
      </div>

      <section className={surface.card}>
        {/* UX-C (R5): search first with the glass, then the direction .seg, then the status select. */}
        <div className={styles.filters} data-filter-bar>
          <label className={controls.search + ' ' + styles.search}>
            <Search size={16} />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={chqT('searchPh')} aria-label={chqT('search')} />
          </label>
          <div className={controls.segment} role="radiogroup" aria-label={chqT('direction')}>
            {(['all', 'received', 'issued'] as const).map((d) => (
              <button key={d} type="button" role="radio" aria-checked={direction === d} className={direction === d ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => setParam('dir', d === 'all' ? '' : d)}>
                {d === 'all' ? chqT('all') : d === 'received' ? chqT('received') : chqT('issued')}
              </button>
            ))}
          </div>
          <SelectField className={controls.select} aria-label={chqT('show')} value={status} onChange={(e) => setParam('status', e.target.value === 'open' ? '' : e.target.value)}>
            <option value="open">{chqT('open')}</option>
            <option value="pdc">{chqT('pdcOnly')}</option>
            <option value="all">{chqT('allCheques')}</option>
            {(['received', 'deposited', 'cleared', 'bounced', 'issued', 'presented', 'cancelled'] as ChequeStatus[]).map((s) => (
              <option key={s} value={s}>{chqT(`st.${s}`)}</option>
            ))}
          </SelectField>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            icon={Banknote}
            title={all.length ? chqT('noMatch') : chqT('none')}
            text={all.length ? chqT('noMatchText') : chqT('noneText')}
          />
        ) : (
          <div className={surface.tableWrap}>
            <table className={surface.table}>
              <caption className={surface.srOnly}>{chqT('caption')}</caption>
              <thead>
                <tr>
                  <th>{chqT('chequeDate')}</th>
                  <th>{chqT('noBank')}</th>
                  <th>{chqT('party')}</th>
                  <th>{chqT('against')}</th>
                  <th className={styles.numeric}>{chqT('amount')}</th>
                  <th>{chqT('status')}</th>
                  <th className={styles.numeric}>{chqT('actions')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const pdc = isPostDated(c, today) && (c.status === 'received' || c.status === 'issued');
                  const doc = docLabel(c);
                  const bounces = c.direction === 'received' ? bouncedParties.get(c.client_id || c.party_name.toLowerCase()) ?? 0 : 0;
                  const expired = c.status === 'received' && validUntil(c.cheque_date) < today;
                  // Steps that undo nothing first ("Deposit", "Cleared"); "Bounced" / "Cancel" only in the menu.
                  const steps = [...nextStatuses(c)].sort((x, y) => Number(x === 'bounced' || x === 'cancelled') - Number(y === 'bounced' || y === 'cancelled'));
                  const soft = (x?: string) => !!x && x !== 'bounced' && x !== 'cancelled';
                  const lead = soft(steps[0]) ? steps[0] : undefined;
                  const locked = !!(c.payment_id || c.purchase_payment_id) && !missing.has(c.id);
                  return (
                    <tr key={c.id}>
                      <td data-col="date">
                        {formatDate(c.cheque_date)}
                        {pdc && <span className={`${surface.badge} ${styles.pdc}`} style={{ marginLeft: '0.375rem' }}>PDC</span>}
                        {expired && <span className={`${surface.badge} ${styles.flag}`} style={{ marginLeft: '0.375rem' }}>{chqT('expired')}</span>}
                        <span className={styles.sub}>{chqT('validTill', { dir: c.direction === 'received' ? chqT('received') : chqT('issued'), date: formatDate(validUntil(c.cheque_date)) })}</span>
                      </td>
                      <td data-col="id">
                        <span className={surface.mono}>{c.number}</span>
                        <span className={styles.sub}>{c.bank}{c.branch ? `, ${c.branch}` : ''}</span>
                      </td>
                      <td data-col="name" title={c.party_name}>
                        {c.party_name}
                        {bounces > 0 && <span className={`${surface.badge} ${styles.flag}`} style={{ marginLeft: '0.375rem' }} title={chqT('partyBounced')}>{chqT('nBounced', { n: bounces })}</span>}
                      </td>
                      <td>{doc ? (doc.to ? <Link to={doc.to}>{doc.text}</Link> : doc.text) : <span className={styles.sub}>-</span>}</td>
                      <td className={styles.numeric} data-col="num">{formatMoney(c.amount)}</td>
                      <td>
                        <span className={`${surface.badge} ${STATUS_TONE[c.status]}`}>{chqT(`st.${c.status}`)}</span>
                        {c.status === 'bounced' && c.bounce_reason && <span className={styles.sub}>{c.bounce_reason}</span>}
                        {c.cleared_on && c.status === 'cleared' && <span className={styles.sub}>{chqT('clearedOn', { date: formatDate(c.cleared_on) })}</span>}
                        {missing.has(c.id) && <span className={styles.sub} role="note">Linked payment no longer exists (its document was deleted)</span>}
                      </td>
                      <td>
                        {/* UX-C (R7): the next step visible, the other steps, print, edit and delete in the row menu. */}
                        <RowActions
                          label={chqT('actions') + ': ' + c.number}
                          primary={lead && (
                            <button type="button" className="btn sm" onClick={() => setAction({ cheque: c, to: lead })} aria-label={chqT('actionAria', { action: actionLabel(lead), number: c.number })}>
                              {actionLabel(lead)}
                            </button>
                          )}
                          more={[
                            ...steps.slice(lead ? 1 : 0).map((to) => ({ label: actionLabel(to), onSelect: () => setAction({ cheque: c, to }) })),
                            c.direction === 'issued' && c.status !== 'cancelled' && { label: chqT('printCheque'), separator: steps.length > (lead ? 1 : 0), onSelect: () => setPrinting(c) },
                            { label: chqT('edit'), onSelect: () => setForm({ open: true, direction: c.direction, cheque: c }) },
                            // A cheque with a live payment is removed with that payment, so no Delete here (no dead item).
                            !locked && { label: chqT('delete'), destructive: true, separator: true, onSelect: () => setDeleting(c) },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className={styles.note}>
          {chqT('note')}
        </p>
      </section>

      <ChequeFormModal
        open={form.open}
        direction={form.direction}
        cheque={form.cheque}
        onClose={() => setForm((f) => ({ ...f, open: false }))}
        onSaved={(c, isNew) => {
          refresh();
          notify(isNew ? chqT(isPostDated(c, today) ? 'savedPdc' : 'saved', { number: c.number }) : chqT('updated', { number: c.number }));
        }}
      />
      <ChequeActionModal
        cheque={action?.cheque ?? null}
        to={action?.to ?? null}
        onClose={() => setAction(null)}
        onDone={(r) => {
          refresh();
          notify(chqT('moved', { number: r.cheque.number, status: chqT(`st.${r.cheque.status}`).toLowerCase() }) + (r.note ? `: ${r.note}` : ''));
        }}
      />
      <ChequePrintModal key={printing?.id ?? 'none'} cheque={printing} onClose={() => setPrinting(null)} />
      <ConfirmDialog
        open={!!deleting}
        title={chqT('delTitle')}
        message={deleting ? chqT('delMsg', { number: deleting.number }) : ''}
        confirmLabel={chqT('delete')}
        destructive
        onConfirm={() => {
          if (deleting) remove(deleting);
          setDeleting(null);
        }}
        onClose={() => setDeleting(null)}
      />
      {toastNode}
    </Page>
  );
}
