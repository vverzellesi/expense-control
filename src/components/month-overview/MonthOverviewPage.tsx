"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus } from "lucide-react";
import { EmptyState, monthName, PeriodPicker, shiftMonth } from "@/components/common";
import { Button } from "@/components/ui/button";
import { useApi, useApiCache } from "@/hooks/useApi";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import type { ExploreGroupRow, ExploreResult } from "@/lib/spending-views/explore";
import type { MonthOverview } from "@/lib/spending-views/month";
import { MonthExtras } from "./MonthExtras";
import { MonthSummary, MonthSummarySkeleton } from "./MonthSummary";
import { Block, LoadError, MoreLink, RowsSkeleton } from "./parts";
import { AlertList, CategoryList, DueList, MerchantList } from "./SpendingLists";
import {
  dueThisMonth,
  exploreUrl,
  isCurrentMonth,
  isEmptyMonth,
  monthQuery,
  periodFromParams,
  spendingHref,
} from "./view";

type GroupResult = Omit<ExploreResult, "rows"> & { rows: ExploreGroupRow[] };

const monthUrl = (query: string) => `/api/spending/month?${query}`;

export function MonthOverviewPage() {
  const router = useRouter();
  const today = getBusinessToday();
  const period = periodFromParams(useSearchParams(), today);
  const inProgress = isCurrentMonth(period, today);
  const { canEditTransactions } = useSpacePermissions();

  const cache = useApiCache();
  const overview = useApi<MonthOverview>(monthUrl(monthQuery(period)), cache);
  const categories = useApi<GroupResult>(exploreUrl("category", period, today), cache);
  const merchants = useApi<GroupResult>(exploreUrl("merchant", period, today), cache);
  // Só o mês atual precisa destas duas. A do mês anterior completa a linha do gráfico e já
  // fica pronta para quem voltar um mês.
  const commitments = useApi<CommitmentsResponse>(inProgress ? "/api/commitments" : null, cache);
  const previous = useApi<MonthOverview>(
    inProgress ? monthUrl(monthQuery(shiftMonth(period, -1))) : null,
    cache
  );

  const due = commitments.data && dueThisMonth(commitments.data, today);
  const empty = overview.data !== undefined && isEmptyMonth(overview.data);

  return (
    <div>
      <header className="sticky top-0 z-20 -mx-5 -mt-4 flex h-14 items-center justify-between gap-4 bg-background px-5 md:static md:mx-0 md:mb-6 md:mt-0 md:h-8 md:px-0">
        <PeriodPicker
          asTitle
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
        <MonthSummary
          overview={overview.data}
          previousOverview={previous.data}
          due={due?.total}
          dueState={!inProgress ? "none" : commitments.failed ? "failed" : due ? "ready" : "loading"}
        />
      )}

      {!overview.failed && (!empty || inProgress) && (
        <div className="grid gap-x-14 gap-y-7 pb-9 pt-5 lg:grid-cols-[minmax(0,1fr)_320px] lg:pt-7">
          {!empty && (
            <div className="min-w-0 space-y-7">
              <Block
                title="Para onde foi"
                action={<MoreLink href={spendingHref(period)}>Explorar gastos</MoreLink>}
              >
                {categories.failed ? (
                  <LoadError title="Não foi possível carregar as categorias" onRetry={categories.retry} />
                ) : categories.data && overview.data ? (
                  <CategoryList rows={categories.data.rows} overview={overview.data} />
                ) : (
                  <RowsSkeleton rows={8} label="Carregando as categorias" />
                )}
              </Block>
              {overview.data && (
                <AlertList key={monthQuery(period)} alerts={overview.data.alerts} period={period} />
              )}
            </div>
          )}

          <div className="min-w-0 space-y-7">
            {inProgress && (
              <Block title="Ainda vence" action={<MoreLink href="/compromissos">Ver tudo</MoreLink>}>
                {commitments.failed ? (
                  <LoadError title="Não foi possível carregar os compromissos" onRetry={commitments.retry} />
                ) : due ? (
                  <DueList items={due.items} today={today} />
                ) : (
                  <RowsSkeleton rows={4} label="Carregando os compromissos" />
                )}
              </Block>
            )}
            {!empty && (
              <Block title="Maiores estabelecimentos">
                {merchants.failed ? (
                  <LoadError title="Não foi possível carregar os estabelecimentos" onRetry={merchants.retry} />
                ) : merchants.data ? (
                  <MerchantList rows={merchants.data.rows} period={period} limit={inProgress ? 4 : 8} />
                ) : (
                  <RowsSkeleton rows={4} label="Carregando os estabelecimentos" />
                )}
              </Block>
            )}
          </div>
        </div>
      )}

      <MonthExtras period={period} cache={cache} />
    </div>
  );
}
