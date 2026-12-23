/**
 * RT-E Jewellery desk (Inventory → Jewellery, pack `jewellery`) and its host parts — ONE lazy chunk: the four
 * views are in `JewelleryViews.tsx`, the shared fields in `jw-parts.tsx`. Host parts:
 * `JewelLineRow` (editor line), `EditorJewel` (PAN / Form 60 and HUID notes in the editor), `PosJewel` (tag box, cash /
 * PAN guard at the counter). Working papers — verify with your CA (RT14, RT16–RT22).
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Hammer, Landmark, Scale, Tags } from 'lucide-react';
import { useT } from '../../i18n';
import { rteT } from '../../i18n/areas/retail-r9e';
import type { InvoiceItem, InvoiceRecord } from '../../types/invoice';
import type { JewelLine, SaleKyc } from '../../types/retail-r9';
import { PURITIES, loadRates, rateFor } from '../../lib/retail/rt-jewel-rates';
import { loadTags, tagJewel, tagsInStock } from '../../lib/retail/rt-jewel-tags';
import { applyJewel, huidWarning, jewelAmount, jwHolds, netWeight } from '../../lib/retail/rt-jewel-line';
import { kycGate, liveSaleGuards, type Guard } from '../../lib/retail/rt-cash-guard';
import { keepInView } from '../../lib/keep-in-view';
import { stockDb } from '../../lib/inventory';
import { loadTracking, saveGates } from '../../lib/stock-tracking';
import { can } from '../../lib/access';
import { audit } from '../../lib/audit';
import { generateId } from '../../lib/storage';
import { num } from '../../lib/invoice-calc';
import { formatCurrency } from '../../lib/utils';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { useShallow } from 'zustand/react/shallow';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { SelectField } from '../ui/SelectField';
import { F, Making, MetalSelect, N, PuritySelect } from './jw-parts';
import { KarigarView, OldGoldView, RatesView, TagsView, type Done } from './JewelleryViews';

const VIEWS = [['rates', Scale], ['tags', Tags], ['oldgold', Landmark], ['karigar', Hammer]] as const;
const sm = `${controls.btnOutline} ${controls.btnSm}`;
const row = { flexWrap: 'wrap', gap: '0.5rem', alignItems: 'flex-end' } as const;
const g3 = (x: number) => num(x).toFixed(3);

export default function JewelleryDesk({ view, onDone }: { view?: string; onDone: Done }) {
  useT();
  const v = VIEWS.some(([id]) => id === view) ? view : 'rates';
  const Body = { rates: RatesView, tags: TagsView, oldgold: OldGoldView, karigar: KarigarView }[v as 'rates'];
  return (
    <section className={css.desk} data-jewellery-desk={v}>
      <div className={controls.segment} style={{ justifySelf: 'start', maxWidth: '100%' }}>
        {VIEWS.map(([id, Icon]) => <Link key={id} ref={id === v ? keepInView : undefined} to={`/inventory?tab=jewellery&view=${id}`} aria-current={id === v ? 'page' : undefined} className={id === v ? controls.segmentBtnActive : controls.segmentBtn}><Icon size={14} aria-hidden="true" /> {rteT(`view.${id}`)}</Link>)}
      </div>
      <Body onDone={onDone} />
      <p className={controls.hint}>{rteT('workingPaper')}</p>
    </section>
  );
}

/* ── RT-E2 editor line ── */

const jewelItem = (name: string) => stockDb.items().find((i) => i.jewel && i.name.trim().toLowerCase() === name.trim().toLowerCase());

const noRate = (jw: JewelLine, date: string) => rteT('noRate', { metal: rteT(`m.${jw.metal}`), purity: jw.purity, date });
/** The breakdown of a line at the rate of `date` (override = an owner-typed rate on a day with no board rate). */
function priced(jw: JewelLine, date: string, typed?: number): { jw: JewelLine; error: string } {
  if (jw.rate_locked || jw.job_work) return { jw, error: '' };
  const r = rateFor(loadRates(), jw.metal, jw.purity, date);
  if (r) return { jw: { ...jw, rate: r.sale, override: undefined }, error: '' };
  if (typed && typed > 0 && can('settings.manage')) return { jw: { ...jw, rate: typed, override: true }, error: '' };
  return { jw, error: noRate(jw, date) };
}
/** Editor save gate (RT-E1): a jewellery line with no board rate on the bill date (not locked, job work or owner-typed). */
const rateGate = (rec: Pick<InvoiceRecord, 'issue_date' | 'items'>): string[] =>
  rec.items.filter((l) => l.jw && !l.jw.rate_locked && !l.jw.job_work && !l.jw.override && !rateFor(loadRates(), l.jw.metal, l.jw.purity, rec.issue_date)).map((l) => `${l.name}: ${noRate(l.jw!, rec.issue_date)}`);

