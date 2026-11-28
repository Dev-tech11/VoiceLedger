import React from "react";

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
}) => (
  <div className="card-surface p-8 text-center flex flex-col items-center justify-center">
    <div className="w-12 h-12 rounded-2xl bg-mint text-forest flex items-center justify-center mb-3">
      {icon}
    </div>
    <h3 className="text-base font-semibold text-ink">{title}</h3>
    <p className="mt-1.5 text-sm text-ink-muted max-w-md">{description}</p>
    {action && <div className="mt-4">{action}</div>}
  </div>
);
