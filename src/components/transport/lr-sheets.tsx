/**
 * The Transport desk's LR sheets: delivered (with shortage and damage), cancelled with a reason, freight collected on
 * one LR (its tax document and receipt), freight bills for ticked LRs, money received on a bill, and the GTA option of
 * a year. Working papers: verify with your CA.
 */
import { useState } from 'react';
import { CircleCheckBig, MessageCircle, Printer } from 'lucide-react';
import { twT } from '../../i18n/areas/packs-transport-works-r5';
import { tdT } from '../../i18n/areas/transport-desk';
import { invoiceOpen } from '../../lib/advances';
import { localDb } from '../../lib/localDb';
import { buildReceipt, receiptHtml } from '../../lib/receipts';
import { whatsappLink } from '../../lib/share';
import { formatCurrency, formatDate } from '../../lib/utils';
import { inGtaWindow } from '../../lib/transport-works-rules';
import { cancelLr, freightOf, payerId, recordPod } from '../../lib/transport/consignment-notes';
import { collectFreight, createFreightBills, freightDue, groupForBills } from '../../lib/transport/freight-bill';
import { fyOf, GTA_OPTIONS, nextFy, optionFor, saveGtaOption } from '../../lib/transport/gta-option';
import type { InvoiceRecord } from '../../types/invoice';
import type { ConsignmentNote, GtaOption } from '../../types/transport-works-r5';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import { Chips } from '../ui/Chips';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Modal } from '../ui/Modal';
import { attempt, freightSum, METHODS, route } from './tr-desk-ui';
import { printHtml } from './shared';
import { In, type TrSheetProps } from './tr-ui';

type L = TrSheetProps & { lr: ConsignmentNote };
const n = (v: string) => Number(v) || undefined;

export function PodSheet({ lr, today, close, notify, refresh }: L) {
  const p = lr.pod;
  const [f, setF] = useState({ day: p?.delivered_on ?? today, by: p?.received_by ?? '', short: String(p?.shortage_qty ?? ''), dam: String(p?.damage_qty ?? ''), det: String(p?.detention_days ?? '') });
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });
  const save = () => {
    if (attempt(notify, () => { recordPod(lr.id, { ...(p?.note ? { note: p.note } : {}), delivered_on: f.day, received_by: f.by, shortage_qty: n(f.short), damage_qty: n(f.dam), detention_days: n(f.det) }); return twT('podSaved'); })) { refresh(); close(); }
  };
  return (
    <FormSheet title={tdT('podT', { n: lr.number })} onClose={close} label={tdT('n.pod')} hook="data-lr-pod-save" save={save}>
      <p className={css.sub}>{route(lr)}</p>
      <div className={desk.form}>
        <In label={tdT('on')} type="date" value={f.day} onChange={set('day')} attr="pod-day" />
        <In label={twT('receivedBy')} value={f.by} onChange={set('by')} attr="pod-by" />
        <In label={twT('shortage')} type="number" value={f.short} onChange={set('short')} attr="pod-short" />
        <In label={twT('damage')} type="number" value={f.dam} onChange={set('dam')} />
        <In label={twT('detentionDays')} type="number" value={f.det} onChange={set('det')} />
      </div>
    </FormSheet>
  );
}

export function CancelSheet({ lr, invoices, close, notify, refresh }: L) {
  const [why, setWhy] = useState('');
  const save = () => { if (attempt(notify, () => { cancelLr(lr.id, why, invoices); return twT('lrCancelled'); })) { refresh(); close(); } };
  return (
    <FormSheet title={tdT('cancelT', { n: lr.number })} onClose={close} close={tdT('backTo')} label={tdT('cancelIt')} hook="data-lr-cancel-save" disabled={!why.trim()} save={save}>
      <In label={tdT('cancelQ')} value={why} onChange={setWhy} attr="cancel-why" />
    </FormSheet>
  );
}

/** After money came in: what, and its receipt to print or send. */
function Received({ amount, bill, date, close, phone }: { amount: number; bill: InvoiceRecord; date: string; close: () => void; phone?: string }) {
  const all = localDb.payments.getAll();
  const slip = [...all].reverse().find((t) => t.invoice_id === bill.id);
  const who = bill.client?.name ?? '';
  const print = () => slip && printHtml(receiptHtml(buildReceipt(localDb.invoices.getById(bill.id) ?? bill, slip, all)), slip.receipt_number ?? bill.invoice_number);
  return (
    <Modal open onClose={close} title={who} footer={<button type="button" className={controls.btnPrimary} onClick={close} data-tr-paid-close>{tdT('closeIt')}</button>}>
      <div className={desk.stack} data-tr-paid>
        <EmptyState size="sm" icon={CircleCheckBig} tone="green" title={tdT('received', { a: formatCurrency(amount) })} text={bill.invoice_number} />
        <div className={desk.choices}>
          <a className={controls.btnOutline} href={whatsappLink(phone, tdT('thanks', { a: formatCurrency(amount), who, d: formatDate(date), n: slip?.receipt_number ?? bill.invoice_number }))} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {tdT('whats')}</a>
          {slip && <button type="button" className={controls.btnOutline} onClick={print}><Printer size={16} aria-hidden="true" /> {tdT('printR')}</button>}
        </div>
      </div>
    </Modal>
  );
}

