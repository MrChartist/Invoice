/**
 * R22-A3 quote calculator (`view=quote`): a job (or none), a system kit (kWp from its module components, editable), the
 * price typed including or excluding GST; shows the 70:30 shares and their GST (`soSplit`), the PM Surya Ghar subsidy
 * estimate with its reason when zero (`cfaFor`), and "Your net cost after subsidy". "Make quotation" saves a `QUOTATION`
 * with the two contract lines and the `so` snapshot (`so-issue-io.ts`). Estimates: verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { soQT } from '../../i18n/areas/solar-r22a-quote';
import { localDb } from '../../lib/localDb';
import { getTable } from '../../lib/storage';
import { todayInput } from '../../lib/utils';
import { cfaFor, kitKwp, type CfaReason } from '../../lib/solar/so-cfa';
import { isSplit, soSplit } from '../../lib/solar/so-split';
import { makeQuotation } from '../../lib/solar/so-issue-io';
import { loadSolarJobs, tagSolarItem } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { SO_SEGMENTS, specialFor } from '../../lib/solar/so-job';
import { kwp as fmtKwp, num, rupees } from '../../lib/solar/so-fmt';
import type { StockItem } from '../../lib/inventory';
import type { Bom } from '../../types/manufacturing';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import { In, Pick, type SoViewProps } from './so-ui';

const BASES = ['inclusive', 'exclusive'] as const;
const WHY: Record<CfaReason, 'rScheme' | 'rOff' | 'rDcr' | 'rSeg' | 'rDate' | 'rUsed'> = { scheme: 'rScheme', off_grid: 'rOff', non_dcr: 'rDcr', segment: 'rSeg', date: 'rDate', used: 'rUsed' };
const r2 = (n: number) => Math.round(n * 100) / 100;

export default function QuoteView({ notify }: SoViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const data = useMemo(() => {
    void tick;
    const items = getTable<StockItem>('stock_items');
    return { jobs: loadSolarJobs().filter((j) => j.status !== 'cancelled'), items, kits: items.filter((i) => i.kit), boms: getTable<Bom>('boms'), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])) };
  }, [tick]);
  const s = soDefaultsFor(localDb.settings.get().solar_kind);
  const date = todayInput();
  const [jobId, setJobId] = useState('');
  const [kitId, setKitId] = useState('');
  const [kw, setKw] = useState<number | undefined>();
  const [price, setPrice] = useState<number | undefined>();
  const [basis, setBasis] = useState<'inclusive' | 'exclusive'>(s.price_basis ?? 'inclusive');
  const [seg, setSeg] = useState<SolarJob['segment']>('home');
  const job = data.jobs.find((j) => j.id === jobId);
  const kitKw = kitId ? kitKwp(kitId, data.items, data.boms) : 0;
  const kwp = kw ?? (kitKw || job?.dc_kwp || 0);
  const split = price ? soSplit(price, basis, date) : null;
  const cfaJob = job ? { ...job, dc_kwp: kwp } : { scheme: 'pmsg' as const, segment: seg, grid: 'net' as const, dc_kwp: kwp, special_category: specialFor(localDb.settings.activeProfile()?.stateCode ?? '', date), households: undefined };
  const cfa = cfaFor(cfaJob, date);
  const ok = isSplit(split) ? split : null;
  const gstG = ok ? r2(ok.goods.value * ok.goods.rate / 100) : 0;
  const gstS = ok ? r2(ok.service.value * ok.service.rate / 100) : 0;
  const withTax = ok ? r2(ok.gross + gstG + gstS) : 0;
  const net = r2(withTax - cfa.amount);
  const kit = data.kits.find((k) => k.id === kitId);
  const make = () => {
    if (!job) return notify(soQT('needJob'), 'error');
    if (!ok) return;
    const rec = makeQuotation({ job, split: ok, basis, kit: kit && { name: kit.name, hsn: kit.hsn }, kwp, cfa: cfa.amount, net, date });
    notify(soQT('made', { n: rec.invoice_number }), 'success');
  };
  return (
    <div className={desk.stack} data-so-quote>
      <div className={desk.form}>
        <Pick label={soQT('jobOpt')} value={jobId} ids={data.jobs.map((j) => j.id)} name={(id) => { const j = data.jobs.find((x) => x.id === id)!; return `${data.names.get(j.client_id) ?? ''} · ${j.consumer_no}`; }} blank={soQT('noJob')} onChange={(v) => { setJobId(v); setKw(undefined); }} attr="job" />
        {!job && <Pick label={soT('segment')} value={seg} ids={SO_SEGMENTS} name={(x) => soList('segments', SO_SEGMENTS, x)} onChange={(v) => setSeg(v as SolarJob['segment'])} />}
        <Pick label={soQT('kit')} value={kitId} ids={data.kits.map((k) => k.id)} name={(id) => data.kits.find((k) => k.id === id)?.name ?? id} blank={soQT('noKit')} onChange={(v) => { setKitId(v); setKw(undefined); }} attr="kit" />
        <In label={soT('dcKwp')} type="number" value={kwp || ''} onChange={(v) => setKw(num(v))} attr="kwp" />
        <In label={soQT('price')} type="number" value={price} onChange={(v) => setPrice(num(v))} attr="price" />
        <Pick label={soQT('basis')} value={basis} ids={BASES} name={(x) => soQT('basisList').split(',')[BASES.indexOf(x as 'inclusive')]} onChange={(v) => setBasis(v as 'inclusive')} />
      </div>
      {kit && <KitParts kitId={kit.id} items={data.items} boms={data.boms} onTag={(id, so) => { tagSolarItem(id, so); setKw(undefined); setTick((t) => t + 1); }} />}
      {split && !ok && <p className={controls.hint}>{soQT('ask')}</p>}
      {ok && (
        <div className={surface.tableWrap}>
          <table className={surface.table} data-so-quote-figures>
            <tbody>
              <tr><td>{soQT('gross')}</td><td>{rupees(ok.gross)}</td></tr>
              <tr><td>{soQT('goods', { p: ok.goods_pct, r: ok.goods.rate })}</td><td>{rupees(ok.goods.value)} + {rupees(gstG)}</td></tr>
              <tr><td>{soQT('service', { p: 100 - ok.goods_pct, r: ok.service.rate })}</td><td>{rupees(ok.service.value)} + {rupees(gstS)}</td></tr>
              <tr><td><strong>{soQT('withTax')}</strong></td><td><strong>{rupees(withTax)}</strong></td></tr>
              <tr><td>{soQT('cfa')} ({fmtKwp(cfa.kw)})</td><td data-so-cfa>{rupees(cfa.amount)}</td></tr>
              <tr><td><strong>{soQT('net')}</strong></td><td data-so-net><strong>{rupees(net)}</strong></td></tr>
            </tbody>
          </table>
        </div>
      )}
      {cfa.reason && kwp > 0 && <p className={controls.hint}>{soQT(WHY[cfa.reason])}</p>}
      <button type="button" className={controls.btnPrimary} disabled={!ok} onClick={make} data-so-make-quote>{soQT('make')}</button>
    </div>
  );
}

/** QA26 W4: the kit's BOM parts, each tickable as a panel with its Wp and DCR (saved on the stock item as `so`). */
function KitParts({ kitId, items, boms, onTag }: { kitId: string; items: readonly StockItem[]; boms: readonly Bom[]; onTag: (id: string, so: StockItem['so']) => void }) {
  const bom = boms.find((b) => b.item_id === kitId && b.is_default) ?? boms.find((b) => b.item_id === kitId);
  const parts = (bom?.components ?? []).map((c) => ({ c, it: items.find((i) => i.id === c.item_id) })).filter((x) => x.it);
  if (!parts.length) return null;
  return (
    <div className={desk.stack} data-so-kit-parts>
      <p className={controls.hint}>{soQT('tagLede')}</p>
      {parts.map(({ c, it }) => {
        const so = it!.so;
        const mod = so?.role === 'module';
        return (
          <div key={c.id} className={desk.form}>
            <label className={controls.check}><input type="checkbox" checked={mod} onChange={(e) => onTag(it!.id, e.target.checked ? { role: 'module', wp: so?.wp, dcr: so?.dcr } : undefined)} data-so-part-module={it!.id} /> {soQT('isModule')}: {it!.name} × {c.qty}</label>
            {mod && <In label={soQT('wp')} type="number" value={so?.wp} onChange={(v) => onTag(it!.id, { ...so!, wp: num(v) })} attr={`wp-${it!.id}`} />}
            {mod && <label className={controls.check}><input type="checkbox" checked={!!so?.dcr} onChange={(e) => onTag(it!.id, { ...so!, dcr: e.target.checked || undefined })} /> {soQT('dcr')}</label>}
          </div>
        );
      })}
    </div>
  );
}
