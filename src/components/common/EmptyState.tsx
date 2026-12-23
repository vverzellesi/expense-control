import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  /** Uma frase que diz o que falta. */
  title: string;
  description?: ReactNode;
  /** Botão ou link com o próximo passo. */
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-start gap-1 py-3", className)}>
      <p className="text-sm font-medium">{title}</p>
      {description && (
        <p className="max-w-prose text-pretty text-sm text-muted-foreground">{description}</p>
      )}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}
