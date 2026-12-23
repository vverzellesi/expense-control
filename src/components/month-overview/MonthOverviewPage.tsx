"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { EmptyState, monthName, PeriodPicker } from "@/components/common";
import { Button } from "@/components/ui/button";
import { useApi, useApiCache } from "@/hooks/useApi";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import type { CalendarOverview } from "@/lib/spending-views/month";
import { ForecastReview } from "./ForecastReview";
import { MonthDetails } from "./MonthDetails";
import { PurchaseTrail } from "./PurchaseTrail";
import { MonthExtras } from "./MonthExtras";
import { MonthSummary, MonthSummarySkeleton } from "./MonthSummary";
import { Block, LoadError, MoreLink, RowsSkeleton } from "./parts";
import { AlertList, CategoryList, DueList, MerchantList } from "./SpendingLists";
import { dueThisMonth, isCurrentMonth, isEmptyMonth, monthQuery, periodFromParams } from "./view";

export function MonthOverviewPage() {
  const router = useRouter();
  const today = getBusinessToday();
  const period = periodFromParams(useSearchParams(), today);
  const inProgress = isCurrentMonth(period, today);
  const { canEditTransactions } = useSpacePermissions();

  const cache = useApiCache();
  const overview = useApi<CalendarOverview>(`/api/spending/month?${monthQuery(period)}`, cache);
  const commitments = useApi<CommitmentsResponse>(inProgress ? "/api/commitments" : null, cache);
  const data = overview.data;
  const empty =
    data &&
    isEmptyMonth(data) &&
    !Object.values(data.details).some((items) => items?.length) &&
    !data.billEvidence?.bills.length;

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

      {data && !empty && <MonthDetails key={monthQuery(period)} overview={data} />}
      {data?.scope === "personal" && data.details.expenses.length > 0 && (
        <div className="mb-6 border-t">
          <PurchaseTrail key={monthQuery(period)} period={period} />
        </div>
      )}

      {inProgress && !overview.failed && (
        <Block
          title="Compromissos do mês"
          action={<MoreLink href="/compromissos">Ver tudo</MoreLink>}
          className="mb-6"
        >
          {commitments.failed ? (
            <LoadError title="Não foi possível carregar os compromissos" onRetry={commitments.retry} />
          ) : commitments.data ? (
            <>
              <ForecastReview commitments={commitments.data} />
              {!commitments.data.forecast && (
                <DueList items={dueThisMonth(commitments.data, today).items} today={today} />
              )}
            </>
          ) : (
            <RowsSkeleton rows={3} label="Carregando os compromissos" />
          )}
        </Block>
      )}

      {data && !empty && (
        <div className="grid gap-x-14 gap-y-7 pb-9 pt-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:pt-7">
          <div className="min-w-0 space-y-7">
            <Block title="Para onde foi">
              <CategoryList rows={data.categories} overview={data} />
            </Block>
            <AlertList key={monthQuery(period)} alerts={data.alerts} period={period} />
          </div>
          <Block title="Maiores estabelecimentos">
            <MerchantList rows={data.merchants} period={period} limit={inProgress ? 4 : 8} />
          </Block>
        </div>
      )}

      {data && (
        <>
          <MonthExtras overview={data} cache={cache} />
          <p className="border-t py-4 text-xs text-muted-foreground">
            Lançamentos do MyPocket · {data.updatedAt ? "Última atualização dos lançamentos em " : "Consulta em "}
            {new Date(data.updatedAt ?? data.asOf).toLocaleString("pt-BR", {
              timeZone: "America/Sao_Paulo",
              dateStyle: "short",
              timeStyle: "short",
            })}{" "}
            (Brasília).
            {data.scope === "personal" &&
              " PF e PJ identificadas pelo nome da origem. A cobertura pode ser parcial."}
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
