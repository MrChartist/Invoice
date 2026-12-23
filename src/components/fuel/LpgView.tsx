/**
 * R21-D4 LPG distributor's day: cylinders in hand by size (filled / empty / defective) with the working and the evening
 * count check, staff sent out and settled (empties back, money handed in against the typed price), plant loads and
 * defects. Every form asks only for the sizes in use. Nothing is billed or posted here. See `lib/fuel/fu-lpg.ts`.
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheck, HandCoins, PackagePlus, Pencil, TriangleAlert, Truck } from 'lucide-react';
import { t, useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { lpT } from '../../i18n/areas/fuel-r21d';
import { localDayOf } from '../../lib/dates';
import { formatCurrency } from '../../lib/utils';
import { CYL_KINDS, CYL_SIZES, cylDay, hasCount, lastPrice, readCyl, removeCyl, saveCyl, sizesUsed, tripsOf, tripSum, type CylDay, type CylLog } from '../../lib/fuel/fu-lpg';
import type { FuCyl, FuCylRow } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import surface from '../../styles/surface.module.css';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { DayStepper } from '../ui/DayStepper';
import { EmptyState } from '../ui/EmptyState';
import { Modal } from '../ui/Modal';
import { StatusBadge } from '../ui/StatusBadge';
import { Field } from '../ui/TypedInput';
import css from './lpg.module.css';
import type { Done } from './FuelDesk';

type Kind = 'count' | 'load' | 'bad' | 'out' | 'settle';
type Col = Exclude<keyof FuCylRow, 'size'>;
interface Open { kind: Kind; log?: CylLog; start?: boolean }

const COLS: Record<Kind, readonly Col[]> = { count: ['f', 'e', 'd'], load: ['f', 'e', 'd'], bad: ['d'], out: ['out'], settle: ['back', 'e', 'fresh', 'price'] };
const colLabel = (kind: Kind, c: Col) => (kind === 'count' || kind === 'bad' ? lpT(c as 'f') : kind === 'load' ? lpT(`l.${c}` as 'l.f') : lpT(`q.${c}` as 'q.out'));
const numOf = (s?: string) => (s?.trim() ? Number(s) : undefined);
const kg = (s: string) => s.replace(/^\S+/, (n) => lpT('kg', { s: n }));

function EntryForm({ open, day, logs, stock, onClose, act }: { open: Open; day: string; logs: CylLog[]; stock: CylDay[]; onClose: () => void; act: (fn: () => unknown) => void }) {
  const { kind, log } = open;
  const c = log?.cyl;
  const trip = kind === 'out' || kind === 'settle';
  const pick = kind === 'count' || kind === 'load';
  const [sizes, setSizes] = useState<string[]>(() => { const s = c?.rows.map((r) => r.size) ?? sizesUsed(logs, day); return s.length ? s : ['14.2', '19']; });
  const [d, set] = useState<Record<string, string>>(() => {
    const o: Record<string, string> = { who: c?.who ?? '', ref: c?.ref ?? '', cash: String(c?.cash ?? ''), upi: String(c?.upi ?? ''), credit: String(c?.credit ?? '') };
    for (const r of c?.rows ?? []) for (const k of COLS[kind]) o[`${r.size}:${k}`] = String(r[k] ?? (k === 'price' ? lastPrice(logs, r.size) ?? '' : ''));
    return o;
  });
  const put = (k: string) => (e: { target: { value: string } }) => set({ ...d, [k]: e.target.value });
  const entry = (): FuCyl => {
    const rows = CYL_SIZES.filter((s) => sizes.includes(s)).map((size): FuCylRow => {
      const r: FuCylRow = { ...(kind === 'settle' ? c?.rows.find((x) => x.size === size) : {}), size };
      for (const k of COLS[kind]) { const n = numOf(d[`${size}:${k}`]); if (n === undefined) delete r[k]; else r[k] = n; }
      return r;
    }).filter((r) => kind === 'count' || Object.keys(r).length > 1);
    if (kind === 'count') return { t: 'count', at: c?.at ?? (open.start ? 'start' : 'end'), rows };
    if (kind === 'load') return { t: 'load', rows, ...(d.ref.trim() ? { ref: d.ref.trim() } : {}) };
    if (kind === 'bad') return { t: 'bad', rows };
    if (kind === 'out') return { t: 'trip', who: d.who, rows };
    return { t: 'trip', who: d.who, rows, back_on: c?.back_on ?? day, cash: numOf(d.cash), upi: numOf(d.upi), credit: numOf(d.credit) };
  };
  const sum = kind === 'settle' ? tripSum(entry()) : null;
  const people = trip ? [...new Set(logs.flatMap((l) => (l.cyl.who ? [l.cyl.who] : [])))] : [];
  const submit = (e: FormEvent) => { e.preventDefault(); act(() => saveCyl(log?.date ?? day, entry(), log?.id)); };
  const num = (k: string, label: string) => <Field key={k} label={label}><input className={controls.input} inputMode="decimal" autoComplete="off" value={d[k] ?? ''} onChange={put(k)} data-lpg-field={k} /></Field>;
  const title = kind === 'settle' ? `${lpT('settle')}: ${c?.who}` : open.start || c?.at === 'start' ? lpT('opening') : lpT(kind);
  return (
    <Modal open onClose={onClose} title={title} dialogProps={{ 'data-lpg-form': kind }} footer={<>
      {log && <Button className={controls.btnDanger} style={{ marginInlineEnd: 'auto' }} onClick={() => act(() => removeCyl(log.id))} data-lpg-del>{fuT('del')}</Button>}
      <Button onClick={onClose}>{t('common.cancel')}</Button>
      <Button variant="primary" type="submit" form="lpg-form" data-lpg-save>{t('common.save')}</Button>
    </>}>
      <form id="lpg-form" className={css.form} onSubmit={submit}>
        {kind === 'out' && <Field label={lpT('who')}><input className={controls.input} list="lpg-people" autoComplete="off" value={d.who} onChange={put('who')} data-lpg-field="who" /></Field>}
        <datalist id="lpg-people">{people.map((p) => <option key={p} value={p} />)}</datalist>
        {pick && (
          <div className={controls.field}><span className={controls.label}>{lpT('sizes')}</span>
            <div className={css.chips}>{CYL_SIZES.map((s) => <button key={s} type="button" className="chip" aria-pressed={sizes.includes(s)} onClick={() => setSizes(sizes.includes(s) ? sizes.filter((x) => x !== s) : [...sizes, s])} data-lpg-size={s}>{kg(s)}</button>)}</div>
          </div>
        )}
        {CYL_SIZES.filter((s) => sizes.includes(s)).map((s) => {
          const r = kind === 'settle' ? c?.rows.find((x) => x.size === s) : undefined;
          return (
            <div key={s} className={css.size} role="group" aria-label={kg(s)}>
              <div className={css.head}><h3>{kg(s)}</h3>{r ? <span className={controls.hint}>{lpT('took', { n: r.out ?? 0 })}</span> : (kind === 'out' || kind === 'bad') && <span className={controls.hint}>{lpT('inStock', { n: stock.find((x) => x.size === s)?.f.book ?? 0 })}</span>}</div>
              <div className={css.fields} data-n={COLS[kind].length}>{COLS[kind].map((k) => num(`${s}:${k}`, colLabel(kind, k)))}</div>
            </div>
          );
        })}
        {kind === 'load' && <Field label={lpT('ref')} optional><input className={controls.input} value={d.ref} onChange={put('ref')} data-lpg-field="ref" /></Field>}
        {sum && (
          <div className={css.size}>
            <div className={css.head}><span className={css.total} data-lpg-due>{lpT('bring', { a: formatCurrency(sum.due) })}</span><Money diff={sum.diff} /></div>
            <div className={css.fields} data-n={3}>{(['cash', 'upi', 'credit'] as const).map((k) => num(k, lpT(k)))}</div>
          </div>
        )}
      </form>
    </Modal>
  );
}

const ADD_ICONS = { load: PackagePlus, count: ClipboardCheck, bad: TriangleAlert };

const Money = ({ diff }: { diff: number }) => <StatusBadge status="" tone={diff < 0 ? 'overdue' : diff > 0 ? 'partial' : 'paid'} label={diff < 0 ? lpT('short', { a: formatCurrency(-diff) }) : diff > 0 ? lpT('extra', { a: formatCurrency(diff) }) : lpT('ok')} />;

function SizeCard({ s }: { s: CylDay }) {
  const off = CYL_KINDS.filter((k) => s[k].diff);
  const counted = s.f.counted !== undefined;
  const now = (k: (typeof CYL_KINDS)[number]) => Math.max(s[k].counted ?? s[k].book, 0);
  return (
    <div className={`${surface.card} ${css.card}`} data-lpg-card={s.size}>
      <div className={css.head}><h3>{kg(s.size)}</h3>{off.length ? off.map((k) => <StatusBadge key={k} status="" tone="overdue" label={lpT(s[k].diff! < 0 ? 'miss' : 'more', { k: lpT(k), n: Math.abs(s[k].diff!) })} />) : <StatusBadge status="" tone={counted ? 'paid' : 'draft'} label={lpT(counted ? 'match' : 'none')} />}</div>
      {/* The stock at a glance; the numbers below say the same in words. */}
      <div className={css.stock} aria-hidden="true">{CYL_KINDS.filter((k) => now(k)).map((k) => <i key={k} data-k={k} style={{ flexGrow: now(k) }} />)}</div>
      <dl className={css.nums}>{CYL_KINDS.map((k) => { const n = s[k].counted ?? s[k].book; return <div key={k}><dt data-k={k}>{lpT(k)}</dt><dd data-lpg-n={k} data-neg={n < 0 ? '' : undefined}>{n}</dd></div>; })}</dl>
      {CYL_KINDS.some((k) => s[k].book < 0) && <p className={controls.error}>{lpT('neg')}</p>}
      {(s.withStaff > 0 || s.emptiesDue > 0) && <div className={css.sub}>{s.withStaff > 0 && <span>{lpT('staff', { n: s.withStaff })}</span>}{s.emptiesDue > 0 && <span>{lpT('due', { n: s.emptiesDue })}</span>}</div>}
      <details className={css.work}><summary>{lpT('how')}</summary>
        {CYL_KINDS.map((k) => <p key={k}>{lpT(k)}: {s[k].parts.map(([p, n], i) => `${i ? (n < 0 ? ' - ' : ' + ') : ''}${i ? Math.abs(n) : n} ${lpT(`p.${p}`)}`).join('')} = {s[k].book}</p>)}
      </details>
    </div>
  );
}

