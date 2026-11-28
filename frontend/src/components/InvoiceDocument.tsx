import React from "react";
import type { Invoice } from "../types/ledger";
import { amountInWordsINR } from "../utils/amountWords";
import { formatDateShort, formatINR } from "../utils/format";

interface InvoiceDocumentProps {
  invoice: Invoice;
  innerRef?: React.Ref<HTMLDivElement>;
}

export const InvoiceDocument: React.FC<InvoiceDocumentProps> = ({ invoice, innerRef }) => {
  const statusLabel =
    invoice.balance_due <= 0
      ? "PAID IN FULL"
      : invoice.received_amount > 0
        ? "PARTIAL PAYMENT"
        : "CREDIT DUE";

  const statusColor =
    invoice.balance_due <= 0
      ? "bg-mint text-forest border-mint-border"
      : invoice.received_amount > 0
        ? "bg-amber-50 text-amber-900 border-amber-200"
        : "bg-red-50 text-red-800 border-red-200";

  return (
    <div
      ref={innerRef}
      className="bg-white text-ink border border-[#DCE2DD] rounded-2xl p-6 sm:p-8 shadow-sm max-w-2xl mx-auto font-sans"
      style={{ fontFamily: '"Noto Sans Tamil", "Inter", "DM Sans", sans-serif' }}
    >
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b-2 border-forest pb-5">
        <div>
          <div className="text-xs font-bold uppercase tracking-widest text-forest">
            VoiceLedger Invoice
          </div>
          <h2 className="mt-1 text-2xl font-bold text-ink">{invoice.business_name}</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Speak. Record. Understand. Grow.
          </p>
        </div>

        <div className="sm:text-right space-y-1">
          <div className="text-xs uppercase font-semibold text-ink-muted">Invoice Number</div>
          <div className="text-base font-bold text-forest">{invoice.invoice_number}</div>
          <div className="text-xs text-ink-muted">
            Date: <strong className="text-ink">{formatDateShort(invoice.invoice_date)}</strong>
          </div>
          <span
            className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold tracking-wider ${statusColor}`}
          >
            {statusLabel}
          </span>
        </div>
      </div>

      {/* Customer Details */}
      <div className="py-5 border-b border-[#ECEEE9] grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Billed To
          </div>
          <div className="mt-1 text-base font-bold text-ink">{invoice.customer_name}</div>
          {invoice.customer_phone && (
            <div className="text-xs text-ink-muted mt-0.5">
              Phone: <span className="text-ink font-medium">{invoice.customer_phone}</span>
            </div>
          )}
        </div>
        <div className="sm:text-right">
          <div className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
            Payment Summary
          </div>
          <div className="mt-1 text-sm font-semibold text-ink">
            Total: {formatINR(invoice.total_amount)}
          </div>
          <div className="text-xs text-forest font-medium">
            Received: {formatINR(invoice.received_amount)}
          </div>
          {invoice.balance_due > 0 && (
            <div className="text-xs text-amber-900 font-bold">
              Balance Due: {formatINR(invoice.balance_due)}
            </div>
          )}
        </div>
      </div>

      {/* Line Item Table */}
      <div className="py-5">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-[#DCE2DD] text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              <th className="py-2 pr-3">Description</th>
              <th className="py-2 px-2 text-right">Total</th>
              <th className="py-2 px-2 text-right">Received</th>
              <th className="py-2 pl-2 text-right">Balance Due</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-[#ECEEE9] text-sm">
              <td className="py-3.5 pr-3 font-medium text-ink">{invoice.description}</td>
              <td className="py-3.5 px-2 text-right font-semibold text-ink">
                {formatINR(invoice.total_amount)}
              </td>
              <td className="py-3.5 px-2 text-right font-semibold text-forest">
                {formatINR(invoice.received_amount)}
              </td>
              <td className="py-3.5 pl-2 text-right font-bold text-amber-900">
                {formatINR(invoice.balance_due)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Totals & Amount in Words */}
      <div className="rounded-xl bg-ivory border border-[#E4E7E1] p-4 space-y-2">
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-muted font-medium">Total Bill Amount</span>
          <span className="font-bold text-ink">{formatINR(invoice.total_amount)}</span>
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="text-ink-muted font-medium">Amount Received</span>
          <span className="font-bold text-forest">{formatINR(invoice.received_amount)}</span>
        </div>
        <div className="flex items-center justify-between text-base border-t border-[#DCE2DD] pt-2">
          <span className="font-bold text-ink">Balance Due</span>
          <span className="font-bold text-amber-900">{formatINR(invoice.balance_due)}</span>
        </div>
        <div className="pt-2 border-t border-[#E4E7E1] text-xs text-ink-muted">
          <span className="font-semibold text-ink">Amount in words: </span>
          {amountInWordsINR(invoice.total_amount)}
        </div>
      </div>

      <div className="mt-5 pt-4 border-t border-[#ECEEE9] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-ink-muted">
        <span>Generated with VoiceLedger · {invoice.business_name}</span>
        <span>Thank you for your business! · நன்றி!</span>
      </div>
    </div>
  );
};
