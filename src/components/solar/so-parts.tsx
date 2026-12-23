/** Solar desk: the 70:30 lines of a price with their GST. */
import { dT } from '../../i18n/areas/solar-desk';
import { rupees } from '../../lib/solar/so-fmt';
import type { SoSplit } from '../../lib/solar/so-split';
import { withGst } from './so-desk-ui';

export const SplitRows = ({ sp }: { sp: SoSplit }) => (
  <>
    <div><dt>{dT('goodsLine', { p: sp.goods_pct })}</dt><dd>{dT('plusGst', { a: rupees(sp.goods.value), r: sp.goods.rate })}</dd></div>
    <div><dt>{dT('svcLine', { p: 100 - sp.goods_pct })}</dt><dd>{dT('plusGst', { a: rupees(sp.service.value), r: sp.service.rate })}</dd></div>
    <div><dt>{dT('price')}</dt><dd><strong>{rupees(withGst(sp))}</strong></dd></div>
  </>
);