/** Editor sub-row of a jewellery line: tag or loose weight, purity, wastage, making, stones, hallmarking. */
export function JewelLineRow({ item, date }: { item: InvoiceItem; date: string }) {
  useT();
  const patch = useInvoiceStore.getState().patchItem;
  const jwTag = item.jw?.tag;
  const stock = useMemo(() => (jwTag || jewelItem(item.name) ? tagsInStock(loadTags(), loadTracking()).filter((t) => t.item_name.toLowerCase() === item.name.trim().toLowerCase() || t.tag === jwTag) : []), [item.name, jwTag]);
  const [typed, setTyped] = useState(0);
  const apply = (jw: JewelLine, rate = typed) => {
    const p = priced(jw, date, rate);
    if (p.jw.override && !jw.override) audit.record({ entity: 'item', entity_id: item.id, action: 'override', summary: `Metal rate typed for ${item.name}: ₹${p.jw.rate}/g on ${date} (no ${jw.metal} ${jw.purity} rate on the board)` });
    patch(item.id, applyJewel(item, p.jw, date));
  };
  useEffect(() => {
    if (item.jw && !jwHolds(item)) patch(item.id, { jw: undefined }); // a typed amount / quantity makes the line manual
    else if (item.jw && !item.jw.rate_locked && !item.jw.override) {
      const p = priced(item.jw, date);
      if (p.jw.rate !== item.jw.rate) patch(item.id, applyJewel(item, p.jw, date));
    }
  }, [item.quantity, item.rate, date]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!item.jw && !jewelItem(item.name)) return null;
  const jw: JewelLine = item.jw ?? { metal: 'gold', purity: '22K', gross_wt: 0, stone_wt: 0, net_wt: 0, rate: 0, wastage_pct: 0, making: { basis: 'per_gram', value: 0 }, stone_value: 0, hallmark_charge: 0 };
  const set = (p: Partial<JewelLine>) => { const n = { ...jw, ...p }; apply({ ...n, net_wt: netWeight(n.gross_wt, n.stone_wt) }); };
  const a = jewelAmount(jw);
  const err = jw.override ? '' : rateGate({ issue_date: date, items: [{ ...item, jw }] }).length ? noRate(jw, date) : '';
  const warn = huidWarning({ name: item.name, jw }, date);
  return (
    <div className={controls.row} style={{ ...row, fontSize: 'var(--text-sm)' }} data-jewel-row>
      <F l={rteT('tag')} w={130}><SelectField className={controls.select} value={jw.tag ?? ''} data-jw="tag" onChange={(e) => {
        const t = stock.find((x) => x.tag === e.target.value);
        if (t) apply(tagJewel(t, jw.rate));
        else set({ tag: undefined });
      }}><option value="">{rteT('loose')}</option>{stock.map((t) => <option key={t.id} value={t.tag}>{t.tag} · {g3(t.net_wt)} g</option>)}</SelectField></F>
      {!jw.tag && <><MetalSelect value={jw.metal} set={(metal) => set({ metal, purity: PURITIES[metal][metal === 'gold' ? 2 : 1][0] })} /><PuritySelect metal={jw.metal} value={jw.purity} set={(purity) => set({ purity })} /><N l={rteT('gross')} v={jw.gross_wt} set={(gross_wt) => set({ gross_wt })} w={90} d="line-gross" /><N l={rteT('stoneWt')} v={jw.stone_wt} set={(stone_wt) => set({ stone_wt })} w={90} /></>}
      <N l={rteT('wastage')} v={jw.wastage_pct} set={(wastage_pct) => set({ wastage_pct })} w={80} />
      <Making v={jw.making} set={(making) => set({ making })} />
      <N l={rteT('stoneValue')} v={jw.stone_value} set={(stone_value) => set({ stone_value })} w={100} />
      <N l={rteT('hallmark')} v={jw.hallmark_charge} set={(hallmark_charge) => set({ hallmark_charge })} w={80} />
      <label className={controls.hint}><input type="checkbox" checked={!!jw.job_work} onChange={(e) => set({ job_work: e.target.checked || undefined })} /> {rteT('jobWork')}</label>
      <label className={controls.hint}><input type="checkbox" checked={!!jw.rate_locked} onChange={(e) => set({ rate_locked: e.target.checked || undefined })} /> {rteT('rateLocked')}</label>
      {(err || jw.override) && can('settings.manage') && <N l={rteT('typeRate')} v={typed} set={(n) => { setTyped(n); apply(jw, n); }} d="line-rate" />}
      <span className={controls.hint} data-jw-amount>{g3(jw.net_wt)} g × ₹{jw.rate}{jw.override ? ` (${rteT('typed')})` : ''} = {formatCurrency(a.metal)} + {formatCurrency(a.wastage)} + {formatCurrency(a.making)} → <strong>{formatCurrency(a.total)}</strong></span>
      {(err || warn) && <span className={controls.hint} style={{ color: err ? 'var(--sys-red-ink)' : 'var(--sys-orange-ink)' }} role="status" data-jw-error>{err || warn}</span>}
    </div>
  );
}

