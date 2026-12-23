/**
 * R21-B shift view. A shift is one card: a line per nozzle (type the closing reading, see the litres and the value at
 * once) and a card per attendant (type what was handed in, see short / excess at once). "Open shift" asks who is on and
 * which nozzles they hold (openings carried); a price change inside the shift asks for the reading at the change. After
 * closing, "Day close" posts the day's closed shifts (one Bill of Supply per shift, receipts by mode; an excess is a
 * note to post in Books); a shortage is recovered in cash or written off; "Undo day close" cancels the shift's bill.
 */
import { useMemo, useState } from 'react';
import { Boxes, Clock, Ellipsis, Plus, SlidersHorizontal, Trash2, Undo2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useT } from '../../i18n';
import { fuT } from '../../i18n/areas/fuel-r21a';
import { fbT } from '../../i18n/areas/fuel-r21b';
import { localDayOf, shiftDay } from '../../lib/dates';
import { pickableBankAccounts } from '../../lib/bank-accounts';
import { stockDb } from '../../lib/inventory';
import { cn, formatCurrency } from '../../lib/utils';
import { nozzleLabel } from '../../lib/fuel/fu-line';
import { MODES } from '../../lib/fuel/fu-settle';
import { momentOf, shiftSales } from '../../lib/fuel/fu-shift';
import { openShift, planShift, readShifts, removeShift, saveShift, type ShiftPlan } from '../../lib/fuel/fu-dayclose';
import { dayClose, fuCfg, fuData, settleShort, shiftBill, undoShift } from '../../lib/fuel/fu-issue-io';
import type { FuCollection, FuelNozzle, FuelShift, FuReading } from '../../types/fuel-r21';
import controls from '../../styles/controls.module.css';
import css from '../services-r10/desk.module.css';
import { Avatar } from '../ui/Avatar';
import { useAsk } from '../ui/ConfirmDialog';
import { DayStepper } from '../ui/DayStepper';
import { EmptyState } from '../ui/EmptyState';
import { Menu } from '../ui/Menu';
import { StatusBadge } from '../ui/StatusBadge';
import { showTime } from '../ui/pickers/format';
import own from './fuel.module.css';
import { In, Row, Sel, Sheet } from './fu-ui';
import { fmtL } from '../../lib/fuel/fu-fmt';
import type { Done } from './FuelDesk';

type D = Record<string, string>;
type Act = (fn: () => unknown) => boolean;
const nums = (v?: string) => (v ?? '').split(/[\s,;]+/).filter(Boolean).map(Number);
const clock = (moment: string) => showTime(moment.slice(11));

/** One labelled number box over the shift's draft (`data-fu-cell`). */
const Cell = ({ d, set, k, label, placeholder }: { d: D; set: (d: D) => void; k: string; label: string; placeholder?: string }) => (
  <label className={controls.field}><span className={controls.label}>{label}</span><input className={controls.input} inputMode="decimal" value={d[k] ?? ''} placeholder={placeholder} onChange={(e) => set({ ...d, [k]: e.target.value })} data-fu-cell={k} /></label>
);

