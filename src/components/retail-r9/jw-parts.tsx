/** Round 9 jewellery: the small labelled fields the desk, the bill line and the counter share. */
import type { ReactNode } from 'react';
import { rteT } from '../../i18n/areas/retail-r9e';
import type { MakingBasis, Metal } from '../../types/retail-r9';
import { METALS, PURITIES, purityLabel } from '../../lib/retail/rt-jewel-rates';
import controls from '../../styles/controls.module.css';
import { NumberInput } from '../ui/NumberInput';
import { SelectField } from '../ui/SelectField';

export const F = ({ l, w, children }: { l: string; w?: number; children: ReactNode }) => <label className={controls.field} style={w ? { maxWidth: `var(--field-w, ${w}px)` } : undefined}><span className={controls.label}>{l}</span>{children}</label>;
export const N = ({ l, v, set, w = 110, d }: { l: string; v: number; set: (n: number) => void; w?: number; d?: string }) => <F l={l} w={w}><NumberInput className={controls.input} value={v} onChange={set} data-jw={d} /></F>;
export const PuritySelect = ({ metal, value, set }: { metal: Metal; value: string; set: (p: string) => void }) => (
  <F l={rteT('purity')} w={120}><SelectField className={controls.select} value={value} onChange={(e) => set(e.target.value)} data-jw="purity">{PURITIES[metal].map(([k]) => <option key={k} value={k}>{purityLabel(metal, k)}</option>)}</SelectField></F>
);
export const MetalSelect = ({ value, set }: { value: Metal; set: (m: Metal) => void }) => (
  <F l={rteT('metal')} w={110}><SelectField className={controls.select} value={value} onChange={(e) => set(e.target.value as Metal)}>{METALS.map((m) => <option key={m} value={m}>{rteT(`m.${m}`)}</option>)}</SelectField></F>
);
export const Making = ({ v, set }: { v: { basis: MakingBasis; value: number }; set: (m: { basis: MakingBasis; value: number }) => void }) => (
  <F l={rteT('making')} w={190}><span className={controls.row}>
    <NumberInput className={controls.input} value={v.value} onChange={(value) => set({ ...v, value })} data-jw="making" />
    <SelectField className={controls.select} value={v.basis} onChange={(e) => set({ ...v, basis: e.target.value as MakingBasis })}>{(['per_gram', 'percent', 'fixed'] as const).map((b) => <option key={b} value={b}>{rteT(`mk.${b}`)}</option>)}</SelectField>
  </span></F>
);
