/**
 * RT-E Jewellery desk views (in the desk's own lazy chunk): *Rates* (today's board, one sheet to set it, "Same as last
 * time"), *Tags* (pieces in stock with today's price, found by typing), *Old gold* (what the shop owes, one sheet with a
 * live value) and *Karigar* (metal with each karigar, give / receive / metal back). Forms wait in a sheet.
 */
import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { Banknote, Calculator, Ellipsis, Landmark, Pencil, Plus, Printer, Scale, Tags, Trash2, Undo2 } from 'lucide-react';
import { rteT } from '../../i18n/areas/retail-r9e';
import { t as tx } from '../../i18n';
import type { InvoiceRecord, Payment } from '../../types/invoice';
import type { KarigarLine, MakingBasis, Metal } from '../../types/retail-r9';
import { METALS, PURITIES, fineness, lastBoard, loadRates, purityLabel, rateFor, ratesOn, saveRates } from '../../lib/retail/rt-jewel-rates';
import { addTags, deleteTag, ensureJewelItem, loadTags, parseBulk, tagJewel, tagLabels, tagSummary, tagsInStock, type TagInput } from '../../lib/retail/rt-jewel-tags';
import { jewelAmount, netWeight } from '../../lib/retail/rt-jewel-line';
import { cashPaidToday, oldGoldValue, oldGoldVouchers, recordOldGold } from '../../lib/retail/rt-old-gold';
import { cashPaymentIssue, maskPan } from '../../lib/retail/rt-cash-guard';
import { applyExchange } from '../../lib/retail/rt-buyback'; // RT-D3: the shared exchange receipt
import { deleteKarigarMove, karigarLedger, karigarLine, loadKarigarMoves, recordKarigar } from '../../lib/retail/rt-karigar';
import { labelSheetHtml, layoutById } from '../../lib/label-sheet';
import { printHtmlDocument } from '../../lib/voucher-print';
import { stockDb } from '../../lib/inventory';
import { loadTracking } from '../../lib/stock-tracking';
import { vendorsDb } from '../../lib/vendors';
import { paymentsDb, purchasesDb } from '../../lib/purchases';
import { getTable } from '../../lib/storage';
import { num } from '../../lib/invoice-calc';
import { formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { downloadTextFile } from '../receivables/exportUtils';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { DateField } from '../ui/DateField';
import { EmptyState } from '../ui/EmptyState';
import { Menu } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { NumberInput } from '../ui/NumberInput';
import { SelectField } from '../ui/SelectField';
import { useAsk, useAskText } from '../ui/ConfirmDialog';
import { F, Making, MetalSelect, N, PuritySelect } from './jw-parts';

export type Done = (msg: string, error?: boolean) => void;
const sm = `${controls.btnOutline} ${controls.btnSm}`;
/** Fields fill their column. */
const WIDE = { '--field-w': '100%' } as CSSProperties;
const icon = 'btn ghost sm icon';
const g3 = (x: number) => num(x).toFixed(3);
const rupees = (n: number) => `₹${n.toLocaleString('en-IN')}`;

/** Runs a save: its message is shown, an error stays on the form. True when it went through. */
const useRun = (onDone: Done) => {
  const [tick, setTick] = useState(0);
  const run = (fn: () => string) => {
    try {
      onDone(fn());
      setTick((n) => n + 1);
      return true;
    } catch (e) {
      onDone((e as Error).message, true);
      return false;
    }
  };
  return [tick, run] as const;
};

const Sheet = ({ title, onClose, save, label, hook, off, children }: { title: string; onClose: () => void; save: () => void; label: string; hook: string; off?: boolean; children: ReactNode }) => (
  <Modal open onClose={onClose} title={title} footer={<><button type="button" className={controls.btnOutline} onClick={onClose}>{tx('common.cancel')}</button><button type="button" className={controls.btnPrimary} disabled={off} onClick={save} {...{ [hook]: '' }}>{label}</button></>}>
    <div className={desk.stack}>{children}</div>
  </Modal>
);

/* ── RT-E1 rates ── */

type Board = Record<string, { sale: number; buy: number }>;
type RateRow = { metal: Metal; purity: string; sale: number; buy: number };
const KEYS = METALS.flatMap((m) => PURITIES[m].map(([p]) => [m, p] as const));
/** What nearly every shop sets each morning; the rest wait under "Other purities". */
const USUAL = ['gold:24K', 'gold:22K', 'gold:18K', 'silver:999', 'silver:925'];
const boardOf = (rows: readonly RateRow[]): Board => Object.fromEntries(rows.map((r) => [`${r.metal}:${r.purity}`, { sale: r.sale, buy: r.buy }]));

export function RatesView({ onDone }: { onDone: Done }) {
  const [tick, run] = useRun(onDone);
  const today = todayInput();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const rates = useMemo(() => loadRates(), [tick]);
  const [d, setD] = useState<{ day: string; grid: Board } | null>(null);
  const now = [...ratesOn(rates, today).values()];
  const last = lastBoard(rates, today);
  const shown = boardOf(now.length ? now : last);
  const before = boardOf(now.length ? last : []);
  const days = [...new Set(rates.map((r) => r.date))].sort().reverse();
  const lastDay = days.find((x) => x < today);
  const open = (day: string) => {
    const own = [...ratesOn(rates, day).values()];
    setD({ day, grid: boardOf(own.length ? own : lastBoard(rates, day)) });
  };
  const put = (day: string, grid: Board) => run(() => rteT('ratesSaved', { n: saveRates(day, KEYS.map(([metal, purity]) => ({ metal, purity, ...(grid[`${metal}:${purity}`] ?? { sale: 0, buy: 0 }) }))).length, day: formatDate(day) }));
  const set = (k: string, f: 'sale' | 'buy', n: number) => d && setD({ ...d, grid: { ...d.grid, [k]: { ...(d.grid[k] ?? { sale: 0, buy: 0 }), [f]: n } } });
  const base = d?.grid['gold:24K'];
  // 22K = 24K × 916 / 999, to the rupee: the usual ones and any other purity the shop already prices.
  const fromFine = () => d && base && setD({ ...d, grid: { ...d.grid, ...Object.fromEntries(PURITIES.gold.filter(([p]) => p !== '24K' && (USUAL.includes(`gold:${p}`) || d.grid[`gold:${p}`]?.sale)).map(([p, fine]) => [`gold:${p}`, { sale: Math.round((base.sale * fine) / fineness('gold', '24K')), buy: Math.round((base.buy * fine) / fineness('gold', '24K')) }])) } });
  const line = ([m, p]: readonly [Metal, string]) => {
    const k = `${m}:${p}`;
    return (
      <div key={k} className={own.ask}>
        <strong>{rteT(`m.${m}`)} {purityLabel(m, p)}</strong>
        <F l={rteT('sale')}><NumberInput className={controls.input} value={d?.grid[k]?.sale ?? 0} onChange={(n) => set(k, 'sale', n)} data-rate-sale={k} /></F>
        <F l={rteT('buy')}><NumberInput className={controls.input} value={d?.grid[k]?.buy ?? 0} onChange={(n) => set(k, 'buy', n)} data-rate-buy={k} /></F>
      </div>
    );
  };
  return (
    <>
      <div className={css.tools}>
        <h2 className={css.head}>{rteT('ratesTitle')}</h2><span className={css.gap} />
        {!now.length && last.length > 0 && <button type="button" className={controls.btnOutline} onClick={() => put(today, boardOf(last))} data-rates-same>{rteT('sameAsLast')}</button>}
        <button type="button" className={now.length ? controls.btnOutline : controls.btnPrimary} onClick={() => open(today)} data-rates-set>{now.length ? <Pencil size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />} {rteT(now.length ? 'changeRates' : 'setRates')}</button>
      </div>
      {!now.length && <p className={css.next} role="status"><Scale size={18} aria-hidden="true" /><span className={css.who}><strong>{rteT('noneToday')}</strong><span>{rteT('noneTodayHint')}{lastDay ? ` ${rteT('showing', { day: formatDate(lastDay) })}` : ''}</span></span></p>}
      <ul className={own.tiles} style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 9.5rem), 1fr))' }} data-rates-board>
        {KEYS.filter(([m, p]) => shown[`${m}:${p}`]?.sale || shown[`${m}:${p}`]?.buy).map(([m, p]) => {
          const r = shown[`${m}:${p}`];
          const was = before[`${m}:${p}`]?.sale;
          const move = was ? Math.round((r.sale - was) * 100) / 100 : 0;
          return <li key={m + p} className={own.tile}><h3>{rteT(`m.${m}`)} {purityLabel(m, p)}</h3><span className={own.big}>{rupees(r.sale)}</span>{move !== 0 && <span>{rteT(move > 0 ? 'up' : 'down', { v: rupees(Math.abs(move)) })}</span>}<span>{rteT('buyAt', { v: rupees(r.buy) })}</span></li>;
        })}
      </ul>
      {days.length > 0 && (
        <section className={css.group}><h2>{rteT('earlier')}</h2>
          <ul className={css.sheet}>
            {days.slice(0, 15).map((x) => { const b = boardOf([...ratesOn(rates, x).values()]); return <li key={x} className={css.row}><span className={css.who}><strong>{formatDate(x)}</strong><span>{KEYS.filter(([m, p]) => b[`${m}:${p}`]?.sale).map(([m, p]) => `${p} ${rupees(b[`${m}:${p}`].sale)}`).join(' · ')}</span></span><button type="button" className={icon} onClick={() => open(x)} aria-label={`${rteT('changeRates')}: ${formatDate(x)}`} title={rteT('changeRates')}><Pencil size={18} aria-hidden="true" /></button></li>; })}
          </ul>
        </section>
      )}
      {d && (
        <Sheet title={rteT('ratesTitle')} onClose={() => setD(null)} save={() => put(d.day, d.grid) && setD(null)} label={rteT('save')} hook="data-rates-save" off={!Object.values(d.grid).some((r) => r.sale > 0 || r.buy > 0)}>
          <div className={css.tools}><F l={rteT('date')} w={170}><DateField className={controls.input} value={d.day} onChange={(e) => e.target.value && open(e.target.value)} /></F><span className={css.gap} /><button type="button" className={sm} disabled={!(base && base.sale > 0)} onClick={fromFine} data-rates-derive><Calculator size={16} aria-hidden="true" /> {rteT('derive')}</button></div>
          <div>{KEYS.filter(([m, p]) => USUAL.includes(`${m}:${p}`)).map(line)}</div>
          <details className={desk.fold}><summary>{rteT('otherPurities')}</summary>{KEYS.filter(([m, p]) => !USUAL.includes(`${m}:${p}`)).map(line)}</details>
          <p className={css.sub}>{rteT('ratesHint')}</p>
        </Sheet>
      )}
    </>
  );
}

