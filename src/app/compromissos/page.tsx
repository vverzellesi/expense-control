"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  EmptyState,
  monthName,
  PeriodPicker,
  SegmentedControl,
  shiftMonth,
  type MonthValue,
} from "@/components/common";
import { CalculationNotes } from "@/components/commitments/CalculationNotes";
import { CommitmentDetail } from "@/components/commitments/CommitmentDetail";
import { CommitmentList, VIEWS, type CommitmentView } from "@/components/commitments/CommitmentList";
import { CommitmentsAside } from "@/components/commitments/CommitmentsAside";
import { CommitmentsHero } from "@/components/commitments/CommitmentsHero";
import { ForecastReview } from "@/components/month-overview/ForecastReview";
import { ManageMenu } from "@/components/commitments/ManageMenu";
import {
  CHART_MONTHS,
  monthItems,
  parseMonth,
  toMonthKey,
  type CommitmentSource,
} from "@/components/commitments/month-view";
import { Button } from "@/components/ui/button";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";

interface Loaded {
  data: CommitmentsResponse;
  /** Dia em Brasília no momento da busca. */
  today: string;
}

function todayKey(): string {
  const { year, month, day } = getBusinessToday();
  return `${toMonthKey({ year, month })}-${String(day).padStart(2, "0")}`;
}

