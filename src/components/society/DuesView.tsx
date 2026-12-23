/**
 * R18-C dues view (`&view=dues`): every unit's open dues on a date — months overdue, billed interest still open,
 * interest to date, the last promise (R2-A4) — filtered by wing / ageing (or the units that owe nothing); per unit a
 * receipt split interest first (editable), an interest waiver (financial credit note with the GB resolution), a dues
 * certificate (logged on the unit), a transfer of membership, the member statement (Receivables) and a WhatsApp
 * reminder in the society wording. The notice-board list prints unit and amount only. Working papers — verify with your CA.
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRightLeft, CalendarClock, CircleCheck, Ellipsis, FileCheck, FileText, MessageCircle, MessageSquareText, Percent, Printer } from 'lucide-react';
import { useT } from '../../i18n';
import { hsT } from '../../i18n/areas/society-r18a';
import { hscT } from '../../i18n/areas/society-r18c';
import { localDb } from '../../lib/localDb';
import { formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { wingsOf } from '../../lib/society/hs-units';
import { addMember } from '../../lib/society/hs-units-save';
import { periodOf } from '../../lib/society/hs-tariff';
import { loadRuns, societySettings } from '../../lib/society/hs-issue-io';
import { issueCertificate, loadDues, printText, receiptSplit, recordUnitReceipt, reminderLink, transferMembership, applySocietyWording, waiveInterest, type DuesLine } from '../../lib/society/hs-dues-io';
import controls from '../../styles/controls.module.css';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Menu } from '../ui/Menu';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Field as F, NoUnits, type HsViewProps } from './hs-ui';
import { numIn, periodName } from './hs-form';
import { DateField } from '../ui/DateField';
import { SelectField } from '../ui/SelectField';

type Mode = 'receipt' | 'cert' | 'transfer' | 'waive';
const METHODS = ['UPI', 'Bank transfer', 'Cheque', 'Cash'];
const AGES = [[0, 'owing'], [1, 'm1'], [3, 'm3'], [-1, 'clear']] as const;

export default function DuesView({ notify, onNewUnit, go }: HsViewProps) {
  useT();
  const navigate = useNavigate();
  const today = todayInput();
  const [asOf, setAsOf] = useState(today);
  const [wing, setWing] = useState('');
  const [q, setQ] = useState('');
  const [age, setAge] = useState(0);
  const [tick, setTick] = useState(0);
  const [sel, setSel] = useState<{ l: DuesLine; mode: Mode } | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const [split, setSplit] = useState<{ bill_id: string; ref: string; amount: number }[]>([]);
  const all = useMemo(() => { void tick; return loadDues(asOf); }, [asOf, tick]);
  const clients = useMemo(() => { void tick; return localDb.clients.getAll(); }, [tick]);
  const period = periodOf(today, societySettings().cycle);
  const unbilled = useMemo(() => !loadRuns().some((r) => !r.undone && !r.levy && r.period === period), [period]);
  const owes = (l: DuesLine) => l.open > 0.004;
  const fits = (l: DuesLine, a: number) => (a < 0 ? !owes(l) : owes(l) && l.months >= a);
  const hit = all.filter((l) => (!wing || l.unit.wing === wing) && `${l.unit.code} ${l.member?.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const lines = hit.filter((l) => fits(l, age));
  const sum = (k: 'open' | 'accrued') => formatCurrency(all.reduce((t, l) => t + l[k], 0));
  const v = (k: string) => f[k] ?? '';
  const set = (k: string, x: string) => setF((o) => ({ ...o, [k]: x }));
  const act = (fn: () => string, keep?: boolean) => { try { const m = fn(); if (m) notify(m); setTick((t) => t + 1); if (!keep) setSel(null); } catch (e) { notify((e as Error).message, 'error'); } };
  const share = (id: string, amount: string, date: string) => { const n = numIn(amount) ?? 0; setSplit(n > 0 ? receiptSplit(id, n, date || asOf) : []); };
  const open = (l: DuesLine, mode: Mode) => {
    const amount = mode === 'receipt' && owes(l) ? String(l.open) : mode === 'waive' ? String(l.billed || '') : '';
    setSel({ l, mode }); setF({ date: asOf, amount, method: 'UPI' });
    if (mode === 'receipt') share(l.unit.id, amount, asOf);
  };
  const wings = wingsOf(all.map((l) => l.unit));
  if (!all.length) return <NoUnits onNew={onNewUnit!} />;
  const id = sel?.l.unit.id ?? '', mode = sel?.mode;
  const save: Record<Mode, () => void> = {
    receipt: () => act(() => { recordUnitReceipt(id, numIn(v('amount')) ?? 0, v('date'), v('method'), split); return hscT('saved'); }),
    waive: () => act(() => { waiveInterest(id, numIn(v('amount')) ?? 0, v('reason'), v('res'), v('date')); return hscT('waived'); }),
    transfer: () => act(() => {
      const name = v('to').trim(), old = clients.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id, settled = v('settled') === '1';
      if (name && !old && owes(sel!.l) && !settled) throw new Error(hscT('e_dues')); // before a member is created
      transferMembership(id, { date: v('date'), to_id: old ?? (name ? addMember(name) : ''), premium: numIn(v('premium')), dues_settled: settled });
      return hscT('done');
    }),
    cert: () => (v('cert') ? printText(hscT('cert'), [v('cert')]) : act(() => { set('cert', issueCertificate(id, asOf)); return ''; }, true)),
  };
  return (
    <section className={css.desk} data-hs-dues>
      <dl className={css.figures}>
        <div><dt>{hscT('open')}</dt><dd>{sum('open')}</dd></div>
        <div><dt>{hscT('owingN')}</dt><dd>{all.filter(owes).length} / {all.length}</dd></div>
        <div><dt>{hscT('m3')}</dt><dd>{all.filter((l) => fits(l, 3)).length}</dd></div>
        <div><dt>{hscT('accrued')}</dt><dd>{sum('accrued')}</dd></div>
      </dl>
      {unbilled && <p className={css.next}><CalendarClock size={18} aria-hidden="true" /><span style={{ flex: 1 }}>{hscT('unbilled', { p: periodName(period) })}</span><button type="button" className={controls.btnPrimary} onClick={() => go!('bills')}>{hscT('makeBills')}</button></p>}
      <div className={own.foot}>
        <div className={own.grow} style={{ flexBasis: '20rem' }}><input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={hsT('find')} aria-label={hsT('find')} onChange={(e) => setQ(e.target.value)} /></div>
        <div className={own.modes} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(7rem, 1fr))', flex: '0 1 19rem' }}>
        {wings.length > 1 && <F label={hsT('wing')}><SelectField className={controls.select} value={wing} onChange={(e) => setWing(e.target.value)}><option value="">{hsT('all')}</option>{wings.map((w) => <option key={w}>{w}</option>)}</SelectField></F>}
        <F label={hscT('asOf')}><DateField className={controls.input} value={asOf} onChange={(e) => setAsOf(e.target.value)} data-hs-asof /></F>
        </div>
        <Menu label={hsT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={hsT('more')} triggerClassName="btn ghost icon" items={[
          { label: hscT('notice'), icon: <Printer size={16} />, disabled: !lines.length, onSelect: () => printText(hscT('notice'), lines.map((l) => `${l.unit.code}: ${formatCurrency(l.open)}`)) },
          { label: hscT('wording'), icon: <MessageSquareText size={16} />, onSelect: () => act(() => { applySocietyWording(); return hscT('worded'); }) },
        ]} />
      </div>
      <div className={own.chips} role="group" aria-label={hscT('overdue')}>{AGES.map(([a, k]) => <button key={a} type="button" className="chip" aria-pressed={age === a} onClick={() => setAge(a)}>{hscT(k)} {hit.filter((l) => fits(l, a)).length}</button>)}</div>
      {!lines.length ? <EmptyState size="sm" icon={CircleCheck} tone="green" title={hscT(age < 0 ? 'noneClear' : 'none')} /> : (
        <ul className={css.sheet}>
          {lines.slice(0, 300).map((l) => (
            <li key={l.unit.id} className={`${css.row} ${css.wrap}`} data-hs-due={l.unit.code} data-hs-open={l.open}>
              <span className={css.lead}><Avatar name={l.member?.name || l.unit.code} size={32} /><span className={css.who}>
                <strong>{l.unit.code} · {l.member?.name ?? hscT('noMember')}</strong>
                <span>{l.months > 0 ? <span className={l.months >= 3 ? css.alert : undefined}>{hscT('late', { n: l.months })}</span> : owes(l) ? hscT('notLate') : hscT('paidUp')}{l.billed + l.accrued > 0 ? ` · ${hscT('withInt', { a: formatCurrency(l.billed + l.accrued) })}` : ''}</span>
                {l.promise && <span>{hscT('promise')}: {l.promise}</span>}
              </span></span>
              <span className={css.meta}><strong>{formatCurrency(l.open)}</strong></span>
              <span className={css.acts}>
                {l.first && <a className="btn ghost sm icon" href={reminderLink(l)} target="_blank" rel="noreferrer" aria-label={`${hscT('remind')}: ${l.unit.code}`} title={hscT('remind')}><MessageCircle size={18} aria-hidden="true" /></a>}
                {owes(l) && <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} data-hs-act="receipt" aria-label={`${hscT('receipt')}: ${l.unit.code}`} onClick={() => open(l, 'receipt')}>{hscT('receipt')}</button>}
                <Menu label={l.unit.code} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${hsT('more')}: ${l.unit.code}`} triggerClassName="btn ghost sm icon" items={[
                  { label: hscT('cert'), icon: <FileCheck size={16} />, onSelect: () => open(l, 'cert') },
                  { label: hscT('transfer'), icon: <ArrowRightLeft size={16} />, onSelect: () => open(l, 'transfer') },
                  { label: hscT('waive'), icon: <Percent size={16} />, disabled: !(l.billed > 0), onSelect: () => open(l, 'waive') },
                  { label: hscT('statement'), icon: <FileText size={16} />, disabled: !l.member?.id, onSelect: () => navigate(`/receivables?tab=statements&party=${l.member!.id}`) },
                ]} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {sel && mode && (
        <FormSheet title={`${hscT(mode)}: ${sel.l.unit.code}`} onClose={() => setSel(null)} hook={`data-hs-save-${mode}`} save={save[mode]} close={mode === 'cert' && v('cert') ? hscT('close') : undefined}
          label={mode === 'receipt' ? hscT('save') : mode === 'cert' ? hscT(v('cert') ? 'print' : 'issue') : hscT(mode)} disabled={(mode === 'receipt' || mode === 'waive') && !((numIn(v('amount')) ?? 0) > 0)}>
          <div className={desk.stack} data-hs-form={mode}>
            <p className={css.sub}>{sel.l.member?.name} · {hscT('open')} {formatCurrency(sel.l.open)}</p>
            {mode !== 'cert' && (
              <div className={desk.form}>
                {mode === 'transfer' ? (
                  <>
                    <datalist id="hs-buyers">{clients.map((c) => <option key={c.id} value={c.name} />)}</datalist>
                    <F label={hscT('to')}><input className={controls.input} list="hs-buyers" value={v('to')} onChange={(e) => set('to', e.target.value)} /></F>
                    <F label={hscT('premium')}><input type="number" min={0} className={controls.input} value={v('premium')} onChange={(e) => set('premium', e.target.value)} /></F>
                  </>
                ) : <F label={hscT('amount')}><input type="number" min={0} className={controls.input} value={v('amount')} onChange={(e) => { set('amount', e.target.value); if (mode === 'receipt') share(id, e.target.value, v('date')); }} data-hs-amount /></F>}
                <F label={hscT('date')}><DateField className={controls.input} value={v('date')} onChange={(e) => { set('date', e.target.value); if (mode === 'receipt') share(id, v('amount'), e.target.value); }} /></F>
              </div>
            )}
            {mode === 'receipt' && (
              <>
                <div className={own.chips} role="group" aria-label={hscT('method')}>{METHODS.map((m) => <button key={m} type="button" className="chip" aria-pressed={v('method') === m} onClick={() => set('method', m)}>{m}</button>)}</div>
                {split.length > 0 && <><p className={css.sub}>{hscT('alloc')}</p><div className={desk.form}>{split.map((a, k) => <F key={a.bill_id} label={a.ref}><input type="number" className={controls.input} value={a.amount} data-hs-split={a.ref} onChange={(e) => setSplit((s) => s.map((x, j) => (j === k ? { ...x, amount: numIn(e.target.value) ?? 0 } : x)))} /></F>)}</div></>}
              </>
            )}
            {mode === 'waive' && <div className={desk.form}><F label={hscT('reason')}><input className={controls.input} value={v('reason')} onChange={(e) => set('reason', e.target.value)} /></F><F label={hscT('resolution')}><input className={controls.input} value={v('res')} onChange={(e) => set('res', e.target.value)} /></F></div>}
            {mode === 'transfer' && owes(sel.l) && <label className={controls.check}><input type="checkbox" checked={v('settled') === '1'} onChange={(e) => set('settled', e.target.checked ? '1' : '')} /> {hscT('settled')}</label>}
            {mode === 'cert' && <p className={v('cert') ? css.picked : css.sub} data-hs-cert={v('cert') ? '' : undefined}>{v('cert') || hscT('certWhy', { d: formatDate(asOf) })}</p>}
          </div>
        </FormSheet>
      )}
    </section>
  );
}
