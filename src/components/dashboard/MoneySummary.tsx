import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import type { summarize } from '../../lib/stats';
import { useT } from '../../i18n';
import { cn, formatCurrency } from '../../lib/utils';
import styles from './MoneySummary.module.css';

export interface MoneySummaryProps {
  summary: ReturnType<typeof summarize>;
  /** Foreign-currency documents left out of the rupee figures (no exchange rate). */
  noRate?: number;
  /** Home: the ink panel with the large figure. Without it (Invoices), one quiet row. */
  hero?: boolean;
}

function Figure({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: string }) {
  return (
    <div className={styles.figure}>
      <dt>{tone && <i className={cn(styles.dot, tone)} aria-hidden="true" />}{label}</dt>
      <dd className={styles.value}>{formatCurrency(value)}</dd>
      <dd className={styles.hint}>{hint}</dd>
    </div>
  );
}

/**
 * Billed / Received / Outstanding / Overdue as one picture: what is still to come in leads, one bar shows how the billed
 * money splits (received, not yet due, overdue). Home and Invoices share it, so the same figures always look the same.
 */
export function MoneySummary({ summary: s, noRate = 0, hero }: MoneySummaryProps) {
  const { t } = useT();
  const late = Math.min(Math.max(s.overdueAmount, 0), Math.max(s.outstanding, 0));
  const parts = [
    { key: 'received', amount: Math.max(s.received, 0), tone: styles.received },
    { key: 'open', amount: Math.max(s.outstanding, 0) - late, tone: styles.open },
    { key: 'late', amount: late, tone: styles.late },
  ].filter((p) => p.amount > 0);
  const pct = s.billed > 0 ? Math.round((s.received / s.billed) * 100) : 0;
  const issued = s.count === 1 ? t('dash.issuedOne') : t('dash.issuedMany', { n: s.count });
  return (
    <section className={cn(styles.summary, hero && styles.hero)} aria-label={t('dash.outstanding')} data-money-summary>
      <div className={styles.top}>
        <dl className={styles.lead}>
          <Figure label={t('dash.outstanding')} value={s.outstanding} hint={t('dash.yetToBePaid')} tone={styles.open} />
        </dl>
        <dl className={styles.rest}>
          <Figure label={t('dash.overdue')} value={s.overdueAmount} hint={s.overdueCount ? t('dash.pastDue', { n: s.overdueCount }) : t('dash.nothingOverdue')} tone={styles.late} />
          <Figure label={t('dash.received')} value={s.received} hint={t('dash.collected', { pct })} tone={styles.received} />
          <Figure label={t('dash.billed')} value={s.billed} hint={`${issued}${noRate ? t('dash.noRate', { n: noRate }) : ''}`} />
        </dl>
      </div>
      {parts.length > 0 && (
        <div className={styles.bar} aria-hidden="true">
          {parts.map((p) => <span key={p.key} className={p.tone} style={{ flexGrow: p.amount }} />)}
        </div>
      )}
      {hero && s.outstanding > 0 && (
        <Link to="/receivables" className={cn('lk', styles.go)}>
          {t('nav.receivables')} <ArrowRight size={14} aria-hidden="true" />
        </Link>
      )}
    </section>
  );
}
