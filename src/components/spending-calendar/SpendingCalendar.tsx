"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { EmptyState, Money, type MonthValue } from "@/components/common";
import { CorrectCategoryDialog, type CorrectionTarget } from "@/components/spending/CorrectCategoryDialog";
import { ruleKeyword } from "@/components/spending/category-correction";
import { dayAndMonth, flattenPurchases, rangeName, titleMonth, type SpendingItem } from "@/components/spending/explore-data";
import { periodForSpan, SpendingControls } from "@/components/spending/SpendingControls";
import { SpendingHeader } from "@/components/spending/SpendingHeader";
import { TransactionPanel } from "@/components/spending/TransactionPanel";
import { viewHref } from "@/components/spending/view";
import { Button } from "@/components/ui/button";
import { useApi, useApiCache } from "@/hooks/useApi";
import { UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import type { DailyResult } from "@/lib/spending-views/daily";
import { cn, formatCurrency } from "@/lib/utils";
import type { Category } from "@/types";
import { CalendarFilters } from "./CalendarFilters";
import { DayDetail, TopDays } from "./DayDetail";
import { MonthGrid } from "./MonthGrid";
import { ScaleLegend } from "./ScaleLegend";
import { Trends } from "./Trends";
import { calendarHref, calendarQuery, hasFilters, parseCalendarView, type CalendarView } from "./view";
import { YearGrid } from "./YearGrid";

const monthOf = (date: string): MonthValue => ({ month: Number(date.slice(5, 7)), year: Number(date.slice(0, 4)) });

export function SpendingCalendar() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { canEditTransactions } = useSpacePermissions();
  const [today] = useState<MonthValue>(() => {
    const { month, year } = getBusinessToday();
    return { month, year };
  });
  const view = useMemo(() => parseCalendarView(searchParams, today), [searchParams, today]);
  const cache = useApiCache();
  const daily = useApi<DailyResult>(calendarQuery(view, today), cache);
  const [version, setVersion] = useState(0);
  const [categories, setCategories] = useState<Category[]>([]);
  const [correction, setCorrection] = useState<CorrectionTarget | null>(null);
  const openedHere = useRef(false);
  const detail = useRef<HTMLDivElement>(null);
  // Ao trocar mês ou filtro, o conteúdo anterior fica até o novo chegar.
  const last = useRef<DailyResult>();
  if (daily.data) last.current = daily.data;
  const data = daily.data ?? last.current;

  useEffect(() => {
    fetch("/api/categories")
      .then((response) => (response.ok ? response.json() : []))
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch((error) => console.error("Error fetching categories:", error));
  }, []);

  useEffect(() => {
    if (!view.transactionId) openedHere.current = false;
  }, [view.transactionId]);

  const items = useMemo(() => (data ? flattenPurchases(data.purchases) : []), [data]);

  const go = (next: Partial<CalendarView>) => router.push(calendarHref({ ...view, ...next }), { scroll: false });
  const filter = (next: Partial<CalendarView>) => router.replace(calendarHref({ ...view, ...next }), { scroll: false });

  function selectDay(day: string | null, reveal = true) {
    router.replace(calendarHref({ ...view, day }), { scroll: false });
    // No celular o detalhe fica abaixo do calendário. No computador ele já está ao lado.
    if (day && reveal) window.requestAnimationFrame(() => detail.current?.scrollIntoView?.({ block: "nearest" }));
  }

  function openTransaction(id: string) {
    const href = calendarHref({ ...view, transactionId: id });
    if (view.transactionId) return router.replace(href, { scroll: false });
    openedHere.current = true;
    router.push(href, { scroll: false });
  }

  function closeTransaction() {
    if (openedHere.current) return router.back();
    router.replace(calendarHref({ ...view, transactionId: null }), { scroll: false });
  }

  function reload() {
    cache.clear();
    setVersion((value) => value + 1);
    daily.retry();
  }

  const categoryName =
    view.categoryId === UNCATEGORIZED_ID
      ? UNCATEGORIZED_NAME
      : (categories.find(({ id }) => id === view.categoryId)?.name ?? "Categoria");

  return (
    <>
      <SpendingHeader
        title="Explorar gastos"
        period={view.period}
        span={view.span}
        onPeriodChange={(period) => go({ period, day: null, transactionId: null })}
        max={today}
      />
      <SpendingControls
        span={view.span}
        onSpan={(span) => go({ span, period: periodForSpan(span, view.period, today), day: null, transactionId: null })}
        display="calendar"
        onDisplay={() => {
          const { period, span, categoryId, merchant } = view;
          router.push(viewHref({ period, span, categoryId, merchant, groupBy: "category", transactionId: null }), { scroll: false });
        }}
      />

      {daily.failed ? (
        <div role="alert" className="pt-8">
          <EmptyState
            title="Não foi possível carregar o calendário"
            description="Confira a conexão e tente de novo."
            action={
              <Button variant="outline" className="min-h-11 md:min-h-9" onClick={daily.retry}>
                Tentar de novo
              </Button>
            }
          />
        </div>
      ) : !data ? (
        <LoadingCalendar />
      ) : (
        <div aria-busy={!daily.data} className={cn("transition-opacity", !daily.data && "opacity-60")}>
          <CalendarFilters view={view} data={data} categoryName={categoryName} onChange={filter} />
          <Summary data={data} filtered={hasFilters(view)} />
          {isSingleMonth(data) ? (
            <MonthView
              data={data}
              items={items}
              day={view.day}
              detail={detail}
              onSelect={selectDay}
              onOpen={openTransaction}
            />
          ) : (
            <section aria-label="Calendário">
              <YearGrid days={data.days} onSelectMonth={(period) => go({ period, span: "month", day: null })} />
              <ScaleLegend scale={data.scale} />
              <Trends data={data} />
              <div className="mt-8 md:mt-10">
                <TopDays
                  days={data.stats.top}
                  total={data.total}
                  reason={(date) => date.slice(0, 4)}
                  onSelect={(date) => go({ period: monthOf(date), span: "month", day: date })}
                />
              </div>
            </section>
          )}
        </div>
      )}

      <TransactionPanel
        transactionId={view.transactionId}
        version={version}
        items={items}
        monthLabel={titleMonth(view.period).toLowerCase()}
        merchantHref={
          view.merchant ? null : (merchant) => calendarHref({ ...view, merchant, day: null, transactionId: null })
        }
        canEdit={canEditTransactions}
        onOpen={openTransaction}
        onClose={closeTransaction}
        onCorrect={(transaction, item) =>
          setCorrection({
            entries: [{ id: transaction.id, date: item?.date }],
            name: item?.purchase.merchantName ?? transaction.description,
            monthLabel: titleMonth(view.period).toLowerCase(),
            currentCategoryId: transaction.categoryId,
            keyword: ruleKeyword(transaction.description, transaction.type === "INCOME"),
          })
        }
      />
      <CorrectCategoryDialog
        target={correction}
        categories={categories}
        onClose={() => setCorrection(null)}
        onSaved={reload}
      />
    </>
  );
}

