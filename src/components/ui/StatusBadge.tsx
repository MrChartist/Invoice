import { cn } from '../../lib/utils';
import { statusTone } from '../../lib/invoice-status';
import type { InvoiceStatus } from '../../types/invoice';
import { statusLabel } from '../../i18n/labels';
import { useT } from '../../i18n';
import styles from '../../styles/surface.module.css';

const TONE_CLASS: Record<string, string> = {
  draft: styles.badgeDraft,
  sent: styles.badgeSent,
  partial: styles.badgePartial,
  paid: styles.badgePaid,
  overdue: styles.badgeOverdue,
  cancelled: styles.badgeCancelled,
};

/**
 * Status pill (UX-C R15): sentence case with a dot. An invoice status picks its own tone; any other label passes
 * `tone` (e.g. a quotation's Accepted / Expired), and an unknown tone falls back to the neutral gray dot.
 * `label` shows other words for the same status.
 */
export function StatusBadge({ status, tone, label, className }: { status: InvoiceStatus | string; tone?: string; label?: string; className?: string }) {
  useT(); // re-render on a language switch (5.4)
  const text = label ?? statusLabel(status);
  return (
    <span className={cn(styles.badge, TONE_CLASS[tone ?? statusTone(status as InvoiceStatus)] ?? styles.badgeDraft, className)}>
      {text.charAt(0).toUpperCase() + text.slice(1)}
    </span>
  );
}
