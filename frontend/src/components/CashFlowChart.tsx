import React from "react";
import type { DailyBreakdownPoint } from "../types/ledger";
import { formatINR } from "../utils/format";

export const CashFlowChart: React.FC<{ points: DailyBreakdownPoint[] }> = ({ points }) => {
  if (points.length === 0) {
    return null;
  }

  const maxVal = Math.max(
    1,
    ...points.flatMap((p) => [p.sales + p.repayments, p.expenses, p.credit_given])
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-4 text-xs text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-forest inline-block" />
          Cash In (Sales + Repayments)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-red-500 inline-block" />
          Expenses
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-amber-500 inline-block" />
          Credit Given (Receivable)
        </span>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="flex items-end gap-3 min-w-[420px] h-52 pt-4 px-2 border-b border-[#E4E7E1]">
          {points.map((pt) => {
            const cashIn = pt.sales + pt.repayments;
            const cashInPct = Math.round((cashIn / maxVal) * 100);
            const expPct = Math.round((pt.expenses / maxVal) * 100);
            const credPct = Math.round((pt.credit_given / maxVal) * 100);
            const shortLabel = pt.date.slice(5);

            return (
              <div
                key={pt.date}
                className="flex-1 flex flex-col items-center gap-2 min-w-[46px]"
                title={`${pt.date}: Cash In ${formatINR(cashIn)}, Expenses ${formatINR(pt.expenses)}, Credit ${formatINR(pt.credit_given)}`}
              >
                <div className="w-full h-40 flex items-end justify-center gap-1">
                  <div
                    className="w-3 sm:w-4 rounded-t bg-forest transition-all"
                    style={{ height: `${Math.max(cashIn > 0 ? 6 : 0, cashInPct)}%` }}
                  />
                  <div
                    className="w-3 sm:w-4 rounded-t bg-red-500 transition-all"
                    style={{ height: `${Math.max(pt.expenses > 0 ? 6 : 0, expPct)}%` }}
                  />
                  <div
                    className="w-3 sm:w-4 rounded-t bg-amber-500 transition-all"
                    style={{ height: `${Math.max(pt.credit_given > 0 ? 6 : 0, credPct)}%` }}
                  />
                </div>
                <span className="text-[11px] font-medium text-ink-muted">{shortLabel}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