/* ── RT-E3 guards: editor and POS ── */

function KycFields({ kyc, set }: { kyc?: SaleKyc; set: (k: SaleKyc | undefined) => void }) {
  return (
    <span className={controls.row} style={row} data-kyc>
      <F l="PAN" w={130}><input className={controls.input} value={kyc?.pan ?? ''} maxLength={10} onChange={(e) => set({ ...kyc, pan: e.target.value.toUpperCase() || undefined })} data-kyc-pan /></F>
      <F l={rteT('declaration')} w={160}><SelectField className={controls.select} value={kyc?.form ?? ''} onChange={(e) => set({ ...kyc, form: (e.target.value || undefined) as SaleKyc['form'] })}><option value="">-</option><option value="60">Form 60</option><option value="97">Form 97</option></SelectField></F>
    </span>
  );
}
const GuardList = ({ list }: { list: readonly (Guard | string)[] }) => <>{list.map((g, i) => { const x = typeof g === 'string' ? { level: 'warn', message: g } : g; return <p key={i} className={controls.hint} style={{ color: x.level === 'error' ? 'var(--sys-red-ink)' : 'var(--sys-orange-ink)' }} role="status" data-guard={x.level}>{x.message}</p>; })}</>;

/** Editor: PAN / Form 60 / 97 on a big sale and the HUID warnings; while mounted, `kycGate` is an editor save gate. */
export function EditorJewel() {
  useT();
  useEffect(() => {
    saveGates.add(kycGate).add(rateGate);
    return () => void (saveGates.delete(kycGate), saveGates.delete(rateGate));
  }, []);
  const st = useInvoiceStore(useShallow((s) => ({ total: s.total, kyc: s.kyc, issue_date: s.issue_date, items: s.items, client: s.client, id: s.id })));
  const guards = liveSaleGuards(st as unknown as InvoiceRecord, 0);
  const huid = st.items.map((l) => huidWarning(l, st.issue_date)).filter(Boolean);
  if (!guards.length && !huid.length && !st.kyc) return null;
  return <div data-editor-jewel><KycFields kyc={st.kyc} set={(kyc) => useInvoiceStore.getState().patch({ kyc })} /><GuardList list={[...guards, ...huid]} /></div>;
}

/** POS: tag box (scan a tag → the priced line), PAN / Form 60 and the PMLA note (269ST is RT-D's counter guard when the cash guard is on); reports blocking errors. */
export function PosJewel({ record, cash, setItems, onChange }: { record: InvoiceRecord; cash: number; setItems: (fn: (cur: InvoiceItem[]) => InvoiceItem[]) => void; onChange: (v: { kyc?: SaleKyc; errors: string[] } | null) => void }) {
  useT();
  const [kyc, setKyc] = useState<SaleKyc | undefined>();
  const [tag, setTag] = useState('');
  const [msg, setMsg] = useState('');
  const guards = useMemo(() => liveSaleGuards({ ...record, kyc }, cash), [record, kyc, cash]);
  const huid = record.items.map((l) => huidWarning(l, record.issue_date)).filter(Boolean);
  const errors = guards.filter((g) => g.level === 'error').map((g) => g.message);
  const key = errors.join('|');
  useEffect(() => onChange(kyc || errors.length ? { kyc, errors } : null), [kyc, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const add = () => {
    const t = loadTags().find((x) => x.tag.toUpperCase() === tag.trim().toUpperCase());
    if (!t) return setMsg(rteT('noTag', { tag }));
    if (record.items.some((l) => l.jw?.tag === t.tag)) return setMsg(rteT('tagOnBill', { tag: t.tag }));
    const p = priced(tagJewel(t, 0), record.issue_date);
    if (p.error) return setMsg(p.error);
    const base: InvoiceItem = { id: generateId(), name: t.item_name, type: 'Goods', hsn: stockDb.items().find((i) => i.id === t.item_id)?.hsn || '7113', unit: 'PCS', quantity: 1, rate: 0, tax_rate: 3, discount_percent: 0, amount: 0 };
    setItems((cur) => [...cur, applyJewel(base, p.jw, record.issue_date)]);
    setTag('');
    setMsg('');
  };
  return (
    <div className={controls.hint} data-pos-jewel>
      <span className={controls.row} style={row}>
        <F l={rteT('scanTag')} w={160}><input className={controls.input} value={tag} onChange={(e) => setTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} data-pos-tag /></F>
        <button type="button" className={sm} onClick={add}>{rteT('addTag')}</button>
      </span>
      {msg && <p role="status" style={{ color: 'var(--sys-red-ink)' }}>{msg}</p>}
      {(kyc || guards.some((g) => /PAN/.test(g.message))) && <KycFields kyc={kyc} set={setKyc} />}
      <GuardList list={[...guards, ...huid]} />
    </div>
  );
}
