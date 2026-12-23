import { DENOMINATIONS, type DenominationCounts } from '../../../lib/denominations';
import { bnkT } from '../../../i18n/areas/banking';
import controls from '../../../styles/controls.module.css';
import styles from './bankdocs.module.css';

/** Notes and coins, one count per value (pay-in slip, cash tally, "Close my day"). */
export function DenominationGrid({ counts, onChange }: { counts: DenominationCounts; onChange: (c: DenominationCounts) => void }) {
  return (
    <div className={styles.denoms}>
      {DENOMINATIONS.map((d) => (
        <label key={d} className={styles.denom}>
          <span className={styles.denomLabel}>₹{d} ×</span>
          <input className={`${controls.input} ${controls.inputNumeric}`} inputMode="numeric" aria-label={`₹${d} ${bnkT('count')}`} value={counts[String(d)] ? String(counts[String(d)]) : ''}
            onChange={(e) => onChange({ ...counts, [String(d)]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
        </label>
      ))}
    </div>
  );
}
