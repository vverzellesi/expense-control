"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronRight } from "lucide-react";
import {
  CategoryIcon,
  ComparisonList,
  EmptyState,
  Money,
  monthName,
  SegmentedControl,
  type ComparisonListProps,
  type MonthValue,
} from "@/components/common";
import { SpendingCalendar } from "@/components/spending-calendar/SpendingCalendar";
import { calendarHref, isCalendar } from "@/components/spending-calendar/view";
import { Button } from "@/components/ui/button";
import { UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants";
import { getBusinessToday } from "@/lib/date-utils";
import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { reviewNote, useReviewCounts, type ReviewCounts } from "@/components/transactions/review-counts";
import type { ExploreGroupRow } from "@/lib/spending-views/explore";
import { cn } from "@/lib/utils";
import type { Category, Transaction } from "@/types";
import { ruleKeyword } from "./category-correction";
import { CorrectCategoryDialog, type CorrectionTarget } from "./CorrectCategoryDialog";
import {
  biggestChange,
  categoryByMerchant,
  comparisonItems,
  dayAndMonth,
  earlierMonths,
  ExploreError,
  highestMonth,
  loadExplore,
  merchantSummary,
  monthlyAverage,
  periodLabels,
  previousAverage,
  titleMonth,
  type ExploreData,
  type SpendingItem,
} from "./explore-data";
import { periodForSpan, SpendingControls } from "./SpendingControls";
import { SpendingHeader } from "./SpendingHeader";
import { SpendingHero, type Fact } from "./SpendingHero";
import { SpendingItems } from "./SpendingItems";
import { TransactionPanel } from "./TransactionPanel";
import { parseView, transactionsHref, viewHref, type GroupBy, type Span, type SpendingView } from "./view";

const GROUPS = [
  { value: "category", label: "Categoria" },
  { value: "merchant", label: "Estabelecimento" },
  { value: "origin", label: "Conta" },
] as const;
const GROUP_LABELS = Object.fromEntries(GROUPS.map(({ value, label }) => [value, label])) as Record<GroupBy, string>;
const VISIBLE_MERCHANTS = 10;
const VISIBLE_ITEMS = 8;

const linkClass =
  "flex min-h-11 items-center gap-0.5 rounded-sm text-[13px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:min-h-7";

type State = { data: ExploreData | null; errorStatus: number | null; loading: boolean };

function averageFact(data: ExploreData): Fact[] {
  if (data.view.span !== "month") {
    const average = monthlyAverage(data);
    if (!average) return [];
    const label = average.months === data.bars.length ? "Média mensal" : `Média mensal, ${average.months} meses`;
    return [{ label, value: <Money value={average.value} currency={false} /> }];
  }
  const average = previousAverage(data.result.series);
  if (!average) return [];
  const label = average.months === 1 ? "Mês anterior" : `Média de ${average.months} meses`;
  return [{ label, value: <Money value={average.value} currency={false} /> }];
}

function highestFact({ bars }: ExploreData): Fact[] {
  const highest = highestMonth(bars);
  if (!highest) return [];
  const value = (
    <>
      {monthName(highest)}
      {bars.some(({ year }) => year !== highest.year) && ` de ${highest.year}`}, <Money value={highest.value} currency={false} />
    </>
  );
  return [{ label: "Maior mês", value }];
}

/** Resumo por categoria, estabelecimento ou conta, ou o calendário, conforme o endereço. */
export function ExploreSpending() {
  return isCalendar(useSearchParams()) ? <SpendingCalendar /> : <SpendingBreakdown />;
}

function SpendingBreakdown() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const permissions = useSpacePermissions();
  const [today] = useState<MonthValue>(() => {
    const { month, year } = getBusinessToday();
    return { month, year };
  });
  const view = useMemo(() => parseView(searchParams, today), [searchParams, today]);
  const [state, setState] = useState<State>({ data: null, errorStatus: null, loading: true });
  const [categories, setCategories] = useState<Category[]>([]);
  const [version, setVersion] = useState(0);
  const [correction, setCorrection] = useState<CorrectionTarget | null>(null);
  const openedHere = useRef(false);

  const { period, span, categoryId, merchant, groupBy, transactionId } = view;
  useEffect(() => {
    const controller = new AbortController();
    setState((current) => ({ ...current, errorStatus: null, loading: true }));
    loadExplore(
      { period: { month: period.month, year: period.year }, span, categoryId, merchant, groupBy, transactionId: null },
      today,
      controller.signal
    )
      .then((data) => setState({ data, errorStatus: null, loading: false }))
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Error exploring spending:", error);
        setState({ data: null, errorStatus: error instanceof ExploreError ? error.status : 0, loading: false });
      });
    return () => controller.abort();
  }, [period.month, period.year, span, categoryId, merchant, groupBy, today, version]);

  useEffect(() => {
    fetch("/api/categories")
      .then((response) => (response.ok ? response.json() : []))
      .then((list) => setCategories(Array.isArray(list) ? list : []))
      .catch((error) => console.error("Error fetching categories:", error));
  }, [version]);

  useEffect(() => {
    if (!transactionId) openedHere.current = false;
  }, [transactionId]);

  // Ao trocar só o mês ou o agrupamento, o conteúdo anterior fica até o novo chegar,
  // para a página não piscar e o foco não se perder.
  const data =
    state.data && state.data.view.categoryId === categoryId && state.data.view.merchant === merchant
      ? state.data
      : null;

  const go = (next: Partial<SpendingView>) => router.push(viewHref({ ...view, ...next }), { scroll: false });
  const changePeriod = (next: MonthValue) => go({ period: next, transactionId: null });
  // No recorte de 12 meses ou ano, a barra abre aquele mês.
  const selectMonth = (next: MonthValue) => go({ period: next, span: "month", transactionId: null });
  const changeSpan = (next: Span) => go({ span: next, period: periodForSpan(next, period, today), transactionId: null });
  const openCalendar = () =>
    router.push(
      calendarHref({ period, span, categoryId, merchant, origin: null, everyday: false, day: null, transactionId: null }),
      { scroll: false }
    );
  const periodName = data ? periodLabels(data).shortName : monthName(period);
  // "Sem categoria" usa a contagem do menu, no mesmo período do link.
  const countsReview = !merchant && (categoryId === UNCATEGORIZED_ID || (!categoryId && groupBy === "category"));
  const reviewCounts = useReviewCounts(countsReview && data ? data.range ?? data.view.period : null, version);
  const reload = () => setVersion((value) => value + 1);

  function openTransaction(id: string) {
    const href = viewHref({ ...view, transactionId: id });
    if (transactionId) return router.replace(href, { scroll: false });
    openedHere.current = true;
    router.push(href, { scroll: false });
  }

  function closeTransaction() {
    // Aberto aqui, fechar é voltar. Aberto por um link, não há para onde voltar.
    if (openedHere.current) return router.back();
    router.replace(viewHref({ ...view, transactionId: null }), { scroll: false });
  }

  const categoryName =
    categoryId === UNCATEGORIZED_ID
      ? UNCATEGORIZED_NAME
      : (categories.find(({ id }) => id === categoryId)?.name ??
        data?.items.find(({ purchase }) => purchase.categoryId === categoryId)?.purchase.categoryName ??
        "Categoria");
  const rootHref = viewHref({ ...view, categoryId: null, merchant: null, transactionId: null });
  const trail = [
    ...(categoryId || merchant ? [{ label: "Explorar gastos", href: rootHref }] : []),
    ...(categoryId && merchant
      ? [{ label: categoryName, href: viewHref({ ...view, merchant: null, transactionId: null }) }]
      : []),
  ];

  function handleCorrected() {
    reload();
    if (!merchant || !categoryId) return;
    // O que mudou de categoria sumiria com o filtro antigo: mostra o estabelecimento inteiro.
    openedHere.current = false;
    router.replace(viewHref({ ...view, categoryId: null }), { scroll: false });
  }

  function correctItems(items: SpendingItem[]) {
    const [first] = items;
    setCorrection({
      entries: items.map(({ id, date }) => ({ id, date })),
      name: first.purchase.merchantName,
      monthLabel: periodName,
      currentCategoryId: first.purchase.categoryId,
      keyword: ruleKeyword(first.description, first.purchase.kind === "refund"),
    });
  }

  function correctTransaction(transaction: Transaction, item: SpendingItem | undefined) {
    setCorrection({
      entries: [{ id: transaction.id, date: item?.date }],
      name: item?.purchase.merchantName ?? transaction.description,
      monthLabel: periodName,
      currentCategoryId: transaction.categoryId,
      keyword: ruleKeyword(transaction.description, transaction.type === "INCOME"),
    });
  }

  const iconFor = (id: string | undefined, name?: string) => {
    const category = categories.find((item) => item.id === id);
    return <CategoryIcon name={category?.name ?? name} icon={category?.icon} />;
  };

  return (
    <>
      <SpendingHeader
        title={merchant ? data?.result.merchantName ?? merchant : categoryId ? categoryName : "Explorar gastos"}
        trail={trail}
        period={period}
        span={span}
        onPeriodChange={changePeriod}
        max={today}
      />
      <SpendingControls span={span} onSpan={changeSpan} display="list" onDisplay={openCalendar} />

      {state.errorStatus !== null ? (
        <div role="alert" className="pt-8">
          <EmptyState
            title={
              state.errorStatus === 403
                ? "Você não tem permissão para ver os gastos deste espaço"
                : "Não foi possível carregar os gastos"
            }
            description={state.errorStatus === 403 ? undefined : "Confira a conexão e tente de novo."}
            action={
              <Button variant="outline" className="min-h-11 md:min-h-9" onClick={reload}>
                Tentar de novo
              </Button>
            }
          />
        </div>
      ) : !data ? (
        <LoadingSpending />
      ) : (
        <div aria-busy={state.loading} className={cn("transition-opacity", state.loading && "opacity-60")}>
          {merchant ? (
            <MerchantDetail
              data={data}
              merchant={merchant}
              iconFor={iconFor}
              canEdit={permissions.canEditTransactions}
              onSelectMonth={selectMonth}
              onOpen={openTransaction}
              onCorrect={correctItems}
            />
          ) : categoryId ? (
            <CategoryDetail
              data={data}
              reviewCounts={reviewCounts}
              categoryId={categoryId}
              categoryName={categoryName}
              onSelectMonth={selectMonth}
              onOpen={openTransaction}
            />
          ) : (
            <SpendingList
              data={data}
              reviewCounts={reviewCounts}
              groupBy={groupBy}
              iconFor={iconFor}
              onGroupBy={(value) => router.replace(viewHref({ ...view, groupBy: value }), { scroll: false })}
              onSelectMonth={selectMonth}
            />
          )}
          {(merchant || categoryId) && data.scheduledItems.length > 0 && (
            <section className="mt-6">
              <h2 className="section-title mb-2">Lançamentos futuros</h2>
              <SpendingItems
                items={data.scheduledItems}
                until={data.result.period.comparisonEndDate}
                onOpen={openTransaction}
              />
            </section>
          )}
        </div>
      )}

      <TransactionPanel
        transactionId={transactionId}
        version={version}
        items={data ? [...data.items, ...data.scheduledItems] : []}
        monthLabel={periodName}
        merchantHref={merchant ? null : (name) => viewHref({ ...view, merchant: name, transactionId: null })}
        canEdit={permissions.canEditTransactions}
        onOpen={openTransaction}
        onClose={closeTransaction}
        onCorrect={correctTransaction}
      />
      <CorrectCategoryDialog
        target={correction}
        categories={categories}
        onClose={() => setCorrection(null)}
        onSaved={handleCorrected}
      />
    </>
  );
}

