"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrency } from "@/lib/utils";
import { cn } from "@/lib/utils";
import type { Scenario } from "@/lib/simulation-engine";

interface ScenarioComparisonProps {
  scenarios: Scenario[];
  onSelectScenario: (totalInstallments: number) => void;
}

export function ScenarioComparison({ scenarios, onSelectScenario }: ScenarioComparisonProps) {
  if (scenarios.length === 0) return null;

  return (
    <div>
      <h3 className="section-title mb-3">Comparação de cenários</h3>
      <div className="grid gap-4 md:grid-cols-3">
        {scenarios.map((scenario) => (
          <Card
            key={scenario.id}
            className={cn(
              "cursor-pointer transition-colors hover:border-foreground/30",
              scenario.isOriginal && "border-foreground",
            )}
            onClick={() => onSelectScenario(scenario.totalInstallments)}
          >
            <CardContent className="pt-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-semibold text-foreground">{scenario.name}</h4>
                <div className="flex gap-1">
                  {scenario.hasRisk && (
                    <Badge variant="warning" className="text-xs">
                      Risco
                    </Badge>
                  )}
                  {scenario.isRecommended && (
                    <Badge className="text-xs">
                      Recomendado
                    </Badge>
                  )}
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Parcela:</span>
                  <span className="font-medium">
                    {formatCurrency(scenario.monthlyAmount)}/mês
                  </span>
                </div>
                {scenario.tightestMonth && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Mês mais apertado:</span>
                    <span className={cn(
                      "font-medium",
                      scenario.tightestMonth.freeBalance < 0 ? "text-warning" : "text-foreground"
                    )}>
                      {scenario.tightestMonth.label}
                    </span>
                  </div>
                )}
                {scenario.tightestMonth && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Saldo no pior mês:</span>
                    <span className={cn(
                      "font-medium",
                      scenario.tightestMonth.freeBalance < 0 ? "text-warning" : "text-foreground"
                    )}>
                      {formatCurrency(scenario.tightestMonth.freeBalance)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Comprometimento:</span>
                  <span className={cn(
                    "font-medium",
                    scenario.avgCommitment > 80 ? "text-warning" : "text-foreground"
                  )}>
                    {scenario.avgCommitment.toFixed(0)}%
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
