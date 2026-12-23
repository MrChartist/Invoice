/** R5-C1 fee plan editor, in a sheet: who it is for (sets the tax class), the fees, how many parts and when, late fee. */
import { useState } from 'react';
import { Plus, SlidersHorizontal, X } from 'lucide-react';
import type { FeeHead, FeePlan, FeePreset } from '../../types/institutions-r5';
import { FEE_PRESETS, equalShares, presetHead, savePlan, validatePlan } from '../../lib/institutions/fee-plans';
import { instalmentAmounts, monthsOn } from '../../lib/institutions/fee-desk';
import { localDb } from '../../lib/localDb';
import { formatCurrency } from '../../lib/utils';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { DateField } from '../ui/DateField';
import { FormSheet } from '../ui/FormSheet';
import { SelectField } from '../ui/SelectField';
import { Field as F } from './fee-ui';
import { attempt, num, opts, today, type Notify } from './ui';

type Draft = Omit<FeePlan, 'id'> & { id?: string };
const PRESETS = Object.keys(FEE_PRESETS) as FeePreset[];
const PARTS = [1, 2, 3, 4, 12];
const yearNow = () => { const [y, m] = today().split('-').map(Number); const a = m >= 4 ? y : y - 1; return `${a}-${String((a + 1) % 100).padStart(2, '0')}`; };

