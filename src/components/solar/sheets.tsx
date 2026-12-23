/**
 * The Solar desk's sheets: a step done on a day (the e-token and the credit with their amount; commissioning starts the
 * free service), money received (before the bill an advance, taxed on the installation part only; after it a payment on
 * the oldest bill first) with its receipt to print or send, the job's bill (one write, advances adjusted) and the
 * settings the desk's sums use. Working papers: verify with your CA (SO5, SO8, SO9).
 */
import { useState } from 'react';
import { CircleCheckBig, MessageCircle, Printer } from 'lucide-react';
import { soT } from '../../i18n/areas/solar-r22a';
import { soBT } from '../../i18n/areas/solar-r22b';
import { soCT } from '../../i18n/areas/solar-r22c';
import { dT } from '../../i18n/areas/solar-desk';
import { advanceVoucherHtml, invoiceOpen, openAdvancesFor } from '../../lib/advances';
import { savePartyReceipt } from '../../lib/bill-allocation';
import { localDb } from '../../lib/localDb';
import { buildReceipt, receiptHtml } from '../../lib/receipts';
import { whatsappLink } from '../../lib/share';
import { formatDate } from '../../lib/utils';
import { milestonesDue, soAdvanceTax } from '../../lib/solar/so-bill';
import { billsOf, contractOf, spreadPay, withStage } from '../../lib/solar/so-desk';
import { num, rupees } from '../../lib/solar/so-fmt';
import { billJob, receiveJobAdvance } from '../../lib/solar/so-issue-io';
import { ensureCmc } from '../../lib/solar/so-recv-io';
import { saveSolarJob } from '../../lib/solar/so-save';
import { saveSolarSettings, SO_STUCK_DAYS } from '../../lib/solar/so-settings';
import { SO_STAGES } from '../../lib/solar/so-shared';
import { isSplit, soSplit } from '../../lib/solar/so-split';
import type { SolarJob, SoStage } from '../../types/solar-r22';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { DateField } from '../ui/DateField';
import { EmptyState } from '../ui/EmptyState';
import { FormSheet } from '../ui/FormSheet';
import { Modal } from '../ui/Modal';
import { Toggle } from '../ui/Toggle';
import { attempt, BASES, basisName, METHODS, printPage, stageName, withGst } from './so-desk-ui';
import { Chips } from '../ui/Chips';
import { SplitRows } from './so-parts';
import { Field, In, type SoViewProps } from './so-ui';

type P = SoViewProps & { close: () => void };
const r2 = (n: number) => Math.round(n * 100) / 100;

export function StepSheet({ job, stage, clients, today, close, notify, refresh }: P & { job: SolarJob; stage: SoStage }) {
  const money = stage === 'token' ? job.cfa.token_amount : stage === 'cfa_credited' ? job.cfa.credited_amount : undefined;
  const has = stage === 'token' || stage === 'cfa_credited';
  const [date, setDate] = useState(job.stages[stage] ?? today);
  const [amt, setAmt] = useState<number | undefined>(money ?? job.cfa.token_amount ?? job.cfa.expected);
  const put = (d: string) => {
    if (!attempt(notify, () => {
      const { job: saved, hints } = saveSolarJob(withStage(job, stage, d, amt));
      const cmc = stage === 'commissioned' && d ? ensureCmc(saved) : undefined;
      return [d ? dT('stepDone', { s: stageName(stage) }) : soT('saved'), cmc?.created && cmc.cmc ? soCT('made', { s: formatDate(cmc.cmc.start), e: formatDate(cmc.cmc.end) }) : '', ...hints].filter(Boolean).join(' ');
    })) return;
    refresh();
    close();
  };
  return (
    <FormSheet title={stageName(stage)} onClose={close} label={dT('markDone')} hook="data-so-step-save" disabled={!date || (has && !(amt! > 0))} save={() => put(date)}>
      <p className={css.sub}>{clients.get(job.client_id)?.name} · {job.discom} {job.consumer_no}</p>
      <div className={desk.form}>
        <Field label={dT('on')}><DateField className={controls.input} value={date} max={today} onChange={(e) => setDate(e.target.value)} data-so-step-date /></Field>
        {has && <In label={dT('amount')} type="number" value={amt} onChange={(v) => setAmt(num(v))} attr="step-amount" />}
      </div>
      {job.stages[stage] && <button type="button" className={`${controls.btnOutline} ${desk.fit}`} onClick={() => put('')}>{dT('clear')}</button>}
    </FormSheet>
  );
}

