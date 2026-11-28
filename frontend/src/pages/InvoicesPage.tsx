import React, { useEffect, useState } from "react";
import { FileText, Mic, Search } from "lucide-react";
import { api } from "../api/client";
import { EmptyState } from "../components/EmptyState";
import { InvoiceModal } from "../components/InvoiceModal";
import { DemoBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import type { Invoice } from "../types/ledger";
import { formatDateShort, formatINR } from "../utils/format";

export const InvoicesPage: React.FC = () => {
  const { navigate, dataVersion } = useApp();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listInvoices(search.trim() || undefined)
      .then((rows) => {
        if (active) setInvoices(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load invoices.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, dataVersion]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Voice-to-Invoice · PDF &amp; WhatsApp
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Invoices · விலைப்பட்டியல்
          </h1>
          <p className="text-sm text-ink-muted">
            Search generated invoices, preview Tamil/English PDFs, print, or share with customers.
          </p>
        </div>

        <button type="button" onClick={() => navigate("voice")} className="btn-primary self-start">
          <Mic className="w-4 h-4" />
          <span>New Voice Entry</span>
        </button>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search invoice number, customer name, phone, or description..."
          className="input-field pl-10"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="card-surface p-8 text-center text-sm text-ink-muted">
          Loading invoices...
        </div>
      ) : invoices.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-6 h-6" />}
          title="No invoices generated yet"
          description="Save any sale, partial payment, or credit transaction and tap 'Generate Invoice' to create a persistent PDF invoice."
          action={
            <button type="button" onClick={() => navigate("history")} className="btn-primary">
              <span>View Saved Transactions</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => (
            <div
              key={inv.id}
              className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-forest bg-mint border border-mint-border px-2.5 py-0.5 rounded-full">
                    {inv.invoice_number}
                  </span>
                  {inv.is_demo && <DemoBadge />}
                  <span className="text-xs text-ink-muted">
                    {formatDateShort(inv.invoice_date)}
                  </span>
                </div>

                <div className="text-base font-bold text-ink">
                  {inv.customer_name}
                  {inv.customer_phone && (
                    <span className="text-xs font-medium text-ink-muted ml-2">
                      ({inv.customer_phone})
                    </span>
                  )}
                </div>
                <p className="text-sm text-ink-muted truncate">{inv.description}</p>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-[#ECEEE9]">
                <div className="text-left sm:text-right">
                  <div className="text-base font-bold text-ink">
                    {formatINR(inv.total_amount)}
                  </div>
                  <div className="text-[11px] text-ink-muted">
                    Recd {formatINR(inv.received_amount)} · Due{" "}
                    <strong className={inv.balance_due > 0 ? "text-amber-900" : "text-forest"}>
                      {formatINR(inv.balance_due)}
                    </strong>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedInvoice(inv)}
                  className="btn-mint py-2 px-3.5 text-xs min-h-[40px]"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Preview / PDF</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {selectedInvoice && (
        <InvoiceModal
          invoice={selectedInvoice}
          onClose={() => setSelectedInvoice(null)}
          onUpdated={(updated) =>
            setInvoices((prev) => prev.map((item) => (item.id === updated.id ? updated : item)))
          }
        />
      )}
    </div>
  );
};
