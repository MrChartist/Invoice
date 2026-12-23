/**
 * Fees → Bills (R5-C1): the next instalment with someone still to bill is ready as the view opens; one button makes
 * every bill in one batch. Below, the runs made earlier: their bills, share one at a time, or cancel the run.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, Undo2 } from 'lucide-react';
import type { FeeRun } from '../../types/institutions-r5';
import { studentsOf } from '../../lib/institutions/enrolments';
import { issueFeeRun, loadFeeRuns, planFeeRun, undoFeeRun } from '../../lib/institutions/fee-billing';
import { stillHere, unbilledCounts } from '../../lib/institutions/fee-desk';
import { getTable } from '../../lib/storage';
import { invoiceSummaryText, whatsappLink } from '../../lib/share';
import { formatCurrency, formatDate } from '../../lib/utils';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { DateField } from '../ui/DateField';
import { FormSheet } from '../ui/FormSheet';
import { Modal } from '../ui/Modal';
import { SelectField } from '../ui/SelectField';
import { ClassPick, Field as F, PlanPick, type FeeProps } from './fee-ui';
import { attempt, feeCtx, today } from './ui';

export function FeeBills({ plans, plan, setPlan, clients, invoices, notify, refresh, go }: FeeProps) {
  const everyone = useMemo(() => studentsOf(plan.id, clients), [plan.id, clients]);
  const [idx, setIdx] = useState(() => Math.max(0, unbilledCounts(plan, everyone, invoices).findIndex((n) => n > 0)));
  const [cls, setCls] = useState('');
  const [date, setDate] = useState(today());
  const [open, setOpen] = useState<FeeRun | null>(null);
  const [undo, setUndo] = useState<{ run: FeeRun; why: string } | null>(null);
  const inst = plan.instalments[idx] ?? plan.instalments[0];
  const students = everyone.filter((s) => !cls || s.class_label === cls);
  const here = students.filter((s) => stillHere(s, plan.id));
  const run = useMemo(() => (date ? planFeeRun(plan, idx, everyone.filter((s) => (!cls || s.class_label === cls) && stillHere(s, plan.id)), invoices, feeCtx(date)) : { drafts: [], skipped: [] }), [plan, idx, cls, everyone, invoices, date]);
  const runs = useMemo(() => { void invoices; return loadFeeRuns().filter((r) => !r.undone).reverse(); }, [invoices]);
  const n = run.drafts.length, bos = run.drafts.filter((d) => d.record.doc_type === 'BILL_OF_SUPPLY').length;
  const billed = run.skipped.filter((s) => s.reason === 'billed').length, gone = students.length - here.length;
  const nameOf = (r: FeeRun) => { const p = plans.find((x) => x.id === r.plan_id); return [p?.name, p?.instalments[r.instalment]?.label].filter(Boolean).join(', '); };
  const docsOf = (r: FeeRun) => { const ids = new Set(getTable<{ id: string; invoice_ids?: string[] }>('batch_runs').find((b) => b.id === r.batch_run_id)?.invoice_ids ?? []); return invoices.filter((i) => ids.has(i.id)); };
  return (
    <>
      <div className={css.tools}><PlanPick plans={plans} plan={plan} setPlan={setPlan} /><ClassPick students={everyone} value={cls} on={setCls} /></div>
      <section className={css.panel} data-fee-run-preview={n}>
        <h2>{n ? fT('ready', { n, a: formatCurrency(run.drafts.reduce((s, d) => s + (d.record.total ?? 0), 0)) }) : billed ? fT('allBilled', { inst: inst.label }) : fT('nothing')}</h2>
        <p className={css.sub}>{[bos > 0 ? fT('nBos', { n: bos }) : '', n > bos ? fT('nTax', { n: n - bos }) : '', billed > 0 && n > 0 ? fT('skipped', { n: billed }) : '', gone > 0 ? fT('gone', { n: gone }) : '', !n && !billed ? fT('nothingText') : ''].filter(Boolean).join(' · ')}</p>
        <div className={desk.form}>
          <F label={iT('instalment')}><SelectField className={controls.select} value={idx} onChange={(e) => setIdx(+e.target.value)} data-fee-inst>{plan.instalments.map((x, i) => <option key={i} value={i}>{x.label}, {formatDate(x.due_date)}</option>)}</SelectField></F>
          <F label={iT('date')}><DateField className={controls.input} value={date} onChange={(e) => setDate(e.target.value)} /></F>
        </div>
        {!n && !billed ? <button type="button" className={controls.btnPrimary} onClick={() => go('students')}>{fT('addStudents')}</button>
          : <button type="button" className={controls.btnPrimary} disabled={!n} data-fee-issue onClick={() => attempt(notify, () => { const r = issueFeeRun(plan, idx, run, date); notify(fT('made', { n: r.invoices.length })); refresh(); })}>{n ? fT('makeN', { n }) : fT('makeBills')}</button>}
      </section>
      {runs.length > 0 && (
        <section className={css.group}><h2>{fT('runs')}</h2>
          <ul className={css.sheet} data-fee-runs>
            {runs.map((r) => (
              <li key={r.id} className={css.row}>
                <button type="button" className={css.open} onClick={() => setOpen(r)}>
                  <span className={css.who}><strong>{nameOf(r)}</strong><span>{fT('billsN', { n: r.student_ids.length })} · {formatDate(r.date)}</span></span>
                  <span className={css.meta}><strong>{formatCurrency(docsOf(r).reduce((s, i) => s + (i.status === 'Cancelled' ? 0 : i.total ?? 0), 0))}</strong></span>
                </button>
                <button type="button" className="btn ghost sm icon" aria-label={`${iT('undo')}: ${nameOf(r)}`} title={iT('undo')} onClick={() => setUndo({ run: r, why: '' })} data-fee-undo><Undo2 size={18} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={nameOf(open)}>
          <ul className={`${css.sheet} ${css.inset}`} data-fee-run-docs>
            {docsOf(open).map((i) => (
              <li key={i.id} className={css.row}>
                <span className={css.who}><strong>{i.client?.name}</strong><span><Link to={`/invoice/${i.id}`}>{i.invoice_number || i.status}</Link></span></span>
                <span className={css.meta}><strong>{formatCurrency(i.total ?? 0)}</strong></span>
                {i.status !== 'Cancelled' && <a className="btn ghost sm icon" href={whatsappLink(i.client?.guardian?.phone || i.client?.phone, invoiceSummaryText(i))} target="_blank" rel="noreferrer" aria-label={`${fT('shareBill')}: ${i.client?.name}`} title={fT('shareBill')}><MessageCircle size={18} aria-hidden="true" /></a>}
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {undo && (
        <FormSheet title={fT('undoTitle')} onClose={() => setUndo(null)} disabled={!undo.why.trim()} label={fT('undoTitle')} hook="data-fee-undo-go" save={() => { if (attempt(notify, () => { undoFeeRun(undo.run.id, undo.why); refresh(); }, fT('undone'))) setUndo(null); }}>
          <p className={css.sub}>{nameOf(undo.run)}. {fT('undoWhy', { n: docsOf(undo.run).length })}</p>
          <F label={iT('reason')}><input className={controls.input} value={undo.why} onChange={(e) => setUndo({ ...undo, why: e.target.value })} data-fee-undo-why /></F>
        </FormSheet>
      )}
    </>
  );
}
