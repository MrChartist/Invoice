/**
 * RT-B Pharmacy desk (`/inventory?tab=pharmacy&view=`): one lazy chunk with every view of the pack —
 *  - `rx` (default): bills with a prescription or a scheduled drug in a period, *Make refill* from a bill;
 *  - `doctors`: the doctors master and doctor-wise sales (CSV);
 *  - `registers`: Schedule H1 / H / X registers and the narcotic book (CSV and a page-numbered A4 book), retention,
 *    narcotic items, drug licences + pharmacist + "Require prescription" (owner);
 *  - `refills`: the due list (3 days + overdue) with WhatsApp and *Bill now* (a held POS cart), every schedule;
 *  - `prices`: ceiling prices (typed / CSV), loose price from the strip MRP, PTS, the margin view (CSV).
 * Working papers — verify with your drug inspector / CA.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BadgePercent, BookOpen, CalendarClock, ClipboardList, Download, Ellipsis, FileSpreadsheet, MessageCircle, Pencil, Pill, Plus, Power, Printer, ShieldAlert, Stethoscope, Trash2 } from 'lucide-react';
import { useT } from '../../i18n';
import { rtbT } from '../../i18n/areas/retail-r9b';
import { can } from '../../lib/access';
import { downloadText } from '../../lib/download';
import { printHtmlDocument } from '../../lib/voucher-print';
import { keepInView } from '../../lib/keep-in-view';
import { localDb } from '../../lib/localDb';
import { getTable } from '../../lib/storage';
import { formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { h1Register, liveScheduleIndex } from '../../lib/pharma';
import { unitChoices } from '../../lib/units';
import type { StockItem } from '../../lib/inventory';
import { doctorSalesCsv, doctorWiseSales, doctorsDb, readRxSettings, saveRxSettings, scheduledLines } from '../../lib/retail/rt-pharmacy-rx';
import { H1_HEAD, NARCOTIC_HEAD, X_HEAD, h1Cells, licenceNotices, narcoticCells, narcoticRegister, registerBook, registerCsv, xCells, xRegister } from '../../lib/retail/rt-pharmacy-registers';
import { retentionAt } from '../../lib/retail/rt-pharmacy-retention';
import { dueRefills, loadRefills, refillCart, refillFromBill, refillWaLink, removeRefill, saveRefill, syncRefills } from '../../lib/retail/rt-refills';
import { addCeiling, applyLoosePrice, ceilingAt, importCeilings, loosePack, marginCsv, marginRows, parseCeilingCsv, patchStockItem } from '../../lib/retail/rt-pharmacy-prices';
import type { InvoiceRecord } from '../../types/invoice';
import type { Doctor, DrugLicence, DrugLicenceForm, Pharmacist, RxRefill } from '../../types/retail-r9';
import { NumberInput } from '../ui/NumberInput';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Menu } from '../ui/Menu';
import { DateField } from '../ui/DateField';
import { SelectField } from '../ui/SelectField';
import { useAsk } from '../ui/ConfirmDialog';

type Done = (msg: string, error?: boolean) => void;
const VIEWS = [['rx', ClipboardList], ['refills', CalendarClock], ['registers', BookOpen], ['doctors', Stethoscope], ['prices', BadgePercent]] as const;
type View = (typeof VIEWS)[number][0];
const FORMS: DrugLicenceForm[] = ['20', '21', '20B', '21B', '20F', '21G', '21C', 'other'];
const sm = `${controls.btnOutline} ${controls.btnSm}`;
const icon = 'btn ghost sm icon';

const monthStart = (d: string) => `${d.slice(0, 8)}01`;
const invoices = () => localDb.invoices.getAll() as InvoiceRecord[];
const stockItems = () => getTable<StockItem>('stock_items');

/** Run a data-layer call, then report (its message, or the error). True when it went through. */
function useRun(onDone: Done) {
  const [tick, setTick] = useState(0);
  const run = (fn: () => string) => {
    try {
      const m = fn();
      setTick((t) => t + 1);
      if (m) onDone(m);
      return true;
    } catch (err) {
      onDone((err as Error).message, true);
      return false;
    }
  };
  return { tick, run };
}

const F = ({ l, children }: { l: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{l}</span>{children}</label>;

/** The period on the left, the screen's actions on the right. */
function Period({ from, to, onFrom, onTo, children }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void; children?: ReactNode }) {
  return (
    <div className={own.foot}>
      <div className={own.grow} style={{ flexBasis: '20rem' }}><div className={own.modes} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 11rem))' }}>
        <F l={rtbT('from')}><DateField className={controls.input} value={from} onChange={(e) => onFrom(e.target.value)} /></F>
        <F l={rtbT('to')}><DateField className={controls.input} value={to} onChange={(e) => onTo(e.target.value)} /></F>
      </div></div>
      {children}
    </div>
  );
}

