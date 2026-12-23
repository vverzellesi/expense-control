"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { type MonthValue } from "@/components/common";
import { SpendingHeader } from "@/components/spending/SpendingHeader";
import { parseView, viewHref } from "@/components/spending/view";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Download } from "lucide-react";
import { OverviewTab } from "@/components/reports/OverviewTab";
import { AnnualEvolutionTab } from "@/components/reports/AnnualEvolutionTab";
import { OriginsTab } from "@/components/reports/OriginsTab";
import { InstallmentsTab } from "@/components/reports/InstallmentsTab";
import { CategoryTrendsTab } from "@/components/reports/CategoryTrendsTab";
import { SavingsTab } from "@/components/reports/SavingsTab";
import { FixedVariableTab } from "@/components/reports/FixedVariableTab";
import { CalendarHeatmapTab } from "@/components/reports/CalendarHeatmapTab";
import { InvestmentsTab } from "@/components/reports/InvestmentsTab";
import { NetWorthTab } from "@/components/reports/NetWorthTab";
import { RecurringGrowthTab } from "@/components/reports/RecurringGrowthTab";
import { SubscriptionsTab } from "@/components/reports/SubscriptionsTab";

export default function ReportsPage() {
  return (
    <Suspense>
      <OtherReports />
    </Suspense>
  );
}

/** Relatórios que Explorar gastos ainda não cobre. */
function OtherReports() {
  const searchParams = useSearchParams();
  const [initialView] = useState(() => {
    const today = new Date();
    return parseView(searchParams, { month: today.getMonth() + 1, year: today.getFullYear() });
  });
  const [period, setPeriod] = useState<MonthValue>(initialView.period);
  const filterMonth = String(period.month);
  const filterYear = String(period.year);

  async function handleExport() {
    const params = new URLSearchParams();
    params.set("month", filterMonth);
    params.set("year", filterYear);

    window.location.href = `/api/export?${params.toString()}`;
  }

  return (
    <div className="space-y-6">
      <SpendingHeader
        title="Outros relatórios"
        trail={[{ label: "Explorar gastos", href: viewHref({ ...initialView, period }) }]}
        period={period}
        onPeriodChange={setPeriod}
      />

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <div className="flex flex-col-reverse gap-2 md:flex-row md:items-start md:justify-between md:gap-4">
          <TabsList className="-mx-3 w-auto min-w-0 md:mr-0 md:flex-wrap">
            <TabsTrigger value="overview">Visão geral</TabsTrigger>
            <TabsTrigger value="annual">Evolução anual</TabsTrigger>
            <TabsTrigger value="origins">Origens</TabsTrigger>
            <TabsTrigger value="installments">Parcelas</TabsTrigger>
            <TabsTrigger value="categories">Categorias</TabsTrigger>
            <TabsTrigger value="savings">Economia</TabsTrigger>
            <TabsTrigger value="fixed-variable">Fixos e variáveis</TabsTrigger>
            <TabsTrigger value="calendar">Calendário</TabsTrigger>
            <TabsTrigger value="investments">Investimentos</TabsTrigger>
            <TabsTrigger value="net-worth">Patrimônio</TabsTrigger>
            <TabsTrigger value="recurring">Recorrentes</TabsTrigger>
            <TabsTrigger value="subscriptions">Assinaturas</TabsTrigger>
          </TabsList>
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 self-start md:min-h-9"
            onClick={handleExport}
          >
            <Download className="mr-1.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Exportar CSV
          </Button>
        </div>

        <TabsContent value="overview">
          <OverviewTab filterMonth={filterMonth} filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="annual">
          <AnnualEvolutionTab filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="origins">
          <OriginsTab filterMonth={filterMonth} filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="installments">
          <InstallmentsTab filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="categories">
          <CategoryTrendsTab filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="savings">
          <SavingsTab />
        </TabsContent>

        <TabsContent value="fixed-variable">
          <FixedVariableTab filterMonth={filterMonth} filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="calendar">
          <CalendarHeatmapTab filterMonth={filterMonth} filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="investments">
          <InvestmentsTab />
        </TabsContent>

        <TabsContent value="net-worth">
          <NetWorthTab filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="recurring">
          <RecurringGrowthTab filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="subscriptions">
          <SubscriptionsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
