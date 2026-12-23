import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ClipboardEvent, type CSSProperties, type KeyboardEvent } from 'react';
import { AlertTriangle, ArrowDown, Check, Save, Search, Undo2 } from 'lucide-react';
import { useT } from '../../i18n';
import { errText } from '../../i18n/lib-msg';
import { shT } from '../../i18n/areas/inventory-sheet';
import { parseCsv } from '../../lib/csv';
import {
  SHEET_FIELDS, cellText, cleanCell, countCells, dropCell, filterSheet, hsnDetaches, loadSheet, pasteBlock, putCell, putCells, saveSheet, sheetErrors,
  sheetUnits, undoSheetSave, type CellEdit, type Drafts, type RowErrors, type SheetField, type SheetFilter, type SheetRow, type SheetUndo,
} from '../../lib/item-sheet';
import { gstRateOptions } from '../../lib/tax-rules';
import { cn, formatMoney, todayInput } from '../../lib/utils';
import { prefixOffsets, visibleRange } from '../../lib/virtual-window';
import controls from '../../styles/controls.module.css';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { Modal, PHONE_QUERY } from '../ui/Modal';
import { SelectField } from '../ui/SelectField';
import css from './ItemSheet.module.css';

const FILTERS: readonly SheetFilter[] = ['all', 'missing', 'noHsn', 'noTax', 'noSale', 'differs', 'changed', 'errors'];
const NUMERIC = new Set<SheetField>(['tax', 'sale', 'cost', 'low']);
const MONEY = new Set<SheetField>(['sale', 'cost']);
/** Fields one value can be set for on many items (never the name). */
const BULK: readonly SheetField[] = ['tax', 'hsn', 'unit', 'sale', 'cost', 'low'];
const LAST_COL = SHEET_FIELDS.length - 1;

const phoneMql = () => matchMedia(PHONE_QUERY);
const watchPhone = (cb: () => void) => {
  const m = phoneMql();
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};

interface Pos { r: number; c: number }
/** nav: the cell is chosen and typing replaces it. type: typing (arrows still move on). caret: editing inside the text. */
type Mode = 'nav' | 'type' | 'caret';

/**
 * Every item in one grid: spreadsheet keys, paste, fill down, one value for many, and nothing written until Save.
 * Rules and storage: `src/lib/item-sheet.ts`. Only the rows in view are mounted, so 2,000 items stay quick.
 */
