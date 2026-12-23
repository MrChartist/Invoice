/**
 * R18-A3 tariff view: the society's State, cycle, bill day and due days; the charge heads (name, kind, basis, rate, on;
 * the SAC follows the kind); "Apply State defaults" (bases / rates from the State's data rows — a bill not in force
 * applies only after "In force for us"); the State hints (never blocks); and the bill preview of the current period for
 * the first 50 units with totals for all (member charges, statutory dues outside GST, total). B adds the ₹7,500 column.
 */
import { useMemo, useState, type CSSProperties } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useT } from '../../i18n';
import { hsList, hsT } from '../../i18n/areas/society-r18a';
import { INDIAN_STATES } from '../../lib/india-states';
import { localDb } from '../../lib/localDb';
import { generateId } from '../../lib/storage';
import { formatCurrency, todayInput } from '../../lib/utils';
import { applyStateDefaults, BASES, chargeTotals, CYCLES, HEAD_KINDS, newHead, pendingStateRule, periodOf, periodRange, sacFor, stateRule, tariffHints, unitCharges } from '../../lib/society/hs-tariff';
import { hsRegime } from '../../lib/society/hs-regime';
import { hsbT } from '../../i18n/areas/society-r18b';
import RegimeChip from './parts/RegimeChip';
import { loadUnits } from '../../lib/society/hs-units-save';
import { sortUnits } from '../../lib/society/hs-units';
import { readSocietySettings, saveSocietySettings, societyDefaultsFor } from '../../lib/society/hs-settings';
import type { HsBasis, HsCycle, HsHead, HsHeadKind, SocietySettings } from '../../types/society-r18';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { FormSheet } from '../ui/FormSheet';
import { useAsk } from '../ui/ConfirmDialog';
import { Field as F, type HsViewProps } from './hs-ui';
import { numIn, periodName } from './hs-form';
import { SelectField } from '../ui/SelectField';

const PREVIEW = 50;

