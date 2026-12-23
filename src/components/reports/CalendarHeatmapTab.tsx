"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { CalendarHeatmap } from "@/components/Charts/CalendarHeatmap";
import { formatCurrency, formatDate, parseDateLocal } from "@/lib/utils";
import { Calendar } from "lucide-react";

interface DayData {
  date: string;
  dayOfMonth: number;
  dayOfWeek: number;
  totalExpense: number;
  transactionCount: number;
  transactions: { description: string; amount: number }[];
}

interface CalendarData {
  days: DayData[];
  summary: {
    highestDay: { date: string; total: number };
    lowestDay: { date: string; total: number };
    averageDaily: number;
    zeroDays: number;
  };
  maxExpense: number;
}

interface Props {
  filterMonth: string;
  filterYear: string;
}

export function CalendarHeatmapTab({ filterMonth, filterYear }: Props) {
  const [data, setData] = useState<CalendarData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/calendar?month=${filterMonth}&year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching calendar data:", error);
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

  if (!data) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Maior gasto" hint={<>{data.summary.highestDay.date && (
              <>
                {formatDate(parseDateLocal(data.summary.highestDay.date))}
              </>
            )}</>}>
          {formatCurrency(data.summary.highestDay.total)}
        </Stat>

        <Stat label="Menor gasto" hint={<>{data.summary.lowestDay.date && (
              <>
                {formatDate(parseDateLocal(data.summary.lowestDay.date))}
              </>
            )}</>}>
          {formatCurrency(data.summary.lowestDay.total)}
        </Stat>

        <Stat label="Média diária">
          {formatCurrency(data.summary.averageDaily)}
        </Stat>

        <Stat label="Dias sem gasto" hint={<>de {data.days.length} dias</>}>
          {data.summary.zeroDays}
        </Stat>
      </StatGroup>

      {/* Calendar Heatmap */}
      <Section>
        <SectionHeader>
          <SectionTitle>Mapa de gastos diários</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <CalendarHeatmap days={data.days} maxExpense={data.maxExpense} />
        </SectionContent>
      </Section>
    </div>
  );
}
