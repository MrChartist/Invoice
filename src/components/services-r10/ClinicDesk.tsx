/**
 * SV-B Time → Clinic (one lazy chunk): patients (register, history, CSV), OPD (token board per doctor, visits from
 * arrived appointments, consultation bill, the doctors' clinic fields), in-patients (admissions, running charges,
 * deposits, interim print, discharge, final bill / payer split, the SV-A5 claims desk), lab (orders, samples, results,
 * report, outsourced bills), tests (master, CSV), referrals (referral report, consultant fee-share payout, referral
 * payments only when switched on) and the rate list. Working papers — verify with your CA.
 */
import { BedDouble, Check, Ellipsis, FlaskConical, Plus, ReceiptText, Stethoscope, Tags, UserPlus, X } from 'lucide-react';
import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { Client, InvoiceItem, InvoiceRecord } from '../../types/invoice';
import type { Doctor } from '../../types/retail-r9';
import type { Admission, ClinicRoom, ClinicSettings, ClinicVisit, LabOrder, LabParam, LabTest, PatientInfo } from '../../types/services-r10';
import { getTable } from '../../lib/storage';
import { keepInView } from '../../lib/keep-in-view';
import { localDb } from '../../lib/localDb';
import { can } from '../../lib/access';
import { downloadText, toCsv } from '../../lib/download';
import { parseCsv } from '../../lib/csv';
import { printHtmlDocument } from '../../lib/voucher-print';
import { labelSheetHtml, layoutById } from '../../lib/label-sheet';
import { cn, formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { refundAdvance, saveAdvance } from '../../lib/advances';
import { senderStateCode } from '../../store/invoice-defaults';
import { doctorsDb } from '../../lib/retail/rt-pharmacy-rx';
import { loadAppointments } from '../../lib/services/sv-appointments';
import { loadStaff } from '../../lib/services/sv-staff';
import { claimLiveBills, loadClaims } from '../../lib/services/sv-claims';
import { loadPayouts, paidOut } from '../../lib/services/sv-payouts';
import { ageOn, clinicLine, dayDiff, findPatients, liveInvoice, liveInvoiceIds, loadPatients, readClinicSettings, saveClinicSettings, savePatient, uhidOf } from '../../lib/services/sv-patients';
import { billVisit, feeFor, loadVisits, nextOpdToken, saveVisit, updateVisit, visitFromAppointment, visitKind } from '../../lib/services/sv-opd';
import { addCharge, admissionLines, applyDeposits, attachDeposit, depositsOpen, discharge, finalBill, interimHtml, linesGross, loadAdmissions, removeCharge, saveAdmission } from '../../lib/services/sv-ipd';
import { advanceSample, billOrder, bookOutsourcedBill, enterResults, flagOf, loadOrders, loadTests, logDelivery, outsourcedDue, parseRanges, parseResultsCsv, rangeFor, rangesText, rangeText, resultKey, saveOrder, saveTest, tatBreached, testsCsvRows, testsFromCsv } from '../../lib/services/sv-lab';
import { bookReferral, feeShare, payFeeShare, referralCsvRows, referralReport, referralRule } from '../../lib/services/sv-referrals';
import { printedStamp, rateListHtml, rateRows, ratesOutOfDate } from '../../lib/services/sv-rate-list';
import { useT } from '../../i18n';
import { svT } from '../../i18n/areas/services-r10a';
import { bT, type BKey } from '../../i18n/areas/services-r10b';
import { LabReportPrint } from './LabReportPrint';
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import styles from './services.module.css';
import css from './desk.module.css';
import { Avatar } from '../ui/Avatar';
import { DayStepper } from '../ui/DayStepper';
import { Menu } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { showTime } from '../ui/pickers/format';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { DateField } from '../ui/DateField';
import { TimeField } from '../ui/TimeField';
import { useAsk } from '../ui/ConfirmDialog';
import { Toggle } from '../ui/Toggle';

const ClaimsView = lazy(() => import('./ClaimsView'));
type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
type Run = (fn: () => unknown, ok?: string) => boolean;
const VIEWS = ['opd', 'patients', 'ipd', 'lab', 'tests', 'referrals', 'rates'] as const;
type View = (typeof VIEWS)[number];
const btn = `${controls.btnOutline} ${controls.btnSm}`;
const ghost = `${controls.btnGhost} ${controls.btnSm}`;
const F = ({ k, children }: { k: BKey; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{bT(k)}</span>{children}</label>;
const fallback = (html: string) => downloadText('clinic.html', html, 'text/html');
const money = (n: number) => formatCurrency(n);
const ageSex = (c: Client) => [ageOn(c, todayInput()), c.patient?.sex && bT(`sx.${c.patient.sex}`)].filter((x) => x != null && x !== '').join(', ');
const NEXT_SAMPLE = { to_collect: 'collected', collected: 'received', received: 'in_process', in_process: 'done' } as const;

export default function ClinicDesk({ view, notify }: { view?: string; notify: Notify }) {
  useT();
  const [params, setParams] = useSearchParams();
  const go = (x: View, patient?: string) => setParams((p) => { p.set('tab', 'clinic'); p.set('view', x); if (patient) p.set('patient', patient); else p.delete('patient'); return p; }, { replace: true });
  const v: View = (VIEWS as readonly string[]).includes(view ?? '') ? (view as View) : 'opd';
  const [tick, setTick] = useState(0);
  const run: Run = (fn, ok = svT('saved')) => {
    try {
      fn();
      notify(ok);
      setTick((n) => n + 1);
      return true;
    } catch (e) {
      notify((e as Error).message, 'error');
      return false;
    }
  };
  /* eslint-disable react-hooks/exhaustive-deps */
  const patients = useMemo(() => loadPatients(), [tick]);
  const doctors = useMemo(() => doctorsDb.all().filter((d) => d.active !== false), [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const ctx = { run, patients, doctors, tick, notify, go, startPatient: params.get('patient') ?? undefined };
  return (
    <section className={css.desk} data-clinic-desk>
        <div className={`${controls.segment} ${styles.fit}`} role="tablist">
          {VIEWS.map((x) => (
            <button key={x} ref={v === x ? keepInView : undefined} type="button" role="tab" aria-selected={v === x} className={v === x ? controls.segmentBtnActive : controls.segmentBtn}
              onClick={() => go(x)}>{bT(`v.${x}`)}</button>
          ))}
        </div>
        {v === 'opd' && <Opd {...ctx} />}
        {v === 'patients' && <Patients {...ctx} />}
        {v === 'ipd' && <Ipd {...ctx} />}
        {v === 'lab' && <Lab {...ctx} />}
        {v === 'tests' && <Tests {...ctx} />}
        {v === 'referrals' && <Referrals {...ctx} />}
        {v === 'rates' && <Rates {...ctx} />}
    </section>
  );
}

type Ctx = { run: Run; patients: Client[]; doctors: Doctor[]; tick: number; notify: Notify; go: (x: View, patient?: string) => void; startPatient?: string };

/** Who a patient is, on one or two lines: name, then UHID, age and sex, phone; an allergy in red. */
function PatientWho({ c, extra }: { c: Client; extra?: ReactNode }) {
  return (
    <span className={css.who}>
      <strong>{c.name}</strong>
      <span>{[uhidOf(c), ageSex(c), c.phone].filter(Boolean).join(' · ')}</span>
      {c.patient?.allergies && <span className={css.alert}>{bT('allergy', { a: c.patient.allergies })}</span>}
      {extra}
    </span>
  );
}

/** Patient picker: type a UHID, phone or name and tap the patient; somebody new is registered from here. */
function PatientPick({ patients, value, onChange, run }: { patients: Client[]; value: string; onChange: (c: Client | undefined) => void; run: Run }) {
  const [q, setQ] = useState('');
  const picked = patients.find((p) => p.id === value);
  if (picked) {
    return (
      <div className={css.picked} data-patient-picked={picked.id}>
        <Avatar name={picked.name} size={36} />
        <PatientWho c={picked} />
        <button type="button" className={ghost} onClick={() => { setQ(''); onChange(undefined); }}>{bT('change')}</button>
      </div>
    );
  }
  const typed = q.trim();
  const found = findPatients(patients, typed);
  const list = (typed ? found : [...found].reverse()).slice(0, 5);
  const isName = /\p{L}/u.test(typed) && !/\d/.test(typed);
  const create = () => {
    let c: Client | undefined;
    if (run(() => { c = savePatient({ name: typed, patient: {} }, todayInput()); }, bT('patientSaved')) && c) onChange(c);
  };
  return (
    <div className={css.pick}>
      <F k="find"><input className={controls.input} value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} data-patient-search /></F>
      {(list.length > 0 || typed) && (
        <ul className={css.options}>
          {list.map((p) => (
            <li key={p.id}><button type="button" className={css.option} onClick={() => onChange(p)} data-patient-option={p.id}><Avatar name={p.name} size={32} /><PatientWho c={p} /></button></li>
          ))}
          {typed && !list.length && !isName && <li className={css.none}>{bT('noMatch')}</li>}
          {isName && <li><button type="button" className={css.option} onClick={create} data-patient-quick><UserPlus size={20} aria-hidden="true" /><span className={css.who}><strong>{bT('registerAs', { n: typed })}</strong><span>{bT('registerHint')}</span></span></button></li>}
        </ul>
      )}
    </div>
  );
}
const DocPick = ({ doctors, value, onChange, k = 'doctor' }: { doctors: Doctor[]; value: string; onChange: (id: string) => void; k?: BKey }) => (
  <F k={k}><SelectField className={controls.select} value={value} onChange={(e) => onChange(e.target.value)} data-doctor-pick={k}><option value="">-</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SelectField></F>
);
const refOf = (doctors: Doctor[], id: string) => (id ? { doctor_id: id, name: doctors.find((d) => d.id === id)?.name } : undefined);
const open = (nav: (to: string) => void, inv: InvoiceRecord) => nav(`/invoice/${inv.id}`);

/* ── Patients ── */
const blankPatient = { id: '', name: '', phone: '', dob: '', uhid: '', age: '', sex: '', guardian: '', blood: '', referred_by: '', allergies: '' };
const patientForm = (c: Client): typeof blankPatient => ({ id: c.id ?? '', name: c.name, phone: c.phone ?? '', dob: c.dob ?? '', uhid: uhidOf(c), age: String(c.patient?.age ?? ''), sex: c.patient?.sex ?? '', guardian: c.patient?.guardian ?? '', blood: c.patient?.blood ?? '', referred_by: c.patient?.referred_by ?? '', allergies: c.patient?.allergies ?? '' });

function PatientDialog({ start, doctors, run, onClose }: { start: typeof blankPatient; doctors: Doctor[]; run: Run; onClose: () => void }) {
  const [f, setF] = useState(start);
  const set = (p: Partial<typeof blankPatient>) => setF((x) => ({ ...x, ...p }));
  const save = () => {
    const patient: PatientInfo = { ...(f.uhid ? { uhid: f.uhid } : {}), ...(f.age ? { age: Number(f.age) } : {}), ...(f.sex ? { sex: f.sex as PatientInfo['sex'] } : {}), ...(f.guardian ? { guardian: f.guardian } : {}), ...(f.blood ? { blood: f.blood } : {}), ...(f.referred_by ? { referred_by: f.referred_by } : {}), ...(f.allergies ? { allergies: f.allergies } : {}) };
    if (run(() => savePatient({ ...(f.id ? { id: f.id } : {}), name: f.name, phone: f.phone, dob: f.dob, patient }, todayInput()), bT('patientSaved'))) onClose();
  };
  return (
    <Modal open onClose={onClose} title={f.id ? f.name || bT('patient') : bT('register')}
      footer={<><button type="button" className={controls.btnOutline} onClick={onClose}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} onClick={save} data-patient-save>{f.id ? svT('save') : bT('register')}</button></>}>
      <div className={styles.stack}>
        <div className={styles.form}>
          <F k="name"><input className={controls.input} value={f.name} onChange={(e) => set({ name: e.target.value })} data-patient-name /></F>
          <F k="phone"><input className={controls.input} type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></F>
          <F k="age"><input className={controls.input} type="number" min={0} value={f.age} onChange={(e) => set({ age: e.target.value })} /></F>
          <F k="sex"><SelectField className={controls.select} value={f.sex} onChange={(e) => set({ sex: e.target.value })} data-patient-sex><option value="">-</option><option value="F">{bT('sx.F')}</option><option value="M">{bT('sx.M')}</option><option value="O">{bT('sx.O')}</option></SelectField></F>
        </div>
        <F k="allergies"><input className={controls.input} value={f.allergies} onChange={(e) => set({ allergies: e.target.value })} /></F>
        <details className={styles.fold}>
          <summary>{bT('moreDetails')}</summary>
          <div className={styles.form}>
            <F k="dob"><DateField className={controls.input} value={f.dob} onChange={(e) => set({ dob: e.target.value })} /></F>
            <F k="blood"><input className={controls.input} value={f.blood} onChange={(e) => set({ blood: e.target.value })} /></F>
            <F k="guardian"><input className={controls.input} value={f.guardian} onChange={(e) => set({ guardian: e.target.value })} /></F>
            <DocPick doctors={doctors} value={f.referred_by} onChange={(id) => set({ referred_by: id })} k="referredBy" />
            <F k="uhid"><input className={controls.input} value={f.uhid} placeholder={bT('auto')} onChange={(e) => set({ uhid: e.target.value })} /></F>
          </div>
        </details>
      </div>
    </Modal>
  );
}

function Patients({ run, patients, doctors, tick, go }: Ctx) {
  const [form, setForm] = useState<typeof blankPatient | null>(null);
  const [q, setQ] = useState('');
  const today = todayInput();
  /* eslint-disable react-hooks/exhaustive-deps */
  const stats = useMemo(() => {
    const m = new Map<string, { visits: number; bills: number; balance: number }>();
    const of = (id: string) => m.get(id) ?? m.set(id, { visits: 0, bills: 0, balance: 0 }).get(id)!;
    for (const v of loadVisits()) if (v.patient_id) of(v.patient_id).visits += 1;
    for (const i of getTable<InvoiceRecord>('invoices')) {
      if (!i.client?.id || i.status === 'Draft' || i.status === 'Cancelled') continue;
      const s = of(i.client.id);
      s.bills += 1;
      s.balance += Number(i.balance_due) || 0;
    }
    return (c: Client) => m.get(c.id ?? '') ?? { visits: 0, bills: 0, balance: 0 };
  }, [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const rows = findPatients(patients, q);
  const s = readClinicSettings();
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setForm(blankPatient)} data-patient-new><UserPlus size={16} aria-hidden="true" /> {bT('register')}</button>;
  const csv = () => downloadText('patients.csv', toCsv([['UHID', 'Name', 'Phone', 'Age', 'Sex', 'Visits', 'Bills', 'Balance'], ...rows.map((c) => { const x = stats(c); return [uhidOf(c), c.name, c.phone ?? '', ageOn(c, today) ?? '', c.patient?.sex ?? '', x.visits, x.bills, x.balance]; })]), 'text/csv');
  return (
    <>
      {patients.length > 0 && (
        <div className={css.tools}>
          <input className={cn(controls.input, css.find)} type="search" placeholder={bT('find')} aria-label={bT('find')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button type="button" className={ghost} onClick={csv}>{svT('csv')}</button>
          <span className={css.gap} />
          {add}
        </div>
      )}
      {!patients.length ? <EmptyState icon={UserPlus} title={bT('noPatients')} action={add} /> : !rows.length ? <p className={css.none}>{bT('noMatch')}</p> : (
        <ul className={css.sheet}>
          {rows.map((c) => {
            const x = stats(c);
            return (
              <li key={c.id} className={css.row} data-patient={uhidOf(c)}>
                <button type="button" className={css.open} onClick={() => setForm(patientForm(c))}>
                  <Avatar name={c.name} size={36} />
                  <PatientWho c={c} />
                </button>
                <span className={css.meta}>
                  <span className={css.wide}>{bT('nVisits', { n: x.visits })}</span>
                  {x.balance > 0 && <strong className={css.alert}>{bT('owes', { v: money(x.balance) })}</strong>}
                </span>
                <button type="button" className={btn} onClick={() => go('opd', c.id)}>{bT('newVisit')}</button>
              </li>
            );
          })}
        </ul>
      )}
      {can('settings.manage') && (
        <details className={styles.fold}>
          <summary>{bT('uhidPrefix')}</summary>
          <div className={styles.form}><F k="uhidPrefix"><input className={controls.input} defaultValue={s.uhid_prefix ?? ''} onBlur={(e) => e.target.value !== (s.uhid_prefix ?? '') && run(() => saveClinicSettings({ uhid_prefix: e.target.value }))} /></F></div>
        </details>
      )}
      {form && <PatientDialog start={form} doctors={doctors} run={run} onClose={() => setForm(null)} />}
    </>
  );
}

/* ── OPD ── */
function TokenDialog({ day, patients, doctors, run, visits, start, onClose }: Pick<Ctx, 'patients' | 'doctors' | 'run'> & { day: string; visits: ClinicVisit[]; start: string; onClose: () => void }) {
  const [pt, setPt] = useState(start);
  const [doc, setDoc] = useState(doctors.length === 1 ? doctors[0].id : '');
  const [ref, setRef] = useState('');
  const p = patients.find((x) => x.id === pt);
  const d = doctors.find((x) => x.id === doc);
  const kind = visitKind(loadVisits(), getTable<InvoiceRecord>('invoices'), p?.id, d, day);
  const add = () => {
    if (run(() => saveVisit({ date: day, patient_id: p?.id, patient_name: p?.name ?? '', doctor_id: doc || undefined, referrer: refOf(doctors, ref) }), bT('visitSaved'))) onClose();
  };
  return (
    <Modal open onClose={onClose} title={bT('newVisit')}
      footer={<><button type="button" className={controls.btnOutline} onClick={onClose}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} disabled={!p} onClick={add} data-visit-new>{bT('newVisit')}</button></>}>
      <div className={styles.stack}>
        <PatientPick patients={patients} value={pt} onChange={(c) => setPt(c?.id ?? '')} run={run} />
        <div className={styles.form}>
          <DocPick doctors={doctors} value={doc} onChange={setDoc} />
          <DocPick doctors={doctors} value={ref} onChange={setRef} k="referredBy" />
        </div>
        {p && d && <p className={css.next} role="status"><span className={css.token}>{nextOpdToken(visits, day, d.id)}</span><span>{d.name} · {bT(kind === 'new' ? 'k.new' : 'k.fu')} · <strong>{money(feeFor(d, kind))}</strong></span></p>}
      </div>
    </Modal>
  );
}

const RANK: Record<ClinicVisit['status'], number> = { with_doctor: 0, waiting: 1, done: 2, billed: 3 };
const TONE: Record<string, string> = { with_doctor: 'partial', done: 'sent', billed: 'paid' };

function Opd({ run, patients, doctors, tick, startPatient }: Ctx) {
  const nav = useNavigate();
  const today = todayInput();
  const [day, setDay] = useState(today);
  const [form, setForm] = useState(!!startPatient);
  const [extra, setExtra] = useState<Record<string, string[]>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const h = window.setInterval(() => setNow(Date.now()), 30_000); return () => window.clearInterval(h); }, []);
  /* eslint-disable react-hooks/exhaustive-deps */
  const visits = useMemo(() => loadVisits().filter((x) => x.date === day), [tick, day]);
  const appts = useMemo(() => loadAppointments().filter((a) => a.date === day && (a.status === 'arrived' || a.status === 'in_service') && !loadVisits().some((x) => x.appointment_id === a.id)), [tick, day]);
  const bills = useMemo(() => getTable<InvoiceRecord>('invoices'), [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const catalogue = useMemo(() => localDb.items.getAll().filter((i) => i.name?.trim()), []);
  const added = (id: string) => (extra[id] ?? []).map((n) => catalogue.find((c) => c.name === n)).filter((c): c is InvoiceItem => !!c);
  const bill = (id: string) => {
    let inv: InvoiceRecord | undefined;
    const lines: InvoiceItem[] = added(id).map((c) => clinicLine(c.name, Number(c.rate) || 0, { date: day, cls: c.sv_class, hsn: c.hsn, taxRate: c.sv_class ? undefined : Number(c.tax_rate) || 0 }));
    if (run(() => { inv = billVisit(id, lines, day); }, bT('billed')) && inv) open(nav, inv);
  };
  const step = (x: ClinicVisit) => {
    const status = x.status === 'waiting' ? 'with_doctor' : 'done';
    run(() => updateVisit(x.id, { status }), `${x.patient_name}: ${bT(`vs.${status}`)}`);
  };
  /** The doctor is free: whoever is inside is done, the lowest waiting token goes in. */
  const callNext = (mine: ClinicVisit[], next: ClinicVisit) => run(() => {
    for (const x of mine) if (x.status === 'with_doctor') updateVisit(x.id, { status: 'done' });
    updateVisit(next.id, { status: 'with_doctor' });
  }, bT('called', { t: next.token, n: next.patient_name }));
  const minutes = (iso?: string) => (day === today && iso ? Math.max(0, Math.floor((now - new Date(iso).getTime()) / 6e4)) : -1);
  const byDoc = [...new Set(visits.map((x) => x.doctor_name ?? ''))];
  const count = (s: ClinicVisit['status']) => visits.filter((x) => x.status === s).length;
  const billedTotal = visits.reduce((t, x) => t + (x.status === 'billed' ? Number(liveInvoice(x.invoice_id, bills)?.total) || 0 : 0), 0);
  const give = <button type="button" className={controls.btnPrimary} onClick={() => setForm(true)} data-opd-add><Plus size={16} aria-hidden="true" /> {bT('newVisit')}</button>;

  const visitRow = (x: ClinicVisit) => {
    const c = patients.find((p) => p.id === x.patient_id);
    const wait = minutes(x.status === 'waiting' ? x.created_at : x.updated_at);
    const lines = added(x.id);
    const inv = x.status === 'billed' ? liveInvoice(x.invoice_id, bills) : undefined;
    return (
      <li key={x.id} className={css.visit} data-visit={x.number} data-status={x.status}>
        <span className={css.token}>{x.token}</span>
        <span className={css.who}>
          <strong>{x.patient_name}</strong>
          <span>{[c && ageSex(c), bT(x.kind === 'new' ? 'k.new' : 'k.fu'), x.status === 'waiting' && wait >= 0 && bT('waited', { n: wait })].filter(Boolean).join(' · ')}</span>
          {c?.patient?.allergies && <span className={css.alert}>{bT('allergy', { a: c.patient.allergies })}</span>}
        </span>
        <span className={css.acts}>
          {x.status !== 'waiting' && <StatusBadge status={x.status} tone={TONE[x.status]} label={bT(`vs.${x.status}`)} />}
          {x.status === 'waiting' && <button type="button" className={btn} onClick={() => step(x)} data-visit-step>{bT('callIn')}</button>}
          {x.status === 'waiting' && <Menu label={x.patient_name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${bT('more')}: ${x.patient_name}`} triggerClassName="btn ghost sm icon" items={[{ label: bT('billNow'), icon: <ReceiptText size={16} />, onSelect: () => bill(x.id) }]} />}
          {inv && <button type="button" className={btn} onClick={() => open(nav, inv)}>{bT('openBill')}</button>}
        </span>
        {(x.status === 'with_doctor' || x.status === 'done') && (
          <span className={css.billing}>
            {lines.map((l, i) => (
              <span key={i} className={css.line}><span>{l.name}</span><span>{money(Number(l.rate) || 0)}</span>
                <button type="button" className="btn ghost sm icon" aria-label={`${svT('del')}: ${l.name}`} onClick={() => setExtra({ ...extra, [x.id]: (extra[x.id] ?? []).filter((_, k) => k !== i) })}><X size={14} aria-hidden="true" /></button></span>
            ))}
            <span className={css.billRow}>
              {catalogue.length > 0 && (
                <SelectField className={controls.select} value="" aria-label={bT('addItem')} onChange={(e) => e.target.value && setExtra({ ...extra, [x.id]: [...(extra[x.id] ?? []), e.target.value] })}>
                  <option value="">+ {bT('addItem')}</option>{catalogue.map((k) => <option key={k.id} value={k.name}>{k.name}</option>)}
                </SelectField>
              )}
              {x.status === 'with_doctor' && <button type="button" className={btn} onClick={() => step(x)} data-visit-step>{bT('vs.done')}</button>}
              <button type="button" className={btn} onClick={() => bill(x.id)} data-visit-bill>{svT('bill')} {money(x.fee + lines.reduce((t, l) => t + (Number(l.rate) || 0), 0))}</button>
            </span>
          </span>
        )}
      </li>
    );
  };

  return (
    <>
      <div className={css.tools}><DayStepper value={day} onChange={setDay} label={bT('date')} /><span className={css.gap} />{visits.length > 0 && give}</div>
      {visits.length > 0 && (
        <dl className={css.figures} data-opd-figures>
          <div><dt>{bT('vs.waiting')}</dt><dd>{count('waiting')}</dd></div>
          <div><dt>{bT('vs.with_doctor')}</dt><dd>{count('with_doctor')}</dd></div>
          <div><dt>{bT('toBill')}</dt><dd>{count('done')}</dd></div>
          <div><dt>{bT('billedToday')}</dt><dd>{money(billedTotal)}</dd></div>
        </dl>
      )}
      {appts.length > 0 && (
        <section className={css.group}>
          <h2>{bT('arrived')}</h2>
          <ul className={css.sheet}>
            {appts.map((a) => (
              <li key={a.id} className={css.row}><Avatar name={a.client_name} size={36} /><span className={css.who}><strong>{a.client_name}</strong><span>{showTime(a.start)}</span></span>
                <button type="button" className={btn} onClick={() => run(() => visitFromAppointment(a), bT('visitSaved'))}>{bT('newVisit')}</button></li>
            ))}
          </ul>
        </section>
      )}
      {!visits.length && <EmptyState icon={Stethoscope} title={bT('noVisits')} action={give} />}
      <div className={css.doctors}>
        {byDoc.map((d) => {
          const mine = visits.filter((x) => (x.doctor_name ?? '') === d).sort((a, b) => RANK[a.status] - RANK[b.status] || a.token - b.token);
          const next = mine.find((x) => x.status === 'waiting');
          return (
            <section key={d || '_'} className={css.group} data-token-board={d}>
              <header className={css.docHead}>
                <Avatar name={d.replace(/^dr\.?\s+/i, '') || bT('noDoctor')} size={36} />
                <span className={css.who}><h2>{d || bT('noDoctor')}</h2><span>{bT('nWaiting', { n: mine.filter((x) => x.status === 'waiting').length })}</span></span>
                {next && <button type="button" className={btn} onClick={() => callNext(mine, next)} data-call-next>{bT('callNext', { t: next.token })}</button>}
              </header>
              <ul className={css.sheet}>{mine.map(visitRow)}</ul>
            </section>
          );
        })}
      </div>
      <Doctors run={run} doctors={doctors} />
      {form && <TokenDialog day={day} patients={patients} doctors={doctors} run={run} visits={visits} start={startPatient ?? ''} onClose={() => setForm(false)} />}
    </>
  );
}

function Doctors({ run, doctors }: Pick<Ctx, 'run' | 'doctors'>) {
  const staff = useMemo(() => loadStaff(), []);
  const blank = { id: '', name: '', reg_no: '', council: '', qualification: '', speciality: '', consult_fee: '', follow_up_fee: '', follow_up_days: '', staff_id: '', in_house: true, pct: '', per_visit: '' };
  const [f, setF] = useState(blank);
  const set = (p: Partial<typeof blank>) => setF((x) => ({ ...x, ...p }));
  const n = (s: string) => (s === '' ? undefined : Number(s));
  const save = () => run(() => {
    doctorsDb.save({ ...(f.id ? { id: f.id } : {}), name: f.name, reg_no: f.reg_no || undefined, council: f.council || undefined, qualification: f.qualification || undefined, speciality: f.speciality || undefined, consult_fee: n(f.consult_fee), follow_up_fee: n(f.follow_up_fee), follow_up_days: n(f.follow_up_days), staff_id: f.staff_id || undefined, in_house: f.in_house, share: f.pct || f.per_visit ? { ...(f.pct ? { pct: Number(f.pct) } : { per_visit: Number(f.per_visit) }) } : undefined });
    setF(blank);
  });
  const txt = (k: 'name' | 'reg_no' | 'council' | 'qualification' | 'speciality', l: BKey) => <F k={l}><input className={controls.input} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-doctor-field={k} /></F>;
  const numF = (k: 'consult_fee' | 'follow_up_fee' | 'follow_up_days' | 'pct' | 'per_visit', l: BKey) => <F k={l}><input className={controls.input} type="number" min={0} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-doctor-field={k} /></F>;
  return (
    <details className={styles.fold}>
      <summary>{bT('doctors')} ({doctors.length})</summary>
      <div className={styles.form}>
        {txt('name', 'name')}{txt('qualification', 'qual')}{txt('council', 'council')}{txt('reg_no', 'regNo')}{txt('speciality', 'speciality')}
        {numF('consult_fee', 'consultFee')}{numF('follow_up_fee', 'fuFee')}{numF('follow_up_days', 'fuDays')}
        <F k="staffLink"><SelectField className={controls.select} value={f.staff_id} onChange={(e) => set({ staff_id: e.target.value })}><option value="">-</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</SelectField></F>
        <label className={controls.check}><input type="checkbox" checked={f.in_house} onChange={(e) => set({ in_house: e.target.checked })} /> {bT('inHouse')}</label>
        {numF('pct', 'sharePct')}{numF('per_visit', 'sharePer')}
      </div>
      <div className={styles.actions}><button type="button" className={controls.btnOutline} onClick={save} data-doctor-save>{svT('save')}</button></div>
      <ul className={styles.list}>
        {doctors.map((d) => <li key={d.id}><button type="button" className={controls.btnGhost} onClick={() => setF({ ...blank, id: d.id, name: d.name, reg_no: d.reg_no ?? '', council: d.council ?? '', qualification: d.qualification ?? '', speciality: d.speciality ?? '', consult_fee: String(d.consult_fee ?? ''), follow_up_fee: String(d.follow_up_fee ?? ''), follow_up_days: String(d.follow_up_days ?? ''), staff_id: d.staff_id ?? '', in_house: d.in_house !== false, pct: String(d.share?.pct ?? ''), per_visit: String(d.share?.per_visit ?? '') })}>{d.name}</button> {[d.speciality, d.reg_no, d.consult_fee != null && money(d.consult_fee)].filter(Boolean).join(' · ')}</li>)}
      </ul>
    </details>
  );
}

/* ── In-patients ── */
function Ipd({ run, patients, doctors, tick, notify }: Ctx) {
  const nav = useNavigate();
  const today = todayInput();
  const s = readClinicSettings();
  const mode = s.room_day ?? 'midnight';
  const [f, setF] = useState({ pt: '', doc: '', ref: '', room: '', claim: '', date: today, time: '' });
  const [form, setForm] = useState(false);
  const startAdmit = (room: string) => { setF({ pt: '', doc: '', ref: '', room, claim: '', date: today, time: new Date().toTimeString().slice(0, 5) }); setForm(true); };
  const [ch, setCh] = useState({ name: '', qty: '1', rate: '', item: '' });
  const [amt, setAmt] = useState('');
  const [sel, setSel] = useState('');
  /* eslint-disable react-hooks/exhaustive-deps */
  const list = useMemo(() => loadAdmissions().sort((a, b) => b.admit_date.localeCompare(a.admit_date)), [tick]);
  const claims = useMemo(() => {
    const live = liveInvoiceIds();
    return loadClaims().filter((c) => !claimLiveBills(c, live).payer);
  }, [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const stock = useMemo(() => getTable<{ id: string; name: string; hsn?: string; sale_price?: number }>('stock_items').filter((x) => x?.name), []);
  const rooms = s.rooms ?? [];
  const admit = () => {
    const p = patients.find((x) => x.id === f.pt);
    const r = rooms.find((x) => x.id === f.room);
    if (run(() => saveAdmission({ admit_date: f.date, ...(f.time ? { admit_time: f.time } : {}), patient_id: p?.id, patient_name: p?.name ?? '', doctor_ids: f.doc ? [f.doc] : [], ...(r ? { room: r } : {}), ...(f.claim ? { claim_id: f.claim } : {}), referrer: refOf(doctors, f.ref) }), bT('admitted'))) setForm(false);
  };
  const a = list.find((x) => x.id === sel);
  const addCh = () => a && run(() => {
    const it = stock.find((x) => x.id === ch.item);
    addCharge(a.id, { date: today, name: it?.name ?? ch.name, qty: Number(ch.qty) || 1, rate: Number(ch.rate || it?.sale_price) || 0, ...(it ? { item_id: it.id, hsn: it.hsn } : {}) });
    setCh({ name: '', qty: '1', rate: '', item: '' });
  });
  const deposit = () => a && run(() => {
    const adv = saveAdvance({ date: today, client: { id: a.patient_id, name: a.patient_name }, place_of_supply: senderStateCode(localDb.settings.activeProfile()), supply: 'services', tax_rate: 0, amount: Number(amt), method: 'Cash', description: `Deposit: admission ${a.number}` });
    attachDeposit(a.id, adv.id);
    setAmt('');
  }, bT('depositSaved'));
  const final = () => a && run(() => { const r = finalBill(a.id, today, mode); open(nav, r.bill); }, bT('billed'));
  const refund = () => a && run(() => {
    for (const id of a.deposits ?? []) {
      const left = depositsOpen({ deposits: [id] });
      if (left > 0) refundAdvance(id, { amount: left, date: today, method: 'Cash', note: `Excess deposit: ${a.number}` });
    }
  });
  const saveRooms = (text: string) => run(() => saveClinicSettings({ rooms: text.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0]).map(([name, kind, rate], i) => ({ id: rooms[i]?.id ?? `r${i}-${name}`, name, kind: (kind || 'general') as ClinicRoom['kind'], rate: Number(rate) || 0 })) }));
  const toPay = (x: Admission) => linesGross(admissionLines(x, today, mode)) - depositsOpen(x);
  const inBed = (r: ClinicRoom) => list.filter((x) => x.status === 'admitted' && (x.room?.id ? x.room.id === r.id : x.room?.name === r.name));
  const nights = (x: Admission) => bT('dayN', { n: dayDiff(x.admit_date, x.discharge_date || today) + 1 });
  const taken = rooms.filter((r) => inBed(r).length).length;
  const lines = a ? admissionLines(a, today, mode) : [];
  const roomLine = a ? lines.length - (a.charges?.length ?? 0) : 0;
  const rank = { admitted: 0, discharged: 1, billed: 2 } as const;
  const admitBtn = <button type="button" className={controls.btnPrimary} onClick={() => startAdmit('')} data-admit-open><Plus size={16} aria-hidden="true" /> {bT('admit')}</button>;
  return (
    <>
      <div className={css.tools}>
        <h2 className={css.head}>{rooms.length ? bT('bedsTaken', { n: taken, of: rooms.length }) : bT('v.ipd')}</h2>
        <span className={css.gap} />
        {admitBtn}
      </div>
      {rooms.length > 0 && (
        <div className={css.beds} data-beds>
          {rooms.flatMap((r) => {
            const who = inBed(r);
            if (!who.length) return [<button key={r.id} type="button" className={css.bed} onClick={() => startAdmit(r.id)} data-bed={r.name}><b>{r.name}</b><span>{bT(`rk.${r.kind}`)} · {money(r.rate)}</span><span className={css.free}>{bT('bedFree')}</span></button>];
            return who.map((x) => (
              <button key={x.id} type="button" className={cn(css.bed, css.occ)} onClick={() => setSel(x.id)} data-bed={r.name}>
                <b>{r.name}</b>
                <span className={css.bedWho}><Avatar name={x.patient_name} size={28} /><span className={css.who}><strong>{x.patient_name}</strong><span>{nights(x)}</span></span></span>
                <span>{bT('toPay')} {money(Math.max(0, toPay(x)))}</span>
              </button>
            ));
          })}
        </div>
      )}
      {!list.length ? <EmptyState size="sm" icon={BedDouble} title={bT('noAdmissions')} /> : (
        <section className={css.group}>
          <h2>{bT('admissions')}</h2>
          <ul className={css.sheet}>
            {[...list].sort((x, y) => rank[x.status] - rank[y.status]).map((x) => (
              <li key={x.id} className={css.row}>
                <button type="button" className={css.open} onClick={() => setSel(x.id)} data-admission={x.number}>
                  <Avatar name={x.patient_name} size={36} />
                  <span className={css.who}><strong>{x.patient_name}</strong><span>{[x.room?.name, x.status === 'admitted' ? nights(x) : formatDate(x.discharge_date || x.admit_date), x.number].filter(Boolean).join(' · ')}</span></span>
                </button>
                <span className={css.meta}><strong>{money(linesGross(admissionLines(x, today, mode)))}</strong><StatusBadge status={x.status} tone={x.status === 'admitted' ? 'partial' : x.status === 'discharged' ? 'sent' : 'paid'} label={bT(`as.${x.status}`)} /></span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {form && (
        <Modal open onClose={() => setForm(false)} title={bT('admitTitle')}
          footer={<><button type="button" className={controls.btnOutline} onClick={() => setForm(false)}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} disabled={!f.pt} onClick={admit} data-admit>{bT('admit')}</button></>}>
          <div className={styles.stack}>
            <PatientPick patients={patients} value={f.pt} onChange={(c) => setF({ ...f, pt: c?.id ?? '' })} run={run} />
            <div className={styles.form}>
              <F k="room"><SelectField className={controls.select} value={f.room} onChange={(e) => setF({ ...f, room: e.target.value })} data-admit-room><option value="">-</option>{rooms.map((r) => <option key={r.id} value={r.id}>{`${r.name} · ${money(r.rate)}${inBed(r).length ? ` · ${bT('bedTaken')}` : ''}`}</option>)}</SelectField></F>
              <DocPick doctors={doctors} value={f.doc} onChange={(doc) => setF({ ...f, doc })} />
              <F k="date"><DateField className={controls.input} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></F>
              <F k="time"><TimeField className={controls.input} value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} /></F>
              {claims.length > 0 && <F k="claim"><SelectField className={controls.select} value={f.claim} onChange={(e) => setF({ ...f, claim: e.target.value })}><option value="">-</option>{claims.map((c) => <option key={c.id} value={c.id}>{`${c.number} · ${c.payer_name}`}</option>)}</SelectField></F>}
              <DocPick doctors={doctors} value={f.ref} onChange={(ref) => setF({ ...f, ref })} k="referredBy" />
            </div>
          </div>
        </Modal>
      )}
      {a && (
        <Modal open size="lg" onClose={() => setSel('')} title={`${a.patient_name}${a.room ? ` · ${a.room.name}` : ''}`} footer={
          <>
            <button type="button" className={controls.btnGhost} onClick={() => printHtmlDocument(interimHtml(a, { asOn: today, business: localDb.settings.activeProfile()?.companyName ?? '', deposits: depositsOpen(a), mode, money }), fallback)}>{bT('interim')}</button>
            {a.status === 'admitted' && <button type="button" className={controls.btnOutline} onClick={() => run(() => discharge(a.id, today, new Date().toTimeString().slice(0, 5)))} data-discharge>{bT('discharge')}</button>}
            {a.status === 'discharged' && <button type="button" className={controls.btnPrimary} onClick={final} data-final-bill>{bT('finalBill')}</button>}
            {a.status === 'billed' && <><button type="button" className={controls.btnOutline} onClick={refund}>{bT('refund')}</button><button type="button" className={controls.btnPrimary} onClick={() => run(() => notify(money(applyDeposits(a.id))))}>{bT('applyDeposits')}</button></>}
          </>
        }>
          <div className={styles.stack} data-admission-open={a.number}>
            <p className={css.sub}><StatusBadge status={a.status} tone={a.status === 'admitted' ? 'partial' : a.status === 'discharged' ? 'sent' : 'paid'} label={bT(`as.${a.status}`)} /> {[a.number, a.uhid, formatDate(a.admit_date), nights(a)].filter(Boolean).join(' · ')}</p>
            <ul className={css.sheet}>
              {lines.map((l, i) => {
                const charge = a.charges?.[i - roomLine];
                return (
                  <li key={charge?.id ?? 'room'} className={css.row}>
                    <span className={css.who}><strong>{l.name}</strong><span>{l.quantity} × {money(Number(l.rate))}{Number(l.tax_rate) ? ` + ${l.tax_rate}%` : ` · ${bT('exempt')}`}</span></span>
                    <span className={css.meta}><strong>{money(linesGross([l]))}</strong></span>
                    {charge && a.status !== 'billed' && <button type="button" className="btn ghost sm icon" aria-label={`${svT('del')}: ${l.name}`} onClick={() => run(() => removeCharge(a.id, charge.id))}><X size={14} aria-hidden="true" /></button>}
                  </li>
                );
              })}
              {!lines.length && <li className={css.none}>{bT('noCharges')}</li>}
            </ul>
            {a.status !== 'billed' && (
              <div className={css.addRow}>
                {stock.length > 0 && <F k="medicine"><SelectField className={controls.select} value={ch.item} onChange={(e) => setCh({ ...ch, item: e.target.value })}><option value="">-</option>{stock.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</SelectField></F>}
                {!ch.item && <F k="charge"><input className={controls.input} value={ch.name} onChange={(e) => setCh({ ...ch, name: e.target.value })} data-charge-name /></F>}
                <F k="qty"><input className={controls.input} type="number" min={0} value={ch.qty} onChange={(e) => setCh({ ...ch, qty: e.target.value })} /></F>
                <F k="rate"><input className={controls.input} type="number" min={0} value={ch.rate} placeholder={ch.item ? String(stock.find((x) => x.id === ch.item)?.sale_price ?? '') : undefined} onChange={(e) => setCh({ ...ch, rate: e.target.value })} data-charge-rate /></F>
                <button type="button" className={controls.btnOutline} onClick={addCh} data-charge-add>{bT('addCharge')}</button>
              </div>
            )}
            <dl className={css.totals}>
              <div><dt>{bT('charges')}</dt><dd>{money(linesGross(lines))}</dd></div>
              <div><dt>{bT('deposits')}</dt><dd>{money(depositsOpen(a))}</dd></div>
              <div><dt>{bT(toPay(a) < 0 ? 'toReturn' : 'toPay')}</dt><dd>{money(Math.abs(toPay(a)))}</dd></div>
            </dl>
            {a.status !== 'billed' && (
              <div className={css.addRow}>
                <F k="deposit"><input className={controls.input} type="number" min={0} value={amt} onChange={(e) => setAmt(e.target.value)} /></F>
                <button type="button" className={controls.btnOutline} disabled={!(Number(amt) > 0)} onClick={deposit}>{bT('takeDeposit')}</button>
              </div>
            )}
          </div>
        </Modal>
      )}
      {can('settings.manage') && (
        <details className={styles.fold}>
          <summary>{bT('roomsSetup')}</summary>
          <F k="roomsHint"><textarea className={controls.textarea} rows={4} defaultValue={rooms.map((r) => `${r.name}, ${r.kind}, ${r.rate}`).join('\n')} onBlur={(e) => saveRooms(e.target.value)} data-rooms /></F>
          <F k="roomDay"><SelectField className={controls.select} value={mode} onChange={(e) => run(() => saveClinicSettings({ room_day: e.target.value as ClinicSettings['room_day'] }))}><option value="midnight">{bT('midnight')}</option><option value="24h">{bT('h24')}</option></SelectField></F>
          <F k="depositAlert"><input className={controls.input} type="number" min={0} defaultValue={s.deposit_alert ?? 0} onBlur={(e) => run(() => saveClinicSettings({ deposit_alert: Number(e.target.value) }))} /></F>
        </details>
      )}
      <Suspense fallback={null}><ClaimsView notify={notify} kind="health_tpa" /></Suspense>
    </>
  );
}

/* ── Lab ── */
function Lab({ run, patients, doctors, tick }: Ctx) {
  const nav = useNavigate();
  const today = todayInput();
  const [day, setDay] = useState(today);
  const [pt, setPt] = useState('');
  const [ref, setRef] = useState('');
  const [form, setForm] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [sel, setSel] = useState('');
  const [period, setPeriod] = useState({ from: today.slice(0, 8) + '01', to: today, bill: '' });
  /* eslint-disable react-hooks/exhaustive-deps */
  const tests = useMemo(() => loadTests(), [tick]);
  const orders = useMemo(() => loadOrders(), [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const book = () => {
    const p = patients.find((x) => x.id === pt);
    if (run(() => saveOrder({ date: day, patient_id: p?.id, patient_name: p?.name ?? '', sex: p?.patient?.sex, age: p ? ageOn(p, day) : undefined, referrer: refOf(doctors, ref), test_ids: picked }), bT('ordered'))) { setPicked([]); setPt(''); setForm(false); }
  };
  const o = orders.find((x) => x.id === sel);
  const now = new Date();
  const due = outsourcedDue(orders, period.from, period.to);
  const late = (x: LabOrder) => tatBreached(x, now);
  const mine = orders.filter((x) => x.date === day);
  const total = tests.filter((t) => picked.includes(t.id)).reduce((s, t) => s + (Number(t.price) || 0), 0);
  const isDone = (x: LabOrder) => x.report === 'final' || x.report === 'delivered';
  const bookBtn = <button type="button" className={controls.btnPrimary} onClick={() => setForm(true)} data-lab-add><Plus size={16} aria-hidden="true" /> {bT('order')}</button>;
  return (
    <>
      <div className={css.tools}><DayStepper value={day} onChange={setDay} label={bT('date')} /><span className={css.gap} />{mine.length > 0 && bookBtn}</div>
      {mine.length > 0 && (
        <dl className={css.figures}>
          <div><dt>{bT('toCollect')}</dt><dd>{mine.flatMap((x) => x.samples).filter((x) => x.status === 'to_collect').length}</dd></div>
          <div><dt>{bT('toReport')}</dt><dd>{mine.filter((x) => !isDone(x)).length}</dd></div>
          <div><dt>{bT('ready')}</dt><dd>{mine.filter(isDone).length}</dd></div>
          <div><dt>{bT('late')}</dt><dd>{mine.filter(late).length}</dd></div>
        </dl>
      )}
      {!mine.length ? <EmptyState icon={FlaskConical} title={bT('noOrders')} action={bookBtn} /> : (
        <ul className={css.sheet}>
          {mine.map((x) => (
            <li key={x.id} className={cn(css.row, css.wrap)}>
              <button type="button" className={css.open} onClick={() => setSel(x.id)} data-order={x.number}>
                <Avatar name={x.patient_name} size={36} />
                <span className={css.who}><strong>{x.patient_name}</strong><span>{x.tests.map((t) => t.code).join(', ')} · {x.number}</span>{late(x) && <span className={css.alert}>{bT('late')}</span>}</span>
              </button>
              <span className={css.samples}>
                {x.samples.map((s, i) => (
                  <span key={i} className={css.sample}><span>{s.type}: {bT(`ss.${s.status}`)}</span>
                    {s.status !== 'done' && <button type="button" className={btn} onClick={() => run(() => advanceSample(x.id, i))} aria-label={`${s.type}: ${bT(`ss.${NEXT_SAMPLE[s.status]}`)}`}><Check size={14} aria-hidden="true" /> {bT(`ss.${NEXT_SAMPLE[s.status]}`)}</button>}</span>
                ))}
              </span>
              <StatusBadge status={x.report} tone={isDone(x) ? 'paid' : x.report === 'partial' ? 'partial' : 'draft'} label={`${bT('report')}: ${bT(`rs.${x.report}`)}${x.amended_at ? ` · ${bT('amended')}` : ''}`} />
              <button type="button" className={btn} onClick={() => setSel(x.id)}>{bT(isDone(x) ? 'report' : 'results')}</button>
            </li>
          ))}
        </ul>
      )}
      {form && (
        <Modal open onClose={() => setForm(false)} title={bT('order')}
          footer={<><button type="button" className={controls.btnOutline} onClick={() => setForm(false)}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} disabled={!pt || !picked.length} onClick={book} data-lab-order>{bT('order')}{total > 0 ? ` · ${money(total)}` : ''}</button></>}>
          <div className={styles.stack}>
            <PatientPick patients={patients} value={pt} onChange={(c) => setPt(c?.id ?? '')} run={run} />
            {tests.length > 0 ? <div className={styles.checks}>{tests.map((t) => <label key={t.id} className={controls.check}><input type="checkbox" checked={picked.includes(t.id)} onChange={(e) => setPicked(e.target.checked ? [...picked, t.id] : picked.filter((x) => x !== t.id))} data-lab-test={t.code} /> {t.name} · {money(t.price)}</label>)}</div>
              : <p className={controls.hint}>{bT('noTests')}</p>}
            <DocPick doctors={doctors} value={ref} onChange={setRef} k="referredBy" />
          </div>
        </Modal>
      )}
      {o && <Results key={o.id} o={o} run={run} onClose={() => setSel('')} onBill={() => { let inv: InvoiceRecord | undefined; if (run(() => { inv = billOrder(o.id, today); }, bT('billed')) && inv) open(nav, inv); }} />}
      <details className={styles.fold}>
        <summary>{bT('outsourced')}</summary>
        <div className={styles.bar}>
          <DateField className={controls.input} value={period.from} onChange={(e) => setPeriod({ ...period, from: e.target.value })} aria-label={bT('from')} />
          <DateField className={controls.input} value={period.to} onChange={(e) => setPeriod({ ...period, to: e.target.value })} aria-label={bT('to')} />
          <input className={controls.input} placeholder={bT('billNo')} value={period.bill} onChange={(e) => setPeriod({ ...period, bill: e.target.value })} />
        </div>
        <ul className={styles.list}>{due.map((d) => <li key={d.vendor_id || d.vendor}>{d.vendor} · {money(d.cost)} · {d.orders.length} <button type="button" className={btn} onClick={() => run(() => bookOutsourcedBill(d.vendor_id || d.vendor, period.from, period.to, period.bill))}>{bT('bookBill')}</button></li>)}</ul>
      </details>
    </>
  );
}

function Results({ o, run, onBill, onClose }: { o: LabOrder; run: Run; onBill: () => void; onClose: () => void }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const [vals, setVals] = useState<Record<string, string>>(o.results);
  const [csv, setCsv] = useState('');
  const staff = useMemo(() => loadStaff(), []);
  const [by, setBy] = useState<string[]>(o.verified_by ?? []);
  const [show, setShow] = useState(false);
  const [unknown, setUnknown] = useState(''); // UX-C R9: unknown CSV codes are inline text, not a browser alert
  const save = async () => {
    const crit = o.tests.flatMap((t) => t.params.filter((p) => ['CH', 'CL'].includes(flagOf(p, vals[resultKey(t.id, p.code)] ?? '', o.sex, o.age))).map((p) => p.name));
    if (crit.length && !(await ask({ title: svT('save'), message: bT('critical', { list: crit.join(', ') }), confirmLabel: svT('save') }))) return;
    run(() => enterResults(o.id, vals, by));
  };
  const input = (tid: string, p: LabParam) => {
    const k = resultKey(tid, p.code);
    const props = { className: controls.input, value: vals[k] ?? '', 'aria-label': p.name, 'data-result': p.code, onChange: (e: { target: { value: string } }) => setVals({ ...vals, [k]: e.target.value }) };
    return p.kind === 'option' ? <SelectField {...props} className={controls.select}><option value="" />{(p.options ?? []).map((x) => <option key={x}>{x}</option>)}</SelectField> : <input {...props} inputMode={p.kind === 'numeric' ? 'decimal' : undefined} />;
  };
  const labels = () => printHtmlDocument(labelSheetHtml(o.samples.map((x) => ({ name: `${o.patient_name} · ${x.type}`, code: o.number.replace(/\//g, '-'), copies: 1, note: [o.uhid, o.date].filter(Boolean).join(' · ') })), { layout: layoutById('lab-sample'), price: 'none' }), fallback);
  const applyCsv = () => { const r = parseResultsCsv(csv, o.tests); setVals({ ...vals, ...r.results }); setUnknown(r.unknown.length ? bT('unknown', { list: r.unknown.join(', ') }) : ''); };
  return (
    <Modal open size="lg" onClose={onClose} title={`${o.patient_name} · ${o.number}`} footer={
      <>
        <Menu label={o.number} align="start" trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={bT('more')} triggerClassName="btn ghost icon" items={[
          { label: bT('labels'), icon: <Tags size={16} />, onSelect: labels },
          { label: bT('sentWa'), icon: <Check size={16} />, onSelect: () => run(() => logDelivery(o.id, 'whatsapp')) },
        ]} />
        <span className={css.gap} />
        {!liveInvoice(o.invoice_id) && <button type="button" className={controls.btnOutline} onClick={onBill}>{svT('bill')}</button>}
        <button type="button" className={controls.btnOutline} aria-expanded={show} onClick={() => setShow(!show)} data-report-preview>{bT('report')}</button>
        <button type="button" className={controls.btnPrimary} onClick={() => void save()} data-results-save>{svT('save')}</button>
      </>
    }>
      <div className={styles.stack} data-results={o.number}>
        {o.tests.map((t) => (
          <section key={t.id} className={css.group}>
            <h2>{t.name}</h2>
            <ul className={css.sheet}>
              {t.params.map((p) => {
                const fl = flagOf(p, vals[resultKey(t.id, p.code)] ?? '', o.sex, o.age);
                const range = rangeText(rangeFor(p, o.sex, o.age));
                return (
                  <li key={p.code} className={css.result}>
                    <span className={css.who}><strong>{p.name}</strong>{range && <span>{bT('normal', { r: `${range} ${p.unit ?? ''}`.trim() })}</span>}</span>
                    {input(t.id, p)}
                    <span className={css.unit}>{p.unit}</span>
                    <strong className={cn(css.flag, fl && css.alert)} title={fl ? bT(fl.endsWith('H') ? 'high' : 'low') : undefined}>{fl}</strong>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
        {staff.length > 0 && <div className={styles.form}>{[0, 1].map((i) => <F key={i} k="verifiedBy"><SelectField className={controls.select} value={by[i] ?? ''} onChange={(e) => { const n = [...by]; n[i] = e.target.value; setBy(n); }}><option value="">-</option>{staff.map((s) => <option key={s.id} value={s.name}>{s.name}</option>)}</SelectField></F>)}</div>}
        <details className={styles.fold}>
          <summary>{bT('fromAnalyser')}</summary>
          <div className={styles.stack}>
            <F k="csvPaste"><textarea className={controls.textarea} rows={2} value={csv} onChange={(e) => setCsv(e.target.value)} /></F>
            <button type="button" className={btn} onClick={applyCsv}>{bT('applyCsv')}</button>
          </div>
        </details>
        {unknown && <p className={controls.error} role="alert">{unknown}</p>}
      {show && <LabReportPrint o={{ ...o, results: vals }} signers={by.filter(Boolean).map((n) => { const s = staff.find((x) => x.name === n); const d = s?.doctor_id ? doctorsDb.get(s.doctor_id) : undefined; return { name: n, qual: d?.qualification }; })} onPrint={() => run(() => logDelivery(o.id, 'print'))} />}
        {askNode}
      </div>
    </Modal>
  );
}

/* ── Test master ── */
function Tests({ run, tick }: Ctx) {
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  const tests = useMemo(() => loadTests(), [tick]);
  const blank = { id: '', code: '', name: '', dept: '', sample: '', tat: '', price: '', note: '', vendor: '', cost: '', panel: [] as string[], params: '' };
  const [f, setF] = useState(blank);
  const [form, setForm] = useState(false);
  const set = (p: Partial<typeof blank>) => setF((x) => ({ ...x, ...p }));
  // Parameters, one per line: code, name, unit, ranges, critical low, critical high (ranges "M 13-17; F 12-15", text = text result).
  const params = (text: string): LabParam[] => text.split('\n').map((l) => l.split(',').map((x) => x.trim())).filter((x) => x[0] && x[1]).map(([code, name, unit, ranges, cl, ch]) => {
    const rs = parseRanges(ranges ?? '');
    return { code, name, ...(unit ? { unit } : {}), kind: rs.some((r) => r.text) ? 'text' : 'numeric', ranges: rs, ...(cl ? { crit_low: Number(cl) } : {}), ...(ch ? { crit_high: Number(ch) } : {}) };
  });
  const save = () => { if (run(() => {
    saveTest({ ...(f.id ? { id: f.id } : {}), code: f.code, name: f.name, dept: f.dept || undefined, sample: f.sample || undefined, tat: Number(f.tat) || undefined, price: Number(f.price) || 0, note: f.note || undefined, panel: f.panel.length ? f.panel : undefined, params: params(f.params), ...(Number(f.cost) > 0 ? { outsourced: { vendor_name: f.vendor || undefined, cost: Number(f.cost) } } : {}) });
    setF(blank);
  })) setForm(false); };
  const edit = (t: LabTest) => { setForm(true); setF({ id: t.id, code: t.code, name: t.name, dept: t.dept ?? '', sample: t.sample ?? '', tat: String(t.tat ?? ''), price: String(t.price), note: t.note ?? '', vendor: t.outsourced?.vendor_name ?? '', cost: String(t.outsourced?.cost ?? ''), panel: t.panel ?? [], params: t.params.map((p) => [p.code, p.name, p.unit ?? '', rangesText(p.ranges), p.crit_low ?? '', p.crit_high ?? ''].join(', ')).join('\n') }); };
  const importCsv = (text: string) => run(() => { for (const t of testsFromCsv(parseCsv(text))) saveTest({ ...t, id: tests.find((x) => x.code.toUpperCase() === t.code.toUpperCase())?.id }); });
  const txt = (k: 'code' | 'name' | 'dept' | 'sample' | 'tat' | 'price' | 'note' | 'vendor' | 'cost', l: BKey) => <F k={l}><input className={controls.input} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-test-field={k} /></F>;
  const newBtn = <button type="button" className={controls.btnPrimary} onClick={() => { setF(blank); setForm(true); }} data-test-new><Plus size={16} aria-hidden="true" /> {bT('newTest')}</button>;
  return (
    <>
      <div className={css.tools}>
        {tests.length > 0 && <button type="button" className={ghost} onClick={() => downloadText('lab-tests.csv', toCsv(testsCsvRows(tests)), 'text/csv')}>{svT('csv')}</button>}
        <label className={ghost}>{bT('importCsv')}<input type="file" accept=".csv,text/csv" hidden onChange={(e) => { const file = e.target.files?.[0]; if (file) void file.text().then(importCsv); }} /></label>
        <span className={css.gap} />{tests.length > 0 && newBtn}
      </div>
      {!tests.length ? <EmptyState icon={FlaskConical} title={bT('noTests')} action={newBtn} /> : (
        <ul className={css.sheet}>
          {tests.map((t) => (
            <li key={t.id} className={css.row}>
              <button type="button" className={css.open} onClick={() => edit(t)}><span className={css.who}><strong>{t.name}</strong><span>{[t.code, t.dept, t.sample, t.panel?.length ? `${bT('panel')} (${t.panel.length})` : `${t.params.length} ${bT('params')}`].filter(Boolean).join(' · ')}</span></span></button>
              <span className={css.meta}><strong>{money(t.price)}</strong></span>
            </li>
          ))}
        </ul>
      )}
      {form && (
        <Modal open size="lg" onClose={() => setForm(false)} title={f.id ? f.name || bT('newTest') : bT('newTest')}
          footer={<><button type="button" className={controls.btnOutline} onClick={() => setForm(false)}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} onClick={save} data-test-save>{svT('save')}</button></>}>
          <div className={styles.stack}>
            <div className={styles.form}>{txt('name', 'name')}{txt('code', 'code')}{txt('price', 'price')}{txt('dept', 'dept')}{txt('sample', 'sample')}{txt('tat', 'tat')}{txt('vendor', 'refLab')}{txt('cost', 'refCost')}{txt('note', 'interp')}</div>
            <F k="paramsHint"><textarea className={controls.textarea} rows={4} value={f.params} onChange={(e) => set({ params: e.target.value })} data-test-params /></F>
            {tests.some((t) => t.id !== f.id) && <fieldset className={styles.checks}><legend className={controls.label}>{bT('panelOf')}</legend>{tests.filter((t) => t.id !== f.id).map((t) => <label key={t.id} className={controls.check}><input type="checkbox" checked={f.panel.includes(t.id)} onChange={(e) => set({ panel: e.target.checked ? [...f.panel, t.id] : f.panel.filter((x) => x !== t.id) })} /> {t.code}</label>)}</fieldset>}
          </div>
        </Modal>
      )}
    </>
  );
}

/* ── Referrals ── */
function Referrals({ run, doctors, tick, notify }: Ctx) {
  const today = todayInput();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [rf, setRf] = useState({ doc: '', amount: '', kind: 'cash' as 'cash' | 'benefit' });
  const [tds, setTds] = useState(true);
  const s = readClinicSettings();
  /* eslint-disable react-hooks/exhaustive-deps */
  const invoices = useMemo(() => getTable<InvoiceRecord>('invoices'), [tick]);
  const payouts = useMemo(() => loadPayouts(), [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const staff = useMemo(() => loadStaff(), []);
  const from = `${month}-01`;
  const to = `${month}-31`;
  const rows = referralReport({ invoices, visits: loadVisits(), orders: loadOrders(), admissions: loadAdmissions() }, from, to);
  const consultants = doctors.filter((d) => d.share && d.staff_id);
  const rule = referralRule(today);
  return (
    <>
      <div className={styles.bar}>
        <DateField className={controls.input} mode="month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label={svT('month')} style={{ maxWidth: '11rem' }} />
        <button type="button" className={btn} onClick={() => downloadText(`referrals-${month}.csv`, toCsv(referralCsvRows(rows)), 'text/csv')}>{svT('csv')}</button>
      </div>
      <div className={surface.tableWrap}>
        <table className={surface.table} data-referral-report>
          <thead><tr><th>{bT('referredBy')}</th><th>{bT('patients')}</th><th>{bT('documents')}</th><th>{bT('value')}</th></tr></thead>
          <tbody>{rows.map((r) => <tr key={r.key}><td>{r.name}</td><td>{r.patients}</td><td>{r.documents}</td><td>{money(r.value)}</td></tr>)}</tbody>
        </table>
      </div>
      <h4>{bT('feeShare')}</h4>
      <label className={controls.check}><input type="checkbox" checked={tds} onChange={(e) => setTds(e.target.checked)} /> {svT('payoutTds')}</label>
      <ul className={styles.list}>
        {consultants.map((d) => {
          const st = feeShare(d, month, invoices);
          const person = staff.find((x) => x.id === d.staff_id);
          const done = person ? paidOut(payouts, person.id, month) : false;
          return <li key={d.id} data-fee-share={d.name}>{d.name} · {d.share?.pct ? `${d.share.pct}%` : `₹${d.share?.per_visit} / ${bT('visit')}`} · {st.lines.length} · <strong>{money(st.total)}</strong> {done ? svT('paidOut') : person && st.total > 0 && <button type="button" className={btn} onClick={() => run(() => payFeeShare(person, month, st, today, tds))}>{svT('payout')}</button>}</li>;
        })}
      </ul>
      <h4>{bT('refPay')}</h4>
      <p className={controls.hint} role="note" data-referral-caution>{rule.caution}</p>
      {can('settings.manage') && <Toggle label={bT('refSwitch', { ledger: rule.ledger })} checked={!!s.record_referral_payments} onChange={(on) => run(() => saveClinicSettings({ record_referral_payments: on }))} />}
      {s.record_referral_payments && (
        <div className={styles.bar}>
          <SelectField className={controls.select} value={rf.doc} onChange={(e) => setRf({ ...rf, doc: e.target.value })} aria-label={bT('doctor')}><option value="">{bT('doctor')}</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</SelectField>
          <input className={controls.input} type="number" min={0} value={rf.amount} onChange={(e) => setRf({ ...rf, amount: e.target.value })} aria-label={bT('value')} style={{ maxWidth: '8rem' }} />
          <SelectField className={controls.select} value={rf.kind} onChange={(e) => setRf({ ...rf, kind: e.target.value as 'cash' })}><option value="cash">{bT('refCash')}</option><option value="benefit">{bT('refKind')}</option></SelectField>
          <button type="button" className={btn} onClick={() => { const d = doctors.find((x) => x.id === rf.doc); if (d) run(() => { const r = bookReferral(d, Number(rf.amount), today, rf.kind, true); if (r.remind194R) notify(bT('r194'), 'info'); }); }}>{bT('book')}</button>
        </div>
      )}
    </>
  );
}

/* ── Rate list ── */
function Rates({ run, tick }: Ctx) {
  /* eslint-disable-next-line react-hooks/exhaustive-deps */
  const s = useMemo(() => readClinicSettings(), [tick]);
  const items = useMemo(() => [...localDb.items.getAll(), ...getTable<{ id: string; name: string; sale_price?: number; unit?: string; sv_class?: never }>('stock_items')], []);
  const [names, setNames] = useState<Record<string, string>>(s.rate_names ?? {});
  const [lang, setLang] = useState(s.rate_lang ?? 'हिन्दी');
  const [size, setSize] = useState<'A4' | 'A3'>('A4');
  const rows = rateRows(items, { rate_names: names });
  const today = todayInput();
  const print = () => {
    printHtmlDocument(rateListHtml(rows, { business: localDb.settings.activeProfile()?.companyName ?? '', asOn: today, lang, size, money }), fallback);
    if (can('settings.manage')) run(() => saveClinicSettings({ rate_names: names, rate_lang: lang, rates_printed: printedStamp(rows, today) }));
  };
  return (
    <>
      {ratesOutOfDate(rows, s) && <p className={controls.hint} role="alert" data-rates-stale>{bT('stale')}</p>}
      <div className={styles.form}>
        <F k="lang"><input className={controls.input} value={lang} onChange={(e) => setLang(e.target.value)} /></F>
        <SelectField className={controls.select} value={size} onChange={(e) => setSize(e.target.value as 'A4')} aria-label="A4 / A3"><option>A4</option><option>A3</option></SelectField>
        <button type="button" className={controls.btnPrimary} onClick={print}>{svT('print')}</button>
      </div>
      {!rows.length && <p className={controls.hint}>{bT('noRates')}</p>}
      <table className={styles.lines}>
        <tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}</td><td><input className={controls.input} value={names[r.id] ?? ''} onChange={(e) => setNames({ ...names, [r.id]: e.target.value })} aria-label={lang} /></td><td>{money(r.rate)}</td><td>{r.unit}</td></tr>)}</tbody>
      </table>
    </>
  );
}
