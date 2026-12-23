"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { AnnualComparisonChart } from "@/components/Charts/AnnualComparisonChart";
import { ReportBillMarkers, type BillFlags } from "@/components/spending/BillMarker";
import { formatCurrency } from "@/lib/utils";

interface MonthData extends BillFlags {
  prevHasAdjustment: boolean;
  prevHasUndetailedBills: boolean;
  month: number;
  monthLabel: string;
  income: number;
  expense: number;
  prevIncome: number;
  prevExpense: number;
  incomeChange: number;
  expenseChange: number;
}

interface AnnualData {
  months: MonthData[];
  totals: {
    income: number;
    expense: number;
    prevIncome: number;
    prevExpense: number;
  };
}

interface Props {
  filterYear: string;
}

export function AnnualEvolutionTab({ filterYear }: Props) {
  const [data, setData] = useState<AnnualData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(`/api/reports/annual?year=${filterYear}`, { signal: controller.signal });
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        if (controller.signal.aborted) return;
        setData(null);
        console.error("Error fetching annual data:", error);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    fetchData();
    return () => controller.abort();
  }, [filterYear]);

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

  const balance = data.totals.income - data.totals.expense;
  const prevBalance = data.totals.prevIncome - data.totals.prevExpense;
  const balanceChange =
    prevBalance !== 0
      ? ((balance - prevBalance) / Math.abs(prevBalance)) * 100
      : 0;

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Total de receitas" hint={<>Anterior: {formatCurrency(data.totals.prevIncome)}</>}>
          {formatCurrency(data.totals.income)}
        </Stat>

        <Stat label="Total de despesas" hint={<>Anterior: {formatCurrency(data.totals.prevExpense)}</>}>
          {formatCurrency(data.totals.expense)}
        </Stat>

        <Stat label="Saldo anual" hint={<>Anterior: {formatCurrency(prevBalance)}</>}>
          {formatCurrency(balance)}
        </Stat>

        <Stat label="Variação do saldo" hint={<>vs ano anterior</>}>
          {balanceChange >= 0 ? "+" : ""}
          {balanceChange.toFixed(1)}%
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader className="flex-row flex-wrap items-center justify-between gap-x-3 gap-y-0">
          <SectionTitle className="shrink-0">Comparativo anual</SectionTitle>
          <ReportBillMarkers months={[
            ...data.months.map((m) => ({ ...m, year: Number(filterYear) })),
            ...data.months.map((m) => ({
              month: m.month, year: Number(filterYear) - 1,
              hasAdjustment: m.prevHasAdjustment, hasUndetailedBills: m.prevHasUndetailedBills,
            })),
          ]} />
        </SectionHeader>
        <SectionContent>
          {data.months.some((m) => m.income > 0 || m.expense > 0) ? (
            <AnnualComparisonChart data={data.months} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem dados para exibir
            </div>
          )}
        </SectionContent>
      </Section>

      {/* Monthly Table */}
      <Section>
        <SectionHeader>
          <SectionTitle>Detalhamento mensal</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {/* Mobile Card View */}
          <div className="md:hidden">
            {data.months.map((m) => (
              <div key={m.month} className="border-t py-3 space-y-2">
                <div className="font-medium text-sm">{m.monthLabel}</div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Receita:</span>
                  <span className="text-right font-medium">
                    {formatCurrency(m.income)}
                  </span>
                  <span className="text-muted-foreground">Rec. Anterior:</span>
                  <span className="text-right font-medium text-muted-foreground">
                    {formatCurrency(m.prevIncome)}
                  </span>
                  <span className="text-muted-foreground">Despesa:</span>
                  <span className="text-right font-medium text-foreground">
                    {formatCurrency(m.expense)}
                  </span>
                  <span className="text-muted-foreground">Desp. Anterior:</span>
                  <span className="text-right font-medium text-muted-foreground">
                    {formatCurrency(m.prevExpense)}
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
                  <th className="pb-2 text-xs font-normal text-muted-foreground">Mês</th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Receita
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Rec. Anterior
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Despesa
                  </th>
                  <th className="pb-2 text-right text-xs font-normal text-muted-foreground">
                    Desp. Anterior
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month} className="border-b last:border-0">
                    <td className="py-2 font-medium">{m.monthLabel}</td>
                    <td className="py-2 text-right">
                      {formatCurrency(m.income)}
                    </td>
                    <td className="py-2 text-right text-muted-foreground">
                      {formatCurrency(m.prevIncome)}
                    </td>
                    <td className="py-2 text-right text-foreground">
                      {formatCurrency(m.expense)}
                    </td>
                    <td className="py-2 text-right text-muted-foreground">
                      {formatCurrency(m.prevExpense)}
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
