import { Pencil } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal } from '../ui/Modal';
import { NumberInput } from '../ui/NumberInput';
import { Typeahead } from '../ui/Typeahead';
import { freeLine, makeOrderMatcher, parseOrder, resolveQty, type OrderMatch, type OrderPick, type OrderReason, type OrderState } from '../../lib/paste-order';
import type { StockItem } from '../../lib/inventory';
import { num } from '../../lib/invoice-calc';
import { makeSuggester } from '../../lib/suggest';
import type { InvoiceItem } from '../../types/invoice';
import { cn, formatCurrency } from '../../lib/utils';
import { useT } from '../../i18n';
import { poPickT } from '../../i18n/areas/editor-paste-pick';
import { poT } from '../../i18n/areas/editor-paste';
import controls from '../../styles/controls.module.css';
import styles from './PasteOrder.module.css';

export interface PasteOrderDialogProps {
  /** Everything that can be sold here (catalogue, then stock-only items). */
  sources: InvoiceItem[];
  stock: StockItem[];
  currency?: string;
  /** False on a delivery challan: no rates. */
  priced?: boolean;
  /** The editor can add a line that is not in the item list; the counter cannot. */
  freeText?: boolean;
  /** The confirmed lines. The caller adds them the way it adds a picked item, and closes the dialog. */
  onAdd: (picks: OrderPick[]) => void;
  onClose: () => void;
}

interface Row {
  match: OrderMatch;
  item?: InvoiceItem;
  /** What is typed in the item box. */
  text: string;
  qty: number;
  rate?: number;
  keepRate: boolean;
  reasons: OrderReason[];
  mode: 'item' | 'free' | 'skip';
}

const toRow = (m: OrderMatch): Row => ({
  match: m, item: m.item, text: m.item?.name ?? '', qty: m.qty, rate: m.rate, reasons: m.reasons, mode: 'item',
  // The item has no rate of its own: the one in the message is all there is.
  keepRate: !!m.rate && !!m.item && !(num(m.item.rate) > 0),
});

/** A line the user has settled is no longer flagged. */
const stateOf = (r: Row): OrderState => (r.mode === 'free' ? 'sure' : r.item ? (r.reasons.length ? 'check' : 'sure') : r.match.state);

