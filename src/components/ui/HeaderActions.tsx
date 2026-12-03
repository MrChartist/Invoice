import type { ReactNode } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Menu, type MenuItem } from './Menu';
import { defineArea } from '../../i18n/area';
import { openHelp } from '../../lib/help-event';

/** The header / empty-state words (UX-L7). `importInvoices`: the empty Invoices and To collect lists. */
const headT = defineArea(
  { more: 'More actions', learn: 'Learn more', importInvoices: 'Import invoices' } as const,
  { more: 'और काम', learn: 'और जानें', importInvoices: 'इनवॉइस इंपोर्ट करें' },
);

export interface HeaderActionsProps {
  /** The one primary button of the page (ink): what a small business does most here. */
  primary?: ReactNode;
  /** Everything else, in a "More actions" menu (a popover, an action sheet on phones). Falsy rows are left out. */
  more?: readonly (MenuItem | false | null | undefined)[];
  /** Controls that are not actions (a currency or month picker) shown before the menu. */
  children?: ReactNode;
}

/**
 * UX-L7: a page header's actions, one primary button plus an overflow menu for the rest (`<Page actions>`).
 *
 *   <Page actions={<HeaderActions primary={<Link to="/invoice" …>New invoice</Link>} more={[{ label: 'Export CSV', onSelect }]} />}>
 *
 * The trigger sits inside `[data-header-more]` (e2e: open it, then pick the menu item by role or by its data-* hook).
 */
export function HeaderActions({ primary, more = [], children }: HeaderActionsProps) {
  const items = more.filter((m): m is MenuItem => !!m);
  return (
    <>
      {children}
      {items.length > 0 && (
        <span data-header-more>
          <Menu label={headT('more')} triggerClassName="btn" items={items}
            trigger={<>{headT('more')} <ChevronDown size={14} aria-hidden="true" /></>} />
        </span>
      )}
      {primary}
    </>
  );
}

/**
 * UX-L7: the actions row of a list's `<EmptyState action>`: one primary, one import where an importer exists, then
 * "Learn more" (Help on `help`, like R6-B3's `LearnMore`). Lives here so a page with a header menu adds no chunk for it.
 *
 *   <EmptyState … action={<EmptyActions help="clients"><button className={controls.btnPrimary}>Add</button>…</EmptyActions>} />
 */
export function EmptyActions({ help, importInvoices, children, ...rest }: {
  help: string;
  /** "Import invoices": opening invoices through Settings → Data → Import (kind `invoices`). */
  importInvoices?: boolean;
  children?: ReactNode;
} & Record<`data-${string}`, boolean | string>) {
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--sp-2)', justifyContent: 'center' }} {...rest}>
      {children}
      {importInvoices && <Link to="/settings?tab=data&import=invoices" className="btn">{headT('importInvoices')}</Link>}
      <button type="button" className="btn quiet sm" onClick={() => openHelp(help)} data-learn-more={help}>
        <BookOpen size={14} aria-hidden="true" /> {headT('learn')}
      </button>
    </div>
  );
}
