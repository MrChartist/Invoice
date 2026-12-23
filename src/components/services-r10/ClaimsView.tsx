/**
 * SV-A5 claims desk (mounted by the workshop desk's `claims` view, and by SV-B's in-patient view): claims with the
 * payer's outstanding and age; *Make the two bills* splits a draft job bill (all the lines) into the payer's approved
 * part and the beneficiary's rest (the draft itself becomes the beneficiary's bill, so no number is skipped); a short
 * payment is written off with reason "Claim deduction"; a rejection re-bills the beneficiary and cancels the payer bill.
 * Working papers — verify with your CA (SV9, SV22).
 */
import { Ellipsis, FileText, Plus } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { InvoiceRecord } from '../../types/invoice';
import type { ClaimKind, PayerClaim } from '../../types/services-r10';
import { getTable } from '../../lib/storage';
import { localDb } from '../../lib/localDb';
import { cn, formatCurrency, formatDate, todayInput } from '../../lib/utils';
import { billClaim, claimLiveBills, claimOutstanding, loadClaims, markClaimPaid, rejectAndRebill, saveClaim, writeOffShort } from '../../lib/services/sv-claims';
import { liveInvoiceIds } from '../../lib/services/sv-patients';
import { useT } from '../../i18n';
import { svT, type SvKey } from '../../i18n/areas/services-r10a';
import controls from '../../styles/controls.module.css';
import styles from './services.module.css';
import css from './desk.module.css';
import { useAskText } from '../ui/ConfirmDialog';
import { Menu } from '../ui/Menu';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { DateField } from '../ui/DateField';

type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
const KINDS: ClaimKind[] = ['motor', 'health_tpa', 'corporate', 'other'];
const blank = (kind: ClaimKind) => ({ kind, date: todayInput(), payer_id: '', beneficiary_id: '', beneficiary_name: '', policy_no: '', claim_no: '', reference: '', estimate: 0, approved: 0, notes: '' });
const sm = `${controls.btnOutline} ${controls.btnSm}`;