export function FeePlanForm({ plan, notify, onSaved, onClose }: { plan?: FeePlan; notify: Notify; onSaved: (id: string) => void; onClose: () => void }) {
  const coaching = localDb.settings.get().service_kind === 'coaching';
  const [p, setP] = useState<Draft>(() => plan ?? { name: '', year_label: yearNow(), heads: [presetHead(coaching ? 'coaching' : 'education', '', 0)], instalments: [{ label: '1', due_date: today(), share: 100 }], preset: coaching ? 'coaching' : 'education' });
  const [more, setMore] = useState(-1);
  const set = (x: Partial<Draft>) => setP({ ...p, ...x });
  const head = (i: number, x: Partial<FeeHead>) => set({ heads: p.heads.map((h, k) => (k === i ? { ...h, ...x } : h)) });
  const inst = (i: number, x: Partial<FeePlan['instalments'][number]>) => set({ instalments: p.instalments.map((h, k) => (k === i ? { ...h, ...x } : h)) });
  const parts = (n: number) => {
    const first = p.instalments[0]?.due_date || today();
    set({ instalments: equalShares(n).map((share, i) => ({ label: p.instalments[i]?.label || `${i + 1}`, due_date: p.instalments[i]?.due_date || monthsOn(first, i * (12 / n)), share })) });
  };
  const fine = p.fine, bad = validatePlan(p)[0], preset = p.preset ?? 'education';
  const amounts = instalmentAmounts(p);
  const equal = p.instalments.every((x, i) => x.share === equalShares(p.instalments.length)[i]);
  const amount = (v: number | undefined, on: (n: number) => void, d?: string, label?: string) => <input type="number" min={0} step="any" className={controls.input} aria-label={label} value={v || ''} onChange={(e) => on(num(e.target.value))} {...(d ? { [d]: '' } : {})} />;
  return (
    <FormSheet title={plan ? plan.name : fT('newPlan')} onClose={onClose} label={iT('save')} hook="data-fee-plan-save" disabled={!!bad} save={() => attempt(notify, () => {
      const saved = savePlan(p);
      onSaved(saved.id);
      // SV-C: warn when an edit raises the per-student total while students are enrolled (lazy, after the save).
      if (plan) void import('../../lib/services/sv-classes').then(({ feeIncreaseWarning }) => {
        const n = feeIncreaseWarning(plan, saved, localDb.clients.getAll());
        if (n > 0) notify(iT('feeIncrease', { n }), 'info');
      });
    }, iT('saved'))}>
      <div className={desk.stack} data-fee-plan-form>
        <div className={desk.form}>
          <F label={iT('planName')}><input className={controls.input} value={p.name} onChange={(e) => set({ name: e.target.value })} data-fee-plan-name /></F>
          <F label={iT('yearLabel')}><input className={controls.input} value={p.year_label} placeholder="2026-27" onChange={(e) => set({ year_label: e.target.value })} /></F>
        </div>
        <div className={css.group}>
          <div className={own.chips} role="group" aria-label={fT('kind')}>{PRESETS.map((k) => <button key={k} type="button" className="chip" aria-pressed={preset === k} onClick={() => {
            const f = FEE_PRESETS[k];
            set({ preset: k, heads: p.heads.map((h) => ({ ...h, tax: f.tax, sac: f.sac, gst_rate: f.gst_rate })) });
          }}>{fT(`kind.${k}`)}</button>)}</div>
          <p className={css.sub}>{fT(`kindTax.${preset}`)} {fT('verify')}</p>
        </div>
        <section className={css.group}><h2>{fT('fees')}</h2>
          <ul className={css.linesList}>
            {p.heads.map((h, i) => (
              <li key={i} style={{ flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 8rem', minWidth: 0 }}><input className={controls.input} value={h.name} placeholder={fT('feeName', { n: i + 1 })} aria-label={fT('feeName', { n: i + 1 })} onChange={(e) => head(i, { name: e.target.value })} data-fee-head-name /></span>
                <span style={{ flex: '0 1 7rem' }}>{amount(h.amount, (n) => head(i, { amount: n }), 'data-fee-head-amount', `${iT('amount')} ${i + 1}`)}</span>
                <button type="button" className="btn ghost sm icon" aria-expanded={more === i} aria-label={`${fT('options')}: ${h.name || i + 1}`} title={fT('options')} onClick={() => setMore(more === i ? -1 : i)}><SlidersHorizontal size={18} aria-hidden="true" /></button>
                {p.heads.length > 1 && <button type="button" className="btn ghost sm icon" aria-label={`${iT('remove')}: ${h.name || i + 1}`} title={iT('remove')} onClick={() => { setMore(-1); set({ heads: p.heads.filter((_x, k) => k !== i) }); }}><X size={18} aria-hidden="true" /></button>}
                {more === i && (
                  <div className={desk.form} style={{ flex: '1 1 100%' }}>
                    <F label={iT('frequency')}><SelectField className={controls.select} value={h.frequency} onChange={(e) => head(i, { frequency: e.target.value as FeeHead['frequency'] })}><option value="per_instalment">{fT('everyInst')}</option><option value="once">{fT('once')}</option></SelectField></F>
                    <F label={iT('tax')}><SelectField className={controls.select} value={h.tax} onChange={(e) => head(i, { tax: e.target.value as FeeHead['tax'] })}>{opts(['exempt', 'nil', 'taxable'] as const, 'tax.').map(([k, x]) => <option key={k} value={k}>{x}</option>)}</SelectField></F>
                    {h.tax === 'taxable' && <F label="GST %">{amount(h.gst_rate, (n) => head(i, { gst_rate: n }))}</F>}
                    <F label="SAC"><input className={controls.input} value={h.sac ?? ''} onChange={(e) => head(i, { sac: e.target.value })} /></F>
                    {(preset === 'clinic' || h.sessions) && <F label={iT('sessions')}>{amount(h.sessions, (n) => head(i, { sessions: n || undefined }))}</F>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} style={{ justifySelf: 'start' }} onClick={() => set({ heads: [...p.heads, presetHead(p.preset, '', 0)] })}><Plus size={16} aria-hidden="true" /> {fT('addFee')}</button>
          <p className={css.sub}>{fT('sum')}: <strong>{formatCurrency(p.heads.reduce((s, h) => s + h.amount, 0))}</strong></p>
        </section>
        <section className={css.group}><h2>{fT('paidIn')}</h2>
          <div className={own.chips} role="group" aria-label={fT('paidIn')}>{PARTS.map((n) => <button key={n} type="button" className="chip" aria-pressed={p.instalments.length === n && equal} onClick={() => parts(n)}>{n === 1 ? fT('oneInst') : fT('nTimes', { n })}</button>)}</div>
          <ul className={css.linesList}>
            {p.instalments.map((x, i) => (
              <li key={i} style={{ flexWrap: 'wrap' }}>
                <span style={{ flex: '1 1 6rem', minWidth: 0 }}><input className={controls.input} aria-label={fT('nameN', { n: i + 1 })} value={x.label} onChange={(e) => inst(i, { label: e.target.value })} /></span>
                <span style={{ flex: '1 1 9rem', minWidth: 0 }}><DateField className={controls.input} aria-label={fT('dueN', { n: i + 1 })} value={x.due_date} onChange={(e) => inst(i, { due_date: e.target.value })} data-fee-due /></span>
                {p.instalments.length > 1 && <span style={{ flex: '0 0 4.5rem' }}>{amount(x.share, (n) => inst(i, { share: n }), undefined, fT('shareN', { n: i + 1 }))}</span>}
                <strong style={{ flex: '0 0 6.5rem', textAlign: 'end' }}>{formatCurrency(amounts[i])}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className={css.group}><h2>{fT('lateFees')}</h2>
          <div className={own.chips} role="group" aria-label={fT('lateFees')}>{([['', 'noFine'], ['flat', 'flat'], ['per_day', 'perDay']] as const).map(([k, l]) => <button key={k} type="button" className="chip" aria-pressed={(fine?.kind ?? '') === k} onClick={() => set({ fine: k ? { amount: 0, grace_days: 0, ...fine, kind: k } : undefined })}>{fT(l)}</button>)}</div>
          {fine && (
            <>
              <div className={desk.form}>
                <F label={iT('amount')}>{amount(fine.amount, (n) => set({ fine: { ...fine, amount: n } }))}</F>
                <F label={fT('fineAfter')}>{amount(fine.grace_days, (n) => set({ fine: { ...fine, grace_days: n } }))}</F>
                {fine.kind === 'per_day' && <F label={fT('fineCap')}>{amount(fine.cap, (n) => set({ fine: { ...fine, cap: n || undefined } }))}</F>}
              </div>
              <p className={css.sub}>{fT('fineHint')}</p>
            </>
          )}
        </section>
        {bad && <p className={css.sub} role="status">{fT(`need.${bad}` as 'need.name')}</p>}
      </div>
    </FormSheet>
  );
}
