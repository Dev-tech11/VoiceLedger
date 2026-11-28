import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { useApp } from "../context/AppContext";
import type { TransactionType } from "../types/ledger";

export const TransactionReviewPage: React.FC = () => {
  const {
    navigate,
    customers,
    reviewSession,
    setReviewSession,
    setSavedTransaction,
    bumpDataVersion,
  } = useApp();

  const [txType, setTxType] = useState<TransactionType | "">(
    reviewSession?.draft.transaction_type || ""
  );
  const [amount, setAmount] = useState<string>(
    reviewSession?.draft.amount != null ? String(reviewSession.draft.amount) : ""
  );
  const [description, setDescription] = useState<string>(
    reviewSession?.draft.description || ""
  );
  const [customerName, setCustomerName] = useState<string>(
    reviewSession?.draft.customer_name || ""
  );
  const [txDate, setTxDate] = useState<string>(
    reviewSession?.draft.transaction_date || new Date().toISOString().slice(0, 10)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reviewSession) {
    return (
      <div className="card-surface p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-ink">No draft to review</h2>
        <p className="text-sm text-ink-muted">
          Dictate or enter a transaction in the Voice Assistant first.
        </p>
        <button type="button" onClick={() => navigate("voice")} className="btn-primary">
          Go to Voice Assistant
        </button>
      </div>
    );
  }

  const missingSet = new Set(reviewSession.draft.missing_fields);
  const uncertainSet = new Set(reviewSession.draft.uncertain_fields);
  const needsCustomer = txType === "credit_given" || txType === "repayment";

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!txType) {
      setError("Please select the transaction type before saving.");
      return;
    }
    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setError("Please enter a valid positive amount in rupees.");
      return;
    }
    if (!description.trim()) {
      setError("Please enter a short description.");
      return;
    }
    if (needsCustomer && !customerName.trim()) {
      setError("Customer name is required for customer credit or repayment.");
      return;
    }

    setSaving(true);
    try {
      const saved = await api.createTransaction({
        transaction_type: txType,
        amount: numAmount,
        description: description.trim(),
        customer_name: customerName.trim() || null,
        transaction_date: txDate,
        raw_transcript: reviewSession.transcript,
        input_source: reviewSession.inputSource,
        language: reviewSession.language,
        client_request_id: reviewSession.clientRequestId,
      });
      setSavedTransaction(saved);
      setReviewSession(null);
      bumpDataVersion();
      navigate("saved");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setError(err.message);
      } else {
        setError(err instanceof Error ? err.message : "Could not save transaction.");
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setReviewSession(null);
    navigate("voice");
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Step 2 of 2 · Review &amp; Confirm
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Transaction Review · சரிபார்ப்பு
          </h1>
          <p className="text-sm text-ink-muted">
            Nothing is saved yet. Correct any field below, then tap Confirm &amp; Save.
          </p>
        </div>
        <button type="button" onClick={handleCancel} className="btn-secondary">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      </div>

      {/* Preserved Transcript */}
      <div className="card-surface p-4 sm:p-5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
            Interpreted Transcript
          </span>
          <span className="text-xs font-semibold rounded-full bg-mint text-forest px-2.5 py-0.5 border border-mint-border">
            Confidence: {reviewSession.draft.confidence.toUpperCase()}
          </span>
        </div>
        <p className="text-base font-medium text-ink">{reviewSession.transcript}</p>
      </div>

      {/* Missing / Uncertain Warnings */}
      {reviewSession.draft.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Please verify highlighted fields</span>
          </div>
          <ul className="list-disc list-inside text-xs text-amber-900 space-y-1">
            {reviewSession.draft.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleConfirm} className="card-surface p-5 sm:p-6 space-y-5">
        {/* Type Selector */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wide text-ink mb-2">
            Transaction Type{" "}
            {(missingSet.has("transaction_type") || uncertainSet.has("transaction_type")) && (
              <span className="text-amber-700 font-semibold">(Needs verification)</span>
            )}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(
              [
                ["sale", "Sale / Income", "விற்பனை · Cash received"],
                ["expense", "Expense", "செலவு · Cash spent"],
                ["credit_given", "Credit Given", "கடன் வழங்கல் · Receivable"],
                ["repayment", "Repayment Received", "கடன் திருப்பி · Reduces balance"],
              ] as const
            ).map(([val, title, sub]) => (
              <button
                key={val}
                type="button"
                onClick={() => setTxType(val)}
                className={`p-3.5 rounded-xl border text-left transition-colors min-h-[58px] ${
                  txType === val
                    ? "bg-forest text-white border-forest shadow-sm"
                    : missingSet.has("transaction_type")
                      ? "bg-amber-50/70 border-amber-300 text-ink hover:bg-amber-50"
                      : "bg-white border-[#D4DBD6] text-ink hover:bg-ivory"
                }`}
              >
                <div className="text-sm font-bold">{title}</div>
                <div
                  className={`text-xs mt-0.5 ${
                    txType === val ? "text-white/80" : "text-ink-muted"
                  }`}
                >
                  {sub}
                </div>
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Amount */}
          <div>
            <label htmlFor="review-amount" className="block text-xs font-bold text-ink mb-1.5">
              Amount (₹){" "}
              {missingSet.has("amount") && !amount && (
                <span className="text-amber-700">(Required)</span>
              )}
            </label>
            <input
              id="review-amount"
              type="number"
              step="0.01"
              min="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="Enter amount e.g. 500"
              className={`input-field text-base font-bold ${
                missingSet.has("amount") && !amount
                  ? "border-amber-400 bg-amber-50/60"
                  : ""
              }`}
              required
            />
          </div>

          {/* Date */}
          <div>
            <label htmlFor="review-date" className="block text-xs font-bold text-ink mb-1.5">
              Transaction Date
            </label>
            <input
              id="review-date"
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-field"
              required
            />
          </div>
        </div>

        {/* Customer */}
        <div>
          <label htmlFor="review-customer" className="block text-xs font-bold text-ink mb-1.5">
            Customer Name{" "}
            {needsCustomer ? (
              <span className="text-amber-700">(Required for credit/repayment)</span>
            ) : (
              <span className="text-ink-muted font-normal">(Optional)</span>
            )}
          </label>
          <input
            id="review-customer"
            list="review-customer-list"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g., Ravi or ரவி"
            className={`input-field ${
              needsCustomer && !customerName.trim()
                ? "border-amber-400 bg-amber-50/60"
                : ""
            }`}
          />
          <datalist id="review-customer-list">
            {customers.map((c) => (
              <option key={c.id} value={c.name} />
            ))}
          </datalist>
        </div>

        {/* Description */}
        <div>
          <label htmlFor="review-description" className="block text-xs font-bold text-ink mb-1.5">
            Description
          </label>
          <input
            id="review-description"
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief note about this transaction"
            className="input-field"
            required
          />
        </div>

        <div className="pt-2 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-[#ECEEE9]">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <ShieldCheck className="w-4 h-4 text-forest shrink-0" />
            <span>Protected against accidental duplicate saves.</span>
          </div>

          <div className="flex items-center gap-3">
            <button type="button" onClick={handleCancel} className="btn-secondary flex-1 sm:flex-none">
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="btn-primary flex-1 sm:flex-none"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Confirm & Save"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