function LoadingSpending() {
  return (
    <div role="status" className="animate-pulse pt-2 motion-reduce:animate-none md:pt-9">
      <span className="sr-only">Carregando gastos...</span>
      <div className="h-4 w-48 rounded-sm bg-muted" />
      <div className="mt-3 h-12 w-64 rounded-sm bg-muted" />
      <div className="mt-8 h-44 rounded-sm bg-muted" />
      {[0, 1, 2, 3, 4].map((row) => (
        <div key={row} className="mt-4 h-8 rounded-sm bg-muted" />
      ))}
    </div>
  );
}

function EmptyMonth({ data }: { data: ExploreData }) {
  const { view } = data;
  const title =
    view.span === "month"
      ? `Nenhum gasto em ${monthName(view.period)} de ${view.period.year}`
      : `Nenhum gasto ${periodLabels(data).inPeriod}`;
  return (
    <EmptyState
      title={title}
      description={view.span === "month" ? "Escolha outro mês nas barras ou traga os lançamentos que faltam." : "Escolha outro período ou traga os lançamentos que faltam."}
      action={
        <Button asChild variant="outline" className="min-h-11 md:min-h-9">
          <Link href="/import">Importar lançamentos</Link>
        </Button>
      }
    />
  );
}

interface LevelProps {
  data: ExploreData;
  onSelectMonth: (period: MonthValue) => void;
}

