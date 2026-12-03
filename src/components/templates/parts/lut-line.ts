import type { InvoiceRecord } from '../../../types/invoice';

/**
 * Rule 46 endorsement for a zero-rated supply under LUT / bond, printed by every layout (LOOP output check: the GST
 * and receipt layouts had none). Null when the supply is not under LUT / bond.
 */
export function lutLine(invoice: Pick<InvoiceRecord, 'supply_type' | 'lut_number' | 'lut_date'>, date: (v: string) => string): string | null {
  if (invoice.supply_type !== 'EXPORT_LUT' && invoice.supply_type !== 'SEZ_WITHOUT_PAYMENT') return null;
  return `Supply meant for export/SEZ under LUT/bond without payment of IGST${invoice.lut_number ? `: LUT No. ${invoice.lut_number}` : ''}${invoice.lut_date ? ` dated ${date(invoice.lut_date)}` : ''}.`;
}
