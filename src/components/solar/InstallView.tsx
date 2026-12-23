/**
 * R22-C1 / C2 installation record (`view=install`): per job the panel and inverter serials (typed, scanned or imported
 * from a CSV / text file; the panel count is the job's, a serial typed twice is refused, serials the stock engine does not
 * know are listed), DCR certificates per lot, the ALMM List-II hint, the checklist and the OEM warranty years; the
 * handover pack prints from the saved record (English + Hindi labels). Photos go on the job bill's attachments. Verify
 * with your CA (SO13, SO14, SO35).
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { soCList, soCT } from '../../i18n/areas/solar-r22c';
import { localDb } from '../../lib/localDb';
import { getTable } from '../../lib/storage';
import { escHtml } from '../../lib/html-esc';
import { PRINT_FONT, PRINT_FONT_FACE } from '../../lib/print-fonts';
import { printHtmlDocument } from '../../lib/voucher-print';
import { downloadText } from '../../lib/download';
import { amcDb } from '../../lib/amc';
import { formatDate } from '../../lib/utils';
import { installCheck, cleanInstall, type InstItem } from '../../lib/solar/so-install';
import { handoverModel } from '../../lib/solar/so-handover';
import { cmcOfJob } from '../../lib/solar/so-cmc';
import { serialKnown } from '../../lib/solar/so-stock-io';
import { loadSolarJobs, saveInstall } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { SO_CHECKS } from '../../lib/solar/so-shared';
import { kwp, num, rupees } from '../../lib/solar/so-fmt';
import type { SoInstall, SolarJob, SoRole } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import { Button } from '../ui/Button';
import { Field, In, Pick, NoJobs, type SoViewProps } from './so-ui';

type Item = InstItem & { warranty_months?: number };
const ROLES = ['module', 'inverter'] as const satisfies readonly SoRole[];
const WARR = ['module', 'perf', 'inverter'] as const;
const lines = (t: string) => t.split(/\r?\n/).map((l) => l.split(/[,;\t]/)[0].trim()).filter(Boolean);

interface Draft { date: string; item: Record<string, string>; text: Record<string, string>; lots: { item_id: string; cert_no: string; qty: number }[]; checks: Record<string, boolean>; warranty: SoInstall['warranty'] }
const draftOf = (j: SolarJob): Draft => {
  const i = j.install ?? {};
  const of = (r: string) => (i.serials ?? []).filter((s) => s.role === r);
  return { date: i.date ?? j.stages.installed ?? '', item: Object.fromEntries(ROLES.map((r) => [r, of(r)[0]?.item_id ?? ''])), text: Object.fromEntries(ROLES.map((r) => [r, of(r).map((s) => s.serial).join('\n')])), lots: i.dcr_lots ?? [], checks: i.checks ?? {}, warranty: i.warranty ?? {} };
};
const installOf = (d: Draft): SoInstall => ({
  date: d.date || undefined, dcr_lots: d.lots, checks: d.checks, warranty: d.warranty,
  serials: ROLES.flatMap((role) => (d.item[role] ? lines(d.text[role]).map((serial) => ({ item_id: d.item[role], serial, role })) : [])),
});

async function printPack(j: SolarJob, items: readonly Item[]) {
  await Promise.all([soT.load(), soCT.load()]).catch(() => undefined);
  const L = (t: typeof soT | typeof soCT, k: string) => { const en = (t.en as Record<string, string>)[k]; const hi = (t.hi as Record<string, string>)[k]; return escHtml(hi && hi !== en ? `${en} / ${hi}` : en); };
  const c = cmcOfJob(j.id, amcDb.all());
  const years = soDefaultsFor(localDb.settings.get().solar_kind).cmc_years;
  const m = handoverModel(j, items, c, years);
  const client = localDb.clients.getAll().find((x) => x.id === j.client_id);
  const me = localDb.settings.activeProfile();
  const tr = (cells: (string | number | undefined)[]) => `<tr>${cells.map((x) => `<td>${escHtml(x ?? '-')}</td>`).join('')}</tr>`;
  const kv: [string, string | undefined][] = [
    [L(soT, 'client'), [client?.name, client?.phone].filter(Boolean).join(', ')], [L(soT, 'address'), `${j.site.address} (${j.site.state_code})`],
    [L(soT, 'discom'), `${j.discom}, ${j.consumer_no}${j.portal_app_no ? `, ${j.portal_app_no}` : ''}`], [L(soT, 'dcKwp'), `${kwp(j.dc_kwp)}${j.modules ? ` (${j.modules.count} × ${j.modules.wp} Wp)` : ''}${j.inverter_kw ? `, ${j.inverter_kw} kW` : ''}`],
    [L(soCT, 'on'), j.stages.commissioned && formatDate(j.stages.commissioned)], [L(soT, 'netMeter'), m.netMeter && formatDate(m.netMeter)],
    [L(soT, 'subsidy'), `${rupees(m.cfa.expected)}${m.cfa.credited ? `; ${rupees(m.cfa.credited)} ${m.cfa.on ? formatDate(m.cfa.on) : ''}` : ''}`],
    [L(soCT, 'installer'), [me?.companyName, me?.companyPhone, me?.companyEmail].filter(Boolean).join(', ')],
  ];
  const warr = soCT.en.warr.split(',').map((en, i) => `${en}${soCT.hi.warr !== soCT.en.warr ? ` / ${soCT.hi.warr.split(',')[i]}` : ''}`);
  const terms = m.cmc ? `<p><strong>${L(soT, 'cmc')}</strong>: ${escHtml(soCT.en.terms.replace('{y}', String(m.cmc.years)).replace('{s}', formatDate(m.cmc.start)).replace('{e}', formatDate(m.cmc.end)))}</p>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${L(soCT, 'pack')}</title><style>${PRINT_FONT_FACE}@page{size:A4;margin:14mm}body{font-family:${PRINT_FONT};font-size:12px}table{border-collapse:collapse;width:100%;margin:6px 0}td,th{border:1px solid;padding:3px 6px;text-align:left;vertical-align:top}</style></head><body>
<h2>${L(soCT, 'pack')}: ${L(soT, 'plant')}</h2><table>${kv.map(([k, v]) => `<tr><th>${k}</th><td>${escHtml(v || '-')}</td></tr>`).join('')}</table>
<h3>${L(soCT, 'serials')}</h3><table>${m.serials.map((g) => tr([g.item, g.list.join(', ')])).join('') || tr(['-'])}</table>
<h3>${L(soCT, 'lots')}</h3><table>${m.lots.map((l) => tr([l.item, l.cert, l.qty])).join('') || tr(['-'])}</table>
<table>${warr.map((w, i) => `<tr><th>${escHtml(w)}</th><td>${escHtml(m.warranty[i] ?? '-')}</td></tr>`).join('')}</table>${terms}<p>${L(soT, 'wp')}</p></body></html>`;
  printHtmlDocument(html, (h) => downloadText(`handover-${j.consumer_no}.html`, h, 'text/html'));
}

export default function InstallView({ notify, onNewJob }: SoViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const [id, setId] = useState('');
  const data = useMemo(() => {
    void tick;
    return { jobs: loadSolarJobs().filter((j) => j.status !== 'cancelled'), items: getTable<Item>('stock_items'), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])), known: serialKnown() };
  }, [tick]);
  const job = data.jobs.find((j) => j.id === id);
  const [d, setD] = useState<Draft | null>(null);
  const pick = (v: string) => { setId(v); const j = data.jobs.find((x) => x.id === v); setD(j ? draftOf(j) : null); };
  const set = (p: Partial<Draft>) => setD((x) => (x ? { ...x, ...p } : x));
  const check = useMemo(() => (job && d ? installCheck(job, cleanInstall(installOf(d)), data.items, data.known) : null), [job, d, data]);
  const save = () => {
    if (!job || !d) return;
    try {
      const r = saveInstall(job, installOf(d), data.items, data.known);
      notify([soCT('saved'), ...r.hints].join(' '), r.hints.length ? 'info' : 'success');
      setTick((t) => t + 1);
    } catch (e) { notify(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const imp = async (role: string, f?: File) => { if (f && d) set({ text: { ...d.text, [role]: [d.text[role], ...lines(await f.text())].filter(Boolean).join('\n') } }); };
  const itemIds = data.items.map((i) => i.id);
  if (!data.jobs.length) return <NoJobs onNew={onNewJob} />;
  return (
    <div className={desk.stack} data-so-install>
      <div className={desk.form}>
        <Pick label={soT('job')} value={id} ids={data.jobs.map((j) => j.id)} name={(x) => { const j = data.jobs.find((y) => y.id === x)!; return `${data.names.get(j.client_id) ?? ''} · ${j.consumer_no} · ${kwp(j.dc_kwp)}`; }} blank={soCT('pick')} onChange={pick} attr="install-job" />
        {job && d && <In label={soCT('instOn')} type="date" value={d.date} onChange={(v) => set({ date: v })} />}
      </div>
      {job && d && (
        <section className={`${surface.panel} ${desk.stack}`}>
          {ROLES.map((role) => (
            <div key={role} className={desk.form}>
              <Pick label={`${soT(role)}: ${soCT('item')}`} value={d.item[role]} ids={itemIds} name={(x) => data.items.find((i) => i.id === x)?.name ?? x} blank="" onChange={(v) => set({ item: { ...d.item, [role]: v } })} attr={`${role}-item`} />
              <Field label={`${soT(role)}: ${soCT('serials')}`}><textarea className={controls.input} rows={4} value={d.text[role]} onChange={(e) => set({ text: { ...d.text, [role]: e.target.value } })} data-so-field={`${role}-serials`} /></Field>
              <Field label={soCT('imp')}><input type="file" accept=".csv,.txt,text/plain,text/csv" onChange={(e) => void imp(role, e.target.files?.[0])} /></Field>
            </div>
          ))}
          <strong>{soCT('lots')}</strong>
          {d.lots.map((l, i) => (
            <div key={i} className={desk.form}>
              <Pick label={soCT('item')} value={l.item_id} ids={itemIds} name={(x) => data.items.find((it) => it.id === x)?.name ?? x} blank="" onChange={(v) => set({ lots: d.lots.map((y, k) => (k === i ? { ...y, item_id: v } : y)) })} />
              <In label={soCT('cert')} value={l.cert_no} onChange={(v) => set({ lots: d.lots.map((y, k) => (k === i ? { ...y, cert_no: v } : y)) })} />
              <In label={soCT('qty')} type="number" value={l.qty || ''} onChange={(v) => set({ lots: d.lots.map((y, k) => (k === i ? { ...y, qty: num(v) ?? 0 } : y)) })} />
            </div>
          ))}
          <div className={desk.actions}><Button size="sm" onClick={() => set({ lots: [...d.lots, { item_id: d.item.module, cert_no: '', qty: 0 }] })} data-so-lot-add>{soCT('add')}</Button></div>
          <div className={desk.checks}>
            {SO_CHECKS.map((k) => <label key={k} className={controls.check}><input type="checkbox" checked={!!d.checks[k]} onChange={(e) => set({ checks: { ...d.checks, [k]: e.target.checked } })} /> {soCList('checks', SO_CHECKS, k)}</label>)}
          </div>
          <div className={desk.form}>
            {WARR.map((k) => <In key={k} label={soCList('warr', WARR, k)} type="number" value={d.warranty?.[k]} onChange={(v) => set({ warranty: { ...d.warranty, [k]: num(v) } })} />)}
          </div>
          {check && [...check.errors, ...check.hints].map((h) => <p key={h} className={controls.hint} data-so-install-hint>{h}</p>)}
          <div className={desk.actions}>
            <Button variant="primary" disabled={!!check?.errors.length} onClick={save} data-so-install-save>{soT('save')}</Button>
            <Button disabled={!job.install} onClick={() => void printPack(job, data.items)} data-so-handover>{soCT('pack')}</Button>
          </div>
        </section>
      )}
    </div>
  );
}
