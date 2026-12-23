import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Banknote, Check, HandCoins, Landmark, MessageCircle, Receipt, Smartphone, type LucideIcon } from 'lucide-react';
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
import { uxT } from '../../i18n/areas/invoicing-ux';
import { DenominationGrid } from '../bank/docs/DenominationGrid';
import controls from '../../styles/controls.module.css';
import ux from './ux.module.css';
import css from './close-day.module.css';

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

  const rows: [LucideIcon, string, number][] = [
    [Banknote, uxT('tdCash'), s.cash], [Smartphone, uxT('tdUpi'), s.upi], [Landmark, uxT('tdBank'), s.bank],
    [HandCoins, uxT('tdUdhaar'), s.udhaar], [Receipt, uxT('tdExpenses'), s.expenses],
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
        <div className={css.hero}>
          <span>{uxT('tdSales', { n: s.bills })}</span><strong>{m(s.sales)}</strong>
        </div>
        <ul className={css.tiles}>
          {rows.map(([Icon, label, v]) => <li key={label}><Icon size={18} aria-hidden="true" /><span>{label}</span><strong>{m(v)}</strong></li>)}
        </ul>
        <section className={css.drawer}>
          <h3 className={ux.cardTitle}>{bnkT('docCash')}</h3>
          {mayCount && !closed && <DenominationGrid counts={counts} onChange={(c) => { setCounts(c); setTyped(true); }} />}
          <dl className={css.tally}>
            <div><dt>{bnkT('expected')}</dt><dd>{m(expected)}</dd></div>
            {counted && <div><dt>{bnkT('counted')}</dt><dd>{m(tally.counted)}</dd></div>}
            {counted && (
              <div className={cn(css.result, tally.status === 'tallied' ? css.good : css.bad)} data-close-tally={tally.status} role="status">
                {tally.status === 'tallied' ? bnkT('tallied') : tally.status === 'excess' ? bnkT('excess', { amount: m(tally.difference) }) : bnkT('short', { amount: m(-tally.difference) })}
              </div>
            )}
          </dl>
        </section>
        <ul className={css.checks}>
          {zDue && <li><i aria-hidden="true" /><span>{uxT('cdPos')}</span><Link className="btn sm" to="/pos?z=1">{posT('zReport')} <ArrowRight size={14} aria-hidden="true" /></Link></li>}
          {mayBackup && <li data-done={backed ? '' : undefined}><i aria-hidden="true">{backed && <Check size={14} />}</i><span>{uxT('cdBackup')}</span><small>{uxT(backed ? 'cdYes' : 'cdNot')}</small></li>}
        </ul>
        {error && <p className={controls.error} role="alert">{error}</p>}
      </div>
    </Modal>
  );
}
