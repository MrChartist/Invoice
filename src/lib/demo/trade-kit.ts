/**
 * What the trade blocks share (`profile-counter.ts` and the per-trade files): goods as stock items, paid counter bills
 * with yesterday's closed cashier shift, and one-off documents in their own demo series. Pure.
 */
import type { InvoiceItem, InvoiceRecord, Payment } from '../../types/invoice';
import type { PosShift } from '../pos-shifts';
import type { StockItem } from '../inventory';
import { applyTotals, type Demo, type DemoDataset, type DemoExtras } from '../demo-data';
import { round2 } from '../invoice-calc';
import { shiftDay } from '../dates';
import { buildInvoiceNumber, getIndianFY } from '../invoice-number';

export interface KitContext { today: string; base: DemoDataset }

export const WALK_IN = { id: 'demo-walkin', name: 'Walk-in customer (demo)', email: '', address: '', city: 'Mumbai', zip: '', state_code: '27' };

/** Consecutive numbers of a demo series, in the financial year of each day. */
export function demoNumbers(prefix: string): (day: string) => string {
  const seq = new Map<string, number>();
  return (day) => {
    const fy = getIndianFY(day).label;
    const no = (seq.get(fy) ?? 0) + 1;
    seq.set(fy, no);
    return buildInvoiceNumber(prefix, fy, no);
  };
}

/** The catalogue's goods as stock items with an opening quantity. */
export const stockOf = ({ today, base }: KitContext, opening: number): Demo<StockItem>[] =>
  base.items.filter((i) => i.type === 'Goods').map((g, i) => ({
    id: `demo-stock-${i + 1}`,
    demo: true,
    name: g.name,
    hsn: g.hsn,
    unit: g.unit || 'NOS',
    track_stock: true,
    opening_qty: opening,
    opening_rate: round2(g.rate * 0.6),
    reorder_level: 20,
    sale_rate: g.rate,
    tax_rate: g.tax_rate,
    created_at: `${shiftDay(today, -180)}T00:00:00.000Z`,
  }));

export interface DocSpec {
  id: string;
  number: string;
  day: string;
  due?: string;
  client: InvoiceRecord['client'];
  /** `id` is set here; the amount is quantity × rate. */
  items: (Partial<InvoiceItem> & Pick<InvoiceItem, 'name' | 'quantity' | 'rate'>)[];
  /** Received so far: full, none, or an amount, by one method. */
  paid?: 'full' | number;
  method?: string;
  notes?: string;
  extra?: Partial<InvoiceRecord>;
}

/** One sample document made at the business's own place (CGST + SGST) with its receipt. */
export function demoDoc(base: DemoDataset, d: DocSpec): { invoice: Demo<InvoiceRecord>; payment?: Demo<Payment> } {
  const items = d.items.map((l, n) => {
    const { demo: _d, ...line } = l as Demo<InvoiceItem>;
    void _d;
    return { ...line, type: line.type ?? 'Service', tax_rate: line.tax_rate ?? 0, id: `${d.id}-l${n + 1}`, amount: round2(l.quantity * l.rate) } as InvoiceItem;
  });
  const draft = applyTotals({
    ...base.invoices[0],
    doc_type: 'TAX_INVOICE',
    exempt_kind: undefined,
    id: d.id,
    demo: true,
    invoice_number: d.number,
    issue_date: d.day,
    due_date: d.due ?? d.day,
    status: 'Sent',
    client: { ...d.client },
    items,
    gst_mode: 'CGST_SGST',
    place_of_supply: '27',
    discount_rate: 0,
    po_number: undefined,
    amount_paid: 0,
    notes: d.notes ?? 'Sample bill (demo).',
    created_at: `${d.day}T09:00:00.000Z`,
    ...d.extra,
  } as Demo<InvoiceRecord>);
  const paid = d.paid === 'full' ? draft.total : (d.paid ?? 0);
  if (!paid) return { invoice: draft };
  return {
    invoice: applyTotals({ ...draft, amount_paid: paid, status: paid >= draft.total ? 'Paid' : 'Partially Paid' }),
    payment: { id: `${d.id}-pay`, demo: true, invoice_id: d.id, amount: paid, method: d.method ?? 'UPI', note: 'Sample payment', date: d.day },
  };
}

/** Collects `demoDoc` results into extras. */
export function docs(...list: ReturnType<typeof demoDoc>[]): Pick<DemoExtras, 'invoices' | 'payments'> {
  return { invoices: list.map((x) => x.invoice), payments: list.flatMap((x) => (x.payment ? [x.payment] : [])) };
}

/** Paid counter bills over the last three days (`perDay` a day) from `goods`, and yesterday's closed cashier shift. */
export function posDays({ today, base }: KitContext, goods: readonly Demo<InvoiceItem>[], perDay = 2): DemoExtras {
  const no = demoNumbers('DEMOPOS');
  const bills = Array.from({ length: perDay * 3 }, (_, n) => {
    const day = shiftDay(today, -(2 - Math.floor(n / perDay)));
    const picks = [goods[n % goods.length], goods[(n + 1) % goods.length]].slice(0, 1 + (n % 2));
    const r = demoDoc(base, {
      id: `demo-pos-${n + 1}`,
      number: no(day),
      day,
      client: WALK_IN,
      items: picks.map((g, li) => ({ ...g, quantity: 1 + ((n + li) % 3) })),
      paid: 'full',
      notes: 'Sample counter bill (demo).',
      extra: { pos: true, created_at: `${day}T${String(10 + n).padStart(2, '0')}:00:00.000Z` } as Partial<InvoiceRecord>,
    });
    const pay: Demo<Payment> = { ...r.payment!, id: `demo-pos-pay-${n + 1}`, method: n % 2 ? 'UPI' : 'Cash', note: 'Sample counter payment' };
    return { invoice: r.invoice, payment: pay };
  });

  const yesterday = shiftDay(today, -1);
  const yBills = bills.filter((b) => b.invoice.issue_date === yesterday);
  const sum = (m: string) => round2(yBills.filter((b) => b.payment.method === m).reduce((s, b) => s + b.invoice.total, 0));
  const cash = sum('Cash');
  const upi = sum('UPI');
  const shift: Demo<PosShift> = {
    id: 'demo-shift-1',
    demo: true,
    day: yesterday,
    number: 1,
    user_id: 'owner',
    user_name: 'Owner',
    opened_at: `${yesterday}T03:30:00.000Z`,
    opening_float: 2000,
    bill_ids: yBills.map((b) => b.invoice.id),
    closed_at: `${yesterday}T15:30:00.000Z`,
    expected_cash: round2(2000 + cash),
    counted_cash: round2(2000 + cash),
    difference: 0,
    totals: { bills: yBills.length, net: round2(cash + upi), cash, upi, card: 0, other: 0, credit: 0, returns: 0, cash_refunds: 0 },
    note: 'Sample shift (demo)',
  };
  return { ...docs(...bills), tables: { pos_shifts: [shift] } };
}
