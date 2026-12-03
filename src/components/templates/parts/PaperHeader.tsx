import { Fragment, type CSSProperties } from 'react';
import { cn } from '../../../lib/utils';
import { DOCUMENT_LABELS, type InvoiceRecord, type SenderProfile } from '../../../types/invoice';
import type { TemplateMetadata } from '../registry';
import { DOC_TITLE_HI } from '../labels';
import { usePaper } from '../paper-context';
import styles from '../invoice-paper.module.css';
import { useHeaderBand } from './header-band';
import art from './docs-r3-paper.module.css';
import { mfSellerText, pharmacistText, raDocTitle, svDocTitle, svRegText } from '../paper-helpers';

interface HeaderProps {
  invoice: InvoiceRecord;
  sender: SenderProfile;
  meta: TemplateMetadata;
}

export function AddressLines({ sender }: { sender: SenderProfile }) {
  const lines = (sender.companyAddress ?? '').split('\n').filter(Boolean);
  return (
    <>
      {lines.map((line, i) => (
        <Fragment key={i}>
          {line}
          <br />
        </Fragment>
      ))}
    </>
  );
}

export function Logo({ src, style }: { src: string; style?: CSSProperties }) {
  const { logoSize } = usePaper();
  return (
    <img
      src={src}
      alt=""
      className={cn(styles.logo, logoSize === 's' && styles.logoS, logoSize === 'l' && styles.logoL)}
      style={style}
    />
  );
}

export function SenderIdentity({
  sender,
  align = 'right',
  hideName = false,
}: {
  sender: SenderProfile;
  align?: 'left' | 'right';
  hideName?: boolean;
}) {
  return (
    <div style={{ textAlign: align, maxWidth: 260 }}>
      {!hideName && <div className={styles.orgName}>{sender.companyName || 'Your business name'}</div>}
      {!hideName && sender.companyTagline && <div className={styles.eyebrow}>{sender.companyTagline}</div>}
      <div className={styles.meta} style={{ marginTop: hideName ? 0 : 6 }}>
        <AddressLines sender={sender} />
        {sender.companyPhone && (
          <>
            <span className={styles.metaLabel}>M:</span> {sender.companyPhone}
            <br />
          </>
        )}
        {sender.companyEmail && (
          <>
            {sender.companyEmail}
            <br />
          </>
        )}
        {sender.companyWebsite && (
          <>
            {sender.companyWebsite}
            <br />
          </>
        )}
        {sender.companyGstin && (
          <>
            <span className={styles.metaLabel}>GSTIN:</span> {sender.companyGstin}
            <br />
          </>
        )}
        {sender.pan && (
          <>
            <span className={styles.metaLabel}>PAN:</span> {sender.pan}
            <br />
          </>
        )}
        {sender.drug_licence && (
          <>
            <span className={styles.metaLabel}>DL No.:</span> {sender.drug_licence}
            <br />
          </>
        )}
        {sender.pharmacist && <>{pharmacistText(sender)}<br /></>}
        {sender.sv_regs && <>{svRegText(sender)}<br /></>}
        {mfSellerText(sender) && <>{mfSellerText(sender)}<br /></>}
        {sender.regLine && <>{sender.regLine}</>}
      </div>
    </div>
  );
}

function DocTitle({ invoice, style }: { invoice: InvoiceRecord; style?: CSSProperties }) {
  const { bilingual, title: titled } = usePaper();
  // R2-C5: the statutory title always prints; a Design Studio suffix is appended.
  const title = titled(raDocTitle(invoice, invoice.print_title || (DOCUMENT_LABELS[invoice.doc_type] ?? 'Invoice')) || svDocTitle(invoice) || invoice.print_title || (DOCUMENT_LABELS[invoice.doc_type] ?? 'Invoice'), invoice.doc_type); // R11: RA bill title
  return (
    <>
      <div className={styles.docTitle} style={style}>
        {title.toUpperCase()}
      </div>
      {bilingual && <div className={styles.biTitle}>{DOC_TITLE_HI[invoice.doc_type]}</div>}
    </>
  );
}

/** Three account-summary cells printed under the letterhead (statement style). */
export function StatementStrip({ invoice, due }: { invoice: InvoiceRecord; due: string }) {
  const { t, date, currency } = usePaper();
  const isQuote = invoice.doc_type === 'QUOTATION';
  return (
    <div className={styles.statementStrip}>
      <div>
        <div className={styles.eyebrowMuted}>{isQuote ? t('quoteDate') : t('issueDate')}</div>
        <div className={styles.statementVal}>{date(invoice.issue_date)}</div>
      </div>
      {invoice.doc_type !== 'CREDIT_NOTE' && (
        <div>
          <div className={styles.eyebrowMuted}>{isQuote ? t('validUntil') : invoice.doc_type === 'SALES_ORDER' ? t('deliveryBy') : t('dueDate')}</div>
          <div className={styles.statementVal}>{date(invoice.due_date) || '-'}</div>
        </div>
      )}
      <div>
        <div className={styles.eyebrowMuted}>{t('balanceDue')}</div>
        <div className={cn(styles.statementVal, styles.statementDue)}>{due || currency(invoice.balance_due ?? 0, invoice.currency)}</div>
      </div>
    </div>
  );
}

/** Inline title face. The accent serif has a single 400 italic cut (type system), so it is never asked for bold. */
function titleFace(fontFamily: string): CSSProperties {
  return fontFamily === 'var(--font-accent)' ? { fontFamily, fontStyle: 'italic', fontWeight: 400 } : { fontFamily };
}

