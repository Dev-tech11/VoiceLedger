import React, { useEffect, useState } from "react";
import { Archive, FileText, Mic, RotateCcw, Search, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { EmptyState } from "../components/EmptyState";
import { InvoiceModal } from "../components/InvoiceModal";
import { DemoBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import type { Invoice, InvoiceStatusFilter, InvoiceSummary } from "../types/ledger";
import { formatDateShort, formatINR } from "../utils/format";

export const InvoicesPage: React.FC = () => {
  const { navigate, dataVersion, bumpDataVersion } = useApp();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [summary, setSummary] = useState<InvoiceSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState<InvoiceStatusFilter>("active");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    Promise.all([
      api.listInvoices(search.trim() || undefined, statusFilter),
      api.getInvoiceSummary(),
    ])
      .then(([rows, sum]) => {
        if (!active) return;
        setInvoices(rows);
        setSummary(sum);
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
  }, [search, statusFilter, dataVersion]);

  const handleArchive = async (inv: Invoice) => {
    setBusyId(inv.id);
    setError(null);
    try {
      await api.archiveInvoice(inv.id);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not archive invoice.");
    } finally {
      setBusyId(null);
    }
  };

  const handleRestore = async (inv: Invoice) => {
    setBusyId(inv.id);
    setError(null);
    try {
      await api.restoreInvoice(inv.id);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not restore invoice.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteDemo = async (inv: Invoice) => {
    setBusyId(inv.id);
    setError(null);
    try {
      await api.deleteDemoInvoice(inv.id);
      setConfirmDeleteId(null);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete demo invoice.");
    } finally {
      setBusyId(null);
    }
  };

  const filterTabs: Array<{ id: InvoiceStatusFilter; label: string; count?: number }> = [
    { id: "active", label: "Active", count: summary?.active_count },
    { id: "voided", label: "Voided", count: summary?.voided_count },
    { id: "archived", label: "Archived", count: summary?.archived_count },
    {
      id: "all",
      label: "All",
      count: summary
        ? summary.active_count + summary.voided_count + summary.archived_count
        : undefined,
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Voice-to-Invoice · Lifecycle &amp; Audit
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Invoices · விலைப்பட்டியல்
          </h1>
          <p className="text-sm text-ink-muted">
            Active invoices reflect live transactions; voided invoices preserve original figures
            and are excluded from active totals.
          </p>
        </div>

        <button type="button" onClick={() => navigate("voice")} className="btn-primary self-start shrink-0 whitespace-nowrap">
          <Mic className="w-4 h-4" />
          <span>New Voice Entry</span>
        </button>
      </div>

      {/* Active-Only Invoice Totals Strip */}
      {summary && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="card-surface p-4">
            <div className="text-xs font-semibold uppercase text-ink-muted">
              Active Invoices Billed
            </div>
            <div className="mt-1 text-2xl font-bold text-ink">
              {formatINR(summary.active_total_amount)}
            </div>
            <div className="text-[11px] text-ink-muted mt-0.5">
              {summary.active_count} active (voided &amp; archived excluded)
            </div>
          </div>
          <div className="card-surface p-4 border-mint-border bg-mint/50">
            <div className="text-xs font-semibold uppercase text-ink-muted">
              Active Received
            </div>
            <div className="mt-1 text-2xl font-bold text-forest">
              {formatINR(summary.active_received_amount)}
            </div>
          </div>
          <div className="card-surface p-4 border-amber-200 bg-amber-50/50">
            <div className="text-xs font-semibold uppercase text-ink-muted">
              Active Balance Due
            </div>
            <div className="mt-1 text-2xl font-bold text-amber-900">
              {formatINR(summary.active_balance_due)}
            </div>
          </div>
        </div>
      )}

      {/* Search + Status Filter Tabs */}
      <div className="card-surface p-4 space-y-3">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search invoice number, customer name, phone, or description..."
            className="input-field pl-11 pr-4"
          />
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Invoice status filter">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={statusFilter === tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors min-h-[38px] inline-flex items-center gap-1.5 ${
                statusFilter === tab.id
                  ? "bg-forest text-white border-forest"
                  : "bg-white text-ink-muted border-[#D4DBD6] hover:bg-ivory"
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    statusFilter === tab.id
                      ? "bg-white/20 text-white"
                      : "bg-ivory text-ink"
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>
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
          title={`No ${statusFilter === "all" ? "" : statusFilter} invoices found`}
          description={
            statusFilter === "active"
              ? "Save any sale, partial payment, or credit transaction and tap 'Generate Invoice' to create an active invoice."
              : `No invoices match the '${statusFilter}' filter.`
          }
          action={
            statusFilter === "active" ? (
              <button type="button" onClick={() => navigate("history")} className="btn-primary">
                <span>View Saved Transactions</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setStatusFilter("active")}
                className="btn-secondary"
              >
                <span>Show Active Invoices</span>
              </button>
            )
          }
        />
      ) : (
        <div className="space-y-3">
          {invoices.map((inv) => {
            const isVoided = inv.status === "voided";
            const isArchived = inv.status === "archived";
            const isCancelled = isVoided || isArchived;

            return (
              <div
                key={inv.id}
                className={`card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 ${
                  isCancelled ? "opacity-85 bg-ivory/40" : ""
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-forest bg-mint border border-mint-border px-2.5 py-0.5 rounded-full">
                      {inv.invoice_number}
                    </span>
                    {isVoided && (
                      <span className="text-[10px] font-bold uppercase text-red-800 bg-red-100 border border-red-200 px-2 py-0.5 rounded-full">
                        VOIDED
                      </span>
                    )}
                    {isArchived && (
                      <span className="text-[10px] font-bold uppercase text-slate-700 bg-slate-100 border border-slate-300 px-2 py-0.5 rounded-full">
                        ARCHIVED
                      </span>
                    )}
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
                  {inv.sync_note && (
                    <p
                      className={`text-[11px] font-medium ${
                        isCancelled ? "text-red-700" : "text-forest"
                      }`}
                    >
                      {inv.sync_note}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-[#ECEEE9]">
                  <div className="text-left sm:text-right mr-1">
                    <div
                      className={`text-base font-bold ${
                        isCancelled ? "line-through text-ink-muted" : "text-ink"
                      }`}
                    >
                      {formatINR(inv.total_amount)}
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      Recd {formatINR(inv.received_amount)} · Due{" "}
                      <strong
                        className={
                          isCancelled
                            ? "text-ink-muted"
                            : inv.balance_due > 0
                              ? "text-amber-900"
                              : "text-forest"
                        }
                      >
                        {formatINR(inv.balance_due)}
                      </strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedInvoice(inv)}
                      className="btn-mint py-2 px-3 text-xs min-h-[38px]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Preview / PDF</span>
                    </button>

                    {isVoided && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => handleArchive(inv)}
                        className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>{busyId === inv.id ? "..." : "Archive"}</span>
                      </button>
                    )}

                    {isArchived && (
                      <button
                        type="button"
                        disabled={busyId === inv.id}
                        onClick={() => handleRestore(inv)}
                        className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{busyId === inv.id ? "..." : "Restore"}</span>
                      </button>
                    )}

                    {inv.is_demo && (
                      confirmDeleteId === inv.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === inv.id}
                            onClick={() => handleDeleteDemo(inv)}
                            className="rounded-xl bg-red-600 text-white px-3 py-2 text-xs font-semibold hover:bg-red-700 min-h-[38px]"
                          >
                            {busyId === inv.id ? "..." : "Confirm Delete"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="btn-secondary py-2 px-2.5 text-xs min-h-[38px]"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(inv.id)}
                          className="btn-secondary py-2 px-3 text-xs min-h-[38px] text-red-700 border-red-200 hover:bg-red-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete Demo</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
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
