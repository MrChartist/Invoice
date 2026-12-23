/** Solar desk: a row of choices, and the 70:30 lines of a price with their GST. */
import { dT } from '../../i18n/areas/solar-desk';
import { rupees } from '../../lib/solar/so-fmt';
import type { SoSplit } from '../../lib/solar/so-split';
import own from '../fuel/fuel.module.css';
import { withGst } from './so-desk-ui';

export const Chips = <T extends string>({ label, ids, name = (x) => x, value, on }: { label: string; ids: readonly T[]; name?: (id: T) => string; value: T | ''; on: (v: T) => void }) => (
  <div className={own.chips} role="group" aria-label={label}>{ids.map((x) => <button key={x} type="button" className="chip" aria-pressed={x === value} onClick={() => on(x)}>{name(x)}</button>)}</div>
);

export const SplitRows = ({ sp }: { sp: SoSplit }) => (
  <>
    <div><dt>{dT('goodsLine', { p: sp.goods_pct })}</dt><dd>{dT('plusGst', { a: rupees(sp.goods.value), r: sp.goods.rate })}</dd></div>
    <div><dt>{dT('svcLine', { p: 100 - sp.goods_pct })}</dt><dd>{dT('plusGst', { a: rupees(sp.service.value), r: sp.service.rate })}</dd></div>
    <div><dt>{dT('price')}</dt><dd><strong>{rupees(withGst(sp))}</strong></dd></div>
  </>
);
