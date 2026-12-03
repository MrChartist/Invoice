import type { InvoiceRecord } from '../../../types/invoice';
import { formatMoney } from '../../../lib/utils';
import styles from './manpower-paper.module.css';

/** The notification each split row was read from (by `rule_from`); printed with the sentence. */
const CITE: Record<string, string> = {
  '2019-01-01': 'N 24/2018-CT(R)',
  '2021-10-01': 'N 8/2021-CT(R)',
  '2025-09-22': 'N 9/2025-CT(R) Sch I S. No. 437 read with N 11/2017-CT(R) S. No. 38',
};

/**
 * R22-A4 the 70:30 sentence under a solar contract: "Solar power generating system, 3.240 kWp: contract value …; deemed
 * goods 70 % … at 5 %; deemed installation 30 % … at 18 % (notification; verify with your CA)". From the document's
 * `so.split` snapshot only (an old bill prints its own split after a rule change); printed whenever the snapshot is there,
 * pack on or off. Lazy inside TemplateEngine; the R17 particulars box styles (template variables only). Loads no Round 22 code.
 */
export default function SolarSplit({ invoice }: { invoice: InvoiceRecord }) {
  const s = invoice.so?.split;
  if (!s) return null;
  const goods = Math.round(s.gross * s.goods_pct) / 100;
  const kw = s.kwp ? `, ${s.kwp.toFixed(3)} kWp` : '';
  const cite = CITE[s.rule_from];
  return (
    <section className={styles.block} aria-label="Solar contract" data-solar-split>
      <p className={styles.decl}>
        {`Solar power generating system${kw}: contract value ${formatMoney(s.gross)}; deemed goods ${s.goods_pct} % ${formatMoney(goods)} at ${s.goods_rate} %; deemed installation ${100 - s.goods_pct} % ${formatMoney(Math.round((s.gross - goods) * 100) / 100)} at ${s.svc_rate} % (${cite ? `${cite}; ` : ''}verify with your CA).`}
      </p>
    </section>
  );
}
