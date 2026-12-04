import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import styles from './CaNote.module.css';

/**
 * UX-C R15: the one "Verify with your CA" note, an indigo pill with the Info glyph (IOS-UI 2.7). Used on Books, GST,
 * TDS, the CA desk and the Tally screen. `more`: a longer note that opens from the pill (no disclosure triangle).
 */
export function CaNote({ children, more, ...rest }: { children: ReactNode; more?: ReactNode } & Record<`data-${string}`, boolean | string>) {
  const pill = (
    <span className={styles.pill} data-ca-note {...(more ? {} : rest)}>
      <Info size={13} aria-hidden="true" /> <span>{children}</span>
    </span>
  );
  if (!more) return pill;
  return (
    <details className={styles.more} {...rest}>
      <summary>{pill}</summary>
      <p className={styles.moreText}>{more}</p>
    </details>
  );
}
