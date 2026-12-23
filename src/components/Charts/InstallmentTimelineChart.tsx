"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { formatCurrency } from "@/lib/utils";
import { useMediaQuery } from "@/lib/hooks";

interface TimelineData {
  monthLabel: string;
  total: number;
}

interface Props {
  data: TimelineData[];
}

export function InstallmentTimelineChart({ data }: Props) {
  const isMobile = useMediaQuery("(max-width: 768px)");

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 240 : 280}>
      <BarChart maxBarSize={40}
        data={data}
        margin={isMobile ? { left: 0, right: 5 } : undefined}
      >
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="monthLabel"
          tick={{ fontSize: isMobile ? 9 : 12 }}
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
          formatter={(value: number) => formatCurrency(value)}
        />
        <Bar
          dataKey="total"
          name="Parcelas"
          fill="hsl(var(--chart-current))"
          radius={[2, 2, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}
