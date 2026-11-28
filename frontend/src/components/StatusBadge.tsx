import React from "react";
import type { TransactionType } from "../types/ledger";
import { TX_TYPE_META } from "../utils/format";

export const TransactionTypeBadge: React.FC<{
  type: TransactionType;
  showTamil?: boolean;
}> = ({ type, showTamil = false }) => {
  const meta = TX_TYPE_META[type];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${meta.badgeBg} ${meta.badgeText} ${meta.border}`}
    >
      <span>{meta.labelEn}</span>
      {showTamil && <span className="opacity-80">· {meta.labelTa}</span>}
    </span>
  );
};

export const DemoBadge: React.FC = () => (
  <span className="inline-flex items-center rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700">
    DEMO
  </span>
);
