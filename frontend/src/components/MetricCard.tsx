import React from "react";

interface MetricCardProps {
  title: string;
  subtitle?: string;
  value: string;
  hint?: string;
  tone?: "default" | "mint" | "danger" | "amber";
  icon?: React.ReactNode;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  title,
  subtitle,
  value,
  hint,
  tone = "default",
  icon,
}) => {
  const toneClasses = {
    default: "bg-white border-[#E4E7E1]",
    mint: "bg-mint/70 border-mint-border",
    danger: "bg-red-50/70 border-red-200",
    amber: "bg-amber-50/70 border-amber-200",
  }[tone];

  const valueClasses = {
    default: "text-ink",
    mint: "text-forest",
    danger: "text-red-800",
    amber: "text-amber-900",
  }[tone];

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 shadow-card ${toneClasses}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
            {title}
          </p>
          {subtitle && (
            <p className="text-[11px] text-ink-muted mt-0.5">{subtitle}</p>
          )}
        </div>
        {icon && <div className="text-forest/80 shrink-0">{icon}</div>}
      </div>
      <div className={`mt-3 text-2xl font-bold tracking-tight ${valueClasses}`}>
        {value}
      </div>
      {hint && <p className="mt-1.5 text-xs text-ink-muted">{hint}</p>}
    </div>
  );
};
