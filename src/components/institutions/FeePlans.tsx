/** Fees → Plans: what each plan charges, when the next part is due and how many are on it; copy one for next year. */
import { useState } from 'react';
import { Copy, Ellipsis, Plus, Trash2 } from 'lucide-react';
import type { FeePlan } from '../../types/institutions-r5';
import { deletePlan, loadPlans, savePlan } from '../../lib/institutions/fee-plans';
import { loadFeeRuns } from '../../lib/institutions/fee-billing';
import { monthsOn, nextYearLabel, stillHere } from '../../lib/institutions/fee-desk';
import { formatCurrency, formatDate } from '../../lib/utils';
import { iT } from '../../i18n/areas/packs-institutions-r5';
import { fT } from '../../i18n/areas/fees-desk';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { useAsk } from '../ui/ConfirmDialog';
import { Menu } from '../ui/Menu';
import type { FeeProps } from './fee-ui';
import { attempt, today } from './ui';

export function FeePlans({ plans, clients, notify, refresh, edit }: FeeProps & { edit: (p: FeePlan | null) => void }) {
  const { ask, askNode } = useAsk();
  const [used] = useState(() => new Set(loadFeeRuns().filter((r) => !r.undone).map((r) => r.plan_id)));
  const copy = (p: FeePlan) => attempt(notify, () => {
    const { id: _id, created_at: _c, updated_at: _u, ...rest } = p;
    void _id; void _c; void _u;
    const year = nextYearLabel(p.year_label);
    const made = savePlan({ ...rest, year_label: year, name: year === p.year_label ? `${p.name} (2)` : p.name, instalments: p.instalments.map((i) => ({ ...i, due_date: monthsOn(i.due_date, 12) })) });
    refresh();
    edit(loadPlans().find((x) => x.id === made.id)!);
  });
  const del = async (p: FeePlan) => {
    if (await ask({ title: fT('del'), message: fT('delQ', { plan: p.name }), confirmLabel: fT('del'), destructive: true })) attempt(notify, () => { deletePlan(p.id); refresh(); });
  };
  return (
    <>
      <div className={css.tools}><span className={css.gap} /><button type="button" className={controls.btnPrimary} onClick={() => edit(null)} data-fee-plan-new><Plus size={16} aria-hidden="true" /> {fT('newPlan')}</button></div>
      <ul className={css.sheet} data-fee-plans>
        {plans.map((p) => {
          const next = p.instalments.map((i) => i.due_date).filter((d) => d >= today()).sort()[0];
          const n = clients.filter((c) => stillHere(c, p.id)).length;
          return (
            <li key={p.id} className={css.row} data-fee-plan={p.name}>
              <button type="button" className={css.open} onClick={() => edit(p)}>
                <span className={css.who}>
                  <strong>{p.name}{p.year_label ? ` · ${p.year_label}` : ''}</strong>
                  <span>{[fT('nOn', { n }), p.instalments.length > 1 ? fT('nInst', { n: p.instalments.length }) : fT('oneInst'), next ? fT('next', { d: formatDate(next) }) : ''].filter(Boolean).join(' · ')}</span>
                  <span>{p.heads.map((h) => h.name).join(', ')}</span>
                </span>
                <span className={css.meta}><strong>{formatCurrency(p.heads.reduce((s, h) => s + h.amount, 0))}</strong><span>{fT('perStudent')}</span></span>
              </button>
              <Menu label={p.name} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${fT('more')}: ${p.name} ${p.year_label}`} triggerClassName="btn ghost sm icon" items={[
                { label: fT('nextYear'), icon: <Copy size={16} />, onSelect: () => copy(p) },
                { label: fT('del'), icon: <Trash2 size={16} />, destructive: true, disabled: used.has(p.id), title: used.has(p.id) ? iT('err.inUse') : undefined, onSelect: () => void del(p) },
              ]} />
            </li>
          );
        })}
      </ul>
      {askNode}
    </>
  );
}
