/**
 * SV-D workshop desk (Time → Workshop, pack `workshop`), one lazy chunk. Views: *jobs* (take a vehicle / appliance in,
 * the board by status with age colours, moves, parts issued to the job, technician clocks, job card / gate pass prints,
 * `wa.me` "ready", *Bill job*), *estimates* (labour ops × class rate, parts, outside work → a quotation; approvals log;
 * `wa.me` approval request), *claims* (motor claim on a job, the per-line / per-head split, then SV-A5's claims desk),
 * *reminders* (service and insurance due, AMC visits → job), *labour* (operations, workshop settings, efficiency) and
 * *vehicles* (master and history). Engines: `lib/services/sv-*` over RT-D4. Working papers — verify with your CA.
 */
import { ArrowRight, BellRing, Calculator, Car, Ellipsis, Plus, Printer, ReceiptText, ShieldCheck, Timer, Trash2, Wrench, X } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { InvoiceItem, InvoiceRecord } from '../../types/invoice';
import type { ServiceJob, ServiceStatus } from '../../types/retail-r9';
import type { JobApproval, ServiceAsset, VehicleClass, WorkshopSettings } from '../../types/services-r10';
import { getTable } from '../../lib/storage';
import { keepInView } from '../../lib/keep-in-view';
import { localDb } from '../../lib/localDb';
import { stockDb } from '../../lib/inventory';
import { godownsDb, transfersDb } from '../../lib/godowns';
import { amcDb } from '../../lib/amc';
import { timeDb } from '../../lib/timesheets';
import { num, round2 } from '../../lib/invoice-calc';
import { cn, formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { getLanguage, useT } from '../../i18n';
import { rtdT } from '../../i18n/areas/retail-r9d';
import { wsT, type WsKey } from '../../i18n/areas/services-r10d';
import { waLink } from '../../lib/services/sv-appointments';
import { readServiceSettings } from '../../lib/services/sv-settings';
import { loadStaff } from '../../lib/services/sv-staff';
import { claimLiveBills, loadClaims } from '../../lib/services/sv-claims';
import { liveInvoiceIds } from '../../lib/services/sv-patients';
import { ageMonths, assetJobs, assetLabel, DEFAULT_CHECKLIST, deleteAsset, lastKm, lastService, loadAssets, readWorkshopSettings, saveAsset, saveWorkshopSettings } from '../../lib/services/sv-assets';
import { board, loadWorkshopJobs, movesFrom, moveWorkshopJob, openJob } from '../../lib/services/sv-jobs-workshop';
import { approveEstimate, billWorkshopJob, labourLine, makeEstimate, partLine, subletLine } from '../../lib/services/sv-estimates';
import { issuedNet, issueParts, returnParts, WIP_NAME } from '../../lib/services/sv-parts-issue';
import { clockIn, clockOut, deleteLabourOp, efficiency, loadLabourOps, saveLabourOp } from '../../lib/services/sv-labour';
import { billMotorClaim, motorBuckets, openMotorClaim, PART_CATEGORIES, type PartCategory } from '../../lib/services/sv-motor-claims';
import { amcDue, dueList, reminderText } from '../../lib/services/sv-reminders';
import ClaimsView from './ClaimsView';
import { printWorkshop } from './WorkshopJobCardPrint';
import controls from '../../styles/controls.module.css';
import { svT } from '../../i18n/areas/services-r10a';
import styles from './services.module.css';
import css from './desk.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk, useAskText } from '../ui/ConfirmDialog';
import { Menu } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { showTime } from '../ui/pickers/format';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { TypedInput } from '../ui/TypedInput';

type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
type Form = Record<string, string>;
type Run = (fn: () => string | void) => boolean;
const VIEWS = ['jobs', 'estimates', 'claims', 'reminders', 'labour', 'vehicles'] as const;
const CLASSES: readonly VehicleClass[] = ['hatch', 'sedan', 'suv', '2W', '3W', 'commercial'];
const sm = `${controls.btnOutline} ${controls.btnSm}`;
const gh = `${controls.btnGhost} ${controls.btnSm}`;
const opts = (rows: readonly (readonly [string, string])[], blank = true) => <>{blank && <option value="">-</option>}{rows.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</>;

/** Labelled inputs: [key, type | options, label]; `data-ws-<key>` on each control. */
function Fields({ spec, f, set }: { spec: readonly (readonly [string, (string | readonly (readonly [string, string])[])?, string?])[]; f: Form; set: (f: Form) => void }) {
  return (
    <div className={styles.form}>
      {spec.map(([k, t, label]) => (
        <label key={k} className={controls.field}>
          <span className={controls.label}>{label ?? wsT(k as WsKey)}</span>
          {Array.isArray(t)
            ? <SelectField className={controls.select} value={f[k] ?? ''} onChange={(e) => set({ ...f, [k]: e.target.value })} {...{ [`data-ws-${k}`]: '' }}>{opts(t)}</SelectField>
            : t === 'area'
              ? <textarea className={controls.textarea} rows={3} value={f[k] ?? ''} onChange={(e) => set({ ...f, [k]: e.target.value })} {...{ [`data-ws-${k}`]: '' }} />
              : <TypedInput className={controls.input} type={(t as string) || 'text'} value={f[k] ?? ''} onChange={(e) => set({ ...f, [k]: e.target.value })} {...{ [`data-ws-${k}`]: '' }} />}
        </label>
      ))}
    </div>
  );
}

const Checks = ({ label, rows, on, set }: { label: string; rows: readonly (readonly [string, string])[]; on: string[]; set: (v: string[]) => void }) => (
  <fieldset className={styles.checks}>
    <legend className={controls.label}>{label}</legend>
    {rows.map(([id, name]) => <label key={id} className={controls.check}><input type="checkbox" checked={on.includes(id)} onChange={() => set(on.includes(id) ? on.filter((y) => y !== id) : [...on, id])} /> {name}</label>)}
  </fieldset>
);

/** A form in a sheet: Cancel and one blue button. */
const Sheet = ({ title, onClose, save, label, disabled, hook, wide, children }: { title: string; onClose: () => void; save: () => void; label: string; disabled?: boolean; hook: string; wide?: boolean; children: ReactNode }) => (
  <Modal open size={wide ? 'lg' : 'md'} onClose={onClose} title={title}
    footer={<><button type="button" className={controls.btnOutline} onClick={onClose}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} disabled={disabled} onClick={save} {...{ [hook]: '' }}>{label}</button></>}>
    <div className={styles.stack}>{children}</div>
  </Modal>
);

interface Ctx {
  jobs: ServiceJob[];
  assets: ServiceAsset[];
  invoices: InvoiceRecord[];
  settings: WorkshopSettings;
  staff: { id: string; name: string }[];
  day: string;
  shop: string;
  run: Run;
}

export default function WorkshopDesk({ view, notify }: { view?: string; notify: Notify }) {
  useT();
  const v = (VIEWS as readonly string[]).includes(view ?? '') ? (view as (typeof VIEWS)[number]) : 'jobs';
  const [tick, setTick] = useState(0);
  const run: Run = (fn) => {
    try {
      notify(fn() || wsT('save') + ' ✓');
      setTick((n) => n + 1);
      return true;
    } catch (e) {
      notify((e as Error).message, 'error');
      return false;
    }
  };
  /* eslint-disable react-hooks/exhaustive-deps */
  const data = useMemo(() => ({
    jobs: loadWorkshopJobs(), assets: loadAssets(), invoices: getTable<InvoiceRecord>('invoices'), settings: readWorkshopSettings(), staff: loadStaff(),
    day: todayInput(), shop: localDb.settings.activeProfile()?.companyName ?? '',
  }), [tick]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const c: Ctx = { ...data, run };
  return (
    <section className={css.desk} data-workshop-desk={v} data-tick={tick}>
      <span className={cn(controls.segment, styles.fit)}>
        {VIEWS.map((id) => <Link key={id} ref={id === v ? keepInView : undefined} to={`/time?tab=workshop&view=${id}`} aria-current={id === v ? 'page' : undefined} className={id === v ? controls.segmentBtnActive : controls.segmentBtn}>{wsT(`v.${id}`)}</Link>)}
      </span>
      {v === 'estimates' ? <Estimates c={c} /> : v === 'claims' ? <><MotorClaims c={c} /><ClaimsView key={tick} notify={notify} kind="motor" /></> : v === 'reminders' ? <Reminders c={c} /> : v === 'labour' ? <Labour c={c} /> : v === 'vehicles' ? <Vehicles c={c} /> : <Jobs c={c} />}
      {v !== 'claims' && <p className={controls.hint}>{wsT('wp')}</p>}
    </section>
  );
}

const plate = (a: Pick<ServiceAsset, 'reg_no' | 'serial' | 'model'>) => a.reg_no || a.serial || a.model;
const makeModel = (a: ServiceAsset) => [a.make, a.model, a.variant].filter(Boolean).join(' ');
const jobOpts = (jobs: readonly ServiceJob[]) => jobs.map((j) => [j.id, `${j.asset.reg_no ?? j.asset.serial ?? j.asset.model} · ${j.customer} · ${j.number}`] as const);

/* ── Vehicles: picker and form ── */

const ASSET_KEYS = ['reg_no', 'make', 'model', 'variant', 'fuel', 'year', 'vin', 'engine_no', 'colour', 'serial', 'site', 'owner_name', 'phone', 'insurer', 'policy_no', 'policy_expiry'] as const;
const APPLIANCE_NO = ['reg_no', 'variant', 'fuel', 'vin', 'engine_no', 'insurer', 'policy_no', 'policy_expiry'];
const FIRST = ['reg_no', 'serial', 'make', 'model', 'owner_name', 'phone', 'site'];

function VehicleDialog({ c, start, typed = '', onClose, onSaved }: { c: Ctx; start?: ServiceAsset; typed?: string; onClose: () => void; onSaved?: (a: ServiceAsset) => void }) {
  const [f, setF] = useState<Form>((): Form => (start
    ? { kind: start.kind, cls: start.vclass ?? '', owner: start.client_id ?? '', ...Object.fromEntries(ASSET_KEYS.map((k) => [k, String(start[k] ?? '')])) }
    : { kind: 'vehicle', reg_no: typed }));
  const clients = localDb.clients.getAll().filter((x) => x.id && x.name?.trim());
  const save = () => {
    let a: ServiceAsset | undefined;
    const ok = c.run(() => {
      const owner = clients.find((x) => x.id === f.owner);
      const rest = Object.fromEntries(ASSET_KEYS.filter((k) => start || f[k]?.trim()).map((k) => [k, !f[k]?.trim() ? undefined : k === 'year' ? num(f[k]) : f[k].trim()]));
      a = saveAsset({ ...start, ...rest, kind: f.kind as 'vehicle', model: f.model ?? '', owner_name: f.owner_name?.trim() || owner?.name || '', ...(owner ? { client_id: owner.id, phone: f.phone?.trim() || owner.phone } : {}), ...(f.cls ? { vclass: f.cls as VehicleClass } : {}) });
      return assetLabel(a);
    });
    if (!ok || !a) return;
    onSaved?.(a);
    onClose();
  };
  const keys = ASSET_KEYS.filter((k) => (f.kind === 'appliance' ? !APPLIANCE_NO.includes(k) : !['serial', 'site'].includes(k)));
  const spec = (ks: readonly (typeof ASSET_KEYS)[number][]) => ks.map((k) => [k, k === 'year' ? 'number' : k === 'policy_expiry' ? 'date' : '', k === 'policy_no' ? wsT('policy') : undefined] as const);
  return (
    <Sheet title={start ? assetLabel(start) : wsT('newVehicle')} onClose={onClose} save={save} label={wsT('save')} hook="data-ws-asset-save">
      <span className={cn(controls.segment, styles.fit)} role="group" aria-label={wsT('kind')}>
        {(['vehicle', 'appliance'] as const).map((k) => <button key={k} type="button" aria-pressed={f.kind === k} className={f.kind === k ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => setF({ ...f, kind: k })}>{wsT(`k.${k}`)}</button>)}
      </span>
      <Fields f={f} set={setF} spec={[...spec(keys.filter((k) => FIRST.includes(k))), ...(f.kind === 'vehicle' ? [['cls', CLASSES.map((x) => [x, wsT(`cl.${x}`)] as const)] as const] : []), ...(clients.length ? [['owner', clients.map((x) => [x.id!, x.name] as const)] as const] : [])]} />
      <details className={styles.fold}><summary>{wsT('more')}</summary><Fields f={f} set={setF} spec={spec(keys.filter((k) => !FIRST.includes(k)))} /></details>
    </Sheet>
  );
}

/** Find a vehicle by its number, owner or phone; a new one is added from the same box. */
function VehiclePick({ c, value, onChange }: { c: Ctx; value: string; onChange: (id: string) => void }) {
  const [q, setQ] = useState('');
  const [add, setAdd] = useState(false);
  const who = (a: ServiceAsset) => <span className={css.who}><strong>{plate(a)}</strong><span>{[makeModel(a), a.owner_name, a.phone].filter(Boolean).join(' · ')}</span></span>;
  const picked = c.assets.find((a) => a.id === value);
  if (picked) return <div className={css.picked} data-ws-picked={picked.id}><Car size={24} aria-hidden="true" />{who(picked)}<button type="button" className={gh} onClick={() => onChange('')}>{wsT('change')}</button></div>;
  const key = q.replace(/\s+/g, '').toLowerCase();
  const list = c.assets.filter((a) => [a.reg_no, a.serial, makeModel(a), a.owner_name, a.phone].some((x) => (x ?? '').replace(/\s+/g, '').toLowerCase().includes(key)));
  return (
    <div className={css.pick}>
      <label className={controls.field}><span className={controls.label}>{wsT('findVehicle')}</span><input className={controls.input} value={q} autoComplete="off" onChange={(e) => setQ(e.target.value)} data-ws-find /></label>
      <ul className={css.options}>
        {(key ? list : [...list].reverse()).slice(0, 5).map((a) => <li key={a.id}><button type="button" className={css.option} onClick={() => onChange(a.id)} data-ws-pick={a.id}><Car size={20} aria-hidden="true" />{who(a)}</button></li>)}
        <li><button type="button" className={css.option} onClick={() => setAdd(true)} data-ws-pick-new><Plus size={20} aria-hidden="true" /><span className={css.who}><strong>{q.trim() ? wsT('addAs', { n: q.trim().toUpperCase() }) : wsT('newVehicle')}</strong></span></button></li>
      </ul>
      {add && <VehicleDialog c={c} typed={/\d/.test(q) ? q.trim().toUpperCase() : ''} onClose={() => setAdd(false)} onSaved={(a) => onChange(a.id)} />}
    </div>
  );
}

/* ── SV-D1 jobs: the workshop floor ── */

const COLS: readonly (readonly [WsKey, readonly ServiceStatus[]])[] = [
  ['col.in', ['received', 'diagnosed']],
  ['col.wait', ['estimate_sent', 'awaiting_insurer', 'awaiting_parts', 'at_service_centre']],
  ['col.work', ['approved', 'in_repair', 'quality_check']],
  ['col.ready', ['ready']],
];
/** The usual next step; the other allowed moves are under "…". */
const NEXT: Partial<Record<ServiceStatus, ServiceStatus>> = { received: 'diagnosed', diagnosed: 'approved', estimate_sent: 'approved', awaiting_insurer: 'approved', approved: 'in_repair', awaiting_parts: 'in_repair', in_repair: 'ready', quality_check: 'ready', at_service_centre: 'ready', ready: 'delivered' };
const isBilled = (j: ServiceJob) => !!j.invoice_id || !!j.billed_on;

/** A day and a time as one local stamp; a day alone gets the usual time, a time alone is today. */
const stamp = (day: string | undefined, time: string | undefined, usual: string) => (day || time ? `${day || todayInput()}T${time || usual}` : undefined);

function JobDialog({ c, asset: first, bays, onClose }: { c: Ctx; asset: string; bays: readonly (readonly [string, string])[]; onClose: () => void }) {
  const [f, setF] = useState<Form>({ asset: first });
  const [chk, setChk] = useState<string[]>([]);
  const [techs, setTechs] = useState<string[]>([]);
  const asset = c.assets.find((a) => a.id === f.asset);
  const last = asset && lastService(asset.id, c.jobs);
  const km = lastKm(asset);
  const take = () => {
    if (c.run(() => {
      if (!asset) throw new Error(wsT('asset'));
      const r = openJob({ date: c.day, asset, odometer: num(f.odometer) || undefined, fuel: f.fuel, complaints: (f.complaints ?? '').split('\n'), checklist: chk, promised: stamp(f.promisedOn, f.promisedAt, '18:00'), bay: f.bay, technicians: techs, visit_at: stamp(f.visitOn, f.visitAt, '10:00'), site: f.site || asset.site });
      return r.warning || r.job.number;
    })) onClose();
  };
  return (
    <Sheet title={wsT('newJob')} onClose={onClose} save={take} label={wsT('open')} disabled={!asset} hook="data-ws-open">
      <VehiclePick c={c} value={f.asset ?? ''} onChange={(id) => setF({ ...f, asset: id })} />
      {(last || km) && <p className={controls.hint}>{[last && wsT('last', { number: last.number, date: formatDate(last.date) }), km && wsT('lastKm', { km: km.toLocaleString('en-IN') })].filter(Boolean).join(' · ')}</p>}
      <Fields f={f} set={setF} spec={[['complaints', 'area'], ...(asset?.kind === 'appliance' ? [['visitOn', 'date'], ['visitAt', 'time'], ['site']] as const : [['odometer', 'number'], ['fuel', ['E', '1/4', '1/2', '3/4', 'F'].map((x) => [x, x] as const)]] as const), ['promisedOn', 'date'], ['promisedAt', 'time'], ...(bays.length ? [['bay', bays] as const] : [])]} />
      {c.staff.length > 0 && <Checks label={wsT('technicians')} rows={c.staff.map((s) => [s.id, s.name] as const)} on={techs} set={setTechs} />}
      <Checks label={wsT('checklist')} rows={(c.settings.checklists?.length ? c.settings.checklists : DEFAULT_CHECKLIST).map((x) => [x, x] as const)} on={chk} set={setChk} />
    </Sheet>
  );
}

function Jobs({ c }: { c: Ctx }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const forAsset = params.get('asset') ?? '';
  const [form, setForm] = useState(!!forAsset);
  const [past, setPast] = useState(false);
  const [open, setOpen] = useState('');
  const { askText, askTextNode } = useAskText();
  const bays = (readServiceSettings().resources ?? []).filter((r) => r.active !== false).map((r) => [r.id, r.name] as const);
  const cols = board(c.jobs, c.day);
  const now = `${c.day}T${new Date().toTimeString().slice(0, 5)}`;
  const done = [...c.jobs].filter((j) => j.status === 'delivered' || j.status === 'returned').reverse();
  const live = c.jobs.length - done.length;
  const move = async (j: ServiceJob, to: ServiceStatus) => {
    let out: number | undefined;
    if (to === 'delivered' && j.asset_id && j.kind === 'vehicle') {
      const km = await askText({ title: wsT('deliver', { what: j.asset.reg_no ?? j.asset.model }), label: wsT('odoOut'), confirmLabel: rtdT('s.delivered'), optional: true });
      if (km === null) return;
      out = num(km) || undefined;
    }
    c.run(() => moveWorkshopJob(j.id, to, c.day, out).warning || `${j.asset.reg_no ?? j.asset.model}: ${rtdT(`s.${to}`)}`);
  };
  const bill = (j: ServiceJob) => c.run(() => { const inv = billWorkshopJob(j.id, c.day); navigate(`/invoice/${inv.id}`); return inv.invoice_number; });
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setForm(true)} data-ws-new><Plus size={16} aria-hidden="true" /> {wsT('newJob')}</button>;
  const closeForm = () => { setForm(false); if (forAsset) setParams((p) => { p.delete('asset'); return p; }, { replace: true }); };

  const card = (j: ServiceJob & { age: number }) => {
    const a = c.assets.find((x) => x.id === j.asset_id);
    const wa = j.status === 'ready' && waLink(j.phone, wsT('ready', { what: `${a?.reg_no ?? ''} ${j.asset.model}`.trim(), shop: c.shop }));
    const canBill = !isBilled(j) && (j.status === 'ready' || j.status === 'quality_check');
    const next = NEXT[j.status];
    const billNow = canBill && j.status === 'ready';
    const late = !!j.promised && j.promised < now && j.status !== 'ready';
    const at = Object.keys(j.clocks ?? {}).map((id) => c.staff.find((s) => s.id === id)?.name ?? id);
    const bay = bays.find(([id]) => id === j.bay)?.[1];
    return (
      <li key={j.id} className={css.card} data-ws-job={j.number}>
        <button type="button" className={css.cardOpen} onClick={() => setOpen(j.id)}>
          <span className={css.cardTop}><strong>{a ? plate(a) : j.asset.reg_no ?? j.asset.model}</strong><span className={j.age > 3 ? css.alert : undefined}>{j.age === 0 ? wsT('today') : j.age === 1 ? wsT('day1') : wsT('days', { n: j.age })}</span></span>
          <span>{[a ? makeModel(a) : j.asset.model, j.customer].filter(Boolean).join(' · ')}</span>
          <span className={css.voice}>{(j.complaints?.length ? j.complaints : [j.complaint]).join(', ')}</span>
          <span className={css.tags}>
            <StatusBadge status={j.status} tone={j.status === 'ready' ? 'paid' : j.status === 'received' ? 'draft' : COLS[1][1].includes(j.status) ? 'partial' : 'sent'} label={rtdT(`s.${j.status}`)} />
            {bay && <span>{bay}</span>}
            {at.length > 0 && <span className={css.live}><Timer size={14} aria-hidden="true" /> {at.join(', ')}</span>}
          </span>
          {j.promised && <span className={late ? css.alert : undefined}>{wsT(late ? 'lateBy' : 'readyBy', { t: `${j.promised.slice(0, 10) === c.day ? '' : `${formatDate(j.promised.slice(0, 10))}, `}${showTime(j.promised.slice(11, 16))}` })}</span>}
        </button>
        <span className={css.cardActs}>
          {billNow ? <button type="button" className={sm} onClick={() => bill(j)} data-ws-bill>{wsT('bill')}</button>
            : j.status === 'diagnosed' && !j.quote_ids?.length ? <Link className={sm} to={`/time?tab=workshop&view=estimates&job=${j.id}`}><Calculator size={14} aria-hidden="true" /> {wsT('mkEst')}</Link>
            : next && <button type="button" className={sm} onClick={() => void move(j, next)} data-ws-move={next}><ArrowRight size={14} aria-hidden="true" /> {rtdT(`s.${next}`)}</button>}
          {wa && <a className={gh} href={wa} target="_blank" rel="noopener noreferrer">{wsT('remind')}</a>}
          <span className={css.gap} />
          <Menu label={`${plate(a ?? { model: j.asset.model })} · ${j.number}`} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${wsT('acts')}: ${j.number}`} triggerClassName="btn ghost sm icon" items={[
            ...(isBilled(j) ? [] : [{ label: wsT('v.estimates'), icon: <Calculator size={16} />, onSelect: () => navigate(`/time?tab=workshop&view=estimates&job=${j.id}`) }]),
            ...(canBill && !billNow ? [{ label: wsT('bill'), icon: <ReceiptText size={16} />, onSelect: () => bill(j) }] : []),
            { label: wsT('print'), icon: <Printer size={16} />, onSelect: () => printWorkshop('card', j, a, c.shop, c.settings.terms) },
            ...movesFrom(j.status).filter((s) => billNow || (j.status === 'diagnosed' && !j.quote_ids?.length) || s !== next).map((s, i) => ({ label: rtdT(`s.${s}`), icon: <ArrowRight size={16} />, separator: i === 0, onSelect: () => void move(j, s) })),
          ]} />
        </span>
      </li>
    );
  };

  const job = c.jobs.find((j) => j.id === open);
  return (
    <>
      {live > 0 && <div className={css.tools}><h2 className={css.head}>{wsT('inShop', { n: live })}</h2><span className={css.gap} />{add}</div>}
      {!live ? <EmptyState icon={Car} title={wsT(c.jobs.length ? 'noLive' : 'noJobs')} action={add} /> : (
        <div className={css.board}>
          {COLS.map(([title, st]) => {
            const list = st.flatMap((s) => cols[s] ?? []).sort((a, b) => b.age - a.age);
            return (
              <section key={title} className={cn(css.group, !list.length && css.emptyCol)} data-ws-col={title}>
                <h2>{wsT(title)} <span className={css.count}>{list.length}</span></h2>
                {list.length > 0 && <ul className={css.cards}>{list.map(card)}</ul>}
              </section>
            );
          })}
        </div>
      )}
      {done.length > 0 && (
        <details className={styles.fold} open={past} onToggle={(e) => setPast(e.currentTarget.open)}>
          <summary>{wsT('past', { n: done.length })}</summary>
          {past && (
            <ul className={css.sheet}>
              {done.slice(0, 100).map((j) => {
                const a = c.assets.find((x) => x.id === j.asset_id);
                return (
                  <li key={j.id} className={css.row} data-ws-job={j.number}>
                    <button type="button" className={css.open} onClick={() => setOpen(j.id)}><span className={css.who}><strong>{j.asset.reg_no ?? j.asset.model}</strong><span>{[j.customer, formatDate(j.date), j.invoice_number ?? j.number].join(' · ')}</span></span></button>
                    {!isBilled(j) && j.status === 'delivered' && <button type="button" className={sm} onClick={() => bill(j)} data-ws-bill>{wsT('bill')}</button>}
                    {j.status === 'delivered' && <button type="button" className={gh} onClick={() => printWorkshop('gate', j, a, c.shop, c.settings.terms)}>{wsT('gate')}</button>}
                  </li>
                );
              })}
            </ul>
          )}
        </details>
      )}
      {form && <JobDialog c={c} asset={forAsset} bays={bays} onClose={closeForm} />}
      {job && <JobSheet c={c} job={job} onClose={() => setOpen('')} />}
      {askTextNode}
    </>
  );
}

function JobSheet({ c, job, onClose }: { c: Ctx; job: ServiceJob; onClose: () => void }) {
  const [f, setF] = useState<Form>({ qty: '1' });
  const items = useMemo(() => stockDb.items(), []);
  const wip = godownsDb.list().find((g) => g.kind === 'wip' && g.name === WIP_NAME);
  const net = wip ? issuedNet(job, transfersDb.all(), wip.id) : new Map<string, number>();
  const est = new Map<string, number>();
  for (const q of c.invoices.filter((i) => job.quote_ids?.includes(i.id))) for (const l of q.items) if (l.type === 'Product') est.set(l.name.toLowerCase(), (est.get(l.name.toLowerCase()) ?? 0) + num(l.quantity));
  const last = job.asset_id ? lastService(job.asset_id, c.jobs, job.id) : undefined;
  const line = () => [{ item_id: f.item, qty: num(f.qty) }];
  const live = !isBilled(job) && job.status !== 'delivered' && job.status !== 'returned';
  const facts = ([
    [wsT('owner_name'), [job.customer, job.phone].filter(Boolean).join(' · ')], [wsT('odometer'), job.odometer_in && job.odometer_in.toLocaleString('en-IN')], [wsT('fuel'), job.fuel],
    [wsT('checklist'), job.checklist?.join(', ')], [wsT('approved'), job.approvals?.map((x) => `${x.by} (${wsT(`h.${x.how}`)})`).join(', ')], [wsT('billNo'), job.invoice_number],
    [wsT('lastVisit'), last && `${last.number}, ${formatDate(last.date)}`],
  ] as const).filter(([, v]) => v);
  const parts = items.filter((i) => net.get(i.id) || est.get(i.name.toLowerCase()));
  return (
    <Modal open size="lg" onClose={onClose} title={`${job.asset.reg_no ?? job.asset.serial ?? ''} ${job.asset.model}`.trim()}>
      <div className={cn(styles.stack, css.inset)} data-ws-more={job.number}>
        <p className={css.sub}>{[job.number, formatDate(job.date), rtdT(`s.${job.status}`)].join(' · ')}</p>
        <ul className={css.sheet}>{(job.complaints?.length ? job.complaints : [job.complaint]).map((x) => <li key={x} className={css.row}>{x}</li>)}</ul>
        <dl className={css.facts}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {(job.technicians ?? []).length > 0 && live && (
          <section className={css.group}><h2>{wsT('technicians')}</h2>
            <ul className={css.sheet}>
              {(job.technicians ?? []).map((id) => {
                const s = c.staff.find((x) => x.id === id) ?? { id, name: id };
                const on = job.clocks?.[id];
                return (
                  <li key={id} className={css.row}><Avatar name={s.name} size={32} /><span className={css.who}><strong>{s.name}</strong>{on && <span>{wsT('since', { t: showTime(new Date(on).toTimeString().slice(0, 5)) })}</span>}</span>
                    {on ? <button type="button" className={sm} onClick={() => c.run(() => `${clockOut(job, s).minutes} min`)} aria-label={wsT('clockOut', { name: s.name })}>{wsT('stop')}</button>
                      : <button type="button" className={sm} onClick={() => c.run(() => void clockIn(job, id))} aria-label={wsT('clockIn', { name: s.name })}>{wsT('start')}</button>}</li>
                );
              })}
            </ul>
          </section>
        )}
        {(parts.length > 0 || (live && items.length > 0)) && (
          <section className={css.group}><h2>{wsT('parts')}</h2>
            {parts.length > 0 && <ul className={css.sheet}>{parts.map((i) => <li key={i.id} className={css.row}><span className={css.who}><strong>{i.name}</strong><span>{wsT('issued', { issued: net.get(i.id) ?? 0, est: est.get(i.name.toLowerCase()) ?? 0 })}</span></span></li>)}</ul>}
            {live && items.length > 0 && <>
              <Fields f={f} set={setF} spec={[['item', items.map((i) => [i.id, i.name] as const)], ['qty', 'number']]} />
              <div className={styles.actions}><button type="button" className={sm} disabled={!f.item} onClick={() => c.run(() => issueParts(job, line(), c.day).transfer_number)} data-ws-issue>{wsT('issue')}</button><button type="button" className={gh} disabled={!f.item} onClick={() => c.run(() => returnParts(job, line(), c.day).transfer_number)}>{wsT('back')}</button></div>
            </>}
          </section>
        )}
      </div>
    </Modal>
  );
}

/* ── SV-D2 estimates ── */

const lineGross = (l: InvoiceItem) => num(l.amount) * (1 + num(l.tax_rate) / 100);

function Estimates({ c }: { c: Ctx }) {
  const [params] = useSearchParams();
  const [f, setF] = useState<Form>(() => { const j = c.jobs.find((x) => x.id === params.get('job')); return { job: j?.id ?? '', cls: c.assets.find((a) => a.id === j?.asset_id)?.vclass ?? '', qty: '1' }; });
  const [lines, setLines] = useState<InvoiceItem[]>([]);
  const [ap, setAp] = useState<Form | null>(null);
  const ops = useMemo(() => loadLabourOps(), []);
  const items = useMemo(() => stockDb.items(), []);
  const open = c.jobs.filter((j) => !isBilled(j) && j.status !== 'returned');
  const job = open.find((j) => j.id === f.job);
  const asset = c.assets.find((a) => a.id === job?.asset_id);
  const quotes = c.invoices.filter((i) => job?.quote_ids?.includes(i.id));
  const add = (l: InvoiceItem) => setLines([...lines, l]);
  const addOp = () => { const op = ops.find((o) => o.id === f.op); if (op && job) add(labourLine(op, { cls: (f.cls || asset?.vclass) as VehicleClass, kind: job.kind, settings: c.settings, date: c.day, staffId: job.technicians?.[0] })); };
  const addPart = () => { const it = items.find((i) => i.id === f.item); if (it) add(partLine(it, num(f.qty) || 1)); };
  const pick = (n: Form) => { const a = n.job !== f.job && c.assets.find((x) => x.id === open.find((j) => j.id === n.job)?.asset_id); if (n.job !== f.job) setLines([]); setF(a ? { ...n, cls: a.vclass ?? '' } : n); };
  if (!open.length) return <EmptyState icon={Calculator} title={wsT('noOpen')} action={<Link className={controls.btnPrimary} to="/time?tab=workshop&view=jobs">{wsT('v.jobs')}</Link>} />;
  return (
    <>
      <div className={css.jobPick}><Fields f={f} set={pick} spec={[['job', jobOpts(open)]]} /></div>
      {job && <p className={css.sub}>{(job.complaints?.length ? job.complaints : [job.complaint]).join(', ')}</p>}
      {quotes.length > 0 && job && (
        <section className={css.group}><h2>{wsT('v.estimates')}</h2>
          <ul className={css.sheet}>
            {quotes.map((q) => {
              const ok = job.approvals?.filter((x) => x.quote_id === q.id).map((x) => `${x.by} · ${wsT(`h.${x.how}`)}${x.note ? ` · ${x.note}` : ''}`).join('; ');
              const wa = waLink(job.phone, wsT('waEst', { number: q.invoice_number, what: asset ? assetLabel(asset) : job.asset.model, total: formatCurrency(q.total), shop: c.shop }));
              return (
                <li key={q.id} className={cn(css.row, css.wrap)}>
                  <Link className={css.open} to={`/invoice/${q.id}`}><span className={css.who}><strong>{q.invoice_number}</strong><span>{ok ? `${wsT('approved')}: ${ok}` : wsT('notApproved')}</span></span></Link>
                  <span className={css.meta}><strong>{formatCurrency(q.total)}</strong></span>
                  {wa && !ok && <a className={gh} href={wa} target="_blank" rel="noopener noreferrer">{wsT('ask')}</a>}
                  {!ok && <button type="button" className={sm} onClick={() => setAp({ how: 'phone', quote: q.id, by: job.customer })} data-ws-log={q.id}>{wsT('approve')}</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {job && (
        <div className={css.pair}>
          <div className={css.adders}>
            {ops.length > 0 && <section className={css.panel}><h2>{wsT('addLabour')}</h2><Fields f={f} set={setF} spec={[['op', ops.map((o) => [o.id, `${o.code} · ${o.name}`] as const)], ['cls', CLASSES.map((x) => [x, wsT(`cl.${x}`)] as const)]]} /><button type="button" className={sm} disabled={!f.op} onClick={addOp} data-ws-add-op>{wsT('add')}</button></section>}
            {items.length > 0 && <section className={css.panel}><h2>{wsT('addPart')}</h2><Fields f={f} set={setF} spec={[['item', items.map((i) => [i.id, i.name] as const)], ['qty', 'number']]} /><button type="button" className={sm} disabled={!f.item} onClick={addPart} data-ws-add-part>{wsT('add')}</button></section>}
            <section className={css.panel}><h2>{wsT('sublet')}</h2><Fields f={f} set={setF} spec={[['sublet', '', wsT('name')], ['cost', 'number'], ['markup', 'number']]} /><button type="button" className={sm} disabled={!f.sublet} onClick={() => add(subletLine(f.sublet, num(f.cost), num(f.markup), job.kind, c.day))} data-ws-add-sublet>{wsT('add')}</button></section>
          </div>
          <section className={css.panel}>
            <h2>{wsT('newEst')}</h2>
            {!lines.length ? <p className={css.none}>{wsT('noLines')}</p> : (
              <ul className={css.linesList}>
                {lines.map((l, i) => <li key={l.id}><span className={css.who}><strong>{l.name}</strong><span>{l.quantity} {l.unit} × {formatCurrency(num(l.rate))} · GST {l.tax_rate}%</span></span><strong>{formatCurrency(lineGross(l))}</strong><button type="button" className="btn ghost sm icon" onClick={() => setLines(lines.filter((_, k) => k !== i))} aria-label={`${wsT('del')}: ${l.name}`}><X size={14} aria-hidden="true" /></button></li>)}
              </ul>
            )}
            {lines.length > 0 && <dl className={css.totals}><div><dt>{wsT('total')}</dt><dd>{formatCurrency(round2(lines.reduce((s, l) => s + lineGross(l), 0)))}</dd></div></dl>}
            <button type="button" className={controls.btnPrimary} disabled={!lines.length} onClick={() => c.run(() => { const q = makeEstimate(job.id, lines, c.day); setLines([]); return q.invoice_number; })} data-ws-estimate>{wsT('estimate')}</button>
          </section>
        </div>
      )}
      {ap && job && (
        <Sheet title={wsT('approve')} onClose={() => setAp(null)} label={wsT('approve')} hook="data-ws-approve"
          save={() => { if (c.run(() => { approveEstimate(job.id, { quote_id: ap.quote ?? '', by: ap.by ?? '', how: ap.how as JobApproval['how'], note: ap.note?.trim() || undefined }); })) setAp(null); }}>
          <Fields f={ap} set={setAp} spec={[['by'], ['how', (['signature', 'phone', 'whatsapp', 'in person'] as const).map((h) => [h, wsT(`h.${h}`)] as const)], ['note']]} />
        </Sheet>
      )}
    </>
  );
}

/* ── SV-D3 motor claims (SV-A5's claims desk follows) ── */

function MotorClaims({ c }: { c: Ctx }) {
  const [f, setF] = useState<Form | null>(null);
  const [s, setS] = useState<Form>({});
  const [own, setOwn] = useState(false);
  const claims = loadClaims();
  const live = liveInvoiceIds(c.invoices);
  const b = motorBuckets(claims, c.jobs, c.invoices, c.day);
  const clients = localDb.clients.getAll().filter((x) => x.id && x.name?.trim()).map((x) => [x.id!, x.name] as const);
  const free = c.jobs.filter((j) => !j.claim_id && j.status !== 'delivered' && j.status !== 'returned');
  const splitJobs = c.jobs.filter((j) => j.claim_id && j.invoice_id && c.invoices.find((i) => i.id === j.invoice_id)?.status === 'Draft' && !claimLiveBills(claims.find((x) => x.id === j.claim_id) ?? {}, live).payer);
  const job = splitJobs.find((j) => j.id === s.job);
  const bill = c.invoices.find((i) => i.id === job?.invoice_id);
  const asset = c.assets.find((a) => a.id === job?.asset_id);
  const split = () => {
    if (c.run(() => {
      if (!job || !bill) throw new Error(wsT('needDraft'));
      const per = bill.items.some((l) => s[`a:${l.id}`]);
      const r = billMotorClaim(job.id, per
        ? { motor: { approved: Object.fromEntries(bill.items.map((l) => [l.id, num(s[`a:${l.id}`])])), category: Object.fromEntries(bill.items.filter((l) => s[`c:${l.id}`]).map((l) => [l.id, s[`c:${l.id}`] as PartCategory])), excess: num(s.excess), ageMonths: num(s.ageM || (asset ? ageMonths(asset, c.day) : 0)) } }
        : { approved: num(s.apr) }, c.settings, c.day);
      return [r.payer?.invoice_number, r.beneficiary?.invoice_number].filter(Boolean).join(' + ');
    })) setS({});
  };
  const create = () => {
    if (c.run(() => {
      const j = free.find((x) => x.id === f?.job);
      const ins = clients.find(([id]) => id === f?.insurer);
      if (!j || !ins || !f) throw new Error(`${wsT('job')}, ${wsT('insurer')}`);
      const cl0 = localDb.clients.getById(ins[0]);
      if (cl0 && own !== (cl0.sv_insurer_invoice === 'insurer')) localDb.clients.upsert({ ...cl0, sv_insurer_invoice: own ? 'insurer' : 'owner' });
      const cl = openMotorClaim(j, { date: c.day, payer_id: ins[0], payer_name: ins[1], policy_no: f.policy, claim_no: f.claimNo, surveyor: f.surveyor, survey_date: f.survey || undefined, mode: f.mode as 'cashless', estimate: num(f.est), approved: num(f.apr), salvage: f.salvage?.trim() || undefined });
      return cl.number;
    })) { setF(null); setOwn(false); }
  };
  return (
    <>
      <div className={css.tools}><h2 className={css.head}>{wsT('v.claims')}</h2><span className={css.gap} /><button type="button" className={controls.btnPrimary} onClick={() => setF({ mode: 'cashless' })} data-ws-claim-new><Plus size={16} aria-hidden="true" /> {wsT('claimJob')}</button></div>
      {Object.values(b).some(Boolean) && <dl className={css.figures}>{(['survey', 'approval', 'unpaid', 'short'] as const).map((k) => <div key={k}><dt>{wsT(`b.${k}`)}</dt><dd>{b[k]}</dd></div>)}</dl>}
      {splitJobs.length > 0 && (
        <section className={css.group}><h2>{wsT('toSplit')}</h2>
          <ul className={css.sheet}>
            {splitJobs.map((j) => (
              <li key={j.id} className={css.row}><span className={css.who}><strong>{j.asset.reg_no ?? j.asset.model}</strong><span>{j.customer} · {j.invoice_number}</span></span>
                <button type="button" className={sm} onClick={() => setS({ job: j.id, apr: String(claims.find((x) => x.id === j.claim_id)?.approved || '') })} data-ws-split-open={j.number}>{wsT('split')}</button></li>
            ))}
          </ul>
        </section>
      )}
      {f && (
        <Sheet title={wsT('claimJob')} onClose={() => setF(null)} save={create} label={wsT('claim')} hook="data-ws-claim">
          <Fields f={f} set={setF} spec={[['job', jobOpts(free), wsT('job')], ['insurer', clients], ['policy'], ['claimNo'], ['mode', [['cashless', wsT('m.cashless')], ['reimbursement', wsT('m.reimbursement')]]], ['surveyor'], ['survey', 'date'], ['est', 'number'], ['apr', 'number'], ['salvage']]} />
          {f.mode === 'reimbursement' && <label className={controls.check}><input type="checkbox" checked={own} onChange={(e) => setOwn(e.target.checked)} /> {wsT('ownInv')}</label>}
        </Sheet>
      )}
      {job && bill && (
        <Sheet wide title={`${wsT('split')} · ${job.asset.reg_no ?? job.asset.model}`} onClose={() => setS({})} save={split} label={wsT('split')} hook="data-ws-split">
          <Fields f={s} set={setS} spec={[['apr', 'number'], ['excess', 'number'], ['ageM', 'number']]} />
          <p className={controls.hint}>{wsT('perLine')}</p>
          <ul className={css.sheet}>
            {bill.items.map((l) => (
              <li key={l.id} className={cn(css.row, css.wrap)}>
                <span className={css.who}><strong>{l.name}</strong><span>{formatCurrency(round2(num(l.quantity) * num(l.rate)))}</span></span>
                {l.type === 'Product' && <SelectField className={controls.select} value={s[`c:${l.id}`] ?? ''} onChange={(e) => setS({ ...s, [`c:${l.id}`]: e.target.value })} aria-label={`${wsT('cat')} ${l.name}`}><option value="">{wsT('cat')}</option>{opts(PART_CATEGORIES.map((x) => [x, x] as const), false)}</SelectField>}
                <input className={controls.input} type="number" placeholder={wsT('approved')} value={s[`a:${l.id}`] ?? ''} onChange={(e) => setS({ ...s, [`a:${l.id}`]: e.target.value })} aria-label={`${wsT('approved')} ${l.name}`} style={{ maxWidth: '8rem' }} />
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </>
  );
}

/* ── SV-D4 reminders and AMC ── */

const daysTo = (day: string, to: string) => Math.round((Date.parse(`${to}T00:00:00`) - Date.parse(`${day}T00:00:00`)) / 864e5);

function Reminders({ c }: { c: Ctx }) {
  const rows = dueList(c.assets, c.day);
  const due = amcDue(amcDb.all(), c.jobs, c.day);
  const lang = getLanguage() === 'hi' ? 'hi' : 'en';
  if (!rows.length && !due.length) return <EmptyState icon={BellRing} title={wsT('noDue')} />;
  return (
    <>
      {rows.length > 0 && (
        <ul className={css.sheet}>
          {rows.map((r) => {
            const wa = waLink(r.asset.phone, reminderText(r, c.shop, lang));
            const n = daysTo(c.day, r.date);
            return (
              <li key={`${r.asset.id}${r.kind}`} className={cn(css.row, css.wrap)} data-ws-due={r.kind}>
                <span className={css.lead}>{r.kind === 'insurance' ? <ShieldCheck size={24} aria-hidden="true" /> : <Wrench size={24} aria-hidden="true" />}<span className={css.who}><strong>{assetLabel(r.asset)}</strong><span>{r.asset.owner_name}</span><span className={r.overdue ? css.alert : undefined}>{wsT(r.kind)}: {formatDate(r.date)} · {n < 0 ? wsT('ago', { n: -n }) : n === 0 ? wsT('today') : wsT('inDays', { n })}</span></span></span>
                {wa && <a className={sm} href={wa} target="_blank" rel="noopener noreferrer">{wsT('remind')}</a>}
                <Link className={gh} to="/time?tab=appointments">{wsT('book')}</Link>
                {r.kind !== 'insurance' && <Link className={gh} to={`/time?tab=workshop&view=jobs&asset=${r.asset.id}`}>{wsT('newJob')}</Link>}
              </li>
            );
          })}
        </ul>
      )}
      {due.length > 0 && (
        <section className={css.group}><h2>{wsT('amc')}</h2>
          <ul className={css.sheet}>
            {due.map((d) => {
              const a = c.assets.find((x) => x.id === d.asset_id);
              return (
                <li key={`${d.contract.id}${d.asset_id}`} className={css.row}>
                  <span className={css.who}><strong>{a ? assetLabel(a) : d.asset_id}</strong><span>{d.contract.title} · {d.contract.client_name} · {formatDate(d.date)} · {d.visit} / {d.of}</span></span>
                  {a && <button type="button" className={sm} onClick={() => c.run(() => openJob({ date: c.day, asset: a, complaints: [`AMC visit ${d.visit} of ${d.of}`], amc_id: d.contract.id, site: a.site }).job.number)}>{wsT('mkJob')}</button>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

/* ── SV-D2 labour operations, settings, efficiency ── */

const clsName = (k: string) => wsT(`cl.${k as VehicleClass | 'all'}`);
const classSpec = (key: string, label: WsKey) => ['all', ...CLASSES].map((k) => [`${key}${k}`, 'number', wsT(label, { cls: clsName(k) })] as const);

function Labour({ c }: { c: Ctx }) {
  const [f, setF] = useState<Form | null>(null);
  const { ask, askNode } = useAsk();
  const st = c.settings;
  const [s, setS] = useState<Form>(() => ({ ...Object.fromEntries(Object.entries(st.labour_rate ?? {}).map(([k, v]) => [`r${k}`, String(v)])), checklist: (st.checklists ?? DEFAULT_CHECKLIST).join('\n'), terms: st.terms ?? '', interval_days: String(st.default_interval?.days ?? ''), interval_km: String(st.default_interval?.km ?? ''), warranty: String(st.parts_warranty_months ?? '') }));
  const ops = loadLabourOps();
  const eff = efficiency(timeDb.all(), c.invoices, c.day.slice(0, 8) + '01', c.day);
  const save = () => {
    if (f && c.run(() => {
      const hours = Object.fromEntries(['all', ...CLASSES].filter((k) => num(f[`h${k}`]) > 0).map((k) => [k, num(f[`h${k}`])]));
      return saveLabourOp({ code: f.code ?? '', name: f.name ?? '', ...(f.sac?.trim() ? { sac: f.sac.trim() } : {}), hours, ...(num(f.price) > 0 ? { price: num(f.price) } : {}), ...(num(f.interval_days) > 0 ? { interval_days: num(f.interval_days) } : {}), ...(num(f.interval_km) > 0 ? { interval_km: num(f.interval_km) } : {}) }).code;
    })) setF(null);
  };
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setF({})} data-ws-op-new><Plus size={16} aria-hidden="true" /> {wsT('newOp')}</button>;
  const saveSettings = () => c.run(() => void saveWorkshopSettings({
    labour_rate: Object.fromEntries(['all', ...CLASSES].map((k) => [k, num(s[`r${k}`])])), checklists: (s.checklist ?? '').split('\n'), terms: s.terms?.trim() || undefined,
    default_interval: { days: num(s.interval_days) || undefined, km: num(s.interval_km) || undefined }, parts_warranty_months: num(s.warranty) || undefined,
  }));
  return (
    <>
      {ops.length > 0 && <div className={css.tools}><h2 className={css.head}>{wsT('ops')}</h2><span className={css.gap} />{add}</div>}
      {!ops.length ? <EmptyState icon={Wrench} title={wsT('noOps')} action={add} /> : (
        <ul className={css.sheet}>
          {ops.map((o) => (
            <li key={o.id} className={css.row}>
              <span className={css.who}><strong>{o.name}</strong><span>{[o.code, o.sac && `SAC ${o.sac}`, Object.entries(o.hours ?? {}).map(([k, v]) => `${clsName(k)} ${v} h`).join(', ')].filter(Boolean).join(' · ')}</span></span>
              {!!o.price && <span className={css.meta}><strong>{formatCurrency(o.price)}</strong></span>}
              <button type="button" className="btn ghost sm icon" aria-label={`${wsT('del')}: ${o.name}`} onClick={() => void ask({ title: `${wsT('del')} ${o.code}?`, message: o.name, confirmLabel: wsT('del'), destructive: true }).then((ok) => ok && c.run(() => deleteLabourOp(o.id)))}><Trash2 size={16} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
      {eff.length > 0 && (
        <section className={css.group}><h2>{wsT('eff')}</h2>
          <ul className={css.sheet}>{eff.map((r) => { const n = c.staff.find((x) => x.id === r.staff_id)?.name ?? r.staff_id; return <li key={r.staff_id} className={css.row}><Avatar name={n} size={32} /><span className={css.who}><strong>{n}</strong><span>{wsT('billed')} {r.billed} · {wsT('clocked')} {r.clocked}</span></span><span className={css.meta}><strong>{r.pct}%</strong></span></li>; })}</ul>
        </section>
      )}
      <details className={styles.fold}>
        <summary data-ws-settings-open>{wsT('settings')}</summary>
        <div className={styles.stack}>
          <Fields f={s} set={setS} spec={[...classSpec('r', 'rate'), ['interval_days', 'number'], ['interval_km', 'number'], ['warranty', 'number'], ['checklist', 'area'], ['terms', 'area']]} />
          <div className={styles.actions}><button type="button" className={controls.btnOutline} onClick={saveSettings} data-ws-settings-save>{wsT('save')}</button></div>
        </div>
      </details>
      {f && <Sheet wide title={wsT('newOp')} onClose={() => setF(null)} save={save} label={wsT('save')} hook="data-ws-op-save"><Fields f={f} set={setF} spec={[['name'], ['code'], ['price', 'number'], ['sac'], ['interval_days', 'number'], ['interval_km', 'number'], ...classSpec('h', 'hours')]} /></Sheet>}
      {askNode}
    </>
  );
}

/* ── SV-D1 vehicles / appliances ── */

function Vehicles({ c }: { c: Ctx }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState('');
  const [form, setForm] = useState<ServiceAsset | 'new' | null>(null);
  const { ask, askNode } = useAsk();
  const navigate = useNavigate();
  const key = q.replace(/\s+/g, '').toLowerCase();
  const rows = c.assets.filter((a) => [a.reg_no, a.serial, makeModel(a), a.owner_name, a.phone].some((x) => (x ?? '').replace(/\s+/g, '').toLowerCase().includes(key)));
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setForm('new')} data-ws-asset-new><Plus size={16} aria-hidden="true" /> {wsT('newVehicle')}</button>;
  const a = c.assets.find((x) => x.id === open);
  const jobs = a ? assetJobs(a.id, c.jobs) : [];
  const remove = async (x: ServiceAsset) => {
    if (await ask({ title: `${wsT('del')} ${plate(x)}?`, message: assetLabel(x), confirmLabel: wsT('del'), destructive: true }) && c.run(() => deleteAsset(x.id, c.jobs))) setOpen('');
  };
  return (
    <>
      {c.assets.length > 0 && <div className={css.tools}><input className={cn(controls.input, css.find)} type="search" placeholder={wsT('findVehicle')} aria-label={wsT('findVehicle')} value={q} onChange={(e) => setQ(e.target.value)} /><span className={css.gap} />{add}</div>}
      {!c.assets.length ? <EmptyState icon={Car} title={wsT('noAssets')} action={add} /> : !rows.length ? <p className={css.none}>{wsT('none')}</p> : (
        <ul className={css.sheet}>
          {rows.map((x) => {
            const km = lastKm(x);
            const late = !!x.next_service_date && x.next_service_date < c.day;
            return (
              <li key={x.id} className={css.row} data-ws-asset={x.reg_no ?? x.serial}>
                <button type="button" className={css.open} onClick={() => setOpen(x.id)}><span className={css.who}><strong>{plate(x)}</strong><span>{[makeModel(x), x.owner_name, x.phone].filter(Boolean).join(' · ')}</span></span></button>
                <span className={cn(css.meta, css.wide)}>{km && <span>{km.toLocaleString('en-IN')} km</span>}{(x.next_service_date || x.next_service_km) && <span className={late ? css.alert : undefined}>{wsT('service')}: {[x.next_service_date && formatDate(x.next_service_date), x.next_service_km && `${x.next_service_km.toLocaleString('en-IN')} km`].filter(Boolean).join(' · ')}</span>}</span>
                <button type="button" className={sm} onClick={() => navigate(`/time?tab=workshop&view=jobs&asset=${x.id}`)}>{wsT('newJob')}</button>
              </li>
            );
          })}
        </ul>
      )}
      {a && (
        <Modal open size="lg" onClose={() => setOpen('')} title={assetLabel(a)} footer={<><button type="button" className={controls.btnGhost} onClick={() => void remove(a)}>{wsT('del')}</button><button type="button" className={controls.btnOutline} onClick={() => { setOpen(''); setForm(a); }}>{svT('edit')}</button><button type="button" className={controls.btnPrimary} onClick={() => navigate(`/time?tab=workshop&view=jobs&asset=${a.id}`)}>{wsT('newJob')}</button></>}>
          <div className={cn(styles.stack, css.inset)} data-ws-history>
            <dl className={css.facts}>{([[wsT('owner_name'), [a.owner_name, a.phone].filter(Boolean).join(' · ')], [wsT('service'), [a.next_service_date && formatDate(a.next_service_date), a.next_service_km && `${a.next_service_km} km`].filter(Boolean).join(' · ')], [wsT('insurer'), a.insurer], [wsT('policy'), a.policy_no], [wsT('policy_expiry'), a.policy_expiry && formatDate(a.policy_expiry)], [wsT('vin'), a.vin], [wsT('engine_no'), a.engine_no], [wsT('site'), a.site], [wsT('readings'), (a.odometer ?? []).slice(-4).map((r) => `${r.km.toLocaleString('en-IN')} km (${formatDate(r.date)})`).join(', ')]] as const).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            <section className={css.group}><h2>{wsT('history')}</h2>
              {!jobs.length ? <p className={css.none}>{wsT('none')}</p> : (
                <ul className={css.sheet}>
                  {jobs.map((j) => <li key={j.id} className={css.row}><span className={css.who}><strong>{j.complaints?.join(', ') || j.complaint}</strong><span>{[formatDate(j.date), j.number, rtdT(`s.${j.status}`), j.odometer_in && `${j.odometer_in.toLocaleString('en-IN')} km`].filter(Boolean).join(' · ')}</span></span>{j.invoice_number && <span className={css.meta}><strong>{formatCurrency(c.invoices.find((i) => i.id === j.invoice_id)?.total ?? 0)}</strong><span>{j.invoice_number}</span></span>}</li>)}
                </ul>
              )}
            </section>
          </div>
        </Modal>
      )}
      {form && <VehicleDialog c={c} start={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}
      {askNode}
    </>
  );
}
