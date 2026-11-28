import React, { useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Contact,
  FileText,
  ShieldCheck,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { useApp } from "../context/AppContext";
import type { DraftType, TransactionType } from "../types/ledger";
import { isContactPickerSupported, pickSinglePhoneContact } from "../utils/contactsAndShare";
import { formatINR } from "../utils/format";

export const TransactionReviewPage: React.FC = () => {
  const {
    navigate,
    customers,
    reviewSession,
    setReviewSession,
    setSavedTransaction,
    setSavedPartialSale,
    setAutoGenerateInvoiceOnSave,
    bumpDataVersion,
  } = useApp();

  const [txType, setTxType] = useState<DraftType | "">(
    reviewSession?.draft.transaction_type || ""
  );
  const [amount, setAmount] = useState<string>(
    reviewSession?.draft.amount != null ? String(reviewSession.draft.amount) : ""
  );
  const [totalAmount, setTotalAmount] = useState<string>(
    reviewSession?.draft.total_amount != null
      ? String(reviewSession.draft.total_amount)
      : reviewSession?.draft.amount != null
        ? String(reviewSession.draft.amount)
        : ""
  );
  const [receivedAmount, setReceivedAmount] = useState<string>(
    reviewSession?.draft.received_amount != null
      ? String(reviewSession.draft.received_amount)
      : ""
  );
  const [description, setDescription] = useState<string>(
    reviewSession?.draft.description || ""
  );
  const [customerName, setCustomerName] = useState<string>(
    reviewSession?.draft.customer_name || ""
  );
  const [customerPhone, setCustomerPhone] = useState<string>(
    reviewSession?.draft.customer_phone || ""
  );
  const [txDate, setTxDate] = useState<string>(
    reviewSession?.draft.transaction_date || new Date().toISOString().slice(0, 10)
  );
  const [prepareInvoice, setPrepareInvoice] = useState<boolean>(
    Boolean(reviewSession?.draft.suggest_invoice)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!reviewSession) {
    return (
      <div className="card-surface p-8 text-center space-y-4">
        <h2 className="text-lg font-bold text-ink">No draft to review</h2>
        <p className="text-sm text-ink-muted">
          Speak on the Dashboard or dictate in Voice Assistant first.
        </p>
        <button type="button" onClick={() => navigate("dashboard")} className="btn-primary">
          Back to Dashboard
        </button>
      </div>
    );
  }

  const missingSet = new Set(reviewSession.draft.missing_fields);
  const uncertainSet = new Set(reviewSession.draft.uncertain_fields);
  const isPartial = txType === "partial_sale";
  const needsCustomer =
    txType === "credit_given" || txType === "repayment" || txType === "partial_sale";

  const parsedTotal = Number(totalAmount) || 0;
  const parsedReceived = Number(receivedAmount) || 0;
  const computedBalance = Math.max(0, Math.round((parsedTotal - parsedReceived) * 100) / 100);

  const handlePickContact = async () => {
    try {
      const picked = await pickSinglePhoneContact();
      if (picked) {
        if (picked.name) setCustomerName(picked.name);
        if (picked.phone) setCustomerPhone(picked.phone);
      }
    } catch {
      // Ignore if cancelled
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!txType) {
      setError("Please select the transaction type before saving.");
      return;
    }
    if (!description.trim()) {
      setError("Please enter a short description.");
      return;
    }
    if (needsCustomer && !customerName.trim()) {
      setError("Customer name is required for customer credit, repayment, or partial payment.");
      return;
    }

    setSaving(true);
    try {
      if (isPartial) {
        if (!Number.isFinite(parsedTotal) || parsedTotal <= 0) {
          setError("Please enter a valid positive total sale amount.");
          setSaving(false);
          return;
        }
        if (!Number.isFinite(parsedReceived) || parsedReceived < 0 || parsedReceived > parsedTotal) {
          setError("Received amount must be between ₹0 and total amount.");
          setSaving(false);
          return;
        }
        const ps = await api.createPartialSale({
          total_amount: parsedTotal,
          received_amount: parsedReceived,
          description: description.trim(),
          customer_name: customerName.trim() || null,
          customer_phone: customerPhone.trim() || null,
          transaction_date: txDate,
          raw_transcript: reviewSession.transcript,
          input_source: reviewSession.inputSource,
          language: reviewSession.language,
          client_request_id: reviewSession.clientRequestId,
        });
        setSavedPartialSale(ps);
        setSavedTransaction(ps.primary_transaction);
        setAutoGenerateInvoiceOnSave(prepareInvoice);
        setReviewSession(null);
        bumpDataVersion();
        navigate("saved");
      } else {
        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount <= 0) {
          setError("Please enter a valid positive amount in rupees.");
          setSaving(false);
          return;
        }
        const saved = await api.createTransaction({
          transaction_type: txType as TransactionType,
          amount: numAmount,
          description: description.trim(),
          customer_name: customerName.trim() || null,
          customer_phone: customerPhone.trim() || null,
          transaction_date: txDate,
          raw_transcript: reviewSession.transcript,
          input_source: reviewSession.inputSource,
          language: reviewSession.language,
          client_request_id: reviewSession.clientRequestId,
        });
        setSavedPartialSale(null);
        setSavedTransaction(saved);
        setAutoGenerateInvoiceOnSave(prepareInvoice && txType !== "expense");
        setReviewSession(null);
        bumpDataVersion();
        navigate("saved");
      }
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
    navigate("dashboard");
  };

  return (
    <div className="space-y-5 max-w-3xl pb-16 sm:pb-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Step 2 of 2 · Review &amp; Confirm
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Editable Transaction Review · சரிபார்ப்பு
          </h1>
          <p className="text-sm text-ink-muted">
            Nothing is saved yet. Verify or edit fields below, then tap Confirm &amp; Save.
          </p>
        </div>
        <button type="button" onClick={handleCancel} className="btn-secondary shrink-0">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      </div>

      {/* Preserved Transcript */}
      <div className="card-surface p-4 space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
            Transcript
          </span>
          <span className="text-xs font-semibold rounded-full bg-mint text-forest px-2.5 py-0.5 border border-mint-border">
            Confidence: {reviewSession.draft.confidence.toUpperCase()}
          </span>
        </div>
        <p className="text-sm sm:text-base font-medium text-ink">{reviewSession.transcript}</p>
      </div>

      {/* Warnings */}
      {reviewSession.draft.warnings.length > 0 && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Clarification Needed</span>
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
              <span className="text-amber-700 font-semibold">(Verify)</span>
            )}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {(
              [
                ["sale", "Cash Sale", "விற்பனை · Full cash"],
                ["partial_sale", "Partial Payment", "பகுதி பணம் + கடன்"],
                ["expense", "Expense", "செலவு · Cash spent"],
                ["credit_given", "Credit Given", "கடன் வழங்கல் · Receivable"],
                ["repayment", "Repayment", "கடன் திருப்பி · Reduces due"],
              ] as const
            ).map(([val, title, sub]) => (
              <button
                key={val}
                type="button"
                onClick={() => {
                  setTxType(val);
                  if (val === "partial_sale" && !totalAmount && amount) {
                    setTotalAmount(amount);
                  }
                }}
                className={`p-3 rounded-xl border text-left transition-colors min-h-[54px] ${
                  txType === val
                    ? "bg-forest text-white border-forest shadow-sm"
                    : missingSet.has("transaction_type")
                      ? "bg-amber-50/70 border-amber-300 text-ink hover:bg-amber-50"
                      : "bg-white border-[#D4DBD6] text-ink hover:bg-ivory"
                }`}
              >
                <div className="text-xs font-bold">{title}</div>
                <div
                  className={`text-[11px] mt-0.5 ${
                    txType === val ? "text-white/80" : "text-ink-muted"
                  }`}
                >
                  {sub}
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Amount Fields */}
        {isPartial ? (
          <div className="rounded-xl bg-mint/45 border border-mint-border p-4 space-y-3">
            <div className="text-xs font-bold text-forest uppercase">
              Partial-Payment Breakdown (Atomic Cash + Credit)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="review-total" className="block text-xs font-bold text-ink mb-1">
                  Total Bill (₹)
                </label>
                <input
                  id="review-total"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  className="input-field font-bold"
                  required
                />
              </div>
              <div>
                <label htmlFor="review-received" className="block text-xs font-bold text-ink mb-1">
                  Cash Received (₹)
                </label>
                <input
                  id="review-received"
                  type="number"
                  step="0.01"
                  min="0"
                  value={receivedAmount}
                  onChange={(e) => setReceivedAmount(e.target.value)}
                  className="input-field font-bold"
                  required
                />
              </div>
              <div>
                <div className="block text-xs font-bold text-ink mb-1">Balance Credit</div>
                <div className="input-field bg-amber-50 border-amber-200 font-bold text-amber-900 flex items-center">
                  {formatINR(computedBalance)}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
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
        )}

        {isPartial && (
          <div>
            <label htmlFor="review-date-partial" className="block text-xs font-bold text-ink mb-1.5">
              Transaction Date
            </label>
            <input
              id="review-date-partial"
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="input-field max-w-xs"
              required
            />
          </div>
        )}

        {/* Customer Match Suggestions (Never silent overwrite) */}
        {reviewSession.draft.suggested_customers.length > 0 && (
          <div className="rounded-xl bg-ivory border border-[#DCE2DD] p-3 space-y-2">
            <div className="text-xs font-semibold text-ink">
              Existing Customer Suggestions (tap to apply):
            </div>
            <div className="flex flex-wrap gap-2">
              {reviewSession.draft.suggested_customers.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setCustomerName(s.name);
                    if (s.phone) setCustomerPhone(s.phone);
                  }}
                  className="rounded-lg bg-white border border-mint-border px-3 py-1.5 text-xs font-semibold text-forest hover:bg-mint"
                >
                  {s.name} {s.phone ? `(${s.phone})` : ""}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Customer Name & Optional Phone */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="review-customer" className="text-xs font-bold text-ink">
                Customer Name {needsCustomer ? "(Required)" : "(Optional)"}
              </label>
              {isContactPickerSupported() && (
                <button
                  type="button"
                  onClick={handlePickContact}
                  className="text-[11px] font-semibold text-forest hover:underline inline-flex items-center gap-1"
                >
                  <Contact className="w-3 h-3" />
                  <span>Phone Contact</span>
                </button>
              )}
            </div>
            <input
              id="review-customer"
              list="review-customer-list"
              type="text"
              value={customerName}
              onChange={(e) => {
                const val = e.target.value;
                setCustomerName(val);
                const exact = customers.find(
                  (c) => c.name.toLowerCase() === val.trim().toLowerCase()
                );
                if (exact?.phone && !customerPhone) {
                  setCustomerPhone(exact.phone);
                }
              }}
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

          <div>
            <label htmlFor="review-phone" className="block text-xs font-bold text-ink mb-1.5">
              Customer Phone (Optional, for WhatsApp)
            </label>
            <input
              id="review-phone"
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="e.g., 9876543210"
              className="input-field"
            />
          </div>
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

        {/* Optional Invoice Toggle */}
        {txType !== "expense" && (
          <label className="flex items-center gap-2.5 text-xs font-medium text-ink cursor-pointer select-none">
            <input
              type="checkbox"
              checked={prepareInvoice}
              onChange={(e) => setPrepareInvoice(e.target.checked)}
              className="w-4 h-4 rounded accent-forest"
            />
            <FileText className="w-4 h-4 text-forest" />
            <span>Open Invoice Preview right after saving</span>
          </label>
        )}

        {/* Sticky mobile-friendly Confirm & Save bar */}
        <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-[#ECEEE9]">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <ShieldCheck className="w-4 h-4 text-forest shrink-0" />
            <span>Protected against duplicate saves.</span>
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
