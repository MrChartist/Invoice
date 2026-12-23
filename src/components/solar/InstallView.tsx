/**
 * R22-C1 / C2 installation records (`view=install`): the jobs with material at site or installed, those still to record
 * first; a job opens (`&job=`) on its record: the panel and inverter serials (typed, scanned or from a file; the panel
 * count is the job's, a serial typed twice is refused), DCR certificates, the checklist and the OEM warranty years. What
 * is missing shows beside Save and never blocks. The handover pack prints from the saved record. Photos go on the job
 * bill's attachments. Verify with your CA (SO13, SO14, SO35).
 */
import { useMemo, useRef, useState } from 'react';
import { ChevronLeft, FileUp, Plus, Printer, X } from 'lucide-react';
import { soT } from '../../i18n/areas/solar-r22a';
import { soCList, soCT } from '../../i18n/areas/solar-r22c';
import { dT } from '../../i18n/areas/solar-desk';
import { getTable } from '../../lib/storage';
import { installCheck, cleanInstall, serialsOf, type InstItem } from '../../lib/solar/so-install';
import { serialKnown } from '../../lib/solar/so-stock-io';
import { saveInstall } from '../../lib/solar/so-save';
import { isInstalled } from '../../lib/solar/so-job';
import { SO_CHECKS } from '../../lib/solar/so-shared';
import { kwp, num } from '../../lib/solar/so-fmt';
import type { SoInstall, SolarJob, SoRole } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { printPack } from './handover-print';
import { attempt } from './so-desk-ui';
import { Field, In, Pick, type SoViewProps } from './so-ui';

const ROLES = ['module', 'inverter'] as const satisfies readonly SoRole[];
const WARR = [['module', 'wPanel'], ['perf', 'wPerf'], ['inverter', 'wInv']] as const;
const lines = (t: string) => t.split(/\r?\n/).map((l) => l.split(/[,;\t]/)[0].trim()).filter(Boolean);

interface Draft { date: string; item: Record<string, string>; text: Record<string, string>; lots: { item_id: string; cert_no: string; qty: number }[]; checks: Record<string, boolean>; warranty: SoInstall['warranty'] }
const draftOf = (j: SolarJob, items: readonly InstItem[]): Draft => {
  const i = j.install ?? {};
  const of = (r: string) => (i.serials ?? []).filter((s) => s.role === r);
  const only = (r: string) => { const l = items.filter((x) => x.so?.role === r); return l.length === 1 ? l[0].id : ''; };
  return { date: i.date ?? j.stages.installed ?? '', item: Object.fromEntries(ROLES.map((r) => [r, of(r)[0]?.item_id ?? only(r)])), text: Object.fromEntries(ROLES.map((r) => [r, of(r).map((s) => s.serial).join('\n')])), lots: i.dcr_lots ?? [], checks: i.checks ?? {}, warranty: i.warranty ?? {} };
};
const installOf = (d: Draft): SoInstall => ({
  date: d.date || undefined, dcr_lots: d.lots, checks: d.checks, warranty: d.warranty,
  serials: ROLES.flatMap((role) => (d.item[role] ? lines(d.text[role]).map((serial) => ({ item_id: d.item[role], serial, role })) : [])),
});

