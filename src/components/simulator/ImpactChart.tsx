"use client";

import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  ReferenceLine,
  ReferenceArea,
  TooltipProps,
} from "recharts";
import { useMediaQuery } from "@/lib/hooks";
import { formatCurrency } from "@/lib/utils";
import type { BaselineMonth } from "@/types";
import type { SimulatedMonth } from "@/lib/simulation-engine";

interface ImpactChartProps {
  baseline: BaselineMonth[];
  averageIncome: number;
  simulatedMonths?: SimulatedMonth[] | null;
}

function CustomTooltip({ active, payload, label }: TooltipProps<number, string>) {
  if (!active || !payload || payload.length === 0) return null;

  const data = payload[0]?.payload;
  if (!data) return null;

  return (
    <div className="rounded-md border bg-popover p-3 shadow-float">
      <p className="font-medium text-foreground mb-2">{label}</p>
      <div className="space-y-1 text-sm">
        {data.averageIncome != null && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Renda:</span>
            <span className="font-medium">{formatCurrency(data.averageIncome)}</span>
          </div>
        )}
        <div className="flex justify-between gap-4">
          <span className="text-muted-foreground">Despesas fixas:</span>
          <span>{formatCurrency(data.recurringExpenses ?? data.currentExpenses)}</span>
        </div>
        {data.installmentsTotal > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Parcelas existentes:</span>
            <span>{formatCurrency(data.installmentsTotal)}</span>
          </div>
        )}
        {data.dayToDayEstimate > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground">Dia a dia, estimativa:</span>
            <span>{formatCurrency(data.dayToDayEstimate)}</span>
          </div>
        )}
        {data.simulationExpenses > 0 && (
          <div className="flex justify-between gap-4">
            <span className="text-foreground font-medium">Esta simulação:</span>
            <span className="text-foreground font-medium">
              {formatCurrency(data.simulationExpenses)}
            </span>
          </div>
        )}
        <div className="border-t pt-1 flex justify-between gap-4">
          <span className="text-foreground font-medium">Saldo livre:</span>
          <span className={data.freeBalance < 0 ? "font-semibold" : "font-medium"}>
            {formatCurrency(data.freeBalance ?? (data.averageIncome - data.currentExpenses))}
          </span>
        </div>
      </div>
    </div>
  );
}

export function ImpactChart({ baseline, averageIncome, simulatedMonths }: ImpactChartProps) {
  const isMobile = useMediaQuery("(max-width: 768px)");

  const chartData = (simulatedMonths ?? baseline).map((m) => ({
    label: m.label,
    currentExpenses: m.currentExpenses,
    simulationExpenses: "simulationExpenses" in m ? (m as SimulatedMonth).simulationExpenses : 0,
    freeBalance: "freeBalance" in m ? (m as SimulatedMonth).freeBalance : averageIncome - m.currentExpenses,
    isOverBudget: "isOverBudget" in m ? (m as SimulatedMonth).isOverBudget : false,
    recurringExpenses: m.recurringExpenses,
    installmentsTotal: m.installmentsTotal,
    dayToDayEstimate: m.dayToDayEstimate,
    averageIncome,
  }));

  // Find over-budget month labels for red zones
  const overBudgetMonths = chartData
    .filter((d) => d.isOverBudget)
    .map((d) => d.label);

  const formatCompact = (value: number) =>
    new Intl.NumberFormat("pt-BR", {
      notation: "compact",
      compactDisplay: "short",
      maximumFractionDigits: 1,
    }).format(value);

  return (
    <ResponsiveContainer width="100%" height={isMobile ? 280 : 380}>
      <BarChart maxBarSize={40} data={chartData} margin={{ top: 5, right: 20, left: 10, bottom: 5 }}>
        <CartesianGrid vertical={false} />
        <XAxis axisLine={false} tickLine={false} dataKey="label" tick={{ fontSize: isMobile ? 10 : 12 }} />
        <YAxis axisLine={false} tickLine={false} tickCount={3} tickFormatter={formatCompact} tick={{ fontSize: 12 }} />
        <Tooltip content={<CustomTooltip />} />

        {/* Red zones for over-budget months */}
        {overBudgetMonths.map((monthLabel) => (
          <ReferenceArea
            key={monthLabel}
            x1={monthLabel}
            x2={monthLabel}
            fill="hsl(var(--destructive))"
            fillOpacity={0.08}
          />
        ))}

        <Bar
          dataKey="currentExpenses"
          name="Gastos previstos"
          stackId="expenses"
          fill="hsl(var(--chart-compare))"
          radius={simulatedMonths ? [0, 0, 0, 0] : [4, 4, 0, 0]}
        />
        {simulatedMonths && (
          <Bar
            dataKey="simulationExpenses"
            name="Simulação"
            stackId="expenses"
            fill="hsl(var(--chart-current))"
            radius={[2, 2, 0, 0]}
          />
        )}

        {averageIncome > 0 && (
          <ReferenceLine
            y={averageIncome}
            stroke="hsl(var(--muted-foreground))"
            strokeDasharray="5 5"
            label={{
              value: `Renda: ${formatCurrency(averageIncome)}`,
              position: "insideTopRight",
              fontSize: 11,
              fill: "hsl(var(--muted-foreground))",
            }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}
