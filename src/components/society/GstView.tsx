/**
 * R18-B3 GST view: FY-to-date turnover (exempt maintenance and non-member income in, pure-agent dues out) against the
 * registration threshold, the units above the ₹7,500 limit in the last run's period, the Circular 109 Q2
 * both conditions with the society's position, the registration hint (never a block), the period's exempt /
 * taxable turnover with the link to the Rule 42 / 43 split (GST reports → Common credit, which reads the same bills),
 * and the pending Madras HC note on the whole-amount rule (HS2). Working papers — verify with your CA.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useT } from '../../i18n';
import { hsbT } from '../../i18n/areas/society-r18b';
import { localDb } from '../../lib/localDb';
import { formatCurrency, todayInput } from '../../lib/utils';
import { recoveryValue } from '../../lib/trade/pure-agent';
import { periodOf, periodRange } from '../../lib/society/hs-tariff';
import { fyTurnover, position, regThreshold, unitsAbove } from '../../lib/society/hs-turnover';
import { loadRuns, societySettings } from '../../lib/society/hs-issue-io';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { periodName } from './hs-form';
import type { HsViewProps } from './hs-ui';

export default function GstView(_: HsViewProps) {
  useT();
  const [note, setNote] = useState('');
  useEffect(() => { void import('../../lib/pending-changes').then((m) => setNote(m.pendingFor('society', todayInput()).map(m.pendingLine).join(' ')), () => undefined); }, []);
  const d = useMemo(() => {
    const today = todayInput(), s = societySettings(), inv = localDb.invoices.getAll();
    const run = loadRuns().filter((r) => !r.undone && !r.levy).sort((a, b) => b.date.localeCompare(a.date))[0];
    const p = run?.period ?? periodOf(today, s.cycle), pr = periodRange(p)!;
    const y = Number(today.slice(0, 4)), rec = recoveryValue;
    const t = fyTurnover(inv, `${Number(today.slice(5, 7)) >= 4 ? y : y - 1}-04-01`, today, rec);
    const thr = regThreshold(s.state, today), above = unitsAbove(inv, p);
    return { t, thr, above, p, pt: fyTurnover(inv, pr.from, pr.to, rec), pos: position(t.total, thr, above.length), registered: !!localDb.settings.activeProfile()?.companyGstin?.trim() };
  }, []);
  const m = (n: number) => formatCurrency(n);
  const due = d.pos.big && d.pos.above;
  const check = (on: boolean, title: string, text: string) => (
    <li className={css.row}>{on ? <TriangleAlert size={18} color="var(--sys-orange-ink)" aria-hidden="true" /> : <CircleCheck size={18} color="var(--sys-green-ink)" aria-hidden="true" />}<span className={css.who}><strong>{title}</strong><span>{text}</span></span></li>
  );
  return (
    <section className={css.desk} data-hs-gst data-hs-turnover={d.t.total}>
      <section className={css.group} data-hs-position={`${d.pos.big}-${d.pos.above}`}>
        <h2>{hsbT(due ? 'gstDue' : 'gstNotDue')}</h2>
        <p className={css.sub}>{hsbT('both')}</p>
        <ul className={css.sheet}>
          {check(d.pos.big, hsbT(d.pos.big ? 'overThr' : 'underThr'), hsbT('ofThr', { t: m(d.t.total), l: m(d.thr) }))}
          {check(d.pos.above, hsbT('above', { p: periodName(d.p), n: d.above.length }), d.above.slice(0, 20).join(', ') || hsbT('noAbove'))}
        </ul>
      </section>
      {!d.registered && d.pos.hint && <p className={css.next} data-hs-reg-hint><span className={css.alert}>{hsbT('regHint')}</span></p>}
      <dl className={css.figures}>
        <div><dt>{hsbT('exempt')}: {hsbT('year')}</dt><dd>{m(d.t.exempt)}</dd></div>
        <div><dt>{hsbT('taxable')}: {hsbT('year')}</dt><dd>{m(d.t.taxable)}</dd></div>
        <div><dt>{hsbT('exempt')}: {periodName(d.p)}</dt><dd>{m(d.pt.exempt)}</dd></div>
        <div><dt>{hsbT('taxable')}: {periodName(d.p)}</dt><dd>{m(d.pt.taxable)}</dd></div>
      </dl>
      <div className={css.tools}><Link className={controls.btnOutline} to="/gst-reports?tab=common-credit">{hsbT('itc')}</Link></div>
      {note && <p className={controls.hint} role="note" data-pending="society">{note}</p>}
    </section>
  );
}