/** `kind`: the kind a new claim starts with (a workshop's is motor, a clinic's health). */
export default function ClaimsView({ notify, kind = 'motor' }: { notify: Notify; kind?: ClaimKind }) {
  useT();
  const [tick, setTick] = useState(0);
  const [f, setF] = useState<ReturnType<typeof blank> | null>(null);
  const [billing, setBilling] = useState<PayerClaim | null>(null);
  const [src, setSrc] = useState('');
  const { askText, askTextNode } = useAskText();
  /* eslint-disable react-hooks/exhaustive-deps */
  const claims = useMemo(() => loadClaims().sort((a, b) => b.date.localeCompare(a.date)), [tick]);
  const invoices = useMemo(() => getTable<InvoiceRecord>('invoices'), [tick]);
  const live = useMemo(() => liveInvoiceIds(invoices), [invoices]);
  /* eslint-enable react-hooks/exhaustive-deps */
  const clients = useMemo(() => localDb.clients.getAll().filter((c) => c.id && c.name?.trim()), []);
  const drafts = invoices.filter((i) => i.status === 'Draft' && (i.doc_type === 'INVOICE' || i.doc_type === 'TAX_INVOICE') && !i.sv?.claim);
  const today = todayInput();
  const run = (fn: () => void, ok = svT('saved')) => {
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
  const set = (p: Partial<ReturnType<typeof blank>>) => setF((x) => x && { ...x, ...p });
  const field = (k: SvKey, node: ReactNode) => <label className={controls.field}><span className={controls.label}>{svT(k)}</span>{node}</label>;
  const create = () => {
    if (!f) return;
    const payer = clients.find((c) => c.id === f.payer_id);
    const ben = clients.find((c) => c.id === f.beneficiary_id);
    if (run(() => saveClaim({ ...f, payer_id: payer?.id, payer_name: payer?.name ?? '', beneficiary_id: ben?.id, beneficiary_name: ben?.name ?? f.beneficiary_name }))) setF(null);
  };
  const bill = () => {
    const draft = invoices.find((i) => i.id === src);
    if (!draft || !billing) return notify(svT('c.source'), 'error');
    if (run(() => billClaim(billing.id, draft.items, { approved: billing.approved, total: Number(draft.total) || 0 }, today, draft), svT('c.billed'))) setBilling(null);
  };
  const reject = async (c: PayerClaim) => {
    const why = await askText({ title: svT('c.reject'), label: svT('reason'), confirmLabel: svT('c.reject') });
    if (why) run(() => rejectAndRebill(c.id, why, today));
  };
  const tone = (s: PayerClaim['status']) => (s === 'paid' ? 'paid' : s === 'rejected' || s === 'short_paid' ? 'overdue' : s === 'billed' || s === 'approved' ? 'sent' : 'partial');

  return (
    <section className={css.group} data-claims-desk>
      <div className={css.tools}><h2>{svT('c.title')}</h2><span className={css.gap} /><button type="button" className={sm} onClick={() => setF(blank(kind))} data-claim-new><Plus size={14} aria-hidden="true" /> {svT('c.new')}</button></div>
      {!claims.length ? <EmptyState size="sm" icon={FileText} title={svT('c.none')} /> : (
        <ul className={css.sheet}>
          {claims.map((c) => {
            const o = claimOutstanding(c, invoices, today);
            const lb = claimLiveBills(c, live);
            const fresh = !lb.payer && !lb.beneficiary && !lb.rebill;
            const open = lb.payer && (c.status === 'billed' || c.status === 'approved');
            return (
              <li key={c.id} className={cn(css.row, css.wrap)} data-claim={c.number}>
                <span className={css.who}>
                  <strong>{c.beneficiary_name}</strong>
                  <span>{[c.payer_name, c.claim_no || c.number, formatDate(c.date)].filter(Boolean).join(' · ')}</span>
                  {o.due > 0 && <span className={css.alert}>{svT('c.due')} {formatCurrency(o.due)} · {svT('c.age')}: {o.age}</span>}
                </span>
                <span className={css.meta}><strong>{formatCurrency(c.approved)}</strong><StatusBadge status={c.status} tone={tone(c.status)} label={svT(`cs.${c.status}`)} /></span>
                {fresh && <button type="button" className={sm} onClick={() => { setSrc(drafts.length === 1 ? drafts[0].id : ''); setBilling(c); }}>{svT('c.bill')}</button>}
                {open && <button type="button" className={sm} onClick={() => run(() => markClaimPaid(c.id))}>{svT('c.paid')}</button>}
                {open && <Menu label={c.number} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${svT('c.title')}: ${c.number}`} triggerClassName="btn ghost sm icon" items={[
                  ...(o.due > 0 ? [{ label: svT('c.writeOff'), onSelect: () => { run(() => writeOffShort(c.id, today)); } }] : []),
                  { label: svT('c.reject'), destructive: true, onSelect: () => void reject(c) },
                ]} />}
              </li>
            );
          })}
        </ul>
      )}
      <p className={controls.hint}>{svT('c.note')}</p>
      {f && (
        <Modal open onClose={() => setF(null)} title={svT('c.new')} footer={<><button type="button" className={controls.btnOutline} onClick={() => setF(null)}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} onClick={create} data-claim-save>{svT('save')}</button></>}>
          <div className={styles.form}>
            {field('c.payer', <SelectField className={controls.select} value={f.payer_id} onChange={(e) => set({ payer_id: e.target.value })} data-claim-payer><option value="">-</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>)}
            {field('c.beneficiary', <SelectField className={controls.select} value={f.beneficiary_id} onChange={(e) => set({ beneficiary_id: e.target.value })} data-claim-beneficiary><option value="">-</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</SelectField>)}
            {field('c.kind', <SelectField className={controls.select} value={f.kind} onChange={(e) => set({ kind: e.target.value as ClaimKind })}>{KINDS.map((k) => <option key={k} value={k}>{svT(`ck.${k}`)}</option>)}</SelectField>)}
            {field('date', <DateField className={controls.input} value={f.date} onChange={(e) => set({ date: e.target.value })} />)}
            {field('c.policy', <input className={controls.input} value={f.policy_no} onChange={(e) => set({ policy_no: e.target.value })} />)}
            {field('c.claimNo', <input className={controls.input} value={f.claim_no} onChange={(e) => set({ claim_no: e.target.value })} />)}
            {field('c.ref', <input className={controls.input} value={f.reference} onChange={(e) => set({ reference: e.target.value })} />)}
            {field('c.estimate', <input className={controls.input} type="number" min={0} value={f.estimate || ''} onChange={(e) => set({ estimate: Number(e.target.value) })} />)}
            {field('c.approved', <input className={controls.input} type="number" min={0} value={f.approved || ''} onChange={(e) => set({ approved: Number(e.target.value) })} data-claim-approved />)}
          </div>
        </Modal>
      )}
      {billing && (
        <Modal open onClose={() => setBilling(null)} title={`${svT('c.bill')} · ${billing.beneficiary_name}`} footer={<><button type="button" className={controls.btnOutline} onClick={() => setBilling(null)}>{svT('cancel')}</button><button type="button" className={controls.btnPrimary} disabled={!src} onClick={bill} data-claim-bill>{svT('c.bill')}</button></>}>
          {field('c.source', <SelectField className={controls.select} value={src} onChange={(e) => setSrc(e.target.value)} data-claim-source>
            <option value="">-</option>{drafts.map((d) => <option key={d.id} value={d.id}>{`${d.invoice_number || '-'} · ${d.client?.name ?? ''} · ${formatCurrency(Number(d.total) || 0)}`}</option>)}
          </SelectField>)}
        </Modal>
      )}
      {askTextNode}
    </section>
  );
}