export function PaySheet({ job, clients, invoices, advances, money, s, today, close, notify, refresh }: P & { job: SolarJob }) {
  const who = clients.get(job.client_id);
  const bills = billsOf(job.id, invoices).map((i) => ({ id: i.id, no: i.invoice_number, due: invoiceOpen(i) })).filter((b) => b.due > 0.004);
  const got = r2(advances.filter((a) => a.so?.job_id === job.id).reduce((t, a) => t + a.amount, 0));
  const c = contractOf(job.id, invoices);
  const part = !bills.length && c && !money.get(job.id)?.billed ? milestonesDue(job, s.milestones, c.total, got) : undefined;
  const due = bills.reduce((t, b) => t + b.due, 0);
  const [amt, setAmt] = useState<number | undefined>(r2(bills.length ? due : part?.due ?? 0) || undefined);
  const [date, setDate] = useState(today);
  const [method, setMethod] = useState('UPI');
  const [ref, setRef] = useState('');
  const [slips, setSlips] = useState<{ no: string; html?: string }[]>();
  const split = spreadPay(amt ?? 0, bills);
  const rest = r2((amt ?? 0) - split.reduce((t, a) => t + a.amount, 0));
  const tax = !bills.length ? soAdvanceTax(amt ?? 0, date) : null;
  const save = () => attempt(notify, () => {
    if (bills.length) {
      const made = savePartyReceipt({ client: { id: job.client_id, name: who?.name ?? '' }, amount: amt!, method, reference: ref || undefined, date, note: `Solar job: ${job.discom} ${job.consumer_no}`, allocations: split });
      const all = localDb.payments.getAll();
      setSlips(made.map((r) => { const inv = r.invoice_id ? localDb.invoices.getById(r.invoice_id) : null; return { no: r.receipt_number ?? '', html: inv ? receiptHtml(buildReceipt(inv, r, all)) : undefined }; }));
    } else {
      const a = receiveJobAdvance(job, { amount: amt!, date, method, reference: ref || undefined });
      setSlips([{ no: a.number, html: advanceVoucherHtml(a) }]);
    }
    refresh();
  });
  if (slips) {
    return (
      <Modal open onClose={close} title={who?.name ?? ''} footer={<button type="button" className={controls.btnPrimary} onClick={close} data-so-paid-close>{dT('close')}</button>}>
        <div className={desk.stack} data-so-paid>
          <EmptyState size="sm" icon={CircleCheckBig} tone="green" title={dT('received', { a: rupees(amt!) })} />
          <div className={desk.choices}>
            <a className={controls.btnOutline} href={whatsappLink(who?.phone, dT('thanks', { a: rupees(amt!), who: who?.name ?? '', d: formatDate(date), n: slips.map((x) => x.no).join(', ') }))} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> {dT('sendR')}</a>
            {slips.map((x) => x.html && <button key={x.no} type="button" className={controls.btnOutline} onClick={() => printPage(x.html!, `${x.no.replace(/\//g, '-')}.html`)}><Printer size={16} aria-hidden="true" /> {dT('printR', { n: x.no })}</button>)}
          </div>
        </div>
      </Modal>
    );
  }
  return (
    <FormSheet title={dT('from', { who: who?.name ?? '' })} onClose={close} label={dT('saveMoney')} hook="data-so-pay-save" disabled={!(amt! > 0) || !date} save={() => void save()}>
      {!!part?.due && <p className={css.sub}>{dT('nowDueN', { a: rupees(part.due), m: part.reached.join(', ') })}</p>}
      <div className={desk.form}>
        <In label={dT('amount')} type="number" value={amt} onChange={(v) => setAmt(num(v))} attr="pay-amount" />
        <Field label={dT('date')}><DateField className={controls.input} value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
        <In label={dT('ref')} value={ref} onChange={setRef} />
      </div>
      <Chips label={dT('method')} ids={METHODS} value={method} on={setMethod} />
      {amt! > 0 && (tax ? <p className={css.sub} data-so-adv-tax>{dT('gstOn', { p: Math.round(tax.share * 100), t: rupees(tax.tax) })}</p> : (
        <div className={css.group}><p className={css.sub}>{dT('goesTo')}</p>
          <dl className={own.sum}>
            {split.map((a) => <div key={a.bill_id}><dt>{a.ref}</dt><dd>{rupees(a.amount)}</dd></div>)}
            {rest > 0 && <div><dt>{dT('onAcc')}</dt><dd>{rupees(rest)}</dd></div>}
          </dl>
        </div>
      ))}
    </FormSheet>
  );
}

