"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { InstallmentTimelineChart } from "@/components/Charts/InstallmentTimelineChart";
import { formatCurrency } from "@/lib/utils";
import { Layers, DollarSign, Clock } from "lucide-react";

interface InstallmentData {
  id: string;
  description: string;
  installmentAmount: number;
  totalInstallments: number;
  paidInstallments: number;
  remainingInstallments: number;
  remainingAmount: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
}

interface TimelineData {
  monthLabel: string;
  total: number;
}

interface InstallmentsReport {
  summary: {
    activeCount: number;
    monthlyTotal: number;
    totalRemaining: number;
  };
  timeline: TimelineData[];
  installments: InstallmentData[];
}

interface Props {
  filterYear: string;
}

export function InstallmentsTab({ filterYear }: Props) {
  const [data, setData] = useState<InstallmentsReport | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchData() {
      try {
        setLoading(true);
        const res = await fetch(
          `/api/reports/installments?year=${filterYear}`
        );
        if (!res.ok) throw new Error("Fetch failed");
        const json = await res.json();
        setData(json);
      } catch (error) {
        console.error("Error fetching installments data:", error);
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

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Parcelas Ativas
            </CardTitle>
            <Layers className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value text-foreground">
              {data.summary.activeCount}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Comprometimento Mensal
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="metric-value">
              {formatCurrency(data.summary.monthlyTotal)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Total Restante
            </CardTitle>
            <Clock className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="metric-value text-foreground">
              {formatCurrency(data.summary.totalRemaining)}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Timeline Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Projeção de Parcelas (12 meses)</CardTitle>
        </CardHeader>
        <CardContent>
          {data.timeline.some((t) => t.total > 0) ? (
            <InstallmentTimelineChart data={data.timeline} />
          ) : (
            <div className="flex h-64 items-center justify-center text-muted-foreground">
              Sem parcelas ativas
            </div>
          )}
        </CardContent>
      </Card>

      {/* Installments Table */}
      <Card>
        <CardHeader>
          <CardTitle>Todas as Parcelas</CardTitle>
        </CardHeader>
        <CardContent>
          {data.installments.length > 0 ? (
            <>
              {/* Mobile Card View */}
              <div className="md:hidden space-y-3">
                {data.installments.map((inst) => {
                  const progressPct =
                    inst.totalInstallments > 0
                      ? (inst.paidInstallments / inst.totalInstallments) * 100
                      : 0;

                  return (
                    <div key={inst.id} className="rounded-md bg-muted/50 p-3 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-sm">{inst.description}</span>
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                            inst.isActive
                              ? "bg-primary-soft text-primary"
                              : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {inst.isActive ? "Ativa" : "Concluída"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-primary"
                            style={{ width: `${progressPct}%` }}
                          />
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {inst.paidInstallments}/{inst.totalInstallments}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                        <span className="text-muted-foreground">Valor:</span>
                        <span className="text-right font-medium">
                          {formatCurrency(inst.installmentAmount)}
                        </span>
                        <span className="text-muted-foreground">Restante:</span>
                        <span className="text-right font-medium">
                          {formatCurrency(inst.remainingAmount)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table View */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left">
                      <th className="pb-2 font-medium text-muted-foreground">
                        Descrição
                      </th>
                      <th className="pb-2 text-right font-medium text-muted-foreground">
                        Valor
                      </th>
                      <th className="pb-2 text-right font-medium text-muted-foreground">
                        Progresso
                      </th>
                      <th className="pb-2 text-right font-medium text-muted-foreground">
                        Restante
                      </th>
                      <th className="pb-2 text-center font-medium text-muted-foreground">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.installments.map((inst) => {
                      const progressPct =
                        inst.totalInstallments > 0
                          ? (inst.paidInstallments / inst.totalInstallments) * 100
                          : 0;

                      return (
                        <tr
                          key={inst.id}
                          className="border-b last:border-0"
                        >
                          <td className="py-2 font-medium">
                            {inst.description}
                          </td>
                          <td className="py-2 text-right">
                            {formatCurrency(inst.installmentAmount)}
                          </td>
                          <td className="py-2 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <div className="h-2 w-20 overflow-hidden rounded-full bg-muted">
                                <div
                                  className="h-full rounded-full bg-primary"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                              <span className="min-w-[50px] text-xs text-muted-foreground">
                                {inst.paidInstallments}/{inst.totalInstallments}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 text-right">
                            {formatCurrency(inst.remainingAmount)}
                          </td>
                          <td className="py-2 text-center">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                                inst.isActive
                                  ? "bg-primary-soft text-primary"
                                  : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {inst.isActive ? "Ativa" : "Concluída"}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              Nenhuma parcela encontrada
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
