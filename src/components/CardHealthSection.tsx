"use client";

import { EmptyState, List, Money, type MonthValue } from "@/components/common";
import { Button } from "@/components/ui/button";
import { Section, SectionDescription, SectionHeader, SectionTitle } from "@/components/ui/section";
import { useApi, useApiCache } from "@/hooks/useApi";
import type { CardScoreResult } from "@/lib/card-score";
import type { DebtAlert } from "@/lib/debt-detector";

/** Nota de cada cartão e saldo rolado. Veio do antigo dashboard. */
export function CardHealthSection({ month, year }: MonthValue) {
  const cache = useApiCache();
  const query = `month=${month}&year=${year}`;
  const scores = useApi<{ scores?: CardScoreResult[] }>(`/api/insights/card-score?${query}`, cache);
  const debt = useApi<{ alerts?: DebtAlert[] }>(`/api/insights/debt-alert?${query}`, cache);

  if (scores.failed || debt.failed) {
    return (
      <Section>
        <SectionTitle>Saúde dos cartões</SectionTitle>
        <EmptyState
          title="Não foi possível carregar a saúde dos cartões"
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (scores.failed) scores.retry();
                if (debt.failed) debt.retry();
              }}
            >
              Tentar de novo
            </Button>
          }
        />
      </Section>
    );
  }

  const cardScores = scores.data?.scores ?? [];
  const debtAlerts = debt.data?.alerts ?? [];

  return (
    <>
      {debtAlerts.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>Endividamento no cartão</SectionTitle>
          </SectionHeader>
          <List>
            {debtAlerts.map((alert) => (
              <li key={alert.origin} className="space-y-1 border-t py-3">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="truncate font-medium">{alert.origin}</span>
                  <Money value={alert.totalCarried} className="font-medium" />
                </div>
                <p className="text-xs text-muted-foreground">
                  <span className="font-medium text-warning">
                    {alert.severity === "critical" ? "Crítico" : "Atenção"}
                  </span>
                  , {alert.consecutiveMonths} meses seguidos. {alert.recommendation}
                </p>
              </li>
            ))}
          </List>
        </Section>
      )}
      {cardScores.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>Saúde dos cartões</SectionTitle>
            <SectionDescription>Nota de 0 a 100</SectionDescription>
          </SectionHeader>
          <List>
            {cardScores.map((card) => (
              <li key={card.origin} className="flex items-start justify-between gap-4 border-t py-3">
                <div className="min-w-0">
                  <p className="truncate font-medium">{card.origin}</p>
                  <p className="text-xs text-muted-foreground">{card.recommendation}</p>
                </div>
                <span className="font-medium">{card.score}</span>
              </li>
            ))}
          </List>
        </Section>
      )}
    </>
  );
}
