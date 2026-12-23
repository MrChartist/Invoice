/**
 * R22-A2 a solar job's page: customer, site (State code → special category, editable), DISCOM connection, scheme and
 * segment, capacity (DC kWp; panels × Wp fills it), grid, stage dates (order is a hint), subsidy expected and where it
 * goes (customer or loan account, 6(s)), loan, status. Save shows the hints; Delete is refused while a live document
 * names the job.
 */
import { useState } from 'react';
import { useT } from '../../i18n';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { INDIAN_STATES } from '../../lib/india-states';
import { todayInput } from '../../lib/utils';
import { blankJob, SO_GRIDS, SO_SCHEMES, SO_SEGMENTS, SO_STATUSES, specialFor } from '../../lib/solar/so-job';
import { deleteSolarJob, saveSolarJob } from '../../lib/solar/so-save';
import { SO_STAGES } from '../../lib/solar/so-shared';
import type { SolarJob } from '../../types/solar-r22';
import type { Client } from '../../types/invoice';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import { Field, In, Pick, type Notify } from './so-ui';
import { num } from '../../lib/solar/so-fmt';
import { useAsk } from '../ui/ConfirmDialog';

export default function JobForm({ job, clients, notify, onDone }: { job?: SolarJob; jobs: readonly SolarJob[]; clients: readonly Client[]; notify: Notify; onDone: () => void }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  useT();
  const [j, setJ] = useState<Omit<SolarJob, 'id'> & { id?: string }>(() => job ?? blankJob(todayInput()));
  const set = (p: Partial<SolarJob>) => setJ((x) => ({ ...x, ...p }));
  const save = () => {
    try {
      const { job: saved, hints } = saveSolarJob(j);
      notify([soT('saved'), ...hints].join(' '), hints.length ? 'info' : 'success');
      // R22-C3: the commissioning date creates the job's free CMC once (an AMC row; idempotent).
      if (saved.stages.commissioned) void import('../../lib/solar/so-recv-io').then((m) => m.ensureCmc(saved)).catch((e: Error) => notify(e.message, 'error'));
      onDone();
    } catch (e) { notify((e as Error).message, 'error'); }
  };
  const del = async () => {
    if (!job || !(await ask({ title: soT('hDelAsk'), message: [job.site.address, job.consumer_no].filter(Boolean).join(' · '), confirmLabel: soT('del'), destructive: true }))) return;
    try { deleteSolarJob(job.id); notify(soT('deleted')); onDone(); } catch (e) { notify((e as Error).message, 'error'); }
  };
  const setState = (code: string) => setJ((x) => ({ ...x, site: { ...x.site, state_code: code }, special_category: code ? specialFor(code, x.date) : x.special_category }));
  const setModules = (count?: number, wp?: number) => {
    const m = { count: count ?? j.modules?.count ?? 0, wp: wp ?? j.modules?.wp ?? 0 };
    set({ modules: m, ...(m.count && m.wp ? { dc_kwp: Math.round(m.count * m.wp) / 1000 } : {}) });
  };
  return (
    <section className={desk.stack} data-so-job-form>
      <div className={desk.actions}>
        <button type="button" className={controls.btnGhost} onClick={onDone}>{soT('back')}</button>
      </div>
      <div className={desk.form}>
        <In label={soT('date')} type="date" value={j.date} onChange={(v) => set({ date: v })} attr="date" />
        <Pick label={soT('client')} value={j.client_id} ids={clients.map((c) => c.id ?? '').filter(Boolean)} name={(id) => clients.find((c) => c.id === id)?.name ?? id} blank="" onChange={(v) => set({ client_id: v })} attr="client" />
        <Pick label={soT('status')} value={j.status} ids={SO_STATUSES} name={(x) => soList('statuses', SO_STATUSES, x)} onChange={(v) => set({ status: v as SolarJob['status'] })} attr="status" />
      </div>
      <div className={desk.form}>
        <In label={soT('address')} value={j.site.address} onChange={(v) => set({ site: { ...j.site, address: v } })} attr="address" />
        <Pick label={soT('state')} value={j.site.state_code} ids={INDIAN_STATES.map((s) => s.code)} name={(c) => `${c} (${INDIAN_STATES.find((s) => s.code === c)?.name ?? ''})`} blank="" onChange={setState} attr="state" />
        <label className={controls.check}><input type="checkbox" checked={j.special_category} onChange={(e) => set({ special_category: e.target.checked })} data-so-field="special" /> {soT('special')}</label>
      </div>
      <div className={desk.form}>
        <In label={soT('discom')} value={j.discom} onChange={(v) => set({ discom: v })} attr="discom" />
        <In label={soT('consumerNo')} value={j.consumer_no} onChange={(v) => set({ consumer_no: v })} attr="consumer" />
        <In label={soT('sanctioned')} type="number" value={j.sanctioned_kw} onChange={(v) => set({ sanctioned_kw: num(v) })} />
        <In label={soT('portalNo')} value={j.portal_app_no} onChange={(v) => set({ portal_app_no: v })} />
      </div>
      <div className={desk.form}>
        <Pick label={soT('segment')} value={j.segment} ids={SO_SEGMENTS} name={(x) => soList('segments', SO_SEGMENTS, x)} onChange={(v) => set({ segment: v as SolarJob['segment'] })} attr="segment" />
        <Pick label={soT('scheme')} value={j.scheme} ids={SO_SCHEMES} name={(x) => soList('schemes', SO_SCHEMES, x)} onChange={(v) => set({ scheme: v as SolarJob['scheme'] })} attr="scheme" />
        {j.segment === 'rwa' && <In label={soT('households')} type="number" value={j.households} onChange={(v) => set({ households: num(v) })} />}
        <Pick label={soT('grid')} value={j.grid} ids={SO_GRIDS} name={(x) => soList('grids', SO_GRIDS, x)} onChange={(v) => set({ grid: v as SolarJob['grid'] })} />
      </div>
      <div className={desk.form}>
        <In label={soT('modCount')} type="number" value={j.modules?.count} onChange={(v) => setModules(num(v) ?? 0)} />
        <In label={soT('modWp')} type="number" value={j.modules?.wp} onChange={(v) => setModules(undefined, num(v) ?? 0)} />
        <In label={soT('dcKwp')} type="number" value={j.dc_kwp || ''} onChange={(v) => set({ dc_kwp: num(v) ?? 0 })} attr="kwp" />
        <In label={soT('invKw')} type="number" value={j.inverter_kw} onChange={(v) => set({ inverter_kw: num(v) })} />
        <In label={soT('batt')} type="number" value={j.battery_kwh} onChange={(v) => set({ battery_kwh: num(v) })} />
      </div>
      <div className={desk.form}>
        <label className={controls.check}><input type="checkbox" checked={!!j.non_dcr} onChange={(e) => set({ non_dcr: e.target.checked || undefined })} /> {soT('nonDcr')}</label>
        <In label={soT('prior')} type="number" value={j.prior_cfa_kw} onChange={(v) => set({ prior_cfa_kw: num(v) })} />
        <In label={soT('dupReason')} value={j.dup_reason} onChange={(v) => set({ dup_reason: v })} />
      </div>
      <fieldset className={`${desk.checks} ${desk.stack}`} data-so-stages>
        <legend className={controls.label}>{soT('stages')}</legend>
        <div className={desk.form}>
          {SO_STAGES.map((s) => <In key={s} label={soList('stageList', SO_STAGES, s)} type="date" value={j.stages[s] ?? ''} onChange={(v) => set({ stages: { ...j.stages, [s]: v || undefined } })} attr={`stage-${s}`} />)}
        </div>
      </fieldset>
      <div className={desk.form}>
        <In label={soT('cfaExp')} type="number" value={j.cfa.expected || ''} onChange={(v) => set({ cfa: { ...j.cfa, expected: num(v) ?? 0 } })} attr="cfa" />
        <Pick label={soT('cfaTo')} value={j.cfa.to} ids={['consumer', 'loan']} name={(x) => soList('cfaToList', ['consumer', 'loan'], x)} onChange={(v) => set({ cfa: { ...j.cfa, to: v as 'consumer' | 'loan' } })} />
        {j.cfa.to === 'loan' && <>
          <In label={soT('lender')} value={j.loan?.lender} onChange={(v) => set({ loan: { amount: j.loan?.amount ?? 0, ...j.loan, lender: v } })} />
          <In label={soT('loanAmt')} type="number" value={j.loan?.amount} onChange={(v) => set({ loan: { lender: j.loan?.lender ?? '', ...j.loan, amount: num(v) ?? 0 } })} />
        </>}
      </div>
      <Field label={soT('notes')}><textarea className={controls.input} value={j.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} /></Field>
      <div className={desk.actions}>
        <button type="button" className={controls.btnPrimary} onClick={save} data-so-save>{soT('save')}</button>
        <button type="button" className={controls.btnOutline} onClick={onDone}>{soT('cancel')}</button>
        {job && <button type="button" className={controls.btnDanger} onClick={() => void del()} data-so-delete>{soT('del')}</button>}
      </div>
      {askNode}
    </section>
  );
}
