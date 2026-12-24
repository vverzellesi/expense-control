"use client";

import { useEffect, useState } from "react";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";
import { CategoryIcon, ComparisonList, EmptyState, shiftMonth } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { MonthlyBarChart } from "@/components/Charts/MonthlyBarChart";
import { ReportBillMarkers, type BillFlags } from "@/components/spending/BillMarker";
import { formatCurrency } from "@/lib/utils";

interface SummaryData {
  summary: {
    income: number;
    expense: number;
    balance: number;
  };
  categoryBreakdown: {
    categoryId: string;
    categoryName: string;
    categoryColor: string;
    total: number;
    percentage: number;
  }[];
  monthlyData: (BillFlags & {
    month: string;
    year: number;
    income: number;
    expense: number;
  })[];
}

interface Props {
  filterMonth: string;
  filterYear: string;
}

export function OverviewTab({ filterMonth, filterYear }: Props) {
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/summary?month=${filterMonth}&year=${filterYear}`,
          { signal: controller.signal }
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        if (controller.signal.aborted) return;
        setData(null);
        console.error("Error fetching data:", error);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchData();
    return () => controller.abort();
  }, [filterMonth, filterYear]);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Total de receitas">
          {formatCurrency(data?.summary.income || 0)}
        </Stat>

        <Stat label="Total de despesas">
          {formatCurrency(data?.summary.expense || 0)}
        </Stat>

        <Stat label="Saldo do mês">
          {formatCurrency(data?.summary.balance || 0)}
        </Stat>
      </StatGroup>

      <Section>
        <SectionHeader>
          <SectionTitle>Despesas por categoria</SectionTitle>
        </SectionHeader>
        {data?.categoryBreakdown && data.categoryBreakdown.length > 0 ? (
          <ComparisonList
            items={data.categoryBreakdown.map((category) => ({
              id: category.categoryId,
              name: category.categoryName,
              value: category.total,
              icon: <CategoryIcon name={category.categoryName} />,
              href: `/transactions?categoryId=${category.categoryId}&month=${filterMonth}&year=${filterYear}`,
            }))}
          />
        ) : (
          <EmptyState title="Nenhuma despesa neste período" />
        )}
      </Section>

      <Section>
        <SectionHeader className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-0">
          <SectionTitle className="shrink-0">Evolução mensal</SectionTitle>
          <ReportBillMarkers months={(data?.monthlyData ?? []).map((m, index, series) => ({
            ...m, ...shiftMonth({ month: Number(filterMonth), year: Number(filterYear) }, index - series.length + 1),
          }))} />
        </SectionHeader>
        {data?.monthlyData && data.monthlyData.length > 0 ? (
          <MonthlyBarChart data={data.monthlyData} />
        ) : (
          <EmptyState title="Sem dados para exibir" />
        )}
      </Section>
    </div>
  );
}
