"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { CategoryIcon } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { RecurringGrowthChart } from "@/components/Charts/RecurringGrowthChart";
import { formatCurrency } from "@/lib/utils";

interface RecurringGrowthItem {
  description: string;
  currentAmount: number;
  firstAmount: number;
  changeAmount: number;
  changePercent: number;
  categoryName: string | null;
  categoryColor: string | null;
  isActive: boolean;
  monthlyAmounts: number[];
}

interface RecurringGrowthData {
  summary: {
    totalMonthly: number;
    increasedCount: number;
    decreasedCount: number;
    averageGrowthPercent: number;
  };
  items: RecurringGrowthItem[];
}

interface Props {
  filterYear: string;
}

export function RecurringGrowthTab({ filterYear }: Props) {
  const [data, setData] = useState<RecurringGrowthData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/recurring-growth?year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching recurring growth data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [filterYear]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  const { summary } = data;
  const avgIsPositive = summary.averageGrowthPercent >= 0;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Custo mensal total" hint={<>soma dos recorrentes ativos</>}>
          {formatCurrency(summary.totalMonthly)}
        </Stat>

        <Stat label="Aumentaram" hint={<>itens com aumento de preço</>}>
          {summary.increasedCount}
        </Stat>

        <Stat label="Diminuíram" hint={<>itens com redução de preço</>}>
          {summary.decreasedCount}
        </Stat>

        <Stat label="Crescimento médio" hint={<>variação média de preço</>}>
          {avgIsPositive ? "+" : ""}
          {summary.averageGrowthPercent.toFixed(1)}%
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Variação de preço por item</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <RecurringGrowthChart data={data.items} />
        </SectionContent>
      </Section>

      {/* Table */}
      <Section>
        <SectionHeader>
          <SectionTitle>Detalhamento de gastos recorrentes</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {/* Mobile Card View */}
          <div className="md:hidden">
            {data.items
              .filter((item) => item.firstAmount > 0)
              .sort(
                (a, b) =>
                  Math.abs(b.changePercent) - Math.abs(a.changePercent)
              )
              .map((item) => (
                <div key={item.description} className="border-t py-3 space-y-2">
                  <div className="flex items-center gap-2">
                    {item.categoryColor && (
                      <CategoryIcon name={item.categoryName} />
                    )}
                    <span className="font-medium text-sm">{item.description}</span>
                    {!item.isActive && (
                      <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                        inativo
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                    <span className="text-muted-foreground">Valor Atual:</span>
                    <span className="text-right font-semibold">
                      {formatCurrency(item.currentAmount)}
                    </span>
                    <span className="text-muted-foreground">Valor Inicial:</span>
                    <span className="text-right text-muted-foreground">
                      {formatCurrency(item.firstAmount)}
                    </span>
                    <span className="text-muted-foreground">Variação:</span>
                    <span
                      className={`text-right font-semibold ${
                        item.changeAmount > 0 ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {item.changeAmount > 0 ? "+" : ""}
                      {formatCurrency(item.changeAmount)}
                    </span>
                    <span className="text-muted-foreground">Percentual:</span>
                    <span
                      className={`text-right font-semibold ${
                        item.changePercent > 0 ? "text-foreground" : "text-muted-foreground"
                      }`}
                    >
                      {item.changePercent > 0 ? "+" : ""}
                      {item.changePercent.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
          </div>

          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left">
                  <th className="pb-2 text-xs font-normal text-muted-foreground">
                    Descrição
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Valor Atual
                  </th>
                  <th className="hidden pb-2 text-right text-xs font-normal text-muted-foreground sm:table-cell">
                    Valor Inicial
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Variação
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    %
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items
                  .filter((item) => item.firstAmount > 0)
                  .sort(
                    (a, b) =>
                      Math.abs(b.changePercent) - Math.abs(a.changePercent)
                  )
                  .map((item) => (
                    <tr
                      key={item.description}
                      className="border-b last:border-0"
                    >
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          {item.categoryColor && (
                            <CategoryIcon name={item.categoryName} />
                          )}
                          <span className="font-medium">
                            {item.description}
                          </span>
                          {!item.isActive && (
                            <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                              inativo
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right font-semibold">
                        {formatCurrency(item.currentAmount)}
                      </td>
                      <td className="hidden py-3 text-right text-muted-foreground sm:table-cell">
                        {formatCurrency(item.firstAmount)}
                      </td>
                      <td
                        className={`py-3 text-right font-semibold ${
                          item.changeAmount > 0 ? "text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {item.changeAmount > 0 ? "+" : ""}
                        {formatCurrency(item.changeAmount)}
                      </td>
                      <td
                        className={`py-3 text-right font-semibold ${
                          item.changePercent > 0 ? "text-foreground" : "text-muted-foreground"
                        }`}
                      >
                        {item.changePercent > 0 ? "+" : ""}
                        {item.changePercent.toFixed(1)}%
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </SectionContent>
      </Section>
    </div>
  );
}
