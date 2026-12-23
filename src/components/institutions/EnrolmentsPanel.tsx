/** R5-C1 students / patients on a plan: find, add or edit one in a sheet (concessions with their reason), bulk add from CSV, clinic visits. */
import { useMemo, useRef, useState } from 'react';
import { Ellipsis, FileUp, GraduationCap, Plus, X } from 'lucide-react';
import type { Client } from '../../types/invoice';
import type { Concession } from '../../types/institutions-r5';
import { localDb } from '../../lib/localDb';
import { parseTable } from '../../lib/csv';
import { bulkEnrol, enrol, enrolRowsFromCsv, enrolmentOf, recordVisit, studentsOf, unenrol } from '../../lib/institutions/enrolments';
import { sessionsLeft } from '../../lib/institutions/fee-dues';
import { instalmentAmounts } from '../../lib/institutions/fee-desk';
import { formatCurrency, formatDate } from '../../lib/utils';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk } from '../ui/ConfirmDialog';
import { DateField } from '../ui/DateField';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Menu } from '../ui/Menu';
import { SelectField } from '../ui/SelectField';
import { ClassPick, Field as F, PlanPick, type FeeProps } from './fee-ui';
import { attempt, num, today } from './ui';

type Draft = { id?: string; name: string; roll_no: string; class_label: string; g: string; phone: string; from: string; off: Concession[]; same: boolean };
const offText = (c: Concession) => `${c.reason || iT('concession')} ${c.kind === 'pct' ? `${c.value}%` : `₹${c.value}`}`;

