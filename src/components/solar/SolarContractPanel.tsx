/**
 * R22-A4 the editor's "Solar contract (supply with installation)" panel. Lazy; mounted by DocumentMetaCard only with the
 * `solar` pack on or a document that carries `so`. Picks the kit (and the job), takes the contract amount (the bill's
 * contract lines by default) and builds the two lines by `soSplit` at the document date; lines marked "Separate supply"
 * (with a reason) and pure-agent lines stay outside (SO3). Unticking "Supplied with installation" drops the split: each
 * line then takes its own slab (SO6 hint). Working papers: verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { pick } from '../../store/pick';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { soQT } from '../../i18n/areas/solar-r22a-quote';
import { localDb } from '../../lib/localDb';
import { generateId, getTable } from '../../lib/storage';
import { formatDate } from '../../lib/utils';
import { kitKwp } from '../../lib/solar/so-cfa';
import { applyContract, contractGross, isSplit, soSplit, splitSnap } from '../../lib/solar/so-split';
import { loadSolarJobs } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { num, row, rupees } from '../../lib/solar/so-fmt';
import type { StockItem } from '../../lib/inventory';
import type { Bom } from '../../types/manufacturing';
import type { SoLine } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import { In, Pick } from './so-ui';

const BASES = ['inclusive', 'exclusive'] as const;

export default function SolarContractPanel() {
  useT();
  const st = useInvoiceStore(useShallow((x) => pick(x, ['items', 'issue_date', 'so', 'patch'])));
  const data = useMemo(() => {
    const items = getTable<StockItem>('stock_items');
    return { items, kits: items.filter((i) => i.kit), boms: getTable<Bom>('boms'), jobs: loadSolarJobs().filter((j) => j.status !== 'cancelled'), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])) };
  }, []);
  const s = soDefaultsFor(localDb.settings.get().solar_kind);
  const so = st.so ?? {};
  const lines: Record<string, SoLine> = so.lines ?? {};
  const g = contractGross(st.items, lines);
  const [kitId, setKitId] = useState('');
  const [amount, setAmount] = useState<number | undefined>();
  const [basis, setBasis] = useState<'inclusive' | 'exclusive'>(so.split?.basis ?? 'exclusive');
  const [msg, setMsg] = useState('');
  const setSo = (next: typeof so) => st.patch({ so: Object.keys(next).length ? next : undefined });
  const setLine = (id: string, p: SoLine | undefined) => {
    const next = { ...lines };
    if (p) next[id] = p; else delete next[id];
    setSo({ ...so, lines: next });
  };
  const apply = () => {
    const sp = soSplit(amount ?? g.gross, amount === undefined ? 'exclusive' : basis, st.issue_date);
    if (!isSplit(sp)) return setMsg(soQT('ask'));
    const kit = data.kits.find((k) => k.id === kitId);
    const kwp = kitId ? kitKwp(kitId, data.items, data.boms) : so.split?.kwp;
    const done = applyContract(st.items, lines, sp, { kitName: kit?.name ?? '', kitHsn: kit?.hsn || s.goods_hsn || '8541', sac: s.svc_sac || '9954', contract: so.job_id ?? 'contract', kwp, newId: generateId });
    st.patch({ items: done.items, price_includes_tax: done.price_includes_tax, so: { ...so, split: splitSnap(sp, amount === undefined ? 'exclusive' : basis, kwp || undefined), lines: done.lines } });
    setAmount(undefined);
    setMsg(soQT('applied', { g: rupees(sp.goods.value), s: rupees(sp.service.value) }));
  };
  const off = () => setSo({ ...so, split: undefined, lines: undefined });
  const outsideRows = st.items.filter((it) => lines[it.id]?.part !== 'goods' && lines[it.id]?.part !== 'service' && it.name?.trim());
  return (
    <details className={surface.card} data-solar-contract open={!!so.split || undefined}>
      <summary className={controls.label}>{soQT('panel')}</summary>
      <p className={controls.hint}>{soQT('lede')}</p>
      <label className={controls.check}>
        <input type="checkbox" checked={!!so.split} onChange={(e) => (e.target.checked ? apply() : off())} data-so-with-install /> {soQT('withInstall')}
      </label>
      {!so.split && <p className={controls.hint}>{soQT('standalone')}</p>}
      {so.split && <p className={controls.hint}>{soQT('current', { g: rupees(so.split.gross), d: formatDate(so.split.rule_from) })}</p>}
      <div style={row}>
        <Pick label={soT('job')} value={so.job_id ?? ''} ids={data.jobs.map((j) => j.id)} name={(id) => { const j = data.jobs.find((x) => x.id === id)!; return `${data.names.get(j.client_id) ?? ''} · ${j.consumer_no}`; }} blank={soQT('noJob')} onChange={(v) => setSo({ ...so, job_id: v || undefined })} attr="job" />
        <Pick label={soQT('kit')} value={kitId} ids={data.kits.map((k) => k.id)} name={(id) => data.kits.find((k) => k.id === id)?.name ?? id} blank={soQT('noKit')} onChange={setKitId} attr="kit" />
        <In label={soQT('amount')} type="number" value={amount ?? g.gross} onChange={(v) => setAmount(num(v))} attr="amount" />
        <Pick label={soQT('basis')} value={basis} ids={BASES} name={(x) => soQT('basisList').split(',')[BASES.indexOf(x as 'inclusive')]} onChange={(v) => setBasis(v as 'inclusive')} />
        <button type="button" className={controls.btnOutline} onClick={apply} data-so-apply>{soQT('apply')}</button>
      </div>
      {outsideRows.length > 0 && (
        <div data-so-outside>
          {outsideRows.map((it) => {
            const l = lines[it.id];
            return (
              <div key={it.id} style={row}>
                <label className={controls.check}><input type="checkbox" checked={l?.part === 'outside'} onChange={(e) => setLine(it.id, e.target.checked ? { part: 'outside', contract: so.job_id ?? 'contract', reason: l?.reason } : undefined)} /> {soQT('separate')}: {it.name}</label>
                {l?.part === 'outside' && <In label={soQT('reason')} value={l.reason ?? ''} onChange={(v) => setLine(it.id, { ...l, reason: v })} />}
              </div>
            );
          })}
          <p className={controls.hint}>{soQT('joins', { n: g.join.length })}</p>
        </div>
      )}
      {msg && <p className={controls.hint} role="status">{msg}</p>}
    </details>
  );
}