type IconFor = (categoryId: string | undefined, name?: string) => React.ReactNode;

interface SpendingComparisonProps extends Omit<ComparisonListProps, "previousLabel" | "differenceLabel" | "sameLabel"> {
  data: ExploreData;
  /** Mostra os dez primeiros até a pessoa pedir o resto. */
  limited: boolean;
}

function SpendingComparison({ items, data, limited, ...props }: SpendingComparisonProps) {
  const [showAll, setShowAll] = useState(false);
  const labels = periodLabels(data);
  // Sem o período anterior completo, a marca e a diferença enganariam.
  const comparable = data.result.period.comparable;
  const visible = limited && !showAll ? items.slice(0, VISIBLE_MERCHANTS) : items;
  const hidden = items.length - visible.length;

  return (
    <>
      <ComparisonList
        items={visible}
        previousLabel={comparable ? labels.legend : undefined}
        differenceLabel={labels.difference}
        sameLabel="igual"
        {...props}
      />
      {hidden > 0 && (
        <button
          type="button"
          className={cn(linkClass, "w-full border-t md:min-h-[42px]")}
          onClick={() => setShowAll(true)}
        >
          Mostrar mais {hidden}
        </button>
      )}
    </>
  );
}

function SpendingList({
  data,
  reviewCounts,
  groupBy,
  iconFor,
  onGroupBy,
  onSelectMonth,
}: LevelProps & {
  reviewCounts: ReviewCounts | null;
  groupBy: SpendingView["groupBy"];
  iconFor: IconFor;
  onGroupBy: (value: SpendingView["groupBy"]) => void;
}) {
  const { result, view, items } = data;
  const byMerchant = view.groupBy === "merchant";
  const merchantCategories = byMerchant ? categoryByMerchant(items) : null;
  const rows = comparisonItems(data, reviewCounts).map((row) => {
    if (view.groupBy === "origin") return row;
    return { ...row, icon: merchantCategories ? iconFor(merchantCategories.get(row.id)) : iconFor(row.id, row.name) };
  });
  const facts: Fact[] = [...averageFact(data), ...highestFact(data), { label: "Lançamentos", value: result.count }];

  return (
    <>
      <SpendingHero data={data} size="hero" facts={facts} barsLabel="Gasto total por mês" onSelectMonth={onSelectMonth} />
      <section className="pt-5 md:pt-6">
        <div className="mb-2 flex items-center justify-between gap-4 md:h-9">
          <h2 className="section-title sr-only md:not-sr-only">Agrupar por</h2>
          <SegmentedControl label="Agrupar por" options={GROUPS} value={groupBy} onChange={onGroupBy} />
        </div>
        {rows.length > 0 ? (
          <SpendingComparison
            key={view.groupBy}
            items={rows}
            limited={byMerchant}
            data={data}
            nameLabel={GROUP_LABELS[view.groupBy]}
            countLabel="Lançamentos"
            total={result.comparison.current}
          />
        ) : (
          <EmptyMonth data={data} />
        )}
      </section>
      <div className="mt-6 border-t pt-2">
        <Link href={`/reports?month=${view.period.month}&year=${view.period.year}`} className={cn(linkClass, "w-fit md:min-h-9")}>
          Outros relatórios
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>
    </>
  );
}

