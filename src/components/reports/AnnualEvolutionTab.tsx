"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AnnualComparisonChart } from "@/components/Charts/AnnualComparisonChart";
import { formatCurrency } from "@/lib/utils";
import { TrendingUp, TrendingDown, Scale } from "lucide-react";

interface MonthData {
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
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(`/api/reports/annual?year=${filterYear}`);
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching annual data:", error);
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
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total de Receitas
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value text-positive">
              {formatCurrency(data.totals.income)}
            </div>
            <p className="text-xs text-muted-foreground">
              Anterior: {formatCurrency(data.totals.prevIncome)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total de Despesas
            </CardTitle>
            <TrendingDown className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {formatCurrency(data.totals.expense)}
            </div>
            <p className="text-xs text-muted-foreground">
              Anterior: {formatCurrency(data.totals.prevExpense)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Saldo Anual</CardTitle>
            <Scale className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div
              className={`metric-value ${
                balance >= 0 ? "text-positive" : "text-destructive"
              }`}
            >
              {formatCurrency(balance)}
            </div>
            <p className="text-xs text-muted-foreground">
              Anterior: {formatCurrency(prevBalance)}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Variação do Saldo
            </CardTitle>
            {balanceChange >= 0 ? (
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            )}
          </CardHeader>
          <CardContent>
            <div
              className={`metric-value ${
                balanceChange >= 0 ? "text-positive" : "text-destructive"
              }`}
            >
              {balanceChange >= 0 ? "+" : ""}
              {balanceChange.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">vs ano anterior</p>
          </CardContent>
        </Card>
      </div>

      {/* Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Comparativo Anual</CardTitle>
        </CardHeader>
        <CardContent>
          {data.months.some((m) => m.income > 0 || m.expense > 0) ? (
            <AnnualComparisonChart data={data.months} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem dados para exibir
            </div>
          )}
        </CardContent>
      </Card>

      {/* Monthly Table */}
      <Card>
        <CardHeader>
          <CardTitle>Detalhamento Mensal</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Mobile Card View */}
          <div className="md:hidden space-y-3">
            {data.months.map((m) => (
              <div key={m.month} className="rounded-md bg-muted/50 p-3 space-y-2">
                <div className="font-medium text-sm">{m.monthLabel}</div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <span className="text-muted-foreground">Receita:</span>
                  <span className="text-right font-medium text-positive">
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
                  <th className="pb-2 font-medium text-muted-foreground">Mês</th>
                  <th className="pb-2 text-right font-medium text-muted-foreground">
                    Receita
                  </th>
                  <th className="pb-2 text-right font-medium text-muted-foreground">
                    Rec. Anterior
                  </th>
                  <th className="pb-2 text-right font-medium text-muted-foreground">
                    Despesa
                  </th>
                  <th className="pb-2 text-right font-medium text-muted-foreground">
                    Desp. Anterior
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month} className="border-b last:border-0">
                    <td className="py-2 font-medium">{m.monthLabel}</td>
                    <td className="py-2 text-right text-positive">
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
        </CardContent>
      </Card>
    </div>
  );
}
