/** Reads the open company's tables for the CSV / Tally exports (For your CA, and the month ZIP for the CA). */
import { getTable, KEYS } from './storage';
import { isoDate, type ExportSource } from './export-shared';
import { loadTallyBooksSource } from './tally-books';
import type { AdvanceRecord } from '../types/advances';
import type { PurchaseReturn } from '../types/purchases';
import type { Client, InvoiceRecord, Payment } from '../types/invoice';

export function loadExportSource(): ExportSource {
  return {
    invoices: getTable<InvoiceRecord>(KEYS.invoices),
    payments: getTable<Payment>(KEYS.transactions),
    clients: getTable<Client>(KEYS.clients),
    items: getTable<Record<string, unknown>>(KEYS.items),
    purchases: getTable<unknown>('purchases'),
    vendors: getTable<unknown>('vendors'),
    advances: getTable<AdvanceRecord>('advances'),
    purchaseReturns: getTable<PurchaseReturn>('purchase_returns'),
    // WP-7 (P0-12 / P1-22): supplier payments, manual vouchers, asset journals, stock transfers, openings.
    books: loadTallyBooksSource(isoDate(new Date())),
  };
}
