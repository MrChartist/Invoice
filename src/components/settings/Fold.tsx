import type { ReactNode } from 'react';
import styles from './Settings.module.css';

interface Props {
  /** The part's id: `?tab=<old id>` or `#<id>` opens it (element id `fold-<id>`, opened and scrolled to by Settings). */
  id: string;
  title: ReactNode;
  /** Open when drawn (default: open on wide screens, folded on a phone so a section stays under ~2,500 px). */
  open?: boolean;
  /** Inside a card: no fill of its own, a hairline above. */
  flat?: boolean;
  /** The card inside only repeats this name in its head (no buttons there): that head is not drawn. */
  dedupe?: boolean;
  children: ReactNode;
}

/** UX-L4: one collapsible part of a Settings section (native `<details>`: the content stays in the page with its labels). */
export function Fold({ id, title, open, flat, dedupe, children }: Props) {
  const wide = typeof matchMedia !== 'function' || !matchMedia('(max-width: 720px)').matches;
  return (
    <details id={`fold-${id}`} className={`${styles.fold} ${flat ? styles.foldFlat : ''} ${dedupe ? styles.foldDedupe : ''}`} open={(open ?? wide) || undefined}>
      <summary className={styles.foldHead}>{title}</summary>
      <div className={styles.foldBody}>{children}</div>
    </details>
  );
}