export default function InstallView(p: SoViewProps) {
  const { jobs, clients, jobId, go } = p;
  const [tab, setTab] = useState<'all' | 'toRecord' | 'recorded'>('all');
  const job = jobs.find((j) => j.id === jobId);
  if (job) return <Record key={job.id} {...p} job={job} />;
  const rows = jobs.filter((j) => j.status !== 'cancelled' && (j.install || j.stages.material || isInstalled(j))).map((j) => {
    const n = serialsOf(j.install, 'module').length, c = j.modules?.count ?? n, k = SO_CHECKS.filter((x) => j.install?.checks?.[x]).length;
    return { j, n, c, k, kind: j.install && n >= c && k === SO_CHECKS.length ? 'recorded' : 'toRecord' };
  }).sort((a, b) => b.kind.localeCompare(a.kind) || (a.j.stages.installed ?? '9').localeCompare(b.j.stages.installed ?? '9'));
  const shown = rows.filter((r) => tab === 'all' || r.kind === tab);
  return (
    <div className={css.desk} data-so-install>
      <div className={own.chips} role="group" aria-label={dT('filter')}>{(['all', 'toRecord', 'recorded'] as const).map((t) => <button key={t} type="button" className="chip" aria-pressed={t === tab} onClick={() => setTab(t)}>{t === 'all' ? soT('all') : dT(t)} {rows.filter((r) => t === 'all' || r.kind === t).length}</button>)}</div>
      {!shown.length ? <p className={css.none}>{dT('noneIn')}</p> : (
        <ul className={css.sheet}>
          {shown.slice(0, 300).map(({ j, n, c, k, kind }) => {
            const name = clients.get(j.client_id)?.name ?? j.consumer_no;
            return (
              <li key={j.id} className={css.row} data-so-install-job={j.id}>
                <button type="button" className={css.open} onClick={() => go('install', j.id)}>
                  <Avatar name={name} size={32} />
                  <span className={css.who}><strong>{name}</strong><span>{kwp(j.dc_kwp)} · {j.site.address}</span><span>{j.install ? `${dT('serialsOf', { n, c })} · ${dT('checksOf', { n: k, c: SO_CHECKS.length })}` : dT('noRec')}</span></span>
                  <span className={css.meta}><strong className={kind === 'recorded' ? css.free : undefined}>{dT(kind as 'recorded')}</strong></span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Record({ job, clients, notify, refresh, go }: SoViewProps & { job: SolarJob }) {
  const { items, known } = useMemo(() => ({ items: getTable<InstItem & { warranty_months?: number }>('stock_items'), known: serialKnown() }), []);
  const [d, setD] = useState<Draft>(() => draftOf(job, items));
  const set = (x: Partial<Draft>) => setD((o) => ({ ...o, ...x }));
  const lot = (i: number, x: Partial<Draft['lots'][number]>) => set({ lots: d.lots.map((y, k) => (k === i ? { ...y, ...x } : y)) });
  const check = useMemo(() => installCheck(job, cleanInstall(installOf(d)), items, known), [job, d, items, known]);
  const add = async (role: string, f?: File) => { if (!f) return; const t = lines(await f.text()); setD((o) => ({ ...o, text: { ...o.text, [role]: [o.text[role], ...t].filter(Boolean).join('\n') } })); };
  const ids = (role: string) => [...items].sort((a, b) => Number(b.so?.role === role) - Number(a.so?.role === role)).map((i) => i.id);
  const nameOf = (id: string) => items.find((i) => i.id === id)?.name ?? id;
  const file = useRef<HTMLInputElement>(null), to = useRef('');
  const save = () => { if (attempt(notify, () => { saveInstall(job, installOf(d), items, known); return soCT('saved'); })) refresh(); };
  const count = job.modules?.count;
  return (
    <section className={css.desk} data-so-install>
      <div className={`${css.tools} ${css.wrap}`}>
        <span className={css.lead}><button type="button" className="btn ghost icon" aria-label={dT('back')} onClick={() => go('install')}><ChevronLeft size={18} aria-hidden="true" /></button><span className={css.who}><strong>{clients.get(job.client_id)?.name ?? job.consumer_no}</strong><span>{kwp(job.dc_kwp)} · {job.site.address}</span></span></span>
        <button type="button" className={controls.btnOutline} disabled={!job.install} onClick={() => void printPack(job, items)} data-so-handover><Printer size={16} aria-hidden="true" /> {dT('printPack')}</button>
      </div>
      <input ref={file} type="file" accept=".csv,.txt,text/plain,text/csv" hidden aria-label={dT('importF')} onChange={(e) => { void add(to.current, e.target.files?.[0]); e.target.value = ''; }} />
      {!items.length && <p className={css.picked}>{dT('noItems')}</p>}
      <div className={css.pair}>
        {ROLES.map((role) => (
          <section key={role} className={css.panel}>
            <h2>{dT(role === 'module' ? 'wPanel' : 'wInv')} <span className={css.count}>{lines(d.text[role]).length}{role === 'module' && count ? ` / ${count}` : ''}</span></h2>
            <Pick label={soCT('item')} value={d.item[role]} ids={ids(role)} name={nameOf} blank="" onChange={(v) => set({ item: { ...d.item, [role]: v } })} attr={`${role}-item`} />
            <Field label={dT('serialHint')}><textarea className={controls.input} rows={role === 'module' ? 6 : 2} value={d.text[role]} onChange={(e) => set({ text: { ...d.text, [role]: e.target.value } })} data-so-field={`${role}-serials`} /></Field>
            <button type="button" className={controls.btnOutline} aria-label={`${dT('importF')}: ${soT(role)}`} onClick={() => { to.current = role; file.current?.click(); }}><FileUp size={16} aria-hidden="true" /> {dT('importF')}</button>
          </section>
        ))}
        <section className={css.panel}>
          <h2>{dT('checklist')} <span className={css.count}>{SO_CHECKS.filter((k) => d.checks[k]).length} / {SO_CHECKS.length}</span></h2>
          {SO_CHECKS.map((k) => <label key={k} className={controls.check}><input type="checkbox" checked={!!d.checks[k]} onChange={(e) => set({ checks: { ...d.checks, [k]: e.target.checked } })} /> {soCList('checks', SO_CHECKS, k)}</label>)}
          <In label={soCT('instOn')} type="date" value={d.date} onChange={(v) => set({ date: v })} />
        </section>
        <section className={css.panel}>
          <h2>{soCT('lots')}</h2>
          {d.lots.map((l, i) => (
            <div key={i} className={css.addRow}>
              <Pick label={soCT('item')} value={l.item_id} ids={ids('module')} name={nameOf} blank="" onChange={(v) => lot(i, { item_id: v })} />
              <In label={soCT('cert')} value={l.cert_no} onChange={(v) => lot(i, { cert_no: v })} />
              <In label={soCT('qty')} type="number" value={l.qty || ''} onChange={(v) => lot(i, { qty: num(v) ?? 0 })} />
              <button type="button" className="btn ghost sm icon" aria-label={`${dT('removeLot')} ${i + 1}`} onClick={() => set({ lots: d.lots.filter((_, k) => k !== i) })}><X size={18} aria-hidden="true" /></button>
            </div>
          ))}
          <button type="button" className={controls.btnOutline} onClick={() => set({ lots: [...d.lots, { item_id: d.item.module, cert_no: '', qty: d.lots.length ? 0 : count ?? 0 }] })} data-so-lot-add><Plus size={16} aria-hidden="true" /> {dT('addLot')}</button>
          <h2>{dT('warranty')}</h2>
          <div className={own.three}>{WARR.map(([k, l]) => <In key={k} label={dT(l)} type="number" value={d.warranty?.[k]} onChange={(v) => set({ warranty: { ...d.warranty, [k]: num(v) } })} />)}</div>
        </section>
      </div>
      <div className={own.foot}>
        <ul className={`${own.plain} ${own.grow}`}>{check.errors.map((h) => <li key={h} className={css.alert} data-so-install-hint>{h}</li>)}{check.hints.map((h) => <li key={h} data-so-install-hint>{h}</li>)}</ul>
        <button type="button" className={controls.btnPrimary} disabled={!!check.errors.length} onClick={save} data-so-install-save>{soT('save')}</button>
      </div>
    </section>
  );
}