/** A stored day reads as a date. */
const shown = (c: ReactNode) => (typeof c === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(c) ? formatDate(c) : c);

/** Columns that slide inside their card; on a phone each row is a card of labels and values. */
function Table({ head, rows, flagged }: { head: readonly string[]; rows: readonly (readonly ReactNode[])[]; flagged?: readonly boolean[] }) {
  if (!rows.length) return <p className={css.none}>{rtbT('none')}</p>;
  return (
    <div className={own.card} style={{ overflowX: 'auto' }}>
      <table className={own.tbl}>
        <thead><tr>{head.map((h, i) => <th key={i} className={own.text}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} data-rtb-row data-flag={flagged?.[i] || undefined}>{r.map((c, j) => <td key={j} data-label={head[j]} className={own.text} style={j === 0 ? { whiteSpace: 'nowrap' } : undefined}>{j === 0 && flagged?.[i] ? <span className={css.alert}>{shown(c)}</span> : shown(c)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

const refillsNow = () => {
  // Bills made since move each schedule forward (written once on open; derived from the bills).
  try { syncRefills(invoices()); } catch { /* a viewer cannot write: the list still shows the saved days */ }
  return loadRefills();
};
const left = (n: number) => (n < 0 ? rtbT('overdue', { n: -n }) : n === 0 ? rtbT('dueToday') : rtbT('dueIn', { n }));

/* ── rx: bills with a prescription, Make refill ── */

function RxView({ onDone }: { onDone: Done }) {
  const navigate = useNavigate();
  const day = todayInput();
  const [from, setFrom] = useState(monthStart(day));
  const [to, setTo] = useState(day);
  const [make, setMake] = useState<{ bill: InvoiceRecord; every: number } | null>(null);
  const { tick, run } = useRun(onDone);
  const index = useMemo(() => liveScheduleIndex(), []);
  const doctors = useMemo(() => new Map(doctorsDb.all().map((d) => [d.id, d.name])), []);
  const all = useMemo(() => invoices().filter((i) => i.status !== 'Draft' && i.status !== 'Cancelled' && (i.rx || scheduledLines(i.items ?? [], index).length)), [index]);
  const rows = useMemo(() => all.filter((i) => i.issue_date >= from && i.issue_date <= to).sort((a, b) => b.issue_date.localeCompare(a.issue_date)), [all, from, to]);
  const refills = useMemo(() => (tick >= 0 ? refillsNow() : []), [tick]);
  const made = new Set(refills.map((r) => r.invoice_id));
  const due = dueRefills(refills, day).length;
  const short = (i: InvoiceRecord) => !i.rx?.patient?.trim() || !i.rx?.prescriber?.trim();
  if (!all.length) return <EmptyState icon={Pill} title={rtbT('noRx')} text={rtbT('noRxText')} action={<button type="button" className={controls.btnPrimary} onClick={() => navigate('/pos')}>{rtbT('billNow')}</button>} />;
  return (
    <>
      <dl className={css.figures}>
        <div><dt>{rtbT('v.rx')}</dt><dd>{rows.length}</dd></div>
        <div><dt>{rtbT('missing')}</dt><dd>{rows.filter(short).length}</dd></div>
        <div><dt>{rtbT('refillsDue')}</dt><dd>{due}</dd></div>
        <div><dt>{rtbT('v.doctors')}</dt><dd>{new Set(rows.map((i) => i.rx?.doctor_id || i.rx?.prescriber).filter(Boolean)).size}</dd></div>
      </dl>
      <Period from={from} to={to} onFrom={setFrom} onTo={setTo}><button type="button" className={controls.btnPrimary} onClick={() => navigate('/pos')}><Plus size={16} aria-hidden="true" /> {rtbT('newBill')}</button></Period>
      {rows.length === 0 ? <p className={css.none}>{rtbT('none')}</p> : (
        <ul className={css.sheet}>
          {rows.slice(0, 300).map((i) => {
            const lines = scheduledLines(i.items ?? [], index);
            const who = i.rx?.patient || i.client?.name || '-';
            return (
              <li key={i.id} className={`${css.row} ${css.wrap}`} data-rtb-row>
                <span className={css.lead}><Avatar name={who} size={32} /><span className={css.who}>
                  <strong>{who}{i.rx?.age ? `, ${i.rx.age}${i.rx.gender ?? ''}` : ''}</strong>
                  <span>{(i.items ?? []).map((l) => l.name).slice(0, 3).join(', ')}{lines.length ? ` · ${rtbT('schedules')} ${[...new Set(lines.map((l) => l.schedule))].join(', ')}` : ''}</span>
                  <span>{i.invoice_number} · {formatDate(i.issue_date)} · {short(i) ? <span className={css.alert}>{rtbT('noDetails')}</span> : (i.rx?.doctor_id && doctors.get(i.rx.doctor_id)) || i.rx?.prescriber}</span>
                </span></span>
                {made.has(i.id) ? <span className={css.meta}>{rtbT('refillMade')}</span> : <button type="button" className={sm} onClick={() => setMake({ bill: i, every: 30 })} aria-label={`${rtbT('makeRefill')}: ${who}`} data-rtb-make-refill>{rtbT('makeRefill')}</button>}
              </li>
            );
          })}
        </ul>
      )}
      {make && (
        <FormSheet title={rtbT('makeRefill')} onClose={() => setMake(null)} disabled={!(make.every > 0)} label={rtbT('save')} hook="data-rtb-refill-save" save={() => run(() => { const r = saveRefill(refillFromBill(make.bill, make.every)); return rtbT('refillSaved', { name: r.name, date: formatDate(r.next_due) }); }) && setMake(null)}>
          <p className={css.sub}>{rtbT('refillWhy', { name: make.bill.rx?.patient || make.bill.client?.name || '-' })}</p>
          <F l={rtbT('everyDays')}><NumberInput className={controls.input} value={make.every} onChange={(every) => setMake({ ...make, every })} /></F>
          <div className={own.chips} role="group" aria-label={rtbT('makeRefill')}>{[7, 10, 15, 30, 60, 90].map((n) => <button key={n} type="button" className="chip" aria-pressed={make.every === n} onClick={() => setMake({ ...make, every: n })}>{n}</button>)}</div>
        </FormSheet>
      )}
    </>
  );
}

/* ── refills: due list, Bill now ── */

function RefillsView({ onDone }: { onDone: Done }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const day = todayInput();
  const navigate = useNavigate();
  const { tick, run } = useRun(onDone);
  const all = useMemo(() => (tick >= 0 ? refillsNow() : []), [tick]);
  const due = dueRefills(all, day);
  const later = all.filter((r) => !due.some((d) => d.refill.id === r.id)).sort((a, b) => a.next_due.localeCompare(b.next_due));
  const shop = localDb.settings.activeProfile()?.companyName ?? '';
  if (!all.length) return <EmptyState icon={CalendarClock} title={rtbT('noRefills')} text={rtbT('noRefillsText')} action={<button type="button" className={controls.btnOutline} onClick={() => navigate('/inventory?tab=pharmacy&view=rx')}>{rtbT('v.rx')}</button>} />;
  const line = (r: RxRefill, days?: number) => {
    const wa = days === undefined ? '' : refillWaLink(r, rtbT('waMsg', { name: r.name, items: r.items.map((i) => i.name).join(', '), date: formatDate(r.next_due), shop }));
    return (
      <li key={r.id} className={`${css.row} ${css.wrap}`} data-rtb-row>
        <span className={css.lead}><Avatar name={r.name} size={32} /><span className={css.who}>
          <strong>{r.name}</strong>
          <span>{r.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')}</span>
          <span>{days === undefined ? '' : <><span className={days < 0 ? css.alert : undefined}>{left(days)}</span> · </>}{formatDate(r.next_due)} · {rtbT('every', { n: r.every_days })}{r.active ? '' : ` · ${rtbT('inactive')}`}</span>
        </span></span>
        <span className={css.acts}>
          {wa && <a className={icon} href={wa} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp: ${r.name}`} title="WhatsApp"><MessageCircle size={18} aria-hidden="true" /></a>}
          {/* the counter parks it as a held cart (refillCartById) */}
          {days !== undefined && <button type="button" className={sm} onClick={() => navigate(`/pos?refill=${r.id}`)} aria-label={`${rtbT('billNow')}: ${r.name}`} data-rtb-bill-now>{rtbT('billNow')}</button>}
          <Menu label={r.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${rtbT('more')}: ${r.name}`} triggerClassName={icon} items={[
            { label: r.active ? rtbT('deactivate') : rtbT('activate'), icon: <Power size={16} />, onSelect: () => run(() => { saveRefill({ ...r, active: !r.active }); return rtbT('saved'); }) },
            { label: rtbT('delete'), icon: <Trash2 size={16} />, destructive: true, separator: true, onSelect: () => void ask({ title: rtbT('delete'), message: rtbT('confirmDelete', { name: r.name }), confirmLabel: rtbT('delete'), destructive: true }).then((ok) => ok && run(() => { removeRefill(r.id); return rtbT('deleted'); })) },
          ]} />
        </span>
      </li>
    );
  };
  return (
    <>
      <section className={css.group}><h2>{rtbT('dueTitle')} <span className={css.count}>{due.length}</span></h2>
        {due.length === 0 ? <p className={css.none}>{rtbT('noneDue')}</p> : <ul className={css.sheet}>{due.map(({ refill, daysLeft }) => line(refill, daysLeft))}</ul>}
      </section>
      {later.length > 0 && <section className={css.group}><h2>{rtbT('laterRefills')}</h2><ul className={css.sheet}>{later.map((r) => line(r))}</ul></section>}
      {askNode}
    </>
  );
}

/* ── registers: H1 / H / X / narcotic, retention, licences ── */

type Reg = 'H1' | 'H' | 'X' | 'narcotic';

function RegistersView({ onDone }: { onDone: Done }) {
  const day = todayInput();
  const [kind, setKind] = useState<Reg>('H1');
  const [from, setFrom] = useState(monthStart(day));
  const [to, setTo] = useState(day);
  const { tick, run } = useRun(onDone);
  const items = useMemo(() => (tick >= 0 ? stockItems() : []), [tick]);
  const period = { from, to };
  const reg = useMemo(() => {
    const inv = invoices();
    if (kind === 'X') { const r = xRegister(inv, liveScheduleIndex(), { from, to }); return { head: X_HEAD, rows: r.map(xCells), flagged: r.map((x) => x.missingRx) }; }
    if (kind === 'narcotic') { const r = narcoticRegister(items, getTable('purchases'), inv, { from, to }); return { head: NARCOTIC_HEAD, rows: r.map(narcoticCells), flagged: [] }; }
    const r = h1Register(inv, liveScheduleIndex(), { from, to }, [kind]);
    return { head: H1_HEAD, rows: r.map(h1Cells), flagged: r.map((x) => x.missingRx) };
  }, [kind, from, to, items]);
  const title = rtbT(`reg.${kind}`);
  const profile = localDb.settings.activeProfile();
  const ret = retentionAt(day);
  const missing = reg.flagged.filter(Boolean).length;
  const narcotics = items.filter((i) => i.narcotic);
  return (
    <>
      <div className={own.chips} role="group" aria-label={rtbT('v.registers')}>
        {(['H1', 'H', 'X', 'narcotic'] as const).map((k) => <button key={k} type="button" aria-pressed={kind === k} className="chip" onClick={() => setKind(k)} data-rtb-reg={k}>{rtbT(`reg.${k}`)}</button>)}
      </div>
      <Period from={from} to={to} onFrom={setFrom} onTo={setTo}>
        <button type="button" className={controls.btnOutline} disabled={!reg.rows.length} onClick={() => downloadText(`${kind.toLowerCase()}-register-${from}-${to}.csv`, registerCsv(title, period, reg.head, reg.rows), 'text/csv')}><Download size={16} aria-hidden="true" /> CSV</button>
        <button type="button" className={controls.btnPrimary} onClick={() => { const html = registerBook({ title, shop: profile?.companyName ?? '', licence: profile?.drug_licence, period, head: reg.head, rows: reg.rows, flagged: reg.flagged }); printHtmlDocument(html, (h) => downloadText(`${kind.toLowerCase()}-register-${from}-${to}.html`, h, 'text/html')); }} data-rtb-print><Printer size={16} aria-hidden="true" /> {rtbT('printBook')}</button>
      </Period>
      {missing > 0 && <p className={css.next} role="status"><ShieldAlert size={18} aria-hidden="true" /><span className={css.alert}>{rtbT('rowsMissing', { n: missing })}</span></p>}
      <Table head={reg.head} rows={reg.rows} flagged={reg.flagged} />
      {kind === 'narcotic' && (
        <section className={css.group}><h2>{rtbT('narcoticItems')}</h2>
          <F l={rtbT('markNarcotic')}><SelectField className={controls.select} value="" onChange={(e) => { const id = e.target.value; if (id) run(() => { patchStockItem(id, { narcotic: true }); return rtbT('saved'); }); }}>
            <option value="">-</option>
            {items.filter((i) => !i.narcotic).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </SelectField></F>
          {narcotics.length > 0 && <ul className={css.sheet}>{narcotics.map((i) => <li key={i.id} className={css.row}><span className={css.who}><strong>{i.name}</strong></span><button type="button" className={icon} aria-label={`${rtbT('delete')}: ${i.name}`} title={rtbT('delete')} onClick={() => run(() => { patchStockItem(i.id, { narcotic: false }); return rtbT('saved'); })}><Trash2 size={18} aria-hidden="true" /></button></li>)}</ul>}
        </section>
      )}
      <p className={css.sub} data-rtb-retention>{rtbT('retention', { h1: ret.h1Years, x: ret.xPrescriptionYears, memo: ret.cashMemoYears })}</p>
      {can('settings.manage') && <Licences onDone={onDone} />}
    </>
  );
}

function Licences({ onDone }: { onDone: Done }) {
  const { tick, run } = useRun(onDone);
  const saved = useMemo(() => { void tick; return readRxSettings(); }, [tick]);
  const [d, setD] = useState<{ lics: DrugLicence[]; ph: Pharmacist; req: boolean } | null>(null);
  const patch = (i: number, p: Partial<DrugLicence>) => d && setD({ ...d, lics: d.lics.map((l, n) => (n === i ? { ...l, ...p } : l)) });
  const notices = licenceNotices(saved.licences, todayInput());
  const name = (l: DrugLicence) => (l.form === 'other' ? rtbT('other') : `Form ${l.form}`);
  return (
    <section className={css.group} data-rtb-licences>
      <div className={css.tools}><h2>{rtbT('licences')}</h2><span className={css.gap} /><button type="button" className={sm} onClick={() => setD({ lics: saved.licences.length ? saved.licences : [{ form: '20', number: '' }], ph: saved.pharmacist ?? { name: '', reg_no: '' }, req: !!saved.require_rx })} data-rtb-lic-edit><Pencil size={16} aria-hidden="true" /> {rtbT('edit')}</button></div>
      <ul className={css.sheet}>
        {saved.licences.map((l) => {
          const n = notices.find((x) => x.licence.form === l.form && x.licence.number === l.number);
          return <li key={l.form + l.number} className={css.row}><span className={css.who}><strong>{name(l)}</strong><span>{l.number}</span></span><span className={css.meta}>{l.valid_to ? <span className={n ? css.alert : undefined}>{rtbT(n?.expired ? 'expired' : 'until', { date: formatDate(l.valid_to) })}</span> : null}</span></li>;
        })}
        <li className={css.row}><span className={css.who}><strong>{saved.pharmacist?.name || rtbT('noPharmacist')}</strong><span>{rtbT('pharmacist')}{saved.pharmacist?.reg_no ? ` · ${saved.pharmacist.reg_no}` : ''}</span></span><span className={css.meta}>{saved.require_rx ? rtbT('rxOn') : ''}</span></li>
      </ul>
      {d && (
        <FormSheet title={rtbT('licences')} onClose={() => setD(null)} label={rtbT('save')} hook="data-rtb-lic-save" save={() => run(() => { saveRxSettings({ licences: d.lics.filter((l) => l.number.trim()), pharmacist: d.ph, require_rx: d.req }); return rtbT('saved'); }) && setD(null)}>
          {d.lics.map((l, i) => (
            <div key={i} className={desk.form}>
              <F l={rtbT('form')}><SelectField className={controls.select} value={l.form} onChange={(e) => patch(i, { form: e.target.value as DrugLicenceForm })}>{FORMS.map((f) => <option key={f} value={f}>{f === 'other' ? rtbT('other') : `Form ${f}`}</option>)}</SelectField></F>
              <F l={rtbT('licenceNo')}><input className={controls.input} value={l.number} onChange={(e) => patch(i, { number: e.target.value })} data-rtb-lic-no /></F>
              <F l={rtbT('validFrom')}><DateField className={controls.input} value={l.valid_from ?? ''} onChange={(e) => patch(i, { valid_from: e.target.value || undefined })} /></F>
              <F l={rtbT('validTo')}><DateField className={controls.input} value={l.valid_to ?? ''} onChange={(e) => patch(i, { valid_to: e.target.value || undefined })} data-rtb-lic-to /></F>
              <button type="button" className={icon} aria-label={`${rtbT('delete')}: ${name(l)} ${l.number}`} title={rtbT('delete')} onClick={() => setD({ ...d, lics: d.lics.filter((_, n) => n !== i) })}><Trash2 size={18} aria-hidden="true" /></button>
            </div>
          ))}
          <div><button type="button" className={sm} onClick={() => setD({ ...d, lics: [...d.lics, { form: '20', number: '' }] })} data-rtb-lic-add><Plus size={16} aria-hidden="true" /> {rtbT('addLicence')}</button></div>
          <div className={desk.form}>
            <F l={rtbT('pharmacist')}><input className={controls.input} value={d.ph.name} onChange={(e) => setD({ ...d, ph: { ...d.ph, name: e.target.value } })} /></F>
            <F l={rtbT('regNo')}><input className={controls.input} value={d.ph.reg_no} onChange={(e) => setD({ ...d, ph: { ...d.ph, reg_no: e.target.value } })} /></F>
            <F l={rtbT('council')}><input className={controls.input} value={d.ph.council ?? ''} onChange={(e) => setD({ ...d, ph: { ...d.ph, council: e.target.value } })} /></F>
          </div>
          <label className={controls.check}><input type="checkbox" checked={d.req} onChange={(e) => setD({ ...d, req: e.target.checked })} data-rtb-require /> {rtbT('requireRx')}</label>
        </FormSheet>
      )}
    </section>
  );
}

/* ── doctors: master + doctor-wise sales ── */

const BLANK: Partial<Doctor> & { name: string } = { name: '' };

function DoctorsView({ onDone }: { onDone: Done }) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  const day = todayInput();
  const [form, setForm] = useState<typeof BLANK | null>(null);
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(monthStart(day));
  const [to, setTo] = useState(day);
  const { tick, run } = useRun(onDone);
  const list = useMemo(() => (tick >= 0 ? doctorsDb.all() : []), [tick]);
  const sales = useMemo(() => doctorWiseSales(invoices(), list, liveScheduleIndex(), { from, to }), [list, from, to]);
  const shown = list.filter((d) => `${d.name} ${d.clinic ?? ''} ${d.reg_no ?? ''} ${d.phone ?? ''}`.toLowerCase().includes(q.trim().toLowerCase()));
  const field = (k: 'name' | 'qualification' | 'reg_no' | 'council' | 'clinic' | 'phone', label: string) => form && (
    <F l={label}><input className={controls.input} value={form[k] ?? ''} onChange={(e) => setForm({ ...form, [k]: e.target.value })} data-doc-field={k} /></F>
  );
  const add = <button type="button" className={controls.btnPrimary} onClick={() => setForm(BLANK)} data-doc-new><Plus size={16} aria-hidden="true" /> {rtbT('addDoctor')}</button>;
  return (
    <>
      {list.length === 0 ? <EmptyState icon={Stethoscope} title={rtbT('noDoctors')} action={add} /> : (
        <>
          <div className={css.tools}><input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={rtbT('findDoctor')} aria-label={rtbT('findDoctor')} onChange={(e) => setQ(e.target.value)} /><span className={css.gap} />{add}</div>
          <ul className={css.sheet}>
            {shown.map((d) => (
              <li key={d.id} className={css.row} data-rtb-row>
                <Avatar name={d.name} size={32} />
                <span className={css.who}><strong>{d.name}{d.active === false ? ` · ${rtbT('inactive')}` : ''}</strong><span>{[d.qualification, d.clinic, d.phone].filter(Boolean).join(' · ')}</span><span>{[d.reg_no, d.council].filter(Boolean).join(', ')}</span></span>
                <button type="button" className={icon} onClick={() => setForm(d)} aria-label={`${rtbT('edit')}: ${d.name}`} title={rtbT('edit')}><Pencil size={18} aria-hidden="true" /></button>
                <Menu label={d.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${rtbT('more')}: ${d.name}`} triggerClassName={icon} items={[
                  { label: d.active === false ? rtbT('activate') : rtbT('deactivate'), icon: <Power size={16} />, onSelect: () => run(() => { doctorsDb.save({ ...d, active: d.active === false }); return rtbT('doctorSaved', { name: d.name }); }) },
                  { label: rtbT('delete'), icon: <Trash2 size={16} />, destructive: true, separator: true, onSelect: () => void ask({ title: rtbT('delete'), message: rtbT('confirmDelete', { name: d.name }), confirmLabel: rtbT('delete'), destructive: true }).then((ok) => ok && run(() => { doctorsDb.remove(d.id); return rtbT('deleted'); })) },
                ]} />
              </li>
            ))}
          </ul>
        </>
      )}
      <section className={css.group}><h2>{rtbT('doctorSales')}</h2>
        <Period from={from} to={to} onFrom={setFrom} onTo={setTo}><button type="button" className={controls.btnOutline} disabled={!sales.length} onClick={() => downloadText(`doctor-wise-sales-${from}-${to}.csv`, doctorSalesCsv(sales, { from, to }), 'text/csv')}><Download size={16} aria-hidden="true" /> CSV</button></Period>
        {sales.length === 0 ? <p className={css.none}>{rtbT('none')}</p> : <ul className={css.sheet}>{sales.map((s) => <li key={s.name + s.reg} className={css.row}><span className={css.who}><strong>{s.name}</strong><span>{rtbT('billsN', { n: s.bills, m: s.scheduledLines })}</span></span><span className={css.meta}><strong>{formatCurrency(s.value)}</strong></span></li>)}</ul>}
      </section>
      {form && (
        <FormSheet title={rtbT(form.id ? 'editDoctor' : 'addDoctor')} onClose={() => setForm(null)} disabled={!form.name.trim()} label={rtbT('save')} hook="data-doc-save" save={() => run(() => rtbT('doctorSaved', { name: doctorsDb.save(form).name })) && setForm(null)}>
          <div className={desk.form}>{field('name', rtbT('doctorName'))}{field('qualification', rtbT('qualification'))}{field('reg_no', rtbT('regNo'))}{field('council', rtbT('council'))}{field('clinic', rtbT('clinic'))}{field('phone', rtbT('phone'))}</div>
        </FormSheet>
      )}
      {askNode}
    </>
  );
}

/* ── prices: ceilings, loose price, PTS, margins ── */

function PricesView({ onDone }: { onDone: Done }) {
  const day = todayInput();
  const { tick, run } = useRun(onDone);
  const items = useMemo(() => (tick >= 0 ? stockItems() : []), [tick]);
  const [q, setQ] = useState('');
  const [d, setD] = useState<{ it: StockItem; from: string; price: number; unit: string; strip: number; pts: number } | null>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const pack = d ? loosePack(d.it) : undefined;
  const margins = useMemo(() => marginRows(getTable('purchases'), items, localDb.items.getAll()), [items]);
  const has = (name: string) => name.toLowerCase().includes(q.trim().toLowerCase());
  const list = items.filter((i) => has(i.name));
  const rows = margins.filter((m) => has(m.item));
  const save = () => d && run(() => {
    const said = [rtbT('saved')];
    if (d.price > 0) patchStockItem(d.it.id, { ceiling_prices: addCeiling(d.it.ceiling_prices, { from: d.from, price_per_unit: d.price, unit: d.unit || undefined }) });
    if (d.pts !== (d.it.pts ?? 0)) patchStockItem(d.it.id, { pts: d.pts });
    if (pack && d.strip > 0) said.push(rtbT('looseDone', { rate: applyLoosePrice(d.it.id, d.strip).toFixed(2), unit: d.it.unit || 'NOS' }));
    return said.join(' ');
  }) && setD(null);
  if (!items.length) return <EmptyState icon={Pill} title={rtbT('noItems')} />;
  return (
    <>
      <div className={css.tools}><input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={rtbT('findItem')} aria-label={rtbT('findItem')} onChange={(e) => setQ(e.target.value)} data-rtb-price-item /><span className={css.gap} /><button type="button" className={controls.btnOutline} onClick={() => setCsv('')}><FileSpreadsheet size={16} aria-hidden="true" /> {rtbT('pasteCeilings')}</button></div>
      <ul className={css.sheet}>
        {list.slice(0, 50).map((i) => {
          const c = ceilingAt(i.ceiling_prices, day);
          return (
            <li key={i.id} className={css.row}><span className={css.who}><strong>{i.name}</strong><span>{c ? rtbT('ceilingRow', { from: formatDate(c.from), price: formatCurrency(c.price_per_unit), unit: c.unit || i.unit || '' }) : rtbT('noCeiling')}{i.pts ? ` · PTS ${formatCurrency(i.pts)}` : ''}</span></span>
              <button type="button" className={icon} onClick={() => setD({ it: i, from: day, price: 0, unit: '', strip: 0, pts: i.pts ?? 0 })} aria-label={`${rtbT('setPrices')}: ${i.name}`} title={rtbT('setPrices')} data-rtb-price-edit><Pencil size={18} aria-hidden="true" /></button></li>
          );
        })}
      </ul>
      {list.length > 50 && <p className={css.sub}>{rtbT('first50', { n: list.length })}</p>}
      <section className={css.group}>
        <div className={css.tools}><h2>{rtbT('margins')}</h2><span className={css.gap} /><button type="button" className={sm} disabled={!margins.length} onClick={() => downloadText(`margins-${day}.csv`, marginCsv(margins), 'text/csv')}><Download size={16} aria-hidden="true" /> CSV</button></div>
        <Table
          head={[rtbT('item'), rtbT('batch'), 'PTR', rtbT('costAfterFree'), 'PTS', 'MRP', rtbT('sellRate'), rtbT('marginPtr'), rtbT('scheme')]}
          rows={rows.map((m) => [m.item, m.batch || '-', m.ptr.toFixed(2), m.cost.toFixed(2), m.pts?.toFixed(2) ?? '', m.mrp.toFixed(2), m.sell.toFixed(2), m.margin === null ? '-' : `${m.margin}%`, m.scheme])}
        />
      </section>
      <p className={css.sub}>{rtbT('ceilingNote')}</p>
      {d && (
        <FormSheet title={d.it.name} onClose={() => setD(null)} save={save} label={rtbT('save')} hook="data-rtb-price-save" disabled={!(d.price > 0) && !(d.strip > 0) && d.pts === (d.it.pts ?? 0)}>
          {(d.it.ceiling_prices ?? []).length > 0 && <p className={css.sub}>{d.it.ceiling_prices!.map((x) => rtbT('ceilingRow', { from: formatDate(x.from), price: formatCurrency(x.price_per_unit), unit: x.unit || d.it.unit || '' })).join(' · ')}</p>}
          <div className={desk.form}>
            <F l={rtbT('ceiling')}><NumberInput className={controls.input} value={d.price} onChange={(price) => setD({ ...d, price })} data-rtb-ceiling /></F>
            <F l={rtbT('unit')}><SelectField className={controls.select} value={d.unit} onChange={(e) => setD({ ...d, unit: e.target.value })}>{unitChoices(d.it).map((u) => <option key={u.unit} value={u.factor === 1 ? '' : u.unit}>{u.unit}</option>)}</SelectField></F>
            <F l={rtbT('orderDate')}><DateField className={controls.input} value={d.from} onChange={(e) => setD({ ...d, from: e.target.value })} /></F>
            <F l="PTS"><NumberInput className={controls.input} value={d.pts} onChange={(pts) => setD({ ...d, pts })} /></F>
            {pack && <F l={rtbT('packMrp', { unit: pack.unit, n: pack.factor, base: d.it.unit || 'NOS' })}><NumberInput className={controls.input} value={d.strip} onChange={(strip) => setD({ ...d, strip })} data-rtb-strip /></F>}
          </div>
          {pack && <p className={css.sub}>{rtbT('looseHint', { unit: d.it.unit || 'NOS' })}</p>}
        </FormSheet>
      )}
      {csv !== null && (
        <FormSheet title={rtbT('pasteCeilings')} onClose={() => setCsv(null)} disabled={!csv.trim()} label={rtbT('importCsv')} hook="data-rtb-csv-save" save={() => run(() => { const r = importCeilings(parseCeilingCsv(csv)); return rtbT('csvDone', { n: r.added, missing: r.missing.join(', ') || '-' }); }) && setCsv(null)}>
          <F l={rtbT('ceilingCsv')}><textarea className={controls.textarea} rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} placeholder="Paracetamol 500 TAB, 1.82, TAB, 01-04-2026" /></F>
        </FormSheet>
      )}
    </>
  );
}

const VIEW_OF: Record<View, (p: { onDone: Done }) => ReactNode> = { rx: RxView, doctors: DoctorsView, registers: RegistersView, refills: RefillsView, prices: PricesView };

export default function PharmacyDesk({ view, onDone }: { view?: string; onDone: Done }) {
  useT();
  const [, setParams] = useSearchParams();
  const v = (VIEWS.some(([x]) => x === view) ? view : 'rx') as View;
  const Body = VIEW_OF[v];
  return (
    <section className={css.desk} data-pharmacy-desk={v}>
      <div className={controls.segment} role="tablist" aria-label={rtbT('title')} style={{ justifySelf: 'start', maxWidth: '100%' }}>
        {VIEWS.map(([x, Icon]) => <button key={x} ref={v === x ? keepInView : undefined} type="button" role="tab" aria-selected={v === x} className={v === x ? controls.segmentBtnActive : controls.segmentBtn} onClick={() => setParams({ tab: 'pharmacy', view: x }, { replace: true })} data-rtb-view={x}><Icon size={14} aria-hidden="true" /> {rtbT(`v.${x}`)}</button>)}
      </div>
      <Body onDone={onDone} />
      <p className={controls.hint}>{rtbT('workingPaper')}</p>
    </section>
  );
}

/* ── One chunk for every RT-B part (POS strip, editor fields, bill-modal notice, bell): hosts import this file. ── */
export { default as RxStrip, RxEditorExtra, CeilingNotice } from './RxStrip';
// eslint-disable-next-line react-refresh/only-export-components
export { registerPharmacyAlerts } from '../../lib/retail/rt-pharmacy-alerts';

/** *Bill now*: the refill as a POS cart (catalogue rates; the saved customer when there is one), or undefined. */
// eslint-disable-next-line react-refresh/only-export-components
export function refillCartById(id: string) {
  const r = loadRefills().find((x) => x.id === id);
  if (!r) return undefined;
  return refillCart(r, localDb.items.getAll(), (r.client_id && localDb.clients.getAll().find((c) => c.id === r.client_id)) || null);
}