/* ── RT-E1 tags ── */

const BLANK_TAG = { item: '', metal: 'gold' as Metal, purity: '22K', gross_wt: 0, stone_wt: 0, stone_value: 0, wastage_pct: 0, making: { basis: 'per_gram' as MakingBasis, value: 0 }, hallmark_charge: 0, huid: '', design_no: '', bulk: '' };

export function TagsView({ onDone }: { onDone: Done }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const [tick, run] = useRun(onDone);
  const [f, setF] = useState<typeof BLANK_TAG | null>(null);
  const [q, setQ] = useState('');
  const today = todayInput();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const data = useMemo(() => { const tr = loadTracking(); return { tr, stock: tagsInStock(loadTags(), tr), items: stockDb.items().filter((i) => i.jewel), rates: loadRates() }; }, [tick]);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = data.stock.filter((t) => { const s = `${t.tag} ${t.item_name} ${t.purity} ${t.metal} ${t.huid ?? ''} ${t.design_no ?? ''}`.toLowerCase(); return words.every((w) => s.includes(w)); });
  const priceOf = (t: (typeof list)[number]) => { const r = rateFor(data.rates, t.metal, t.purity, today); return r?.sale ? jewelAmount(tagJewel(t, r.sale)).total : 0; };
  const save = () => f && run(() => {
    const item = ensureJewelItem(f.item.trim() || rteT('defaultItem'));
    const base: TagInput = { item_id: item.id, metal: f.metal, purity: f.purity, gross_wt: f.gross_wt, stone_wt: f.stone_wt, stone_value: f.stone_value, wastage_pct: f.wastage_pct, making: f.making, hallmark_charge: f.hallmark_charge, huid: f.huid, design_no: f.design_no };
    const rows = f.bulk.trim() ? parseBulk(f.bulk).map((b) => ({ ...base, ...b, purity: b.purity ?? f.purity })) : [base];
    // Stock value of a piece: its metal at the day's buy rate of its purity + its stones (cost; edit by a stock journal).
    const made = addTags(rows, { date: today, toStock: true, cost: (t) => t.net_wt * (rateFor(data.rates, t.metal, t.purity, today)?.buy ?? 0) + t.stone_value });
    return rteT('tagsSaved', { n: made.length, first: made[0]?.tag ?? '' });
  }) && setF(null);
  const print = () => printHtmlDocument(labelSheetHtml(tagLabels(list), { layout: layoutById('jewel-tag'), price: 'none' }), (h) => downloadTextFile('Tags.html', h));
  const s = <K extends keyof typeof BLANK_TAG>(k: K) => (v: (typeof BLANK_TAG)[K]) => setF((x) => x && { ...x, [k]: v });
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setF(BLANK_TAG)} data-tag-new><Plus size={16} aria-hidden="true" /> {rteT('newTag')}</button>;
  return (
    <>
      {data.stock.length === 0 ? <EmptyState icon={Tags} title={rteT('noTags')} action={add} /> : (
        <>
          <div className={css.tools}>
            <input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={rteT('findTag')} aria-label={rteT('findTag')} onChange={(e) => setQ(e.target.value)} data-tag-find />
            <span className={css.gap} />
            <button type="button" className={controls.btnOutline} onClick={print}><Printer size={16} aria-hidden="true" /> {rteT('printTags')}</button>
            {add}
          </div>
          <dl className={css.figures} data-tag-summary>{tagSummary(list).map((r) => <div key={r.metal + r.purity}><dt>{rteT(`m.${r.metal}`)} {r.label}</dt><dd>{g3(r.net)} g</dd><dt>{rteT('nPieces', { n: r.pieces })}</dt></div>)}</dl>
          {list.length === 0 ? <p className={css.none}>{rteT('noMatch')}</p> : (
            <ul className={css.sheet}>
              {list.slice(0, 300).map((t) => { const price = priceOf(t); return (
                <li key={t.id} className={css.row} data-tag-row={t.tag}>
                  <span className={css.who}><strong>{t.item_name}</strong><span>{t.tag} · {purityLabel(t.metal, t.purity)} · {t.huid ? `HUID ${t.huid}` : t.metal === 'gold' ? <span className={css.alert}>{rteT('noHuid')}</span> : t.design_no}</span></span>
                  <span className={css.meta}><strong>{price ? formatCurrency(price) : `${g3(t.net_wt)} g`}</strong><span>{price ? rteT('netG', { g: g3(t.net_wt) }) : rteT('grossG', { g: g3(t.gross_wt) })}</span></span>
                  <button type="button" className={icon} aria-label={rteT('confirmDel', { tag: t.tag })} title={rteT('del')} onClick={async () => { if (await ask({ title: rteT('confirmDel', { tag: t.tag }), message: t.item_name, confirmLabel: rteT('del'), destructive: true })) run(() => (deleteTag(t.id, data.tr), `${t.tag} ✓`)); }}><Trash2 size={18} aria-hidden="true" /></button>
                </li>); })}
            </ul>
          )}
          <p className={css.sub}>{rteT(list.some(priceOf) ? 'priceNote' : 'priceNone')}</p>
        </>
      )}
      {f && (
        <Sheet title={rteT('newTag')} onClose={() => setF(null)} save={save} label={rteT('addTags')} hook="data-tag-save" off={!(f.gross_wt > 0) && !f.bulk.trim()}>
          <div data-tag-form className={desk.stack}>
            <div className={desk.form}>
              <F l={rteT('item')}><input className={controls.input} list="jw-items" value={f.item} placeholder={rteT('defaultItem')} onChange={(e) => s('item')(e.target.value)} data-jw="item" /></F>
              <datalist id="jw-items">{data.items.map((i) => <option key={i.id} value={i.name} />)}</datalist>
            </div>
            <div className={own.modes} style={WIDE}>
              <MetalSelect value={f.metal} set={(metal) => setF({ ...f, metal, purity: PURITIES[metal][metal === 'gold' ? 2 : 1][0] })} />
              <PuritySelect metal={f.metal} value={f.purity} set={s('purity')} />
              <N l={rteT('gross')} v={f.gross_wt} set={s('gross_wt')} d="gross" />
              <N l={rteT('stoneWt')} v={f.stone_wt} set={s('stone_wt')} d="stone" />
              <N l={rteT('stoneValue')} v={f.stone_value} set={s('stone_value')} d="stones" />
              <N l={rteT('wastage')} v={f.wastage_pct} set={s('wastage_pct')} d="wastage" />
              <N l={rteT('hallmark')} v={f.hallmark_charge} set={s('hallmark_charge')} d="hallmark" />
              <F l={rteT('design')}><input className={controls.input} value={f.design_no} onChange={(e) => s('design_no')(e.target.value)} /></F>
            </div>
            <div className={desk.form}>
              <Making v={f.making} set={s('making')} />
              <F l="HUID"><input className={controls.input} value={f.huid} maxLength={6} onChange={(e) => s('huid')(e.target.value.toUpperCase())} data-jw="huid" /></F>
            </div>
            <p className={css.picked}><Scale size={18} aria-hidden="true" /><span className={css.who}><strong>{rteT('netG', { g: g3(netWeight(f.gross_wt, f.stone_wt)) })}</strong></span></p>
            <details className={desk.fold}><summary>{rteT('many')}</summary><F l={rteT('bulk')}><textarea className={controls.input} rows={4} value={f.bulk} placeholder="6.420, 0.380, 22K, AB12CD" onChange={(e) => s('bulk')(e.target.value)} /></F></details>
            <p className={css.sub}>{rteT('tagsHint')}</p>
          </div>
        </Sheet>
      )}
      {askNode}
    </>
  );
}

