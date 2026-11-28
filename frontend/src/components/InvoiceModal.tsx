import React, { useRef, useState } from "react";
import {
  CheckCircle2,
  Contact,
  Download,
  MessageCircle,
  Printer,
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

  const persistConfirmedContact = async (): Promise<Invoice> => {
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
    try {
      const picked = await pickSinglePhoneContact();
      if (picked) {
        if (picked.name) setCustomerName(picked.name);
        if (picked.phone) setCustomerPhone(picked.phone);
        setStatusMsg("Contact selected. Review details below before sharing.");
      }
    } catch {
      setStatusMsg("Contact picker was cancelled or unavailable. Enter phone manually.");
    }
  };

  const handleDownloadPdf = async () => {
    if (!docRef.current) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const latest = await persistConfirmedContact();
      await downloadInvoicePdf(docRef.current, latest.invoice_number);
      setStatusMsg(`Downloaded ${latest.invoice_number}.pdf`);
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
    if (!docRef.current) return;
    setBusy(true);
    setStatusMsg(null);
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

      if (typeof nav.share === "function" && nav.canShare?.({ files: [pdfFile] })) {
        await nav.share({
          title: `Invoice ${latest.invoice_number}`,
          text: summaryText,
          files: [pdfFile],
        });
        setStatusMsg("Shared invoice PDF via system share sheet.");
      } else {
        // Download PDF + open WhatsApp chat with prepared message for manual PDF attachment
        await downloadInvoicePdf(docRef.current, latest.invoice_number);
        const waUrl = buildWhatsAppUrl(customerPhone, summaryText);
        window.open(waUrl, "_blank", "noopener,noreferrer");
        setStatusMsg(
          `Downloaded ${latest.invoice_number}.pdf and opened WhatsApp with your prepared summary. Attach the downloaded PDF in WhatsApp.`
        );
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        setStatusMsg("Share cancelled.");
      } else {
        setStatusMsg(err instanceof Error ? err.message : "Could not share invoice.");
      }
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
        {/* Modal Header (hidden on print) */}
        <div className="sticky top-0 z-10 bg-white border-b border-[#ECEEE9] px-5 py-3.5 flex items-center justify-between gap-3 print:hidden">
          <div>
            <h2 className="text-base font-bold text-ink">
              Invoice {invoice.invoice_number}
            </h2>
            <p className="text-xs text-ink-muted">
              PDF preview, download, print, and WhatsApp sharing
            </p>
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
          {/* Customer Phone Confirmation for Sharing */}
          <div className="card-surface p-4 space-y-3 print:hidden">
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

            {statusMsg && (
              <div className="rounded-xl bg-mint border border-mint-border px-3.5 py-2 text-xs font-medium text-forest flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{statusMsg}</span>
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
                disabled={busy}
                onClick={handleShare}
                className="btn-mint py-2.5 px-4 text-xs"
              >
                {typeof navigator !== "undefined" && "share" in navigator ? (
                  <Share2 className="w-4 h-4" />
                ) : (
                  <MessageCircle className="w-4 h-4" />
                )}
                <span>Share / WhatsApp PDF</span>
              </button>
            </div>
          </div>

          {/* Printable & Capturable Invoice Sheet */}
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
