import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Download, Loader2, Palette, Printer, Share2, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useInvoiceStore } from '../../store/useInvoiceStore';
import { localDb, blankProfile } from '../../lib/localDb';
import { TEMPLATES, templateById } from '../templates/registry';
import { TemplateEngine } from '../templates/TemplateEngine';
import { ShareMenu } from '../share';
import { designForDoc, paperSize, resolve as resolveDesign, saveDesign, loadDesign, sanitizePreprinted, type PreprintedPrefs } from '../../lib/design-prefs';
import { printCopies, sanitizeCopies, supplyNature, type CopySetting } from '../../lib/print-copies';
import { invoicePdfName, PdfBuilder } from '../../lib/pdf-batch';
import { PrintOptions } from './PrintOptions';
import { DOCUMENT_LABELS, type InvoiceRecord } from '../../types/invoice';
import { cn, formatCurrency, formatDate } from '../../lib/utils';
import { downloadBlob } from '../../lib/download';
import { canShareFiles, invoiceSummaryText, invoiceUpiLink, shareFile } from '../../lib/share';
import { buildClientCopyHtml } from '../../lib/client-copy';
import { responseLinks } from '../../lib/quote-acceptance';
import { FOCUSABLE } from '../ui/Modal';
import { escOwnedByControl, isShown, isTopModal, pushModal } from '../../lib/modal-stack';
import controls from '../../styles/controls.module.css';
import styles from './InvoicePreview.module.css';
import { receivableBalance } from '../../lib/rcm';
import { canDocRight } from '../../lib/user-rights';
import { rPosT } from '../../i18n/areas/restaurant-pos';
import { SelectField } from '../ui/SelectField';


interface InvoicePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** A1 / A4: run Print or Share PDF once the paper has rendered (post-save sheet, Save & print). */
  autoAction?: 'print' | 'share';
}

/** Full-screen, scale-to-fit A4 preview with print and multi-page PDF export. */
export const InvoicePreviewModal = (props: InvoicePreviewModalProps) =>
  // Mount the body (and its whole-store subscription) only while open, so typing in the
  // editor does not re-render a closed preview.
  props.isOpen ? <PreviewBody {...props} /> : null;

