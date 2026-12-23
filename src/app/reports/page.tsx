"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PeriodPicker, type MonthValue } from "@/components/common";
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
import { TopMerchantsTab } from "@/components/reports/TopMerchantsTab";
import { SubscriptionsTab } from "@/components/reports/SubscriptionsTab";

export default function ReportsPage() {
  const [period, setPeriod] = useState<MonthValue>(() => {
    const today = new Date();
    return { month: today.getMonth() + 1, year: today.getFullYear() };
  });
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
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="page-title">Explorar gastos</h1>
        <div className="flex items-center gap-2">
          <PeriodPicker value={period} onChange={setPeriod} />
          <Button variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={handleExport}>
            <Download className="mr-1.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Exportar
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="-mx-3 w-auto md:flex-wrap">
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
          <TabsTrigger value="top-merchants">Maiores gastos</TabsTrigger>
          <TabsTrigger value="subscriptions">Assinaturas</TabsTrigger>
        </TabsList>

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

        <TabsContent value="top-merchants">
          <TopMerchantsTab filterMonth={filterMonth} filterYear={filterYear} />
        </TabsContent>

        <TabsContent value="subscriptions">
          <SubscriptionsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
