import { useMemo } from 'react';
import { localDb } from '../../lib/localDb';
import { TABLES, type StockItem } from '../../lib/inventory';
import { orderSources } from '../../lib/paste-order';
import { getTable } from '../../lib/storage';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import PasteOrderDialog from '../orders/PasteOrderDialog';
import { addOrderLines } from './paste-lines';

/** "Paste an order" for the invoice editor (loads on first use): the shop's items, plus free-text lines. */
export default function PasteOrder({ priced, onClose }: { priced: boolean; onClose: () => void }) {
  const currency = useInvoiceStore((s) => s.currency);
  const { sources, stock } = useMemo(() => {
    const rows = getTable<StockItem>(TABLES.items);
    return { stock: rows, sources: orderSources(localDb.items.getAll(), rows) };
  }, []);
  return (
    <PasteOrderDialog
      sources={sources}
      stock={stock}
      currency={currency}
      priced={priced}
      freeText
      onClose={onClose}
      onAdd={(picks) => {
        addOrderLines(picks);
        onClose();
      }}
    />
  );
}
