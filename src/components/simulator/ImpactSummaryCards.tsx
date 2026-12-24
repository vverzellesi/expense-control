"use client";

import { Stat, StatGroup } from "@/components/ui/stat";
import { formatCurrency } from "@/lib/utils";
import type { SimulationResult } from "@/lib/simulation-engine";

interface ImpactSummaryCardsProps {
  result: SimulationResult | null;
  averageIncome: number;
}

const EMPTY = "\u2014";

export function ImpactSummaryCards({ result, averageIncome }: ImpactSummaryCardsProps) {
  const simulation = result && result.monthlyInstallment > 0 ? result : null;
  const tightest = simulation?.tightestMonth;
  const isTight = tightest && tightest.freeBalance < averageIncome * 0.1;

  return (
    <StatGroup>
      <Stat
        label="Parcela mensal"
        hint={simulation ? "adicionada ao seu fluxo" : "preencha a simulação"}
      >
        {simulation ? formatCurrency(simulation.monthlyInstallment) : EMPTY}
      </Stat>
      <Stat
        label="Mês mais apertado"
        hint={
          tightest && (
            <span className={isTight ? "text-warning" : undefined}>
              {tightest.freeBalance < 0 ? "Faltam " : "Sobram "}
              {formatCurrency(Math.abs(tightest.freeBalance))}
            </span>
          )
        }
      >
        {tightest ? tightest.label : EMPTY}
      </Stat>
      <Stat label="Comprometimento da renda" hint="da renda prevista por mês">
        {simulation ? (
          <>
            <span className="font-normal text-muted-foreground">
              {simulation.commitmentBefore.toFixed(0)}% →
            </span>{" "}
            {simulation.commitmentAfter.toFixed(0)}%
          </>
        ) : (
          EMPTY
        )}
      </Stat>
    </StatGroup>
  );
}
