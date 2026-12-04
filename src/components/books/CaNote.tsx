import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import surface from '../../styles/surface.module.css';

/** The pill's soft indigo fill; a long note wraps (a bare badge stays on one line). */
const PILL = { backgroundColor: 'var(--sys-indigo-soft)', whiteSpace: 'normal', alignSelf: 'flex-start', maxWidth: '100%' } as const;

/**
 * UX-C R15: the one "Verify with your CA" note, an indigo pill with the Info glyph (IOS-UI 2.7), drawn from the shared
 * badge (no stylesheet of its own, so it stays a small leaf). Used on Books, GST, TDS, the CA desk and the Tally screen.
 */
export function CaNote({ children, ...rest }: { children: ReactNode } & Record<`data-${string}`, boolean | string>) {
  return (
    <span className={`${surface.badge} ${surface.sysIndigo}`} style={PILL} data-ca-note {...rest}>
      <Info size={13} aria-hidden="true" /> <span>{children}</span>
    </span>
  );
}
