import { QRCodeCanvas } from 'qrcode.react';
import { lutLine } from './lut-line';
import { cn, formatQuantity } from '../../../lib/utils';
import { amountInWords } from '../../../lib/amount-in-words';
import type { CalcTotals } from '../../../lib/invoice-calc';
import { DOCUMENT_LABELS, type InvoiceRecord, type SenderProfile } from '../../../types/invoice';
import { usePaper } from '../paper-context';
import { AddressLines, Logo } from './PaperHeader';
import { buildUpiUrl, isRcmTotals, isTaxed, paysOnPaper, pharmacistText, posText, rateLines, staffText, svDocTitle, svRegText, visitText, mfSellerText } from '../paper-helpers';
import styles from '../invoice-paper.module.css';
import { CustomFieldsBlock, ItemCustomLine } from './CustomFieldsBlock';
import { TransportBlock } from './TransportBlock';

interface Props {
  invoice: InvoiceRecord;
  sender: SenderProfile;
  totals: CalcTotals;
  /** 8H delivery challan "hide amounts" on the roll: items and quantities only, no rate, tax, total or payment block. */
  qtyOnly?: boolean;
}

function Row({ label, value, strong, tone }: { label: string; value: string; strong?: boolean; tone?: 'green' }) {
  return (
    <div className={cn(styles.rcRow, strong && styles.rcStrong, tone === 'green' && styles.totalGreen)}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

/**
 * Narrow single-column receipt. Used by the `compact_receipt` template and
 * forced for every template when the paper is the 80 mm thermal roll.
 */
export function ReceiptBody({ invoice, sender, totals, qtyOnly }: Props) {
  const { money, currency, date, col, show, footerText, headerNote, title: titled } = usePaper();
  const cur = invoice.currency;
  const c = invoice.client;
  const title = titled(svDocTitle(invoice) || invoice.print_title || (DOCUMENT_LABELS[invoice.doc_type] ?? 'Invoice'), invoice.doc_type); // R2-C5 suffix; R10 Rule 46A title
  // Reverse charge: the tax is printed in the recipient-pays note, never added up here.
  const rcm = isRcmTotals(totals);
  const cgstSgst = isTaxed(invoice, totals) && !rcm;
  const igst = !cgstSgst && !rcm && invoice.gst_mode !== 'NONE' && totals.tax_amount > 0;
  const upiUrl = qtyOnly || !paysOnPaper(totals) ? '' : buildUpiUrl(sender);
  // Rule 46(e) / (n): a registered recipient's address, and the place of supply (State) on an inter-state document.
  const toAddress = c.gstin ? [c.address?.replace(/\s*\n\s*/g, ', '), [c.city, c.zip].filter(Boolean).join(' '), c.state].filter(Boolean).join(', ') : '';
  const pos = show.place && invoice.gst_mode === 'IGST' && invoice.place_of_supply ? posText(invoice.place_of_supply) : '';

  return (
    <div className={styles.rcBody}>
      <div className={styles.rcHead}>
        {sender.logo && <Logo src={sender.logo} style={{ margin: '0 auto 6px' }} />}
        <div className={styles.rcName}>{sender.companyName || 'Your business name'}</div>
        {sender.companyTagline && <div className={styles.rcSmall}>{sender.companyTagline}</div>}
        <div className={styles.rcSmall}>
          <AddressLines sender={sender} />
          {sender.companyPhone && <>Ph: {sender.companyPhone}<br /></>}
          {sender.companyGstin && <>GSTIN: {sender.companyGstin}</>}
          {sender.drug_licence && <><br />DL No.: {sender.drug_licence}</>}
          {sender.pharmacist && <><br />{pharmacistText(sender)}</>}
          {sender.sv_regs && <><br />{svRegText(sender)}</>}
          {mfSellerText(sender) && <><br />{mfSellerText(sender)}</>}
        </div>
      </div>

      {headerNote && <div className={cn(styles.rcSmall, styles.rcCenter)}>{headerNote}</div>}
      <hr className={styles.rcRule} />
      <div className={cn(styles.rcCenter, styles.rcStrong)}>{title.toUpperCase()}</div>
      <div className={styles.rcRow}>
        <span>No: {invoice.invoice_number || 'DRAFT'}</span>
        <span>{date(invoice.issue_date)}</span>
      </div>
      {(c.name || c.gstin) && (
        <div className={styles.rcSmall} style={{ marginTop: 4 }}>
          To: <b>{c.name}</b>
          {c.gstin && <> · GSTIN {c.gstin}</>}
          {toAddress && <><br />{toAddress}</>}
        </div>
      )}
      {pos && <div className={styles.rcSmall} data-receipt-pos>Place of supply: {pos}</div>}
      {visitText(invoice) && <div className={styles.rcSmall} data-visit>{visitText(invoice)}</div>}
      <CustomFieldsBlock invoice={invoice} compact />
      <TransportBlock invoice={invoice} compact />
      <hr className={styles.rcRule} />

      <div className={styles.rcItems}>
        {totals.lines.map((line, i) => {
          const src = invoice.items.find((it) => it.id === line.id);
          return (
            <div key={line.id} className={styles.rcItem}>
              <div className={styles.rcItemName}>
                {i + 1}. {line.name || '-'}
                {col.hsn && line.hsn && <span className={styles.rcSmall}> [{line.hsn}]</span>}
              </div>
              <ItemCustomLine values={src?.custom_values} />
              {staffText(src) && <div className={styles.rcSmall}>{staffText(src)}</div>}
              <div className={styles.rcRow}>
                <span>
                  {formatQuantity(line.quantity)}
                  {(qtyOnly || col.unit) && line.unit ? ` ${line.unit}` : ''}
                  {!qtyOnly && <> × {money(line.rate, cur)}</>}
                  {!qtyOnly && col.discount && src?.discount_percent ? ` (-${src.discount_percent}%)` : ''}
                </span>
                {!qtyOnly && <span className={styles.rcStrong}>{money(cgstSgst || igst ? line.total : line.taxable, cur)}</span>}
              </div>
            </div>
          );
        })}
      </div>
      {qtyOnly ? (
        <>
          <hr className={styles.rcRule} />
          <Row label="Total quantity" value={formatQuantity(totals.lines.reduce((n, l) => n + (Number(l.quantity) || 0), 0))} strong />
        </>
      ) : (
        <>
          <hr className={styles.rcRule} />

          <Row label="Subtotal" value={money(totals.subtotal, cur)} />
          {totals.discount_amount > 0 && <Row label="Discount" value={`-${money(totals.discount_amount, cur)}`} tone="green" />}
          {cgstSgst && (
            <>
              <Row label="CGST" value={money(totals.cgst_amount, cur)} />
              <Row label="SGST" value={money(totals.sgst_amount, cur)} />
            </>
          )}
          {igst && <Row label={invoice.gst_mode === 'SINGLE' ? 'Tax' : 'IGST'} value={money(totals.tax_amount, cur)} />}
          {totals.cess_amount > 0 && !rcm && <Row label="Cess" value={money(totals.cess_amount, cur)} />}
          {rateLines(invoice.gst_mode, totals, (n) => money(n, cur)).map((l) => <div key={l} className={styles.rcSmall} data-receipt-rate>{l}</div>)}
          {totals.tcs_amount > 0 && <Row label={invoice.tcs_label || 'TCS'} value={money(totals.tcs_amount, cur)} />}
          {totals.shipping > 0 && <Row label={totals.charges_line ? 'Shipping (taxable)' : 'Shipping'} value={money(totals.shipping, cur)} />}
          {totals.other_charges !== 0 && <Row label={totals.charges_line ? 'Other charges (taxable)' : 'Other charges'} value={money(totals.other_charges, cur)} />}
          {totals.round_off !== 0 && <Row label="Round off" value={money(totals.round_off, cur)} />}
          <hr className={styles.rcRule} />
          <div className={cn(styles.rcRow, styles.rcGrand)}>
            <span>TOTAL</span>
            <span>{currency(totals.total, cur)}</span>
          </div>
          {show.words && <div className={cn(styles.rcSmall, styles.rcWords)}>{amountInWords(totals.total, cur)}</div>}
          {lutLine(invoice, date) && <div className={styles.rcSmall} data-lut-line>{lutLine(invoice, date)}</div>}
          {totals.tds_amount > 0 && <Row label="Less: TDS" value={`-${money(totals.tds_amount, cur)}`} />}
          {(totals.amount_paid > 0 || totals.tds_amount > 0) && (
            <>
              {totals.amount_paid > 0 && <Row label="Paid" value={money(totals.amount_paid, cur)} />}
              <Row label="Balance due" value={money(totals.balance_due, cur)} strong />
            </>
          )}

          {(show.qr && upiUrl) || (show.bank && (sender.upiId || sender.accountNumber)) ? <hr className={styles.rcRule} /> : null}
          {show.qr && upiUrl && (
            <div className={styles.rcCenter}>
              <QRCodeCanvas value={upiUrl} size={92} level="M" />
              <div className={styles.rcSmall}>Scan to pay · {sender.upiId}</div>
            </div>
          )}
          {show.bank && !(show.qr && upiUrl) && sender.upiId && <div className={styles.rcSmall}>UPI: {sender.upiId}</div>}
          {show.bank && sender.accountNumber && (
            <div className={styles.rcSmall}>
              {sender.bankName} · A/c {sender.accountNumber} · {sender.ifsc}
            </div>
          )}
        </>
      )}
      {invoice.notes && <div className={cn(styles.rcSmall, styles.rcTerms)} data-receipt-notes>{invoice.notes}</div>}
      {show.terms && invoice.terms && <div className={cn(styles.rcSmall, styles.rcTerms)}>{invoice.terms}</div>}
      {show.signature && sender.signature && (
        <div className={styles.rcCenter}>
          <img src={sender.signature} alt="Signature" className={styles.signatureImg} style={{ margin: '8px auto 0' }} />
        </div>
      )}
      <hr className={styles.rcRule} />
      <div className={cn(styles.rcCenter, styles.rcSmall)}>{footerText || 'Thank you, visit again!'}</div>
    </div>
  );
}
