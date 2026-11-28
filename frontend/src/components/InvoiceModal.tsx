import React, { useRef, useState } from "react";
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Contact,
  Download,
  ExternalLink,
  MessageCircle,
  Printer,
  RotateCcw,
  Share2,
  X,
} from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Invoice } from "../types/ledger";
import {
  buildWhatsAppUrl,
  isContactPickerSupported,
  pickSinglePhoneContact,
} from "../utils/contactsAndShare";
import { formatINR } from "../utils/format";
import { createInvoicePdfFile, downloadInvoicePdf } from "../utils/invoicePdf";
import { InvoiceDocument } from "./InvoiceDocument";

interface InvoiceModalProps {
  invoice: Invoice;
  onClose: () => void;
  onUpdated?: (updated: Invoice) => void;
}

export const InvoiceModal: React.FC<InvoiceModalProps> = ({
  invoice: initialInvoice,
  onClose,
  onUpdated,
}) => {
  const { bumpDataVersion } = useApp();
  const docRef = useRef<HTMLDivElement | null>(null);
  const [invoice, setInvoice] = useState<Invoice>(initialInvoice);
  const [customerName, setCustomerName] = useState(initialInvoice.customer_name);
  const [customerPhone, setCustomerPhone] = useState(initialInvoice.customer_phone || "");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [fallbackWaUrl, setFallbackWaUrl] = useState<string | null>(null);

  const isActive = invoice.status === "active";

  const persistConfirmedContact = async (): Promise<Invoice> => {
    if (!isActive) return invoice;
    const needsSync =
      customerName.trim() !== invoice.customer_name ||
      customerPhone.trim() !== (invoice.customer_phone || "");
    if (!needsSync || !invoice.transaction_id) return invoice;

    const updated = await api.createOrGetInvoice({
      transaction_id: invoice.transaction_id,
      customer_name: customerName.trim() || invoice.customer_name,
      customer_phone: customerPhone.trim() || null,
    });
    setInvoice(updated);
    onUpdated?.(updated);
    bumpDataVersion();
    return updated;
  };

  const handlePickContact = async () => {
    if (!isActive) return;
    try {
      const picked = await pickSinglePhoneContact();
      if (picked) {
        if (picked.name) setCustomerName(picked.name);
        if (picked.phone) setCustomerPhone(picked.phone);
        setStatusMsg("Contact selected. Review details below before sharing.");
      }
    } catch {
      setStatusMsg("Contact picker cancelled or unavailable. Enter phone manually.");
    }
  };

  const handleDownloadPdf = async () => {
    if (!docRef.current) return;
    setBusy(true);
    setStatusMsg(null);
    setFallbackWaUrl(null);
    try {
      const latest = await persistConfirmedContact();
      await downloadInvoicePdf(docRef.current, latest.invoice_number);
      setStatusMsg(
        isActive
          ? `Downloaded ${latest.invoice_number}.pdf`
          : `Downloaded ${latest.invoice_number}.pdf (with VOIDED watermark)`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not generate PDF.");
    } finally {
      setBusy(false);
    }
  };

  const handlePrint = async () => {
    await persistConfirmedContact();
    window.print();
  };

  const handleShare = async () => {
    if (!docRef.current || !isActive) return;
    setBusy(true);
    setStatusMsg(null);
    setFallbackWaUrl(null);
    try {
      const latest = await persistConfirmedContact();
      const pdfFile = await createInvoicePdfFile(docRef.current, latest.invoice_number);
      const summaryText = [
        `Invoice ${latest.invoice_number} — ${latest.business_name}`,
        `Customer: ${latest.customer_name}`,
        `Description: ${latest.description}`,
        `Total: ${formatINR(latest.total_amount)}`,
        `Received: ${formatINR(latest.received_amount)}`,
        `Balance Due: ${formatINR(latest.balance_due)}`,
      ].join("\n");

      const nav = navigator as Navigator & {
        canShare?: (data: ShareData) => boolean;
      };

      let sharedNative = false;
      if (typeof nav.share === "function" && nav.canShare?.({ files: [pdfFile] })) {
        try {
          await nav.share({
            title: `Invoice ${latest.invoice_number}`,
            text: summaryText,
            files: [pdfFile],
          });
          sharedNative = true;
          setStatusMsg("Opened device share sheet with PDF invoice attached.");
        } catch (shareErr) {
          if (shareErr instanceof Error && shareErr.name === "AbortError") {
            setStatusMsg("Share cancelled.");
            return;
          }
        }
      }

      if (!sharedNative) {
        await downloadInvoicePdf(docRef.current, latest.invoice_number);
        const waUrl = buildWhatsAppUrl(customerPhone, summaryText);
        setFallbackWaUrl(waUrl);
        const opened = window.open(waUrl, "_blank", "noopener,noreferrer");
        if (opened) {
          setStatusMsg(
            `Downloaded ${latest.invoice_number}.pdf and opened WhatsApp with your prepared summary. Attach the downloaded PDF in chat to send.`
          );
        } else {
          setStatusMsg(
            `Downloaded ${latest.invoice_number}.pdf. Popup was blocked by the browser — tap "Open WhatsApp Chat" below to open WhatsApp manually.`
          );
        }
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not prepare share.");
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const updated =
        invoice.status === "voided"
          ? await api.archiveInvoice(invoice.id)
          : await api.restoreInvoice(invoice.id);
      setInvoice(updated);
      onUpdated?.(updated);
      bumpDataVersion();
      setStatusMsg(
        updated.status === "archived"
          ? "Voided invoice moved to Archived."
          : "Archived invoice restored to Voided."
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not update invoice status.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-5 print:static print:bg-white print:p-0"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-ivory rounded-2xl border border-[#DCE2DD] shadow-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto print:shadow-none print:border-0 print:max-h-none print:bg-white">
        <div className="sticky top-0 z-10 bg-white border-b border-[#ECEEE9] px-5 py-3.5 flex items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2">
            <div>
              <h2 className="text-base font-bold text-ink">
                Invoice {invoice.invoice_number}
              </h2>
              <p className="text-xs text-ink-muted">
                {isActive
                  ? "PDF preview, download, print, and WhatsApp sharing"
                  : "Cancelled audit record — payment and sharing actions are disabled"}
              </p>
            </div>
            {invoice.status !== "active" && (
              <span className="rounded-full bg-red-100 border border-red-200 px-2.5 py-0.5 text-[11px] font-bold text-red-800 uppercase">
                {invoice.status}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close invoice preview"
            className="p-2 rounded-xl hover:bg-ivory text-ink-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-5 print:p-0">
          {invoice.sync_note && (
            <div
              className={`rounded-xl border px-4 py-2.5 text-xs flex items-center gap-2 print:hidden ${
                !isActive
                  ? "bg-red-50 border-red-200 text-red-800"
                  : "bg-mint/70 border-mint-border text-forest"
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{invoice.sync_note}</span>
            </div>
          )}

          <div className="card-surface p-4 space-y-3 print:hidden">
            {isActive ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-forest">
                    Confirm Customer &amp; Phone Before Sharing
                  </span>
                  {isContactPickerSupported() && (
                    <button
                      type="button"
                      onClick={handlePickContact}
                      className="btn-mint py-1.5 px-3 text-xs min-h-[34px]"
                    >
                      <Contact className="w-3.5 h-3.5" />
                      <span>Pick from Phone Contacts</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Customer Name"
                    className="input-field py-2 text-sm"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="WhatsApp Phone (e.g., 9876543210)"
                    className="input-field py-2 text-sm"
                  />
                </div>
              </>
            ) : (
              <div className="text-xs font-medium text-red-800 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
                This invoice is <strong>{invoice.status.toUpperCase()}</strong>. Original amounts
                are preserved for audit history, and payment/sharing actions are disabled.
              </div>
            )}

            {statusMsg && (
              <div className="rounded-xl bg-mint border border-mint-border px-3.5 py-2.5 text-xs font-medium text-forest space-y-2">
                <div className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{statusMsg}</span>
                </div>
                {fallbackWaUrl && (
                  <a
                    href={fallbackWaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-forest text-white px-3 py-1.5 text-xs font-semibold hover:bg-forest-dark"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open WhatsApp Chat</span>
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={handleDownloadPdf}
                className="btn-primary py-2.5 px-4 text-xs"
              >
                <Download className="w-4 h-4" />
                <span>{busy ? "Preparing..." : "Download PDF"}</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handlePrint}
                className="btn-secondary py-2.5 px-4 text-xs"
              >
                <Printer className="w-4 h-4" />
                <span>Print</span>
              </button>
              <button
                type="button"
                disabled={busy || !isActive}
                onClick={handleShare}
                title={isActive ? "Share PDF or open WhatsApp" : "Disabled for voided/archived invoices"}
                className="btn-mint py-2.5 px-4 text-xs disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {typeof navigator !== "undefined" && "share" in navigator ? (
                  <Share2 className="w-4 h-4" />
                ) : (
                  <MessageCircle className="w-4 h-4" />
                )}
                <span>Share / WhatsApp PDF</span>
              </button>

              {!isActive && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleArchiveToggle}
                  className="btn-secondary py-2.5 px-4 text-xs"
                >
                  {invoice.status === "voided" ? (
                    <>
                      <Archive className="w-4 h-4" />
                      <span>Archive</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw className="w-4 h-4" />
                      <span>Restore to Voided</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          <InvoiceDocument
            innerRef={docRef}
            invoice={{
              ...invoice,
              customer_name: customerName.trim() || invoice.customer_name,
              customer_phone: customerPhone.trim() || null,
            }}
          />
        </div>
      </div>
    </div>
  );
};
