/**
 * R18-B1 bills view: a period's run (bill date, due date) with its plan (documents by kind, units already billed or
 * without a member) and "Make bills" (one batch); B4 "Special levy" (a one-off run shared by a basis, in a sheet); the
 * runs (count, total, "Undo run" with a reason) and each run's documents (open, share one at a time — no bulk sender).
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageCircle, PiggyBank, Plus, Undo2 } from 'lucide-react';
import { useT } from '../../i18n';
import { hsList, hsT } from '../../i18n/areas/society-r18a';
import { hsbT } from '../../i18n/areas/society-r18b';
import { localDb } from '../../lib/localDb';
import { addDaysInput, formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { invoiceSummaryText, whatsappLink } from '../../lib/share';
import { BASES, HEAD_KINDS, periodOf, periodRange } from '../../lib/society/hs-tariff';
import { issueRun, loadRuns, planRun, societySettings, undoRun, type RunInput } from '../../lib/society/hs-issue-io';
import type { HsBasis, HsHeadKind, SocietyRun } from '../../types/society-r18';
import { fundOf } from '../../lib/society/hs-funds';
import { loadUnits } from '../../lib/society/hs-units-save';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Field as F, NoUnits, PeriodPick, type HsViewProps } from './hs-ui';
import { numIn, periodName } from './hs-form';
import RegimeChip from './parts/RegimeChip';
import { DateField } from '../ui/DateField';
import { FormSheet } from '../ui/FormSheet';
import { Modal } from '../ui/Modal';
import { SelectField } from '../ui/SelectField';

const LEVY_BASES = BASES.filter((b) => ['per_unit', 'area_carpet', 'area_super', 'undivided_pct'].includes(b));
const added = (o: Record<string, number>) => Object.values(o).reduce((t, x) => t + x, 0);

export default function BillsView({ notify, onNewUnit, go }: HsViewProps) {
  useT();
  const s = useMemo(() => societySettings(), []);
  const day = (p: string) => { const r = periodRange(p); return r ? `${r.from.slice(0, 8)}${String(Math.min(28, Math.max(1, s.bill_day ?? 1))).padStart(2, '0')}` : todayInput(); };
  const dueOf = (d: string) => addDaysInput(s.due_days ?? 15, d);
  const dated = (p: string): RunInput => ({ period: p, date: day(p), due: dueOf(day(p)) });
  const [input, setInput] = useState<RunInput>(() => dated(periodOf(todayInput(), s.cycle)));
  const [levy, setLevy] = useState<RunInput | null>(null);
  const [undo, setUndo] = useState<{ run: SocietyRun; reason: string } | null>(null);
  const [open, setOpen] = useState<SocietyRun | null>(null);
  const [tick, setTick] = useState(0);
  const plan = useMemo(() => { void tick; return planRun(input, ''); }, [tick, input]);
  const levyPlan = useMemo(() => (levy && levy.levy!.total > 0 ? planRun(levy, '') : null), [levy]);
  const runs = useMemo(() => { void tick; return loadRuns().sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at)); }, [tick]);
  const docs = useMemo(() => (open ? localDb.invoices.getAll().filter((i) => i.hs?.run_id === open.id) : []), [open]);
  const act = (fn: () => string) => { try { notify(fn()); setTick((t) => t + 1); return true; } catch (e) { notify((e as Error).message, 'error'); return false; } };
  const n = (r: string) => plan.skipped.filter((x) => x.reason === r).map((x) => x.code);
  const billed = n('billed').length, total = plan.bills.length;
  const lv = (o: Partial<NonNullable<SocietyRun['levy']>>) => setLevy((x) => ({ ...x!, levy: { ...x!.levy!, ...o } }));
  const issue = (r: RunInput) => act(() => { const x = issueRun(r); return [hsbT('issued', { n: x.invoices.length }), x.held ? hsbT('held', { n: x.held }) : ''].filter(Boolean).join(' '); });
  if (!runs.length && !loadUnits().length) return <NoUnits onNew={onNewUnit!} />;
  const dates = (r: RunInput, on: (o: Partial<RunInput>) => void) => (
    <>
      <F label={hsbT('billDate')}><DateField className={controls.input} value={r.date} onChange={(e) => on({ date: e.target.value })} data-hs-bill-date /></F>
      <F label={hsbT('due')}><DateField className={controls.input} value={r.due} onChange={(e) => on({ due: e.target.value })} data-hs-due /></F>
    </>
  );
  return (
    <section className={css.desk} data-hs-bills>
      <section className={css.panel} data-hs-planned={total} data-hs-already={billed}>
        <h2>{total ? hsbT('ready', { n: total, a: formatCurrency(added(plan.totals)) }) : billed ? hsbT('allBilled', { p: periodName(input.period) }) : hsbT('nothing')}</h2>
        <p className={css.sub}>
          {total > 0 && hsbT('planned', { b: plan.counts.bos, t: plan.counts.tax, p: plan.counts.plain, o: plan.counts.outsider })}
          {billed > 0 && ` ${hsbT('billed', { n: billed })}`}
          {plan.commercial.length > 0 && ` ${hsbT('commercial', { u: plan.commercial.join(', ') })}`}
          {!total && !billed && hsbT('nothingText')}
        </p>
        {n('owner').length > 0 && <p className={css.sub}><span className={css.alert}>{hsbT('noOwner', { n: n('owner').join(', ') })}</span></p>}
        <div className={desk.form}>
          <PeriodPick value={input.period} cycle={s.cycle} onChange={(p) => setInput(dated(p))} hook="data-hs-run-period" />
          {dates(input, (o) => setInput({ ...input, ...o }))}
        </div>
        <div className={css.tools}>
          <button type="button" className={controls.btnPrimary} disabled={!total} data-hs-run onClick={() => issue(input)}>{hsbT('run')}</button>
          {!total && !billed && <button type="button" className={controls.btnOutline} onClick={() => go!('heads')}>{hsT('heads')}</button>}
          <button type="button" className={controls.btnOutline} onClick={() => { const d = todayInput(); setLevy({ period: d.slice(0, 7), date: d, due: dueOf(d), levy: { name: '', kind: 'major_repair', basis: 'area_carpet', total: 0 } }); }} data-hs-levy-new><Plus size={16} aria-hidden="true" /> {hsbT('levy')}</button>
        </div>
      </section>
      {!s.funds && (s.heads ?? []).some((h) => h.active !== false && fundOf(h.kind)) && <p className={css.next}><PiggyBank size={18} aria-hidden="true" /><span style={{ flex: 1 }}>{hsbT('fundsFirst')}</span><button type="button" className={controls.btnOutline} onClick={() => go!('funds')}>{hsbT('setUp')}</button></p>}
      {runs.length > 0 && (
        <section className={css.group}><h2>{hsbT('runs')}</h2>
          <ul className={css.sheet} data-hs-runs>
            {runs.map((r) => (
              <li key={r.id} className={css.row} data-hs-run-row={r.period}>
                <button type="button" className={css.open} onClick={() => setOpen(r)}><span className={css.who}>
                  <strong>{r.levy?.name ?? periodName(r.period)}</strong>
                  <span>{r.undone ? `${hsbT('undone')}: ${r.undone.reason}` : `${hsbT('billsN', { n: added(r.counts) })} · ${formatDate(r.date)}`}</span>
                </span><span className={css.meta}><strong>{formatCurrency(added(r.totals))}</strong></span></button>
                {!r.undone && <button type="button" className="btn ghost sm icon" data-hs-undo aria-label={`${hsbT('undo')}: ${r.levy?.name ?? periodName(r.period)}`} title={hsbT('undo')} onClick={() => setUndo({ run: r, reason: '' })}><Undo2 size={18} aria-hidden="true" /></button>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {open && (
        <Modal open onClose={() => setOpen(null)} title={open.levy?.name ?? periodName(open.period)}>
          <ul className={css.sheet} data-hs-run-docs>
            {docs.map((i) => (
              <li key={i.id} className={css.row} data-hs-doc={i.hs?.unit?.code}>
                <span className={css.who}><strong>{i.hs?.unit?.code} · {i.client?.name}</strong><span><Link to={`/invoice/${i.id}`}>{i.invoice_number || i.status}</Link> <RegimeChip regime={i.hs?.regime} /></span></span>
                <span className={css.meta}><strong>{formatCurrency(i.total ?? 0)}</strong></span>
                {i.status !== 'Cancelled' && <a className="btn ghost sm icon" href={whatsappLink(i.client?.phone, invoiceSummaryText(i))} target="_blank" rel="noreferrer" aria-label={`${hsbT('share')}: ${i.hs?.unit?.code}`} title={hsbT('share')}><MessageCircle size={18} aria-hidden="true" /></a>}
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {undo && (
        <FormSheet title={hsbT('undo')} onClose={() => setUndo(null)} disabled={!undo.reason.trim()} label={hsbT('undo')} hook="data-hs-undo-go" save={() => act(() => { undoRun(undo.run.id, undo.reason); return hsbT('undone'); }) && setUndo(null)}>
          <p className={css.sub}>{hsbT('undoWhy', { n: added(undo.run.counts) })}</p>
          <F label={hsbT('reason')}><input className={controls.input} value={undo.reason} onChange={(e) => setUndo({ ...undo, reason: e.target.value })} data-hs-reason /></F>
        </FormSheet>
      )}
      {levy && (
        <FormSheet title={hsbT('levy')} onClose={() => setLevy(null)} disabled={!levy.levy!.name.trim() || !levyPlan?.bills.length} label={hsbT('runLevy')} hook="data-hs-run-levy" save={() => issue(levy) && setLevy(null)}>
          <div className={desk.form} data-hs-levy>
            <F label={hsbT('levyName')}><input className={controls.input} value={levy.levy!.name} onChange={(e) => lv({ name: e.target.value })} /></F>
            <F label={hsbT('levyTotal')}><input type="number" min={0} className={controls.input} value={levy.levy!.total || ''} onChange={(e) => lv({ total: numIn(e.target.value) ?? 0 })} /></F>
            <F label={hsbT('splitBy')}><SelectField className={controls.select} value={levy.levy!.basis} onChange={(e) => lv({ basis: e.target.value as HsBasis })}>{LEVY_BASES.map((b) => <option key={b} value={b}>{hsList('bases', BASES, b)}</option>)}</SelectField></F>
            <F label={hsT('kind')}><SelectField className={controls.select} value={levy.levy!.kind} onChange={(e) => lv({ kind: e.target.value as HsHeadKind })}>{HEAD_KINDS.map((k) => <option key={k} value={k}>{hsList('kinds', HEAD_KINDS, k)}</option>)}</SelectField></F>
            {dates(levy, (o) => setLevy({ ...levy, ...o, ...(o.date ? { period: o.date.slice(0, 7) } : {}) }))}
          </div>
          {levyPlan && <p className={css.sub}>{hsbT('ready', { n: levyPlan.bills.length, a: formatCurrency(added(levyPlan.totals)) })}</p>}
        </FormSheet>
      )}
    </section>
  );
}
