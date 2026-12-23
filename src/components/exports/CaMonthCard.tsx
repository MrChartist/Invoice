import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AlertTriangle, CheckCircle2, CircleDashed, Download, FileText, Folder, Link2, ListChecks, Mail, MessageCircle, PencilLine, Plus, Send, Upload } from 'lucide-react';
import surface from '../../styles/surface.module.css';
import controls from '../../styles/controls.module.css';
import css from './CaMonthCard.module.css';
import { caChecks, caMonthEmpty, loadCaMonth, type CaCheck, type CaMonth } from '../../lib/ca-month';
import type { PreflightGroup } from '../../lib/gst-preflight';
import { setPeriodRange } from '../../lib/books';
import { localDayOf } from '../../lib/dates';
import { downloadBlob } from '../../lib/download';
import { previousMonth } from '../../lib/report-views';
import { canShareFiles, mailtoLink, shareFile, whatsappLink } from '../../lib/share';
import { formatMoney } from '../../lib/utils';
import { can } from '../../lib/access';
import { DateField } from '../ui/DateField';
import { showMonth } from '../ui/pickers/format';
import { CaNote } from '../books/CaNote';
import { useT } from '../../i18n';
import { camT } from '../../i18n/areas/ca-month';

const PreflightDialog = lazy(() => import('../gst-reports/PreflightDialog'));

const ICON = { ok: CheckCircle2, look: AlertTriangle, none: CircleDashed } as const;
const sizeText = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

/** On a phone the result sits under the list: bring it into view once. */
const showDone = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' });

type Done = { file: File; how: 'shared' | 'saved' | 'cancelled' };

