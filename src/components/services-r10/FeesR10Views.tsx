/**
 * SV-C coaching views of Recurring → Fees (mounted by the R5-C fees tab): `batches` (the week, each
 * batch and its students), `attendance` (everyone starts present; tap who was not) and `refunds` (pro rata refund on
 * leaving: worked out as you type, credit notes, due in 10 days, overdue in red, mark paid). Working papers.
 */
import { useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronLeft, ChevronRight, MessageCircle, Plus, Undo2, Users } from 'lucide-react';
import type { AttendanceMark, ClassSchedule } from '../../types/services-r10';
import { receivableBalance } from '../../lib/rcm';
import { whatsappLink } from '../../lib/share';
import { shiftDay } from '../../lib/dates';
import { formatCurrency, formatDate } from '../../lib/utils';
import { enrolmentOf, studentsOf } from '../../lib/institutions/enrolments';
import { stillHere } from '../../lib/institutions/fee-desk';
import { deleteClass, loadClasses, occurrences, saveClass, setBatch, studentsOfBatch } from '../../lib/services/sv-classes';
import { attendanceOf, loadAttendance, saveAttendance } from '../../lib/services/sv-attendance';
import { coachingRefund, issueCoachingRefund, markRefundPaid, refundBasis } from '../../lib/services/sv-coaching-refund';
import { loadStaff } from '../../lib/services/sv-staff';
import { dateLocale } from '../../i18n';
import { mcT } from '../../i18n/areas/services-r10c';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import desk from './services.module.css';
import css from './desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk } from '../ui/ConfirmDialog';
import { DateField } from '../ui/DateField';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Modal } from '../ui/Modal';
import { SelectField } from '../ui/SelectField';
import { TypedInput } from '../ui/TypedInput';
import { Field as F, PlanPick, type FeeProps } from '../institutions/fee-ui';
import { attempt, num, today } from '../institutions/ui';

const MARKS: [AttendanceMark, 'presentN' | 'absentN' | 'lateN'][] = [['P', 'presentN'], ['A', 'absentN'], ['L', 'lateN']];
const WEEK = [0, 1, 2, 3, 4, 5, 6];
const wd = (i: number) => new Intl.DateTimeFormat(dateLocale(), { weekday: 'short' }).format(new Date(2024, 0, 1 + i));
/** `17:30` reads 5:30 pm. */
const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return new Intl.DateTimeFormat(dateLocale(), { hour: 'numeric', minute: '2-digit', hour12: true }).format(new Date(2024, 0, 1, h, m)); };
const byTime = (a: ClassSchedule, b: ClassSchedule) => a.start.localeCompare(b.start);
type View = 'batches' | 'attendance' | 'refunds';

export default function FeesR10Views(props: FeeProps & { view: View }) {
  const { view, plan } = props;
  const batches = loadClasses().filter((c) => c.kind === 'batch' && c.fee_plan_id === plan.id).sort(byTime);
  const students = studentsOf(plan.id, props.clients);
  const C = view === 'batches' ? Batches : view === 'attendance' ? Attendance : Refunds;
  return <section className={css.desk} data-fees-r10={view}><C {...props} batches={batches} students={students} here={students.filter((s) => stillHere(s, plan.id))} /></section>;
}

type P = FeeProps & { batches: ClassSchedule[]; students: FeeProps['clients']; here: FeeProps['clients'] };
type Draft = { id?: string; name: string; days: number[]; start: string; minutes: string; capacity: string; staff: string; from: string; to: string; holidays: string[] };

