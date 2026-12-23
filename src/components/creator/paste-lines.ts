/** "Paste an order" in the editor: confirmed lines go in through the same actions as a picked item. */
import { useInvoiceStore } from '../../store/useInvoiceStore';
import type { OrderPick } from '../../lib/paste-order';
import { num } from '../../lib/invoice-calc';
import { afterLineChange, pickCatalogItem, setLineQuantity, setLineRate } from './pricing-actions';

/** An empty line to fill: the blank last one, else a new one. */
function emptyLine(): string {
  const st = useInvoiceStore.getState();
  const last = st.items[st.items.length - 1];
  if (last && !last.name.trim() && !last.description && !last.free_of && !(num(last.rate) > 0)) return last.id;
  // A scheme's free line may sit last, so the new line is the one that was not there before.
  const before = new Set(st.items.map((i) => i.id));
  st.addItem();
  return useInvoiceStore.getState().items.find((i) => !before.has(i.id))!.id;
}

export function addOrderLines(picks: readonly OrderPick[]): void {
  for (const p of picks) {
    const id = emptyLine();
    if (p.item) pickCatalogItem(id, p.item);
    else useInvoiceStore.getState().patchItem(id, { name: p.name, ...(p.unit ? { unit: p.unit } : {}) });
    setLineQuantity(id, p.qty);
    if (p.rate) setLineRate(id, p.rate);
  }
  afterLineChange();
}
