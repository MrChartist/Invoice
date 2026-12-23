import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Search, Settings, type LucideIcon } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useT, type MessageKey } from '../../i18n';
import { cn } from '../../lib/utils';
import controls from '../../styles/controls.module.css';
import { SYS } from '../ui/sys-colour';
import { navColour } from '../ui/nav-colour';
import styles from './QuickCreate.module.css';

/** One sidebar row, as the shell computed it (DashboardLayout `navGroups`: the same rows, so the two never disagree). */
export interface MoreRow {
  label: MessageKey;
  path: string;
  icon: LucideIcon;
  match?: (pathname: string, search: string) => boolean;
}

export interface MoreSheetProps {
  groups: readonly { title?: MessageKey; items: readonly MoreRow[] }[];
  onClose: () => void;
  /** "All tools": the Ctrl+K Go To list (every page, the hidden ones too). */
  onAllTools: () => void;
}

/**
 * UX-L2: the phone bar's "More" sheet (lazy): a search box, then the sidebar's groups as a 2-column grid of the rows
 * this company sees, then All tools and Settings. Modal = modal stack, Escape, focus trap and return, swipe-down.
 */
export function MoreSheet({ groups, onClose, onAllTools }: MoreSheetProps) {
  const { t } = useT();
  const { pathname, search } = useLocation();
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const hit = (s: string) => s.toLowerCase().includes(needle);
  const shown = groups
    .map((g) => ({
      ...g,
      // A matching group title keeps the whole group ("Money" lists its rows).
      items: !needle || (g.title && hit(t(g.title))) ? g.items : g.items.filter((i) => hit(t(i.label))),
    }))
    .filter((g) => g.items.length > 0);
  // On a touch screen the keyboard would cover the grid: land on the first row instead of the search box.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const row = (Icon: LucideIcon, label: MessageKey, path = '') => (
    <>
      <span className={cn('tile', SYS[navColour(path)])} aria-hidden="true"><Icon size={18} /></span>
      <span>{t(label)}</span>
    </>
  );
  const cls = (on: boolean) => cn(styles.moreRow, on && styles.moreOn);
  return (
    <Modal open onClose={onClose} size="sm" title={t('shell.tabMore')} dialogProps={{ 'data-more-sheet': true }}>
      <label className={cn(controls.search, styles.moreSearch)}>
        <Search size={16} aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('shell.search')} aria-label={t('shell.search')} enterKeyHint="go" />
      </label>
      {shown.map((g, gi) => (
        <section key={g.title ?? gi} className={styles.moreGroup}>
          {g.title && <h3 className={styles.moreTitle}>{t(g.title)}</h3>}
          <div className={styles.moreGrid}>
            {g.items.map((i, ii) => {
              const on = i.match ? i.match(pathname, search) : pathname === i.path || (i.path !== '/' && pathname.startsWith(i.path + '/'));
              return (
                <Link key={i.path} to={i.path} className={cls(on)} aria-current={on ? 'page' : undefined} onClick={onClose} data-autofocus={(touch && !gi && !ii) || undefined}>
                  {row(i.icon, i.label, i.path)}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
      {!shown.length && <p className={styles.moreNone}>{t('common.noMatches')}</p>}
      <div className={cn(styles.moreGrid, styles.moreFoot)}>
        <button type="button" className={cls(false)} onClick={() => { onClose(); onAllTools(); }} data-all-tools>
          {row(Search, 'nav.allTools')}
        </button>
        <Link to="/settings" className={cls(pathname === '/settings')} aria-current={pathname === '/settings' ? 'page' : undefined} onClick={onClose}>
          {row(Settings, 'nav.settings')}
        </Link>
      </div>
    </Modal>
  );
}
