"use client";

import { useEffect, useState } from "react";
import { Section, SectionHeader, SectionTitle } from "@/components/ui/section";
import { CategoryIcon, ComparisonList, EmptyState } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { MonthlyBarChart } from "@/components/Charts/MonthlyBarChart";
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
  monthlyData: {
    month: string;
    year: number;
    income: number;
    expense: number;
  }[];
}

interface Props {
  filterMonth: string;
  filterYear: string;
}

export function OverviewTab({ filterMonth, filterYear }: Props) {
  const [data, setData] = useState<SummaryData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/summary?month=${filterMonth}&year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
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
        <SectionHeader>
          <SectionTitle>Evolução mensal</SectionTitle>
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
