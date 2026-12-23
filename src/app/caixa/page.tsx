"use client";

import { Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CashFlow } from "@/components/cash-flow/CashFlow";
import { PeriodPicker, type MonthValue } from "@/components/common";
import { LoadError, RowsSkeleton } from "@/components/month-overview/parts";
import { monthQuery, periodFromParams } from "@/components/month-overview/view";
import { useApi, useApiCache } from "@/hooks/useApi";
import type { CashFlowData } from "@/lib/cash-flow";
import { getBusinessToday } from "@/lib/date-utils";

const loading = <RowsSkeleton label="Carregando o fluxo de caixa" rows={5} />;

function CashFlowPage() {
  const params = useSearchParams();
  const router = useRouter();
  const today = getBusinessToday();
  const period = periodFromParams(params, today);
  const filter = params.get("account") || "all";
  const query = monthQuery(period);
  const cache = useApiCache();
  const { data, failed, retry } = useApi<CashFlowData>(`/api/cash-flow?${query}`, cache);

  function navigate(month: MonthValue, selection: string) {
    const account = selection === "all" ? "" : "&account=" + encodeURIComponent(selection);
    router.push(`/caixa?${monthQuery(month)}${account}`, { scroll: false });
  }
  const picker = (
    <PeriodPicker
      value={period}
      min={{ year: 1900, month: 1 }}
      max={today}
      onChange={(month) => navigate(month, filter)}
    />
  );
  if (!data)
    return (
      <>
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h1 className="page-title">Fluxo de caixa</h1>
          {picker}
        </header>
        {failed ? <LoadError title="Não foi possível carregar o fluxo de caixa" onRetry={retry} /> : loading}
      </>
    );
  return (
    <CashFlow
      key={query + filter}
      data={data}
      filter={filter}
      picker={picker}
      onFilter={(value) => navigate(period, value)}
    />
  );
}

export default function Page() {
  return (
    <Suspense fallback={loading}>
      <CashFlowPage />
    </Suspense>
  );
}
