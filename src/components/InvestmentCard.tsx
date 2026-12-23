"use client";

import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { ComparisonBar, Money } from "@/components/common";
import { formatCurrency } from "@/lib/utils";
import type { Investment } from "@/types";

interface InvestmentCardProps {
  investment: Investment;
  onUpdateValue?: (investment: Investment) => void;
  onDeposit?: (investment: Investment) => void;
  onWithdraw?: (investment: Investment) => void;
  /** Editar e excluir, no fim da linha. */
  actions?: ReactNode;
}

/** Investimento em uma linha da lista. */
export function InvestmentCard({
  investment,
  onUpdateValue,
  onDeposit,
  onWithdraw,
  actions,
}: InvestmentCardProps) {
  const details = [investment.category.name, investment.broker].filter(Boolean).join(", ");

  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 border-t py-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,200px)_136px_auto]">
      <div className="min-w-0">
        <h3 className="truncate text-[15px] font-medium leading-5 md:text-sm">{investment.name}</h3>
        <p className="truncate text-xs text-muted-foreground">
          {details}
          {investment.totalWithdrawn > 0 && `. Retirado: ${formatCurrency(investment.totalWithdrawn)}`}
        </p>
      </div>

      <div className="col-span-2 row-start-2 min-w-0 empty:hidden lg:col-span-1 lg:row-start-auto lg:empty:block">
        {investment.goalAmount != null && investment.goalProgress != null && (
          <>
            <ComparisonBar value={investment.goalProgress} max={100} />
            <p className="mt-1.5 truncate text-xs text-muted-foreground">
              {investment.goalProgress.toFixed(0)}% da meta de {formatCurrency(investment.goalAmount)}
            </p>
          </>
        )}
      </div>

      <div className="col-start-2 row-start-1 text-right lg:col-start-auto lg:row-start-auto">
        <Money value={investment.currentValue} className="text-[15px] font-medium md:text-sm" />
        <p className="text-xs text-muted-foreground">
          <Money value={investment.totalReturn} sign="always" currency={false} /> (
          {investment.totalReturnPercent.toFixed(1).replace(".", ",")}%)
        </p>
      </div>

      <div className="col-span-2 -ml-3 flex items-center text-muted-foreground lg:col-span-1 lg:ml-0">
        <Button variant="ghost" size="sm" onClick={() => onUpdateValue?.(investment)}>
          Atualizar
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onDeposit?.(investment)}>
          Aporte
        </Button>
        <Button variant="ghost" size="sm" onClick={() => onWithdraw?.(investment)}>
          Resgate
        </Button>
        {actions}
      </div>
    </div>
  );
}
