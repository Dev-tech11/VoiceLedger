import React, { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Clock,
  CreditCard,
  Database,
  FileText,
  Mic,
  Sparkles,
  Users,
  Wallet,
} from "lucide-react";
import { api } from "../api/client";
import { EmptyState } from "../components/EmptyState";
import { InvoiceModal } from "../components/InvoiceModal";
import { MetricCard } from "../components/MetricCard";
import { DemoBadge, TransactionTypeBadge } from "../components/StatusBadge";
import { VoiceCapturePanel } from "../components/VoiceCapturePanel";
import { useApp } from "../context/AppContext";
import type { DashboardSummary, Invoice, Transaction } from "../types/ledger";
import { formatDateShort, formatINR } from "../utils/format";

export const DashboardPage: React.FC = () => {
  const {
    navigate,
    settings,
    dataVersion,
    bumpDataVersion,
    setSelectedCustomerId,
    setVoiceTranscript,
  } = useApp();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [demoBusy, setDemoBusy] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<Invoice | null>(null);
  const [invoiceBusyId, setInvoiceBusyId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getDashboard()
      .then((res) => {
        if (active) setSummary(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dataVersion]);

  const handleLoadDemo = async () => {
    setDemoBusy(true);
    try {
      await api.loadDemoData();
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load demo data.");
    } finally {
      setDemoBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setDemoBusy(true);
    try {
      await api.clearDemoData();
      bumpDataVersion();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not clear demo data.");
    } finally {
      setDemoBusy(false);
    }
  };

  const handleOpenInvoice = async (tx: Transaction) => {
    setInvoiceBusyId(tx.id);
    try {
      const inv = await api.createOrGetInvoice({ transaction_id: tx.id });
      setActiveInvoice(inv);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open invoice.");
    } finally {
      setInvoiceBusyId(null);
    }
  };

  const prefillVoice = (starter: string) => {
    setVoiceTranscript(starter);
    const el = document.getElementById("voiceledger-transcript-input");
    el?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="space-y-6">
      {/* Greeting Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            வணக்கம் · Welcome back, {settings.owner_name}
          </p>
          <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-ink">
            {settings.business_name}
          </h1>
        </div>

        {summary && summary.demo_transactions_count > 0 && (
          <div className="flex items-center gap-2 self-start sm:self-auto rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs">
            <DemoBadge />
            <span className="text-ink-muted">
              {summary.demo_transactions_count} sample record(s)
            </span>
            <button
              type="button"
              onClick={handleClearDemo}
              disabled={demoBusy}
              className="font-semibold text-forest hover:underline ml-1"
            >
              {demoBusy ? "Clearing..." : "Clear Demo"}
            </button>
          </div>
        )}
      </div>

      {/* ABOVE-THE-FOLD VOICE-FIRST HERO WORKSPACE */}
      <VoiceCapturePanel variant="hero" />

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Database-Derived Metrics */}
      {loading && !summary ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="card-surface p-5 h-32 animate-pulse bg-white/70" />
          ))}
        </div>
      ) : summary ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              title="Today's Cash Sales"
              subtitle="இன்றைய ரொக்க விற்பனை"
              value={formatINR(summary.today_sales)}
              hint={`All-time sales: ${formatINR(summary.total_sales_all_time)}`}
              tone="mint"
              icon={<ArrowDownLeft className="w-5 h-5" />}
            />
            <MetricCard
              title="Today's Expenses"
              subtitle="இன்றைய செலவு"
              value={formatINR(summary.today_expenses)}
              hint={`All-time expenses: ${formatINR(summary.total_expenses_all_time)}`}
              tone="danger"
              icon={<ArrowUpRight className="w-5 h-5" />}
            />
            <MetricCard
              title="Outstanding Credit"
              subtitle="வாடிக்கையாளர் கடன் பாக்கி"
              value={formatINR(summary.total_outstanding_credit)}
              hint="Receivable balance — separate from cash sales"
              tone="amber"
              icon={<CreditCard className="w-5 h-5" />}
            />
            <MetricCard
              title="Net Recorded Cash Movement"
              subtitle="Sales + Repayments − Expenses"
              value={formatINR(summary.today_net_cash_movement)}
              hint={`Today repayments: ${formatINR(summary.today_repayments)} (Not accounting profit)`}
              tone="default"
              icon={<Wallet className="w-5 h-5" />}
            />
          </div>

          {/* Quick Actions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <button
              type="button"
              onClick={() => prefillVoice("Today sales ")}
              className="card-surface p-3.5 text-left hover:border-forest/40 transition-colors min-h-[68px]"
            >
              <div className="text-xs font-semibold text-forest">Dictate Sale</div>
              <div className="text-[11px] text-ink-muted mt-0.5">விற்பனை பதிவு</div>
            </button>
            <button
              type="button"
              onClick={() => navigate("invoices")}
              className="card-surface p-3.5 text-left hover:border-forest/40 transition-colors min-h-[68px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Invoices</span>
                <FileText className="w-3.5 h-3.5 text-forest" />
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">பில் &amp; WhatsApp</div>
            </button>
            <button
              type="button"
              onClick={() => navigate("ledger")}
              className="card-surface p-3.5 text-left hover:border-forest/40 transition-colors min-h-[68px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-amber-800">Customer Ledger</span>
                <Users className="w-3.5 h-3.5 text-amber-700" />
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">கடன் &amp; வசூல்</div>
            </button>
            <button
              type="button"
              onClick={() => navigate("reports")}
              className="card-surface p-3.5 text-left hover:border-forest/40 transition-colors min-h-[68px]"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-ink">Reports</span>
                <BarChart3 className="w-3.5 h-3.5 text-forest" />
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">தினசரி அறிக்கை</div>
            </button>
          </div>

          {summary.total_transactions_count === 0 ? (
            <EmptyState
              icon={<Database className="w-6 h-6" />}
              title="Your ledger is clean and ready"
              description="All totals above are ₹0 from your SQLite database. Tap the circular mic above to speak your first transaction, or load clearly labelled demo data."
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => prefillVoice("Today sales 2000 rupees.")}
                    className="btn-primary"
                  >
                    <Mic className="w-4 h-4" />
                    <span>Try Sample Phrase</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadDemo}
                    disabled={demoBusy}
                    className="btn-mint"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>{demoBusy ? "Loading Demo..." : "Load Sample Demo Data"}</span>
                  </button>
                </div>
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Recent Transactions */}
              <div className="lg:col-span-2 card-surface p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-ink">Recent Transactions</h2>
                    <p className="text-xs text-ink-muted">
                      Saved SQLite records — tap Invoice on any sale or credit entry
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("history")}
                    className="text-xs font-semibold text-forest hover:underline inline-flex items-center gap-1"
                  >
                    <span>View All</span>
                    <Clock className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="divide-y divide-[#ECEEE9]">
                  {summary.recent_transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="py-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <TransactionTypeBadge type={tx.transaction_type} />
                          {tx.is_demo && <DemoBadge />}
                          {tx.customer_name && (
                            <span className="text-xs font-semibold text-ink">
                              {tx.customer_name}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-sm font-medium text-ink truncate">
                          {tx.description}
                        </p>
                        <p className="text-xs text-ink-muted">
                          {formatDateShort(tx.transaction_date)}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {tx.transaction_type !== "expense" && (
                          <button
                            type="button"
                            disabled={invoiceBusyId === tx.id}
                            onClick={() => handleOpenInvoice(tx)}
                            className="hidden sm:inline-flex items-center gap-1 rounded-lg border border-mint-border bg-mint/60 px-2.5 py-1.5 text-[11px] font-semibold text-forest hover:bg-mint"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{invoiceBusyId === tx.id ? "..." : "Invoice"}</span>
                          </button>
                        )}
                        <div
                          className={`text-sm font-bold ${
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
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Outstanding Customer Balances */}
              <div className="card-surface p-5">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-ink">Credit Balances</h2>
                    <p className="text-xs text-ink-muted">Customers owing balance</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate("ledger")}
                    className="text-xs font-semibold text-forest hover:underline"
                  >
                    Ledger
                  </button>
                </div>

                {summary.top_credit_customers.length === 0 ? (
                  <p className="text-sm text-ink-muted py-4">
                    No pending customer credit balances.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {summary.top_credit_customers.map((cust) => (
                      <button
                        key={cust.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomerId(cust.id);
                          navigate("ledger");
                        }}
                        className="w-full rounded-xl border border-[#ECEEE9] bg-ivory/60 hover:bg-mint/50 p-3 flex items-center justify-between text-left transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold text-ink truncate">
                              {cust.name}
                            </span>
                            {cust.is_demo && <DemoBadge />}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            Credit {formatINR(cust.total_credit_given)} · Repaid{" "}
                            {formatINR(cust.total_repaid)}
                          </div>
                        </div>
                        <div className="text-sm font-bold text-amber-900 shrink-0">
                          {formatINR(cust.outstanding_balance)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}

      {activeInvoice && (
        <InvoiceModal invoice={activeInvoice} onClose={() => setActiveInvoice(null)} />
      )}
    </div>
  );
};