function CommitmentsScreen() {
  const searchParams = useSearchParams();
  const { canEditTransactions } = useSpacePermissions();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const [selected, setSelected] = useState<CommitmentSource | null>(null);
  const [monthKey, setMonthKey] = useState(() => searchParams.get("mes"));
  const [view, setView] = useState<CommitmentView>(
    () => VIEWS.find(({ value }) => value === searchParams.get("ver"))?.value ?? "todos"
  );

  const load = useCallback(async () => {
    setHasFailed(false);
    try {
      const response = await fetch("/api/commitments");
      if (!response.ok) throw new Error();
      const data: CommitmentsResponse = await response.json();
      setLoaded({ data, today: data.forecast?.asOf ?? todayKey() });
    } catch {
      setHasFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Guarda mês e tipo no endereço, para voltar de Gerenciar ao mesmo ponto.
  function remember(name: "mes" | "ver", value: string | null) {
    const url = new URL(window.location.href);
    if (value) url.searchParams.set(name, value);
    else url.searchParams.delete(name);
    window.history.replaceState(null, "", url);
  }

  const data = loaded?.data;
  const first = data && parseMonth(data.currentMonth);
  const last = first && shiftMonth(first, CHART_MONTHS - 1);
  const month =
    data && last && monthKey && monthKey >= data.currentMonth && monthKey <= toMonthKey(last)
      ? monthKey
      : data?.currentMonth;
  const items = useMemo(
    () => (loaded && month ? monthItems(loaded.data, month, loaded.today) : []),
    [loaded, month]
  );

  function changeMonth(value: MonthValue) {
    const key = toMonthKey(value);
    setMonthKey(key);
    remember("mes", key === data?.currentMonth ? null : key);
  }

  function changeView(value: CommitmentView) {
    setView(value);
    remember("ver", value === "todos" ? null : value);
  }

  const isEmpty =
    data &&
    data.fixed.length + data.subscriptions.length + data.installments.length + data.unlinkedCharges.length === 0;

  return (
    <div>
      <header className="sticky top-0 z-20 -mx-5 -mt-4 flex h-14 items-center justify-between gap-2 bg-background px-5 md:static md:mx-0 md:-mt-6 md:h-20 md:px-0">
        <h1 className="page-title">Compromissos</h1>
        <div className="flex items-center gap-1 md:gap-3">
          <ManageMenu />
          {month && first && !isEmpty && (
            <PeriodPicker
              value={parseMonth(month)}
              onChange={changeMonth}
              min={first}
              max={last}
              className="ml-0 max-md:-mr-1.5 md:-mr-2 md:ml-0 max-md:[&>button]:hidden [&_.page-title]:text-[15px] [&_.page-title]:font-medium [&_.page-title]:tracking-normal md:[&_.page-title]:text-sm"
            />
          )}
        </div>
      </header>

      {!loaded ? (
        hasFailed ? (
          <div role="alert">
            <EmptyState
              title="Não foi possível carregar os compromissos"
              description="Confira a conexão e tente de novo. Seus dados não foram alterados."
              action={<Button variant="outline" className="min-h-11 md:min-h-9" onClick={load}>Tentar de novo</Button>}
            />
          </div>
        ) : (
          <LoadingState />
        )
      ) : isEmpty ? (
        <>
          <EmptyState
            title="Nada comprometido por enquanto"
            description="Aqui aparecem contas fixas, assinaturas e parcelas. Use Gerenciar para cadastrar ou aceitar uma sugestão a partir dos seus lançamentos."
          />
          {!!loaded.data.forecast?.cashBills.length && <ForecastReview commitments={loaded.data} />}
          {loaded.data.excluded.length > 0 && <CalculationNotes data={loaded.data} />}
        </>
      ) : (
        month && (
          <>
            {hasFailed && (
              <p role="alert" className="mb-3 flex flex-wrap items-center gap-x-3 text-destructive">
                Não foi possível atualizar os valores.
                <Button variant="link" className="h-11 p-0 md:h-8" onClick={load}>Tentar de novo</Button>
              </p>
            )}
            <CommitmentsHero data={loaded.data} month={parseMonth(month)} onMonthChange={changeMonth} />
            {month === loaded.data.currentMonth && <ForecastReview commitments={loaded.data} />}
            <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-x-14 gap-y-8 border-t pt-5 md:mt-9 md:pt-7 lg:grid-cols-[minmax(0,1fr)_280px] xl:grid-cols-[minmax(0,1fr)_320px]">
              <section className="min-w-0">
                <div className="mb-2 flex items-center justify-between gap-4 md:h-9">
                  <h2 className="section-title first-letter:uppercase max-md:sr-only">
                    {monthName(parseMonth(month))}
                  </h2>
                  <SegmentedControl label="Tipo de compromisso" options={VIEWS} value={view} onChange={changeView} />
                </div>
                <CommitmentList
                  data={loaded.data}
                  view={view}
                  month={month}
                  today={loaded.today}
                  items={items}
                  onSelect={setSelected}
                />
              </section>
              <CommitmentsAside data={loaded.data} month={month} items={items} onSelect={setSelected} />
            </div>
            <CalculationNotes data={loaded.data} />
            <CommitmentDetail
              data={loaded.data}
              today={loaded.today}
              source={refresh(selected, loaded.data)}
              canEdit={canEditTransactions}
              onSelect={setSelected}
              onChanged={load}
            />
          </>
        )
      )}
    </div>
  );
}

/** Mesmo compromisso, com os dados da última busca. */
function refresh(source: CommitmentSource | null, data: CommitmentsResponse): CommitmentSource | null {
  if (source?.type === "recurring") {
    const item = [...data.fixed, ...data.subscriptions].find(({ id }) => id === source.item.id);
    return item ? { type: "recurring", item } : null;
  }
  if (source?.type === "installment") {
    const item = data.installments.find(({ id }) => id === source.item.id);
    return item ? { type: "installment", item } : null;
  }
  return source;
}

function LoadingState() {
  const block = "animate-pulse rounded-md bg-muted";
  return (
    <div role="status" className="pt-3">
      <span className="sr-only">Carregando compromissos...</span>
      <div className="grid gap-x-14 gap-y-6 md:grid-cols-[336px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className={`${block} h-5 w-48`} />
          <div className={`${block} h-12 w-56`} />
          <div className={`${block} h-16`} />
        </div>
        <div className={`${block} h-[200px] md:h-[276px]`} />
      </div>
      <div className="mt-9 space-y-3">
        {[0, 1, 2, 3].map((row) => (
          <div key={row} className={`${block} h-11`} />
        ))}
      </div>
    </div>
  );
}

export default function CommitmentsPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <CommitmentsScreen />
    </Suspense>
  );
}