function Batches({ plans, plan, setPlan, batches, here, notify, refresh }: P) {
  const [f, setF] = useState<Draft | null>(null);
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const { ask, askNode } = useAsk();
  const staff = loadStaff();
  const set = (x: Partial<Draft>) => setF((o) => ({ ...o!, ...x }));
  const open = (c?: ClassSchedule) => setF({ id: c?.id, name: c?.name ?? '', days: c?.days ?? [], start: c?.start ?? '17:00', minutes: String(c?.minutes ?? 60), capacity: c?.capacity ? String(c.capacity) : '', staff: c?.staff_id ?? '', from: c?.from ?? '', to: c?.to ?? '', holidays: c?.holidays ?? [] });
  const placed = (s: P['here'][number]) => enrolmentOf(s, plan.id)?.class_id;
  const loose = here.filter((s) => !batches.some((b) => b.id === placed(s)));
  const inB = (b: ClassSchedule) => here.filter((s) => placed(s) === b.id).length;
  const batch = batches.find((b) => b.id === who);
  const save = () => {
    const x = f!;
    if (attempt(notify, () => {
      saveClass({ ...batches.find((b) => b.id === x.id), id: x.id, name: x.name, kind: 'batch', days: x.days, start: x.start, minutes: num(x.minutes) || 60, capacity: num(x.capacity) || undefined, staff_id: x.staff || undefined, from: x.from || undefined, to: x.to || undefined, holidays: x.holidays, fee_plan_id: plan.id, active: true });
      refresh();
    }, mcT('saved'))) setF(null);
  };
  const remove = async () => {
    if (await ask({ title: fT('delBatch'), message: fT('delBatchQ', { b: f!.name }), confirmLabel: fT('delBatch'), destructive: true }) && attempt(notify, () => { deleteClass(f!.id!); refresh(); })) setF(null);
  };
  const add = <button type="button" className={controls.btnPrimary} onClick={() => open()} data-batch-new><Plus size={16} aria-hidden="true" /> {fT('newBatch')}</button>;
  return (
    <>
      <div className={css.tools}><PlanPick plans={plans} plan={plan} setPlan={setPlan} /><span className={css.gap} />{batches.length > 0 && add}</div>
      {!batches.length ? <EmptyState icon={CalendarDays} title={fT('noBatches')} text={fT('noBatchesText')} action={add} /> : (
        <>
          {loose.length > 0 && <p className={css.next}><Users size={18} aria-hidden="true" /><span>{fT('unplaced', { who: loose.slice(0, 4).map((s) => s.name).join(', ') + (loose.length > 4 ? ` +${loose.length - 4}` : '') })}</span></p>}
          <ul className={css.sheet}>
            {batches.map((b) => (
              <li key={b.id} className={css.row} data-batch={b.name}>
                <button type="button" className={css.open} onClick={() => open(b)}><span className={css.who}>
                  <strong>{b.name}</strong>
                  <span>{b.days.map(wd).join(', ')} · {clock(b.start)}{staff.find((s) => s.id === b.staff_id) ? ` · ${staff.find((s) => s.id === b.staff_id)!.name}` : ''}</span>
                  <span>{b.capacity ? fT('of', { n: inB(b), m: b.capacity }) : fT('inBatch', { n: inB(b) })}{b.capacity && inB(b) >= b.capacity ? ` · ${fT('full')}` : ''}</span>
                </span></button>
                <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${fT('students')}: ${b.name}`} onClick={() => { setQ(''); setWho(b.id); }} data-batch-students>{fT('students')}</button>
              </li>
            ))}
          </ul>
          <section className={css.group}><h2>{fT('week')}</h2>
            <ul className={css.sheet} data-timetable>
              {WEEK.map((i) => <li key={i} className={css.row}><strong style={{ flex: '0 0 3rem', fontWeight: 600 }}>{wd(i)}</strong><span className={css.tags}>{batches.filter((b) => b.days.includes(i)).map((b) => <span key={b.id} className="chip">{clock(b.start)} {b.name}</span>)}{!batches.some((b) => b.days.includes(i)) && <span className={css.sub}>{fT('noClass')}</span>}</span></li>)}
            </ul>
          </section>
        </>
      )}
      {f && (
        <FormSheet title={f.id ? f.name : fT('newBatch')} onClose={() => setF(null)} label={mcT('save')} hook="data-class-save" disabled={!f.name.trim() || !f.days.length || !f.start} save={save}>
          <F label={mcT('name')}><input className={controls.input} value={f.name} onChange={(e) => set({ name: e.target.value })} data-class-name /></F>
          <div className={own.chips} role="group" aria-label={fT('days')}>{WEEK.map((i) => <button key={i} type="button" className="chip" aria-pressed={f.days.includes(i)} onClick={() => set({ days: f.days.includes(i) ? f.days.filter((x) => x !== i) : [...f.days, i] })}>{wd(i)}</button>)}</div>
          <div className={desk.form}>
            <F label={mcT('time')}><TypedInput type="time" className={controls.input} value={f.start} onChange={(e) => set({ start: e.target.value })} /></F>
            <F label={mcT('minutes')}><input type="number" min={5} className={controls.input} value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} /></F>
            <F label={mcT('capacity')}><input type="number" min={0} className={controls.input} value={f.capacity} onChange={(e) => set({ capacity: e.target.value })} /></F>
            {staff.length > 0 && <F label={mcT('staff')}><SelectField className={controls.select} value={f.staff} onChange={(e) => set({ staff: e.target.value })}><option value="">-</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField></F>}
            <F label={mcT('dateFrom')}><DateField className={controls.input} value={f.from} onChange={(e) => set({ from: e.target.value })} data-class-from /></F>
            <F label={mcT('dateTo')}><DateField className={controls.input} value={f.to} onChange={(e) => set({ to: e.target.value })} data-class-to /></F>
            <F label={mcT('holiday')}><DateField className={controls.input} value="" onChange={(e) => e.target.value && set({ holidays: [...new Set([...f.holidays, e.target.value])].sort() })} /></F>
          </div>
          {f.holidays.length > 0 && <div className={own.chips}>{f.holidays.map((h) => <button key={h} type="button" className="chip" aria-pressed aria-label={`${iT('remove')}: ${formatDate(h)}`} onClick={() => set({ holidays: f.holidays.filter((x) => x !== h) })}>{formatDate(h)} ×</button>)}</div>}
          {f.id && <button type="button" className={controls.btnDanger} style={{ justifySelf: 'start' }} onClick={() => void remove()}>{fT('delBatch')}</button>}
        </FormSheet>
      )}
      {batch && (
        <Modal open onClose={() => setWho('')} title={fT('who', { b: batch.name })} subtitle={fT('whoHint')} footer={<button type="button" className={controls.btnPrimary} onClick={() => setWho('')}>{fT('close')}</button>}>
          <div className={desk.stack}>
            {here.length > 8 && <input type="search" className={controls.input} value={q} placeholder={fT('find')} aria-label={fT('find')} onChange={(e) => setQ(e.target.value)} />}
            {!here.length ? <p className={css.none}>{iT('noStudents')}</p> : (
              <ul className={css.options}>
                {here.filter((s) => `${s.name} ${s.roll_no ?? ''} ${s.phone ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).map((s) => {
                  const on = placed(s) === batch.id, at = batches.find((b) => b.id === placed(s));
                  return <li key={s.id}><button type="button" className={css.option} role="checkbox" aria-checked={on} onClick={() => attempt(notify, () => { setBatch(s.id!, plan.id, on ? '' : batch.id); refresh(); })} data-batch-put={s.name}><span className={css.who}><strong>{s.name}</strong><span>{on || !at ? s.class_label : fT('other', { b: at.name })}</span></span>{on && <Check size={18} aria-hidden="true" />}</button></li>;
                })}
              </ul>
            )}
          </div>
        </Modal>
      )}
      {askNode}
    </>
  );
}

