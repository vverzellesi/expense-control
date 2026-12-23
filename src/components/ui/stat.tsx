import * as React from "react";
import { cn } from "@/lib/utils";

/**
 * Conjunto de números de apoio. No celular vira uma lista de linhas, com o
 * rótulo à esquerda e o valor à direita. No computador, colunas.
 */
export function StatGroup({ className, ...props }: React.HTMLAttributes<HTMLDListElement>) {
  return (
    <dl
      className={cn("border-t md:grid md:auto-cols-fr md:grid-flow-col md:gap-8 md:pt-5", className)}
      {...props}
    />
  );
}

interface StatProps {
  label: string;
  /** Valor já formatado. */
  children: React.ReactNode;
  hint?: React.ReactNode;
  /** Torna o item inteiro clicável. */
  onClick?: () => void;
  className?: string;
}

export function Stat({ label, children, hint, onClick, className }: StatProps) {
  return (
    <div
      className={cn(
        "relative grid min-h-11 min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 border-b py-2.5 last:border-b-0 md:block md:border-0 md:py-0",
        className
      )}
    >
      <dt className="text-[13px] leading-[18px] text-muted-foreground">
        {onClick ? (
          <button
            type="button"
            onClick={onClick}
            className="rounded-sm text-left after:absolute after:inset-0 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {label}
          </button>
        ) : (
          label
        )}
      </dt>
      <dd className="min-w-0 text-right text-[15px] font-medium leading-5 md:mt-1 md:truncate md:text-left md:text-xl md:font-semibold md:leading-7 md:tracking-[-0.02em]">
        {children}
      </dd>
      {hint && (
        <dd className="col-span-2 text-right text-xs text-muted-foreground md:mt-0.5 md:text-left">
          {hint}
        </dd>
      )}
    </div>
  );
}
