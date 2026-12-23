"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
  LabelList,
} from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useMediaQuery } from "@/lib/hooks";
import type { MonthProjection } from "@/types";

interface Props {
  data: MonthProjection[];
}

export function ProjectionChart({ data }: Props) {
  const isMobile = useMediaQuery('(max-width: 768px)');

  const chartData = data.map((m) => ({
    monthLabel: m.monthLabel,
    income: m.totalIncome,
    expense: m.totalExpenses,
    balance: m.projectedBalance,
  }));

  const formatCompact = (value: number) =>
    new Intl.NumberFormat("pt-BR", {
      notation: "compact",
      compactDisplay: "short",
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 260 : 300}>
      <BarChart maxBarSize={40} data={chartData} margin={isMobile ? { left: 0, right: 5, top: 15 } : { top: 15 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="monthLabel"
          tick={{ fontSize: isMobile ? 10 : 12 }}
          tickLine={false}
          axisLine={false}
          interval={isMobile ? 1 : 0}
        />
        <YAxis
          tick={{ fontSize: isMobile ? 10 : 12 }}
          tickLine={false}
          axisLine={false}
          width={isMobile ? 40 : 60}
          tickFormatter={(value) =>
            new Intl.NumberFormat("pt-BR", {
              notation: "compact",
              compactDisplay: "short",
            }).format(value)
          }
        />
        <Tooltip
          formatter={(value: number, name: string) => [
            formatCurrency(value),
            name === "income" ? "Receitas" : name === "expense" ? "Despesas" : "Saldo",
          ]}
          labelFormatter={(label) => `Mês: ${label}`}
        />
        <Legend
          verticalAlign={isMobile ? "bottom" : "top"}
          align="center"
          wrapperStyle={isMobile ? { fontSize: '11px' } : undefined}
          formatter={(value) =>
            value === "income" ? "Receitas" : value === "expense" ? "Despesas" : "Saldo"
          }
        />
        <ReferenceLine y={0} stroke="hsl(var(--muted-foreground))" strokeDasharray="3 3" />
        <Bar
          dataKey="income"
          name="income"
          fill="hsl(var(--chart-current))"
          radius={[2, 2, 0, 0]}
        >
          {!isMobile && (
            <LabelList
              dataKey="income"
              position="top"
              formatter={formatCompact}
              fontSize={10}
              fill="hsl(var(--muted-foreground))"
            />
          )}
        </Bar>
        <Bar
          dataKey="expense"
          name="expense"
          fill="hsl(var(--chart-compare))"
          radius={[2, 2, 0, 0]}
        >
          {!isMobile && (
            <LabelList
              dataKey="expense"
              position="top"
              formatter={formatCompact}
              fontSize={10}
              fill="hsl(var(--muted-foreground))"
            />
          )}
        </Bar>
        <Bar
          dataKey="balance"
          name="balance"
          fill="hsl(var(--foreground) / 0.7)"
          radius={[2, 2, 0, 0]}
        >
          {!isMobile && (
            <LabelList
              dataKey="balance"
              position="top"
              formatter={formatCompact}
              fontSize={10}
              fill="hsl(var(--foreground))"
            />
          )}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
