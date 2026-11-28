import React, { useEffect, useState } from "react";
import { BarChart3, Mic, Sparkles } from "lucide-react";
import { api } from "../api/client";
import { CashFlowChart } from "../components/CashFlowChart";
import { EmptyState } from "../components/EmptyState";
import { MetricCard } from "../components/MetricCard";
import { DemoBadge } from "../components/StatusBadge";
import { useApp } from "../context/AppContext";
import type { ReportsResponse, VoiceAnswer } from "../types/ledger";
import { daysAgoISO, formatINR, todayISO } from "../utils/format";

export const ReportsPage: React.FC = () => {
  const { navigate, dataVersion } = useApp();
  const [startDate, setStartDate] = useState(daysAgoISO(6));
  const [endDate, setEndDate] = useState(todayISO());
  const [report, setReport] = useState<ReportsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [quickAnswer, setQuickAnswer] = useState<VoiceAnswer | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    api
      .getReports(startDate, endDate)
      .then((res) => {
        if (active) setReport(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load reports.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [startDate, endDate, dataVersion]);

  const applyPreset = (daysBack: number) => {
    setStartDate(daysAgoISO(daysBack));
    setEndDate(todayISO());
  };

  const askQuickInsight = async (question: string) => {
    try {
      const ans = await api.askQuery(question, "auto");
      setQuickAnswer(ans);
    } catch {
      // Ignore if transient error
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-forest">
            Database-Derived Insights
          </p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink">
            Reports &amp; Cash Movement · அறிக்கை
          </h1>
          <p className="text-sm text-ink-muted">
            Every figure and chart bar comes from your actual saved SQLite transactions.
          </p>
        </div>

        <button type="button" onClick={() => navigate("voice")} className="btn-primary self-start">
          <Mic className="w-4 h-4" />
          <span>Ask by Voice</span>
        </button>
      </div>

      {/* Date Filter Bar */}
      <div className="card-surface p-4 flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => applyPreset(0)}
            className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => applyPreset(6)}
            className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
          >
            Last 7 Days
          </button>
          <button
            type="button"
            onClick={() => applyPreset(29)}
            className="btn-secondary py-2 px-3 text-xs min-h-[38px]"
          >
            Last 30 Days
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="min-w-0">
            <label htmlFor="report-start" className="block text-[11px] font-semibold text-ink-muted mb-1">
              From
            </label>
            <input
              id="report-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input-field py-2 text-xs min-h-[38px]"
            />
          </div>
          <div className="min-w-0">
            <label htmlFor="report-end" className="block text-[11px] font-semibold text-ink-muted mb-1">
              To
            </label>
            <input
              id="report-end"
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input-field py-2 text-xs min-h-[38px]"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading && !report ? (
        <div className="card-surface p-8 text-center text-sm text-ink-muted">
          Generating report from database...
        </div>
      ) : report ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              title="Sales (Period)"
              value={formatINR(report.total_sales)}
              tone="mint"
            />
            <MetricCard
              title="Expenses (Period)"
              value={formatINR(report.total_expenses)}
              tone="danger"
            />
            <MetricCard
              title="Net Recorded Cash Movement"
              subtitle="Sales + Repayments − Expenses"
              value={formatINR(report.net_recorded_cash_movement)}
              hint="Not accounting profit"
            />
            <MetricCard
              title="Current Customer Credit"
              subtitle="All-time outstanding"
              value={formatINR(report.current_outstanding_credit)}
              hint={`Period credit given: ${formatINR(report.total_credit_given)}`}
              tone="amber"
            />
          </div>

          {report.transaction_count === 0 ? (
            <EmptyState
              icon={<BarChart3 className="w-6 h-6" />}
              title="No transactions in this date range"
              description="Adjust the date filter above or record a transaction in Voice Assistant to see daily cash movement charts."
            />
          ) : (
            <div className="card-surface p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-ink">
                    Daily Sales, Expenses &amp; Credit Trend
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Showing {report.transaction_count} saved transaction(s) from {report.start_date} to{" "}
                    {report.end_date}
                  </p>
                </div>
              </div>
              <CashFlowChart points={report.daily_breakdown} />
            </div>
          )}

          {/* Voice Insights Quick Queries */}
          <div className="rounded-2xl bg-forest text-white p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-mint">
              <Sparkles className="w-4 h-4" />
              <span>Voice Insights · Instant Database Answers</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                "How much did I earn today?",
                "How much did I spend today?",
                "What is total outstanding customer credit?",
                "Give me overall business summary",
              ].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => askQuickInsight(q)}
                  className="rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 px-3.5 py-2 text-xs font-semibold text-white transition-colors"
                >
                  {q}
                </button>
              ))}
            </div>
            {quickAnswer && (
              <div className="rounded-xl bg-white text-ink p-4 space-y-1">
                <p className="text-sm font-bold">{quickAnswer.answer_en}</p>
                <p className="text-xs font-medium text-forest">{quickAnswer.answer_ta}</p>
              </div>
            )}
          </div>

          {/* Customer Balances Table */}
          {report.customer_balances.length > 0 && (
            <div className="card-surface p-5 space-y-3">
              <h2 className="text-base font-bold text-ink">Customer Credit Balances</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead>
                    <tr className="border-b border-[#E4E7E1] text-xs uppercase text-ink-muted">
                      <th className="py-2.5 pr-4">Customer</th>
                      <th className="py-2.5 px-3 text-right">Credit Given</th>
                      <th className="py-2.5 px-3 text-right">Repaid</th>
                      <th className="py-2.5 pl-3 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ECEEE9]">
                    {report.customer_balances.map((c) => (
                      <tr key={c.id}>
                        <td className="py-3 pr-4 font-semibold text-ink">
                          <span className="inline-flex items-center gap-2">
                            {c.name}
                            {c.is_demo && <DemoBadge />}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-right text-ink-muted">
                          {formatINR(c.total_credit_given)}
                        </td>
                        <td className="py-3 px-3 text-right text-forest font-medium">
                          {formatINR(c.total_repaid)}
                        </td>
                        <td className="py-3 pl-3 text-right font-bold text-amber-900">
                          {formatINR(c.outstanding_balance)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