export default function ItemSheet({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  useT(); // re-render on a language switch
  const phone = useSyncExternalStore(watchPhone, () => phoneMql().matches);
  const [today] = useState(todayInput);
  const [units] = useState(sheetUnits);
  const [rows, setRows] = useState<SheetRow[]>(loadSheet);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [history, setHistory] = useState<Drafts[]>([]);
  const [saved, setSaved] = useState<SheetUndo | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<SheetFilter>('all');
  // The rows shown are fixed when the search or filter changes, so a row does not vanish the moment its gap is filled.
  const [keys, setKeys] = useState<string[]>(() => rows.map((r) => r.key));
  const [cur, setCur] = useState<Pos | null>(() => (rows.length && !phoneMql().matches ? { r: 0, c: 1 } : null));
  const [end, setEnd] = useState<Pos | null>(null);
  const [mode, setMode] = useState<Mode>('nav');
  const [live, setLive] = useState<string | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [lastPick, setLastPick] = useState<number | null>(null);
  const [bulkField, setBulkField] = useState<SheetField>('tax');
  const [bulkValue, setBulkValue] = useState('');
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [closing, setClosing] = useState(false);

  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const shown = useMemo(() => keys.map((k) => byKey.get(k)).filter((r): r is SheetRow => !!r), [keys, byKey]);
  const errors = useMemo(() => sheetErrors(rows, drafts, units, today), [rows, drafts, units, today]);
  const badRows = Object.keys(errors).length;
  // Bills are matched to stock by name and HSN: say so before many codes change at once.
  const detached = useMemo(() => rows.filter((r) => drafts[r.key]?.hsn && !errors[r.key] && hsnDetaches(r, drafts[r.key].hsn!)).length, [rows, drafts, errors]);
  const dirty = Object.keys(drafts).length > 0;

  /* ── Rows in view ── */
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [view, setView] = useState({ top: 0, height: 600, rem: 16 });
  const offsets = useMemo(() => {
    const base = (phone ? 10.25 : 2.5) * view.rem;
    const note = (phone ? 2 : 1.5) * view.rem;
    return prefixOffsets(shown.map((r) => base + (errors[r.key] ? note : 0)));
  }, [shown, errors, phone, view.rem]);
  useEffect(() => {
    if (!scroller) return;
    const read = () => setView((v) => {
      const next = { top: scroller.scrollTop, height: scroller.clientHeight, rem: parseFloat(getComputedStyle(document.documentElement).fontSize) || 16 };
      return v.top === next.top && v.height === next.height && v.rem === next.rem ? v : next;
    });
    const ro = new ResizeObserver(read);
    ro.observe(scroller);
    scroller.addEventListener('scroll', read, { passive: true });
    return () => {
      ro.disconnect();
      scroller.removeEventListener('scroll', read);
    };
  }, [scroller]);
  const range = visibleRange(offsets, view.top, view.top + view.height, 6);
  const mounted: number[] = [];
  for (let i = range.start; i < range.end; i++) mounted.push(i);
  if (cur && cur.r < shown.length && (cur.r < range.start || cur.r >= range.end)) mounted.push(cur.r); // the focused row stays

  /* ── The active cell holds a real input ── */
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = input.current;
    if (!cur || !el) return;
    el.focus({ preventScroll: true });
    if (mode === 'nav') el.select();
    el.closest('[data-cell]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    // Only when the cell (or a request to go back to it) changes, never while typing in it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur?.r, cur?.c, focusTick]);

  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', guard);
    return () => window.removeEventListener('beforeunload', guard);
  }, [dirty]);

  const colName = (f: SheetField) => shT(`c.${f}`);
  const counted = (n: number, one: 'itemsOne' | 'changesOne' | 'fixOne' | 'saveOne', many: 'itemsMany' | 'changesMany' | 'fixMany' | 'saveMany') => (n === 1 ? shT(one) : shT(many, { n }));

  /** Keep `next` as the drafts, remembering the ones before it for Undo. */
  const keep = (next: Drafts) => {
    if (next === drafts) return;
    setHistory((h) => [...h.slice(-49), drafts]);
    setDrafts(next);
    setMsg(null);
  };
  /** The drafts with the cell being typed in taken over. */
  const taken = (): Drafts => {
    const row = cur && shown[cur.r];
    return live === null || !row ? drafts : putCell(drafts, row, SHEET_FIELDS[cur.c], live, units);
  };
  // What Save would write, with the cell being typed in.
  const now = taken();
  const ready = countCells(now, Object.keys(now).filter((k) => !errors[k]));
  const commit = (): Drafts => {
    const next = taken();
    if (live !== null) setLive(null);
    keep(next);
    return next;
  };
  const goTo = (p: Pos | null, extend = false) => {
    commit();
    setMode('nav');
    if (extend && cur && p) setEnd(p);
    else {
      setCur(p);
      setEnd(null);
    }
  };
  const refocus = () => setFocusTick((n) => n + 1);

  const refilter = (q: string, f: SheetFilter, d: Drafts = drafts, list: SheetRow[] = rows) => {
    setQuery(q);
    setFilter(f);
    setKeys(filterSheet(list, d, sheetErrors(list, d, units, today), q, f));
    setCur(null);
    setEnd(null);
    setLastPick(null);
    scroller?.scrollTo({ top: 0 });
  };

  /* ── The chosen block ── */
  const box = cur && { r1: Math.min(cur.r, end?.r ?? cur.r), r2: Math.max(cur.r, end?.r ?? cur.r), c1: Math.min(cur.c, end?.c ?? cur.c), c2: Math.max(cur.c, end?.c ?? cur.c) };
  const many = !!box && (box.r2 > box.r1 || box.c2 > box.c1);
  const boxCells = box ? (box.r2 - box.r1 + 1) * (box.c2 - box.c1 + 1) : 0;
  /** `base` with a value put in every cell of the block (never in a name: names are unique). */
  const putBox = (base: Drafts, value: (f: SheetField) => string): Drafts => {
    const edits: CellEdit[] = [];
    if (box) for (let r = box.r1; r <= box.r2; r++) for (let c = box.c1; c <= box.c2; c++) if (shown[r] && SHEET_FIELDS[c] !== 'name') edits.push([shown[r], SHEET_FIELDS[c], value(SHEET_FIELDS[c])]);
    return putCells(base, edits, units);
  };
  const fillDown = () => {
    if (!box || box.r2 === box.r1) return;
    const base = taken();
    setLive(null);
    keep(putBox(base, (f) => cellText(shown[box.r1], base, f)));
    refocus();
  };

  const undo = () => {
    if (live !== null) {
      setLive(null);
    } else if (history.length) {
      setDrafts(history[history.length - 1]);
      setHistory((h) => h.slice(0, -1));
      setMsg(null);
    } else if (saved) {
      try {
        undoSheetSave(saved);
        setSaved(null);
        setRows(loadSheet());
        setMsg({ text: shT('undoneSave') });
        onSaved();
      } catch (err) {
        setMsg({ text: errText(err) || shT('failed'), bad: true });
      }
    }
    if (cur) {
      setMode('nav');
      refocus();
    }
  };

  const save = () => {
    const d = commit();
    const bad = sheetErrors(rows, d, units, today);
    if (!Object.keys(d).some((k) => !bad[k])) return;
    try {
      const res = saveSheet(d);
      const done = new Set(res.done);
      setDrafts(Object.fromEntries(Object.entries(d).filter(([k]) => !done.has(k))));
      setHistory([]);
      setSaved(res.items ? res.undo : saved);
      setRows(loadSheet());
      setMsg({ text: [res.cells === 1 ? shT('savedOne') : shT('savedMany', { n: res.cells, m: res.items }), res.gone ? shT('gone', { n: res.gone }) : ''].filter(Boolean).join(' ') });
      onSaved();
    } catch (err) {
      setMsg({ text: errText(err) || shT('failed'), bad: true });
    }
  };

  const setForTicked = () => {
    const base = taken();
    setLive(null);
    keep(putCells(base, rows.filter((r) => picked.has(r.key)).map((r): CellEdit => [r, bulkField, bulkValue]), units));
  };

  const tick = (r: number, shift: boolean) => {
    const on = !picked.has(shown[r].key);
    const next = new Set(picked);
    const from = shift && lastPick !== null ? Math.min(lastPick, r) : r;
    const to = shift && lastPick !== null ? Math.max(lastPick, r) : r;
    for (let i = from; i <= to; i++) {
      if (on) next.add(shown[i].key);
      else next.delete(shown[i].key);
    }
    setPicked(next);
    setLastPick(r);
  };
  const allTicked = shown.length > 0 && shown.every((r) => picked.has(r.key));
  const tickAll = () => setPicked(allTicked ? new Set() : new Set([...picked, ...shown.map((r) => r.key)]));

  const requestClose = () => (Object.keys(taken()).length ? setClosing(true) : onClose());

  /* ── Keys ── */
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.nativeEvent.isComposing) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      return save();
    }
    if (!cur || e.target !== input.current) return;
    const row = shown[cur.r];
    const field = SHEET_FIELDS[cur.c];
    const from = e.shiftKey && end ? end : cur;
    const step = (dr: number, dc: number, extend = false) => {
      e.preventDefault();
      goTo({ r: Math.max(0, Math.min(shown.length - 1, from.r + dr)), c: Math.max(0, Math.min(LAST_COL, from.c + dc)) }, extend);
    };
    if (mod && k === 'd') {
      e.preventDefault();
      return fillDown();
    }
    if (mod && k === 'z' && mode === 'nav') {
      e.preventDefault();
      return undo();
    }
    if (mod && (e.key === 'Home' || e.key === 'End')) {
      e.preventDefault();
      return goTo({ r: e.key === 'Home' ? 0 : shown.length - 1, c: cur.c }, e.shiftKey);
    }
    const page = Math.max(1, Math.floor(view.height / ((phone ? 10.25 : 2.5) * view.rem)) - 2);
    switch (e.key) {
      case 'Enter': return step(e.shiftKey ? cur.r - from.r - 1 : 1, cur.c - from.c);
      case 'ArrowDown': return step(1, 0, e.shiftKey);
      case 'ArrowUp': return step(-1, 0, e.shiftKey);
      case 'PageDown': return step(page, 0, e.shiftKey);
      case 'PageUp': return step(-page, 0, e.shiftKey);
      case 'ArrowLeft': return mode === 'caret' ? undefined : step(0, -1, e.shiftKey);
      case 'ArrowRight': return mode === 'caret' ? undefined : step(0, 1, e.shiftKey);
      case 'Home': return mode === 'caret' ? undefined : step(0, -cur.c, e.shiftKey);
      case 'End': return mode === 'caret' ? undefined : step(0, LAST_COL, e.shiftKey);
      case 'Tab': {
        // Past the last cell (or before the first) Tab leaves the grid.
        const at = cur.r * SHEET_FIELDS.length + cur.c + (e.shiftKey ? -1 : 1);
        if (at < 0 || at >= shown.length * SHEET_FIELDS.length) return void commit();
        e.preventDefault();
        return goTo({ r: Math.floor(at / SHEET_FIELDS.length), c: at % SHEET_FIELDS.length });
      }
      case 'F2':
        e.preventDefault();
        if (!row.lock[field]) setMode('caret');
        return input.current?.setSelectionRange(input.current.value.length, input.current.value.length);
      case ' ':
        if (!e.shiftKey) return;
        e.preventDefault();
        return tick(cur.r, false);
      case 'Delete':
      case 'Backspace':
        if (mode !== 'nav' || !many) return;
        e.preventDefault();
        keep(putBox(drafts, () => ''));
        return refocus();
      case 'Escape':
        // Typing: back to what the cell held. A changed cell: back to the saved value. A block: one cell again.
        if (live !== null || mode !== 'nav') setLive(null);
        else if (many) setEnd(null);
        else keep(dropCell(drafts, row.key, field));
        setMode('nav');
        return refocus();
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!cur || !box || e.target !== input.current) return;
    const text = e.clipboardData.getData('text/plain').replace(/(\r\n|\r|\n)$/, '');
    if (!/[\t\r\n]/.test(text)) {
      if (!many) return; // one value into one cell: the input takes it
      e.preventDefault();
      keep(putBox(drafts, () => text));
      return refocus();
    }
    e.preventDefault();
    const block = parseCsv(text, { delimiter: '\t', keepBlankRows: true });
    const res = pasteBlock(drafts, shown, box.r1, box.c1, block, units);
    setLive(null);
    keep(res.drafts);
    setMode('nav');
    setCur({ r: box.r1, c: box.c1 });
    setEnd({ r: Math.min(shown.length - 1, box.r1 + block.length - 1), c: Math.min(LAST_COL, box.c1 + Math.max(...block.map((l) => l.length)) - 1) });
    setMsg({ text: [shT('pasted', { n: res.put }), res.skipped ? shT('skipped', { n: res.skipped }) : ''].filter(Boolean).join(' ') });
    refocus();
  };
  const onCopy = (e: ClipboardEvent<HTMLDivElement>) => {
    if (!box || !many || e.target !== input.current) return;
    e.preventDefault();
    const lines: string[] = [];
    for (let r = box.r1; r <= box.r2; r++) lines.push(SHEET_FIELDS.slice(box.c1, box.c2 + 1).map((f) => cellText(shown[r], drafts, f)).join('\t'));
    e.clipboardData.setData('text/plain', lines.join('\n'));
  };

  /* ── Words ── */
  const show = (f: SheetField, v: string) => (MONEY.has(f) && v !== '' && Number.isFinite(Number(v)) ? formatMoney(Number(v)) : v);
  const errorText = (row: SheetRow, errs: RowErrors) => (Object.entries(errs) as [SheetField, NonNullable<RowErrors[SheetField]>][])
    .map(([f, code]) => `${colName(f)}: ${shT(`e.${code}`, { v: `“${cellText(row, drafts, f)}”` })}`).join('. ');
  const hint = (): string => {
    const row = cur && shown[cur.r];
    if (!row) return phone ? '' : shT('keys');
    const f = SHEET_FIELDS[cur.c];
    const lock = row.lock[f];
    if (lock) return shT(`l.${lock}`);
    const typed = live !== null ? cleanCell(f, live, units) : drafts[row.key]?.[f];
    const parts: string[] = [];
    if (f === 'hsn' && typed && hsnDetaches(row, typed)) parts.push(shT('detach', { v: row.stock?.hsn ?? '' }));
    if (typed !== undefined && typed !== row.values[f]) parts.push(shT('was', { v: show(f, row.values[f]) || shT('empty') }));
    if (row.differs[f] !== undefined) parts.push(shT('differs', { v: show(f, row.differs[f]!) || shT('empty') }));
    if (f === 'sale' && row.listPrice !== undefined) parts.push(shT('listPrice', { v: formatMoney(row.listPrice) }));
    if (f === 'tax' && live !== null) parts.push(shT('gstList', { v: gstRateOptions(today).join(', ') }));
    if (f === 'cost') parts.push(shT('costNote'));
    return parts.join(parts.length > 1 ? ' · ' : '') || (phone ? '' : shT('keys'));
  };

  const renderCell = (row: SheetRow, r: number, c: number) => {
    const f = SHEET_FIELDS[c];
    const active = cur?.r === r && cur.c === c;
    const changed = drafts[row.key]?.[f] !== undefined;
    const value = cellText(row, drafts, f);
    const bad = !!errors[row.key]?.[f];
    const locked = !!row.lock[f];
    const inBox = many && !!box && r >= box.r1 && r <= box.r2 && c >= box.c1 && c <= box.c2;
    return (
      <div
        key={f} role={c === 0 ? 'rowheader' : 'gridcell'} aria-colindex={c + 2} data-cell={f}
        aria-selected={active || inBox} aria-invalid={bad || undefined} aria-readonly={locked || undefined}
        className={cn(css.cell, c === 0 && css.name, NUMERIC.has(f) && css.num, changed && css.changed, bad && css.bad, locked && css.locked, inBox && css.inBox, active && css.active)}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          if (active) return setMode(locked ? 'nav' : 'caret'); // a second click edits inside the text
          e.preventDefault(); // the input mounts and takes the focus itself
          goTo({ r, c }, e.shiftKey);
        }}
        onMouseEnter={(e) => { if (e.buttons === 1 && cur && !active) setEnd({ r, c }); }}
      >
        <span className={css.label} aria-hidden="true">{colName(f)}</span>
        {active ? (
          <input
            ref={input} className={css.input} data-autofocus data-esc-owned={live !== null || mode !== 'nav' || many || changed ? '' : undefined}
            aria-label={shT('cell', { col: colName(f), name: row.values.name })} aria-invalid={bad || undefined}
            value={live ?? value} readOnly={locked} autoComplete="off" spellCheck={false} enterKeyHint="next"
            inputMode={f === 'hsn' ? 'numeric' : NUMERIC.has(f) ? 'decimal' : undefined}
            onChange={(e) => {
              setLive(e.target.value);
              if (mode === 'nav') setMode('type');
              if (many) setEnd(null);
            }}
            onBlur={() => { if (live !== null) commit(); setMode('nav'); }}
          />
        ) : (
          <span className={css.text} title={c === 0 ? value : undefined}>{bad ? value || '-' : show(f, value) || (locked ? '-' : '')}</span>
        )}
      </div>
    );
  };

  const undoLabel = history.length || !saved ? shT('undo') : shT('undoSave');
  const ticked = picked.size;

  return (
    <>
      <Modal
        open onClose={requestClose} title={shT('title')} subtitle={phone ? undefined : shT('sub')} size="xl" flush detent="large"
        dialogProps={{ className: css.dialog, 'data-item-sheet': true }}
        footer={
          <>
            <div className={css.status} role="status" data-sheet-status>
              {msg ? <span className={cn(msg.bad && css.badText)}>{msg.text}</span> : <span>{dirty ? counted(countCells(drafts), 'changesOne', 'changesMany') : shT('noChanges')}</span>}
              {detached > 0 && <span className={css.warnText}>{detached === 1 ? shT('detachOne') : shT('detachMany', { n: detached })}</span>}
              {badRows > 0 && (
                <span className={css.badText}>
                  <AlertTriangle size={14} aria-hidden="true" /> {counted(badRows, 'fixOne', 'fixMany')}
                  <button type="button" className="lk" onClick={() => refilter('', 'errors')}>{shT('showFix')}</button>
                </span>
              )}
            </div>
            <button type="button" className={controls.btnOutline} onClick={undo} disabled={!history.length && !saved && live === null} data-sheet-undo>
              <Undo2 size={16} aria-hidden="true" /> {undoLabel}
            </button>
            <button type="button" className={cn(controls.btnOutline, css.closeBtn)} onClick={requestClose}>{shT('close')}</button>
            <button type="button" className={controls.btnPrimary} onClick={save} disabled={ready === 0} data-sheet-save>
              <Save size={16} aria-hidden="true" /> {ready ? counted(ready, 'saveOne', 'saveMany') : shT('save')}
            </button>
          </>
        }
      >
        <div className={css.sheet} onKeyDown={onKey} onPaste={onPaste} onCopy={onCopy}>
          <div className={css.bar} data-filter-bar>
            <div className={css.search}>
              <Search size={16} aria-hidden="true" />
              <input type="search" className={controls.input} value={query} placeholder={shT('search')} aria-label={shT('search')}
                onChange={(e) => refilter(e.target.value, filter)}
                onKeyDown={(e) => {
                  if ((e.key !== 'ArrowDown' && e.key !== 'Enter') || !shown.length) return;
                  e.preventDefault();
                  setCur({ r: 0, c: 1 });
                }} />
            </div>
            <SelectField className={cn(controls.select, css.filter)} value={filter} aria-label={shT('show')} onChange={(e) => refilter(query, e.target.value as SheetFilter)}>
              {FILTERS.map((f) => <option key={f} value={f}>{shT(`f.${f}`)}</option>)}
            </SelectField>
            <span className={css.count}>{counted(shown.length, 'itemsOne', 'itemsMany')}</span>
          </div>

          <div className={css.context} data-sheet-context>
            {ticked > 0 ? (
              <>
                <strong>{shT('ticked', { n: ticked })}</strong>
                <span className={css.setRow}>
                  <SelectField className={cn(controls.select, css.setField)} value={bulkField} aria-label={shT('field')} onChange={(e) => { setBulkField(e.target.value as SheetField); setBulkValue(''); }}>
                    {BULK.map((f) => <option key={f} value={f}>{colName(f)}</option>)}
                  </SelectField>
                  {bulkField === 'tax' || bulkField === 'unit' ? (
                    <SelectField className={cn(controls.select, css.setValue)} value={bulkValue} aria-label={shT('value')} onChange={(e) => setBulkValue(e.target.value)}>
                      <option value="">{shT('choose')}</option>
                      {(bulkField === 'tax' ? gstRateOptions(today).map(String) : units).map((v) => <option key={v} value={v}>{bulkField === 'tax' ? `${v}%` : v}</option>)}
                    </SelectField>
                  ) : (
                    <input className={cn(controls.input, css.setValue)} value={bulkValue} aria-label={shT('value')} placeholder={shT('value')} inputMode={bulkField === 'hsn' ? 'numeric' : 'decimal'}
                      onChange={(e) => setBulkValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && bulkValue.trim()) setForTicked(); }} />
                  )}
                </span>
                <button type="button" className={cn(controls.btnOutline, controls.btnSm)} disabled={!bulkValue.trim()} onClick={setForTicked} data-sheet-set>
                  <Check size={14} aria-hidden="true" /> {shT('setBtn', { n: ticked })}
                </button>
                <button type="button" className={cn(controls.btnGhost, controls.btnSm)} onClick={() => setPicked(new Set())}>{shT('untick')}</button>
              </>
            ) : many && box && box.r2 > box.r1 ? (
              <>
                <span>{shT('cells', { n: boxCells })}</span>
                <button type="button" className={cn(controls.btnOutline, controls.btnSm)} onMouseDown={(e) => e.preventDefault()} onClick={fillDown} data-sheet-fill>
                  <ArrowDown size={14} aria-hidden="true" /> {shT('fill')}
                </button>
              </>
            ) : (
              <>
                <span className={css.tip}>{phone ? shT('tipPhone') : shT('tip')}</span>
                {phone && shown.length > 0 && <button type="button" className={cn(controls.btnGhost, controls.btnSm)} onClick={tickAll}>{shT('tickShown')}</button>}
              </>
            )}
          </div>

          <div ref={setScroller} className={css.scroll} role="grid" aria-label={shT('title')} aria-rowcount={shown.length + 1} aria-colcount={SHEET_FIELDS.length + 1} aria-multiselectable="true"
            tabIndex={cur ? -1 : 0} data-autofocus={cur ? undefined : ''}
            onKeyDown={(e) => {
              if (cur || e.target !== e.currentTarget || !shown.length || !['Enter', 'ArrowDown'].includes(e.key)) return;
              e.preventDefault();
              e.stopPropagation();
              setCur({ r: 0, c: 1 });
            }}>
            <div className={cn(css.row, css.head)} role="row" aria-rowindex={1}>
              <span className={css.tick} role="columnheader" aria-colindex={1}><input type="checkbox" checked={allTicked} onChange={tickAll} disabled={!shown.length} aria-label={shT('tickAll')} /></span>
              {SHEET_FIELDS.map((f, c) => <span key={f} role="columnheader" aria-colindex={c + 2} className={cn(css.th, c === 0 && css.name, NUMERIC.has(f) && css.num)}>{colName(f)}</span>)}
            </div>
            {shown.length === 0 ? (
              <div className={css.none}>
                <p>{rows.length === 0 ? shT('noItems') : filter !== 'all' && !query.trim() ? shT('noneMissing') : shT('none')}</p>
                {rows.length > 0 && <button type="button" className={cn(controls.btnOutline, controls.btnSm)} onClick={() => refilter('', 'all')}>{shT('showAll')}</button>}
              </div>
            ) : (
              <div className={css.body} role="rowgroup" style={{ height: offsets[shown.length] }}>
                {mounted.map((r) => {
                  const row = shown[r];
                  const errs = errors[row.key];
                  return (
                    <div key={row.key} role="row" aria-rowindex={r + 2} data-sheet-row={row.key} className={cn(css.item, picked.has(row.key) && css.picked)}
                      style={{ '--sheet-y': `${offsets[r]}px`, height: offsets[r + 1] - offsets[r] } as CSSProperties}>
                      <div className={css.row}>
                        <span className={css.tick} role="gridcell" aria-colindex={1}>
                          <input type="checkbox" tabIndex={-1} checked={picked.has(row.key)} aria-label={shT('tick', { name: row.values.name })} onChange={(e) => tick(r, (e.nativeEvent as MouseEvent).shiftKey)} />
                        </span>
                        {SHEET_FIELDS.map((_, c) => renderCell(row, r, c))}
                      </div>
                      {errs && <p className={css.note} role="alert"><AlertTriangle size={13} aria-hidden="true" /> <span>{errorText(row, errs)}</span></p>}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {!phone && <p className={css.hint} data-sheet-hint>{hint()}</p>}
          {phone && hint() && <p className={css.hint} data-sheet-hint>{hint()}</p>}
        </div>
      </Modal>
      <ConfirmDialog open={closing} destructive title={shT('discardTitle')} message={shT('discardMsg')} confirmLabel={shT('discard')} cancelLabel={shT('keep')} onConfirm={onClose} onClose={() => setClosing(false)} />
    </>
  );
}
