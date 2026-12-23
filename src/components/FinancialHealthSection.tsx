"use client";

import { MetricCard } from "@/components/ui/metric-card";
import { formatCurrency } from "@/lib/utils";
import { Wallet, TrendingDown, Percent, PiggyBank } from "lucide-react";

interface FinancialHealthSectionProps {
  income: number;
  expense: number;
  fixedExpensesTotal: number;
  installmentsTotal: number;
  onNavigate?: (path: string) => void;
}

export function getCommitmentLevel(percentage: number): "green" | "yellow" | "red" {
  if (percentage < 70) return "green";
  if (percentage <= 90) return "yellow";
  return "red";
}

export function calculateFinancialHealth(
  income: number,
  expense: number,
  fixedExpensesTotal: number,
  installmentsTotal: number,
) {
  const variableTotal = Math.max(0, expense - fixedExpensesTotal - installmentsTotal);
  const available = income - expense;
  const commitmentPercentage = income > 0 ? (expense / income) * 100 : 0;
  const level = getCommitmentLevel(commitmentPercentage);

  return {
    fixedTotal: fixedExpensesTotal,
    installmentsTotal,
    variableTotal,
    available,
    commitmentPercentage,
    level,
  };
}

const LEVEL_TONES = {
  green: "positive",
  yellow: "warning",
  red: "destructive",
} as const;

export function FinancialHealthSection({
  income,
  expense,
  fixedExpensesTotal,
  installmentsTotal: installmentsTotalProp,
  onNavigate,
}: FinancialHealthSectionProps) {
  const {
    fixedTotal,
    installmentsTotal,
    variableTotal,
    available,
    commitmentPercentage,
    level,
  } = calculateFinancialHealth(income, expense, fixedExpensesTotal, installmentsTotalProp);

  const hasIncome = income > 0;

  const rawSegments = hasIncome
    ? [
        { label: "Fixas", value: fixedTotal, color: "bg-chart-fixed", pct: (fixedTotal / income) * 100 },
        { label: "Parcelas", value: installmentsTotal, color: "bg-chart-installment", pct: (installmentsTotal / income) * 100 },
        { label: "Variável", value: variableTotal, color: "bg-chart-variable", pct: (variableTotal / income) * 100 },
        { label: "Sobra", value: Math.max(0, available), color: "bg-chart-income", pct: (Math.max(0, available) / income) * 100 },
      ].filter((s) => s.pct > 0)
    : [];

  // Normalize segments when total exceeds 100% (expenses > income)
  const totalPct = rawSegments.reduce((sum, s) => sum + s.pct, 0);
  const segments = totalPct > 100
    ? rawSegments.map((s) => ({ ...s, pct: (s.pct / totalPct) * 100 }))
    : rawSegments;

  return (
    <div className="space-y-4">
      {/* Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <MetricCard
          label="Renda do Mês"
          value={formatCurrency(income)}
          icon={Wallet}
          onClick={onNavigate ? () => onNavigate("type=INCOME") : undefined}
        />
        <MetricCard
          label="Total Gasto"
          value={formatCurrency(expense)}
          icon={TrendingDown}
          onClick={onNavigate ? () => onNavigate("type=EXPENSE") : undefined}
        />
        <MetricCard
          label="Comprometimento"
          value={hasIncome ? `${commitmentPercentage.toFixed(0)}%` : "\u2014"}
          tone={hasIncome ? LEVEL_TONES[level] : "default"}
          icon={Percent}
        />
        <MetricCard
          label="Sobra Disponível"
          value={formatCurrency(available)}
          tone={available >= 0 ? "positive" : "destructive"}
          icon={PiggyBank}
        />
      </div>

      {/* Commitment Bar */}
      {hasIncome ? (
        <div className="space-y-2">
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full bg-muted">
            {segments.map((seg) => (
              <div
                key={seg.label}
                className={seg.color}
                style={{ width: `${Math.min(seg.pct, 100)}%` }}
                title={`${seg.label}: ${formatCurrency(seg.value)}`}
              />
            ))}
          </div>
          {/* Legend */}
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
            {[
              { label: "Fixas", color: "bg-chart-fixed", value: fixedTotal },
              { label: "Parcelas", color: "bg-chart-installment", value: installmentsTotal },
              { label: "Variável", color: "bg-chart-variable", value: variableTotal },
              { label: "Sobra", color: "bg-chart-income", value: Math.max(0, available) },
            ]
              .filter((item) => item.value > 0)
              .map((item) => (
                <div key={item.label} className="flex items-center gap-1.5">
                  <div className={`h-2.5 w-2.5 rounded-full ${item.color}`} />
                  <span>{item.label}: {formatCurrency(item.value)}</span>
                </div>
              ))}
          </div>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
          Adicione suas receitas para ver o comprometimento da renda
        </div>
      )}
    </div>
  );
}