/** One month, one short check, one ZIP for the CA (share sheet where the browser takes a ZIP, else a download). */
export function CaMonthCard() {
  useT();
  const navigate = useNavigate();
  const today = localDayOf(new Date());
  const [month, setMonth] = useState(() => previousMonth(today));
  const [data, setData] = useState<CaMonth | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const [groups, setGroups] = useState<readonly PreflightGroup[] | null>(null);

  useEffect(() => {
    // The month is read after the first paint; coming back to the tab reads it again (a fix made in another tab).
    const read = () => setData(loadCaMonth(month));
    const id = setTimeout(read, 0);
    window.addEventListener('focus', read);
    return () => { clearTimeout(id); window.removeEventListener('focus', read); };
  }, [month]);

  const m = data?.month === month ? data : null;
  const checks = m ? caChecks(m) : [];
  const points = checks.filter((c) => c.state === 'look').length;
  const empty = !!m && caMonthEmpty(m);
  const name = showMonth(month);

  const pick = (next: string) => { setMonth(next); setDone(null); setError(false); };

  const send = async () => {
    setBusy(true);
    setError(false);
    setDone(null);
    try {
      const { buildCaMonthZip } = await import('../../lib/ca-month-zip');
      const fresh = loadCaMonth(month);
      setData(fresh);
      const { file } = await buildCaMonthZip(fresh);
      const result = canShareFiles(file) ? await shareFile(file, { title: camT('subject', { company: fresh.companyName, month: name }) }) : 'unsupported';
      if (result !== 'shared' && result !== 'cancelled') downloadBlob(file.name, file);
      setDone({ file, how: result === 'shared' ? 'shared' : result === 'cancelled' ? 'cancelled' : 'saved' });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const message = m && done ? camT('message', { company: m.companyName, month: name, file: done.file.name, n: m.sales.count, sales: formatMoney(m.sales.total), m: m.purchases.count, purchases: formatMoney(m.purchases.total) }) : '';

  return (
    <section className={surface.card} aria-labelledby="ca-month-title" data-ca-month>
      <div className={surface.cardBody}>
        <div className={css.head}>
          <div>
            <h2 className={css.title} id="ca-month-title">{camT('title')}</h2>
            <p className={css.sub} role="status" data-ca-status>
              {!m ? camT('checking') : empty ? camT('nothing') : month === today.slice(0, 7) ? camT('running') : points ? camT('look', { n: points }) : camT('ready')}
            </p>
          </div>
          <label className={`${controls.field} ${css.month}`}>
            <span className={controls.label}>{camT('month')}</span>
            <DateField mode="month" className={controls.input} value={month} max={today.slice(0, 7)} onChange={(e) => e.target.value && pick(e.target.value)} data-ca-month-pick />
          </label>
        </div>

        <div className={css.cols}>
          <ul className={css.checks} aria-busy={!m}>
            {m && checks.map((c) => <Check key={c.id} check={c} m={m} onSee={setGroups} />)}
          </ul>

          <div className={css.side}>
            <div className={css.send}>
              <button type="button" className={`${controls.btnPrimary} ${controls.btnLg} ${controls.btnBlock} ${css.sendBtn}`} disabled={busy || !m || empty} onClick={() => void send()} data-ca-send>
                <Send size={18} aria-hidden="true" /> {busy ? camT('building') : camT('send', { month: name })}
              </button>
              {error && <p className={controls.error} role="alert">{camT('failed')}</p>}
              {!done && <p className={css.note}>{camT('how')}</p>}
            </div>

            {done && (
              <div className={css.done} role="status" ref={showDone} data-ca-done={done.how}>
                <p className={css.doneHead}><CheckCircle2 size={18} aria-hidden="true" className={css.ok} /> {camT(done.how)}</p>
                <p className={css.file}>{done.file.name} ({sizeText(done.file.size)}){done.how === 'saved' && <><br />{camT('savedText')}</>}</p>
                <div className={css.row}>
                  {done.how === 'saved' && (
                    <>
                      <a className={`${controls.btnOutline} ${controls.btnSm}`} href={whatsappLink('', message)} target="_blank" rel="noopener noreferrer" data-ca-whatsapp><MessageCircle size={16} aria-hidden="true" /> {camT('whatsapp')}</a>
                      <a className={`${controls.btnOutline} ${controls.btnSm}`} href={mailtoLink({ subject: camT('subject', { company: m?.companyName ?? '', month: name }), body: message })} data-ca-email><Mail size={16} aria-hidden="true" /> {camT('email')}</a>
                    </>
                  )}
                  {done.how !== 'saved' && (
                    <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => { downloadBlob(done.file.name, done.file); setDone({ ...done, how: 'saved' }); }} data-ca-download><Download size={16} aria-hidden="true" /> {camT('download')}</button>
                  )}
                </div>
              </div>
            )}

            {m && !empty && <Inside m={m} />}
          </div>
        </div>
        <div className={css.row} style={{ marginTop: '1rem' }}><CaNote>{camT('verify')}</CaNote></div>
      </div>

      {groups && m && (
        <Suspense fallback={null}>
          <PreflightDialog form={null} groups={groups} onClose={() => setGroups(null)}
            onReview={() => { setPeriodRange(m.period); navigate('/gst-reports?tab=guards'); }} />
        </Suspense>
      )}
    </section>
  );
}

function Check({ check, m, onSee }: { check: CaCheck; m: CaMonth; onSee: (g: readonly PreflightGroup[]) => void }) {
  const Icon = ICON[check.state];
  const look = check.state === 'look';
  const link = (to: string, icon: ReactNode, text: string) => <Link to={to} className={`${controls.btnOutline} ${controls.btnSm}`} data-ca-fix={check.id} aria-label={`${text}: ${camT(check.id)}`}>{icon} {text}</Link>;
  const findings = (groups: readonly PreflightGroup[]) => {
    const items = groups.flatMap((g) => g.items);
    if (items.length === 1 && items[0].link) return link(items[0].link, <PencilLine size={14} aria-hidden="true" />, camT('fix'));
    return <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => onSee(groups)} data-ca-fix={check.id} aria-label={`${camT('see')}: ${camT(check.id)}`}><ListChecks size={14} aria-hidden="true" /> {camT('see')}</button>;
  };
  let detail = '';
  let action: ReactNode = null;
  switch (check.id) {
    case 'sales':
      detail = [m.sales.count ? camT('salesText', { n: m.sales.count, amount: formatMoney(m.sales.total) }) : '', m.foreign ? camT('foreign', { n: m.foreign }) : ''].filter(Boolean).join(' · ') || camT('noneMonth');
      break;
    case 'purchases':
      detail = look ? camT('noPurchases') : camT('purchasesText', { n: m.purchases.count, amount: formatMoney(m.purchases.total) });
      if (look && can('books.edit')) action = link('/expenses?new=bill', <Plus size={14} aria-hidden="true" />, camT('add'));
      break;
    case 'notes':
      detail = check.state === 'ok' ? camT('notesText', { n: m.creditNotes.count, m: m.supplierNotes.rows.length }) : camT('noneMonth');
      break;
    case 'drafts':
      detail = look ? camT('draftsText', { n: check.count }) : camT('noneLeft');
      if (look) action = link(m.drafts.id ? `/invoice/${encodeURIComponent(m.drafts.id)}` : '/transactions?filter=draft', <FileText size={14} aria-hidden="true" />, camT('open'));
      break;
    case 'hsn':
      detail = look ? camT('hsnText', { n: check.count }) : camT('allGood');
      if (look) action = findings(m.hsn);
      break;
    case 'suppliers':
      detail = look ? camT('suppliersText', { n: check.count }) : camT('allGood');
      if (look) action = findings(m.suppliers);
      break;
    case 'gst':
      detail = m.gstMode === 'composition' ? camT('composition') : m.gstMode === 'none' ? camT('noGstin') : look ? camT('gstText', { n: check.count }) : camT('allGood');
      if (look) action = findings(m.gstPoints);
      else if (m.gstMode === 'composition') action = link('/gst-reports?tab=composition', <FileText size={14} aria-hidden="true" />, camT('open'));
      break;
    case 'bank': {
      const names = m.bank.missing.join(', ');
      detail = !m.bank.total ? camT('bankNone') : [m.bank.open ? camT('bankOpen', { open: m.bank.open, n: m.bank.total }) : camT('bankOk', { n: m.bank.total }), names ? camT('bankMissing', { names }) : ''].filter(Boolean).join(' · ');
      if (look && can('books.edit')) action = m.bank.open ? link('/reconcile', <Link2 size={14} aria-hidden="true" />, camT('match')) : link('/reconcile?tab=import', <Upload size={14} aria-hidden="true" />, camT('import'));
      break;
    }
  }
  return (
    <li className={css.check} data-ca-check={check.id} data-state={check.state}>
      <Icon size={18} aria-hidden="true" className={css[check.state]} />
      <span><span className={css.name}>{camT(check.id)}</span><span className={css.detail}>{detail}</span></span>
      {action}
    </li>
  );
}

