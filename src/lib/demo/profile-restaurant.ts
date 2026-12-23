/**
 * Restaurant sample rows (business type `restaurant`): the menu as the catalogue (bottled drinks in stock), two dining
 * areas with eight tables, one table running today with its KOT sent, a dozen paid counter bills and yesterday's
 * cashier shift. Shapes: `src/types/restaurant.ts`. Pure.
 */
import type { DiningArea, DiningTable, OrderLine, TableOrder } from '../../types/restaurant';
import type { Demo, DemoExtras, DemoShop } from '../demo-data';
import { round2 } from '../invoice-calc';
import type { ProfileContext } from './profiles';
import { posDays, stockOf } from './trade-kit';

export const RESTAURANT_SHOP: DemoShop = {
  name: 'Tawa & Tandoor (demo)',
  tagline: 'Family restaurant and catering (sample)',
  items: [
    ['Paneer butter masala', 'S', '996331', 'PLT', 260, 5],
    ['Veg thali', 'S', '996331', 'PLT', 180, 5],
    ['Office lunch plan, monthly (per person)', 'S', '996331', 'MONTH', 2600, 5],
    ['Chicken biryani', 'S', '996331', 'PLT', 290, 5],
    ['Dal tadka', 'S', '996331', 'PLT', 170, 5],
    ['Butter naan', 'S', '996331', 'NOS', 45, 5],
    ['Masala dosa', 'S', '996331', 'PLT', 120, 5],
    ['Masala chai', 'S', '996331', 'NOS', 30, 5],
    ['Mineral water 1 L', 'G', '220110', 'BTL', 20, 5],
    ['Fresh lime soda, bottled', 'G', '220290', 'BTL', 40, 40],
    ['Gulab jamun (2 pcs)', 'S', '996331', 'PLT', 80, 5],
    ['Tandoori roti', 'S', '996331', 'NOS', 20, 5],
  ],
  bulk: 10,
  local: true,
  monthly: 'Office lunch plan, monthly (demo)',
  vendors: ['Fresh Farm Vegetables (demo)', 'CloudNet Software (demo)'],
  buys: [['Paneer (kg)', '040610', 20, 340, 5], ['Mineral water 1 L', '220110', 120, 11, 5]],
};

export function restaurantExtras(ctx: ProfileContext): DemoExtras {
  const { today, base } = ctx;
  const at = (hhmm: string) => `${today}T${hhmm}:00`;
  const areas: Demo<DiningArea>[] = [{ id: 'demo-area-1', demo: true, name: 'Main hall (demo)', sort: 1 }, { id: 'demo-area-2', demo: true, name: 'Garden (demo)', sort: 2 }];
  const tables: Demo<DiningTable>[] = Array.from({ length: 8 }, (_, i) => ({ id: `demo-table-${i + 1}`, demo: true, name: i < 5 ? `T${i + 1}` : `G${i - 4}`, seats: i % 3 === 2 ? 6 : 4, area_id: areas[i < 5 ? 0 : 1].id, sort: i + 1 }));
  const lines: OrderLine[] = ([[0, 1], [3, 1], [5, 4], [8, 2]] as const).map(([k, quantity], i) => {
    const it = base.items[k];
    return { id: `demo-ol-${i + 1}`, name: it.name, type: it.type, hsn: it.hsn, unit: it.unit, quantity, rate: it.rate, tax_rate: it.tax_rate, amount: round2(quantity * it.rate), item_id: it.id, added_by: 'Kiran (demo)', added_at: at('12:40') };
  });
  const order: Demo<TableOrder> = {
    id: 'demo-order-1', demo: true, day: today, area_id: areas[0].id, table_id: tables[1].id, channel: 'dine_in', covers: 3, captain_name: 'Kiran (demo)', lines,
    kots: [{ id: 'demo-kot-1', number: 'K1', day: today, at: at('12:42'), by: 'Kiran (demo)', station: 'Kitchen', kind: 'new', lines: lines.map((l) => ({ line_id: l.id, name: l.name, qty: l.quantity, unit: l.unit })) }],
    log: [{ at: at('12:38'), by: 'Kiran (demo)', kind: 'open' }, { at: at('12:42'), by: 'Kiran (demo)', kind: 'kot' }],
    status: 'open', opened_at: at('12:38'),
  };
  const menu = base.items.filter((_, i) => i !== 2);
  const pos = posDays(ctx, menu, 4);
  return { ...pos, tables: { stock_items: stockOf(ctx, 3000), ...pos.tables, dining_areas: areas, dining_tables: tables, table_orders: [order] } };
}