/** What is due for an LR on a day; '' while it cannot be billed (the refusal shows on save). */
const dueOn = (lr: ConsignmentNote, day: string): number | '' => {
  try { return freightDue(lr, day); } catch { return ''; }
};

export function CollectSheet({ lr, clients, options, today, close, notify, refresh }: L) {
  const who = clients.get(payerId(lr));
  const [day, setDay] = useState(today);
  const [method, setMethod] = useState('Cash');
  const [ref, setRef] = useState('');
  const [done, setDone] = useState<{ bill: InvoiceRecord; a: number }>();
  if (done) return <Received amount={done.a} bill={done.bill} date={day} close={close} phone={who?.phone} />;
  const due = dueOn(lr, day), rcm = groupForBills([lr], { date: day, options, partyOf: (id) => clients.get(id) })[0].liable === 'recipient';
  const save = () => attempt(notify, () => { const { bill } = collectFreight(lr.id, { date: day, method, reference: ref || undefined }); setDone({ bill, a: due || freightOf(lr).total }); refresh(); });
  return (
    <FormSheet title={tdT('collectT', { n: lr.number })} onClose={close} label={tdT('saveMoney')} hook="data-lr-collect-save" disabled={!day} save={save}>
      <dl className={css.totals} style={{ padding: 0 }}><div><dt>{who?.name}</dt><dd>{formatCurrency(freightOf(lr).total)}</dd></div>{due !== '' && <div><dt>{tdT(rcm ? 'toTakeRcm' : due > freightOf(lr).total ? 'toTake' : 'n.collect')}</dt><dd data-lr-due>{formatCurrency(due)}</dd></div>}</dl>
      <Chips label={tdT('by')} ids={METHODS} value={method} on={setMethod} />
      <div className={desk.form}><In label={tdT('on')} type="date" value={day} onChange={setDay} /><In label={tdT('ref')} value={ref} onChange={setRef} /></div>
    </FormSheet>
  );
}

export function PaySheet({ bill, clients, today, close, notify, refresh }: TrSheetProps & { bill: InvoiceRecord }) {
  const due = invoiceOpen(bill);
  const [amt, setAmt] = useState(String(due));
  const [day, setDay] = useState(today);
  const [method, setMethod] = useState('Bank transfer');
  const [ref, setRef] = useState('');
  const [done, setDone] = useState(false);
  const phone = clients.get(bill.client?.id ?? '')?.phone ?? bill.client?.phone;
  if (done) return <Received amount={Number(amt)} bill={bill} date={day} close={close} phone={phone} />;
  const save = () => attempt(notify, () => { localDb.payments.record({ invoiceId: bill.id, amount: Number(amt), method, date: day, reference: ref || undefined }); setDone(true); refresh(); });
  return (
    <FormSheet title={tdT('from', { who: bill.client?.name ?? '' })} onClose={close} label={tdT('saveMoney')} hook="data-tr-pay-save" disabled={!(Number(amt) > 0) || Number(amt) > due + 0.004 || !day} save={save}>
      <p className={css.sub}>{bill.invoice_number} · {tdT('due', { a: formatCurrency(due) })}</p>
      <Chips label={tdT('by')} ids={METHODS} value={method} on={setMethod} />
      <div className={desk.form}><In label={twT('amount')} type="number" value={amt} onChange={setAmt} attr="pay-amount" /><In label={tdT('on')} type="date" value={day} onChange={setDay} /><In label={tdT('ref')} value={ref} onChange={setRef} /></div>
    </FormSheet>
  );
}

