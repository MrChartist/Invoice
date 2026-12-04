import { useEffect, useState } from 'react';
import { History, Download, Package, Trash2 } from 'lucide-react';
import { deleteView, loadPackSchedule, loadViews, previousMonth, savePackSchedule, saveView, type PackSchedule, type SavedView } from '../../lib/report-views';
import { periodForPreset, type Period, type PeriodPreset } from '../../lib/books';
import type { ReportPrefs } from '../../lib/report-prefs';
import { localDayOf } from '../../lib/dates';
import { downloadBlob } from '../../lib/download';
import { cn, formatDate } from '../../lib/utils';
import { useT } from '../../i18n';
import { uxT } from '../../i18n/areas/invoicing-ux';
import controls from '../../styles/controls.module.css';
import ux from './ux.module.css';
import { DateField } from '../ui/DateField';
import { SelectField } from '../ui/SelectField';
import { Modal } from '../ui/Modal';
import { useAsk } from '../ui/ConfirmDialog';

const isFolderBackupSupported = () => typeof window !== 'undefined' && typeof (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker === 'function';

export interface ViewState {
  route: string;
  tab: string;
  preset: PeriodPreset;
  period: Period;
  prefs?: Record<string, ReportPrefs>;
}

/**
 * 8.109 saved report views (name + tab + period + F12 options, device-local) and month-end packs
 * (one ZIP of P&L, balance sheet, ageing and GSTR-1 / 3B papers; optional monthly schedule that the
 * bell offers — and writes to the backup folder — on the first open after the chosen day).
 */
export function ReportViewsBar({ current, onApply, initialViewId, openPacks, initialMonth, open, onClose }: {
  current: ViewState;
  onApply: (v: SavedView) => void;
  initialViewId?: string | null;
  openPacks?: boolean;
  initialMonth?: string | null;
  /** UX-C: the views live in a dialog opened from "More actions → Saved views"; nothing sits on the page at rest. */
  open: boolean;
  onClose: () => void;
}) {
  useT();
  const [views, setViews] = useState<SavedView[]>(() => loadViews());
  const [name, setName] = useState('');
  const [packs, setPacks] = useState(!!openPacks);
  const [month, setMonth] = useState(() => initialMonth && /^\d{4}-\d{2}$/.test(initialMonth) ? initialMonth : previousMonth(localDayOf(new Date())));
  const [sched, setSched] = useState<PackSchedule>(() => loadPackSchedule());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!initialViewId) return;
    const v = loadViews().find((x) => x.id === initialViewId);
    if (v) onApply(v);
    // Apply a linked view once, on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialViewId]);

  const mine = views.filter((v) => v.route === current.route);
  const save = () => {
    try {
      setViews(saveView({ name, route: current.route, tab: current.tab, preset: current.preset, period: current.preset === 'custom' ? current.period : undefined, prefs: current.prefs }));
      setName('');
      setMsg(uxT('rvSaved'));
    } catch (err) {
      setMsg((err as Error).message);
    }
  };
  // UX-C R8: deleting a saved view asks first (the in-app confirm, the act named on the button).
  const { ask, askNode } = useAsk();
  const remove = async (v: SavedView) => {
    const act = uxT('rvDelete', { name: v.name });
    const p = v.period ?? periodForPreset(v.preset);
    if (await ask({ title: `${act}?`, message: `${formatDate(p.start)} – ${formatDate(p.end)}`, confirmLabel: act, destructive: true })) setViews(deleteView(v.id));
  };
  const download = async (kind: 'zip' | 'pdf' = 'zip') => {
    setBusy(true);
    setMsg('');
    try {
      // PENDING 49: the same pack as one PDF (html-to-image + jspdf, lazy).
      const { name: file, blob } = kind === 'pdf'
        ? await (await import('../../lib/report-pack-pdf')).buildPackPdf(month)
        : await (await import('../../lib/report-pack')).buildPackZip(month);
      downloadBlob(file, blob);
      if (month === previousMonth(localDayOf(new Date())) && sched.day) {
        const next = { ...sched, lastMonth: month };
        savePackSchedule(next);
        setSched(next);
      }
      setMsg(uxT('rvPackDone', { file }));
    } catch (err) {
      setMsg((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setSchedule = (patch: Partial<PackSchedule>) => {
    const next = { ...sched, ...patch };
    savePackSchedule(next);
    setSched(next);
  };

  return (
    <Modal open={open} onClose={onClose} title={<><History size={16} aria-hidden="true" /> {uxT('rvTitle')}</>} size="md" dialogProps={{ 'data-report-views': true }}>
      <div className={ux.box}>
        <div className={ux.row}>
          {mine.map((v) => (
            <span key={v.id} className={ux.chip}>
              <button type="button" className={ux.linkBtn} onClick={() => { onApply(v); onClose(); }} title={v.preset === 'custom' && v.period ? `${v.period.start} – ${v.period.end}` : v.preset}>{v.name}</button>
              <button type="button" className={cn(controls.btnIcon, controls.btnSm)} aria-label={uxT('rvDelete', { name: v.name })} onClick={() => void remove(v)} data-view-delete><Trash2 size={14} /></button>
            </span>
          ))}
          <input className={cn(controls.input, ux.narrow)} value={name} onChange={(e) => setName(e.target.value)} placeholder={uxT('rvName')} aria-label={uxT('rvName')} onKeyDown={(e) => e.key === 'Enter' && name.trim() && save()} />
          <button type="button" className={cn(controls.btnOutline, controls.btnSm)} disabled={!name.trim()} onClick={save}>{uxT('rvSave')}</button>
          <button type="button" className={cn(controls.btnGhost, controls.btnSm)} aria-expanded={packs} onClick={() => setPacks((p) => !p)}><Package size={14} /> {uxT('rvPacks')}</button>
        </div>
        {packs && (
          <div className={ux.row} data-report-packs>
            <label className={controls.field}>
              <span className={controls.label}>{uxT('rvMonth')}</span>
              <DateField mode="month" className={controls.input} value={month} max={localDayOf(new Date()).slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} />
            </label>
            <button type="button" className={cn(controls.btnPrimary, controls.btnSm)} disabled={busy} onClick={() => void download()} data-pack-download>
              <Download size={14} /> {busy ? uxT('rvBuilding') : uxT('rvDownload')}
            </button>
            <button type="button" className={cn(controls.btnOutline, controls.btnSm)} disabled={busy} onClick={() => void download('pdf')} data-pack-pdf>
              <Download size={14} /> {uxT('rvDownloadPdf')}
            </button>
            <label className={controls.field}>
              <span className={controls.label}>{uxT('rvSchedule')}</span>
              <SelectField className={controls.select} value={sched.day} onChange={(e) => setSchedule({ day: Number(e.target.value) })}>
                <option value={0}>{uxT('rvOff')}</option>
                {[1, 2, 3, 5, 7, 10].map((d) => <option key={d} value={d}>{uxT('rvDay', { n: d })}</option>)}
              </SelectField>
            </label>
            {sched.day > 0 && isFolderBackupSupported() && (
              <label className={controls.check}>
                <input type="checkbox" checked={sched.autoFolder} onChange={(e) => setSchedule({ autoFolder: e.target.checked })} /> {uxT('rvAutoFolder')}
              </label>
            )}
            <p className={ux.muted}>{uxT('rvPackHint')}</p>
          </div>
        )}
        {msg && <p className={ux.muted} role="status">{msg}</p>}
      </div>
      {askNode}
    </Modal>
  );
}

export default ReportViewsBar;