/** Step 1: paste the text. Step 2: check each line, then add. Nothing reaches the bill before "Add". */
export default function PasteOrderDialog({ sources, stock, currency, priced = true, freeText, onAdd, onClose }: PasteOrderDialogProps) {
  useT();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [cut, setCut] = useState(false);
  const [empty, setEmpty] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const money = (n: number) => formatCurrency(n, currency);

  const match = useMemo(() => makeOrderMatcher(sources, stock), [sources, stock]);
  const find = useMemo(
    () => makeSuggester(sources, { label: (i) => i.name, extra: (i) => [i.sku, i.barcode, i.short_code], sub: (i) => formatCurrency(num(i.rate), currency), limit: 6 }),
    [sources, currency],
  );
  const stockOf = useMemo(() => {
    const by = new Map(stock.map((s) => [s.name.trim().toLowerCase(), s]));
    return (i: InvoiceItem) => by.get(i.name.trim().toLowerCase());
  }, [stock]);

  const read = () => {
    const p = parseOrder(text);
    setEmpty(!p.lines.length);
    if (!p.lines.length) return boxRef.current?.focus();
    setSkipped(p.skipped);
    setCut(p.cut);
    setRows(p.lines.map((l) => toRow(match(l))));
  };

  // Focus follows the step: the first line that needs a look, else "Add"; back on the text after "Edit text".
  const step = rows ? 2 : 1;
  const firstStep = useRef(true);
  useEffect(() => {
    if (firstStep.current && step === 1) return;
    firstStep.current = false;
    if (step === 1) return boxRef.current?.focus();
    const flagged = listRef.current?.querySelector('[data-state="check"], [data-state="none"]');
    const at = flagged?.querySelector<HTMLElement>('[data-choice]') ?? flagged?.querySelector<HTMLElement>('input');
    (at ?? document.querySelector<HTMLElement>('[data-paste-add]'))?.focus();
  }, [step]);

  const patch = (n: number, p: Partial<Row>) => setRows((cur) => cur && cur.map((r, i) => (i === n ? { ...r, ...p } : r)));
  const focusIn = (n: number, sel: string) => setTimeout(() => listRef.current?.querySelector<HTMLElement>(`[data-row="${n}"] ${sel}`)?.focus(), 0);
  const choose = (n: number, item: InvoiceItem) => {
    const { line } = rows![n].match;
    const q = resolveQty(line, item, stockOf(item));
    patch(n, {
      item, text: item.name, qty: q.qty, rate: q.rate, mode: 'item', keepRate: !!q.rate && !(num(item.rate) > 0),
      reasons: [...(line.note ? [line.note] : []), ...(q.reason ? [q.reason] : [])],
    });
    focusIn(n, '[data-qty]');
  };

  const ready = (r: Row) => r.qty > 0 && (r.mode === 'free' || (r.mode === 'item' && !!r.item));
  const picks: OrderPick[] = (rows ?? []).filter(ready).map((r) => {
    const free = r.mode === 'free';
    const keep = priced && !!r.rate && (free || r.keepRate);
    const f = free ? freeLine(r.match.line) : null;
    return { ...(f ? (f.unit ? { unit: f.unit } : {}) : { item: r.item }), name: f ? f.name : r.item!.name, qty: r.qty, ...(keep ? { rate: r.rate } : {}) };
  });
  const left = (rows ?? []).filter((r) => !ready(r) && r.mode !== 'skip').length;

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={poPickT('open')}
      subtitle={rows ? undefined : poT('sub')}
      dialogProps={{
        'data-paste-dialog': true,
        onKeyDown: (e) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          e.stopPropagation(); // Ctrl+S / Ctrl+Enter never reach the invoice behind the dialog
          if (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'p') e.preventDefault();
          if (e.key !== 'Enter') return;
          e.preventDefault();
          if (!rows) { if (text.trim()) read(); } else if (picks.length) onAdd(picks);
        },
      }}
      footer={
        rows ? (
          <>
            {left > 0 && <span className={styles.left} data-paste-left>{poT('left', { n: left })}</span>}
            <button type="button" className={controls.btnOutline} onClick={() => setRows(null)}><Pencil size={14} aria-hidden="true" /> {poT('edit')}</button>
            <button type="button" className={controls.btnPrimary} disabled={!picks.length} onClick={() => onAdd(picks)} data-paste-add>
              {picks.length === 1 ? poT('addOne') : poT('add', { n: picks.length })}
            </button>
          </>
        ) : (
          <button type="button" className={controls.btnPrimary} disabled={!text.trim()} onClick={read} data-paste-read>{poT('read')}</button>
        )
      }
    >
      {!rows ? (
        <div className={controls.field}>
          <textarea
            id="paste-order-text"
            ref={boxRef}
            className={cn(controls.textarea, styles.text)}
            value={text}
            autoFocus
            spellCheck={false}
            placeholder={poT('ph')}
            aria-label={poPickT('open')}
            aria-describedby={empty ? 'paste-order-empty' : undefined}
            onChange={(e) => { setText(e.target.value); setEmpty(false); }}
          />
          {empty && <p id="paste-order-empty" className={controls.error} role="alert">{poT('nothing')}</p>}
        </div>
      ) : (
        <>
          <p className={styles.summary} role="status">
            {poT('count', { n: rows.length })}
            {(['sure', 'check', 'none'] as const).map((s) => {
              const n = rows.filter((r) => r.mode !== 'skip' && stateOf(r) === s).length;
              return n ? <span key={s} className={styles[s]}>{poT(s)}: {n}</span> : null;
            })}
          </p>
          {cut && <p className={controls.error} role="alert">{poT('cut', { n: rows.length })}</p>}
          <ul ref={listRef} className={styles.list}>
            {rows.map((r, n) => {
              const { line, choices } = r.match;
              const said = `${line.qty} ${line.unit ?? ''}`.trim();
              const free = r.mode === 'free';
              const now = stateOf(r);
              const own = num(r.item?.rate);
              if (r.mode === 'skip') {
                return (
                  <li key={n} data-row={n} data-state="skip" className={cn(styles.row, styles.off)}>
                    <span className={styles.raw}>{line.raw}</span>
                    <button type="button" className={cn(controls.btnGhost, controls.btnSm)} data-undo aria-label={`${poT('undo')}: ${line.raw}`} onClick={() => { patch(n, { mode: 'item' }); focusIn(n, '[data-skip]'); }}>{poT('undo')}</button>
                  </li>
                );
              }
              return (
                <li key={n} data-row={n} data-state={now} className={styles.row}>
                  <span className={styles.raw}>{line.raw}</span>
                  <span className={cn(styles.tag, styles[now])}>{free ? poT('asTyped') : poT(now)}</span>
                  <button type="button" className={cn(controls.btnGhost, controls.btnSm)} data-skip aria-label={`${poT('skip')}: ${line.raw}`} onClick={() => { patch(n, { mode: 'skip' }); focusIn(n, '[data-undo]'); }}>{poT('skip')}</button>
                  {!free && !r.item && choices.length > 0 && (
                    <div className={styles.choices} role="group" aria-label={poT('choose')}>
                      <span>{poT('choose')}</span>
                      {choices.map((c, k) => (
                        <button key={k} type="button" className={controls.btnOutline} data-choice onClick={() => choose(n, c)}>
                          {c.name}{priced && <span className={styles.muted}>{money(num(c.rate))}</span>}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className={styles.fields}>
                    {free ? <span className={styles.freeName}>{line.name}</span> : (
                      <Typeahead
                        className={controls.input}
                        value={r.text}
                        onChange={(v) => patch(n, { text: v })}
                        getSuggestions={find}
                        onPick={(i) => choose(n, i)}
                        // Typed but not picked: the box shows again what will be added.
                        onBlur={() => patch(n, { text: r.item?.name ?? '' })}
                        placeholder={poT('find')}
                        aria-label={`${poT('find')}: ${line.raw}`}
                      />
                    )}
                    <NumberInput className={cn(controls.input, controls.inputNumeric)} data-qty value={r.qty} blankZero={false} onChange={(q) => patch(n, { qty: q, reasons: r.reasons.filter((x) => x === 'name') })} aria-label={`${poT('qty')}: ${line.raw}`} />
                    {freeText && !free && !r.item ? (
                      <button type="button" className={cn(controls.btnGhost, controls.btnSm, styles.asTyped)} data-as-typed onClick={() => { const f = freeLine(line); patch(n, { mode: 'free', qty: f.qty, rate: f.rate }); focusIn(n, '[data-qty]'); }}>{poT('asTyped')}</button>
                    ) : <span className={styles.unit}>{(free ? freeLine(line).unit : r.item?.unit) ?? ''}</span>}
                    {priced && (r.item || free) && <span className={styles.price}>{free || r.keepRate ? money(r.rate ?? 0) : money(own)}</span>}
                  </div>
                  {!free && r.item && r.reasons.map((why) => why !== 'choose' && (
                    <p key={why} className={styles.why}>{poT(why, { a: said, b: r.item!.unit || 'NOS' })}</p>
                  ))}
                  {priced && !free && r.item && !!r.rate && Math.abs(r.rate - own) > 0.004 && (
                    <label className={controls.check}>
                      <input type="checkbox" checked={r.keepRate} onChange={(e) => patch(n, { keepRate: e.target.checked })} data-keep-rate />
                      {poT('useRate', { rate: money(r.rate) })}
                    </label>
                  )}
                </li>
              );
            })}
          </ul>
          {priced && <p className={styles.foot}>{poT('prices')}</p>}
          {skipped.length > 0 && <p className={styles.foot}>{poT('ignored', { list: skipped.slice(0, 8).map((s) => s.slice(0, 40)).join(' · ') + (skipped.length > 8 ? ` +${skipped.length - 8}` : '') })}</p>}
        </>
      )}
    </Modal>
  );
}
