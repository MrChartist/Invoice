/**
 * R18-A2 units view: every unit with its wing, use, carpet area, construction cost, member(s), occupancy and parking;
 * filters by wing / use / occupancy; totals of area, cost and slots; the undivided-interest warning; "New unit" and a
 * unit's form in a sheet; a CSV / XLSX import (preview, all or nothing, one undo copy first; the file reader, header scoring and
 * backup load only when a file is chosen).
 */
import { useMemo, useRef, useState } from 'react';
import { Download, Ellipsis, FileUp, Pencil, Plus, Undo2 } from 'lucide-react';
import { useT } from '../../i18n';
import { hsList, hsT } from '../../i18n/areas/society-r18a';
import { localDb } from '../../lib/localDb';
import { filterUnits, memberNames, OCCUPANCIES, sortUnits, unitTotals, unitWarnings, wingsOf, type UnitFilter } from '../../lib/society/hs-units';
import { applyUnitsImport, loadUnits } from '../../lib/society/hs-units-save';
import { guessUnitColumns, planUnitsImport, UNIT_IMPORT_TEMPLATE, type UnitColumns, type UnitImportPlan, type UnitTable } from '../../lib/society/hs-units-import';
import { reloadAfterFlush } from '../../lib/storage';
import { readSocietySettings } from '../../lib/society/hs-settings';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import css from '../services-r10/desk.module.css';
import own from '../fuel/fuel.module.css';
import { Avatar } from '../ui/Avatar';
import { Menu } from '../ui/Menu';
import UnitForm from './UnitForm';
import { NoUnits, type HsViewProps } from './hs-ui';
import { SelectField } from '../ui/SelectField';
import { useAsk } from '../ui/ConfirmDialog';

