/**
 * R22-C3 / C4 free service (the 5-year CMC, `view=cmc`): systems under it, visits overdue and open complaints first; a
 * visit or a complaint is logged in a sheet, a panel swapped under OEM warranty (two stock moves at no value, SO17).
 * Jobs commissioned without one start together. The optional CMC provision (Solar settings) posts its yearly releases
 * from the menu (SO15). Renewal after the free years is the AMC screen's paid renewal (SO16). Verify with your CA.
 */
import { useState } from 'react';
import { ArrowRightLeft, BookCheck, Check, Ellipsis, MessageCircle, MessageCircleWarning, Settings2, Wrench } from 'lucide-react';
import { soT } from '../../i18n/areas/solar-r22a';
import { soCT } from '../../i18n/areas/solar-r22c';
import { dT } from '../../i18n/areas/solar-desk';
import { amcDb, contractStatus } from '../../lib/amc';
import { whatsappLink } from '../../lib/share';
import { formatDate } from '../../lib/utils';
import { cmcOfJob, openComplaints, renewalRate } from '../../lib/solar/so-cmc';
import { addCmcVisit, ensureCmc, postCmcReleases, resolveComplaint } from '../../lib/solar/so-recv-io';
import { swapSerial } from '../../lib/solar/so-stock-io';
import { kwp } from '../../lib/solar/so-fmt';
import type { SolarJob } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Menu } from '../ui/Menu';
import { attempt } from './so-desk-ui';
import { In, Pick, type SoViewProps } from './so-ui';

type Sheet = { k: 'visit' | 'complaint' | 'swap'; id: string; j: SolarJob; name: string };

