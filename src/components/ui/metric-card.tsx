import * as React from "react";
import type { LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type MetricTone = "default" | "positive" | "warning" | "destructive";

const TONE_CLASSES: Record<MetricTone, string> = {
  default: "text-foreground",
  positive: "text-positive",
  warning: "text-warning",
  destructive: "text-destructive",
};

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  /** Use "destructive" só para problema. Gasto comum fica em "default". */
  tone?: MetricTone;
  icon?: LucideIcon;
  hint?: React.ReactNode;
  onClick?: () => void;
  className?: string;
}

/** Cartão de indicador: o valor encolhe conforme a largura, sem vazar. */
export function MetricCard({
  label,
  value,
  tone = "default",
  icon: Icon,
  hint,
  onClick,
  className,
}: MetricCardProps) {
  const content = (
    <div className="metric-container w-full min-w-0">
      <div className="flex items-start justify-between gap-2">
        <span className="metric-label">{label}</span>
        {Icon && (
          <Icon
            className="mt-0.5 hidden h-4 w-4 shrink-0 text-muted-foreground sm:block"
            aria-hidden="true"
          />
        )}
      </div>
      <div className={cn("metric-value mt-1.5", TONE_CLASSES[tone])}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );

  if (!onClick) {
    return <Card className={cn("p-[var(--space-card)]", className)}>{content}</Card>;
  }

  return (
    <Card
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onClick();
        }
      }}
      className={cn(
        "cursor-pointer p-[var(--space-card)] transition-shadow hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className
      )}
    >
      {content}
    </Card>
  );
}