export default function UnitsView({ notify, startNew }: HsViewProps) {
  const { ask, askNode } = useAsk(); // UX-C R8: the in-app confirm
  useT();
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<string | null>(startNew ? '' : null);
  const [f, setF] = useState<UnitFilter>({});
  const [imp, setImp] = useState<{ t: UnitTable; cols: UnitColumns; plan: UnitImportPlan; name: string } | null>(null);
  const [undo, setUndo] = useState(false);
  const [q, setQ] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const data = useMemo(() => {
    void tick;
    const clients = localDb.clients.getAll();
    return { units: sortUnits(loadUnits()), clients, byId: new Map(clients.map((c) => [c.id ?? '', c])), heads: readSocietySettings().heads ?? [] };
  }, [tick]);
  const err = (e: unknown) => notify((e as Error).message, 'error');
  const onFile = async (file?: File) => {
    if (!file) return;
    try {
      const [{ readFileTables }, { scoreHeader }] = await Promise.all([import('../marketplace/file-read'), import('../../lib/import-mapping')]);
      const t = (await readFileTables(file))[0]?.table;
      if (!t) throw new Error(hsT('impNoCode'));
      const cols = guessUnitColumns(t.headers, scoreHeader);
      setImp({ t, cols, name: file.name, plan: planUnitsImport(t, cols, data.units, data.clients) });
    } catch (e) { err(e); }
  };
  const runImport = async () => {
    if (!imp) return;
    try {
      const b = await import('../../lib/backup');
      const copy = await b.saveSafetySnapshot('import').catch(() => false);
      if (!copy && !(await ask({ title: hsT('imp'), message: hsT('impNoCopy'), confirmLabel: hsT('imp') }))) return;
      const r = applyUnitsImport(imp.t, imp.cols, imp.name);
      notify(hsT('impDone', { c: r.created, u: r.updated, m: r.members }), 'success');
      setUndo(copy); setImp(null); setTick((x) => x + 1);
    } catch (e) { err(e); }
  };
  const undoImport = async () => {
    try {
      const b = await import('../../lib/backup');
      const snap = await b.getSafetySnapshot();
      if (snap) { b.restoreBackup(snap.data); await b.clearSafetySnapshot(); }
      notify(hsT('impUndone')); setUndo(false); setTimeout(reloadAfterFlush, 600);
    } catch (e) { err(e); }
  };
  const template = async () => (await import('../../lib/download')).downloadText('society-units-template.csv', `${UNIT_IMPORT_TEMPLATE}\nA-101,A,residential,650,,,2400000,Asha Rao,9820012345,,owner,,1,,\n`, 'text/csv');
  if (imp) {
    const p = imp.plan;
    return (
      <section className={desk.stack} data-hs-import>
        <p className={controls.hint} data-hs-import-sum>{hsT('impSum', { c: p.create, u: p.update, e: p.errors, m: p.newMembers.join(', ') || '0' })}</p>
        <ul className={css.sheet}>
          {p.rows.slice(0, 50).map((r) => <li key={r.line} className={css.row} data-hs-import-row={r.code}><span className={css.who}><strong>{r.code || '-'}{r.owner?.name ? ` · ${r.owner.name}` : ''}</strong><span>{hsT('row')} {r.line}{r.error || r.warning ? <> · <span className={r.error ? css.alert : undefined}>{r.error ?? r.warning}</span></> : null}</span></span></li>)}
        </ul>
        {p.errors > 0 && <p className={controls.hint}>{hsT('impFix')}</p>}
        <div className={css.tools}>
          <button type="button" className={controls.btnPrimary} disabled={p.errors > 0 || !p.rows.length} onClick={() => void runImport()} data-hs-import-go>{hsT('impGo')}</button>
          <button type="button" className={controls.btnOutline} onClick={() => setImp(null)}>{hsT('cancel')}</button>
        </div>
      </section>
    );
  }
  const form = open !== null && <UnitForm key={open} unit={data.units.find((u) => u.id === open)} units={data.units} clients={data.clients} heads={data.heads} notify={notify} onClose={() => setOpen(null)} onDone={() => { setTick((t) => t + 1); setOpen(null); }} />;
  const picker = <input ref={file} type="file" accept=".csv,.xlsx" hidden onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ''; }} data-hs-import-file />;
  if (!data.units.length) return <><NoUnits onNew={() => setOpen('')} extra={<><button type="button" className={controls.btnOutline} onClick={() => file.current?.click()}><FileUp size={16} aria-hidden="true" /> {hsT('imp')}</button><button type="button" className={controls.btnGhost} onClick={() => void template()}>{hsT('impTpl')}</button></>} />{picker}{form}{askNode}</>;
  const shown = filterUnits(data.units, f).filter((u) => `${u.code} ${memberNames(u, data.byId).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()));
  const tot = unitTotals(shown);
  const wings = wingsOf(data.units);
  const let_ = shown.filter((u) => u.occupancy === 'tenant').length;
  return (
    <>
      <dl className={css.figures} data-hs-totals={tot.carpet}>
        <div><dt>{hsT('units')}</dt><dd>{shown.length}</dd></div>
        <div><dt>{hsT('carpet')}</dt><dd>{tot.carpet.toLocaleString('en-IN')}</dd></div>
        <div><dt>{hsT('letOut')}</dt><dd>{let_}</dd></div>
        <div><dt>{hsT('parking')}</dt><dd>{tot.slots}</dd></div>
      </dl>
      {unitWarnings(data.units).map((w) => <p key={w} className={css.next}><span className={css.alert}>{w}</span></p>)}
      <div className={css.tools}>
        <input type="search" className={`${controls.input} ${css.find}`} value={q} placeholder={hsT('find')} aria-label={hsT('find')} onChange={(e) => setQ(e.target.value)} />
        {wings.length > 1 && <span style={{ flex: '0 1 9rem' }}><SelectField className={controls.select} aria-label={hsT('wing')} value={f.wing ?? ''} onChange={(e) => setF({ ...f, wing: e.target.value || undefined })}><option value="">{hsT('wing')}: {hsT('all')}</option>{wings.map((w) => <option key={w} value={w}>{hsT('wing')} {w}</option>)}</SelectField></span>}
        <span className={css.gap} />
        <Menu label={hsT('more')} trigger={<Ellipsis size={18} aria-hidden="true" />} triggerLabel={hsT('more')} triggerClassName="btn ghost icon" items={[
          { label: hsT('imp'), icon: <FileUp size={16} />, onSelect: () => file.current?.click() },
          { label: hsT('impTpl'), icon: <Download size={16} />, onSelect: () => void template() },
          ...(undo ? [{ label: hsT('impUndo'), icon: <Undo2 size={16} />, onSelect: () => void undoImport() }] : []),
        ]} />
        <button type="button" className={controls.btnPrimary} onClick={() => setOpen('')} data-hs-new-unit><Plus size={16} aria-hidden="true" /> {hsT('newUnit')}</button>
      </div>
      <div className={own.chips} role="group" aria-label={hsT('occupancy')}>
        {[undefined, ...OCCUPANCIES].map((o) => <button key={o ?? ''} type="button" className="chip" aria-pressed={f.occupancy === o} onClick={() => setF({ ...f, occupancy: o })}>{o ? hsList('occs', OCCUPANCIES, o) : hsT('all')}</button>)}
      </div>
      {shown.length === 0 ? <p className={css.none}>{hsT('noMatch')}</p> : (
        <ul className={css.sheet} data-hs-units>
          {shown.map((u) => {
            const who = memberNames(u, data.byId).join(', ');
            return (
              <li key={u.id} className={css.row} data-hs-unit={u.code}>
                <Avatar name={who || u.code} size={32} />
                <span className={css.who}><strong>{u.code}{who ? ` · ${who}` : ''}</strong><span>{[who ? '' : hsT('noMember'), u.carpet_area ? hsT('areaN', { n: u.carpet_area }) : '', hsList('occs', OCCUPANCIES, u.occupancy), u.parking.length ? hsT('slotsN', { n: u.parking.length }) : '', u.status === 'closed' ? hsT('closed') : ''].filter(Boolean).join(' · ')}</span></span>
                <button type="button" className="btn ghost sm icon" onClick={() => setOpen(u.id)} aria-label={`${hsT('edit')}: ${u.code}`} title={hsT('edit')} data-hs-open-unit={u.code}><Pencil size={18} aria-hidden="true" /></button>
              </li>
            );
          })}
        </ul>
      )}
      {picker}{form}{askNode}
    </>
  );
}