export function EnrolmentsPanel({ plans, plan, setPlan, clients, notify, refresh, clinic }: FeeProps & { clinic: boolean }) {
  const [cls, setCls] = useState('');
  const [q, setQ] = useState('');
  const [f, setF] = useState<Draft | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const { ask, askNode } = useAsk();
  const all = useMemo(() => studentsOf(plan.id, clients), [plan.id, clients]);
  const shown = all.filter((s) => (!cls || s.class_label === cls) && `${s.name} ${s.roll_no ?? ''} ${s.phone ?? ''} ${s.guardian?.name ?? ''} ${s.guardian?.phone ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const set = (x: Partial<Draft>) => setF((o) => ({ ...o!, ...x }));
  const off = (i: number, x: Partial<Concession>) => set({ off: f!.off.map((c, k) => (k === i ? { ...c, ...x } : c)) });
  const open = (s?: Client) => {
    const e = s && enrolmentOf(s, plan.id);
    setF({ id: s?.id, name: s?.name ?? '', roll_no: s?.roll_no ?? '', class_label: s?.class_label ?? cls, g: s?.guardian?.name ?? '', phone: s?.guardian?.phone || s?.phone || '', from: e?.from ?? today(), off: e?.concessions ?? [], same: true });
  };
  // A name already in the customer list and not on this plan: offered as the same person, never merged silently.
  const known = f && !f.id && f.name.trim() ? clients.find((c) => c.name.trim().toLowerCase() === f.name.trim().toLowerCase() && !enrolmentOf(c, plan.id)) : undefined;
  const save = () => {
    const x = f!, id = x.id ?? (x.same ? known?.id : undefined);
    if (attempt(notify, () => {
      const old = id ? enrolmentOf(localDb.clients.getById(id)!, plan.id) : undefined;
      const made = enrol({ id, name: x.name, roll_no: x.roll_no, class_label: x.class_label, phone: x.phone, guardian: { name: x.g, phone: x.phone } }, { ...old, plan_id: plan.id, from: x.from, concessions: x.off });
      // `enrol` keeps what is left blank (it also serves CSV rows); here a cleared box means cleared.
      const c = x.id ? localDb.clients.getById(made) : undefined;
      if (c) localDb.clients.upsert({ ...c, roll_no: x.roll_no.trim() || undefined, class_label: x.class_label.trim() || undefined, phone: x.phone.trim(), guardian: x.g.trim() || x.phone.trim() ? { name: x.g.trim(), phone: x.phone.trim() } : undefined });
      refresh();
    }, iT('saved'))) setF(null);
  };
  const remove = async () => {
    if (await ask({ title: fT('remove'), message: fT('removeQ', { who: f!.name, plan: plan.name }), confirmLabel: iT('remove'), destructive: true }) && attempt(notify, () => { unenrol(f!.id!, plan.id); refresh(); })) setF(null);
  };
  const onFile = async (x?: File) => {
    if (!x) return;
    const t = parseTable(await x.text());
    attempt(notify, () => { notify(fT('impDone', { n: bulkEnrol(enrolRowsFromCsv(t.headers, t.rows), { plan_id: plan.id, from: today() }) })); refresh(); });
  };
  const add = <button type="button" className={controls.btnPrimary} onClick={() => open()} data-enrol-new><Plus size={16} aria-hidden="true" /> {fT(clinic ? 'addPatient' : 'add')}</button>;
  const classes = [...new Set(clients.map((c) => c.class_label).filter(Boolean))];
  const parts = f ? instalmentAmounts(plan, f.off) : [];
  return (
    <>
      <div className={css.tools}>
        <PlanPick plans={plans} plan={plan} setPlan={setPlan} />
        {all.length > 0 && <><ClassPick students={all} value={cls} on={setCls} /><input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={fT('find')} aria-label={fT('find')} onChange={(e) => setQ(e.target.value)} /><span className={css.gap} />
          <Menu label={fT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={fT('more')} triggerClassName="btn ghost icon" items={[{ label: fT('imp'), icon: <FileUp size={16} />, onSelect: () => file.current?.click() }]} />{add}</>}
      </div>
      {!all.length ? <EmptyState icon={GraduationCap} title={iT('noStudents')} text={fT('impHint')} action={<div className={desk.choices}>{add}<button type="button" className={controls.btnOutline} onClick={() => file.current?.click()}><FileUp size={16} aria-hidden="true" /> {fT('imp')}</button></div>} />
        : !shown.length ? <p className={css.none}>{fT('noMatch')}</p> : (
          <ul className={css.sheet} data-enrol-list>
            {shown.slice(0, 300).map((s) => {
              const left = sessionsLeft(s, plan), e = enrolmentOf(s, plan.id)!;
              return (
                <li key={s.id} className={css.row} data-enrol-row={s.name}>
                  <button type="button" className={css.open} onClick={() => open(s)}>
                    <Avatar name={s.name} size={32} />
                    <span className={css.who}>
                      <strong>{s.name}</strong>
                      <span>{[s.class_label, s.roll_no, s.guardian?.name].filter(Boolean).join(' · ') || s.phone}</span>
                      {(e.refund || e.concessions.length > 0 || left) && <span>{[e.refund ? fT('leftOn', { d: formatDate(e.refund.leave) }) : '', ...e.concessions.map(offText), left ? fT('leftOf', { a: left.left, b: left.total }) : ''].filter(Boolean).join(' · ')}</span>}
                    </span>
                    <span className={`${css.meta} ${css.wide}`}><strong>{formatCurrency(instalmentAmounts(plan, e.concessions).reduce((a, b) => a + b, 0))}</strong></span>
                  </button>
                  {left && left.left > 0 && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${fT('visit')}: ${s.name}`} onClick={() => attempt(notify, () => { recordVisit(s.id!, plan.id, today(), left.total); refresh(); }, iT('saved'))}>{fT('visit')}</button>}
                </li>
              );
            })}
          </ul>
        )}
      <input ref={file} type="file" accept=".csv,text/csv" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} />
      {f && (
        <FormSheet title={f.id ? f.name : fT(clinic ? 'addPatient' : 'add')} onClose={() => setF(null)} label={iT('save')} hook="data-enrol-add" disabled={!f.name.trim() || !f.from} save={save}>
          <datalist id="fee-names">{clients.filter((c) => !enrolmentOf(c, plan.id)).slice(0, 500).map((c) => <option key={c.id} value={c.name} />)}</datalist>
          <datalist id="fee-classes">{classes.map((c) => <option key={c} value={c} />)}</datalist>
          <div className={desk.form}>
            <F label={iT('name')}><input className={controls.input} list={f.id ? undefined : 'fee-names'} value={f.name} onChange={(e) => set({ name: e.target.value })} data-enrol-name /></F>
            <F label={iT('rollNo')}><input className={controls.input} value={f.roll_no} onChange={(e) => set({ roll_no: e.target.value })} /></F>
            <F label={iT('classLabel')}><input className={controls.input} list="fee-classes" value={f.class_label} onChange={(e) => set({ class_label: e.target.value })} /></F>
            <F label={iT('guardian')}><input className={controls.input} value={f.g} onChange={(e) => set({ g: e.target.value })} /></F>
            <F label={iT('phone')}><input type="tel" className={controls.input} value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></F>
            <F label={iT('from')}><DateField className={controls.input} value={f.from} onChange={(e) => set({ from: e.target.value })} /></F>
          </div>
          {known && <label className={controls.check}><input type="checkbox" checked={f.same} onChange={(e) => set({ same: e.target.checked })} /> {fT('same', { who: [known.name, known.phone].filter(Boolean).join(', ') })}</label>}
          {f.off.map((c, i) => (
            <div key={i} className={css.group}>
              <div className={css.tools}><h2>{fT('giveOff')}</h2><span className={css.gap} /><button type="button" className="btn ghost sm icon" aria-label={`${iT('remove')}: ${offText(c)}`} title={iT('remove')} onClick={() => set({ off: f.off.filter((_x, k) => k !== i) })}><X size={18} aria-hidden="true" /></button></div>
              <div className={desk.form}>
                <F label={fT('offHow')}><span className={css.addRow} style={{ flexWrap: 'nowrap' }}><input type="number" min={0} step="any" className={controls.input} aria-label={fT('offHow')} value={c.value || ''} onChange={(e) => off(i, { value: num(e.target.value) })} /><SelectField className={controls.select} aria-label={iT('kind')} value={c.kind} onChange={(e) => off(i, { kind: e.target.value as 'pct' })}><option value="pct">%</option><option value="amount">₹</option></SelectField></span></F>
                {plan.heads.length > 1 && <F label={fT('offOn')}><SelectField className={controls.select} value={c.head ?? ''} onChange={(e) => off(i, { head: e.target.value || undefined })}><option value="">{fT('onAll')}</option>{plan.heads.map((h) => <option key={h.name}>{h.name}</option>)}</SelectField></F>}
                <F label={fT('offWhy')}><input className={controls.input} value={c.reason} onChange={(e) => off(i, { reason: e.target.value })} /></F>
              </div>
            </div>
          ))}
          <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} style={{ justifySelf: 'start' }} onClick={() => set({ off: [...f.off, { kind: 'pct', value: 0, reason: '' }] })}><Plus size={16} aria-hidden="true" /> {fT('addOff')}</button>
          <p className={css.sub}>{fT('pays', { a: formatCurrency(parts.reduce((a, b) => a + b, 0)), n: parts.length })}</p>
          {f.id && <button type="button" className={controls.btnDanger} style={{ justifySelf: 'start' }} onClick={() => void remove()}>{fT('remove')}</button>}
        </FormSheet>
      )}
      {askNode}
    </>
  );
}