function CategoryDetail({
  data,
  reviewCounts,
  categoryId,
  categoryName,
  onSelectMonth,
  onOpen,
}: LevelProps & { reviewCounts: ReviewCounts | null; categoryId: string; categoryName: string; onOpen: (id: string) => void }) {
  const { result, items, overall, view, range } = data;
  const labels = periodLabels(data);
  const rows = comparisonItems(data);
  const change = biggestChange(result.rows as ExploreGroupRow[]);
  const share = overall && overall > 0 ? Math.round((result.comparison.current / overall) * 100) : null;
  const facts: Fact[] = [
    ...(share !== null ? [{ label: "Parte do total", value: `${share}%` }] : []),
    ...averageFact(data),
    ...(view.span !== "month" ? highestFact(data) : []),
    { label: "Lançamentos", value: items.length },
  ];
  const review = categoryId === UNCATEGORIZED_ID && items.length > 0 ? reviewNote(reviewCounts) : null;

  return (
    <>
      <SpendingHero
        data={data}
        size="detail"
        facts={facts}
        note={
          review ? (
            review.canReview ? (
              <Link href={transactionsHref(range ?? view.period, { categoryId: UNCATEGORIZED_ID })} className="font-medium text-warning hover:underline">
                {review.note}
              </Link>
            ) : (
              review.note
            )
          ) : (
            change && `${change.label} teve a maior diferença.`
          )
        }
        barsLabel={`Gasto por mês em ${categoryName}`}
        onSelectMonth={onSelectMonth}
      />
      {rows.length === 0 && items.length === 0 ? (
        <div className="pt-5 md:pt-7">
          <EmptyMonth data={data} />
        </div>
      ) : (
        <div className="grid gap-7 pt-5 md:pt-7 xl:grid-cols-[minmax(0,1fr)_400px] xl:gap-14">
          <section className="min-w-0">
            <h2 className="section-title mb-1.5 flex h-7 items-center">Estabelecimentos</h2>
            <SpendingComparison items={rows} limited data={data} nameLabel="Estabelecimento" showShare={false} />
          </section>
          <section className="min-w-0">
            <div className="mb-1.5 flex h-7 items-center justify-between gap-4">
              <h2 className="section-title">Lançamentos</h2>
              {items.length > VISIBLE_ITEMS && (
                <Link href={transactionsHref(range ?? view.period, { categoryId })} className={linkClass}>
                  Ver os {items.length}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
            {items.length > 0 ? (
              <SpendingItems
                items={items.slice(0, VISIBLE_ITEMS)}
                until={result.period.comparisonEndDate}
                onOpen={onOpen}
              />
            ) : (
              <p className="border-t py-3 text-muted-foreground">Nenhum lançamento {labels.inPeriod}.</p>
            )}
          </section>
        </div>
      )}
    </>
  );
}

function MerchantDetail({
  data,
  merchant,
  iconFor,
  canEdit,
  onSelectMonth,
  onOpen,
  onCorrect,
}: LevelProps & {
  merchant: string;
  iconFor: IconFor;
  canEdit: boolean;
  onOpen: (id: string) => void;
  onCorrect: (items: SpendingItem[]) => void;
}) {
  const { result, items, view } = data;
  const labels = periodLabels(data);
  const { count, average, last } = merchantSummary(items);
  const categories = Array.from(
    new Map(items.map(({ purchase }) => [purchase.categoryId, purchase.categoryName])).entries()
  );
  const earlier = view.span === "month" ? earlierMonths(result) : [];
  const facts: Fact[] = [
    { label: "Compras", value: count },
    ...(average !== null ? [{ label: "Valor médio", value: <Money value={average} currency={false} /> }] : []),
    ...(last ? [{ label: "Última compra", value: dayAndMonth(last) }] : []),
    ...averageFact(data),
  ];

  return (
    <>
      <SpendingHero
        data={data}
        size="detail"
        facts={facts}
        barsLabel={`Gasto por mês em ${data.result.merchantName ?? merchant}`}
        onSelectMonth={onSelectMonth}
      />
      <div className="grid gap-7 pt-5 md:pt-7 xl:grid-cols-[minmax(0,1fr)_320px] xl:gap-14">
        <section className="min-w-0">
          <h2 className="section-title mb-1.5 flex h-7 items-center">Lançamentos</h2>
          <div className="flex h-9 items-center justify-between gap-4 border-t text-[13px] font-medium text-muted-foreground">
            <h3>{labels.title}</h3>
            <Money value={result.total} currency={false} />
          </div>
          {items.length > 0 ? (
            <SpendingItems items={items} until={result.period.comparisonEndDate} showWeekday onOpen={onOpen} />
          ) : (
            <p className="border-t py-3 text-muted-foreground">Nenhum lançamento {labels.inPeriod}.</p>
          )}
          {earlier.map(({ value, ...month }) => (
            <Link
              key={`${month.year}-${month.month}`}
              href={viewHref({ ...view, period: month })}
              className="row-interactive flex h-11 items-center justify-between gap-4 border-t text-[13px] font-medium text-muted-foreground"
            >
              <span className="flex items-center gap-1">
                {titleMonth(month)}
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </span>
              <Money value={value} currency={false} />
            </Link>
          ))}
        </section>
        {items.length > 0 && (
          <section className="min-w-0">
            <h2 className="section-title mb-1.5 flex h-7 items-center">
              {categories.length > 1 ? "Categorias" : "Categoria"}
            </h2>
            <ul>
              {categories.map(([id, name]) => {
                const inCategory = items.filter(({ purchase }) => purchase.categoryId === id).length;
                return (
                  <li key={id} className="flex min-h-14 items-center gap-3 border-t md:min-h-[52px]">
                    {iconFor(id, name)}
                    <span className="min-w-0">
                      <span className={cn("block truncate text-[15px] font-medium leading-5 md:text-sm", id === UNCATEGORIZED_ID && "text-warning")}>
                        {name}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {inCategory} {inCategory === 1 ? "lançamento" : "lançamentos"} {labels.inPeriod}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
            {canEdit && (
              <Button variant="outline" className="mt-2 min-h-11 w-full md:h-9 md:min-h-9" onClick={() => onCorrect(items)}>
                Corrigir categoria
              </Button>
            )}
          </section>
        )}
      </div>
    </>
  );
}
