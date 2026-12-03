/**
 * R22-A1 solar picker (setup wizard card "Solar installer, EPC contractor or solar-pump vendor"; Settings → Features
 * "Solar profile"): four kinds plus, in Settings, "Custom"; "Rooftop and EPC" may add PM-KUSUM pumps. In the wizard
 * `card` adds the card itself; picking a kind there means business type `contractor` (the wizard applies
 * `applySolarKind` on finish).
 */
import { useT } from '../../i18n';
import { soPickT } from '../../i18n/areas/solar-r22a-pick';
import { SOLAR_KINDS, type SolarKindId } from '../../lib/shop-presets';
import controls from '../../styles/controls.module.css';

export type SoPick = { kind: SolarKindId | ''; pumps: boolean };

export function SolarKindPicker({ value, onPick, custom, card, gridClass, cardClass, disabled }: {
  value: SoPick;
  onPick: (v: SoPick) => void;
  custom?: boolean;
  /** Wizard: the card; the kinds show once it is picked. */
  card?: { on: boolean; pick: () => void };
  gridClass?: string;
  cardClass?: string;
  disabled?: boolean;
}) {
  useT();
  const cls = (on: boolean) => cardClass ?? (on ? controls.btnPrimary : controls.btnOutline);
  const btn = (on: boolean, label: string, click: () => void, k: string) => (
    <button key={k} type="button" role="radio" aria-checked={on} disabled={disabled} className={cls(on)} onClick={click} data-so-kind-card={k}><strong>{label}</strong></button>
  );
  if (card && !card.on) {
    return <button type="button" role="radio" aria-checked={false} className={cls(false)} onClick={card.pick} data-wizard-solar-card><strong>{soPickT('card')}</strong><span>{soPickT('cardHint')}</span></button>;
  }
  const kinds = [...SOLAR_KINDS.map((k) => btn(value.kind === k, soPickT(`kind.${k}`), () => onPick({ kind: k, pumps: k === 'multi' && value.pumps }), k)), ...(custom ? [btn(!value.kind, soPickT('custom'), () => onPick({ kind: '', pumps: false }), 'custom')] : [])];
  const pumps = value.kind === 'multi' && (
    <label key="pumps" className={controls.check} data-so-pumps>
      <input type="checkbox" checked={value.pumps} disabled={disabled} onChange={(e) => onPick({ kind: 'multi', pumps: e.target.checked })} /> {soPickT('pumps')}
    </label>
  );
  return card
    ? <>{kinds}{pumps}</>
    : <div className={gridClass} role="radiogroup" aria-label={soPickT('title')} style={gridClass ? undefined : { display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>{kinds}{pumps}</div>;
}
