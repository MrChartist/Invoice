import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';
import styles from '../../styles/surface.module.css';
import { SYS, type SysColour } from './sys-colour';

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  text?: string;
  action?: ReactNode;
  /** Tile colour: the page's meaning colour (IOS-UI.md 2.10), blue by default. */
  tone?: SysColour;
  /** UXC-A0: `sm` = compact, for an empty list inside a card or table. */
  size?: 'sm';
}

export function EmptyState({ icon: Icon, title, text, action, tone = 'blue', size }: EmptyStateProps) {
  return (
    <div className={styles.empty} data-size={size}>
      <div className={cn(styles.emptyIcon, SYS[tone])} aria-hidden="true">
        <Icon size={28} />
      </div>
      <h3 className={styles.emptyTitle}>{title}</h3>
      {text && <p className={styles.emptyText}>{text}</p>}
      {action}
    </div>
  );
}
