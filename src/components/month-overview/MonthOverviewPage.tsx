"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { EmptyState, monthName, PeriodPicker } from "@/components/common";
import { Button } from "@/components/ui/button";
import { useReviewCounts } from "@/components/transactions/review-counts";
import { useApi, useApiCache } from "@/hooks/useApi";
import { UNCATEGORIZED_ID } from "@/lib/constants";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import type { CalendarOverview } from "@/lib/spending-views/month";
import { MonthCheck, MonthDetails } from "./MonthDetails";
import { MonthEnd } from "./MonthEnd";
import { MonthExtras } from "./MonthExtras";
import { MonthSummary, MonthSummarySkeleton } from "./MonthSummary";
import { Block, LoadError } from "./parts";
import { AlertList, CategoryList, MerchantList } from "./SpendingLists";
import { checkViews, isCurrentMonth, isEmptyMonth, monthQuery, periodFromParams } from "./view";

export function MonthOverviewPage() {
  const router = useRouter();
  const today = getBusinessToday();
  const period = periodFromParams(useSearchParams(), today);
  const inProgress = isCurrentMonth(period, today);
  const { canEditTransactions, canViewTransactions } = useSpacePermissions();

  const cache = useApiCache();
  const overview = useApi<CalendarOverview>(`/api/spending/month?${monthQuery(period)}`, cache);
  const commitments = useApi<CommitmentsResponse>(inProgress ? "/api/commitments" : null, cache);
  const data = overview.data;
  const empty =
    data &&
    isEmptyMonth(data) &&
    !Object.values(data.details).some((items) => items?.length) &&
    !data.billEvidence?.bills.length;
  const reviewCounts = useReviewCounts(data?.categories.some(({ key }) => key === UNCATEGORIZED_ID) ? period : null);

  return (
    <div>
      <header className="mb-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div>
          <h1 className="page-title">Visão do mês</h1>
          {data && (
            <p className="mt-1 text-sm text-muted-foreground">
              01 a {String(data.comparison.throughDay).padStart(2, "0")} de {monthName(period)} de {period.year} ·{" "}
              {scopeLabel(data)}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3">
          <PeriodPicker
            value={period}
            max={today}
            onChange={(month) => router.push(`/dashboard?${monthQuery(month)}`, { scroll: false })}
          />
          {canEditTransactions && (
            <Button asChild variant="outline" size="sm" className="min-h-11 shrink-0 md:min-h-8">
              <Link href="/transactions?new=true">
                <Plus className="mr-1.5 h-4 w-4 text-muted-foreground" aria-hidden="true" />
                Adicionar
              </Link>
            </Button>
          )}
        </div>
      </header>

      {overview.failed ? (
        <LoadError title="Não foi possível carregar o mês" onRetry={overview.retry} />
      ) : !overview.data ? (
        <MonthSummarySkeleton />
      ) : empty ? (
        <EmptyState
          className="pb-8 lg:pt-3"
          title={`Nenhum lançamento em ${monthName(period)} de ${period.year}`}
          description="Importe um extrato ou adicione um lançamento para ver quanto foi gasto e para onde foi."
          action={
            canEditTransactions && (
              <Button asChild variant="outline" className="min-h-11 md:min-h-9">
                <Link href="/import">Importar extrato</Link>
              </Button>
            )
          }
        />
      ) : (
        <MonthSummary overview={overview.data} />
      )}

      {inProgress && data && (
        <MonthEnd
          overview={data}
          commitments={commitments}
          today={today}
          cache={cache}
          showBill={canViewTransactions}
        />
      )}

      {data && !empty && (
        <>
          <div className="grid gap-x-14 gap-y-7 pb-8 pt-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:pt-6">
            <CategoryList key={monthQuery(period)} rows={data.categories} overview={data} reviewCounts={reviewCounts} />
            <Block title="Maiores estabelecimentos">
              <MerchantList rows={data.merchants} period={period} limit={6} />
            </Block>
            <AlertList key={monthQuery(period) + "alertas"} views={checkViews(data.alerts, period, commitments.data)} />
          </div>
          <MonthDetails key={monthQuery(period)} overview={data} />
        </>
      )}

      {data && (
        <>
          <MonthExtras overview={data} cache={cache} />
          {!empty && <MonthCheck key={monthQuery(period)} overview={data} />}
          <p className="border-t py-4 text-xs text-muted-foreground">
            Lançamentos do MyPocket · {data.updatedAt ? "Última atualização dos lançamentos em " : "Consulta em "}
            {new Date(data.updatedAt ?? data.asOf).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
            (Brasília).
          </p>
        </>
      )}
    </div>
  );
}

function scopeLabel({ scope, details }: CalendarOverview) {
  if (scope === "own") return "Meus lançamentos no espaço";
  if (scope === "space") return "Lançamentos visíveis do espaço";
  const origins = [...details.expenses, ...(details.incomes ?? [])].map((item) => item.origin);
  if (!origins.length) return "Visão pessoal";
  const pj = origins.filter((name) => /\b(PJ|CNPJ|pessoa jur[ií]dica)\b/i.test(name)).length;
  return pj === 0 ? "Pessoa física" : pj === origins.length ? "Pessoa jurídica" : "Pessoa física + PJ";
}
