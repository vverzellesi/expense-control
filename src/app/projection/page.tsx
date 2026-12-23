"use client";

import { useEffect, useState } from "react";
import { Section, SectionContent, SectionHeader, SectionTitle } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import { SegmentedControl } from "@/components/common";
import { ProjectionChart } from "@/components/Charts/ProjectionChart";
import { formatCurrency } from "@/lib/utils";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { ProjectionResponse, MonthProjection } from "@/types";
import { cn } from "@/lib/utils";

export default function ProjectionPage() {
  const [data, setData] = useState<ProjectionResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [months, setMonths] = useState<6 | 12>(6);
  const [expandedMonths, setExpandedMonths] = useState<Set<string>>(new Set());

  useEffect(() => {
    fetchData();
  }, [months]);

  async function fetchData() {
    try {
      setLoading(true);
      const res = await fetch(`/api/projection?months=${months}`);
      const json = await res.json();
      setData(json);
    } catch (error) {
      console.error("Error fetching projection:", error);
    } finally {
      setLoading(false);
    }
  }

  function toggleMonth(monthKey: string) {
    setExpandedMonths((prev) => {
      const next = new Set(prev);
      if (next.has(monthKey)) {
        next.delete(monthKey);
      } else {
        next.add(monthKey);
      }
      return next;
    });
  }

  function getMonthName(month: number): string {
    const names = [
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
      "Dezembro",
    ];
    return names[month - 1] || "";
  }

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="text-muted-foreground">Carregando...</div>
      </div>
    );
  }

  const totalInstallmentsCount = data?.months.reduce(
    (sum, m) => sum + m.installmentsCount,
    0
  ) || 0;

  const recurringCount =
    data?.months[0]?.recurringItems.filter((r) => r.type === "EXPENSE").length || 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="page-title">Projeção financeira</h1>
          <p className="text-[13px] leading-[18px] text-muted-foreground">Visualize seus compromissos futuros</p>
        </div>
        <div className="flex gap-2">
          <SegmentedControl
            label="Período da projeção"
            options={[
              { value: "6", label: "6 meses" },
              { value: "12", label: "12 meses" },
            ]}
            value={String(months)}
            onChange={(value) => setMonths(value === "12" ? 12 : 6)}
          />
        </div>
      </div>

      {/* Summary Cards */}
      <StatGroup>
        <Stat label="Parcelas por mês, em média" hint={<>Total: {formatCurrency(data?.totals.totalInstallments || 0)} ({totalInstallmentsCount} parcela{totalInstallmentsCount !== 1 ? "s" : ""})</>}>
          {formatCurrency((data?.totals.totalInstallments || 0) / months)}
        </Stat>

        <Stat label="Recorrentes por mês, em média" hint={<>Total: {formatCurrency(data?.totals.totalRecurringExpenses || 0)} ({recurringCount} item{recurringCount !== 1 ? "s" : ""})</>}>
          {formatCurrency((data?.totals.totalRecurringExpenses || 0) / months)}
        </Stat>

        <Stat label="Saldo por mês, em média" hint={<>Total em {months} meses: {formatCurrency(data?.totals.netProjectedBalance || 0)}</>}>
          {formatCurrency((data?.totals.netProjectedBalance || 0) / months)}
        </Stat>
      </StatGroup>

      {/* Chart */}
      <Section>
        <SectionHeader>
          <SectionTitle>Receitas vs despesas por mês</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {data?.months && data.months.length > 0 ? (
            <ProjectionChart data={data.months} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem dados para exibir
            </div>
          )}
        </SectionContent>
      </Section>

      {/* Monthly Details */}
      <Section>
        <SectionHeader>
          <SectionTitle>Detalhes por mês</SectionTitle>
        </SectionHeader>
        <SectionContent>
          {data?.months.map((m) => {
            const monthKey = `${m.year}-${m.month}`;
            const isExpanded = expandedMonths.has(monthKey);
            const monthName = `${getMonthName(m.month)} ${m.year}`;

            return (
              <div
                key={monthKey}
                className="border-t"
              >
                <button
                  onClick={() => toggleMonth(monthKey)}
                  className="flex w-full items-center justify-between py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <div className="flex items-center gap-2">
                    {isExpanded ? (
                      <ChevronDown className="h-4 w-4 text-muted-foreground" />
                    ) : (
                      <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    )}
                    <span className="font-medium">{monthName}</span>
                    {m.isCurrentMonth && (
                      <span className="text-xs text-muted-foreground">Atual</span>
                    )}
                  </div>
                  <span
                    className="font-semibold"
                  >
                    {m.projectedBalance >= 0 ? "+" : ""}
                    {formatCurrency(m.projectedBalance)}
                  </span>
                </button>

                {isExpanded && (
                  <div className="pb-4 pl-6 pt-1">
                    {/* Current Month: Actual Expenses */}
                    {m.isCurrentMonth && (m.actualExpenses > 0 || m.actualIncome > 0) && (
                      <div className="mb-4">
                        <h4 className="mb-2 text-sm font-semibold text-foreground">
                          Gastos Reais (até agora)
                        </h4>
                        <div className="space-y-1">
                          {m.actualIncome > 0 && (
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-muted-foreground">Receitas recebidas</span>
                              <span className="font-medium text-positive">
                                +{formatCurrency(m.actualIncome)}
                              </span>
                            </div>
                          )}
                          {m.actualExpenses > 0 && (
                            <div className="flex items-center justify-between text-sm">
                              <span className="text-muted-foreground">Despesas realizadas</span>
                              <span className="font-medium text-foreground">
                                -{formatCurrency(m.actualExpenses)}
                              </span>
                            </div>
                          )}
                        </div>
                        <div className="mt-2 flex justify-between border-t pt-2 text-sm">
                          <span className="font-medium">Saldo Real</span>
                          <span className="font-semibold">
                            {m.actualIncome - m.actualExpenses >= 0 ? "+" : ""}
                            {formatCurrency(m.actualIncome - m.actualExpenses)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Pending Recurring (for current month) or Installments (future months) */}
                    {!m.isCurrentMonth && m.installments.length > 0 && (
                      <div className="mb-4">
                        <h4 className="mb-2 text-sm font-semibold text-foreground">
                          Parcelas ({m.installmentsCount})
                        </h4>
                        <div className="space-y-1">
                          {m.installments.map((inst, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-sm"
                            >
                              <span className="text-muted-foreground">
                                {inst.description} ({inst.currentInstallment}/
                                {inst.totalInstallments})
                              </span>
                              <span className="font-medium text-foreground">
                                -{formatCurrency(inst.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2 flex justify-between border-t pt-2 text-sm">
                          <span className="font-medium">Subtotal Parcelas</span>
                          <span className="font-semibold">
                            -{formatCurrency(m.installmentsTotal)}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Recurring - show as "Pending" for current month */}
                    {m.recurringItems.length > 0 && (
                      <div>
                        <h4 className="mb-2 text-sm font-semibold text-foreground">
                          {m.isCurrentMonth ? "Recorrentes Pendentes" : "Recorrentes"}
                        </h4>
                        <div className="space-y-1">
                          {m.recurringItems.map((rec, idx) => (
                            <div
                              key={idx}
                              className="flex items-center justify-between text-sm"
                            >
                              <span className="text-muted-foreground">
                                {rec.description}
                              </span>
                              <span
                                className={cn(
                                  "font-medium",
                                  rec.type === "INCOME"
                                    ? "text-positive"
                                    : "text-foreground"
                                )}
                              >
                                {rec.type === "INCOME" ? "+" : "-"}
                                {formatCurrency(rec.amount)}
                              </span>
                            </div>
                          ))}
                        </div>
                        <div className="mt-2 space-y-1 border-t pt-2 text-sm">
                          <div className="flex justify-between">
                            <span className="font-medium">
                              {m.isCurrentMonth ? "Receitas Pendentes" : "Receitas Recorrentes"}
                            </span>
                            <span className="font-semibold">
                              +{formatCurrency(m.recurringIncome)}
                            </span>
                          </div>
                          <div className="flex justify-between">
                            <span className="font-medium">
                              {m.isCurrentMonth ? "Despesas Pendentes" : "Despesas Recorrentes"}
                            </span>
                            <span className="font-semibold">
                              -{formatCurrency(m.recurringExpenses)}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* No items */}
                    {!m.isCurrentMonth && m.installments.length === 0 && m.recurringItems.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        Nenhum compromisso projetado para este mês
                      </p>
                    )}

                    {m.isCurrentMonth && m.actualExpenses === 0 && m.actualIncome === 0 && m.recurringItems.length === 0 && (
                      <p className="text-sm text-muted-foreground">
                        Nenhuma transação registrada este mês
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </SectionContent>
      </Section>
    </div>
  );
}
