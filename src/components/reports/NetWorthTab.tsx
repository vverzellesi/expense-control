"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NetWorthChart } from "@/components/Charts/NetWorthChart";
import { formatCurrency } from "@/lib/utils";
import {
  Wallet,
  Landmark,
  PiggyBank,
  TrendingUp,
  TrendingDown,
} from "lucide-react";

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
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Patrimônio Líquido
            </CardTitle>
            <Wallet className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {formatCurrency(current.netWorth)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Saldo Acumulado
            </CardTitle>
            <Landmark className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div
              className={`metric-value ${
                current.cashBalance >= 0 ? "text-info" : "text-destructive"
              }`}
            >
              {formatCurrency(current.cashBalance)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Investimentos
            </CardTitle>
            <PiggyBank className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {formatCurrency(current.investmentValue)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Variação Mensal
            </CardTitle>
            {changeIsPositive ? (
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            ) : (
              <TrendingDown className="h-4 w-4 text-muted-foreground" />
            )}
          </CardHeader>
          <CardContent>
            <div
              className={`metric-value ${
                changeIsPositive ? "text-positive" : "text-destructive"
              }`}
            >
              {changeIsPositive ? "+" : ""}
              {formatCurrency(current.monthlyChange)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Evolução do Patrimônio</CardTitle>
        </CardHeader>
        <CardContent>
          <NetWorthChart data={data.months} />
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Saldo acumulado relativo ao início do ano
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