/** The header treatments the templates are built from. */
export function PaperHeader({ invoice, sender, meta }: HeaderProps) {
  const { logoPosition, bilingual, title: titled, fontOverride } = usePaper();
  const layout = meta.layout;
  const title = titled(raDocTitle(invoice, invoice.print_title || (DOCUMENT_LABELS[invoice.doc_type] ?? 'Invoice')) || svDocTitle(invoice) || invoice.print_title || (DOCUMENT_LABELS[invoice.doc_type] ?? 'Invoice'), invoice.doc_type); // R2-C5 suffix; R11 RA title
  // The Ink skin sets its own title face in CSS; don't override it inline. Otherwise the template's title face
  // (Chartist Sans, or the Chartist Serif italic accent), or the Design Studio font when one is chosen.
  const titleStyle = layout === 'ink' ? undefined : titleFace(fontOverride ?? meta.titleFont);
  const number = invoice.invoice_number || 'DRAFT';
  // R3-C3: a letterhead header band replaces the template's logo / name block; title + number stay.
  const headerBand = useHeaderBand();
  if (headerBand) {
    return (
      <>
        <img className={art.bandHead} src={headerBand} alt="" data-letterhead-band />
        <div className={art.bandTitle} style={titleStyle}>
          <span>{title}</span>
          <span>No. {number}</span>
        </div>
      </>
    );
  }

  const band = layout === 'corporate' || layout === 'ember';
  // An explicit logo position pulls the logo out into its own row above the header
  // (band headers keep it inside and just re-order).
  const detached = !!sender.logo && logoPosition !== 'auto' && !band;
  const logoInline = !!sender.logo && !detached;

  const header = (() => {
    if (layout === 'corporate') {
      return (
        <header className={styles.headBand} data-logopos={logoPosition}>
          <div>
            {logoInline && sender.logo ? (
              <Logo src={sender.logo} />
            ) : (
              <div className={styles.orgName} style={{ ...titleStyle, fontSize: 26 }}>
                {sender.companyName || 'Your business name'}
              </div>
            )}
            {sender.companyTagline && (
              <div className={styles.eyebrow} style={{ marginTop: 6 }}>
                {sender.companyTagline}
              </div>
            )}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className={styles.docTitle} style={{ ...titleStyle, fontSize: 34 }}>
              {title.toUpperCase()}
            </div>
            {bilingual && <div className={styles.biTitle}>{DOC_TITLE_HI[invoice.doc_type]}</div>}
            <div className={styles.docNumber}>#{number}</div>
          </div>
        </header>
      );
    }

    if (layout === 'ember') {
      return (
        <header className={styles.headEmber} data-logopos={logoPosition}>
          <div>
            {logoInline && sender.logo ? (
              <Logo src={sender.logo} />
            ) : (
              <div className={styles.orgName} style={{ fontSize: 24 }}>
                {sender.companyName || 'Your business name'}
              </div>
            )}
            {sender.companyTagline && <div className={styles.emberTag}>{sender.companyTagline}</div>}
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className={styles.docTitle} style={{ ...titleStyle, fontSize: 32 }}>
              {title.toUpperCase()}
            </div>
            <div className={styles.docNumber}>#{number}</div>
          </div>
        </header>
      );
    }

    if (layout === 'minimal') {
      return (
        <header className={styles.headSwiss}>
          <div>
            <DocTitle invoice={invoice} style={{ ...titleStyle, fontSize: 27 }} />
            <div className={styles.docNumber}>NO. {number}</div>
          </div>
          <div>{logoInline && sender.logo && <Logo src={sender.logo} />}</div>
          <SenderIdentity sender={sender} />
        </header>
      );
    }

    if (layout === 'centered') {
      return (
        <header className={styles.headCentered}>
          {logoInline && sender.logo && <Logo src={sender.logo} />}
          <div className={styles.orgName} style={{ ...titleStyle, fontSize: 24 }}>
            {sender.companyName || 'Your business name'}
          </div>
          {sender.companyTagline && <div className={styles.eyebrow}>{sender.companyTagline}</div>}
          <div className={styles.meta}>
            <AddressLines sender={sender} />
            {sender.companyGstin && (
              <>
                <span className={styles.metaLabel}>GSTIN:</span> {sender.companyGstin}
              </>
            )}
          </div>
          <div className={styles.centeredRule}>
            {title.toUpperCase()} · {number}
          </div>
        </header>
      );
    }

    if (layout === 'letterhead') {
      return (
        <>
          <header className={styles.headLetter}>
            <div className={styles.letterBrand}>
              {logoInline && sender.logo && <Logo src={sender.logo} />}
              <div className={styles.letterName}>{sender.companyName || 'Your business name'}</div>
              {sender.companyTagline && <div className={styles.eyebrow}>{sender.companyTagline}</div>}
            </div>
            <SenderIdentity sender={sender} hideName />
          </header>
          <div className={styles.letterTitle}>
            <span>{title}</span>
            <span className={styles.docNumber}>No. {number}</span>
          </div>
        </>
      );
    }

    // classic, ink, bilingual
    return (
      <header className={cn(styles.headClassic, layout === 'ink' && styles.headInk)}>
        <div>
          {logoInline && sender.logo && <Logo src={sender.logo} style={{ marginBottom: 12 }} />}
          <DocTitle invoice={invoice} style={titleStyle} />
          <div className={styles.docNumber}>#{number}</div>
        </div>
        <SenderIdentity sender={sender} />
      </header>
    );
  })();

  if (!detached || !sender.logo) return header;
  return (
    <>
      <div className={styles.logoRow} data-pos={logoPosition}>
        <Logo src={sender.logo} />
      </div>
      {header}
    </>
  );
}
