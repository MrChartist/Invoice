/**
 * R22-A2 a solar job's details in a sheet: the customer (picked, or typed as a new one), the site, the DISCOM
 * connection, who it is for, the scheme and the size (panels × Wp fills the kWp). The subsidy is worked out from these
 * until it is typed (`cfaFor`). The rest folds away. Steps and their dates live on the job's page.
 */
import { useState } from 'react';
import { soList, soT } from '../../i18n/areas/solar-r22a';
import { dT } from '../../i18n/areas/solar-desk';
import { INDIAN_STATES } from '../../lib/india-states';
import { localDb } from '../../lib/localDb';
import { cfaFor } from '../../lib/solar/so-cfa';
import { blankJob, cleanJob, SO_GRIDS, SO_SCHEMES, SO_SEGMENTS, SO_STATUSES, specialFor, validateJob } from '../../lib/solar/so-job';
import { saveSolarJob } from '../../lib/solar/so-save';
import { kwp, num, rupees } from '../../lib/solar/so-fmt';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { FormSheet } from '../ui/FormSheet';
import { attempt } from './so-desk-ui';
import { Chips } from '../ui/Chips';
import { Field, In, Pick, type SoViewProps } from './so-ui';

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const calc = (j: Omit<SolarJob, 'id'>) => cfaFor(j, j.stages.commissioned ?? j.date).amount;

