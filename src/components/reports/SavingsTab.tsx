"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { SavingsHistoryChart } from "@/components/Charts/SavingsHistoryChart";
import { formatCurrency } from "@/lib/utils";
import { MONTH_LABELS } from "@/lib/constants";
import { Check, Minus } from "lucide-react";

interface SavingsEntry {
  id: string;
  month: number;
  year: number;
  goal: number;
  actual: number;
  isAchieved: boolean;
  percentage: number;
}

function calculateStreak(entries: SavingsEntry[]): number {
  // Entries come newest first from API
  let streak = 0;
  for (const entry of entries) {
    if (entry.isAchieved) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export function SavingsTab() {
  const [data, setData] = useState<SavingsEntry[] | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch("/api/savings-history?limit=24");
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching savings history:", error);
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

  if (!data || data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  const streak = calculateStreak(data);
  const bestMonth = data.reduce((best, entry) =>
    entry.actual > best.actual ? entry : best
  );
  const worstMonth = data.reduce((worst, entry) =>
    entry.actual < worst.actual ? entry : worst
  );
  const averageActual =
    data.reduce((sum, entry) => sum + entry.actual, 0) / data.length;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Sequência" hint={<>meses consecutivos atingindo a meta</>}>
          {streak} {streak === 1 ? "mês" : "meses"}
        </Stat>

        <Stat label="Melhor mês" hint={<>{MONTH_LABELS[bestMonth.month - 1]}/{bestMonth.year}</>}>
          {formatCurrency(bestMonth.actual)}
        </Stat>

        <Stat label="Pior mês" hint={<>{MONTH_LABELS[worstMonth.month - 1]}/{worstMonth.year}</>}>
          {formatCurrency(worstMonth.actual)}
        </Stat>

        <Stat label="Média mensal" hint={<>economia média por mês</>}>
          {formatCurrency(averageActual)}
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Histórico de economia</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <SavingsHistoryChart data={data} />
        </SectionContent>
      </Section>

      {/* Table */}
      <Section>
        <SectionHeader>
          <SectionTitle>Detalhamento mensal</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {/* Mobile Card View */}
          <div className="md:hidden">
            {data.map((entry) => (
              <div key={entry.id} className="border-t py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="font-medium text-sm">
                    {MONTH_LABELS[entry.month - 1]}/{entry.year}
                  </div>
                  {entry.isAchieved ? (
                    <Check className="h-4 w-4 text-foreground" aria-label="Meta atingida" />
                  ) : (
                    <Minus className="h-4 w-4 text-muted-foreground" aria-label="Abaixo da meta" />
                  )}
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Meta:</span>
                  <span className="text-right font-medium">
                    {formatCurrency(entry.goal)}
                  </span>
                  <span className="text-muted-foreground">Economizado:</span>
                  <span
                    className={`text-right font-semibold `}
                  >
                    {formatCurrency(entry.actual)}
                  </span>
                  <span className="text-muted-foreground">%:</span>
                  <span className="text-right font-medium">
                    {entry.percentage.toFixed(1)}%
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
                    Mês
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Meta
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Economizado
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    %
                  </th>
                  <th className="pb-2 text-center text-xs font-normal text-muted-foreground">
                    Atingido
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.map((entry) => (
                  <tr key={entry.id} className="border-b last:border-0">
                    <td className="py-3 font-medium">
                      {MONTH_LABELS[entry.month - 1]}/{entry.year}
                    </td>
                    <td className="py-3 text-right text-muted-foreground">
                      {formatCurrency(entry.goal)}
                    </td>
                    <td
                      className={`py-3 text-right font-semibold `}
                    >
                      {formatCurrency(entry.actual)}
                    </td>
                    <td className="py-3 text-right text-muted-foreground">
                      {entry.percentage.toFixed(1)}%
                    </td>
                    <td className="py-3 text-center">
                      {entry.isAchieved ? (
                        <Check className="mx-auto h-4 w-4 text-foreground" aria-label="Meta atingida" />
                      ) : (
                        <Minus className="mx-auto h-4 w-4 text-muted-foreground" aria-label="Abaixo da meta" />
                      )}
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