function Card({ s, nozzles, act }: { s: FuelShift; nozzles: FuelNozzle[]; act: Act }) {
  const [d, set] = useState<D>(() => ({
    at: new Date().toTimeString().slice(0, 5),
    ...Object.fromEntries(s.readings.flatMap((r) => [[`o:${r.nozzle_id}`, String(r.opening)], [`c:${r.nozzle_id}`, r.closing === undefined ? '' : String(r.closing)], [`t:${r.nozzle_id}`, String(r.test_l)], [`p:${r.nozzle_id}`, (r.splits ?? []).join(' ')], [`r:${r.nozzle_id}`, r.reason ?? '']])),
    ...Object.fromEntries(s.collections.map((c) => [`m:${c.attendant}:${c.mode}`, String(c.amount)])),
  }));
  const [edit, setEdit] = useState(s.status === 'open');
  const [more, setMore] = useState<string[]>([]);
  const { ask, askNode } = useAsk();
  const data = useMemo(() => fuData(), [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = useMemo(() => stockDb.items(), []);
  const noz = (id: string) => nozzles.find((n) => n.id === id);
  const product = (id: string) => items.find((i) => i.id === noz(id)?.item_id)?.name ?? '-';
  const readings: FuReading[] = s.readings.map((r) => {
    const k = r.nozzle_id;
    const c = d[`c:${k}`]?.trim();
    return { ...r, opening: Number(d[`o:${k}`]), test_l: Number(d[`t:${k}`] || 0), closing: c ? Number(c) : undefined, splits: nums(d[`p:${k}`]).length ? nums(d[`p:${k}`]) : undefined, reason: d[`r:${k}`]?.trim() || undefined };
  });
  const collections: FuCollection[] = s.attendants.flatMap((_, i) => MODES.map((mode) => ({ attendant: i, mode, amount: Number(d[`m:${i}:${mode}`] || 0) })));
  const closeAt = s.closed_at ?? `${d.at < s.opened_at.slice(11) ? shiftDay(s.date, 1) : s.date} ${d.at}`;
  // What the typed figures come to: a nozzle whose reading is not usable yet says why, the rest still count.
  const live: FuelShift = { ...s, readings, collections, closed_at: closeAt };
  const bad: Record<string, string> = {};
  const good = readings.filter((r) => {
    if (r.closing === undefined) return false;
    try { shiftSales({ ...live, readings: [r] }, data.nozzles, data.prices); return true; } catch (e) { bad[r.nozzle_id] = (e as Error).message; return false; }
  });
  let plan: ShiftPlan | null = null;
  let err = '';
  try { plan = planShift({ ...live, readings: good }, data); } catch (e) { err = (e as Error).message; }
  const save = (close?: boolean) => { if (act(() => saveShift(s.id, { readings, collections }, nozzles, close ? closeAt : undefined)) && s.status !== 'open') setEdit(false); };
  const bill = s.status === 'posted' ? shiftBill(s.id) : undefined;
  const who = (id: string) => s.attendants.find((a) => a.nozzle_ids.includes(id))?.name ?? '';
  const to = s.closed_at ?? momentOf(new Date());
  const changed = (id: string) => data.prices.some((p) => p.item_id === noz(id)?.item_id && `${p.date} ${p.time}` > s.opened_at && `${p.date} ${p.time}` <= to);
  const sold = new Map<string, { l: number; v: number }>();
  for (const x of plan?.sales ?? []) { const o = sold.get(x.item_id) ?? { l: 0, v: 0 }; sold.set(x.item_id, { l: o.l + x.litres, v: o.v + x.value }); }
  const excess = Object.values(plan?.excess ?? {}).reduce((a: number, x) => a + (x ?? 0), 0);
  const menu = [
    ...(s.status === 'closed' && !edit ? [{ label: fbT('correct'), onSelect: () => setEdit(true) }] : []),
    ...(s.status === 'open' ? [{ label: fbT('delShift'), icon: <Trash2 size={16} />, destructive: true, onSelect: () => void ask({ title: `${fuT('del')} ${fuT('shift')} ${s.shift_no}?`, message: s.attendants.map((a) => a.name).join(', '), confirmLabel: fuT('del'), destructive: true }).then((ok) => ok && act(() => removeShift(s.id))) }] : []),
    ...(s.status === 'posted' ? [{ label: fbT('undo'), icon: <Undo2 size={16} />, destructive: true, onSelect: () => void ask({ title: `${fbT('undo')}?`, message: fbT('undoWhy', { no: bill?.invoice_number ?? '-' }), confirmLabel: fbT('undo'), destructive: true }).then((ok) => ok && act(() => undoShift(s.id))) }] : []),
  ];
  return (
    <section className={css.group} data-fu-shift={s.shift_no}>
      <div className={css.tools}>
        <h2 className={css.head}>{fuT('shift')} {s.shift_no}</h2>
        <StatusBadge status={s.status} tone={s.status === 'posted' ? 'paid' : s.status === 'closed' ? 'partial' : 'sent'} label={fbT(`s.${s.status}`)} />
        <span className={css.sub}>{s.closed_at ? `${clock(s.opened_at)} - ${clock(s.closed_at)}` : fbT('since', { t: clock(s.opened_at) })}{bill ? ` · ${fbT('posted', { no: bill.invoice_number })}` : ''}</span>
        <span className={css.gap} />
        {menu.length > 0 && <Menu label={`${fuT('shift')} ${s.shift_no}`} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={`${fbT('acts')}: ${fuT('shift')} ${s.shift_no}`} triggerClassName="btn ghost sm icon" items={menu} />}
      </div>
      <ul className={css.sheet}>
        {s.readings.map((r) => {
          const k = r.nozzle_id;
          const x = plan?.sales.find((y) => y.nozzle_id === k);
          return (
            <li key={k} className={own.meter} data-fu-nozzle={k}>
              <span className={own.no}>{noz(k) ? nozzleLabel(noz(k)!) : k}</span>
              <span className={css.who}><strong>{product(k)}</strong><span>{who(k)} · {fbT('opening')} {fmtL(Number(d[`o:${k}`]) || 0)}{!edit && r.closing !== undefined && ` · ${fbT('closing')} ${fmtL(r.closing)}`}{` · ${fuT('test')} ${fmtL(edit ? Number(d[`t:${k}`]) || 0 : r.test_l)} L`}</span>{bad[k] && <span className={css.alert}>{bad[k]}</span>}</span>
              {edit && <span className={own.read}><Cell d={d} set={set} k={`c:${k}`} label={fbT('closing')} /></span>}
              <span className={own.sold}>{x && <><strong>{fmtL(x.litres)} L</strong><span>{formatCurrency(x.value)}</span></>}</span>
              {edit && <button type="button" className="btn ghost sm icon" aria-expanded={more.includes(k)} aria-label={`${fbT('meterMore')}: ${noz(k) ? nozzleLabel(noz(k)!) : k}`} title={fbT('meterMore')} onClick={() => setMore(more.includes(k) ? more.filter((y) => y !== k) : [...more, k])}><SlidersHorizontal size={16} aria-hidden="true" /></button>}
              {edit && (more.includes(k) || changed(k)) && (
                <div className={own.extra}><Row>
                  {changed(k) && <Cell d={d} set={set} k={`p:${k}`} label={fbT('split')} />}
                  {more.includes(k) && <><Cell d={d} set={set} k={`t:${k}`} label={fbT('testL')} /><Cell d={d} set={set} k={`o:${k}`} label={fbT('opening')} /><Cell d={d} set={set} k={`r:${k}`} label={fbT('whyOpening')} /></>}
                </Row></div>
              )}
            </li>
          );
        })}
      </ul>
      <div className={own.people}>
        {s.attendants.map((a, i) => {
          const p = plan?.people[i];
          const done = s.settled?.find((x) => x.attendant === i);
          const typed = (p?.collected ?? 0) > 0;
          const tag = !p || (!typed && s.status === 'open') ? '' : Math.abs(p.diff) < 0.005 ? 'match' : p.diff < 0 ? 'short' : 'extra';
          return (
            <section key={i} className={own.tile} data-fu-person={i}>
              <div className={own.tileTop}><Avatar name={a.name ?? '-'} size={32} /><h3 style={{ flex: 1 }}>{a.name}</h3><span>{a.nozzle_ids.map((id) => (noz(id) ? nozzleLabel(noz(id)!) : id)).join(', ')}</span></div>
              {edit && <div className={own.modes}>{MODES.map((m) => <Cell key={m} d={d} set={set} k={`m:${i}:${m}`} label={fbT(`m.${m}`)} />)}</div>}
              <dl className={own.sum}>
                {!edit && MODES.filter((m) => p?.byMode[m]).map((m) => <div key={m}><dt>{fbT(`m.${m}`)}</dt><dd>{formatCurrency(p!.byMode[m]!)}</dd></div>)}
                {!!p?.billed && <div><dt>{fbT('byPos')}</dt><dd>{formatCurrency(p.billed)}</dd></div>}
                {!!p?.slips && <div><dt>{fbT('slipBook')}</dt><dd>{formatCurrency(p.slips)}</dd></div>}
                <div><dt>{fbT('handIn')}</dt><dd>{formatCurrency(p?.expected ?? 0)}</dd></div>
                {(typed || tag) && <div><dt>{fbT('gave')}</dt><dd>{formatCurrency(p?.collected ?? 0)}</dd></div>}
                {tag && p && <div data-fu-diff={i}><dt>{tag === 'match' ? '' : fbT(tag)}</dt><dd className={tag === 'match' ? own.good : tag === 'short' ? own.alert : undefined}>{tag === 'match' ? fbT('match') : formatCurrency(Math.abs(p.diff))}</dd></div>}
              </dl>
              {bill && p && p.diff < -0.004 && (done ? <span>{fbT(done.how === 'cash' ? 'recovered' : 'writtenOff')}</span> : <div className={own.chips}><button type="button" className={`${controls.btnOutline} ${controls.btnSm}`} onClick={() => act(() => settleShort(s.id, i, 'cash'))}>{fbT('recover')}</button><button type="button" className={`${controls.btnGhost} ${controls.btnSm}`} onClick={() => act(() => settleShort(s.id, i, 'write_off'))}>{fbT('writeOff')}</button></div>)}
            </section>
          );
        })}
      </div>
      {err && <p className={controls.error} role="alert">{err}</p>}
      {excess > 0.004 && s.status !== 'open' && <p className={controls.hint}>{fbT('excess', { v: excess.toFixed(2) })}</p>}
      <div className={own.foot}>
        <span className={cn(own.grow, css.sub)} data-fu-counter>{[...sold].map(([id, o]) => `${items.find((i) => i.id === id)?.name ?? '-'} ${fmtL(o.l)} L`).join(' · ')}{sold.size > 0 && <strong> · {formatCurrency([...sold.values()].reduce((a, o) => a + o.v, 0))}</strong>}</span>
        {s.status === 'open' && <In d={d} set={set} k="at" label={fbT('closeAt')} type="time" />}
        {edit && <button type="button" className={controls.btnOutline} onClick={() => save()} data-fu-shift-save>{fbT('save')}</button>}
        {s.status === 'open' && <button type="button" className={controls.btnPrimary} onClick={() => save(true)} data-fu-shift-close>{fbT('close')}</button>}
      </div>
      {askNode}
    </section>
  );
}

/** Who is on and which nozzles they hold: starts as the last shift with the same number left it. */
function OpenShift({ day, taken, nozzles, act, onClose }: { day: string; taken: number[]; nozzles: FuelNozzle[]; act: Act; onClose: () => void }) {
  const cfg = fuCfg();
  const all = useMemo(() => [...readShifts()].sort((a, b) => `${b.date}${b.shift_no}`.localeCompare(`${a.date}${a.shift_no}`)), []);
  const count = Math.max(cfg.shift_count ?? 2, ...taken);
  const free = Array.from({ length: count }, (_, i) => i + 1).find((n) => !taken.includes(n)) ?? count + 1;
  const from = (no: number) => cfg.shift_starts?.[no - 1] ?? new Date().toTimeString().slice(0, 5);
  const crew = (no: number) => (all.find((s) => s.shift_no === no) ?? all[0])?.attendants.map((a) => ({ name: a.name ?? '', ids: a.nozzle_ids.filter((id) => nozzles.some((z) => z.id === id)) })).filter((a) => a.name) ?? [];
  const [d, set] = useState<D>({ no: String(free), start: from(free) });
  const [people, setPeople] = useState(() => crew(free));
  const known = [...new Set(all.flatMap((s) => s.attendants.map((a) => a.name ?? '')))].filter((n) => n && !people.some((p) => p.name === n)).slice(0, 8);
  const held = new Set(people.flatMap((p) => p.ids));
  const add = (raw: string, list = people) => {
    const name = raw.trim();
    if (!name || list.some((p) => p.name.toLowerCase() === name.toLowerCase())) return list;
    // The first person takes every nozzle nobody holds; the next ones pick theirs.
    return [...list, { name, ids: list.length ? [] : nozzles.map((z) => z.id) }];
  };
  const addNow = (raw: string) => { setPeople(add(raw)); set({ ...d, who: '' }); };
  const give = (who: string, id: string) => setPeople(people.map((p) => ({ ...p, ids: p.name === who && !p.ids.includes(id) ? [...p.ids, id] : p.ids.filter((x) => x !== id) })));
  const open = () => { if (act(() => openShift({ date: day, shift_no: Number(d.no), start: d.start, test_l: cfg.test_litres ?? 5, attendants: add(d.who ?? '').map((p) => ({ name: p.name, nozzle_ids: p.ids })) }, nozzles))) onClose(); };
  return (
    <Sheet title={fbT('open')} onClose={onClose} save={open} label={fbT('open')} hook="data-fu-shift-open">
      <Row>
        <Sel d={d} set={(n) => set({ ...n, start: n.no !== d.no ? from(Number(n.no)) : n.start })} k="no" label={fbT('no')} opts={Array.from({ length: Math.max(count, free) }, (_, i) => String(i + 1)).filter((n) => !taken.includes(Number(n))).map((n) => [n, n] as const)} />
        <In d={d} set={set} k="start" label={fbT('start')} type="time" />
      </Row>
      <div className={css.group}>
        <h2>{fbT('onDuty')}</h2>
        {people.map((p) => (
          <section key={p.name} className={cn(own.tile, own.inSheet)}>
            <div className={own.tileTop}><h3>{p.name}</h3><button type="button" className="btn ghost sm icon" aria-label={`${fuT('del')}: ${p.name}`} onClick={() => setPeople(people.filter((x) => x.name !== p.name))}><X size={16} aria-hidden="true" /></button></div>
            <div className={own.chips} role="group" aria-label={`${p.name}: ${fuT('nozzle')}`}>{nozzles.map((z) => <button key={z.id} type="button" className="chip" aria-pressed={p.ids.includes(z.id)} onClick={() => give(p.name, z.id)}>{nozzleLabel(z)}</button>)}</div>
          </section>
        ))}
        <form className={css.billRow} style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); addNow(d.who ?? ''); }}>
          <In d={d} set={set} k="who" label={fbT('addWho')} />
          <button type="submit" className={controls.btnOutline} disabled={!d.who?.trim()}><Plus size={16} aria-hidden="true" /> {fbT('add')}</button>
        </form>
        {known.length > 0 && <div className={own.chips}>{known.map((n) => <button key={n} type="button" className="chip" onClick={() => addNow(n)}>{n}</button>)}</div>}
        {people.length > 0 && nozzles.some((z) => !held.has(z.id)) && <p className={controls.hint}>{fbT('noOne', { n: nozzles.filter((z) => !held.has(z.id)).map(nozzleLabel).join(', ') })}</p>}
      </div>
    </Sheet>
  );
}

