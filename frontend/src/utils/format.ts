import type { TransactionType } from "../types/ledger";

export function formatINR(amount: number): string {
  const abs = Math.abs(amount);
  const formatted = new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(abs);
  return amount < 0 ? `-₹${formatted}` : `₹${formatted}`;
}

export function formatDateShort(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function daysAgoISO(days: number): string {
  const now = new Date();
  now.setDate(now.getDate() - days);
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function generateRequestId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `vl-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export const TX_TYPE_META: Record<
  TransactionType,
  {
    labelEn: string;
    labelTa: string;
    badgeBg: string;
    badgeText: string;
    border: string;
    cashImpact: string;
  }
> = {
  sale: {
    labelEn: "Sale / Income",
    labelTa: "விற்பனை",
    badgeBg: "bg-mint",
    badgeText: "text-forest",
    border: "border-mint-border",
    cashImpact: "+ Cash In",
  },
  expense: {
    labelEn: "Expense",
    labelTa: "செலவு",
    badgeBg: "bg-red-50",
    badgeText: "text-red-700",
    border: "border-red-200",
    cashImpact: "− Cash Out",
  },
  credit_given: {
    labelEn: "Credit Given",
    labelTa: "கடன் வழங்கல்",
    badgeBg: "bg-amber-50",
    badgeText: "text-amber-800",
    border: "border-amber-200",
    cashImpact: "Receivable (Not Cash)",
  },
  repayment: {
    labelEn: "Repayment",
    labelTa: "கடன் திருப்பி",
    badgeBg: "bg-emerald-50",
    badgeText: "text-emerald-800",
    border: "border-emerald-200",
    cashImpact: "+ Cash In (Reduces Credit)",
  },
};