/** What the ZIP holds this month: only the folders that will be there. */
function Inside({ m }: { m: CaMonth }) {
  const rows: [string, string][] = [];
  if (m.sales.count || m.foreign || m.creditNotes.count) rows.push(['Sales', camT('inSales')]);
  if (m.purchases.count || m.supplierNotes.rows.length) rows.push(['Purchases', camT('inPurchases')]);
  if (m.gstMode !== 'composition') rows.push(['GST', camT(m.gstMode === 'papers' ? 'inGst' : 'inGstRate')]);
  rows.push(['Accounts', camT('inAccounts')]);
  if (m.bank.total) rows.push(['Bank', camT('inBank')]);
  rows.push(['Tally', camT('inTally')]);
  return (
    <div data-ca-inside>
      <h3 className={css.insideHead}>{camT('inside')}</h3>
      <dl className={css.inside}>
        {rows.map(([folder, text]) => <div key={folder} style={{ display: 'contents' }}><dt><Folder size={14} aria-hidden="true" /> {folder}</dt><dd>{text}</dd></div>)}
        <dt><FileText size={14} aria-hidden="true" /> README</dt><dd>{camT('inReadme')}</dd>
      </dl>
      <p className={css.note} style={{ marginTop: '0.625rem' }}>{camT('notInside')}</p>
    </div>
  );
}