export default function HeadsView({ notify }: HsViewProps) {
  useT();
  const today = todayInput();
  const [s, setS] = useState<SocietySettings>(() => { const p = localDb.settings.activeProfile(); return societyDefaultsFor(p?.companyGstin?.slice(0, 2) || p?.stateCode, readSocietySettings()); });
  const units = useMemo(() => sortUnits(loadUnits().filter((u) => u.status === 'active')), []);
  const heads = s.heads!;
  const [dirty, setDirty] = useState(false);
  const [edit, setEdit] = useState<HsHead | null>(null);
  const { ask, askNode } = useAsk();
  const set = (p: Partial<SocietySettings>) => { setS((x) => ({ ...x, ...p })); setDirty(true); };
  const rule = stateRule(s.state, today, s.confirmed);
  const stName = INDIAN_STATES.find((x) => x.code === s.state)?.name ?? '';
  const period = periodOf(today, s.cycle);
  const reg = { date: today, months: periodRange(period)?.months ?? 1, registered: !!localDb.settings.activeProfile()?.companyGstin?.trim(), kind: localDb.settings.get().society_kind, valuation: s.gst?.valuation }; // R18-B: the ₹7,500 test column
  const rows = units.map((u) => { const c = unitCharges(u, heads, period, { areaUnit: s.area_unit }); return { u, t: chargeTotals(c), r: hsRegime({ ...reg, rows: c.filter((x) => x.kind !== 'outsider') }).regime }; });
  const all = rows.reduce((a, r) => ({ member: a.member + r.t.member, statutory: a.statutory + r.t.statutory, total: a.total + r.t.total }), { member: 0, statutory: 0, total: 0 });
  const store = (next: SocietySettings) => {
    try {
      setS(saveSocietySettings(next)); setDirty(false);
      notify(hsT('saved'));
      return true;
    } catch (e) { notify((e as Error).message, 'error'); return false; }
  };
  const remove = async () => {
    if (!edit || !(await ask({ title: hsT('del'), message: hsT('delHead', { h: edit.name }), confirmLabel: hsT('del'), destructive: true }))) return;
    if (store({ ...s, heads: heads.filter((h) => h.id !== edit.id) })) setEdit(null);
  };
  const put = () => { if (edit && store({ ...s, heads: heads.some((h) => h.id === edit.id) ? heads.map((h) => (h.id === edit.id ? edit : h)) : [...heads, edit] })) setEdit(null); };
  const money = (n: number, k: string) => <td data-label={hsT(k as 'total')}>{formatCurrency(n)}</td>;
  const rules = (
    <section key="rules" className={css.panel}><h2>{hsT('rules')}</h2>
      <div className={desk.form}>
        <F label={hsT('state')}>
          <SelectField className={controls.select} value={s.state ?? ''} onChange={(e) => set({ state: e.target.value || undefined })}>
            <option value="">-</option>
            {INDIAN_STATES.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
          </SelectField>
        </F>
        <F label={hsT('cycle')}>
          <SelectField className={controls.select} value={s.cycle ?? 'monthly'} onChange={(e) => set({ cycle: e.target.value as HsCycle })}>
            {CYCLES.map((c) => <option key={c} value={c}>{hsList('cycles', CYCLES, c)}</option>)}
          </SelectField>
        </F>
        <F label={hsbT('test')}>
          <SelectField className={controls.select} value={s.gst?.valuation ?? 'whole'} onChange={(e) => set({ gst: { ...s.gst, valuation: e.target.value as 'whole' | 'excess' } })} data-hs-valuation>
            {(['whole', 'excess'] as const).map((v, k) => <option key={v} value={v}>{hsbT('regimes').split(',')[3 + k]}</option>)}
          </SelectField>
        </F>
        <F label={hsT('dueDays')}><input type="number" min={0} max={120} className={controls.input} value={s.due_days ?? 15} onChange={(e) => set({ due_days: numIn(e.target.value) })} /></F>
        <label className={controls.check}><input type="checkbox" checked={s.explain !== false} onChange={(e) => set({ explain: e.target.checked })} data-hs-explain /> {hsT('explain')}</label>
      </div>
    </section>
  );
  const list = (
    <section key="list" className={css.group}>
      <div className={css.tools}><h2>{hsT('charges')}</h2><span className={css.gap} />
        <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => set({ heads: applyStateDefaults(heads, rule, today, generateId) })} data-hs-apply-defaults>{hsT('applyDefaults')}</button>
        <button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => setEdit(newHead('other', '', rule, today, generateId()))} data-hs-add-head><Plus size={16} aria-hidden="true" /> {hsT('addHead')}</button>
      </div>
      {tariffHints(heads, rule, !!pendingStateRule(s.state, today, s.confirmed)).map((h) => (
        <p key={h.code + h.value} className={css.next} data-hs-hint={h.code}><span className={css.alert}>
          {hsT(h.code, { h: h.head ?? '', v: h.value ?? '', m: h.limit ?? '', s: stName, ca: h.ca })}</span>
          {h.code === 'proposed' && <label className={controls.check}> <input type="checkbox" onChange={(e) => e.target.checked && set({ confirmed: [...(s.confirmed ?? []), s.state!] })} data-hs-confirm /> {hsT('confirm')}</label>}
        </p>
      ))}
      {heads.length === 0 ? <p className={css.none}>{hsT('noHeads')}</p> : (
        <ul className={css.sheet}>
          {heads.map((h) => (
            <li key={h.id} className={css.row} data-hs-head={h.kind}>
              <span className={css.who}><strong>{h.name || hsList('kinds', HEAD_KINDS, h.kind)}</strong><span>{hsList('bases', BASES, h.basis)}{h.active === false ? ` · ${hsT('off')}` : ''}</span></span>
              {h.basis === 'typed' ? <span className={css.meta}>{hsT('perFlat')}</span> : <span style={{ flex: 'none', width: '6rem', '--field-w': '100%' } as CSSProperties}><input type="number" min={0} step="any" className={controls.input} aria-label={`${hsT('rate')}: ${h.name}`} value={h.rate} onChange={(e) => set({ heads: heads.map((x) => (x.id === h.id ? { ...x, rate: numIn(e.target.value) ?? 0 } : x)) })} data-hs-head-rate /></span>}
              <button type="button" className="btn ghost sm icon" aria-label={`${hsT('edit')}: ${h.name}`} title={hsT('edit')} onClick={() => setEdit(h)}><Pencil size={18} aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
  return (
    <section className={css.desk} data-hs-heads>
      {heads.length ? [list, rules] : [rules, list]}
      <div className={css.tools}><span className={css.gap} />{dirty && <span className={css.sub}>{hsT('unsaved')}</span>}<button type="button" className={controls.btnPrimary} disabled={!dirty} onClick={() => store(s)} data-hs-save-tariff>{hsT('save')}</button></div>
      {rows.length > 0 && heads.length > 0 && (
        <section className={css.group} data-hs-preview={period}><h2>{hsT('preview')}: {periodName(period)}</h2>
          <div className={own.card}><table className={own.tbl}>
            <thead><tr><th>{hsT('unit')}</th><th>{hsT('memberCharges')}</th><th>{hsT('statutory')}</th><th>{hsT('total')}</th><th>{hsbT('test')}</th></tr></thead>
            <tbody>
              {rows.slice(0, PREVIEW).map(({ u, t, r }) => <tr key={u.id} data-hs-preview-unit={u.code} data-hs-preview-total={t.total}><td>{u.code}</td>{money(t.member, 'memberCharges')}{money(t.statutory, 'statutory')}{money(t.total, 'total')}<td data-label="GST"><RegimeChip regime={r} /></td></tr>)}
              <tr><td>{hsT('total')} ({rows.length})</td>{money(all.member, 'memberCharges')}{money(all.statutory, 'statutory')}{money(all.total, 'total')}<td /></tr>
            </tbody>
          </table></div>
          {rows.length > PREVIEW && <p className={css.sub}>{hsT('first', { n: PREVIEW, t: rows.length })}</p>}
        </section>
      )}
      {edit && (
        <FormSheet title={edit.name || hsT('addHead')} onClose={() => setEdit(null)} disabled={!edit.name.trim()} label={hsT('save')} hook="data-hs-save-head" save={put}>
          <div className={desk.form}>
            <F label={hsT('head')}><input className={controls.input} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></F>
            <F label={hsT('kind')}><SelectField className={controls.select} value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as HsHeadKind, sac: sacFor(e.target.value as HsHeadKind, today) })}>{HEAD_KINDS.map((k) => <option key={k} value={k}>{hsList('kinds', HEAD_KINDS, k)}</option>)}</SelectField></F>
            <F label={hsT('basis')}><SelectField className={controls.select} value={edit.basis} onChange={(e) => setEdit({ ...edit, basis: e.target.value as HsBasis })}>{BASES.map((b) => <option key={b} value={b}>{hsList('bases', BASES, b)}</option>)}</SelectField></F>
            {edit.basis !== 'typed' && <F label={hsT('rate')}><input type="number" min={0} step="any" className={controls.input} value={edit.rate} onChange={(e) => setEdit({ ...edit, rate: numIn(e.target.value) ?? 0 })} /></F>}
          </div>
          <label className={controls.check}><input type="checkbox" checked={edit.active !== false} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> {hsT('active')}</label>
          {heads.some((h) => h.id === edit.id) && <button type="button" className={controls.btnDanger} style={{ justifySelf: 'start' }} onClick={() => void remove()}>{hsT('del')}</button>}
        </FormSheet>
      )}
      {askNode}
    </section>
  );
}
