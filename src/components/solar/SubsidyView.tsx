/**
 * R22-B2 subsidy and loan tracker (`view=subsidy`): per job the CFA expected, "expected by" (inspection + 15 days, R7),
 * the e-token and the credited amount with their dates (typed here, saved on the job), "Waiting for subsidy" vs overdue
 * (collect-after-subsidy setting), the collect note once credited, the loan case (the CFA goes to the loan account, nothing
 * to collect, SO31) and an e-token mismatch. No GST event (SO9, SO10). Verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useT } from '../../i18n';
import { soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { localDb } from '../../lib/localDb';
import { formatDate, todayInput } from '../../lib/utils';
import { jobMoney } from '../../lib/solar/so-job';
import { subsidyRow } from '../../lib/solar/so-bill';
import { loadSolarJobs, saveSolarJob } from '../../lib/solar/so-save';
import { soDefaultsFor } from '../../lib/solar/so-settings';
import { num, rupees } from '../../lib/solar/so-fmt';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import surface from '../../styles/surface.module.css';
import { In, NoJobs, type SoViewProps } from './so-ui';

export default function SubsidyView({ notify, onNewJob }: SoViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const today = todayInput();
  const after = !!soDefaultsFor(localDb.settings.get().solar_kind).collect_after_subsidy;
  const data = useMemo(() => {
    void tick;
    return { jobs: loadSolarJobs().filter((j) => j.status !== 'cancelled' && j.cfa.expected > 0), money: jobMoney(localDb.invoices.getAll()), names: new Map(localDb.clients.getAll().map((c) => [c.id ?? '', c.name])) };
  }, [tick]);
  type Draft = { cfa: Partial<SolarJob['cfa']>; stages: Partial<SolarJob['stages']> };
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const edit = (id: string, d: Partial<Draft>) => setDrafts((all) => ({ ...all, [id]: { cfa: { ...all[id]?.cfa, ...d.cfa }, stages: { ...all[id]?.stages, ...d.stages } } }));
  const save = (j: SolarJob) => {
    const d = drafts[j.id];
    if (!d) return;
    try {
      saveSolarJob({ ...j, cfa: { ...j.cfa, ...d.cfa }, stages: { ...j.stages, ...d.stages } });
      notify(soBT('saved'), 'success');
      setDrafts(({ [j.id]: _, ...rest }) => rest);
      setTick((t) => t + 1);
    } catch (e) { notify(e instanceof Error ? e.message : String(e), 'error'); }
  };
  if (!data.jobs.length) return <NoJobs onNew={onNewJob} title={soBT('none')} />;
  return (
    <div className={desk.stack} data-so-subsidy>
      {data.jobs.map((j) => {
        const r = subsidyRow(j, data.money.get(j.id)?.due ?? 0, after, today);
        const d = drafts[j.id];
        const cfa = { ...j.cfa, ...d?.cfa };
        const st = { ...j.stages, ...d?.stages };
        return (
          <section key={j.id} className={`${surface.panel} ${desk.stack}`} data-so-subsidy-job={j.id}>
            <strong>{data.names.get(j.client_id) ?? ''}</strong> <span className={controls.hint}>{j.discom} · {j.consumer_no}</span>
            <p className={controls.hint}>
              {soT('cfaExp')}: {rupees(r.expected)}{r.expectedBy && <> · {soBT('expectedBy')} {formatDate(r.expectedBy)}{r.late && <> <span className={surface.badge} data-so-late>{soBT('late')}</span></>}</>}
              {r.waiting > 0 && <> · {soBT('waiting')}: {rupees(r.waiting)}</>}
              {r.overdue > 0 && <> · {soBT('overdue')}: {rupees(r.overdue)}</>}
            </p>
            <div className={desk.form}>
              <In label={soBT('token')} type="number" value={cfa.token_amount} onChange={(v) => edit(j.id, { cfa: { token_amount: num(v) } })} />
              <In label={`${soBT('token')} (${soBT('on')})`} type="date" value={st.token} onChange={(v) => edit(j.id, { stages: { token: v || undefined } })} />
              <In label={soBT('credited')} type="number" value={cfa.credited_amount} onChange={(v) => edit(j.id, { cfa: { credited_amount: num(v) } })} />
              <In label={`${soBT('credited')} (${soBT('on')})`} type="date" value={st.cfa_credited} onChange={(v) => edit(j.id, { stages: { cfa_credited: v || undefined } })} />
              <button type="button" className={controls.btnPrimary} disabled={!d} onClick={() => save(j)} data-so-subsidy-save>{soT('save')}</button>
            </div>
            {r.collect && <p className={controls.hint} data-so-collect>{soBT('collect', { a: rupees(r.collect.amount), d: r.collect.on ? formatDate(r.collect.on) : '-' })}</p>}
            {r.loan && <p className={controls.hint}>{soBT('loan', { l: j.loan?.lender ?? '-' })}</p>}
            {r.mismatch !== undefined && <p className={controls.hint} data-so-mismatch>{soBT('mismatch', { a: rupees(r.mismatch) })}</p>}
          </section>
        );
      })}
    </div>
  );
}