export function BillSheet({ job, clients, invoices, advances, s, today, close, notify, refresh }: P & { job: SolarJob }) {
  const who = clients.get(job.client_id);
  const c = contractOf(job.id, invoices);
  const [amt, setAmt] = useState<number | undefined>(c?.amount);
  const [basis, setBasis] = useState<(typeof BASES)[number]>(c?.basis ?? s.price_basis);
  const [date, setDate] = useState(today);
  const got = soSplit(amt ?? 0, basis, date || today);
  const sp = amt! > 0 && isSplit(got) ? got : null;
  const mine = advances.filter((a) => a.so?.job_id === job.id);
  const held = r2(openAdvancesFor(who, mine, localDb.payments.getAll(), invoices).reduce((t, a) => t + a.balance.open, 0));
  const less = sp ? Math.min(held, withGst(sp)) : 0;
  const save = () => {
    if (!attempt(notify, () => {
      const r = billJob({ job, split: sp!, basis, kwp: job.dc_kwp, date, kit: c?.kit });
      return [dT('billSaved', { n: r.invoice.invoice_number }), ...r.failed].join(' ');
    })) return;
    refresh();
    close();
  };
  return (
    <FormSheet title={dT('billFor', { who: who?.name ?? '' })} onClose={close} label={dT('makeBill')} hook="data-so-bill" disabled={!sp || !date} save={save}>
      {c && <p className={css.sub}>{dT('fromQuote', { n: c.no })}</p>}
      <div className={desk.form}>
        <In label={soBT('contract')} type="number" value={amt} onChange={(v) => setAmt(num(v))} attr="contract" />
        <Field label={dT('date')}><DateField className={controls.input} value={date} max={today} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <Chips label={dT('basis')} ids={BASES} name={basisName} value={basis} on={setBasis} />
      {sp && (
        <dl className={own.sum} data-so-bill-sum>
          <SplitRows sp={sp} />
          {less > 0 && <><div><dt>{dT('lessAdv')}</dt><dd>{rupees(less)}</dd></div><div><dt>{dT('balance')}</dt><dd><strong>{rupees(r2(withGst(sp) - less))}</strong></dd></div></>}
        </dl>
      )}
    </FormSheet>
  );
}

export function SettingsSheet({ s, close, notify, refresh }: P) {
  const [f, setF] = useState(() => ({ basis: s.price_basis, after: s.collect_after_subsidy, parts: s.milestones, years: s.cmc_years as number | undefined, visits: s.cmc_visits as number | undefined, prov: s.cmc_provision_per_kwp, days: s.stuck_days }));
  const set = (x: Partial<typeof f>) => setF((o) => ({ ...o, ...x }));
  const ok = Math.abs(f.parts.reduce((t, m) => t + m.pct, 0) - 100) < 0.01;
  const save = () => {
    if (!attempt(notify, () => { saveSolarSettings({ price_basis: f.basis, collect_after_subsidy: f.after, milestones: f.parts, cmc_years: f.years, cmc_visits: f.visits, cmc_provision_per_kwp: f.prov! > 0 ? f.prov : undefined, stuck_days: f.days }); return soBT('saved'); })) return;
    refresh();
    close();
  };
  return (
    <FormSheet title={dT('settings')} onClose={close} label={soT('save')} hook="data-so-settings-save" disabled={!ok || !(f.years! >= 1) || !(f.visits! >= 1)} save={save}>
      <div className={css.group}><p className={css.sub}>{dT('basis')}</p><Chips label={dT('basis')} ids={BASES} name={basisName} value={f.basis} on={(basis) => set({ basis })} /></div>
      <Toggle label={dT('collectAfter')} checked={f.after} onChange={(after) => set({ after })} data-so-collect-after />
      <div className={css.group}>
        <p className={css.sub}>{dT('parts')}</p>
        <div className={own.three}>{f.parts.map((m, i) => <In key={i} label={i < 3 && f.parts.length === 3 ? dT(`p.${i as 0 | 1 | 2}`) : m.label} type="number" value={m.pct} onChange={(v) => set({ parts: f.parts.map((x, k) => (k === i ? { ...x, pct: num(v) ?? 0 } : x)) })} />)}</div>
        {!ok && <p className={css.alert}>{dT('parts100')}</p>}
      </div>
      <div className={desk.form}>
        <In label={dT('years')} type="number" value={f.years} onChange={(v) => set({ years: num(v) })} />
        <In label={dT('visits')} type="number" value={f.visits} onChange={(v) => set({ visits: num(v) })} />
        <In label={dT('prov')} type="number" value={f.prov} onChange={(v) => set({ prov: num(v) })} attr="cmc-prov" />
      </div>
      {f.prov! > 0 && <p className={css.sub}>{soCT('provNote')}</p>}
      <details className={desk.fold}><summary>{dT('stuckD')}</summary>
        <div className={desk.form}>{SO_STAGES.map((x) => <In key={x} label={stageName(x)} type="number" value={f.days[x] ?? SO_STUCK_DAYS[x]} onChange={(v) => set({ days: { ...f.days, [x]: num(v) ?? 0 } })} />)}</div>
      </details>
    </FormSheet>
  );
}