const isSingleMonth = ({ period }: DailyResult) => period.startDate.slice(0, 7) === period.endDate.slice(0, 7);

function MonthView({
  data,
  items,
  day,
  detail,
  onSelect,
  onOpen,
}: {
  data: DailyResult;
  items: SpendingItem[];
  day: string | null;
  detail: RefObject<HTMLDivElement>;
  onSelect: (day: string | null, reveal?: boolean) => void;
  onOpen: (id: string) => void;
}) {
  const index = data.days.findIndex(({ date }) => date === day);
  const selected = data.days[index];
  const month = monthOf(data.period.startDate);
  const itemsOn = (date: string) => items.filter((item) => item.date === date);
  const reason = (date: string) => {
    const [top] = itemsOn(date).sort((a, b) => b.amount - a.amount);
    return top ? `Principal: ${top.purchase.merchantName}` : null;
  };

  return (
    <>
      <div className="grid gap-x-14 gap-y-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Calendário" className="min-w-0">
          <MonthGrid
            days={data.days}
            selected={day}
            onSelect={(date) => onSelect(date === day ? null : date)}
            label={`Gasto por dia em ${titleMonth(month).toLowerCase()} de ${month.year}`}
          />
          <ScaleLegend scale={data.scale} />
        </section>
        {/* A margem deixa o detalhe acima da barra inferior do celular ao rolar até ele. */}
        <div ref={detail} className="min-w-0 scroll-mb-24 scroll-mt-16">
          {selected ? (
            <DayDetail
              day={selected}
              items={itemsOn(selected.date)}
              typical={data.weekdays[selected.weekday].days > 1 ? data.weekdays[selected.weekday].average : null}
              onOpen={onOpen}
              onMove={(step) => onSelect(data.days[index + step].date, false)}
              canMove={(step) => data.days[index + step] !== undefined}
              onClose={() => onSelect(null)}
            />
          ) : (
            <TopDays days={data.stats.top} total={data.total} reason={reason} onSelect={onSelect} />
          )}
        </div>
      </div>
      <Trends data={data} />
    </>
  );
}

