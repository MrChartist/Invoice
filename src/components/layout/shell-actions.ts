/**
 * UX-L1: the shell's Ctrl+K quick actions, loaded with the palette (kept off first paint). Local roles (6.21): only
 * what this role may do is offered.
 */
import { createElement } from 'react';
import type { PaletteAction } from '../command/CommandPalette';
import type { AccessAction } from '../../lib/access';
import { getLanguage, setLanguage, t } from '../../i18n';
import { actT } from '../../i18n/areas/layout-actions';
import { ArrowLeftRight, ClipboardList, DownloadCloud, FilePlus2, FileText, IndianRupee, Languages, Lock, Receipt, Settings, ShoppingCart, SunMoon, Trophy, UserPlus, Landmark, type LucideIcon } from 'lucide-react';

/** One picture per action, the same ones the menus use. */
const ICONS: Readonly<Record<string, LucideIcon>> = {
  'new-invoice': FilePlus2, 'new-quotation': FileText, 'new-sales-order': ClipboardList, 'sales-orders': ClipboardList,
  'purchase-orders': ShoppingCart, 'add-client': UserPlus, 'add-expense': Receipt, 'record-payment': IndianRupee,
  gst: Landmark, brs: ArrowLeftRight, 'top-customers': Trophy, settings: Settings, language: Languages, theme: SunMoon,
  backup: DownloadCloud, lock: Lock,
};

/** UX-L1: the sidebar's old names (Clients, Receivables …), so Ctrl+K still finds a renamed page by them. */
export const OLD_NAMES: Readonly<Record<string, string[]>> = {
  '/clients': ['clients'],
  '/receivables': ['receivables'],
  '/expenses': ['expenses'],
  '/reconcile': ['reconcile'],
  '/inventory': ['inventory'],
  '/distribution': ['distribution'],
  '/exports': ['exports'],
  '/gateway': ['gateway'],
  '/practice': ['practice desk'],
  '/manufacturing': ['manufacturing'],
  '/pos': ['pos quick bill'],
};

export interface ShellActionsContext {
  navigate: (to: string) => void;
  can: (a: AccessAction) => boolean;
  notify: (message: string, tone: 'success' | 'error') => void;
  /** The theme switch (its title follows the current theme) and the lock, both owned by the shell. */
  theme: PaletteAction;
  lock: PaletteAction;
}

export function shellActions({ navigate, can, notify, theme, lock }: ShellActionsContext): PaletteAction[] {
  const go = (to: string) => () => navigate(to);
  return ([
    { id: 'new-invoice', title: actT('newInvoice'), keywords: ['create', 'bill', 'sale'], run: go('/invoice'), need: 'doc.create' },
    { id: 'new-quotation', title: actT('newQuotation'), keywords: ['estimate', 'quote'], run: go('/invoice?type=QUOTATION'), need: 'doc.create' },
    { id: 'new-sales-order', title: actT('newSalesOrder'), keywords: ['order', 'so', 'booking'], run: go('/invoice?type=SALES_ORDER'), need: 'doc.create' },
    { id: 'sales-orders', title: actT('salesOrders'), keywords: ['order', 'pending', 'backorder'], run: go('/transactions?type=SALES_ORDER') },
    { id: 'purchase-orders', title: actT('purchaseOrders'), keywords: ['po', 'order', 'vendor', 'supplier'], run: go('/expenses?tab=orders') },
    { id: 'add-client', title: actT('addClient'), keywords: ['customer', 'client', 'party'], run: go('/clients?new=1'), need: 'master.edit' },
    { id: 'add-expense', title: actT('addExpense'), keywords: ['bill', 'vendor'], run: go('/expenses'), need: 'books.edit' },
    { id: 'record-payment', title: actT('recordPayment'), keywords: ['receipt', 'received'], run: go('/transactions?filter=unpaid&pay=1'), need: 'payment.record' },
    { id: 'gst', title: actT('gst'), keywords: ['gstr', 'return'], run: go('/gst-reports') },
    { id: 'brs', title: actT('brs'), keywords: ['bank', 'brs', 'reconcile', 'statement'], run: go('/reconcile?tab=brs'), need: 'books.edit' },
    { id: 'top-customers', title: actT('topCustomers'), keywords: ['sales', 'customers', 'concentration'], run: go('/reports?tab=top') },
    { id: 'settings', title: actT('settings'), run: go('/settings') },
    { id: 'language', title: actT('language'), keywords: ['language', 'hindi', 'english', 'भाषा', 'हिन्दी'], run: () => void setLanguage(getLanguage() === 'en' ? 'hi' : 'en').catch(() => undefined) },
    theme,
    {
      id: 'backup',
      title: actT('backup'),
      keywords: ['export', 'save'],
      need: 'data.backup',
      run: async () => {
        // Same path as Settings → Automatic backups, so a stored backup passphrase is honoured.
        const { downloadBackupNow } = await import('../../lib/auto-backup');
        const r = await downloadBackupNow();
        // `in` narrows under the tests' non-strict config too.
        notify('message' in r ? r.message : t('shell.backupDownloaded'), r.ok ? 'success' : 'error');
      },
    },
    lock,
  ] as Array<PaletteAction & { need?: AccessAction }>)
    .filter((a) => !a.need || can(a.need))
    .map(({ need: _need, ...a }) => (ICONS[a.id] ? { icon: createElement(ICONS[a.id], { size: 16 }), ...a } : a));
}
