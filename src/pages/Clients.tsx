import { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BellRing, Download, FileUp, Globe, Mail, MapPin, MessageCircle, Pencil, Phone, Plus, Scale, Search, Send, Trash2, UserPlus, Users } from 'lucide-react';
import { ImportWizard } from '../components/import/ImportWizard';
import { Page } from '../components/ui/Page';
import page from '../styles/page.module.css';
import { EmptyState } from '../components/ui/EmptyState';
import { EmptyActions, HeaderActions, RowActions } from '../components/ui/HeaderActions';
import { Avatar } from '../components/ui/Avatar';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { useToast } from '../components/ui/useToast';
import { useT } from '../i18n';
import '../i18n/en-pages'; // page strings (5.4)
import { salesT } from '../i18n/areas/sales';
import { khataT } from '../i18n/areas/khata';
import { ClientFormModal } from '../components/modals/ClientFormModal';
import { partyKey } from '../lib/shop-mode';
import { localDb } from '../lib/localDb';
import { can } from '../lib/access';
import { isRevenueDoc } from '../lib/stats';
import { ADVANCES_TABLE, advanceBalance } from '../lib/advance-tax';
import { getTable } from '../lib/storage';
import type { AdvanceRecord } from '../types/advances';
import { formatCurrency, todayInput } from '../lib/utils';
import type { Client } from '../types/invoice';
import { loadKhataReport } from '../lib/khata-actions';
import { messageLangOf } from '../lib/message-langs';
import { currenciesIn } from '../lib/receivables';
import { buildWhatsAppStatement, foreignBalances, khataRows, khataTotals, sortKhataRows, type KhataRow, type KhataSort } from '../lib/khata';
import { whatsappLink } from '../lib/share';
import controls from '../styles/controls.module.css';
import surface from '../styles/surface.module.css';
import styles from './Clients.module.css';
import { receivableTotal } from '../lib/rcm';
import { clientsCsv, contactSearchFields } from '../lib/contacts';
import { downloadText } from '../lib/download';
import { s2T } from '../i18n/areas/sales-r2';
import { svcT } from '../i18n/areas/service-r3';
import { loadQuietSettings, quietCustomers } from '../lib/quiet-customers';
import { DOC_DEFAULT_COLUMNS, docDefaultsToCells } from '../lib/party-defaults'; // R3-B5 CSV columns
import { useListKeys } from '../lib/keys/use-list-keys'; // R20-D5
import { SelectField } from '../components/ui/SelectField';
import { defineArea } from '../i18n/area';
// R4-C4: "Deleted · Undo" for deletes on this page (restores from the recycle bin) — lazy.
const UndoDeleted = lazy(() => import('../components/trust/UndoDeleted'));
const ScreenTip = lazy(() => import('../components/help/ScreenTip')); // R6-A6 one-time tip

// Daily khata loop (8A): the quick ₹ Received / ₹ Given sheet and the reminder queue load on first use.
const QuickEntrySheet = lazy(() => import('../components/khata/QuickEntrySheet'));
const RemindQueue = lazy(() => import('../components/khata/RemindQueue'));
// PWA shortcut "Payment in" (`/clients?pay=1`, 8E wiring): pick the party, then the ₹ Received sheet.
const PartyPicker = lazy(() => import('../components/khata/PartyPicker'));
// R3-B7: customers gone quiet (chip + report).
const QuietCustomers = lazy(() => import('../components/clients/QuietCustomers'));

/** UX-C lane B: words new to this page. */
const clT = defineArea({ sortBy: 'Sort by' } as const, { sortBy: 'क्रम' });