const list = (l: CylLog, cols: readonly Col[], kind: Kind) => l.cyl.rows.map((r) => `${kg(r.size)}: ${cols.filter((k) => r[k] || kind === 'count').map((k) => `${r[k] ?? 0} ${colLabel(kind, k).toLowerCase()}`).join(', ')}`).join(' · ');

export default function LpgView({ onDone }: { onDone: Done }) {
  useT();
  const [day, setDay] = useState(() => localDayOf(new Date()));
  const [open, setOpen] = useState<Open | null>(null);
  const logs = readCyl();
  const stock = cylDay(logs, day);
  const act = (fn: () => unknown) => { try { fn(); setOpen(null); onDone(fuT('saved')); } catch (e) { onDone((e as Error).message, true); } };
  const form = open && <EntryForm key={`${open.kind}${open.log?.id ?? ''}`} open={open} day={day} logs={logs} stock={stock} onClose={() => setOpen(null)} act={act} />;
  const date = <div className={css.day}><DayStepper label={lpT('date')} value={day} onChange={setDay} data-lpg-day /></div>;
  if (!hasCount(logs, day)) return (
    <div className={css.view} data-fuel-lpg>
      {logs.length > 0 && <div className={css.bar}>{date}</div>}
      <EmptyState icon={Truck} title={lpT('emptyT')} text={lpT('emptyP')} action={<Button variant="primary" size="lg" onClick={() => setOpen({ kind: 'count', start: true })} data-lpg-first>{lpT('first')}</Button>} />
      {form}
    </div>
  );
  const trips = tripsOf(logs, day);
  const done = trips.filter((l) => l.cyl.back_on === day).map((l) => tripSum(l.cyl));
  const others = logs.filter((l) => l.cyl.t !== 'trip' && l.date === day);
  return (
    <div className={css.view} data-fuel-lpg>
      <div className={css.bar}>
        {date}
        <Button variant="primary" onClick={() => setOpen({ kind: 'out' })} data-lpg-out><Truck size={16} aria-hidden="true" /> {lpT('out')}</Button>
        {(['load', 'count', 'bad'] as const).map((k) => { const Icon = ADD_ICONS[k]; return <Button key={k} onClick={() => setOpen({ kind: k })} data-lpg-add={k}><Icon size={16} aria-hidden="true" /> {lpT(k)}</Button>; })}
      </div>
      <div className={css.cards}>{stock.map((s) => <SizeCard key={s.size} s={s} />)}</div>
      <div className={`${surface.card} ${css.card}`} data-lpg-trips>
        <div className={css.head}><h3>{lpT('trips')}</h3>{done.length > 0 && <span data-lpg-money>{lpT('money', { g: formatCurrency(done.reduce((a, x) => a + x.got, 0)), d: formatCurrency(done.reduce((a, x) => a + x.due, 0)) })}</span>}</div>
        {!trips.length && <p className={surface.sectionNote}>{lpT('noTrips')}</p>}
        {trips.length > 0 && <ul className={css.list}>{trips.map((l) => {
          const back = !!l.cyl.back_on && l.cyl.back_on <= day;
          const s = tripSum(l.cyl);
          return (
            <li key={l.id} data-lpg-trip={l.cyl.who}>
              <Avatar name={l.cyl.who ?? ''} size={40} />
              <div className={css.what}><strong>{l.cyl.who}</strong><span>{l.cyl.rows.map((r) => `${kg(r.size)}: ${lpT(back ? 'sold' : 'took', { n: (r.out ?? 0) - (back ? r.back ?? 0 : 0) })}`).join(' · ')}</span></div>
              <div className={css.end}>{back && <strong>{formatCurrency(s.got)}</strong>}{back ? <Money diff={s.diff} /> : <StatusBadge status="" tone="sent" label={lpT('outNow')} />}</div>
              <Button className={css.act} variant={back ? 'quiet' : undefined} onClick={() => setOpen({ kind: 'settle', log: l })} data-lpg-settle>{back ? <Pencil size={15} aria-hidden="true" /> : <HandCoins size={16} aria-hidden="true" />} {lpT(back ? 'edit' : 'settle')}</Button>
            </li>
          );
        })}</ul>}
      </div>
      {others.length > 0 && (
        <div className={`${surface.card} ${css.card}`} data-lpg-others>
          <h3>{lpT('other')}</h3>
          <ul className={css.list}>{others.map((l) => {
            const k = l.cyl.t as 'count' | 'load' | 'bad';
            return <li key={l.id}><div className={css.what}><strong>{l.cyl.at === 'start' ? lpT('opening') : lpT(k)}{l.cyl.ref ? ` · ${l.cyl.ref}` : ''}</strong><span>{list(l, COLS[k], k)}</span></div><Button variant="quiet" onClick={() => setOpen({ kind: k, log: l })}><Pencil size={15} aria-hidden="true" /> {lpT('edit')}</Button></li>;
          })}</ul>
        </div>
      )}
      <p className={surface.sectionNote}>{lpT('note')} <Link className="lk" to="/pos">{lpT('counter')}</Link></p>
      {form}
    </div>
  );
}