const PreviewBody = ({ isOpen, onClose, autoAction }: InvoicePreviewModalProps) => {
  const invoice = useInvoiceStore();
  const paperRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);
  /** null = fit the width (default); otherwise an explicit zoom the user chose. */
  const [zoom, setZoom] = useState<number | null>(null);
  const scale = zoom ?? fitScale;
  /** A built PDF waiting for a fresh tap when the browser refused the first share attempt. */
  const [readyToShare, setReadyToShare] = useState<File | null>(null);
  const [paperHeight, setPaperHeight] = useState(1123);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Never render someone else's details: snapshot first, then the active profile, then a blank.
  const sender = useMemo(
    () => invoice.sender ?? localDb.settings.activeProfile() ?? blankProfile(),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invoice.sender, isOpen],
  );

  const design = useMemo(
    () => resolveDesign(sender.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sender.id, isOpen],
  );
  // Print-job options (P0-9 copies, P2 pre-printed): start from the profile's default, change per job.
  const [copySetting, setCopySetting] = useState<CopySetting>(() => sanitizeCopies(design.copies));
  const [preprinted, setPreprinted] = useState<PreprintedPrefs>(() => design.preprinted ?? { on: false, top_mm: 40, left_mm: 0 });
  const jobDesign = useMemo(() => designForDoc({ ...design, preprinted }, invoice.doc_type), [design, preprinted, invoice.doc_type]); // R2-C5 per-type labels
  const nature = supplyNature(invoice);
  const copies = printCopies(invoice, copySetting);

  const saveJobDefaults = () => {
    try {
      const profileId = sender.id || design.profile_id;
      const own = loadDesign(profileId) ?? { ...design, profile_id: profileId };
      saveDesign({ ...own, copies: copySetting, preprinted: sanitizePreprinted(preprinted) });
      return true;
    } catch {
      return false;
    }
  };

  const size = paperSize(design);
  const PAPER_W = size.width;
  const PAPER_H = size.height;

  const fit = useCallback(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const available = stage.clientWidth - 24; // the stage's side padding, so the paper's right edge is never cut
    setFitScale(Math.min(1, Math.max(0.3, available / PAPER_W)));
    if (paperRef.current) setPaperHeight(Math.max(paperRef.current.offsetHeight, PAPER_H));
  }, [PAPER_W, PAPER_H]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    fit();
    const ro = new ResizeObserver(fit);
    if (stageRef.current) ro.observe(stageRef.current);
    if (paperRef.current) ro.observe(paperRef.current);
    return () => ro.disconnect();
  }, [isOpen, fit, invoice.items.length, invoice.template_id]);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    // Modal dialog: move focus inside, keep Tab inside, give focus back on close.
    const opener = document.activeElement as HTMLElement | null;
    const focusables = () => Array.from(overlayRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []).filter(isShown);
    focusables()[0]?.focus({ preventScroll: true });
    // In the dialog stack like Modal: `html[data-modal]` keeps floating banners under it, and a dialog opened over
    // the preview gets Escape / Tab first.
    const token = {};
    const unstack = pushModal(token);
    const onKey = (e: KeyboardEvent) => {
      if (!isTopModal(token)) return;
      if (e.key === 'Escape') return escOwnedByControl(e.target) ? undefined : onClose();
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      const inside = overlayRef.current?.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      unstack();
      document.body.style.overflow = prev;
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  // (PreviewBody is only mounted while open — see InvoicePreviewModal.)

  const idx = Math.max(0, TEMPLATES.findIndex((t) => t.id === invoice.template_id));
  const meta = templateById(invoice.template_id);
  const step = (dir: -1 | 1) => invoice.setTemplate(TEMPLATES[(idx + dir + TEMPLATES.length) % TEMPLATES.length].id);

  const pdfFilename = () => invoicePdfName(invoice);

  /** Render every copy to one PDF Blob (null if the preview is not mounted). Throws on failure. */
  const buildPdf = async (): Promise<Blob | null> => {
    const host = paperRef.current;
    if (!host) return null;
    // Loaded on demand — the PDF stack is ~200 KB gzipped and most sessions never export.
    const pdf = await PdfBuilder.create();
    const papers = Array.from(host.querySelectorAll<HTMLElement>('[data-print-copy]'));
    for (const node of papers.length ? papers : [host]) await pdf.addPaper(node, design);
    return pdf.blob();
  };

  const handleExportPDF = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const blob = await buildPdf();
      if (blob) downloadBlob(pdfFilename(), blob);
    } catch (err) {
      console.error('PDF export failed', err);
      setError('Could not create the PDF. Try Print → Save as PDF instead.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Client copy: the rendered page as one static HTML file with a pay panel. QR canvases are
   * frozen into images and the app's stylesheet rules are inlined so it opens anywhere offline.
   */
  const handleClientCopy = async () => {
    // The client copy is one paper: the first copy (with its "Original for Recipient" banner when copies are on).
    const node = paperRef.current?.querySelector<HTMLElement>('[data-print-copy]') ?? paperRef.current;
    if (!node) return;
    const clone = node.cloneNode(true) as HTMLElement;
    const live = Array.from(node.querySelectorAll('canvas'));
    let qrDataUrl: string | undefined;
    Array.from(clone.querySelectorAll('canvas')).forEach((c, i) => {
      try {
        const url = live[i]?.toDataURL('image/png');
        if (!url) return;
        qrDataUrl ??= url;
        const img = document.createElement('img');
        img.src = url;
        img.width = live[i].width;
        img.height = live[i].height;
        img.style.cssText = live[i].style.cssText;
        img.alt = 'QR code';
        c.replaceWith(img);
      } catch {
        c.remove();
      }
    });
    const css = Array.from(document.styleSheets)
      .map((sheet) => {
        try {
          return Array.from(sheet.cssRules).map((r) => r.cssText).join('\n');
        } catch {
          return '';
        }
      })
      .join('\n');
    const rec = invoice as unknown as InvoiceRecord;
    const due = Math.max(receivableBalance(rec), 0);
    const html = buildClientCopyHtml({
      title: `${DOCUMENT_LABELS[rec.doc_type]} ${rec.invoice_number}`.trim(),
      paperHtml: clone.outerHTML,
      css,
      business: rec.sender?.companyName ?? '',
      pay: due > 0 && rec.doc_type !== 'QUOTATION' && rec.doc_type !== 'SALES_ORDER' ? { amountText: formatCurrency(due, rec.currency), upiLink: invoiceUpiLink(rec), upiId: rec.sender?.upiId, qrDataUrl } : null,
      generatedOn: formatDate(new Date()),
      // 8.101: a quotation's copy carries pre-filled "Accept" / "Request changes" replies.
      respond: responseLinks(rec, formatCurrency(rec.total, rec.currency)),
    });
    const name = pdfFilename().replace(/\.pdf$/, '.html');
    const file = new File([html], name, { type: 'text/html' });
    const result = canShareFiles(file) ? await shareFile(file, { title: name }) : 'unsupported';
    if (result === 'unsupported' || result === 'failed' || result === 'blocked') downloadBlob(name, file);
  };

  /** R3-A5: the first copy as image(s) — shared as files, else downloaded (ZIP for several pages); or copied. */
  const handleShareImage = async (copy = false) => {
    if (busy) return;
    const node = paperRef.current?.querySelector<HTMLElement>('[data-print-copy]') ?? paperRef.current;
    if (!node) return;
    setBusy(true);
    setError('');
    try {
      const m = await import('../../lib/share-image');
      const files = await m.renderBillImages(node, invoice.invoice_number, design);
      if (copy) {
        if (!(await m.copyBillImage(files[0]))) await m.shareOrDownloadImages(files.slice(0, 1), invoice.invoice_number);
      } else await m.shareOrDownloadImages(files, invoice.invoice_number, `${DOCUMENT_LABELS[invoice.doc_type]} ${invoice.invoice_number}`.trim());
    } catch (err) {
      console.error('Image share failed', err);
      setError(rPosT('imageFailed'));
    } finally {
      setBusy(false);
    }
  };

  /** Share the PDF itself (e.g. into a WhatsApp chat); browsers without file sharing get a download. */
  const shareReady = async (file: File) => {
    const result = await shareFile(file, {
      title: `${DOCUMENT_LABELS[invoice.doc_type]} ${invoice.invoice_number}`.trim(),
      text: invoiceSummaryText(invoice as unknown as InvoiceRecord),
    });
    if (result === 'blocked') return setReadyToShare(file);
    setReadyToShare(null);
    if (result === 'unsupported' || result === 'failed') downloadBlob(file.name, file);
  };

  const handleSharePDF = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const blob = await buildPdf();
      if (!blob) return;
      await shareReady(new File([blob], pdfFilename(), { type: 'application/pdf' }));
    } catch (err) {
      console.error('PDF share failed', err);
      setError('Could not create the PDF. Try Print → Save as PDF instead.');
    } finally {
      setBusy(false);
    }
  };

  // A1 / A4: one automatic Print / Share PDF after the paper has laid out.
  const autoDone = useRef(false);
  useEffect(() => {
    if (!autoAction || autoDone.current) return;
    autoDone.current = true;
    const id = setTimeout(() => {
      if (autoAction === 'print') window.print();
      else void handleSharePDF();
    }, 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoAction]);

  return createPortal(
    <div ref={overlayRef} className={cn(styles.overlay, 'print-host')} role="dialog" aria-modal="true" aria-label="Document preview">
      <div className={cn('material', styles.toolbar, 'no-print')}>
        <button type="button" className={cn(controls.btnIcon, styles.close)} onClick={onClose} aria-label="Close preview">
          <X size={20} />
        </button>
        <div className={styles.templatePicker}>
          <button type="button" className={controls.btnIcon} onClick={() => step(-1)} aria-label="Previous template">
            <ChevronLeft size={18} />
          </button>
          <div className={styles.templateName}>
            <span className={styles.swatch} style={{ background: meta.accent }} />
            <SelectField
              className={controls.select}
              value={invoice.template_id}
              onChange={(e) => invoice.setTemplate(e.target.value)}
              aria-label="Template"
            >
              {TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} : {t.category}
                </option>
              ))}
            </SelectField>
          </div>
          <button type="button" className={controls.btnIcon} onClick={() => step(1)} aria-label="Next template">
            <ChevronRight size={18} />
          </button>
        </div>

        <div className={styles.actions}>
          <Link to="/design" className={cn(controls.btnIcon, styles.hideSm)} onClick={onClose} aria-label="Customise design" title="Customise design">
            <Palette size={18} />
          </Link>
          {invoice.id && (
            <ShareMenu invoice={invoice as unknown as InvoiceRecord} onDownloadPdf={handleExportPDF} onSharePdf={canShareFiles() ? handleSharePDF : undefined} onShareImage={() => void handleShareImage()} onCopyImage={typeof ClipboardItem !== 'undefined' ? () => void handleShareImage(true) : undefined} onClientCopy={handleClientCopy} />
          )}
          {readyToShare && (
            <button type="button" className={controls.btnPrimary} onClick={() => shareReady(readyToShare)}>
              <Share2 size={16} /> Share PDF now
            </button>
          )}
          <PrintOptions
            setting={copySetting}
            nature={nature}
            onChange={setCopySetting}
            preprinted={preprinted}
            onPreprinted={setPreprinted}
            onSaveDefault={saveJobDefaults}
          />
          <button type="button" className={controls.btnOutline} onClick={() => window.print()} disabled={!canDocRight(invoice.doc_type ?? '', 'print')}>
            <Printer size={16} /> <span className={styles.hideSm}>Print</span>
          </button>
          <button type="button" className={controls.btnPrimary} onClick={handleExportPDF} disabled={busy || !canDocRight(invoice.doc_type ?? '', 'print')}>
            {busy ? <Loader2 size={16} className={styles.spin} /> : <Download size={16} />} PDF
          </button>
        </div>
      </div>

      {error && <div className={cn(styles.error, 'no-print')}>{error}</div>}

      {/* Zoom floats over the paper, as in a document viewer. */}
      <div className={cn('material', styles.zoom, 'no-print')} data-mat="regular" role="group" aria-label="Zoom">
        <button type="button" className={controls.btnIcon} onClick={() => setZoom(Math.max(0.3, Math.round((scale - 0.15) * 100) / 100))} aria-label="Zoom out">
          <ZoomOut size={17} />
        </button>
        <button type="button" className={styles.zoomValue} onClick={() => setZoom(zoom === null ? 1 : null)} title={zoom === null ? 'Show at 100%' : 'Fit to width'}>
          {zoom === null ? 'Fit' : `${Math.round(scale * 100)}%`}
        </button>
        <button type="button" className={controls.btnIcon} onClick={() => setZoom(Math.min(2, Math.round((scale + 0.15) * 100) / 100))} aria-label="Zoom in">
          <ZoomIn size={17} />
        </button>
      </div>

      <div className={styles.stage} ref={stageRef}>
        <div className={styles.paperFrame} style={{ width: PAPER_W * scale, height: paperHeight * scale }}>
          <div className={cn(styles.paperScale, 'paper-scale')} style={{ transform: `scale(${scale})`, width: PAPER_W }}>
            <div ref={paperRef} data-copies={copies.length}>
              {copies.map((c, i) => (
                <div key={c.key} className={styles.copy} data-print-copy={c.key}>
                  <TemplateEngine invoice={invoice} sender={sender} totals={invoice.totals} templateId={invoice.template_id} design={jobDesign} pageRule={i === 0} copyLabel={c.label} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
};
