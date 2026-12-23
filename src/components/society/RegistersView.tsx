/**
 * R18-D3 / D4 registers view (`&view=registers`): the List of members (MH Form J; elsewhere a register of members),
 * the I register (MH), the share and nomination registers — printed (`escHtml`), State-labelled — with each member's
 * admission date, share certificate and nominees edited on the unit; the audit tracker per FY (due date from the State
 * row or typed, status, bell notices); and the income-tax working paper (mutual / non-mutual, deduction lines by date).
 * Working papers — verify with your CA.
 */
import { useMemo, useState } from 'react';
import { Pencil, Printer } from 'lucide-react';
import { useT } from '../../i18n';
import { hsT } from '../../i18n/areas/society-r18a';
import { hsdT } from '../../i18n/areas/society-r18d';
import { localDb } from '../../lib/localDb';
import { formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { fyStartYearOf } from '../../lib/books';
import { auditDue, auditStatus, memberRows, nomineesText, parseNominees } from '../../lib/society/hs-registers';
import { itaxFigures, saveAudit } from '../../lib/society/hs-books-io';
import { printText } from '../../lib/society/hs-dues-io';
import { stateRule } from '../../lib/society/hs-tariff';
import { loadUnits, saveUnit } from '../../lib/society/hs-units-save';
import { readSocietySettings } from '../../lib/society/hs-settings';
import type { HsAudit } from '../../types/society-r18';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { FormSheet } from '../ui/FormSheet';
import { Field as F, NoUnits, type HsViewProps } from './hs-ui';
import { SelectField } from '../ui/SelectField';
import { DateField } from '../ui/DateField';

type Reg = 'j' | 'iReg' | 'share' | 'nomination';

export default function RegistersView({ notify, onNewUnit }: HsViewProps) {
  useT();
  const today = todayInput();
  const [tick, setTick] = useState(0);
  const s = useMemo(() => { void tick; return readSocietySettings(); }, [tick]);
  const rule = stateRule(s.state, today, s.confirmed);
  const formJ = rule?.registers === 'form_j';
  const units = useMemo(() => { void tick; return loadUnits(); }, [tick]);
  const rows = useMemo(() => memberRows(units, localDb.clients.getAll()), [units]);
  const [reg, setReg] = useState<Reg>('j');
  const [edit, setEdit] = useState<{ id: string; admitted: string; cert: string; nom: string } | null>(null);
  const fy0 = fyStartYearOf(today) - 1;
  const [fy, setFy] = useState(`${fy0}-${String(fy0 + 1).slice(2)}`);
  const a: HsAudit = s.audit?.find((x) => x.fy === fy) ?? { fy };
  const [au, setAu] = useState<HsAudit | null>(null);
  const due = auditDue(a, rule?.audit_due_months ?? null), st = auditStatus(a, due, today);
  const tx = useMemo(() => itaxFigures(Number(fy.slice(0, 4))), [fy]);
  const act = (fn: () => void) => { try { fn(); notify(hsdT('saved')); setTick((t) => t + 1); } catch (e) { notify((e as Error).message, 'error'); } };
  const line = (r: (typeof rows)[number]) => reg === 'share' ? `${r.no}. ${r.name}: ${r.unit}, ${r.cert ?? ''}` : reg === 'nomination' ? `${r.no}. ${r.name}: ${r.unit}, ${nomineesText(r.nominees)}` : `${r.no}. ${r.name}: ${r.unit}, ${r.admitted ?? ''}, ${r.cert ?? ''}${reg === 'iReg' ? `, ${hsdT('transfers')}: ${r.transfers}` : ''}`;
  const label = (k: Reg) => (k === 'j' ? (formJ ? hsdT('j') : hsdT('members')) : hsdT(k));
  const field = (k: keyof HsAudit) => hsdT(({ appointed_on: 'appointed', due_on: 'dueOn', report_on: 'report', rectified_on: 'rectified' } as const)[k as 'due_on']);
  const years = Array.from({ length: 5 }, (_, k) => fy0 + 1 - k).map((y) => `${y}-${String(y + 1).slice(2)}`);
  if (!units.length) return <NoUnits onNew={onNewUnit!} />;
  return (
    <section className={css.desk} data-hs-registers>
      <div className={css.tools}>
        <div className={own.chips} role="group" aria-label={hsdT('registers')} data-hs-reg>{(['j', ...(formJ ? ['iReg'] : []), 'share', 'nomination'] as Reg[]).map((k) => <button key={k} type="button" className="chip" aria-pressed={reg === k} onClick={() => setReg(k)}>{label(k)}</button>)}</div>
        <span className={css.gap} />
        <button type="button" className={controls.btnPrimary} data-hs-print-reg onClick={() => printText(label(reg), rows.map(line))}><Printer size={16} aria-hidden="true" /> {hsdT('print')}</button>
      </div>
      {rows.length === 0 ? <p className={css.none}>{hsdT('noMembers')}</p> : (
        <ul className={css.sheet} data-hs-members={rows.length}>
          {rows.map((r) => (
            <li key={r.id} className={css.row}><Avatar name={r.name} size={32} />
              <span className={css.who}><strong>{r.name}</strong><span>{hsdT('no')} {r.no} · {r.unit}{r.admitted ? ` · ${hsdT('admitted')} ${formatDate(r.admitted)}` : ''}</span><span>{[r.cert ? `${hsdT('cert')} ${r.cert}` : '', (r.nominees ?? []).map((x) => `${x.name} ${x.share_pct}%${x.relation ? ` (${x.relation})` : ''}`).join(', ') || (reg === 'nomination' ? hsdT('noNominee') : '')].filter(Boolean).join(' · ')}</span></span>
              <button type="button" className="btn ghost sm icon" aria-label={`${hsT('edit')}: ${r.name}`} title={hsT('edit')} onClick={() => setEdit({ id: r.id, admitted: r.admitted ?? '', cert: r.cert ?? '', nom: nomineesText(r.nominees) })}><Pencil size={18} aria-hidden="true" /></button></li>
          ))}
        </ul>
      )}
      <section className={css.group}>
        <div className={css.tools}><h2>{hsdT('audit')}</h2><span className={css.gap} /><SelectField className={controls.select} aria-label={hsdT('fy')} style={{ width: '9rem' }} value={fy} onChange={(e) => setFy(e.target.value)}>{years.map((y) => <option key={y} value={y}>FY {y}</option>)}</SelectField></div>
        <ul className={css.sheet}><li className={css.row} data-hs-audit={st.code}>
          <span className={css.who}><strong>{a.auditor || hsdT('noAuditor')}</strong><span>{a.report_on ? `${hsdT('report')} ${formatDate(a.report_on)}` : due ? `${hsdT('dueOn')} ${formatDate(due)}` : ''}</span></span>
          <span className={css.meta}>{st.code && <span className={st.code === 'sOver' ? css.alert : undefined}>{hsdT(st.code, { n: st.n ?? 0 })}</span>}</span>
          <button type="button" className="btn ghost sm icon" aria-label={`${hsT('edit')}: ${hsdT('audit')}`} title={hsT('edit')} onClick={() => setAu({ ...a, due_on: a.due_on ?? (due || undefined) })} data-hs-audit-edit><Pencil size={18} aria-hidden="true" /></button>
        </li></ul>
      </section>
      <section className={css.group} data-hs-itax><h2>{hsdT('itax')}</h2>
        <ul className={css.sheet}>
          <li className={css.row}><span className={css.who}><strong>{hsdT('mutual')}</strong></span><span className={css.meta}><strong>{formatCurrency(tx.mutual)}</strong></span></li>
          <li className={css.row}><span className={css.who}><strong>{hsdT('nonMutual')}</strong></span><span className={css.meta}><strong>{formatCurrency(round(tx.outsider + tx.other))}</strong></span></li>
          {tx.rule?.lines.map((l) => <li key={l.code} className={css.row}><span className={css.who}><strong>Sec {l.code} ({tx.rule!.act})</strong><span>{l.text}{l.cap ? ` (up to ${formatCurrency(l.cap)})` : ''}</span></span></li>)}
        </ul>
        <p className={css.sub}>{tx.rule ? `${hsdT('bank')} ` : ''}{hsdT('tdsNote')} {hsdT('wp')}</p>
      </section>
      {edit && (
        <FormSheet title={rows.find((r) => r.id === edit.id)?.name ?? ''} onClose={() => setEdit(null)} label={hsdT('save')} hook="data-hs-save-member" save={() => act(() => { const u = units.find((x) => x.id === edit.id)!; saveUnit({ ...u, admitted_on: edit.admitted || undefined, share_cert: edit.cert.trim() || undefined, nominees: parseNominees(edit.nom) }); setEdit(null); })}>
          <div className={desk.form}>
            <F label={hsdT('admitted')}><DateField className={controls.input} value={edit.admitted} onChange={(e) => setEdit({ ...edit, admitted: e.target.value })} /></F>
            <F label={hsdT('cert')}><input className={controls.input} value={edit.cert} onChange={(e) => setEdit({ ...edit, cert: e.target.value })} /></F>
          </div>
          <F label={hsdT('nominees')}><input className={controls.input} value={edit.nom} onChange={(e) => setEdit({ ...edit, nom: e.target.value })} placeholder="Asha Rao:100:Wife" /></F>
        </FormSheet>
      )}
      {au && (
        <FormSheet title={`${hsdT('audit')} ${fy}`} onClose={() => setAu(null)} label={hsdT('save')} hook="data-hs-save-audit" save={() => act(() => { saveAudit(au); setAu(null); })}>
          <F label={hsdT('auditor')}><input className={controls.input} value={au.auditor ?? ''} onChange={(e) => setAu({ ...au, auditor: e.target.value || undefined })} data-hs-auditor /></F>
          <div className={desk.form}>
            {(['appointed_on', 'due_on', 'report_on', ...(formJ ? ['rectified_on'] : [])] as (keyof HsAudit)[]).map((k) => <F key={k} label={field(k)}><DateField className={controls.input} value={(au[k] as string) ?? ''} onChange={(e) => setAu({ ...au, [k]: e.target.value || undefined })} data-hs-audit-field={k} /></F>)}
          </div>
        </FormSheet>
      )}
    </section>
  );
}
const round = (n: number) => Math.round(n * 100) / 100;
