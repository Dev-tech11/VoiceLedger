import React, { useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { api } from "../api/client";
import { useApp } from "../context/AppContext";
import type { Transaction, TransactionType } from "../types/ledger";

interface TransactionEditModalProps {
  transaction: Transaction;
  onClose: () => void;
  onSaved: () => void;
}

export const TransactionEditModal: React.FC<TransactionEditModalProps> = ({
  transaction,
  onClose,
  onSaved,
}) => {
  const { customers, bumpDataVersion } = useApp();
  const isLinkedPartial =
    Boolean(transaction.batch_id) && transaction.sale_total_amount != null;

  const [txType, setTxType] = useState<TransactionType>(transaction.transaction_type);
  const [amount, setAmount] = useState<string>(String(transaction.amount));
  const [totalAmount, setTotalAmount] = useState<string>(
    String(transaction.sale_total_amount ?? transaction.amount)
  );
  const [receivedAmount, setReceivedAmount] = useState<string>(
    String(transaction.sale_received_amount ?? transaction.amount)
  );
  const [description, setDescription] = useState<string>(transaction.description);
  const [customerName, setCustomerName] = useState<string>(transaction.customer_name || "");
  const [txDate, setTxDate] = useState<string>(transaction.transaction_date);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsCustomer = txType === "credit_given" || txType === "repayment" || isLinkedPartial;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!description.trim()) {
      setError("Please enter a description.");
      return;
    }
    if (needsCustomer && !customerName.trim()) {
      setError("Customer name is required for customer credit, repayment, or partial payment.");
      return;
    }

    setSaving(true);
    try {
      if (isLinkedPartial && transaction.batch_id) {
        const tot = Number(totalAmount);
        const rec = Number(receivedAmount);
        if (!Number.isFinite(tot) || tot <= 0) {
          setError("Please enter a valid positive total bill amount.");
          setSaving(false);
          return;
        }
        if (!Number.isFinite(rec) || rec < 0 || rec > tot) {
          setError("Received amount must be between ₹0 and Total Bill.");
          setSaving(false);
          return;
        }
        await api.updatePartialSaleBatch(transaction.batch_id, {
          total_amount: tot,
          received_amount: rec,
          description: description.trim(),
          customer_name: customerName.trim() || null,
          transaction_date: txDate,
        });
      } else {
        const numAmount = Number(amount);
        if (!Number.isFinite(numAmount) || numAmount <= 0) {
          setError("Please enter a valid amount greater than 0.");
          setSaving(false);
          return;
        }
        await api.updateTransaction(transaction.id, {
          transaction_type: txType,
          amount: numAmount,
          description: description.trim(),
          customer_name: customerName.trim() || null,
          clear_customer: !customerName.trim(),
          transaction_date: txDate,
        });
      }
      bumpDataVersion();
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update transaction.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[1px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-tx-title"
    >
      <div className="bg-white rounded-2xl border border-[#E4E7E1] shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#ECEEE9]">
          <div>
            <h2 id="edit-tx-title" className="text-base font-bold text-ink">
              {isLinkedPartial
                ? "Correct Linked Partial-Payment Sale"
                : `Correct Transaction #${transaction.id}`}
            </h2>
            <p className="text-xs text-ink-muted">
              Updates SQLite ledger, recalculates totals, and syncs any linked invoice automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl hover:bg-ivory text-ink-muted"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {transaction.raw_transcript && (
            <div className="rounded-xl bg-ivory p-3 border border-[#E4E7E1]">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                Original Transcript
              </div>
              <div className="mt-1 text-sm text-ink">{transaction.raw_transcript}</div>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!isLinkedPartial && (
            <div>
              <label className="block text-xs font-semibold text-ink mb-1.5">
                Transaction Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ["sale", "Sale / Income"],
                    ["expense", "Expense"],
                    ["credit_given", "Credit Given"],
                    ["repayment", "Repayment"],
                  ] as const
                ).map(([val, text]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTxType(val)}
                    className={`px-3 py-2.5 rounded-xl border text-xs font-semibold text-left transition-colors min-h-[44px] ${
                      txType === val
                        ? "bg-forest text-white border-forest"
                        : "bg-white text-ink border-[#D4DBD6] hover:bg-ivory"
                    }`}
                  >
                    {text}
                  </button>
                ))}
              </div>
            </div>
          )}

          {isLinkedPartial ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-mint/40 border border-mint-border p-3.5">
              <div>
                <label htmlFor="edit-total" className="block text-xs font-semibold text-ink mb-1">
                  Total Bill (₹)
                </label>
                <input
                  id="edit-total"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={totalAmount}
                  onChange={(e) => setTotalAmount(e.target.value)}
                  className="input-field font-semibold"
                  required
                />
              </div>
              <div>
                <label htmlFor="edit-received" className="block text-xs font-semibold text-ink mb-1">
                  Cash Received (₹)
                </label>
                <input
                  id="edit-received"
                  type="number"
                  step="0.01"
                  min="0"
                  value={receivedAmount}
                  onChange={(e) => setReceivedAmount(e.target.value)}
                  className="input-field font-semibold"
                  required
                />
              </div>
            </div>
          ) : (
            <div>
              <label htmlFor="edit-amount" className="block text-xs font-semibold text-ink mb-1.5">
                Amount (₹)
              </label>
              <input
                id="edit-amount"
                type="number"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="input-field font-semibold"
                required
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="edit-customer" className="block text-xs font-semibold text-ink mb-1.5">
                Customer Name {needsCustomer ? "(Required)" : "(Optional)"}
              </label>
              <input
                id="edit-customer"
                list="edit-customer-options"
                type="text"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="e.g., Ravi or ரவி"
                className="input-field"
              />
              <datalist id="edit-customer-options">
                {customers.map((c) => (
                  <option key={c.id} value={c.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="edit-date" className="block text-xs font-semibold text-ink mb-1.5">
                Transaction Date
              </label>
              <input
                id="edit-date"
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="input-field"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-desc" className="block text-xs font-semibold text-ink mb-1.5">
              Description
            </label>
            <input
              id="edit-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="input-field"
              required
            />
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? "Saving..." : "Save Correction"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
