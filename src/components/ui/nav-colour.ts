import type { SysColour } from './sys-colour';

/** Icon-tile colour of a menu row, by route (a trade's own desk is pink wherever it lives). */
const NAV_COLOURS: Record<string, SysColour> = {
  '/': 'blue', '/invoice': 'green', '/pos': 'orange', '/tables': 'brown', '/transactions': 'blue', '/clients': 'indigo',
  '/receivables': 'green', '/expenses': 'red', '/reconcile': 'cyan', '/cheques': 'teal', '/loans': 'purple',
  '/inventory': 'orange', '/manufacturing': 'gray', '/distribution': 'teal', '/time': 'purple', '/recurring': 'teal',
  '/books': 'brown', '/reports': 'blue', '/gst-reports': 'indigo', '/tds': 'purple', '/payroll': 'cyan', '/exports': 'green',
  '/design': 'pink',
};
export const navColour = (path: string): SysColour => NAV_COLOURS[path] ?? (path.includes('?tab=') ? 'pink' : 'gray');
