/**
 * R18-D1 funds view (`&view=funds`): "Map funds" (the three fund cost centres and reserve ledgers), the transfer mode
 * (each period / at the year end), "Transfer for <period>" (one journal of the contributions billed and not moved yet),
 * the FY's funds — opening, billed, transferred, spent, closing — the State minimum hints, and the link to Books → Funds
 * (the R5-C4 fund statements). Working papers — verify with your CA.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PiggyBank } from 'lucide-react';
import { useT } from '../../i18n';
import { hsdT } from '../../i18n/areas/society-r18d';
import { formatCurrency, todayInput } from '../../lib/utils';
import { fyStartYearOf } from '../../lib/books';
import { fundsView, mapFunds, postFundTransfer } from '../../lib/society/hs-books-io';
import { FUND_NAMES } from '../../lib/society/hs-funds';
import { periodOf } from '../../lib/society/hs-tariff';
import { readSocietySettings, saveSocietySettings } from '../../lib/society/hs-settings';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { PeriodPick, type HsViewProps } from './hs-ui';
import { periodName } from './hs-form';
import { EmptyState } from '../ui/EmptyState';
import { SelectField } from '../ui/SelectField';
import { Toggle } from '../ui/Toggle';

export default function FundsView({ notify }: HsViewProps) {
  useT();
  const [tick, setTick] = useState(0);
  const s = useMemo(() => { void tick; return readSocietySettings(); }, [tick]);
  const [fy, setFy] = useState(() => fyStartYearOf(todayInput()));
  const yearEnd = s.fund_transfer === 'year_end';
  const [p, setP] = useState(() => periodOf(todayInput(), s.cycle));
  const v = useMemo(() => { void tick; return fundsView(fy); }, [fy, tick]);
  const act = (fn: () => string) => { try { notify(fn()); setTick((t) => t + 1); } catch (e) { notify((e as Error).message, 'error'); } };
  const per = yearEnd ? `FY${fy}` : p;
  const years = Array.from({ length: 6 }, (_, k) => fyStartYearOf(todayInput()) - k);
  const cols = [['opening', 'opening'], ['billed', 'billed'], ['transferred', 'moved'], ['spent', 'spent']] as const;
  return (
    <section className={css.desk} data-hs-funds>
      {!s.funds ? <EmptyState icon={PiggyBank} title={hsdT('mapTitle')} text={hsdT('mapText')} action={<button type="button" className={controls.btnPrimary} data-hs-map onClick={() => act(() => { mapFunds(); return hsdT('mapped'); })}>{hsdT('map')}</button>} /> : (
        <section className={css.panel}>
          <h2>{hsdT('moveTitle')}</h2>
          <p className={css.sub}>{hsdT('moveText')}</p>
          <Toggle label={hsdT('yearEnd')} checked={yearEnd} onChange={(on) => act(() => { saveSocietySettings({ fund_transfer: on ? 'year_end' : 'period' }); return hsdT('saved'); })} />
          {!yearEnd && <div className={desk.form}><PeriodPick value={p} cycle={s.cycle} onChange={setP} hook="data-hs-fund-period" /></div>}
          <button type="button" className={controls.btnPrimary} data-hs-transfer onClick={() => act(() => (postFundTransfer(per) ? hsdT('posted') : hsdT('nothing')))}>{hsdT('transfer', { p: yearEnd ? `FY ${fy}-${String(fy + 1).slice(2)}` : periodName(p) })}</button>
        </section>
      )}
      <div className={css.tools}>
        <span style={{ flex: '0 1 10rem' }}><SelectField className={controls.select} aria-label={hsdT('fy')} value={fy} onChange={(e) => setFy(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>FY {y}-{String(y + 1).slice(2)}</option>)}</SelectField></span>
        <span className={css.gap} />
        <Link className={controls.btnOutline} to="/books?tab=funds">{hsdT('statement')}</Link>
      </div>
      {v.low.map((l) => <p key={l.fund} className={css.next} data-hs-fund-low={l.fund}><span className={css.alert}>{hsdT('fundLow', { f: FUND_NAMES[l.fund], b: formatCurrency(l.billed), m: formatCurrency(l.min) })}</span></p>)}
      {v.rows.length > 0 && (
        <ul className={own.tiles}>
          {v.rows.map((r) => (
            <li key={r.key} className={own.tile} data-hs-fund={r.key} data-hs-moved={r.transferred}>
              <h3>{r.name}</h3>
              <span className={own.big}>{formatCurrency(r.closing)}</span>
              <dl className={own.sum}>{cols.map(([k, l]) => <div key={k}><dt>{hsdT(l)}</dt><dd>{formatCurrency(r[k])}</dd></div>)}</dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
