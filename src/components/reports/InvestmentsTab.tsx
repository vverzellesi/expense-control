"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { CategoryIcon, ComparisonBar, ComparisonList } from "@/components/common";
import { Stat, StatGroup } from "@/components/ui/stat";
import { InvestmentEvolutionChart } from "@/components/Charts/InvestmentEvolutionChart";
import { formatCurrency } from "@/lib/utils";

interface Snapshot {
  month: number;
  year: number;
  totalValue: number;
  totalInvested: number;
  totalWithdrawn: number;
}

interface SnapshotsResponse {
  snapshots: Snapshot[];
  current: Snapshot;
}

interface CategoryBreakdown {
  id: string;
  name: string;
  color: string;
  value: number;
  percent: number;
}

interface GoalProgress {
  investmentId: string;
  name: string;
  current: number;
  goal: number;
  percent: number;
}

interface SummaryResponse {
  totalValue: number;
  totalInvested: number;
  totalWithdrawn: number;
  totalReturn: number;
  totalReturnPercent: number;
  byCategory: CategoryBreakdown[];
  goalsProgress: GoalProgress[];
  investmentCount: number;
}

export function InvestmentsTab() {
  const [snapshotsData, setSnapshotsData] =
    useState<SnapshotsResponse | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const [snapshotsRes, summaryRes] = await Promise.all([
          fetch("/api/investments/snapshots?months=12"),
          fetch("/api/investments/summary"),
        ]);
        if (!snapshotsRes.ok || !summaryRes.ok) throw new Error("Fetch failed");
        const [snapshots, summary] = await Promise.all([
          snapshotsRes.json(),
          summaryRes.json(),
        ]);
        setSnapshotsData(snapshots);
        setSummaryData(summary);
      } catch (error) {
        console.error("Error fetching investment data:", error);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  if (!summaryData) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  // Build chart data: snapshots + current appended
  const chartData: Snapshot[] = [
    ...(snapshotsData?.snapshots || []),
    ...(snapshotsData?.current ? [snapshotsData.current] : []),
  ];

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Valor total" hint={<>{summaryData.investmentCount}{" "}
              {summaryData.investmentCount === 1
                ? "investimento"
                : "investimentos"}</>}>
          {formatCurrency(summaryData.totalValue)}
        </Stat>

        <Stat label="Total investido">
          {formatCurrency(summaryData.totalInvested)}
        </Stat>

        <Stat label="Retorno total">
          {formatCurrency(summaryData.totalReturn)}
        </Stat>

        <Stat label="Retorno %">
          {summaryData.totalReturnPercent >= 0 ? "+" : ""}
          {summaryData.totalReturnPercent.toFixed(2)}%
        </Stat>
      </StatGroup>

      {/* Charts */}
      <div className="grid gap-6 md:grid-cols-2">
        <Section>
          <SectionHeader>
            <SectionTitle>Evolução do patrimônio</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {chartData.length > 0 ? (
              <InvestmentEvolutionChart data={chartData} />
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                Sem dados para exibir
              </div>
            )}
          </SectionContent>
        </Section>

        <Section>
          <SectionHeader>
            <SectionTitle>Distribuição por categoria</SectionTitle>
          </SectionHeader>
          <SectionContent>
            {summaryData.byCategory.length > 0 ? (
              <ComparisonList
                nameLabel="Tipo"
                items={summaryData.byCategory.map((category) => ({
                  id: category.id,
                  name: category.name,
                  value: category.value,
                  icon: <CategoryIcon name={category.name} />,
                }))}
              />
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                Sem dados para exibir
              </div>
            )}
          </SectionContent>
        </Section>
      </div>

      {/* Goals Progress */}
      {summaryData.goalsProgress.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>Progresso das metas</SectionTitle>
          </SectionHeader>
          <SectionContent>
            <div className="space-y-4">
              {summaryData.goalsProgress.map((goal) => (
                <div key={goal.investmentId} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium">{goal.name}</span>
                    <span className="text-muted-foreground">
                      {formatCurrency(goal.current)} /{" "}
                      {formatCurrency(goal.goal)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <ComparisonBar value={goal.percent} max={100} className="flex-1" />
                    <span className="min-w-10 text-right text-[13px] text-muted-foreground">
                      {goal.percent.toFixed(0)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </SectionContent>
        </Section>
      )}
    </div>
  );
}
