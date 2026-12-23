/**
 * R22-A3 quote (`view=quote`): on the left the job, the kit or the size and the price; on the right what it comes to: the
 * 70:30 lines with their GST (`soSplit`), the PM Surya Ghar subsidy estimate with its reason when zero (`cfaFor`) and what
 * the customer pays in the end. "Make quotation" saves a `QUOTATION` (`so-issue-io.ts`), then offers it to open or send.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CircleCheckBig, MessageCircle, Plus } from 'lucide-react';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { soQT } from '../../i18n/areas/solar-r22a-quote';
import { soBT } from '../../i18n/areas/solar-r22b';
import { dT } from '../../i18n/areas/solar-desk';
import { localDb } from '../../lib/localDb';
import { getTable } from '../../lib/storage';
import { whatsappLink } from '../../lib/share';
import { cfaFor, kitKwp, type CfaReason } from '../../lib/solar/so-cfa';
import { isSplit, soSplit } from '../../lib/solar/so-split';
import { contractOf } from '../../lib/solar/so-desk';
import { makeQuotation } from '../../lib/solar/so-issue-io';
import { tagSolarItem } from '../../lib/solar/so-save';
import { SO_SEGMENTS, specialFor } from '../../lib/solar/so-job';
import { kwp as fmtKwp, num, rupees } from '../../lib/solar/so-fmt';
import type { StockItem } from '../../lib/inventory';
import type { Bom } from '../../types/manufacturing';
import type { InvoiceRecord } from '../../types/invoice';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { attempt, BASES, basisName, withGst } from './so-desk-ui';
import { Chips } from '../ui/Chips';
import { SplitRows } from './so-parts';
import { In, Pick, type SoViewProps } from './so-ui';

const WHY: Record<CfaReason, 'rScheme' | 'rOff' | 'rDcr' | 'rSeg' | 'rDate' | 'rUsed'> = { scheme: 'rScheme', off_grid: 'rOff', non_dcr: 'rDcr', segment: 'rSeg', date: 'rDate', used: 'rUsed' };
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function QuoteView({ jobs, clients, invoices, s, today: date, jobId: from, notify, refresh, act }: SoViewProps) {
  const navigate = useNavigate();
  const [tick, setTick] = useState(0);
  const { items, kits, boms } = useMemo(() => {
    void tick;
    const items = getTable<StockItem>('stock_items');
    return { items, kits: items.filter((i) => i.kit), boms: getTable<Bom>('boms') };
  }, [tick]);
  const open = jobs.filter((j) => j.status !== 'cancelled' && (j.id === from || !invoices.some((d) => d.so?.job_id === j.id && d.doc_type !== 'QUOTATION' && d.status !== 'Cancelled')));
  const before = contractOf(from, invoices);
  const [jobId, setJobId] = useState(from);
  const [kitId, setKitId] = useState(() => kits.find((k) => k.name === before?.kit?.name)?.id ?? '');
  const [kw, setKw] = useState<number | undefined>();
  const [price, setPrice] = useState<number | undefined>(before?.amount);
  const [basis, setBasis] = useState<(typeof BASES)[number]>(before?.basis ?? s.price_basis);
  const [seg, setSeg] = useState<SolarJob['segment']>('home');
  const [made, setMade] = useState<InvoiceRecord>();
  const job = open.find((j) => j.id === jobId), who = job && clients.get(job.client_id);
  const kwp = kw ?? ((kitId ? kitKwp(kitId, items, boms) : 0) || job?.dc_kwp || 0);
  const got = price ? soSplit(price, basis, date) : null;
  const ok = isSplit(got) ? got : null;
  const cfa = cfaFor(job ? { ...job, dc_kwp: kwp } : { scheme: 'pmsg', segment: seg, grid: 'net', dc_kwp: kwp, special_category: specialFor(localDb.settings.activeProfile()?.stateCode ?? '', date) }, date);
  const total = ok ? withGst(ok) : 0, net = r2(total - cfa.amount);
  const kit = kits.find((k) => k.id === kitId);
  const make = () => attempt(notify, () => { setMade(makeQuotation({ job: job!, split: ok!, basis, kit: kit && { name: kit.name, hsn: kit.hsn }, kwp, cfa: cfa.amount, net, date })); refresh(); });
  const reset = <T,>(f: (v: T) => void) => (v: T) => { setMade(undefined); f(v); };
  return (
    <div className={css.pair} data-so-quote>
      <section className={css.panel}>
        <Pick label={dT('forJob')} value={jobId} ids={open.map((j) => j.id)} name={(id) => { const j = open.find((x) => x.id === id)!; return `${clients.get(j.client_id)?.name ?? ''} · ${fmtKwp(j.dc_kwp)} · ${j.consumer_no}`; }} blank={dT('without')} onChange={reset((v) => { setJobId(v); setKw(undefined); })} attr="job" />
        {!job && <Chips label={dT('kind')} ids={SO_SEGMENTS} name={(x) => soList('segments', SO_SEGMENTS, x)} value={seg} on={setSeg} />}
        <div className={desk.form}>
          {kits.length > 0 && <Pick label={dT('kitIs')} value={kitId} ids={kits.map((k) => k.id)} name={(id) => kits.find((k) => k.id === id)?.name ?? id} blank={dT('byHand')} onChange={reset((v) => { setKitId(v); setKw(undefined); })} attr="kit" />}
          <In label={dT('size')} type="number" value={kwp || ''} onChange={reset((v) => setKw(num(v)))} attr="kwp" />
          <In label={soBT('contract')} type="number" value={price} onChange={reset((v) => setPrice(num(v)))} attr="price" />
        </div>
        <Chips label={dT('basis')} ids={BASES} name={basisName} value={basis} on={reset(setBasis)} />
        {kit && <KitParts kitId={kit.id} items={items} boms={boms} onTag={(id, so) => { if (attempt(notify, () => tagSolarItem(id, so))) { setKw(undefined); setTick((t) => t + 1); } }} />}
      </section>
      <section className={css.panel}>
        {!ok ? <p className={css.sub}>{got ? soQT('ask') : dT('typePrice')}</p> : (
          <>
            <div><p className={css.sub}>{dT('netCost')}</p><p className={own.big} style={{ margin: 0 }} data-so-net>{rupees(net)}</p></div>
            <dl className={own.sum} data-so-quote-figures>
              <SplitRows sp={ok} />
              <div><dt>{dT('subEst', { k: fmtKwp(cfa.kw) })}</dt><dd data-so-cfa>{rupees(cfa.amount)}</dd></div>
            </dl>
          </>
        )}
        {cfa.reason && kwp > 0 && <p className={css.sub}>{soQT(WHY[cfa.reason])}</p>}
        {made ? (
          <>
            <p className={css.picked} data-so-quote-made><CircleCheckBig size={18} aria-hidden="true" /> {dT('qSaved', { n: made.invoice_number })}</p>
            <div className={desk.choices}>
              <a className={controls.btnPrimary} href={whatsappLink(who?.phone, dT('qText', { k: fmtKwp(kwp), a: rupees(total), s: rupees(cfa.amount), c: rupees(net), n: made.invoice_number }))} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {dT('sendR')}</a>
              <button type="button" className={controls.btnOutline} onClick={() => navigate(`/invoice/${made.id}`)}>{dT('openDoc')}</button>
            </div>
          </>
        ) : job ? <button type="button" className={controls.btnPrimary} disabled={!ok || !(kwp > 0)} onClick={make} data-so-make-quote>{dT('makeQuote')}</button> : (
          <>
            <p className={css.sub}>{dT('needJob')}</p>
            <button type="button" className={controls.btnOutline} onClick={() => act({ k: 'form' })}><Plus size={16} aria-hidden="true" /> {soT('newJob')}</button>
          </>
        )}
      </section>
    </div>
  );
}

/** QA26 W4: the kit's BOM parts, each tickable as a panel with its Wp and DCR (saved on the stock item as `so`); open until one is ticked. */
function KitParts({ kitId, items, boms, onTag }: { kitId: string; items: readonly StockItem[]; boms: readonly Bom[]; onTag: (id: string, so: StockItem['so']) => void }) {
  const bom = boms.find((b) => b.item_id === kitId && b.is_default) ?? boms.find((b) => b.item_id === kitId);
  const parts = (bom?.components ?? []).flatMap((c) => { const it = items.find((i) => i.id === c.item_id); return it ? [{ c, it }] : []; });
  const [start] = useState(() => !parts.some(({ it }) => it.so?.role === 'module' && it.so.wp));
  if (!parts.length) return null;
  return (
    <details className={desk.fold} open={start} data-so-kit-parts><summary>{dT('kitParts')}</summary>
      <div className={desk.stack}>
        <p className={css.sub}>{soQT('tagLede')}</p>
        {parts.map(({ c, it }) => {
          const so = it.so, mod = so?.role === 'module';
          return (
            <div key={c.id} className={desk.form}>
              <label className={controls.check}><input type="checkbox" checked={mod} onChange={(e) => onTag(it.id, e.target.checked ? { role: 'module', wp: so?.wp, dcr: so?.dcr } : undefined)} data-so-part-module={it.id} /> {it.name} × {c.qty}</label>
              {mod && <In label={soQT('wp')} type="number" value={so?.wp} onChange={(v) => onTag(it.id, { ...so!, wp: num(v) })} attr={`wp-${it.id}`} />}
              {mod && <label className={controls.check}><input type="checkbox" checked={!!so?.dcr} onChange={(e) => onTag(it.id, { ...so!, dcr: e.target.checked || undefined })} /> {soQT('dcr')}</label>}
            </div>
          );
        })}
      </div>
    </details>
  );
}
