/** R18: the UI bits the Society desk views share (props, a labelled field). */
import type { ReactNode } from 'react';
import { Building2 } from 'lucide-react';
import { hsT } from '../../i18n/areas/society-r18a';
import controls from '../../styles/controls.module.css';
import desk from '../services-r10/services.module.css';
import { EmptyState } from '../ui/EmptyState';

export type Notify = (message: string, tone?: 'success' | 'error' | 'info') => void;
/** `startNew`: the units view opens on an empty unit form (from another view's empty state). */
export interface HsViewProps { notify: Notify; startNew?: boolean; onNewUnit?: () => void }

/** No units yet: the one next step of the whole desk. `extra` = the import buttons (units view only). */
export const NoUnits = ({ onNew, extra }: { onNew: () => void; extra?: ReactNode }) => (
  <EmptyState icon={Building2} title={hsT('none')} action={
    <div className={desk.choices}><button type="button" className={controls.btnPrimary} onClick={onNew} data-hs-new-unit>{hsT('newUnit')}</button>{extra}</div>
  } />
);

export const Field = ({ label, children }: { label: string; children: ReactNode }) => <label className={controls.field}><span className={controls.label}>{label}</span>{children}</label>;
