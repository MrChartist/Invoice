import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, FileDown, FolderDown } from 'lucide-react';
import { Page } from '../components/ui/Page';
import { EmptyState } from '../components/ui/EmptyState';
import { exportsState } from '../components/discover';
import { peekTable } from '../lib/storage';
import { can } from '../lib/access';
import { discoverT } from '../i18n/areas/discover-r6';
import controls from '../styles/controls.module.css';
import { CaMonthCard } from '../components/exports/CaMonthCard';
import css from '../components/exports/CaMonthCard.module.css';
import { ExportCenter } from '../components/exports/ExportCenter';
import { useT } from '../i18n';
import { expT } from '../i18n/areas/exports';
import { camT } from '../i18n/areas/ca-month';

/** Route: /exports — the month's papers for the CA in one ZIP; Tally XML, CSV registers and bundles fold below. */
export function Exports() {
  useT();
  // R6-B3: nothing to export yet — one line instead of the month card (drafts show in the card's own list).
  const state = useMemo(() => exportsState(peekTable<{ status?: string; issue_date?: string }>('invoices'), peekTable<{ date?: string }>('purchases')), []);
  const [more, setMore] = useState(false);
  return (
    <Page
      title={expT('title')}
      subtitle={expT('subtitle')}
    >
      {state === 'empty' ? (
        <EmptyState
          icon={FileDown}
          title={discoverT('exportsTitle')}
          text={discoverT('exportsText')}
          action={can('doc.create') && <Link to="/invoice" className={controls.btnPrimary} data-exports-empty>{discoverT('reportsNew')}</Link>}
        />
      ) : <CaMonthCard />}
      <details className={css.more} onToggle={(e) => setMore((v) => v || e.currentTarget.open)} data-exports-more>
        <summary>
          <FolderDown size={18} aria-hidden="true" />
          <span className={css.moreName}>{camT('more')}</span> <span className={css.moreText}>{camT('moreText')}</span>
          <ChevronDown size={18} aria-hidden="true" />
        </summary>
        {more && <ExportCenter />}
      </details>
    </Page>
  );
}

export default Exports;
