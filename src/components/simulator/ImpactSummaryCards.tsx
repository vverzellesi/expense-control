"use client";

import { Card, CardContent } from "@/components/ui/card";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { SimulationResult } from "@/lib/simulation-engine";

interface ImpactSummaryCardsProps {
  result: SimulationResult | null;
  averageIncome: number;
}

export function ImpactSummaryCards({ result, averageIncome }: ImpactSummaryCardsProps) {
  const hasSimulation = result && result.monthlyInstallment > 0;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {/* Parcela mensal */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Parcela mensal</p>
          <p className="metric-value">
            {hasSimulation ? formatCurrency(result.monthlyInstallment) : "\u2014"}
          </p>
          <p className="text-xs text-muted-foreground">
            {hasSimulation ? "adicionado ao seu fluxo" : "preencha a simulação"}
          </p>
        </CardContent>
      </Card>

      {/* Mês mais apertado */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Mês mais apertado</p>
          {hasSimulation && result.tightestMonth ? (
            <>
              <p className={cn(
                "metric-value",
                result.tightestMonth.freeBalance < 0
                  ? "text-destructive"
                  : result.tightestMonth.freeBalance < averageIncome * 0.1
                    ? "text-warning"
                    : "text-foreground"
              )}>
                {result.tightestMonth.label}
              </p>
              <p className={cn(
                "text-sm",
                result.tightestMonth.freeBalance < 0 ? "text-destructive" : "text-muted-foreground"
              )}>
                {result.tightestMonth.freeBalance < 0 ? "Faltam " : "Sobram "}
                {formatCurrency(Math.abs(result.tightestMonth.freeBalance))}
              </p>
            </>
          ) : (
            <p className="metric-value text-muted-foreground">{"\u2014"}</p>
          )}
        </CardContent>
      </Card>

      {/* Comprometimento */}
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground">Comprometimento da renda</p>
          {hasSimulation ? (
            <div className="flex items-baseline gap-2">
              <span className="text-lg text-muted-foreground">
                {result.commitmentBefore.toFixed(0)}%
              </span>
              <span className="text-muted-foreground">&rarr;</span>
              <span className={cn(
                "metric-value",
                result.commitmentAfter > 100
                  ? "text-destructive"
                  : result.commitmentAfter > 80
                    ? "text-warning"
                    : "text-primary"
              )}>
                {result.commitmentAfter.toFixed(0)}%
              </span>
            </div>
          ) : (
            <p className="metric-value text-muted-foreground">{"\u2014"}</p>
          )}
          <p className="text-xs text-muted-foreground">da renda média mensal</p>
        </CardContent>
      </Card>
    </div>
  );
}
