import type { ReactNode } from 'react';
import { PageHead } from './Page';

export interface PageHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}

/**
 * Kept for older imports: the header row of `<Page>` (same height, position and weight on every route). Its actions
 * follow UX-L7: at most one primary button plus `HeaderActions`' "More actions" menu (`./HeaderActions`, a separate
 * module so the editor's header does not pull the menu in).
 */
export function PageHeader(props: PageHeaderProps) {
  return <PageHead {...props} />;
}