function Attendance({ plans, plan, setPlan, batches, clients, here, notify, refresh, go }: P) {
  const d = today();
  const [day, setDay] = useState(d);
  const meets = (b: ClassSchedule) => occurrences(b, day, day).length > 0;
  const [batchId, setBatchId] = useState(() => batches.find(meets)?.id ?? '');
  const [marks, setMarks] = useState<Record<string, AttendanceMark>>({});
  const batch = batches.find((b) => b.id === batchId) ?? batches[0];
  if (!batch) return <><div className={css.tools}><PlanPick plans={plans} plan={plan} setPlan={setPlan} /></div><EmptyState icon={CalendarDays} title={fT('noBatches')} text={fT('noBatchesText')} action={<button type="button" className={controls.btnPrimary} onClick={() => go('batches')}>{fT('newBatch')}</button>} /></>;
  const rows = loadAttendance();
  const stored = rows.find((a) => a.class_id === batch.id && a.date === day);
  const students = studentsOfBatch(batch, clients).filter((s) => here.includes(s) || stored?.marks[s.id!]);
  // Everyone starts present and is shown so; a day saved earlier shows what was saved.
  const mark = (id: string): AttendanceMark => marks[id] ?? stored?.marks[id] ?? 'P';
  const count = (m: AttendanceMark) => students.filter((s) => mark(s.id!) === m).length;
  const move = (to: string) => { if (to) { setDay(to); setMarks({}); } };
  return (
    <>
      <div className={css.tools}>
        <PlanPick plans={plans} plan={plan} setPlan={setPlan} />
        <span className={css.acts}><button type="button" className="btn ghost icon" aria-label={fT('back')} title={fT('back')} onClick={() => move(shiftDay(day, -1))}><ChevronLeft size={18} aria-hidden="true" /></button>
        <span style={{ width: '10rem' }}><DateField className={controls.input} aria-label={iT('date')} value={day} max={d} onChange={(e) => move(e.target.value)} data-att-day /></span>
        <button type="button" className="btn ghost icon" aria-label={fT('fwd')} title={fT('fwd')} disabled={day >= d} onClick={() => move(shiftDay(day, 1))}><ChevronRight size={18} aria-hidden="true" /></button></span>
      </div>
      {batches.length > 1 && <div className={own.chips} role="group" aria-label={mcT('batch')}>{batches.map((b) => <button key={b.id} type="button" className="chip" aria-pressed={b.id === batch.id} onClick={() => { setBatchId(b.id); setMarks({}); }}>{clock(b.start)} {b.name}</button>)}</div>}
      {!students.length ? <EmptyState size="sm" icon={Users} title={fT('noneHere')} action={<button type="button" className={controls.btnPrimary} onClick={() => go('batches')}>{fT('addStudents')}</button>} /> : (
        <>
          <dl className={css.figures} data-att-count={`${count('P')}/${count('A')}/${count('L')}`}>
            {MARKS.map(([m, l]) => <div key={m}><dt>{fT(l)}</dt><dd>{count(m)}</dd></div>)}
            <div><dt>{batch.name}</dt><dd style={{ fontSize: 'var(--text-md)' }}>{fT(stored && !Object.keys(marks).length ? 'taken' : 'notTaken')}</dd></div>
          </dl>
          {!meets(batch) && <p className={css.next}><CalendarDays size={18} aria-hidden="true" /><span>{fT('notToday')}</span></p>}
          <ul className={css.sheet} data-att-table>
            {students.map((s) => {
              const p = attendanceOf(s.id!, day.slice(0, 7), d, [batch], rows), m = mark(s.id!);
              return (
                <li key={s.id} className={`${css.row} ${css.wrap}`} data-att-row={s.name}>
                  <span className={css.lead}><Avatar name={s.name} size={32} /><span className={css.who}><strong>{s.name}</strong><span>{p.held ? fT('thisMonth', { a: p.present, b: p.held }) : s.roll_no}</span></span></span>
                  <span className={css.acts}>
                    {m === 'A' && <a className="btn ghost sm icon" href={whatsappLink(s.guardian?.phone || s.phone, fT('absentText', { who: s.name, b: batch.name, d: formatDate(day) }))} target="_blank" rel="noreferrer" aria-label={`${fT('tell')}: ${s.name}`} title={fT('tell')}><MessageCircle size={18} aria-hidden="true" /></a>}
                    <span className={controls.segment} role="group" aria-label={s.name}>{MARKS.map(([k, l]) => <button key={k} type="button" aria-pressed={m === k} className={m === k ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => setMarks({ ...marks, [s.id!]: k })} data-att-mark={k}>{k === 'L' ? mcT('L') : fT(l)}</button>)}</span>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className={css.tools}>
            <span className={css.gap} />
            {count('P') < students.length && <button type="button" className={controls.btnOutline} onClick={() => setMarks(Object.fromEntries(students.map((s) => [s.id!, 'P' as const])))} data-att-all>{fT('everyone')}</button>}
            <button type="button" className={controls.btnPrimary} onClick={() => attempt(notify, () => { saveAttendance(batch.id, day, Object.fromEntries(students.map((s) => [s.id!, mark(s.id!)]))); setMarks({}); refresh(); }, fT('attSaved'))} data-att-save>{fT('saveAtt')}</button>
          </div>
        </>
      )}
    </>
  );
}

function Refunds({ plans, plan, setPlan, batches, students, here, invoices, notify, refresh, go }: P) {
  const d = today();
  const [r, setR] = useState<{ student: string; leave: string; request: string; to: string; basis: 'days' | 'months' } | null>(null);
  const set = (x: Partial<NonNullable<typeof r>>) => setR((o) => ({ ...o!, ...x }));
  const endOf = (id: string) => { const s = students.find((x) => x.id === id), k = s && enrolmentOf(s, plan.id)?.class_id; return (batches.find((b) => b.id === k) ?? (batches.length === 1 ? batches[0] : undefined))?.to ?? ''; };
  const sr = here.find((s) => s.id === r?.student);
  const calc = useMemo(() => {
    if (!sr || !r?.to || !r.leave || !r.request) return null;
    const e = enrolmentOf(sr, plan.id)!, b = refundBasis(sr, plan, invoices);
    return { ...coachingRefund({ from: e.from, to: r.to, leave: r.leave, request: r.request, course: b.course, paid: b.paid, basis: r.basis }), ...b, from: e.from };
  }, [sr, r, plan, invoices]);
  const openOf = (id?: string) => invoices.filter((i) => i.fee_plan_id === plan.id && i.client?.id === id && i.status !== 'Draft' && i.status !== 'Cancelled').reduce((s, i) => s + Math.max(receivableBalance(i), 0), 0);
  const owes = sr ? openOf(sr.id) : 0;
  const gone = students.flatMap((s) => { const f = enrolmentOf(s, plan.id)?.refund; return f ? [{ s, f }] : []; }).sort((a, b) => Number(!!a.f.paid_on) - Number(!!b.f.paid_on) || a.f.due.localeCompare(b.f.due));
  const start = () => { const id = here[0]?.id ?? ''; setR({ student: id, leave: d, request: d, to: endOf(id), basis: 'days' }); };
  const add = here.length > 0 ? <button type="button" className={controls.btnPrimary} onClick={start} data-refund-new><Plus size={16} aria-hidden="true" /> {fT('leaving')}</button>
    : <button type="button" className={controls.btnPrimary} onClick={() => go('students')}>{fT('addStudents')}</button>;
  return (
    <>
      <div className={css.tools}><PlanPick plans={plans} plan={plan} setPlan={setPlan} /><span className={css.gap} />{gone.length > 0 && add}</div>
      {!gone.length ? <EmptyState icon={Undo2} title={fT('noRefunds')} text={fT('noRefundsText')} action={add} /> : (
        <ul className={css.sheet} data-refund-list>
          {gone.map(({ s, f }) => (
            <li key={s.id} className={`${css.row} ${css.wrap}`}>
              <span className={css.lead}><Avatar name={s.name} size={32} /><span className={css.who}><strong>{s.name}</strong><span>{fT('leftOn', { d: formatDate(f.leave) })} · {f.paid_on ? mcT('paidOn', { date: formatDate(f.paid_on) }) : d > f.due ? <span className={css.alert}>{fT('payLate', { d: formatDate(f.due) })}</span> : fT('payBy', { d: formatDate(f.due) })}</span>{!f.paid_on && openOf(s.id) > 0.004 && <span>{fT('owesNow', { a: formatCurrency(openOf(s.id)) })}</span>}</span></span>
              <span className={css.meta}><strong>{formatCurrency(f.amount)}</strong></span>
              {!f.paid_on && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${fT('markPaid')}: ${s.name}`} onClick={() => attempt(notify, () => { markRefundPaid(s.id!, plan.id, d); refresh(); })}>{fT('markPaid')}</button>}
            </li>
          ))}
        </ul>
      )}
      {r && (
        <FormSheet title={fT('leaving')} onClose={() => setR(null)} label={fT('makeRefund')} hook="data-refund-issue" disabled={!calc || !(calc.amount > 0)} save={() => { if (attempt(notify, () => { issueCoachingRefund(sr!.id!, plan, { from: calc!.from, to: r.to, leave: r.leave, request: r.request, basis: r.basis }); refresh(); }, fT('refunded'))) setR(null); }}>
          <div className={desk.form}>
            <F label={mcT('student')}><SelectField className={controls.select} value={r.student} onChange={(e) => set({ student: e.target.value, to: endOf(e.target.value) })} data-refund-student>{here.map((s) => <option key={s.id} value={s.id}>{s.name}{s.class_label ? ` · ${s.class_label}` : ''}</option>)}</SelectField></F>
            <F label={mcT('leave')}><DateField className={controls.input} value={r.leave} onChange={(e) => set({ leave: e.target.value })} data-refund-leave /></F>
            <F label={mcT('request')}><DateField className={controls.input} value={r.request} onChange={(e) => set({ request: e.target.value })} /></F>
            <F label={fT('ends')}><DateField className={controls.input} value={r.to} onChange={(e) => set({ to: e.target.value })} data-refund-to /></F>
          </div>
          <div className={own.chips} role="group" aria-label={mcT('basis')}>{(['days', 'months'] as const).map((b) => <button key={b} type="button" className="chip" aria-pressed={r.basis === b} onClick={() => set({ basis: b })} data-refund-basis={b}>{mcT('basis')}: {mcT(`b.${b}`)}</button>)}</div>
          {!calc ? <p className={css.sub}>{fT('needEnd')}</p> : (
            <div className={css.panel} data-refund-calc>
              <h2>{calc.amount > 0 ? fT('giveBack', { a: formatCurrency(calc.amount) }) : fT('nothingBack')}</h2>
              <p className={css.sub}>{fT('usedLine', { u: calc.used, t: calc.total, k: fT(r.basis === 'days' ? 'kDays' : 'kMonths'), c: formatCurrency(calc.course), p: formatCurrency(calc.paid) })}{calc.bills.some((b) => Number(b.tax_amount) > 0) ? ` ${fT('gstToo')}` : ''}</p>
              {owes > 0.004 && <p className={css.sub}>{fT('unpaid', { a: formatCurrency(owes) })}</p>}
            </div>
          )}
        </FormSheet>
      )}
    </>
  );
}
