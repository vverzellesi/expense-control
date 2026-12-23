"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useMediaQuery } from "@/lib/hooks";

interface Props {
  /** Categoria em destaque, em verde. */
  category: { categoryName: string; monthlyTotals: number[] };
  /** Soma de todas as categorias por mês, em cinza. */
  totals: number[];
  months: string[];
}

export function CategoryTrendLineChart({ category, totals, months }: Props) {
  const isMobile = useMediaQuery("(max-width: 768px)");
  const data = months.map((month, index) => ({
    month,
    category: category.monthlyTotals[index] || 0,
    total: totals[index] || 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 200 : 264}>
      <LineChart data={data} margin={{ top: 8, right: 12, left: isMobile ? 12 : 0 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="month"
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          interval={isMobile ? 1 : 0}
        />
        <YAxis
          hide={isMobile}
          tick={{ fontSize: 12 }}
          tickLine={false}
          axisLine={false}
          tickCount={3}
          tickFormatter={(value) =>
            new Intl.NumberFormat("pt-BR", { notation: "compact", compactDisplay: "short" }).format(value)
          }
        />
        <Tooltip formatter={(value: number) => formatCurrency(value)} />
        <Line
          dataKey="total"
          name="Total"
          stroke="hsl(var(--chart-compare))"
          strokeWidth={1.5}
          dot={false}
          isAnimationActive={false}
        />
        <Line
          dataKey="category"
          name={category.categoryName}
          stroke="hsl(var(--chart-current))"
          strokeWidth={2.25}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}
