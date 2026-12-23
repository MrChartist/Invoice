/**
 * R21-B4 daily sales register: the day's closed / posted shifts in the OMC layout (nozzle readings, products, collections,
 * credit sales, short / excess), printed A4 landscape in a script-free window (`escHtml`; a blocked pop-up saves the
 * file) (the CSV export was cut at the R21-B cap, PRD §11 cut 1). Working papers — verify with your CA (FU19).
 */
import { useState } from 'react';
import { ClipboardList, Printer } from 'lucide-react';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { fbT } from '../../i18n/areas/fuel-r21b';
import { localDayOf } from '../../lib/dates';
import { formatCurrency } from '../../lib/utils';
import { stockDb } from '../../lib/inventory';
import { escHtml } from '../../lib/html-esc';
import { downloadText } from '../../lib/download';
import { buildDsr, type Cell } from '../../lib/fuel/fu-dsr';
import { readShifts } from '../../lib/fuel/fu-dayclose';
import { fuData } from '../../lib/fuel/fu-issue-io';
import controls from '../../styles/controls.module.css';
import { DayStepper } from '../ui/DayStepper';
import { EmptyState } from '../ui/EmptyState';
import css from '../services-r10/desk.module.css';
import { Grid } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';

const num = (c: Cell) => (c === '' ? '' : fmtL(Number(c)));
const money = (c: Cell) => formatCurrency(Number(c) || 0);

export default function DsrView() {
  useT();
  const [day, setDay] = useState(localDayOf(new Date()));
  const items = stockDb.items();
  const r = buildDsr(day, readShifts(), { ...fuData(), names: (id) => items.find((i) => i.id === id)?.name ?? id });
  const mode = (m: Cell) => fbT(`m.${m}` as 'm.cash');
  const parts: [string, string[], Cell[][]][] = [
    [fuT('nozzle'), [fuT('shift'), fuT('nozzle'), fuT('product'), fbT('opening'), fbT('closing'), fuT('test'), fbT('sold'), fbT('rate'), fbT('value')], r.nozzles],
    [fbT('products'), [fuT('product'), fuT('litres'), fbT('rate'), fbT('value')], r.products],
    [fbT('collections'), ['', '₹'], r.modes.map(([m, v]) => [mode(m), v])],
    [fbT('people'), [fuT('shift'), fuT('attendant'), fbT('expected'), fbT('collected'), fbT('diff')], r.people],
  ];
  const head = `${fbT('title')}: ${day}`;
  const print = () => {
    const tbl = parts.map(([t, h, rows]) => `<h3>${escHtml(t)}</h3><table><tr>${h.map((x) => `<th>${escHtml(x)}</th>`).join('')}</tr>${rows.map((row) => `<tr>${row.map((c) => `<td>${escHtml(c)}</td>`).join('')}</tr>`).join('')}</table>`).join('');
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(head)}</title><style>@page{size:A4 landscape;margin:10mm}body{font:12px sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid gray;padding:3px 5px;text-align:left}</style></head><body><h2>${escHtml(head)}</h2>${tbl}<p>${escHtml(fbT('credit', { v: r.credit }))}</p><p>${escHtml(fuT('wp'))}</p></body></html>`;
    const w = window.open('', '_blank');
    if (!w) return downloadText(`dsr-${day}.html`, html, 'text/html');
    w.document.write(html);
    w.document.close();
    w.print();
  };
  const sum = (rows: readonly Cell[][], j: number) => rows.reduce((a, row) => a + (Number(row[j]) || 0), 0);
  const diff = sum(r.people, 4);
  return (
    <div className={css.desk} data-fuel-dsr>
      <div className={css.tools}><DayStepper value={day} onChange={setDay} label={fuT('day')} /><span className={css.gap} />{r.nozzles.length > 0 && <button type="button" className={controls.btnPrimary} onClick={print} data-fu-dsr-print><Printer size={16} aria-hidden="true" /> {fbT('print')}</button>}</div>
      {r.errors.map((e) => <p key={e} className={controls.error}>{e}</p>)}
      {!r.nozzles.length ? <EmptyState icon={ClipboardList} title={fbT('noClosed')} /> : (
        <>
          <dl className={css.figures}>
            <div><dt>{fbT('soldT')}</dt><dd>{fmtL(sum(r.products, 1))}</dd></div>
            <div><dt>{fbT('salesT')}</dt><dd>{formatCurrency(sum(r.products, 3))}</dd></div>
            <div><dt>{fbT('collections')}</dt><dd>{formatCurrency(sum(r.modes, 1))}</dd></div>
            <div><dt>{fbT(diff < -0.004 ? 'short' : 'people')}</dt><dd className={diff < -0.004 ? css.alert : undefined}>{formatCurrency(Math.abs(diff))}</dd></div>
          </dl>
          <section className={css.group}><h2>{fuT('nozzle')}</h2>
            <Grid data-fu-dsr-table="" text={[1, 2]} head={[fuT('nozzle'), fuT('product'), fuT('shift'), fbT('opening'), fbT('closing'), fuT('test'), fbT('sold'), fbT('rate'), fbT('value')]}
              rows={r.nozzles.map(([sh, z, prod, o, c, test, l, rate, v]) => [z, prod, sh, num(o), num(c), num(test), num(l), rate, money(v)])} /></section>
          <section className={css.group}><h2>{fbT('products')}</h2><Grid head={parts[1][1]} rows={r.products.map(([p, l, rate, v]) => [p, num(l), money(rate), money(v)])} /></section>
          <section className={css.group}><h2>{fbT('people')}</h2><Grid text={[1]} head={[fuT('attendant'), fuT('shift'), fbT('expected'), fbT('collected'), fbT('diff')]} rows={r.people.map(([sh, who, e, c, x]) => [who, sh, money(e), money(c), money(x)])} /></section>
          <section className={css.group}><h2>{fbT('collections')}</h2>
            <ul className={css.sheet}>{r.modes.map(([m, v]) => <li key={m} className={css.row}><span style={{ flex: 1 }}>{mode(m)}</span><span className={css.meta}><strong>{money(v)}</strong></span></li>)}{r.credit > 0 && <li className={css.row}><span style={{ flex: 1 }}>{fbT('slipBook')}</span><span className={css.meta}><strong>{money(r.credit)}</strong></span></li>}</ul></section>
        </>
      )}
    </div>
  );
}
