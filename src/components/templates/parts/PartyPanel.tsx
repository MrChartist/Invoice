import type { ReactNode } from 'react';
import { cn } from '../../../lib/utils';
import { stateByCode } from '../../../lib/india-states';
import { DOCUMENT_LABELS, type InvoiceRecord } from '../../../types/invoice';
import { usePaper } from '../paper-context';
import styles from '../invoice-paper.module.css';
import { AttentionLine } from './AttentionLine';
import { posText } from '../paper-helpers';

interface PartyPanelProps {
  invoice: InvoiceRecord;
  /** Minimal/Swiss templates drop the panel background. */
  plain?: boolean;
  /** Letterhead prints the dates in its own summary strip. */
  skipDates?: boolean;
}

function MetaRow({ label, value }: { label: ReactNode; value?: string }) {
  if (!value) return null;
  return (
    <>
      <span className={styles.metaKey}>{label}</span>
      <span className={styles.metaVal}>{value}</span>
    </>
  );
}

/** "Bill to" party plus the document's key dates and GST context. */
export function PartyPanel({ invoice, plain, skipDates }: PartyPanelProps) {
  const { t, date, show } = usePaper();
  const c = invoice.client;
  const isQuote = invoice.doc_type === 'QUOTATION';
  const placeOfSupply = posText(invoice.place_of_supply);
  const cityLine = [c.city, c.zip].filter(Boolean).join(' ');
  const ship = invoice.ship_to && (invoice.ship_to.address || invoice.ship_to.name) ? invoice.ship_to : null;
  const shipState = ship?.state_code ? stateByCode(ship.state_code)?.name : '';

  return (
    <section className={cn(plain ? styles.partiesPlain : styles.parties)}>
      <div>
        <div className={styles.eyebrow}>{isQuote ? t('preparedFor') : t('billTo')}</div>
        <div className={styles.partyName}>{c.name || 'Client name'}</div>
        <div className={styles.meta}>
          {c.company && (
            <>
              {c.company}
              <br />
            </>
          )}
          {c.address && (
            <>
              {c.address.split('\n').map((line, i) => (
                <span key={i}>
                  {line}
                  <br />
                </span>
              ))}
            </>
          )}
          {cityLine && (
            <>
              {cityLine}
              <br />
            </>
          )}
          {c.state && (
            <>
              {c.state}
              <br />
            </>
          )}
          {c.email && (
            <>
              {c.email}
              <br />
            </>
          )}
          {c.phone && (
            <>
              {c.phone}
              <br />
            </>
          )}
          {c.gstin && (
            <>
              <span className={styles.metaLabel}>GSTIN:</span> {c.gstin}
            </>
          )}
        </div>
        <AttentionLine invoice={invoice} />
        {ship && (
          <div className={styles.shipTo}>
            <div className={styles.eyebrow}>{invoice.boq_terms?.cn ? 'Site' : t('shipTo')}</div>
            <div className={styles.meta}>
              {ship.name && (
                <>
                  <strong>{ship.name}</strong>
                  <br />
                </>
              )}
              {(ship.address ?? '').split('\n').filter(Boolean).map((line, i) => (
                <span key={i}>
                  {line}
                  <br />
                </span>
              ))}
              {[ship.city, ship.zip].filter(Boolean).join(' ')}
              {shipState && (
                <>
                  {(ship.city || ship.zip) && <br />}
                  {shipState}
                </>
              )}
              {ship.gstin && (
                <>
                  <br />
                  <span className={styles.metaLabel}>GSTIN:</span> {ship.gstin}
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className={styles.metaGrid}>
        {!skipDates && (
          <>
            <MetaRow label={isQuote ? t('quoteDate') : t('issueDate')} value={date(invoice.issue_date)} />
            {invoice.doc_type !== 'CREDIT_NOTE' && <MetaRow label={isQuote ? t('validUntil') : invoice.doc_type === 'SALES_ORDER' ? t('deliveryBy') : t('dueDate')} value={date(invoice.due_date)} />}
          </>
        )}
        <MetaRow label={t('poRef')} value={invoice.po_number || undefined} />
        {show.place && <MetaRow label={t('placeOfSupply')} value={placeOfSupply || undefined} />}
        <MetaRow label={t('currency')} value={invoice.currency} />
        {invoice.reverse_charge && <MetaRow label={t('reverseCharge')} value="Yes" />}
        {invoice.doc_type !== 'INVOICE' && (
          <MetaRow label={t('document')} value={DOCUMENT_LABELS[invoice.doc_type]} />
        )}
      </div>
    </section>
  );
}
