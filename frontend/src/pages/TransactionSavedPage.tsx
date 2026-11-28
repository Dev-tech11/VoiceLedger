import React from "react";
import { CheckCircle2, Clock, LayoutDashboard, Mic, Users } from "lucide-react";
import { TransactionTypeBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import { formatDateShort, formatINR } from "../utils/format";

export const TransactionSavedPage: React.FC = () => {
  const { navigate, savedTransaction, setSelectedCustomerId } = useApp();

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
            Saved to SQLite Database
          </p>
          <h1 className="mt-1 text-2xl font-bold text-ink">
            Transaction Confirmed · பதிவு செய்யப்பட்டது
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Your dashboard totals and customer ledger have been updated from the saved record.
          </p>
        </div>

        <div className="rounded-2xl bg-ivory border border-[#E4E7E1] p-5 text-left space-y-3">
          <div className="flex items-center justify-between gap-2">
            <TransactionTypeBadge type={savedTransaction.transaction_type} showTamil />
            <span className="text-xs font-medium text-ink-muted">
              {formatDateShort(savedTransaction.transaction_date)}
            </span>
          </div>

          <div className="text-3xl font-bold text-ink">
            {formatINR(savedTransaction.amount)}
          </div>

          <div className="text-sm font-medium text-ink">
            {savedTransaction.description}
          </div>

          {savedTransaction.customer_name && (
            <div className="text-xs text-ink-muted">
              Customer:{" "}
              <strong className="text-ink">{savedTransaction.customer_name}</strong>
            </div>
          )}
        </div>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => navigate("voice")} className="btn-primary">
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
              className="btn-mint"
            >
              <Users className="w-4 h-4" />
              <span>View Customer Ledger</span>
            </button>
          )}

          <button type="button" onClick={() => navigate("history")} className="btn-secondary">
            <Clock className="w-4 h-4" />
            <span>History</span>
          </button>

          <button type="button" onClick={() => navigate("dashboard")} className="btn-secondary">
            <LayoutDashboard className="w-4 h-4" />
            <span>Dashboard</span>
          </button>
        </div>
      </div>
    </div>
  );
};