export default function ShiftView({ onDone }: { onDone: Done }) {
  useT();
  const navigate = useNavigate();
  const [n, setN] = useState(0);
  const [day, setDay] = useState(localDayOf(new Date()));
  const [form, setForm] = useState(false);
  const [d, set] = useState<D>({});
  const nozzles = fuData().nozzles;
  const active = nozzles.filter((z) => z.active);
  const shifts = readShifts().filter((s) => s.date === day).sort((a, b) => a.shift_no - b.shift_no);
  const banks = pickableBankAccounts('payout');
  const act: Act = (fn) => { try { fn(); setN(n + 1); onDone(fbT('done')); return true; } catch (e) { onDone((e as Error).message, true); return false; } };
  // A shift needs a nozzle: without one the next step is the tank and its nozzles, not this form.
  if (!active.length && !readShifts().length) return (
    <div data-fuel-shift>
      <EmptyState icon={Boxes} title={fuT('noTanks')} action={<button type="button" className={controls.btnPrimary} onClick={() => navigate('/inventory?tab=fuel&view=tanks')}>{fuT('v.tanks')}</button>} />
    </div>
  );
  const closed = shifts.filter((s) => s.status === 'closed').length;
  const running = shifts.some((s) => s.status === 'open');
  const open = <button type="button" className={shifts.length && (running || closed) ? controls.btnOutline : controls.btnPrimary} onClick={() => setForm(true)} data-fu-shift-new><Plus size={16} aria-hidden="true" /> {fbT('open')}</button>;
  return (
    <div className={css.desk} data-fuel-shift>
      <div className={css.tools}><DayStepper value={day} onChange={setDay} label={fuT('day')} /><span className={css.gap} />{shifts.length > 0 && open}</div>
      {closed > 0 && (
        <div className={own.tile} data-fu-to-post>
          <div className={own.foot}>
            <span className={cn(css.who, own.grow)}><strong>{fbT('toPost', { n: closed })}</strong><span>{fbT('toPostWhy')}</span></span>
            {banks.length > 1 && <Sel d={d} set={set} k="upi" label={fbT('upi')} opts={banks.map((b) => [b.id, b.name] as const)} />}
            <button type="button" className={running ? controls.btnOutline : controls.btnPrimary} onClick={() => act(() => dayClose(day, { upiBank: d.upi }))} data-fu-day-close>{fbT('dayClose')}</button>
          </div>
        </div>
      )}
      {!shifts.length && <EmptyState icon={Clock} title={fbT('noShifts')} action={open} />}
      {[...shifts].reverse().map((s) => <Card key={`${s.id}${s.status}`} s={s} nozzles={nozzles} act={act} />)}
      {form && <OpenShift day={day} taken={shifts.map((s) => s.shift_no)} nozzles={active} act={act} onClose={() => setForm(false)} />}
    </div>
  );
}
