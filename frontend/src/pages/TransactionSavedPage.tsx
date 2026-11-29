import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, FileText, LayoutDashboard, Mic, Users } from "lucide-react";
import { api } from "../api/client";
import { InvoiceModal } from "../components/InvoiceModal";
import { TransactionTypeBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import type { Invoice } from "../types/ledger";
import { formatDateShort, formatINR } from "../utils/format";

export const TransactionSavedPage: React.FC = () => {
  const {
    navigate,
    sessionInfo,
    savedTransaction,
    savedPartialSale,
    autoGenerateInvoiceOnSave,
    setAutoGenerateInvoiceOnSave,
    setSelectedCustomerId,
  } = useApp();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [invLoading, setInvLoading] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  const handleGenerateInvoice = async () => {
    if (!savedTransaction) return;
    setInvLoading(true);
    setInvError(null);
    try {
      const created = await api.createOrGetInvoice({
        transaction_id: savedTransaction.id,
      });
      setInvoice(created);
    } catch (err) {
      setInvError(err instanceof Error ? err.message : "Could not generate invoice.");
    } finally {
      setInvLoading(false);
    }
  };

  useEffect(() => {
    if (autoGenerateInvoiceOnSave && savedTransaction && savedTransaction.transaction_type !== "expense") {
      setAutoGenerateInvoiceOnSave(false);
      void api
        .createOrGetInvoice({ transaction_id: savedTransaction.id })
        .then((created) => setInvoice(created))
        .catch(() => {});
    }
  }, [autoGenerateInvoiceOnSave, savedTransaction, setAutoGenerateInvoiceOnSave]);

  if (!savedTransaction) {
    return (
      <div className="card-surface p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-ink">No recent saved transaction</h2>
        <button type="button" onClick={() => navigate("dashboard")} className="btn-primary">
          Back to Dashboard
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div className="card-surface p-6 sm:p-8 text-center space-y-4">
        <div className="w-14 h-14 rounded-2xl bg-mint text-forest flex items-center justify-center mx-auto border border-mint-border">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-forest">
            {sessionInfo?.storage_backend === "postgresql"
              ? "Confirmed in Cloud PostgreSQL"
              : "Confirmed in SQLite Database"}
          </p>
          <h1 className="mt-1 text-2xl font-bold text-ink">
            Transaction Saved · பதிவு செய்யப்பட்டது
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Dashboard, history, and customer credit balances are updated.
          </p>
        </div>

        <div className="rounded-2xl bg-ivory border border-[#E4E7E1] p-5 text-left space-y-3">
          <div className="flex items-center justify-between gap-2">
            <TransactionTypeBadge type={savedTransaction.transaction_type} showTamil />
            <span className="text-xs font-medium text-ink-muted">
              {formatDateShort(savedTransaction.transaction_date)}
            </span>
          </div>

          {savedPartialSale ? (
            <div className="space-y-1.5">
              <div className="text-2xl font-bold text-ink">
                Total: {formatINR(savedPartialSale.total_amount)}
              </div>
              <div className="flex flex-wrap gap-4 text-xs font-semibold">
                <span className="text-forest">
                  Cash Received: {formatINR(savedPartialSale.received_amount)}
                </span>
                <span className="text-amber-900">
                  Credit Balance: {formatINR(savedPartialSale.balance_due)}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-3xl font-bold text-ink">
              {formatINR(savedTransaction.amount)}
            </div>
          )}

          <div className="text-sm font-medium text-ink">{savedTransaction.description}</div>

          {savedTransaction.customer_name && (
            <div className="text-xs text-ink-muted">
              Customer:{" "}
              <strong className="text-ink">{savedTransaction.customer_name}</strong>
              {savedTransaction.customer_phone && ` · ${savedTransaction.customer_phone}`}
            </div>
          )}
        </div>

        {invError && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            {invError}
          </div>
        )}

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          {savedTransaction.transaction_type !== "expense" && (
            <button
              type="button"
              disabled={invLoading}
              onClick={handleGenerateInvoice}
              className="btn-primary"
            >
              <FileText className="w-4 h-4" />
              <span>{invLoading ? "Generating..." : "Generate Invoice (PDF / WhatsApp)"}</span>
            </button>
          )}

          <button type="button" onClick={() => navigate("dashboard")} className="btn-mint">
            <LayoutDashboard className="w-4 h-4" />
            <span>Dashboard</span>
          </button>

          <button type="button" onClick={() => navigate("voice")} className="btn-secondary">
            <Mic className="w-4 h-4" />
            <span>Record Another</span>
          </button>

          {savedTransaction.customer_id && (
            <button
              type="button"
              onClick={() => {
                setSelectedCustomerId(savedTransaction.customer_id);
                navigate("ledger");
              }}
              className="btn-secondary"
            >
              <Users className="w-4 h-4" />
              <span>Customer Ledger</span>
            </button>
          )}

          <button type="button" onClick={() => navigate("history")} className="btn-secondary">
            <Clock className="w-4 h-4" />
            <span>History</span>
          </button>
        </div>
      </div>

      {invoice && <InvoiceModal invoice={invoice} onClose={() => setInvoice(null)} />}
    </div>
  );
};
