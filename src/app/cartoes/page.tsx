"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CardHealthSection } from "@/components/CardHealthSection";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Stat, StatGroup } from "@/components/ui/stat";
import { ComparisonBar, ComparisonList, EmptyState, Money, PeriodPicker } from "@/components/common";
import { formatCurrency } from "@/lib/utils";
import type { CardsSummaryResponse } from "@/lib/cards-summary";

export default function CartoesPage() {
  const [data, setData] = useState<CardsSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [month, setMonth] = useState(() => new Date().getMonth() + 1);
  const [year, setYear] = useState(() => new Date().getFullYear());

  useEffect(() => {
    fetchData();
  }, [month, year]);

  async function fetchData() {
    setLoading(true);
    try {
      const res = await fetch(`/api/cards/summary?month=${month}&year=${year}`);
      if (res.ok) {
        const json = await res.json();
        setData(json);
      }
    } catch (error) {
      console.error("Error fetching cards summary:", error);
    } finally {
      setLoading(false);
    }
  }

  // O estado normal fica sem marca.
  const statusLabels = {
    healthy: null,
    warning: "Atenção",
    critical: "Crítico",
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <h1 className="page-title">Cartões</h1>
        <PeriodPicker
          value={{ month, year }}
          onChange={(period) => {
            setMonth(period.month);
            setYear(period.year);
          }}
        />
      </div>

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-48 animate-pulse rounded-lg bg-muted" />
          ))}
        </div>
      ) : !data || data.cards.length === 0 ? (
        <EmptyState
          title="Nenhum cartão de crédito cadastrado"
          description="Em Configurações, abra Origens e defina o tipo como Cartão de Crédito."
          action={
            <Button asChild variant="outline">
              <Link href="/settings">Abrir configurações</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="text-muted-foreground">
            Gastos do mês calendário, incluindo parcelas já lançadas para depois de hoje.{" "}
            <Link href={`/bills?month=${month}&year=${year}`} className="font-medium text-primary hover:underline">
              Ver faturas por vencimento
            </Link>
          </p>
          <StatGroup>
            <Stat label="Total de todos os cartões">
              <Money value={data.totals.totalAllCards} />
            </Stat>
            {data.totals.projectedNextMonth > 0 && (
              <Stat label="Projeção próximo mês">
                <Money value={data.totals.projectedNextMonth} />
              </Stat>
            )}
          </StatGroup>

          {data.totals.totalAllCards > 0 && (
            <Section>
              <SectionHeader>
                <SectionTitle>Distribuição por cartão</SectionTitle>
              </SectionHeader>
              <ComparisonList
                nameLabel="Cartão"
                total={data.totals.totalAllCards}
                items={[...data.cards]
                  .sort((a, b) => b.currentMonth.total - a.currentMonth.total)
                  .map((card) => ({
                    id: card.id,
                    name: card.name,
                    value: card.currentMonth.total,
                  }))}
              />
            </Section>
          )}

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {data.cards.map((card) => (
              <Card key={card.id} className="relative transition-colors hover:border-foreground/30">
                <div className="space-y-4 p-5">
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="section-title truncate">
                        <Link
                          href={`/transactions?origin=${encodeURIComponent(card.name)}&month=${month}&year=${year}`}
                          className="after:absolute after:inset-0 after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                        >
                          {card.name}
                        </Link>
                      </h2>
                      {statusLabels[card.currentMonth.status] && (
                        <span className="text-[13px] font-medium text-warning">
                          {statusLabels[card.currentMonth.status]}
                        </span>
                      )}
                    </div>
                    <Money
                      value={card.currentMonth.total}
                      className="mt-1 block text-xl font-semibold leading-7 tracking-[-0.02em]"
                    />
                  </div>

                  {card.creditLimit && card.currentMonth.limitUsedPercent !== null && (
                    <div className="space-y-1.5">
                      <ComparisonBar value={card.currentMonth.limitUsedPercent} max={100} />
                      <p className="text-xs text-muted-foreground">
                        {card.currentMonth.limitUsedPercent}% de {formatCurrency(card.creditLimit)}
                      </p>
                    </div>
                  )}

                  <dl className="text-[13px]">
                    {[
                      { label: "Parcelas", value: card.currentMonth.installmentTotal },
                      { label: "Gastos novos", value: card.currentMonth.newExpenseTotal },
                      { label: "Fixos", value: card.currentMonth.fixedTotal },
                      { label: "Próximo mês (estimado)", value: card.projection.estimatedTotal },
                    ].map(({ label, value }) => (
                      <div key={label} className="flex justify-between gap-4 border-t py-2 last:pb-0">
                        <dt className="text-muted-foreground">{label}</dt>
                        <dd>
                          <Money value={value} currency={false} />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </Card>
            ))}
          </div>

          <CardHealthSection month={month} year={year} />

          {/* Rates Banner or Table */}
          {(() => {
            const hasAnyRates = data.cards.some(
              (c) => c.rates.rotativoRateMonth !== null || c.rates.parcelamentoRate !== null || c.rates.cetAnual !== null
            );

            if (!hasAnyRates) {
              return (
                <Section>
                  <SectionTitle>Taxas dos cartões</SectionTitle>
                  <EmptyState
                    title="Nenhuma taxa informada"
                    description="Em Configurações, abra Origens e informe os juros de cada cartão para comparar os custos."
                  />
                </Section>
              );
            }

            // Find best card for installments (lowest parcelamentoRate)
            const cardsWithParcelamento = data.cards.filter((c) => c.rates.parcelamentoRate !== null);
            const bestForParcelamento = cardsWithParcelamento.length > 0
              ? cardsWithParcelamento.reduce((best, c) =>
                  (c.rates.parcelamentoRate ?? Infinity) < (best.rates.parcelamentoRate ?? Infinity) ? c : best
                )
              : null;

            return (
              <Section>
                <SectionHeader>
                  <SectionTitle>Comparativo de taxas</SectionTitle>
                </SectionHeader>
                <SectionContent>
                  {/* Mobile Card View */}
                  <div className="md:hidden">
                    {data.cards.map((card) => (
                      <div key={card.id} className="border-t py-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div className="font-medium text-sm">{card.name}</div>
                          {bestForParcelamento?.id === card.id && (
                            <span className="font-medium">Parcelar</span>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>
                            <span className="text-muted-foreground">Rotativo:</span>
                            <span className="ml-1 font-medium">
                              {card.rates.rotativoRateMonth !== null ? `${card.rates.rotativoRateMonth}%/m\u00EAs` : "\u2014"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">Parcelamento:</span>
                            <span className="ml-1 font-medium">
                              {card.rates.parcelamentoRate !== null ? `${card.rates.parcelamentoRate}%` : "\u2014"}
                            </span>
                          </div>
                          <div>
                            <span className="text-muted-foreground">CET Anual:</span>
                            <span className="ml-1 font-medium">
                              {card.rates.cetAnual !== null ? `${card.rates.cetAnual}%` : "\u2014"}
                            </span>
                          </div>
                          <div className="col-span-2">
                            <span className="text-muted-foreground">Melhor para:</span>
                            <span className="ml-1">
                              {bestForParcelamento?.id === card.id ? "Parcelar" : "\u2014"}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table View */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="text-left py-2 pr-4 text-xs font-normal text-muted-foreground">Cartão</th>
                          <th className="text-right py-2 px-4 text-xs font-normal text-muted-foreground">Rotativo (%/mês)</th>
                          <th className="text-right py-2 px-4 text-xs font-normal text-muted-foreground">Parcelamento (%)</th>
                          <th className="text-right py-2 px-4 text-xs font-normal text-muted-foreground">CET Anual (%)</th>
                          <th className="text-left py-2 pl-4 text-xs font-normal text-muted-foreground">Melhor para</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.cards.map((card) => (
                          <tr key={card.id} className="border-b last:border-0">
                            <td className="py-2 pr-4 font-medium">{card.name}</td>
                            <td className="text-right py-2 px-4 text-muted-foreground">
                              {card.rates.rotativoRateMonth !== null ? `${card.rates.rotativoRateMonth}%` : "\u2014"}
                            </td>
                            <td className="text-right py-2 px-4 text-muted-foreground">
                              {card.rates.parcelamentoRate !== null ? `${card.rates.parcelamentoRate}%` : "\u2014"}
                            </td>
                            <td className="text-right py-2 px-4 text-muted-foreground">
                              {card.rates.cetAnual !== null ? `${card.rates.cetAnual}%` : "\u2014"}
                            </td>
                            <td className="py-2 pl-4">
                              {bestForParcelamento?.id === card.id && (
                                <span className="font-medium">Parcelar</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </SectionContent>
              </Section>
            );
          })()}
        </>
      )}
    </div>
  );
}