export function Clients() {
  const { notify, toastNode } = useToast();
  const { t } = useT();
  const navigate = useNavigate();
  // Local roles (6.21): a viewer can look clients up but not change them.
  const edit = can('master.edit');
  const canReceive = can('payment.record');
  const canGive = can('doc.create');
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [sort, setSort] = useState<KhataSort>('balance');
  const [editing, setEditing] = useState<Client | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<Client | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [entry, setEntry] = useState<{ mode: 'received' | 'given'; row: KhataRow } | null>(null);
  const [queue, setQueue] = useState<'overdue' | 'balance' | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();
  const [picking, setPicking] = useState(() => searchParams.get('pay') === '1' && canReceive);
  const [quietOnly, setQuietOnly] = useState(() => searchParams.get('quiet') === '1'); // R3-B7
  useEffect(() => {
    if (searchParams.get('pay') !== '1') return;
    const next = new URLSearchParams(searchParams);
    next.delete('pay');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // `/clients?new=1` (from the command palette) opens the add dialog directly;
  // `/clients?edit=<id>` (from the TDS register) opens that client's editor.
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (edit && (searchParams.get('new') === '1' || editId)) {
      setEditing(editId ? localDb.clients.getById(editId) ?? null : null);
      setFormOpen(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams, edit]);

  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clients = useMemo(() => localDb.clients.getAll(), [version]);
  const sender = useMemo(() => localDb.settings.activeProfile(), []);

  // Balance per party (8.1): the receivables ledger incl. opening bills, credit notes and advances.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const khata = useMemo(() => loadKhataReport(), [version]);
  const report = khata.report;
  // PENDING 50: balances in other currencies (export parties) as a second line; links to Receivables in that currency.
  const foreign = useMemo(() => foreignBalances(khata.input, currenciesIn(khata.input.invoices)), [khata]);
  const rows = useMemo(() => khataRows(clients, report), [clients, report]);
  const totals = useMemo(() => khataTotals(rows), [rows]);
  // `/clients?receive=<id>` (Ctrl+K → "Payment in: Ramesh") opens the receipt sheet on that customer.
  useEffect(() => {
    const id = searchParams.get('receive');
    if (!id) return;
    const row = rows.find((r) => r.client?.id === id);
    if (row && canReceive) setEntry({ mode: 'received', row });
    setSearchParams({}, { replace: true });
  }, [searchParams, setSearchParams, rows, canReceive]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const quietCount = useMemo(() => quietCustomers(localDb.invoices.getAll(), clients, loadQuietSettings(), todayInput()).length, [clients, version, quietOnly]);

  // Billed per client, keyed by lower-cased name (invoices snapshot the client).
  const billed = useMemo(() => {
    const map = new Map<string, { total: number; count: number }>();
    for (const inv of localDb.invoices.getAll()) {
      const key = inv.client?.name?.trim().toLowerCase();
      if (!key || !isRevenueDoc(inv)) continue;
      const row = map.get(key) ?? { total: 0, count: 0 };
      row.total += receivableTotal(inv);
      row.count += 1;
      map.set(key, row);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  // Unadjusted advances (5.3) per client id and lower-cased name.
  const advanceOpen = useMemo(() => {
    const map = new Map<string, number>();
    const advances = getTable<AdvanceRecord>(ADVANCES_TABLE);
    if (!advances.length) return map;
    const payments = localDb.payments.getAll();
    const invoices = localDb.invoices.getAll();
    for (const a of advances) {
      const open = advanceBalance(a, payments, invoices).open;
      if (open <= 0.004) continue;
      const key = a.client?.id || `name:${(a.client?.name ?? '').trim().toLowerCase()}`;
      map.set(key, (map.get(key) ?? 0) + open);
    }
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = q
      ? rows.filter(({ client: c }) => c && [c.name, c.company, c.email, c.phone, c.city, c.gstin, c.pan, c.tan, ...contactSearchFields(c)].some((f) => f?.toLowerCase().includes(q)))
      : rows;
    if (overdueOnly) list = list.filter((r) => r.overdue > 0.004);
    return sortKhataRows(list, sort);
  }, [rows, query, overdueOnly, sort]);

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };
  const openEdit = (c: Client) => {
    setEditing(c);
    setFormOpen(true);
  };
  // R20-D5 (Tally keys): ↑ ↓ move, Enter edits the party, Alt+D = the row's Delete button.
  const list = useListKeys(filtered.length, (i) => edit && openEdit(filtered[i].client!), { del: (i) => edit && setDeleting(filtered[i].client!) });

  return (
    <Page
      title={t(partyKey(localDb.settings.get()))}
      subtitle={salesT('cl.subtitle', { n: clients.length })}
      actions={
        // UX-L7: one primary (Add customer) + "More actions" for import, the CSV list and (UX-C B3) the reminders.
        <HeaderActions
          primary={edit && (
            <button type="button" className={controls.btnPrimary} onClick={openAdd}>
              <Plus size={16} /> {salesT('cl.add')}
            </button>
          )}
          more={[
            clients.length > 0 && { label: khataT('remindAll'), icon: <BellRing size={16} />, onSelect: () => setQueue('overdue'), disabled: totals.overdueParties === 0,
              title: totals.overdueParties ? khataT('overdueParties', { n: totals.overdueParties, amount: formatCurrency(totals.overdue, 'INR') }) : khataT('noOverdue'), attrs: { 'data-remind-all': true } },
            clients.length > 0 && { label: khataT('sendBalances'), icon: <Send size={16} />, onSelect: () => setQueue('balance'), disabled: totals.youGet <= 0, attrs: { 'data-send-balances': true } },
            edit && { label: salesT('cl.import'), icon: <FileUp size={16} />, onSelect: () => setImportOpen(true), separator: clients.length > 0 },
            // R2-B4: client list with the first contact / address columns (the import reads them back).
            edit && { label: s2T('exportCsv'), icon: <Download size={16} />, disabled: !clients.length, attrs: { 'data-clients-csv': true },
              onSelect: () => downloadText('clients.csv', clientsCsv(clients, { headers: DOC_DEFAULT_COLUMNS, cells: (c) => docDefaultsToCells(c.doc_defaults) }), 'text/csv') },
          ]}
        />
      }
      notices={<Suspense fallback={null}><ScreenTip id="clients" /></Suspense>}
    >

      {clients.length > 0 && (
        <section className={`${surface.card} ${styles.khata}`} aria-label={khataT('colBalance')}>
          <div className={styles.totals}>
            <div className={styles.total}>
              <span className={styles.totalLabel}>{khataT('youGet')}</span>
              <strong className={totals.youGet > 0.004 ? styles.get : styles.zero} data-you-get>{formatCurrency(totals.youGet, 'INR')}</strong>
            </div>
            <div className={styles.total}>
              <span className={styles.totalLabel}>{khataT('youGive')}</span>
              <strong className={totals.youGive > 0.004 ? styles.give : styles.zero} data-you-give>{formatCurrency(totals.youGive, 'INR')}</strong>
            </div>
          </div>
        </section>
      )}

      {quietOnly && (
        <Suspense fallback={null}>
          <QuietCustomers clients={clients} notify={notify} />
        </Suspense>
      )}

      <section className={surface.card}>
        {/* UX-C R5: search, the on / off chips, then the labelled sort. */}
        <div className={styles.toolbar} data-filter-bar>
          <label className={styles.search}>
            <Search size={16} />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={salesT('cl.searchPh')}
              aria-label={salesT('cl.searchAria')}
            />
          </label>
          <div className={styles.filters}>
            <button type="button" className={overdueOnly ? styles.chipOn : styles.chip} aria-pressed={overdueOnly} onClick={() => setOverdueOnly((v) => !v)}>
              {khataT('overdueOnly')}{totals.overdueParties > 0 ? ` · ${totals.overdueParties}` : ''}
            </button>
            <button type="button" className={quietOnly ? styles.chipOn : styles.chip} aria-pressed={quietOnly} onClick={() => setQuietOnly((v) => !v)} data-quiet-chip>
              {svcT('quiet')}{quietCount > 0 ? ` · ${quietCount}` : ''}
            </button>
            <label className={styles.sort}>
              <span className={styles.sortLabel}>{clT('sortBy')}</span>
              <SelectField className={controls.select} value={sort} onChange={(e) => setSort(e.target.value as KhataSort)}>
                <option value="balance">{khataT('sortBalance')}</option>
                <option value="overdue">{khataT('sortOverdue')}</option>
                <option value="name">{khataT('sortName')}</option>
              </SelectField>
            </label>
          </div>
        </div>

        {clients.length === 0 ? (
          <EmptyState
            icon={UserPlus}
            title={t('list.clientsEmptyTitle')}
            text={t('list.clientsEmptyText')}
            action={
              <EmptyActions help="clients" data-clients-empty>
                {edit && (
                  <button type="button" className={controls.btnPrimary} onClick={openAdd}>
                    <Plus size={16} /> {t('list.clientsAddFirst')}
                  </button>
                )}
                {edit && (
                  <button type="button" className={controls.btnOutline} onClick={() => setImportOpen(true)}>
                    <FileUp size={16} /> {salesT('cl.import')}
                  </button>
                )}
              </EmptyActions>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState icon={Users} title={t('common.noMatches')} text={t('common.tryOtherSearch')} />
        ) : (
          <div className={`${surface.tableWrap} ${page.scroller}`}>
            <table className={`${surface.table} ${styles.directory}`}>
              <thead>
                <tr>
                  <th>{salesT('cl.colClient')}</th>
                  <th data-priority="2">{salesT('cl.colContact')}</th>
                  <th data-priority="3">{salesT('cl.colLocation')}</th>
                  <th data-priority="3">{salesT('cl.colGstin')}</th>
                  <th className={surface.numeric}>{khataT('colBalance')}</th>
                  <th aria-label={salesT('actions')} />
                </tr>
              </thead>
              <tbody id={list.bodyId}>
                {filtered.map((row, i) => {
                  const c = row.client!;
                  const b = billed.get(c.name?.trim().toLowerCase() ?? '');
                  const adv = (c.id ? advanceOpen.get(c.id) : 0) || advanceOpen.get(`name:${c.name.trim().toLowerCase()}`) || 0;
                  const waHref = row.party ? whatsappLink(c.phone, buildWhatsAppStatement({ sender, party: row.party, lang: messageLangOf(c) })) : null;
                  return (
                    <tr key={c.id ?? c.name} data-client-row={c.name} {...list.row(i)}>
                      <td className={styles.cWho} data-col="name">
                        <div className={styles.who}>
                          <Avatar name={c.name} size={34} square />
                          <div>
                            <div className={styles.name} title={c.name}>{c.name}</div>
                            {c.company && c.company.trim() !== c.name.trim() && <div className={`${styles.sub} ${styles.oneLine}`}>{c.company}</div>}
                            {(c.phone || c.email) && <div className={`${surface.foldP2} ${styles.sub} ${styles.oneLine}`}>{c.phone || c.email}</div>}
                            {(c.city || c.gstin) && (
                              <div className={`${surface.foldP3} ${styles.where} ${styles.sub} ${styles.oneLine}`}>{[c.city, c.gstin].filter(Boolean).join(' · ')}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className={styles.cContact} data-priority="2" data-empty={!c.email && !c.phone ? 'true' : undefined}>
                        <div className={styles.contact}>
                          {c.email ? (
                            <span>
                              <Mail size={12} /> {c.email}
                            </span>
                          ) : null}
                          {c.phone ? (
                            <span>
                              <Phone size={12} /> {c.phone}
                            </span>
                          ) : null}
                          {!c.email && !c.phone && !c.contacts?.length && <span className={styles.sub}>-</span>}
                          {c.contacts?.length ? <span className={styles.sub}>{s2T('c.nContacts', { n: c.contacts.length })}</span> : null}
                        </div>
                      </td>
                      <td className={styles.cLoc} data-priority="3" data-empty={!c.city && !c.state ? 'true' : undefined}>
                        {c.city || c.state ? (
                          <span className={styles.contact}>
                            <span>
                              <MapPin size={12} /> {[c.city, c.state].filter(Boolean).join(', ')}
                            </span>
                          </span>
                        ) : (
                          <span className={styles.sub}>-</span>
                        )}
                      </td>
                      <td className={`${surface.mono} ${styles.cGst}`} data-priority="3" data-col="id" data-empty={!c.gstin && !c.pan && !c.tan ? 'true' : undefined}>
                        {c.gstin || (!c.pan && !c.tan && <span className={styles.sub}>-</span>)}
                        {(c.pan || c.tan) && (
                          <div className={styles.sub}>{[c.pan && `PAN ${c.pan}`, c.tan && `TAN ${c.tan}`].filter(Boolean).join(' · ')}</div>
                        )}
                      </td>
                      <td className={`${surface.numeric} ${styles.cBilled}`} data-col="num">
                        <span className={row.kind === 'collect' ? styles.collect : row.kind === 'advance' ? styles.advance : styles.settled} data-balance={row.net}>
                          {row.kind === 'collect'
                            ? khataT('toCollect', { amount: formatCurrency(row.net, 'INR') })
                            : row.kind === 'advance'
                              ? khataT('advance', { amount: formatCurrency(-row.net, 'INR') })
                              : khataT('settled')}
                        </span>
                        {(foreign.get(row.key) ?? []).map((f) => (
                          <div key={f.currency} className={styles.sub} data-foreign-balance={f.currency}>
                            <Link to={`/receivables?tab=statements&party=${encodeURIComponent(row.key)}&cur=${f.currency}`}>
                              {khataT(f.net > 0 ? 'alsoCollect' : 'alsoAdvance', { amount: formatCurrency(Math.abs(f.net), f.currency) })}
                            </Link>
                          </div>
                        ))}
                        {row.overdue > 0.004 && (
                          <div className={styles.overdue}>{/* All of it is overdue: the amount is on the line above. */}
                            {khataT(Math.abs(row.overdue - row.net) < 0.005 ? 'overdueAll' : 'overdueLine', { amount: formatCurrency(row.overdue, 'INR'), n: row.oldestOverdueDays })}</div>
                        )}
                        {b && (
                          <div className={styles.sub}>
                            {formatCurrency(b.total)} · {b.count === 1 ? salesT('cl.invoicesOne') : salesT('cl.invoicesMany', { n: b.count })}
                          </div>
                        )}
                        {adv > 0 && (
                          <div className={styles.sub}>
                            <Link to={`/receivables?tab=advances&party=${encodeURIComponent(c.id ?? `name:${c.name.trim().toLowerCase()}`)}`}>{salesT('cl.advance', { amount: formatCurrency(adv) })}</Link>
                          </div>
                        )}
                      </td>
                      <td className={styles.cAct}>
                        {/* UX-C R7: "₹ Received" stays in the row; the rest sits in the "⋯" menu, Delete last and red. */}
                        <RowActions
                          label={`${salesT('actions')}: ${c.name}`}
                          primary={canReceive && (
                            <button type="button" className={`btn sm ${styles.money}`}
                              onClick={() => setEntry({ mode: 'received', row })} aria-label={khataT('receivedFrom', { name: c.name })} title={khataT('receivedFrom', { name: c.name })}>
                              {khataT('received')}
                            </button>
                          )}
                          more={[
                            canGive && { label: khataT('given'), onSelect: () => setEntry({ mode: 'given', row }), title: khataT('givenTo', { name: c.name }) },
                            !!waHref && { label: khataT('waStatement'), icon: <MessageCircle size={16} />, onSelect: () => void window.open(waHref, '_blank', 'noopener,noreferrer'), attrs: { 'data-wa-statement': waHref } },
                            { label: salesT('cl.statement'), icon: <Scale size={16} />, onSelect: () => navigate(`/receivables?tab=statements&party=${encodeURIComponent(row.key)}`) },
                            !!row.party && { label: khataT('webPage'), icon: <Globe size={16} />, onSelect: () => navigate(`/receivables?tab=statements&party=${encodeURIComponent(row.key)}&web=1`), attrs: { 'data-statement-web-row': true } },
                            edit && { label: salesT('edit'), icon: <Pencil size={16} />, onSelect: () => openEdit(c), separator: true },
                            edit && { label: salesT('delete'), icon: <Trash2 size={16} />, destructive: true, onSelect: () => setDeleting(c), attrs: { 'data-row-delete': true } },
                          ]}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {entry && entry.row.client && (
        <Suspense fallback={null}>
          <QuickEntrySheet
            mode={entry.mode}
            client={entry.row.client}
            party={entry.row.party}
            onClose={() => setEntry(null)}
            onSaved={(message) => {
              setVersion((v) => v + 1);
              notify(message);
            }}
          />
        </Suspense>
      )}
      {picking && (
        <Suspense fallback={null}>
          <PartyPicker
            rows={rows}
            onClose={() => setPicking(false)}
            onPick={(row) => {
              setPicking(false);
              setEntry({ mode: 'received', row });
            }}
          />
        </Suspense>
      )}
      {queue && (
        <Suspense fallback={null}>
          <RemindQueue kind={queue} onClose={() => setQueue(null)} onChanged={() => setVersion((v) => v + 1)} />
        </Suspense>
      )}
      <ImportWizard
        open={importOpen}
        kind="clients"
        onClose={() => setImportOpen(false)}
        onDone={() => {
          setVersion((v) => v + 1);
          notify(salesT('cl.imported'));
        }}
      />
      <ClientFormModal
        open={formOpen}
        client={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(c, isNew) => {
          setVersion((v) => v + 1);
          notify(salesT(isNew ? 'cl.added' : 'cl.updated', { name: c.name }));
        }}
      />
      <ConfirmDialog
        open={!!deleting}
        destructive
        title={salesT('cl.deleteTitle')}
        message={salesT('cl.deleteMsg', { name: deleting?.name ?? '' })}
        confirmLabel={salesT('cl.deleteConfirm')}
        onConfirm={() => {
          if (deleting?.id) localDb.clients.remove(deleting.id);
          setVersion((v) => v + 1);
          notify(salesT('cl.deleted'));
        }}
        onClose={() => setDeleting(null)}
      />
      {toastNode}
      <Suspense fallback={null}><UndoDeleted /></Suspense>
    </Page>
  );
}
