/** R22: number formats and the row layout the Solar desk views share (in the `f-solar` family, never a lazy leaf). */
import { formatCurrency } from '../utils';

export const rupees = (n: number) => formatCurrency(n);
export const kwp = (n: number) => `${n.toLocaleString('en-IN', { maximumFractionDigits: 3 })} kWp`;
export const num = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v));
export const row = { display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginBottom: '0.75rem' } as const;
