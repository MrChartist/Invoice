/**
 * R6-B4 counter profile (kirana / restaurant): the sample goods as stock items with an opening quantity, six paid POS
 * bills over the last three days and yesterday's closed cashier shift. Pure (the parts are shared: `trade-kit.ts`).
 */
import type { DemoExtras } from '../demo-data';
import type { ProfileContext } from './profiles';
import { posDays, stockOf } from './trade-kit';

export const DEMO_OPENING_QTY = 300;

export function counterExtras(ctx: ProfileContext): DemoExtras {
  const pos = posDays(ctx, ctx.base.items.filter((i) => i.type === 'Goods'));
  return { ...pos, tables: { stock_items: stockOf(ctx, DEMO_OPENING_QTY), ...pos.tables } };
}
