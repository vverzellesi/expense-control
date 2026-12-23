"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { NetWorthChart } from "@/components/Charts/NetWorthChart";
import { formatCurrency } from "@/lib/utils";

interface MonthData {
  monthLabel: string;
  income: number;
  expense: number;
  cashDelta: number;
  cumulativeCash: number;
  investmentValue: number;
  netWorth: number;
}

interface NetWorthData {
  months: MonthData[];
  current: {
    netWorth: number;
    cashBalance: number;
    investmentValue: number;
    monthlyChange: number;
  };
}

interface Props {
  filterYear: string;
}

export function NetWorthTab({ filterYear }: Props) {
  const [data, setData] = useState<NetWorthData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(`/api/reports/net-worth?year=${filterYear}`);
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching net worth data:", error);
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

  if (!data || data.months.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground">
        Sem dados para exibir
      </div>
    );
  }

  const { current } = data;
  const changeIsPositive = current.monthlyChange >= 0;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Patrimônio líquido">
          {formatCurrency(current.netWorth)}
        </Stat>

        <Stat label="Saldo acumulado">
          {formatCurrency(current.cashBalance)}
        </Stat>

        <Stat label="Investimentos">
          {formatCurrency(current.investmentValue)}
        </Stat>

        <Stat label="Variação mensal">
          {changeIsPositive ? "+" : ""}
          {formatCurrency(current.monthlyChange)}
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Evolução do patrimônio</SectionTitle>
        </SectionHeader>
        <SectionContent>
          <NetWorthChart data={data.months} />
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Saldo acumulado relativo ao início do ano
          </p>
        </SectionContent>
      </Section>
    </div>
  );
}