export default function JobForm({ job, jobs, clients, today, close, notify, refresh, go }: SoViewProps & { job?: SolarJob; close: () => void }) {
  const [j, setJ] = useState<Omit<SolarJob, 'id'> & { id?: string }>(() => job ?? blankJob(today, localDb.settings.activeProfile()?.stateCode ?? ''));
  const [auto, setAuto] = useState(!job || job.cfa.expected === calc(job));
  const [who, setWho] = useState({ name: '', phone: '' });
  const set = (p: Partial<SolarJob>) => setJ((x) => ({ ...x, ...p }));
  const cfa = auto ? calc(j) : j.cfa.expected;
  const isNew = !j.client_id;
  const known = isNew && who.name.trim() ? [...clients.values()].find((c) => same(c.name, who.name)) : undefined;
  const twin = jobs.some((o) => o.id !== j.id && o.status !== 'cancelled' && j.consumer_no.trim() && same(o.discom, j.discom) && same(o.consumer_no, j.consumer_no));
  const setState = (code: string) => setJ((x) => ({ ...x, site: { ...x.site, state_code: code }, special_category: code ? specialFor(code, x.date) : x.special_category }));
  const pick = (id: string) => {
    const c = clients.get(id);
    set({ client_id: id });
    if (c && !j.site.address) setJ((x) => ({ ...x, site: { ...x.site, address: [c.address, c.city].filter(Boolean).join(', ') } }));
    if (c?.state_code && !j.site.address) setState(c.state_code);
  };
  const setModules = (count?: number, wp?: number) => {
    const m = { count: count ?? j.modules?.count ?? 0, wp: wp ?? j.modules?.wp ?? 0 };
    set({ modules: m, ...(m.count && m.wp ? { dc_kwp: Math.round(m.count * m.wp) / 1000 } : {}) });
  };
  const save = () => {
    let id = '';
    if (!attempt(notify, () => {
      const next = { ...j, cfa: { ...j.cfa, expected: cfa } };
      if (isNew && who.name.trim()) {
        // Everything else is checked first, so a refused job never leaves a customer behind.
        const { errors } = validateJob(cleanJob({ ...next, id: '', client_id: 'new' }), jobs);
        if (errors.length) throw new Error(errors[0]);
        next.client_id = localDb.clients.upsert({ id: known?.id, name: known?.name ?? who.name.trim(), phone: who.phone.trim() || known?.phone, ...(known ? {} : { email: '', address: j.site.address.trim(), city: '', zip: '', state_code: j.site.state_code }) });
      }
      const { job: saved, hints } = saveSolarJob(next);
      id = saved.id;
      return [soT('saved'), ...hints].join(' ');
    })) return;
    refresh();
    close();
    if (!job) go('jobs', id);
  };
  return (
    <FormSheet title={job ? dT('edit') : soT('newJob')} onClose={close} label={soT('save')} hook="data-so-save" disabled={isNew && !who.name.trim()} save={save}>
      <div className={desk.stack} data-so-job-form>
        <div className={desk.form}>
          {clients.size > 0 && <Pick label={soT('client')} value={j.client_id} ids={[...clients.keys()]} name={(id) => clients.get(id)?.name ?? id} blank={dT('newCust')} onChange={pick} attr="client" />}
          {isNew && <><In label={dT('custName')} value={who.name} onChange={(name) => setWho({ ...who, name })} attr="cust" /><In label={dT('phone')} value={who.phone} onChange={(phone) => setWho({ ...who, phone })} attr="phone" /></>}
        </div>
        {known && <p className={css.sub}>{dT('same')}</p>}
        <Chips label={dT('kind')} ids={SO_SEGMENTS} name={(x) => soList('segments', SO_SEGMENTS, x)} value={j.segment} on={(segment) => set({ segment })} />
        <div className={desk.form}>
          <In label={soT('address')} value={j.site.address} onChange={(v) => set({ site: { ...j.site, address: v } })} attr="address" />
          <Pick label={soT('state')} value={j.site.state_code} ids={INDIAN_STATES.map((s) => s.code)} name={(c) => INDIAN_STATES.find((s) => s.code === c)?.name ?? c} blank="" onChange={setState} attr="state" />
          <Field label={soT('discom')}><input className={controls.input} list="so-discoms" value={j.discom} onChange={(e) => set({ discom: e.target.value })} data-so-field="discom" /></Field>
          <In label={soT('consumerNo')} value={j.consumer_no} onChange={(v) => set({ consumer_no: v })} attr="consumer" />
          <datalist id="so-discoms">{[...new Set(jobs.map((x) => x.discom))].map((d) => <option key={d} value={d} />)}</datalist>
          {(twin || j.dup_reason) && <In label={soT('dupReason')} value={j.dup_reason} onChange={(v) => set({ dup_reason: v })} attr="dup" />}
        </div>
        <div className={desk.form}>
          <In label={soT('modCount')} type="number" value={j.modules?.count || ''} onChange={(v) => setModules(num(v) ?? 0)} attr="panels" />
          <In label={soT('modWp')} type="number" value={j.modules?.wp || ''} onChange={(v) => setModules(undefined, num(v) ?? 0)} attr="wp" />
          <In label={dT('size')} type="number" value={j.dc_kwp || ''} onChange={(v) => set({ dc_kwp: num(v) ?? 0 })} attr="kwp" />
          {j.segment === 'rwa' && <In label={soT('households')} type="number" value={j.households} onChange={(v) => set({ households: num(v) })} />}
        </div>
        <Chips label={soT('scheme')} ids={SO_SCHEMES} name={(x) => soList('schemes', SO_SCHEMES, x)} value={j.scheme} on={(scheme) => set({ scheme })} />
        {j.scheme !== 'none' && (
          <div className={desk.form}>
            <In label={soT('cfaExp')} type="number" value={cfa || ''} onChange={(v) => { setAuto(false); set({ cfa: { ...j.cfa, expected: num(v) ?? 0 } }); }} attr="cfa" />
            {j.dc_kwp > 0 && (auto ? cfa > 0 && <p className={css.sub}>{dT('isKwp', { k: kwp(j.dc_kwp) })}. {dT('subAuto', { a: rupees(cfa) })}</p> : <button type="button" className={controls.btnOutline} onClick={() => setAuto(true)}>{dT('auto')}</button>)}
            <Pick label={soT('cfaTo')} value={j.cfa.to} ids={['consumer', 'loan']} name={(x) => soList('cfaToList', ['consumer', 'loan'], x)} onChange={(v) => set({ cfa: { ...j.cfa, to: v as 'consumer' | 'loan' } })} />
          </div>
        )}
        <details className={desk.fold}><summary>{dT('moreD')}</summary>
          <div className={desk.stack}>
            <div className={desk.form}>
              <In label={soT('date')} type="date" value={j.date} onChange={(v) => set({ date: v })} attr="date" />
              <In label={soT('sanctioned')} type="number" value={j.sanctioned_kw} onChange={(v) => set({ sanctioned_kw: num(v) })} />
              <In label={soT('portalNo')} value={j.portal_app_no} onChange={(v) => set({ portal_app_no: v })} />
              <Pick label={soT('grid')} value={j.grid} ids={SO_GRIDS} name={(x) => soList('grids', SO_GRIDS, x)} onChange={(v) => set({ grid: v as SolarJob['grid'] })} />
              <In label={soT('invKw')} type="number" value={j.inverter_kw} onChange={(v) => set({ inverter_kw: num(v) })} />
              <In label={soT('batt')} type="number" value={j.battery_kwh} onChange={(v) => set({ battery_kwh: num(v) })} />
              <In label={soT('prior')} type="number" value={j.prior_cfa_kw} onChange={(v) => set({ prior_cfa_kw: num(v) })} />
              <In label={soT('lender')} value={j.loan?.lender} onChange={(v) => set({ loan: { amount: 0, ...j.loan, lender: v } })} />
              <In label={soT('loanAmt')} type="number" value={j.loan?.amount || ''} onChange={(v) => set({ loan: { lender: '', ...j.loan, amount: num(v) ?? 0 } })} />
              {job && <Pick label={soT('status')} value={j.status} ids={SO_STATUSES} name={(x) => soList('statuses', SO_STATUSES, x)} onChange={(v) => set({ status: v as SolarJob['status'] })} attr="status" />}
            </div>
            <div className={desk.checks}>
              <label className={controls.check}><input type="checkbox" checked={j.special_category} onChange={(e) => set({ special_category: e.target.checked })} data-so-field="special" /> {dT('special')}</label>
              <label className={controls.check}><input type="checkbox" checked={!!j.non_dcr} onChange={(e) => set({ non_dcr: e.target.checked || undefined })} /> {soT('nonDcr')}</label>
            </div>
            <Field label={soT('notes')}><textarea className={controls.input} value={j.notes ?? ''} onChange={(e) => set({ notes: e.target.value || undefined })} rows={2} /></Field>
          </div>
        </details>
      </div>
    </FormSheet>
  );
}