function Summary({ data, filtered }: { data: DailyResult; filtered: boolean }) {
  const { period, stats, comparison, total, scheduled, count } = data;
  const [start, end] = [monthOf(period.startDate), monthOf(period.endDate)];
  const name = isSingleMonth(data) ? `${titleMonth(start).toLowerCase()} de ${start.year}` : rangeName(start, end);
  const until = period.status === "current" ? ` até hoje, ${dayAndMonth(period.throughDate)}` : "";
  const startsLate = period.dataStartDate !== null && period.dataStartDate > period.startDate && period.dataStartDate <= period.endDate;
  const facts: [string, ReactNode][] = [
    ["Média por dia", stats.average === null ? "–" : <Money key="v" value={stats.average} currency={false} />],
    ["Dia típico com gasto", stats.typical === null ? "–" : <Money key="v" value={stats.typical} currency={false} />],
    ["Dias sem gasto", stats.elapsedDays === 0 ? "–" : `${stats.daysWithoutSpending} de ${stats.elapsedDays}`],
    ["Compras", count],
  ];

  return (
    <section aria-label="Resumo" className="pb-5 pt-4 lg:flex lg:items-end lg:justify-between lg:gap-14 lg:pb-7 lg:pt-6">
      <div className="min-w-0">
        <p className="text-muted-foreground">
          Gasto{filtered && " com estes filtros"} {isSingleMonth(data) ? "em" : "de"} {name}
          {until}
        </p>
        <p className="mt-0.5">
          <Money value={total} size="detail" />
        </p>
        <p className="mt-1 text-pretty text-[13px] leading-[18px] text-muted-foreground">
          {comparison &&
            (comparison.previous === 0
              ? "Nenhum gasto no mês anterior para comparar. "
              : comparison.difference === 0
                ? "Mesmo valor do mês anterior. "
                : `${formatCurrency(Math.abs(comparison.difference))} ${comparison.difference < 0 ? "a menos" : "a mais"} que no mês anterior${
                    period.status === "current" ? ` até ${dayAndMonth(comparison.previousEndDate)}` : ""
                  }. `)}
          {period.status !== "closed" && scheduled !== 0 && `${formatCurrency(scheduled)} já lançados para depois de hoje ficam de fora. `}
          {startsLate && `Os lançamentos começam em ${dayAndMonth(period.dataStartDate!)} de ${period.dataStartDate!.slice(0, 4)}.`}
        </p>
      </div>
      <dl className="mt-4 grid shrink-0 grid-cols-2 gap-x-8 gap-y-3 md:flex md:gap-10 lg:mt-0">
        {facts.map(([label, value]) => (
          <div key={label}>
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-[15px] font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function LoadingCalendar() {
  return (
    <div role="status" className="animate-pulse pt-4 motion-reduce:animate-none">
      <span className="sr-only">Carregando calendário...</span>
      <div className="h-9 w-full max-w-xl rounded-sm bg-muted" />
      <div className="mt-6 h-12 w-56 rounded-sm bg-muted" />
      <div className="mt-6 h-80 rounded-sm bg-muted" />
    </div>
  );
}
