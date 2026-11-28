import React, { useEffect, useState } from "react";
import { Clock, Edit3, FileText, Mic, Search, Trash2 } from "lucide-react";
import { api } from "../api/client";
import { EmptyState } from "../components/EmptyState";
import { InvoiceModal } from "../components/InvoiceModal";
import { DemoBadge, TransactionTypeBadge } from "../components/StatusBadge";
import { TransactionEditModal } from "../components/TransactionEditModal";
import { useApp } from "../context/AppContext";
import type { Invoice, Transaction } from "../types/ledger";
import { formatDateShort, formatINR } from "../utils/format";

const FILTER_TABS = [
  { id: "all", label: "All" },
  { id: "sale", label: "Sales" },
  { id: "expense", label: "Expenses" },
  { id: "credit_given", label: "Credit Given" },
  { id: "repayment", label: "Repayments" },
];

export const TransactionHistoryPage: React.FC = () => {
  const { navigate, dataVersion, bumpDataVersion } = useApp();
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [filterType, setFilterType] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [invBusyId, setInvBusyId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .listTransactions({
        transaction_type: filterType,
        search: search.trim() || undefined,
      })
      .then((rows) => {
        if (active) setTransactions(rows);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [filterType, search, dataVersion]);

  const handleConfirmDelete = async (tx: Transaction) => {
    setDeleting(true);
    try {
      await api.deleteTransaction(tx.id, Boolean(tx.batch_id));
      setConfirmDeleteId(null);
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete transaction.");
    } finally {
      setDeleting(false);
    }
  };

  const handleOpenInvoice = async (tx: Transaction) => {
    setInvBusyId(tx.id);
    setError(null);
    try {
      const inv = await api.createOrGetInvoice({ transaction_id: tx.id });
      setActiveInvoice(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate invoice.");
    } finally {
      setInvBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Audit-Safe Ledger
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Transaction History · பரிவர்த்தனை வரலாறு
          </h1>
          <p className="text-sm text-ink-muted">
            Search, filter, generate PDF invoices, or correct any saved entry.
          </p>
        </div>

        <button type="button" onClick={() => navigate("voice")} className="btn-primary self-start shrink-0 whitespace-nowrap">
          <Mic className="w-4 h-4" />
          <span>New Entry</span>
        </button>
      </div>

      {/* Filters */}
      <div className="card-surface p-4 space-y-3">
        <div className="relative w-full">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search description, customer name, or transcript..."
            className="input-field pl-11 pr-4"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterType(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors min-h-[38px] ${
                filterType === tab.id
                  ? "bg-forest text-white border-forest"
                  : "bg-white text-ink-muted border-[#D4DBD6] hover:bg-ivory"
              }`}
            >
              {tab.label}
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
          Loading transactions...
        </div>
      ) : transactions.length === 0 ? (
        <EmptyState
          icon={<Clock className="w-6 h-6" />}
          title="No matching transactions"
          description="Try clearing filters or record a new transaction from Dashboard or Voice Assistant."
          action={
            <button type="button" onClick={() => navigate("voice")} className="btn-primary">
              <Mic className="w-4 h-4" />
              <span>Open Voice Assistant</span>
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {transactions.map((tx) => (
            <div
              key={tx.id}
              className="card-surface p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <TransactionTypeBadge type={tx.transaction_type} showTamil />
                  {tx.is_demo && <DemoBadge />}
                  <span className="text-xs font-medium text-ink-muted">
                    {formatDateShort(tx.transaction_date)}
                  </span>
                </div>

                <div className="text-base font-semibold text-ink break-words">
                  {tx.description}
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-muted">
                  {tx.customer_name && (
                    <span>
                      Customer: <strong className="text-ink">{tx.customer_name}</strong>
                    </span>
                  )}
                  {tx.raw_transcript && (
                    <span className="truncate max-w-full sm:max-w-md min-w-0" title={tx.raw_transcript}>
                      Transcript: “{tx.raw_transcript}”
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 border-t sm:border-t-0 pt-3 sm:pt-0 border-[#ECEEE9]">
                <div
                  className={`text-lg font-bold ${
                    tx.transaction_type === "expense"
                      ? "text-red-700"
                      : tx.transaction_type === "credit_given"
                        ? "text-amber-800"
                        : "text-forest"
                  }`}
                >
                  {tx.transaction_type === "expense" ? "-" : "+"}
                  {formatINR(tx.amount)}
                </div>

                <div className="flex items-center gap-2">
                  {tx.transaction_type !== "expense" && (
                    <button
                      type="button"
                      disabled={invBusyId === tx.id}
                      onClick={() => handleOpenInvoice(tx)}
                      className="btn-mint py-2 px-3 text-xs min-h-[38px]"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>{invBusyId === tx.id ? "..." : "Invoice"}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setEditingTx(tx)}
                    className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>

                  {confirmDeleteId === tx.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={() => handleConfirmDelete(tx)}
                        className="rounded-xl bg-red-600 text-white px-3 py-2 text-xs font-semibold hover:bg-red-700 min-h-[38px]"
                      >
                        {deleting ? "..." : tx.batch_id ? "Delete Linked" : "Confirm"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="btn-secondary py-2 px-2.5 text-xs min-h-[38px]"
                      >
                        No
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(tx.id)}
                      aria-label={`Delete transaction ${tx.id}`}
                      className="p-2 rounded-xl border border-[#D4DBD6] text-ink-muted hover:text-red-700 hover:border-red-200 min-h-[38px] min-w-[38px] flex items-center justify-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {editingTx && (
        <TransactionEditModal
          transaction={editingTx}
          onClose={() => setEditingTx(null)}
          onSaved={() => {}}
        />
      )}

      {activeInvoice && (
        <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />
      )}
    </div>
  );
};
