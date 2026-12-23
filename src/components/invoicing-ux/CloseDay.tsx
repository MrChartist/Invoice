import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, MessageCircle } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { can } from '../../lib/access';
import { getLastBackup } from '../../lib/backup';
import { accountBalanceAt, buildVouchers, loadBooksData } from '../../lib/books';
import { loadCashTallies, saveCashTally, tallyCash } from '../../lib/cash-tally';
import { backedUpOn, closeDayText, counterOpen } from '../../lib/close-day';
import { localDayOf } from '../../lib/dates';
import type { DenominationCounts } from '../../lib/denominations';
import { localDb } from '../../lib/localDb';
import { whatsappLink } from '../../lib/share';
import { peekTable } from '../../lib/storage';
import { todaySummary } from '../../lib/today';
import { cn, formatCurrency } from '../../lib/utils';
import { useT } from '../../i18n';
import { bnkT } from '../../i18n/areas/banking';
import { posT } from '../../i18n/areas/pos';
import { pwaT } from '../../i18n/areas/pwa';
import { uxT } from '../../i18n/areas/invoicing-ux';
import { DenominationGrid } from '../bank/docs/DenominationGrid';
import controls from '../../styles/controls.module.css';
import ux from './ux.module.css';

/** `/?close=1`: today's figures, the cash count, what is still open, then one button that saves the count and backs up. */
export default function CloseDay({ onClose }: { onClose: () => void }) {
  useT();
  const [day] = useState(() => localDayOf(new Date()));
  const [books] = useState(() => loadBooksData());
  const s = useMemo(() => {
    const cash = accountBalanceAt(buildVouchers(books), books.openings, 'cash', day);
    return todaySummary({ invoices: books.invoices, payments: books.transactions, purchases: peekTable('purchases') as unknown[], vendors: books.vendors, cashInHand: cash }, day);
  }, [books, day]);
  const [prev] = useState(() => loadCashTallies().find((t) => t.date === day));
  const [counts, setCounts] = useState<DenominationCounts>(prev?.counts ?? {});
  const [typed, setTyped] = useState(false);
  const [closed, setClosed] = useState(false);
  const [backed, setBacked] = useState(() => backedUpOn(day, getLastBackup()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const expected = s.cashInHand ?? 0;
  const tally = tallyCash(counts, expected);
  const counted = typed || !!prev;
  const mayCount = can('books.edit');
  const mayBackup = can('data.backup');
  const zDue = useMemo(() => can('payment.record') && counterOpen(day, localDb.invoices.getAll(), peekTable('pos_day_close')), [day]);
  const profile = localDb.settings.activeProfile();
  const m = (n: number) => formatCurrency(n, 'INR');

  const finish = async () => {
    setBusy(true);
    setError('');
    try {
      if (typed && mayCount) saveCashTally({ date: day, counts, expected });
      if (mayBackup) {
        const { getFolderHandle, runAutoBackup, downloadBackupNow } = await import('../../lib/auto-backup');
        const folder = (await getFolderHandle()) ? await runAutoBackup({ interactive: true }) : null;
        const r = folder?.ok ? folder : await downloadBackupNow();
        if (!r.ok) throw new Error(r.message);
        setBacked(true);
      }
      setClosed(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const rows: [string, number][] = [
    [uxT('tdSales', { n: s.bills }), s.sales], [uxT('tdCash'), s.cash], [uxT('tdUpi'), s.upi],
    [uxT('tdBank'), s.bank], [uxT('tdUdhaar'), s.udhaar], [uxT('tdExpenses'), s.expenses],
  ];
  const share = (
    <a className={closed ? controls.btnPrimary : controls.btnOutline} target="_blank" rel="noreferrer" data-close-share
      href={whatsappLink(profile?.companyPhone, closeDayText(s, profile?.companyName ?? '', counted ? tally : null))}>
      <MessageCircle size={16} aria-hidden="true" /> {uxT('tdShare')}
    </a>
  );
  return (
    <Modal open onClose={onClose} size="md" title={uxT('cdTitle')} subtitle={closed ? uxT('cdDone') : undefined}
      footer={
        <>
          {share}
          {!closed && <button type="button" className={controls.btnPrimary} onClick={() => void finish()} disabled={busy} data-close-finish><Check size={16} aria-hidden="true" /> {uxT('cdFinish')}</button>}
        </>
      }>
      <div className={ux.sheet} data-close-day={closed ? 'closed' : 'open'}>
        <ul className={ux.list}>
          {rows.map(([label, v]) => <li key={label}><span>{label}</span><strong>{m(v)}</strong></li>)}
        </ul>
        {mayCount && !closed && (
          <>
            <h3 className={ux.cardTitle}>{bnkT('docCash')}</h3>
            <DenominationGrid counts={counts} onChange={(c) => { setCounts(c); setTyped(true); }} />
          </>
        )}
        <ul className={ux.list}>
          <li><span>{bnkT('expected')}</span><strong>{m(expected)}</strong></li>
          {counted && (
            <li><span>{bnkT('counted')}: {m(tally.counted)}</span>
              <strong className={tally.status === 'tallied' ? ux.good : ux.bad} data-close-tally={tally.status}>
                {tally.status === 'tallied' ? bnkT('tallied') : tally.status === 'excess' ? bnkT('excess', { amount: m(tally.difference) }) : bnkT('short', { amount: m(-tally.difference) })}
              </strong></li>
          )}
          {zDue && <li><span>{posT('title')}</span><Link className={controls.link} to="/pos?z=1">{posT('zReport')} <ArrowRight size={14} aria-hidden="true" /></Link></li>}
          {mayBackup && <li><span>{pwaT('backupNow')}</span><strong className={cn(backed && ux.good)}>{backed ? <Check size={16} role="img" aria-label="✓" /> : '-'}</strong></li>}
        </ul>
        {error && <p className={controls.error} role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
