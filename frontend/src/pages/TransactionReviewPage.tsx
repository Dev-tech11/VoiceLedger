import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Contact,
  FileText,
  Mic,
  ShieldCheck,
  Sparkles,
  Square,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import { useApp } from "../context/AppContext";
import { useSpeechRecognition } from "../hooks/useSpeechRecognition";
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
  const [selectedCustomerId, setSelectedCustomerId] = useState<number | null>(
    reviewSession?.draft.matched_customer_id || null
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

  // Explicit user confirmation for remembering customer alias / vocabulary correction
  const [pendingAliasSpoken, setPendingAliasSpoken] = useState<string | null>(null);
  const [rememberAlias, setRememberAlias] = useState<boolean>(false);
  const [pendingVocabPair, setPendingVocabPair] = useState<{
    spoken: string;
    corrected: string;
    category: "product" | "business_term";
  } | null>(null);
  const [rememberVocab, setRememberVocab] = useState<boolean>(false);

  const [dictateTarget, setDictateTarget] = useState<"customer" | "description" | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!reviewSession) return;
    setTxType(reviewSession.draft.transaction_type || "");
    setAmount(reviewSession.draft.amount != null ? String(reviewSession.draft.amount) : "");
    setTotalAmount(
      reviewSession.draft.total_amount != null
        ? String(reviewSession.draft.total_amount)
        : reviewSession.draft.amount != null
          ? String(reviewSession.draft.amount)
          : ""
    );
    setReceivedAmount(
      reviewSession.draft.received_amount != null
        ? String(reviewSession.draft.received_amount)
        : ""
    );
    setDescription(reviewSession.draft.description || "");
    setCustomerName(reviewSession.draft.customer_name || "");
    setSelectedCustomerId(reviewSession.draft.matched_customer_id || null);
    setCustomerPhone(reviewSession.draft.customer_phone || "");
    setTxDate(reviewSession.draft.transaction_date || new Date().toISOString().slice(0, 10));
    setPrepareInvoice(Boolean(reviewSession.draft.suggest_invoice));
    setError(null);
  }, [reviewSession]);

  const fieldSpeech = useSpeechRecognition({
    initialLang: reviewSession?.language === "ta" ? "ta-IN" : "en-IN",
    hintNames: customers.map((c) => c.name),
    onFinalText: (segment) => {
      if (dictateTarget === "customer") {
        setCustomerName(segment);
        setSelectedCustomerId(null);
      } else if (dictateTarget === "description") {
        setDescription(segment);
      }
      setDictateTarget(null);
    },
  });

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

  const applySuggestedCustomer = (
    cid: number,
    name: string,
    phone: string | null,
    originalSpoken?: string
  ) => {
    const priorText = (originalSpoken || customerName).trim();
    if (priorText && priorText.toLowerCase() !== name.toLowerCase()) {
      setPendingAliasSpoken(priorText);
    }
    setSelectedCustomerId(cid);
    setCustomerName(name);
    if (phone) setCustomerPhone(phone);
  };

  const applyVocabCorrection = (
    originalText: string,
    suggestedText: string,
    category: "product" | "business_term"
  ) => {
    const cleanTarget = suggestedText.replace(/\s*\(.*?\)\s*/g, "").trim();
    const regex = new RegExp(`\\b${originalText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi");
    setDescription((prev) => prev.replace(regex, cleanTarget));
    setPendingVocabPair({ spoken: originalText, corrected: cleanTarget, category });
  };

  const toggleFieldDictation = (target: "customer" | "description") => {
    if (fieldSpeech.status === "listening") {
      fieldSpeech.stop();
      setDictateTarget(null);
      return;
    }
    setDictateTarget(target);
    fieldSpeech.start();
  };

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
      // Persist explicitly confirmed alias / vocabulary corrections first if opted in
      if (rememberAlias && pendingAliasSpoken && selectedCustomerId) {
        try {
          await api.addCustomerAlias(selectedCustomerId, pendingAliasSpoken);
        } catch {
          // Non-fatal if alias already existed
        }
      }
      if (rememberVocab && pendingVocabPair) {
        try {
          await api.saveVocabularyCorrection(
            pendingVocabPair.spoken,
            pendingVocabPair.corrected,
            pendingVocabPair.category
          );
        } catch {
          // Non-fatal
        }
      }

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
          customer_id: selectedCustomerId,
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
          customer_id: selectedCustomerId,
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
    <div className="space-y-5 max-w-3xl pb-20 sm:pb-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Step 2 of 2 · Smart Correction &amp; Review
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Editable Transaction Review · சரிபார்ப்பு
          </h1>
          <p className="text-sm text-ink-muted">
            Original transcript is preserved. Verify or correct any field, then tap Confirm &amp; Save.
          </p>
        </div>
        <button type="button" onClick={handleCancel} className="btn-secondary shrink-0">
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
      </div>

      {/* Preserved Original Transcript */}
      <div className="card-surface p-4 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-ink-muted">
            Original Transcript (Preserved)
          </span>
          <div className="flex items-center gap-2">
            {reviewSession.draft.matched_alias && (
              <span className="text-[11px] font-semibold rounded-full bg-ivory border border-[#D4DBD6] px-2.5 py-0.5 text-ink">
                Alias: “{reviewSession.draft.matched_alias}” → {reviewSession.draft.customer_name}
              </span>
            )}
            <span className="text-xs font-semibold rounded-full bg-mint text-forest px-2.5 py-0.5 border border-mint-border">
              Confidence: {reviewSession.draft.confidence.toUpperCase()}
            </span>
          </div>
        </div>
        <p className="text-sm sm:text-base font-medium text-ink">{reviewSession.transcript}</p>
        {reviewSession.correctedTranscript &&
          reviewSession.correctedTranscript !== reviewSession.transcript && (
            <p className="text-xs text-forest">
              With remembered corrections: <strong>{reviewSession.correctedTranscript}</strong>
            </p>
          )}
      </div>

      {/* Clarification & Warnings */}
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

      {/* Smart Correction Chips (Customer Phonetics, Tamil/English, Speech Alternatives & Vocabulary) */}
      {(reviewSession.draft.possible_corrections.length > 0 ||
        reviewSession.draft.suggested_customers.length > 0) && (
        <div className="card-surface p-4 space-y-3 border-mint-border bg-mint/25">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-forest">
            <Sparkles className="w-4 h-4" />
            <span>Smart Correction Suggestions (Tap to apply — never auto-overwritten)</span>
          </div>

          <div className="flex flex-wrap gap-2">
            {reviewSession.draft.suggested_customers.map((s) => (
              <button
                key={`cust-${s.id}`}
                type="button"
                onClick={() => applySuggestedCustomer(s.id, s.name, s.phone)}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-colors text-left ${
                  selectedCustomerId === s.id
                    ? "bg-forest text-white border-forest"
                    : "bg-white text-forest border-mint-border hover:bg-mint"
                }`}
              >
                <div>
                  Use customer: <strong>{s.name}</strong>{" "}
                  {s.phone ? `(${s.phone})` : ""}
                </div>
                <div
                  className={`text-[10px] ${
                    selectedCustomerId === s.id ? "text-white/80" : "text-ink-muted"
                  }`}
                >
                  {s.match_reason.replace("_", " ")} · {Math.round(s.similarity * 100)}% match
                </div>
              </button>
            ))}

            {reviewSession.draft.possible_corrections
              .filter((c) => c.category !== "customer")
              .map((c) => (
                <button
                  key={`${c.original_text}-${c.suggested_text}`}
                  type="button"
                  onClick={() =>
                    applyVocabCorrection(
                      c.original_text,
                      c.suggested_text,
                      c.category as "product" | "business_term"
                    )
                  }
                  className="rounded-xl border border-[#D4DBD6] bg-white px-3 py-2 text-xs font-semibold text-ink hover:bg-mint text-left"
                >
                  <div>
                    Replace “{c.original_text}” → <strong>{c.suggested_text}</strong>
                  </div>
                  <div className="text-[10px] text-ink-muted">{c.reason}</div>
                </button>
              ))}
          </div>

          {pendingAliasSpoken && selectedCustomerId && (
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={rememberAlias}
                onChange={(e) => setRememberAlias(e.target.checked)}
                className="w-4 h-4 accent-forest rounded"
              />
              <span>
                Remember <strong>“{pendingAliasSpoken}”</strong> as a confirmed alias for{" "}
                <strong>{customerName}</strong> in future voice entries
              </span>
            </label>
          )}

          {pendingVocabPair && (
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={rememberVocab}
                onChange={(e) => setRememberVocab(e.target.checked)}
                className="w-4 h-4 accent-forest rounded"
              />
              <span>
                Remember vocabulary correction “{pendingVocabPair.spoken}” → “
                {pendingVocabPair.corrected}”
              </span>
            </label>
          )}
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
              <span className="text-amber-700 font-semibold">(Select type)</span>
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
                  missingSet.has("amount") && !amount ? "border-amber-400 bg-amber-50/60" : ""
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

        {/* Customer Name + Optional Phone + Field-Level Mic Dictation */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="review-customer" className="text-xs font-bold text-ink">
                Customer Name {needsCustomer ? "(Required)" : "(Optional)"}
              </label>
              <div className="flex items-center gap-2">
                {fieldSpeech.supported && (
                  <button
                    type="button"
                    onClick={() => toggleFieldDictation("customer")}
                    className="text-[11px] font-semibold text-forest hover:underline inline-flex items-center gap-1"
                  >
                    {dictateTarget === "customer" && fieldSpeech.status === "listening" ? (
                      <>
                        <Square className="w-3 h-3 text-red-600 fill-current" />
                        <span className="text-red-700">Stop</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3 h-3" />
                        <span>Dictate</span>
                      </>
                    )}
                  </button>
                )}
                {isContactPickerSupported() && (
                  <button
                    type="button"
                    onClick={handlePickContact}
                    className="text-[11px] font-semibold text-forest hover:underline inline-flex items-center gap-1"
                  >
                    <Contact className="w-3 h-3" />
                    <span>Contact</span>
                  </button>
                )}
              </div>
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
                if (exact) {
                  setSelectedCustomerId(exact.id);
                  if (exact.phone && !customerPhone) setCustomerPhone(exact.phone);
                } else {
                  setSelectedCustomerId(null);
                }
              }}
              placeholder="e.g., Raghul, Ravi or ரவி"
              className={`input-field ${
                (needsCustomer && !customerName.trim()) || uncertainSet.has("customer_name")
                  ? "border-amber-400 bg-amber-50/60"
                  : ""
              }`}
            />
            <datalist id="review-customer-list">
              {customers.map((c) => (
                <option key={c.id} value={c.name} />
              ))}
            </datalist>
            <p className="mt-1 text-[11px] text-ink-muted">
              {selectedCustomerId
                ? `Linked to existing customer #${selectedCustomerId}`
                : customerName.trim()
                  ? "Will create a new customer record unless you pick an existing suggestion above."
                  : "Leave blank for walk-in cash sales."}
            </p>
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

        {/* Description + Dictate Correction */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label htmlFor="review-description" className="text-xs font-bold text-ink">
              Description
            </label>
            {fieldSpeech.supported && (
              <button
                type="button"
                onClick={() => toggleFieldDictation("description")}
                className="text-[11px] font-semibold text-forest hover:underline inline-flex items-center gap-1"
              >
                {dictateTarget === "description" && fieldSpeech.status === "listening" ? (
                  <>
                    <Square className="w-3 h-3 text-red-600 fill-current" />
                    <span className="text-red-700">Stop</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-3 h-3" />
                    <span>Dictate Description</span>
                  </>
                )}
              </button>
            )}
          </div>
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

        {/* Sticky/Visible Confirm & Save Bar */}
        <div className="pt-3 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-3 border-t border-[#ECEEE9]">
          <div className="flex items-center gap-1.5 text-xs text-ink-muted">
            <ShieldCheck className="w-4 h-4 text-forest shrink-0" />
            <span>Protected against duplicate saves.</span>
          </div>

          <div className="flex items-center gap-3">
            <button type="button" onClick={handleCancel} className="btn-secondary flex-1 sm:flex-none">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary flex-1 sm:flex-none">
              <CheckCircle2 className="w-4 h-4" />
              <span>{saving ? "Saving..." : "Confirm & Save"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