export function BillSheet({ title, ids, lrs, clients, options, today, close, notify, refresh, go }: TrSheetProps & { title: string; ids: readonly string[] }) {
  const all = lrs.filter((l) => ids.includes(l.id)).sort((a, b) => a.date.localeCompare(b.date) || a.number.localeCompare(b.number, undefined, { numeric: true }));
  const [on, setOn] = useState(() => all.filter((l) => l.pod || all.length === 1).map((l) => l.id));
  const [day, setDay] = useState(today);
  const picked = all.filter((l) => on.includes(l.id));
  const bills = groupForBills(picked, { date: day || today, options, partyOf: (id) => clients.get(id) }).length;
  const save = () => {
    if (!attempt(notify, () => { const made = createFreightBills(on, day); return twT('billsCreated', { n: made.length, list: made.map((b) => b.invoice_number).join(', ') }); })) return;
    refresh();
    close();
    go('bills');
  };
  return (
    <FormSheet title={title === tdT('billAll') ? title : tdT('billFor', { who: title })} onClose={close} label={bills > 1 ? tdT('makeN', { n: bills }) : tdT('n.bill')} hook="data-fb-create" disabled={!on.length || !day} save={save}>
      <fieldset className={desk.checks} style={{ display: 'grid' }}><legend className={controls.label}>{tdT('pickLr')}</legend>
        {all.map((l) => (
          <label key={l.id} className={controls.check} style={{ justifyContent: 'space-between', maxWidth: 'none' }}><input type="checkbox" checked={on.includes(l.id)} onChange={(e) => setOn(e.target.checked ? [...on, l.id] : on.filter((x) => x !== l.id))} data-fb-pick={l.number} /> <span className={css.who}><strong>{route(l)}</strong><span>{l.number}, {formatDate(l.date)}{l.pod ? '' : ` · ${tdT('road')}`}</span></span> <span className={css.meta}>{formatCurrency(freightOf(l).total)}</span></label>
        ))}
      </fieldset>
      <div className={desk.form}><In label={twT('billDate')} type="date" value={day} onChange={setDay} attr="bill-day" /></div>
      <dl className={css.totals} style={{ padding: 0 }}><div><dt>{tdT('nLr', { n: picked.length })}{bills > 1 && ` · ${twT('splitNote', { n: bills })}`}</dt><dd>{formatCurrency(freightSum(picked))}</dd></div></dl>
    </FormSheet>
  );
}

const WHAT = { rcm: 'optRcm', fcm_5: 'opt5', fcm_18: 'opt18' } as const;

/** R5-B1 the GTA option of a financial year (Annexure V / VI). */
export function SettingsSheet({ options, today, close, notify, refresh }: TrSheetProps) {
  const now = fyOf(today), soon = nextFy(now);
  const load = (fy: string) => {
    const r = options.find((o) => o.fy === fy);
    return { fy, option: r?.option ?? ('rcm' as GtaOption), filed: r?.filed_on ?? '', arn: r?.arn ?? '', note: r?.note ?? '' };
  };
  const [f, setF] = useState(() => load(inGtaWindow(today) ? soon : now));
  const past = options.filter((o) => o.fy < now).sort((a, b) => b.fy.localeCompare(a.fy));
  const save = () => { if (attempt(notify, () => { saveGtaOption({ fy: f.fy, option: f.option, filed_on: f.filed || undefined, arn: f.arn, note: f.note }); return twT('optionSaved', { fy: f.fy }); })) { refresh(); close(); } };
  return (
    <FormSheet title={twT('gtaTitle')} onClose={close} label={twT('save')} hook="data-gta-save" save={save}>
      <Chips label={twT('fy')} ids={[now, soon]} name={(fy) => tdT('optNow', { fy })} value={f.fy} on={(fy) => setF(load(fy))} />
      <ul className={css.sheet} role="radiogroup" aria-label={twT('option')}>
        {GTA_OPTIONS.map((o) => (
          <li key={o}><label className={css.row}><input type="radio" name="gta" checked={f.option === o} onChange={() => setF({ ...f, option: o })} data-gta-option={o} /><span className={css.who}><strong>{twT(`opt.${o}`)}</strong><span>{tdT(WHAT[o])}</span></span></label></li>
        ))}
      </ul>
      <div className={desk.form}><In label={twT('filedOn')} type="date" value={f.filed} onChange={(filed) => setF({ ...f, filed })} /><In label={tdT('arnO')} value={f.arn} onChange={(arn) => setF({ ...f, arn })} /><In label={twT('note')} value={f.note} onChange={(note) => setF({ ...f, note })} /></div>
      {past.length > 0 && <div className={css.group}><span className={controls.label}>{tdT('past')}</span>{past.map((r) => <p key={r.id} className={css.sub}>{r.fy}: {twT(`opt.${optionFor(`20${r.fy.slice(0, 2)}-04-01`, options)}`)}{r.arn ? ` · ${r.arn}` : ''}</p>)}</div>}
    </FormSheet>
  );
}