/* ── RT-E3 old gold ── */

const BLANK_OG = { name: '', phone: '', pan: '', form60: false, metal: 'gold' as Metal, gross: 0, stone: 0, purity_pct: 0, melt_pct: 0, rate: 0, basis: 'fine' as 'fine' | 'purity', test: '', bill: '' };

export function OldGoldView({ onDone }: { onDone: Done }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const { askText, askTextNode } = useAskText(); // UX-C R8: the in-app prompt
  const [tick, run] = useRun(onDone);
  const day = todayInput();
  const [f, setF] = useState<typeof BLANK_OG | null>(null);
  const s = <K extends keyof typeof BLANK_OG>(k: K) => (v: (typeof BLANK_OG)[K]) => setF((x) => x && { ...x, [k]: v });
  // Buy rate of the day: 24K (fine basis) for gold, 999 for silver; the purity basis takes the nearest karat.
  const dayRate = (m: Metal) => rateFor(loadRates(), m, m === 'gold' ? '24K' : PURITIES[m][0][0], day)?.buy ?? 0;
  const rate = f ? f.rate || dayRate(f.metal) : 0;
  const v = oldGoldValue(f ? { gross: f.gross, stone: f.stone, purity_pct: f.purity_pct, melt_pct: f.melt_pct, rate, basis: f.basis } : { gross: 0, purity_pct: 0, rate: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const list = useMemo(() => oldGoldVouchers(purchasesDb.all(), getTable<Payment>('transactions')), [tick]);
  const month = list.filter((p) => p.date.slice(0, 7) === day.slice(0, 7));
  const findBill = (no: string) => getTable<InvoiceRecord>('invoices').find((i) => i?.invoice_number?.toUpperCase() === no.trim().toUpperCase());
  const save = () => f && run(() => {
    const inv = f.bill.trim() ? findBill(f.bill) : undefined;
    if (f.bill.trim() && !inv) throw new Error(rteT('noBill', { number: f.bill }));
    const p = recordOldGold({ date: day, customer: { name: f.name, phone: f.phone, pan: f.pan || undefined, ...(f.form60 ? { form: '60' as const } : {}) }, metal: f.metal, gross: f.gross, stone: f.stone, purity_pct: f.purity_pct, melt_pct: f.melt_pct, rate, basis: f.basis, test_method: f.test || undefined });
    if (inv) applyExchange(inv.id, p.id);
    return rteT('ogSaved', { number: p.bill_number, value: formatCurrency(p.total) }) + (inv ? ` ${rteT('ogSettled', { bill: inv.invoice_number })}` : '');
  }) && setF(null);
  const settle = async (id: string) => {
    const no = await askText({ title: rteT('settle'), label: rteT('billNo'), confirmLabel: rteT('settle') });
    if (!no) return;
    run(() => {
      const inv = findBill(no);
      if (!inv) throw new Error(rteT('noBill', { number: no }));
      applyExchange(inv.id, id);
      return rteT('ogSettled', { bill: inv.invoice_number });
    });
  };
  const pay = async (id: string, cash: boolean) => {
    const p = purchasesDb.get(id)!;
    const open = num(p.total) - num(p.amount_paid);
    const warn = cash ? cashPaymentIssue(cashPaidToday(p.vendor_id, day) + open, day) : '';
    const ok = !warn || (await ask({ title: rteT('payCash'), message: warn, confirmLabel: rteT('payCash') }));
    run(() => {
      if (!ok) return rteT('cancelled');
      paymentsDb.record(id, { amount: open, date: day, method: cash ? 'Cash' : 'Bank transfer' });
      return rteT('ogPaid', { number: p.bill_number }) + (warn ? ` ${warn}` : '');
    });
  };
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setF(BLANK_OG)} data-og-new><Plus size={16} aria-hidden="true" /> {rteT('ogNew')}</button>;
  return (
    <>
      {list.length === 0 ? <EmptyState icon={Landmark} title={rteT('ogEmpty')} action={add} /> : (
        <>
          <div className={css.tools}><h2 className={css.head}>{rteT('ogTitle')}</h2><span className={css.gap} />{add}</div>
          <dl className={css.figures}>
            <div><dt>{rteT('toPay')}</dt><dd>{formatCurrency(list.reduce((x, p) => x + p.open, 0))}</dd></div>
            <div><dt>{rteT('bought')}</dt><dd>{formatCurrency(month.reduce((x, p) => x + num(p.total), 0))}</dd></div>
            <div><dt>{rteT('fineGold')}</dt><dd>{g3(month.reduce((x, p) => x + (p.old_metal!.metal === 'gold' ? num(p.old_metal!.fine_wt) : 0), 0))} g</dd></div>
            <div><dt>{rteT('vouchers')}</dt><dd>{month.length}</dd></div>
          </dl>
          <ul className={css.sheet}>
            {list.slice(0, 200).map((p) => (
              <li key={p.id} className={`${css.row} ${css.wrap}`} data-og-row={p.bill_number}>
                <span className={css.lead}><Avatar name={p.vendor_name || '?'} size={32} /><span className={css.who}><strong>{p.vendor_name}</strong><span>{rteT('ogLine', { gross: g3(p.old_metal!.gross_wt), touch: p.old_metal!.purity_pct, fine: g3(p.old_metal!.fine_wt) })}</span><span>{p.bill_number} · {formatDate(p.date)}{p.old_metal?.kyc?.pan ? ` · PAN ${maskPan(p.old_metal.kyc.pan)}` : ''}</span></span></span>
                <span className={css.meta}><strong>{formatCurrency(p.total)}</strong><span>{p.open > 0.004 ? rteT('owe', { v: formatCurrency(p.open) }) : rteT(p.exchanged ? 'exchanged' : 'paid')}</span></span>
                {p.open > 0.004 && <span className={css.acts}>
                  <button type="button" className={sm} onClick={() => void settle(p.id)} data-og-settle>{rteT('settle')}</button>
                  <Menu label={p.bill_number} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${rteT('pay')}: ${p.bill_number}`} triggerClassName={icon} items={[{ label: rteT('payCash'), icon: <Banknote size={16} />, onSelect: () => void pay(p.id, true) }, { label: rteT('payBank'), icon: <Landmark size={16} />, onSelect: () => void pay(p.id, false) }]} />
                </span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {f && (
        <Sheet title={rteT('ogNew')} onClose={() => setF(null)} save={save} label={rteT('ogSave')} hook="data-og-save" off={!f.name.trim() || !(v.value > 0)}>
          <div data-og-form className={desk.stack}>
            <div className={desk.form}>
              <F l={rteT('customer')}><input className={controls.input} value={f.name} onChange={(e) => s('name')(e.target.value)} data-og="name" /></F>
              <F l={rteT('phone')}><input className={controls.input} inputMode="tel" value={f.phone} onChange={(e) => s('phone')(e.target.value)} /></F>
            </div>
            <div className={own.modes} style={WIDE}>
              <MetalSelect value={f.metal} set={s('metal')} />
              <N l={rteT('gross')} v={f.gross} set={s('gross')} d="og-gross" />
              <N l={rteT('stoneWt')} v={f.stone} set={s('stone')} />
              <N l={rteT('touch')} v={f.purity_pct} set={s('purity_pct')} d="og-touch" />
              <N l={rteT('melt')} v={f.melt_pct} set={s('melt_pct')} d="og-melt" />
              <N l={rteT('buyRate')} v={rate} set={s('rate')} d="og-rate" />
            </div>
            {f.metal === 'gold' && <div className={own.chips} role="group" aria-label={rteT('touch')}>{PURITIES.gold.filter(([p]) => ['22K', '20K', '18K', '14K'].includes(p)).map(([p, x]) => <button key={p} type="button" className="chip" aria-pressed={f.purity_pct === x / 10} onClick={() => s('purity_pct')(x / 10)}>{p} · {x / 10}%</button>)}</div>}
            <p className={css.picked} data-og-value><Scale size={18} aria-hidden="true" /><span className={css.who}><strong>{formatCurrency(v.value)}</strong><span>{rteT('ogPreview', { net: g3(v.net), fine: g3(v.fine) })}</span>{!rate && <span className={css.alert}>{rteT('noBuyRate')}</span>}</span></p>
            <div className={desk.form}>
              <F l={rteT('againstBill')}><input className={controls.input} value={f.bill} onChange={(e) => s('bill')(e.target.value)} data-og="bill" /></F>
              <F l="PAN"><input className={controls.input} value={f.pan} maxLength={10} onChange={(e) => s('pan')(e.target.value.toUpperCase())} /></F>
              <label className={controls.check}><input type="checkbox" checked={f.form60} onChange={(e) => s('form60')(e.target.checked)} /> {rteT('form60')}</label>
            </div>
            <details className={desk.fold}><summary>{rteT('ogMore')}</summary><div className={desk.form}>
              <F l={rteT('basis')}><SelectField className={controls.select} value={f.basis} onChange={(e) => s('basis')(e.target.value as 'fine' | 'purity')}><option value="fine">{rteT('basisFine')}</option><option value="purity">{rteT('basisPurity')}</option></SelectField></F>
              <F l={rteT('test')}><input className={controls.input} value={f.test} placeholder={rteT('testPh')} onChange={(e) => s('test')(e.target.value)} /></F>
            </div></details>
            <p className={css.sub}>{rteT('ogHint')}</p>
          </div>
        </Sheet>
      )}
      {askNode}
      {askTextNode}
    </>
  );
}

/* ── RT-E4 karigar ── */

type Kind = 'issue' | 'receipt' | 'return_metal';
const BLANK_K = { karigar: '', kind: 'issue' as Kind, item: '', metal: 'gold' as Metal, purity: '24K', gross: 0, net: 0, touch: 0, pieces: 0, wastage: 0, basis: 'per_gram' as 'per_gram' | 'per_piece', labour: 0, consume: '', tags: '' };

export function KarigarView({ onDone }: { onDone: Done }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const [tick, run] = useRun(onDone);
  const day = todayInput();
  const [f, setF] = useState<typeof BLANK_K | null>(null);
  const s = <K extends keyof typeof BLANK_K>(k: K) => (v: (typeof BLANK_K)[K]) => setF((x) => x && { ...x, [k]: v });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const d = useMemo(() => ({ moves: loadKarigarMoves(), vendors: vendorsDb.all(), items: stockDb.items() }), [tick]);
  const ledger = karigarLedger(d.moves, day);
  const touch = f ? f.touch || fineness(f.metal, f.purity) / 10 : 0;
  const start = (kind: Kind, karigar = '') => setF({ ...BLANK_K, kind, karigar, ...(kind === 'receipt' ? { purity: '22K' } : {}) });
  const lineOf = (x: typeof BLANK_K): KarigarLine => karigarLine({ item_id: d.items.find((i) => i.name.toLowerCase() === x.item.trim().toLowerCase())?.id, item_name: x.item.trim() || rteT(`m.${x.metal}`), metal: x.metal, purity: x.purity, gross_wt: x.gross, net_wt: x.net || x.gross, touch_pct: touch, ...(x.pieces ? { pieces: x.pieces } : {}) });
  const save = () => f && run(() => {
    // A name that is not a supplier yet becomes one, marked as a karigar.
    const name = f.karigar.trim();
    const found = d.vendors.find((x) => x.name.trim().toLowerCase() === name.toLowerCase());
    const line = lineOf(f);
    const k = found?.karigar ? found : vendorsDb.save(found ? { ...found, karigar: true } : { name, karigar: true });
    const tags = f.kind === 'receipt' && f.tags.trim() && line.item_id ? parseBulk(f.tags).map((b) => ({ item_id: line.item_id!, metal: f.metal, purity: b.purity ?? f.purity, gross_wt: b.gross_wt, stone_wt: b.stone_wt, huid: b.huid })) : undefined;
    const m = recordKarigar({ date: day, karigar: k, kind: f.kind, lines: [line], ...(f.kind === 'receipt' ? { wastage_pct: f.wastage, labour: { basis: f.basis, rate: f.labour }, consume_item_id: f.consume || undefined, tags } : {}) });
    return rteT('kSaved', { number: m.number }) + (m.labour ? ` ${rteT('kLabour', { amount: formatCurrency(m.labour.amount) })}` : '');
  }) && setF(null);
  const add = <button type="button" className={controls.btnPrimary} onClick={() => start('issue')} data-k-new><Plus size={16} aria-hidden="true" /> {rteT('do.issue')}</button>;
  return (
    <>
      {d.moves.length === 0 ? <EmptyState icon={Scale} title={rteT('kEmpty')} action={add} /> : (
        <>
          <div className={css.tools}><h2 className={css.head}>{rteT('kTitle')}</h2><span className={css.gap} />{add}</div>
          <ul className={own.tiles} data-k-ledger>
            {ledger.map((l) => (
              <li key={l.karigar_id} className={own.tile} data-k-row={l.name}>
                <div className={css.docHead}><Avatar name={l.name} size={32} /><span className={css.who}><strong>{l.name}</strong></span>
                  <Menu label={l.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${rteT('kind')}: ${l.name}`} triggerClassName={icon} items={[{ label: rteT('do.return_metal'), icon: <Undo2 size={16} />, onSelect: () => start('return_metal', l.name) }]} />
                </div>
                <span className={own.big}>{g3(l.balance)} <small>{rteT('fineWith')}</small></span>
                <span>{rteT('kSum', { a: g3(l.issued), b: g3(l.received), w: g3(l.wastage) })}{l.days ? ` · ${rteT('nDays', { n: l.days })}` : ''}</span>
                <div className={css.acts}><button type="button" className={sm} onClick={() => start('receipt', l.name)} data-k-do="receipt">{rteT('do.receipt')}</button><button type="button" className={sm} onClick={() => start('issue', l.name)} data-k-do="issue">{rteT('do.issue')}</button></div>
              </li>
            ))}
          </ul>
          <section className={css.group}><h2>{rteT('entries')}</h2>
            <ul className={css.sheet}>
              {[...d.moves].reverse().slice(0, 50).map((m) => (
                <li key={m.id} className={css.row}>
                  <span className={css.who}><strong>{m.karigar_name}</strong><span>{rteT(`k.${m.kind}`)}: {m.lines.map((x) => x.item_name).join(', ')}</span><span>{m.number} · {formatDate(m.date)}</span></span>
                  <span className={css.meta}><strong>{g3(m.lines.reduce((x, l) => x + l.fine_wt, 0))} g {rteT('fineWord')}</strong>{m.labour ? <span>{rteT('labour')} {formatCurrency(m.labour.amount)}</span> : null}</span>
                  <button type="button" className={icon} aria-label={rteT('confirmDel', { tag: m.number })} title={rteT('del')} onClick={async () => { if (await ask({ title: rteT('confirmDel', { tag: m.number }), message: m.karigar_name, confirmLabel: rteT('del'), destructive: true })) run(() => (deleteKarigarMove(m.id), `${m.number} ✓`)); }}><Trash2 size={18} aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          </section>
          <p className={css.sub}>{rteT('kHint')} {rteT('itc04')}</p>
        </>
      )}
      {f && (
        <Sheet title={rteT(`do.${f.kind}`)} onClose={() => setF(null)} save={save} label={rteT('save')} hook="data-k-save" off={!f.karigar.trim() || !(f.gross > 0 || f.net > 0)}>
          <div data-k-form className={desk.stack}>
            <div className={desk.form}>
              <F l={rteT('karigar')}><input className={controls.input} list="jw-k-people" value={f.karigar} onChange={(e) => s('karigar')(e.target.value)} data-k="karigar" /></F>
              <datalist id="jw-k-people">{[...d.vendors].sort((a, b) => Number(!!b.karigar) - Number(!!a.karigar)).map((x) => <option key={x.id} value={x.name} />)}</datalist>
              <F l={rteT('item')}><input className={controls.input} list="jw-k-items" value={f.item} onChange={(e) => s('item')(e.target.value)} data-k="item" /></F>
              <datalist id="jw-k-items">{d.items.map((i) => <option key={i.id} value={i.name} />)}</datalist>
            </div>
            <div className={own.modes} style={WIDE}>
              <MetalSelect value={f.metal} set={(metal) => setF({ ...f, metal, purity: PURITIES[metal][0][0] })} />
              <PuritySelect metal={f.metal} value={f.purity} set={s('purity')} />
              <N l={rteT('gross')} v={f.gross} set={s('gross')} d="k-gross" />
              <N l={rteT('net')} v={f.net} set={s('net')} d="k-net" />
              <N l={rteT('touch')} v={touch} set={s('touch')} d="k-touch" />
              {f.kind === 'receipt' && <>
                <N l={rteT('pieces')} v={f.pieces} set={s('pieces')} />
                <N l={rteT('wastageAllowed')} v={f.wastage} set={s('wastage')} d="k-wastage" />
                <N l={rteT('labourRate')} v={f.labour} set={s('labour')} d="k-labour" />
                <F l={rteT('labourBy')}><SelectField className={controls.select} value={f.basis} onChange={(e) => s('basis')(e.target.value as typeof f.basis)}><option value="per_gram">{rteT('mk.per_gram')}</option><option value="per_piece">{rteT('perPiece')}</option></SelectField></F>
              </>}
            </div>
            <p className={css.picked}><Scale size={18} aria-hidden="true" /><span className={css.who}><strong>{g3(lineOf(f).fine_wt)} g {rteT('fineWord')}</strong></span></p>
            {f.kind === 'receipt' && <details className={desk.fold}><summary>{rteT('stockMore')}</summary>
              <F l={rteT('consume')}><SelectField className={controls.select} value={f.consume} onChange={(e) => s('consume')(e.target.value)}><option value="">-</option>{d.items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</SelectField></F>
              <F l={rteT('bulk')}><textarea className={controls.input} rows={2} value={f.tags} placeholder="6.420, 0.380, 22K, AB12CD" onChange={(e) => s('tags')(e.target.value)} /></F>
            </details>}
          </div>
        </Sheet>
      )}
      {askNode}
    </>
  );
}
