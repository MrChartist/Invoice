/**
 * R5-C1 dues, the desk's first view: one row per student (every open instalment together, the longest late first), a
 * payment that goes to the oldest fee first with its receipt to print or send, a wa.me reminder and the late fee
 * (added only on click). The list and all reminders sit in the menu.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, Check, CircleCheck, CircleCheckBig, Copy, Download, Ellipsis, FileText, MessageCircle, Percent, Printer } from 'lucide-react';
import { savePartyReceipt } from '../../lib/bill-allocation';
import { buildReceipt, receiptHtml } from '../../lib/receipts';
import { localDb } from '../../lib/localDb';
import { whatsappLink } from '../../lib/share';
import { addDaysInput, formatCurrency, formatDate } from '../../lib/utils';
import { duesCsv, feeDues } from '../../lib/institutions/fee-dues';
import { addFine } from '../../lib/institutions/fee-billing';
import { duesByStudent, spreadFee, unbilledCounts, type StudentDues } from '../../lib/institutions/fee-desk';
import { studentsOf } from '../../lib/institutions/enrolments';
import { attendanceLine } from '../../lib/services/sv-attendance'; // R10 (SV-C2): "Attendance this month: 18 / 22"
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { DateField } from '../ui/DateField';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Menu } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { ClassPick, Field as F, type FeeProps } from './fee-ui';
import { attempt, csv, feeCtx, num, printPage, today } from './ui';

const METHODS = ['UPI', 'Bank transfer', 'Cheque', 'Cash'];
const AGES = [0, 1, 31, 91] as const;
type Paid = { who: StudentDues; amount: number; date: string; slips: { id: string; no: string; html?: string }[] };

export function DuesPanel({ plans, clients, invoices, notify, refresh, go }: FeeProps) {
  const navigate = useNavigate();
  const [cls, setCls] = useState('');
  const [q, setQ] = useState('');
  const [age, setAge] = useState(0);
  const [pay, setPay] = useState<{ who: StudentDues; amount: string; date: string; method: string } | null>(null);
  const [paid, setPaid] = useState<Paid | null>(null);
  const day = today();
  const rows = useMemo(() => feeDues(invoices, clients, plans, day), [plans, clients, invoices, day]);
  const all = useMemo(() => duesByStudent(rows), [rows]);
  const enrolled = useMemo(() => clients.filter((c) => plans.some((p) => studentsOf(p.id, [c]).length)), [clients, plans]);
  // Only instalments due within ten days (or already past) ask to be billed.
  const ask = useMemo(() => plans.flatMap((p) => unbilledCounts(p, enrolled, invoices).flatMap((n, i) => (n > 0 && p.instalments[i].due_date <= addDaysInput(10, day) ? [{ p, i, n }] : []))).sort((a, b) => a.p.instalments[a.i].due_date.localeCompare(b.p.instalments[b.i].due_date))[0], [plans, enrolled, invoices, day]);
  const got = useMemo(() => { const ids = new Set(plans.map((p) => p.id)); return invoices.filter((i) => i.fee_plan_id && ids.has(i.fee_plan_id) && i.status !== 'Cancelled').reduce((s, i) => s + (Number(i.amount_paid) || 0), 0); }, [invoices, plans]);
  const hit = all.filter((s) => (!cls || s.student.class_label === cls) && `${s.student.name} ${s.student.roll_no ?? ''} ${s.student.phone ?? ''} ${s.student.guardian?.phone ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const shown = hit.filter((s) => s.days >= age);
  const labels = (s: StudentDues) => [...new Set(s.rows.map((r) => r.plan))].map((p) => `${plans.length > 1 ? `${p.name}: ` : ''}${s.rows.filter((r) => r.plan === p).map((r) => r.label).join(', ')}`).join('; ');
  const phone = (s: StudentDues) => s.student.guardian?.phone || s.student.phone;
  const text = (s: StudentDues) => iT('reminder', { who: s.student.name, what: s.rows.map((r) => `${r.plan.name}: ${r.label}`).join(', '), amount: formatCurrency(s.due), date: formatDate(s.rows[0].due_date) }) + attendanceLine(s.student.id, day);
  const head = [iT('name'), iT('rollNo'), iT('classLabel'), iT('plan'), iT('instalment'), iT('dueDate'), iT('due'), iT('days'), iT('fine'), iT('guardian'), iT('phone')];
  const amount = num(pay?.amount ?? ''), split = pay ? spreadFee(amount, pay.who.rows) : [];
  const rest = Math.round((amount - split.reduce((s, a) => s + a.amount, 0)) * 100) / 100;
  const save = () => attempt(notify, () => {
    const { who, date, method } = pay!;
    const made = savePartyReceipt({ client: { id: who.student.id, name: who.student.name }, amount, method, date, note: `Fees: ${labels(who)}`, allocations: split });
    const payments = localDb.payments.getAll();
    setPaid({ who, amount, date, slips: made.map((r) => { const inv = r.invoice_id ? localDb.invoices.getById(r.invoice_id) : null; return { id: r.id, no: r.receipt_number ?? '', html: inv ? receiptHtml(buildReceipt(inv, r, payments)) : undefined }; }) });
    setPay(null);
    refresh();
  });
  return (
    <>
      <dl className={css.figures}>
        <div><dt>{fT('owed')}</dt><dd>{formatCurrency(all.reduce((s, r) => s + r.due, 0))}</dd></div>
        <div><dt>{fT('lateSum')}</dt><dd>{formatCurrency(rows.filter((r) => r.days > 0).reduce((s, r) => s + r.due, 0))}</dd></div>
        <div><dt>{fT('owingN')}</dt><dd>{all.length} / {enrolled.length}</dd></div>
        <div><dt>{fT('collected')}</dt><dd>{formatCurrency(got)}</dd></div>
      </dl>
      {ask && <p className={css.next} data-fee-unbilled><CalendarClock size={18} aria-hidden="true" /><span style={{ flex: 1 }}>{fT('unbilled', { plan: ask.p.name, inst: ask.p.instalments[ask.i].label, d: formatDate(ask.p.instalments[ask.i].due_date), n: ask.n })}</span><button type="button" className={controls.btnPrimary} onClick={() => go('bill', ask.p.id)}>{fT('makeBills')}</button></p>}
      {!all.length ? <EmptyState icon={CircleCheck} tone="green" title={fT('allPaid')} text={fT('allPaidText')} /> : (
        <>
          <div className={css.tools}>
            <input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={fT('find')} aria-label={fT('find')} onChange={(e) => setQ(e.target.value)} />
            <ClassPick students={all.map((s) => s.student)} value={cls} on={setCls} />
            <span className={css.gap} />
            <Menu label={fT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={fT('more')} triggerClassName="btn ghost icon" items={[
              { label: fT('csv'), icon: <Download size={16} />, disabled: !shown.length, onSelect: () => csv('fee-dues.csv', duesCsv(shown.flatMap((s) => s.rows), head)) },
              { label: fT('copy'), icon: <Copy size={16} />, disabled: !shown.length, onSelect: () => void navigator.clipboard?.writeText(shown.map(text).join('\n\n')).then(() => notify(fT('copied'))) },
            ]} />
          </div>
          <div className={own.chips} role="group" aria-label={iT('fees.dues')}>{AGES.map((a) => <button key={a} type="button" className="chip" aria-pressed={age === a} onClick={() => setAge(a)}>{fT(`age.${a}`)} {hit.filter((s) => s.days >= a).length}</button>)}</div>
          {!shown.length ? <p className={css.none}>{fT('noMatch')}</p> : (
            <ul className={css.sheet} data-fee-dues>
              {shown.slice(0, 300).map((s) => {
                const fines = s.rows.filter((r) => r.fine > 0 && r.against);
                return (
                  <li key={s.student.id} className={`${css.row} ${css.wrap}`} data-fee-owes={s.student.name}>
                    <span className={css.lead}><Avatar name={s.student.name} size={32} /><span className={css.who}>
                      <strong>{s.student.name}</strong>
                      <span>{[s.student.class_label, labels(s)].filter(Boolean).join(' · ')}</span>
                      <span className={s.days > 30 ? css.alert : undefined}>{s.days === 1 ? fT('late1') : s.days > 0 ? fT('late', { n: s.days }) : fT('dueOn', { d: formatDate(s.rows[0].due_date) })}</span>
                    </span></span>
                    <span className={css.meta}><strong>{formatCurrency(s.due)}</strong></span>
                    <span className={css.acts}>
                      <a className="btn ghost sm icon" href={whatsappLink(phone(s), text(s))} target="_blank" rel="noreferrer" aria-label={`${iT('remind')}: ${s.student.name}`} title={iT('remind')}><MessageCircle size={18} aria-hidden="true" /></a>
                      <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} aria-label={`${fT('receive')}: ${s.student.name}`} onClick={() => setPay({ who: s, amount: String(s.due), date: day, method: 'UPI' })} data-fee-receive>{fT('receive')}</button>
                      <Menu label={s.student.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${fT('more')}: ${s.student.name}`} triggerClassName="btn ghost sm icon" items={[...fines.map((r) => (
                        { label: fT('lateFee', { a: formatCurrency(r.fine), inst: r.label }), icon: <Percent size={16} />, onSelect: () => attempt(notify, () => { addFine(r.plan, r.idx, r.student, r.against!, feeCtx(day), localDb.invoices.getAll()); refresh(); }, iT('saved')) }
                      )), { label: fT('statement'), icon: <FileText size={16} />, onSelect: () => navigate(`/receivables?tab=statements&party=${s.student.id}`) }]} />
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      {pay && (
        <FormSheet title={fT('receiveFrom', { who: pay.who.student.name })} onClose={() => setPay(null)} label={fT('save')} hook="data-fee-pay-save" disabled={!(amount > 0) || !pay.date} save={save}>
          <div className={desk.form}>
            <F label={iT('amount')}><input type="number" min={0} step="any" className={controls.input} value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} data-fee-pay-amount /></F>
            <F label={iT('date')}><DateField className={controls.input} value={pay.date} max={day} onChange={(e) => setPay({ ...pay, date: e.target.value })} /></F>
          </div>
          <div className={own.chips} role="group" aria-label={fT('method')}>{METHODS.map((m) => <button key={m} type="button" className="chip" aria-pressed={pay.method === m} onClick={() => setPay({ ...pay, method: m })}>{m}</button>)}</div>
          {amount > 0 && (
            <div className={css.group}><p className={css.sub}>{fT('goesTo')}</p>
              <dl className={own.sum} data-fee-split>
                {split.map((a) => <div key={a.bill_id}><dt>{a.label} · {a.ref}</dt><dd>{formatCurrency(a.amount)}</dd></div>)}
                {rest > 0 && <div><dt>{fT('advance')}</dt><dd>{formatCurrency(rest)}</dd></div>}
              </dl>
            </div>
          )}
        </FormSheet>
      )}
      {paid && (
        <Modal open onClose={() => setPaid(null)} title={paid.who.student.name} footer={<button type="button" className={controls.btnPrimary} onClick={() => setPaid(null)} data-fee-paid-close><Check size={16} aria-hidden="true" /> {fT('close')}</button>}>
          <div className={desk.stack} data-fee-paid>
            <EmptyState size="sm" icon={CircleCheckBig} tone="green" title={fT('received', { a: formatCurrency(paid.amount) })} text={fT('receivedText')} />
            <div className={desk.choices}>
              <a className={controls.btnOutline} href={whatsappLink(phone(paid.who), fT('thanks', { a: formatCurrency(paid.amount), who: paid.who.student.name, d: formatDate(paid.date), no: paid.slips.map((s) => s.no).join(', ') }))} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {fT('sendR')}</a>
              {paid.slips.map((s) => s.html && <button key={s.id} type="button" className={controls.btnOutline} onClick={() => printPage(s.html!, `${s.no.replace(/\//g, '-')}.html`)}><Printer size={16} aria-hidden="true" /> {fT('printR', { no: s.no })}</button>)}
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
