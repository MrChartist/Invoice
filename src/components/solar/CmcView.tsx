/**
 * R22-C3 / C4 the free 5-year CMC (`view=cmc`): commissioned jobs without a CMC ("Create CMC"), every job's CMC with
 * its next visit, open complaints and end date, the AMC reminders (`amcReminders`, unchanged), a visit / complaint log,
 * the OEM warranty swap (two stock moves at no value, SO17) and the optional CMC provision (per kWp, off by default;
 * releases posted once per FY, SO15). Renewal after 5 years is the AMC screen's paid renewal (SO16). Verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { soCT } from '../../i18n/areas/solar-r22c';
import { localDb } from '../../lib/localDb';
import { amcDb, amcReminders, contractStatus } from '../../lib/amc';
import { formatDate, todayInput } from '../../lib/utils';
import { cmcOfJob, openComplaints, renewalRate } from '../../lib/solar/so-cmc';
import { addCmcVisit, ensureCmc, postCmcReleases, resolveComplaint } from '../../lib/solar/so-recv-io';
import { swapSerial } from '../../lib/solar/so-stock-io';
import { loadSolarJobs } from '../../lib/solar/so-save';
import { saveSolarSettings, soDefaultsFor } from '../../lib/solar/so-settings';
import { num } from '../../lib/solar/so-fmt';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import { Button } from '../ui/Button';
import { In, NoJobs, type SoViewProps } from './so-ui';

export default function CmcView({ notify, onNewJob }: SoViewProps) {
  useT();
  const today = todayInput();
  const [tick, setTick] = useState(0);
  const [form, setForm] = useState<Record<string, string>>({});
  const s = soDefaultsFor(localDb.settings.get().solar_kind);
  const [rate, setRate] = useState(s.cmc_provision_per_kwp);
  const data = useMemo(() => {
    void tick;
    const amc = amcDb.all();
    const jobs = loadSolarJobs().filter((j) => j.status !== 'cancelled');
    return { jobs, amc, rows: jobs.flatMap((j) => { const c = cmcOfJob(j.id, amc); return c ? [{ j, c }] : []; }), todo: jobs.filter((j) => j.stages.commissioned && !cmcOfJob(j.id, amc)), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])) };
  }, [tick]);
  const run = (f: () => string | void) => { try { const m = f(); if (m) notify(m, 'success'); setTick((t) => t + 1); } catch (e) { notify(e instanceof Error ? e.message : String(e), 'error'); } };
  const reminders = amcReminders(data.rows.map((r) => r.c), today);
  const F = (k: string) => form[k] ?? '';
  const setF = (k: string, v: string) => setForm((x) => ({ ...x, [k]: v }));
  if (!data.jobs.length) return <NoJobs onNew={onNewJob} />;
  return (
    <div className={desk.stack} data-so-cmc>
      {data.todo.map((j) => (
        <div key={j.id} className={desk.actions}>
          <span>{data.names.get(j.client_id) ?? ''} · {j.consumer_no} · {soCT('on')} {formatDate(j.stages.commissioned!)}</span>
          <Button size="sm" onClick={() => run(() => { const r = ensureCmc(j); return r.cmc ? soCT('made', { s: formatDate(r.cmc.start), e: formatDate(r.cmc.end) }) : undefined; })} data-so-cmc-make>{soCT('make')}</Button>
        </div>
      ))}
      {!data.rows.length && !data.todo.length && <p className={controls.hint}>{soCT('none')}</p>}
      {reminders.map((r) => <p key={r.id} className={controls.hint} data-so-cmc-reminder>{r.text}</p>)}
      {data.rows.map(({ j, c }) => {
        const st = contractStatus(c, today);
        const open = openComplaints(c);
        const k = (x: string) => `${c.id}:${x}`;
        return (
          <section key={c.id} className={`${surface.panel} ${desk.stack}`} data-so-cmc-row={j.id}>
            <strong>{data.names.get(j.client_id) ?? c.client_name}</strong> <span className={controls.hint}>{j.discom} · {j.consumer_no} · {formatDate(c.start)}</span>
            <p className={controls.hint}>{soCT('next')}: {st.nextVisit ? formatDate(st.nextVisit) : '-'} ({st.done} / {st.schedule.length}) · {soCT('open')}: {open.length} · {soCT('ends')}: {formatDate(c.end)}</p>
            {open.map((i) => (
              <div key={i} className={desk.actions}>
                <span>{formatDate(c.visits[i].date)}: {c.visits[i].note ?? ''}</span>
                <Button size="sm" onClick={() => run(() => void resolveComplaint(c.id, i, today))} data-so-cmc-resolve>{soCT('fixed')}</Button>
              </div>
            ))}
            <div className={desk.form}>
              <In label={soT('notes')} value={F(k('note'))} onChange={(v) => setF(k('note'), v)} />
              <Button size="sm" onClick={() => run(() => void addCmcVisit(c.id, { date: today, note: F(k('note')) || undefined, kind: 'visit' }))} data-so-cmc-visit>{soCT('visit')}</Button>
              <Button size="sm" onClick={() => run(() => void addCmcVisit(c.id, { date: today, note: F(k('note')) || undefined, kind: 'complaint' }))} data-so-cmc-complaint>{soCT('complaint')}</Button>
            </div>
            {!!j.install?.serials?.length && (
              <div className={desk.form}>
                <In label={soCT('old')} value={F(k('out'))} onChange={(v) => setF(k('out'), v)} />
                <In label={soCT('new')} value={F(k('in'))} onChange={(v) => setF(k('in'), v)} />
                <Button size="sm" onClick={() => run(() => { swapSerial(j, { out: F(k('out')), in: F(k('in')), date: today }); return soCT('swapped'); })} data-so-cmc-swap>{soCT('swap')}</Button>
              </div>
            )}
          </section>
        );
      })}
      <p className={controls.hint}>{soCT('renew', { r: renewalRate(today) })}</p>
      <div className={desk.form}>
        <In label={soCT('prov')} type="number" value={rate} onChange={(v) => setRate(num(v))} attr="cmc-prov" />
        <Button size="sm" onClick={() => run(() => { saveSolarSettings({ cmc_provision_per_kwp: rate && rate > 0 ? rate : undefined }); return soBT('saved'); })}>{soT('save')}</Button>
        <Button size="sm" disabled={!s.cmc_provision_per_kwp} onClick={() => run(() => soCT('posted', { n: postCmcReleases(today) }))} data-so-cmc-post>{soCT('post')}</Button>
      </div>
      <p className={controls.hint}>{soCT('provNote')}</p>
    </div>
  );
}