export default function CmcView({ jobs, clients, s, today, jobId, notify, refresh, go, act }: SoViewProps) {
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [f, setF] = useState({ date: today, note: '', out: '', in: '' });
  const amc = amcDb.all();
  const live = jobs.filter((j) => j.status !== 'cancelled');
  const todo = live.filter((j) => j.stages.commissioned && !cmcOfJob(j.id, amc));
  const rows = live.flatMap((j) => {
    const c = cmcOfJob(j.id, amc);
    if (!c) return [];
    const st = contractStatus(c, today);
    return [{ j, c, st, open: openComplaints(c), late: !!st.nextVisit && st.nextVisit < today, name: clients.get(j.client_id)?.name ?? c.client_name }];
  }).sort((a, b) => Number(b.j.id === jobId) - Number(a.j.id === jobId) || b.open.length - a.open.length || (a.st.nextVisit ?? '9').localeCompare(b.st.nextVisit ?? '9'));
  const run = (fn: () => string | void) => { const ok = attempt(notify, fn); if (ok) refresh(); return ok; };
  const open = (k: Sheet['k'], r: (typeof rows)[number]) => { setF({ date: today, note: '', out: '', in: '' }); setSheet({ k, id: r.c.id, j: r.j, name: r.name }); };
  const save = () => {
    const { k, id, j } = sheet!;
    if (run(() => {
      if (k === 'swap') { swapSerial(j, { out: f.out, in: f.in, date: f.date }); return soCT('swapped'); }
      addCmcVisit(id, { date: f.date, note: f.note.trim() || undefined, kind: k });
      return dT(k === 'visit' ? 'visitSaved' : 'compSaved');
    })) setSheet(null);
  };
  return (
    <div className={css.desk} data-so-cmc>
      {todo.length > 0 && <p className={css.next} data-so-cmc-todo><Wrench size={18} aria-hidden="true" /><span style={{ flex: 1 }}>{dT('startN', { n: todo.length })}</span><button type="button" className={controls.btnPrimary} onClick={() => run(() => { for (const j of todo) ensureCmc(j); })} data-so-cmc-make>{dT('startAll')}</button></p>}
      {!rows.length ? !todo.length && <EmptyState icon={Wrench} title={dT('noneCmc')} text={dT('noneCmcText')} /> : (
        <>
          <dl className={css.figures}>
            <div><dt>{dT('running')}</dt><dd>{rows.length}</dd></div>
            <div><dt>{dT('overdueV')}</dt><dd>{rows.filter((r) => r.late).length}</dd></div>
            <div><dt>{dT('openC')}</dt><dd>{rows.reduce((t, r) => t + r.open.length, 0)}</dd></div>
            <div><dt>{dT('system')}</dt><dd>{kwp(rows.reduce((t, r) => t + r.j.dc_kwp, 0))}</dd></div>
          </dl>
          <ul className={css.sheet}>
            {rows.slice(0, 300).map((r) => (
              <li key={r.c.id} data-so-cmc-row={r.j.id}>
                <div className={`${css.row} ${css.wrap}`}>
                  <button type="button" className={css.open} onClick={() => go('jobs', r.j.id)}>
                    <Avatar name={r.name} size={32} />
                    <span className={css.who}>
                      <strong>{r.name}</strong>
                      <span>{kwp(r.j.dc_kwp)} · {dT('visitsOf', { n: r.st.done, of: r.st.schedule.length })} · {dT('until', { d: formatDate(r.c.end) })}</span>
                      <span className={r.late ? css.alert : undefined}>{r.st.nextVisit ? dT('visitDue', { d: formatDate(r.st.nextVisit) }) : dT('noVisit')}</span>
                    </span>
                  </button>
                  <span className={css.acts}>
                    <a className="btn ghost sm icon" href={whatsappLink(clients.get(r.j.client_id)?.phone, '')} target="_blank" rel="noreferrer" aria-label={`${dT('call')}: ${r.name}`} title={dT('call')}><MessageCircle size={18} aria-hidden="true" /></a>
                    <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${dT('visit')}: ${r.name}`} onClick={() => open('visit', r)} data-so-cmc-visit>{dT('visit')}</button>
                    <Menu label={r.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${dT('more')}: ${r.name}`} triggerClassName="btn ghost sm icon" items={[
                      { label: dT('complaint'), icon: <MessageCircleWarning size={16} />, onSelect: () => open('complaint', r) },
                      { label: dT('swap'), icon: <ArrowRightLeft size={16} />, disabled: !r.j.install?.serials?.length, onSelect: () => open('swap', r) },
                    ]} />
                  </span>
                </div>
                {r.open.map((i) => (
                  <div key={i} className={css.row}>
                    <span className={css.who}><strong className={css.alert}>{dT('complaint')}</strong><span>{formatDate(r.c.visits[i].date)}{r.c.visits[i].note && ` · ${r.c.visits[i].note}`}</span></span>
                    <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${dT('fixed')}: ${r.name}, ${formatDate(r.c.visits[i].date)}`} onClick={() => run(() => void resolveComplaint(r.c.id, i, today))} data-so-cmc-resolve><Check size={16} aria-hidden="true" /> {dT('fixed')}</button>
                  </div>
                ))}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className={css.tools}>
        <span className={css.sub} style={{ flex: 1 }}>{soCT('renew', { r: renewalRate(today) })}</span>
        <Menu label={dT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={dT('more')} triggerClassName="btn ghost icon" items={[
          { label: dT('settings'), icon: <Settings2 size={16} />, onSelect: () => act({ k: 'settings' }) },
          { label: dT('postRel'), icon: <BookCheck size={16} />, disabled: !s.cmc_provision_per_kwp, onSelect: () => run(() => soCT('posted', { n: postCmcReleases(today) })) },
        ]} />
      </div>
      {sheet && (
        <FormSheet title={`${dT(sheet.k)}: ${sheet.name}`} onClose={() => setSheet(null)} label={sheet.k === 'swap' ? dT('swap') : soT('save')} hook="data-so-cmc-save" disabled={!f.date || (sheet.k === 'complaint' && !f.note.trim()) || (sheet.k === 'swap' && (!f.out || !f.in.trim()))} save={save}>
          <div className={desk.form}>
            <In label={dT('date')} type="date" value={f.date} onChange={(date) => setF({ ...f, date })} />
            {sheet.k === 'swap'
              ? <><Pick label={dT('oldS')} value={f.out} ids={(sheet.j.install?.serials ?? []).map((x) => x.serial)} name={(x) => x} blank="" onChange={(out) => setF({ ...f, out })} attr="swap-old" /><In label={dT('newS')} value={f.in} onChange={(v) => setF({ ...f, in: v })} attr="swap-new" /></>
              : <In label={dT(sheet.k === 'visit' ? 'what' : 'wrong')} value={f.note} onChange={(note) => setF({ ...f, note })} attr="cmc-note" />}
          </div>
        </FormSheet>
      )}
    </div>
  );
}
