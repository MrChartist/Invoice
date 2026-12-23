/**
 * R22-B1 / B3 money view (`view=money`): ₹ by stage (booked, installed not billed, billed not paid, waiting for subsidy,
 * inspection / net meter pending), CSV, and per job the billed / received / due (derived), what the milestone plan makes
 * due now, "Receive advance" (GST on the service share only, SO8) and "Bill job" (one write; the job's advances are
 * adjusted). B cut 1 (bell notices) and cut 2 (DISCOM fee lines) taken. Verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { soQT } from '../../i18n/areas/solar-r22a-quote';
import { localDb } from '../../lib/localDb';
import { toCsv } from '../../lib/csv';
import { downloadText } from '../../lib/download';
import { todayInput } from '../../lib/utils';
import { jobMoney } from '../../lib/solar/so-job';
import { milestonesDue, moneyBuckets, MONEY_BUCKETS, soAdvanceTax } from '../../lib/solar/so-bill';
import { isSplit, soSplit } from '../../lib/solar/so-split';
import { billJob, receiveJobAdvance } from '../../lib/solar/so-issue-io';
import { loadAdvances } from '../../lib/advances';
import { loadSolarJobs } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { kwp, num, rupees } from '../../lib/solar/so-fmt';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import { In, Pick, NoJobs, type SoViewProps } from './so-ui';

const BASES = ['inclusive', 'exclusive'] as const;
const sm = (c: string) => `${c} ${controls.btnSm}`;

export default function MoneyView({ notify, onNewJob }: SoViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState('');
  const [amt, setAmt] = useState<number | undefined>();
  const [adv, setAdv] = useState<number | undefined>();
  const s = soDefaultsFor(localDb.settings.get().solar_kind);
  const [basis, setBasis] = useState<'inclusive' | 'exclusive'>(s.price_basis ?? 'inclusive');
  const today = todayInput();
  const data = useMemo(() => {
    void tick;
    const adv = new Map<string, number>();
    for (const a of loadAdvances()) if (a.so?.job_id) adv.set(a.so.job_id, Math.round(((adv.get(a.so.job_id) ?? 0) + a.amount) * 100) / 100);
    return { adv, jobs: loadSolarJobs().filter((j) => j.status !== 'cancelled'), money: jobMoney(localDb.invoices.getAll()), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])) };
  }, [tick]);
  const b = moneyBuckets(data.jobs, data.money, !!s.collect_after_subsidy, today, s.stuck_days.inspection ?? 30);
  const labels = soBT('buckets').split(',');
  const csv = () => downloadText(`solar-jobs-${today}.csv`, toCsv([[soT('client'), soT('consumerNo'), soT('kwp'), soT('billed'), soT('paid'), soT('due'), soT('cfaExp')], ...data.jobs.map((j) => { const m = data.money.get(j.id); return [data.names.get(j.client_id) ?? '', j.consumer_no, j.dc_kwp, m?.billed ?? 0, m?.paid ?? 0, m?.due ?? 0, j.cfa.expected]; })]), 'text/csv');
  const run = (f: () => string) => { try { notify(f(), 'success'); setTick((t) => t + 1); setAmt(undefined); setAdv(undefined); } catch (e) { notify(e instanceof Error ? e.message : String(e), 'error'); } };
  const bill = (id: string) => run(() => {
    const j = data.jobs.find((x) => x.id === id)!;
    const sp = soSplit(amt ?? 0, basis, today);
    if (!amt || !isSplit(sp)) throw new Error(soQT('ask'));
    const r = billJob({ job: j, split: sp, basis, kwp: j.dc_kwp, date: today });
    return [soBT('billed', { n: r.invoice.invoice_number, a: rupees(r.adjusted) }), ...r.failed].join(' ');
  });
  const receive = (id: string) => run(() => {
    const a = receiveJobAdvance(data.jobs.find((x) => x.id === id)!, { amount: adv ?? 0, date: today, method: 'Bank transfer' });
    return soBT('advSaved', { n: a.number, t: rupees(a.tax.cgst + a.tax.sgst + a.tax.igst), s: rupees(Math.round(a.amount * (a.tax.share ?? 1) * 100) / 100) });
  });
  const t = soAdvanceTax(100, today);
  if (!data.jobs.length) return <NoJobs onNew={onNewJob} />;
  return (
    <div className={desk.stack} data-so-money>
      <div className={surface.tableWrap}>
        <table className={surface.table} data-so-buckets>
          <thead><tr><th>{soT('stage')}</th><th>{soT('jobs')}</th><th>{soT('kwp')}</th><th>{soBT('amount')}</th></tr></thead>
          <tbody>{MONEY_BUCKETS.map((k, i) => <tr key={k}><td>{labels[i]}</td><td>{b[k].count}</td><td>{kwp(b[k].kwp)}</td><td>{rupees(b[k].amount)}</td></tr>)}</tbody>
        </table>
      </div>
      <button type="button" className={controls.btnOutline} onClick={csv} data-so-csv>{soBT('csv')}</button>
      {t && <p className={controls.hint}>{soBT('advNote', { p: Math.round(t.share * 100), r: t.rate })}</p>}
      {data.jobs.length ? (
        <div className={surface.tableWrap}>
          <table className={surface.table}>
            <thead><tr><th>{soT('client')}</th><th>{soBT('advances')}</th><th>{soT('billed')}</th><th>{soT('paid')}</th><th>{soT('due')}</th><th /></tr></thead>
            <tbody>
              {data.jobs.map((j) => {
                const m = data.money.get(j.id);
                const md = m?.billed ? null : milestonesDue(j, s.milestones, amt ?? 0, 0);
                return [
                  <tr key={j.id} data-so-money-job={j.id}>
                    <td>{data.names.get(j.client_id) ?? ''}<br /><span className={controls.hint}>{j.consumer_no} · {kwp(j.dc_kwp)}</span></td>
                    <td>{rupees(data.adv.get(j.id) ?? 0)}</td><td>{rupees(m?.billed ?? 0)}</td><td>{rupees(m?.paid ?? 0)}</td><td>{rupees(m?.due ?? 0)}</td>
                    <td><button type="button" className={sm(controls.btnOutline)} onClick={() => setOpen(open === j.id ? '' : j.id)}>{soT('open')}</button></td>
                  </tr>,
                  open === j.id && (
                    <tr key={`${j.id}-x`}><td colSpan={6}>
                      <div className={desk.form}>
                        <In label={soBT('contract')} type="number" value={amt} onChange={(v) => setAmt(num(v))} attr="contract" />
                        <Pick label={soQT('basis')} value={basis} ids={BASES} name={(x) => soQT('basisList').split(',')[BASES.indexOf(x as 'inclusive')]} onChange={(v) => setBasis(v as 'inclusive')} />
                        <button type="button" className={controls.btnPrimary} disabled={!amt || !!m?.billed} onClick={() => bill(j.id)} data-so-bill>{soBT('bill')}</button>
                      </div>
                      {md && amt ? <p className={controls.hint}>{soBT('dueNow')}: {rupees(md.due)} ({soBT('reached', { m: md.reached.join(', ') })})</p> : null}
                      <div className={desk.form}>
                        <In label={soBT('advance')} type="number" value={adv} onChange={(v) => setAdv(num(v))} attr="advance" />
                        <button type="button" className={controls.btnOutline} disabled={!adv} onClick={() => receive(j.id)} data-so-advance>{soBT('advance')}</button>
                      </div>
                    </td></tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
