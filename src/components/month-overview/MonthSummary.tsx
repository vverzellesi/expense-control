import type { ReactNode } from "react";
import Link from "next/link";
import { CumulativeLineChart, Money, monthName, type MonthValue } from "@/components/common";
import type { MonthOverview } from "@/lib/spending-views/month";
import { cn } from "@/lib/utils";
import { chartSeries, lastDayOf, monthQuery, monthSentence } from "./view";

const LAYOUT =
  "flex flex-col border-b pb-6 pt-2 lg:grid lg:grid-cols-[336px_minmax(0,1fr)] lg:gap-x-14 lg:pb-9 lg:pt-3";

interface MonthSummaryProps {
  overview: MonthOverview;
  /** Resposta do mês anterior, para a linha comparada ir até o fim do mês. */
  previousOverview?: MonthOverview;
  /** Quanto ainda vence no mês atual. undefined enquanto não se sabe ou em mês fechado. */
  due?: number;
  dueState: "none" | "loading" | "failed" | "ready";
}

export function MonthSummary({ overview, previousOverview, due, dueState }: MonthSummaryProps) {
  const { period, totals, comparison } = overview;
  const inProgress = period.status === "current";
  const spent = inProgress ? totals.expenseToDate : totals.expense;
  const sentence = monthSentence(overview);
  const series = chartSeries(overview, previousOverview);
  const lastDay = lastDayOf(period);

  return (
    <section aria-label="Resumo do mês" className={LAYOUT}>
      <div className="lg:col-start-1 lg:row-start-1">
        <p className="text-muted-foreground">
          {inProgress ? `Gasto até hoje, ${comparison.throughDay} de ${monthName(period)}` : "Gasto no mês"}
        </p>
        <p className="mb-1.5 mt-0.5 md:mb-2.5 md:mt-1">
          <Money value={spent} size="hero" />
        </p>
        <p className="text-pretty leading-[21px] text-muted-foreground">
          {sentence.lead && <strong className="font-medium text-foreground">{sentence.lead}</strong>}
          {sentence.rest}
        </p>
      </div>

      <div className="mt-4 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:mt-0">
        <CumulativeLineChart
          current={{ label: monthName(period), values: series.current }}
          previous={series.previous && { label: monthName(comparison.previousMonth), values: series.previous }}
          days={lastDay}
          inProgress={inProgress}
          className="lg:h-[284px]"
        />
      </div>

      <Balance overview={overview} spent={spent} due={due} dueState={dueState} lastDay={lastDay} />
    </section>
  );
}

function Balance({
  overview: { period, totals },
  spent,
  due,
  dueState,
  lastDay,
}: Omit<MonthSummaryProps, "previousOverview"> & { spent: number; lastDay: number }) {
  const { income, balance } = totals;
  const inProgress = period.status === "current";
  if (income === null && !inProgress) return null;

  const pending = dueState === "failed" ? <Unavailable /> : <Loading />;
  const free = income !== null && due !== undefined ? income - spent - due : undefined;
  const endOfMonth = `${lastDay}/${String(period.month).padStart(2, "0")}`;

  return (
    <dl className="mt-[18px] lg:col-start-1 lg:row-start-2 lg:mt-[22px]">
      {income !== null && (
        <Line label={<IncomeLink period={period} />}>
          <Money value={income} currency={false} />
        </Line>
      )}
      {inProgress && (
        <Line label={`Ainda vence até ${endOfMonth}`}>
          {due === undefined ? pending : <Money value={due} currency={false} />}
        </Line>
      )}
      {income !== null && (
        <Line strong label={inProgress ? "Livre até o fim do mês" : "Saldo do mês"}>
          {!inProgress ? (
            <Money value={balance ?? 0} currency={false} />
          ) : free === undefined ? (
            pending
          ) : (
            <Money value={free} currency={false} />
          )}
        </Line>
      )}
    </dl>
  );
}

function Line({ label, strong, children }: { label: ReactNode; strong?: boolean; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-t py-[9px] last:pb-0 md:py-2">
      <dt className={cn(strong ? "font-medium" : "text-muted-foreground")}>{label}</dt>
      <dd className={cn(strong ? "font-semibold" : "font-medium")}>{children}</dd>
    </div>
  );
}

function IncomeLink({ period }: { period: MonthValue }) {
  return (
    <Link
      href={`/transactions?type=INCOME&${monthQuery(period)}`}
      className="relative rounded-sm after:absolute after:-inset-x-1 after:-inset-y-3 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      Entrou no mês
    </Link>
  );
}

const Loading = () => (
  <span className="inline-block h-3 w-16 animate-pulse rounded-sm bg-muted">
    <span className="sr-only">Carregando</span>
  </span>
);

const Unavailable = () => <span className="font-normal text-muted-foreground">Indisponível</span>;

export function MonthSummarySkeleton() {
  return (
    <div role="status" className={LAYOUT}>
      <span className="sr-only">Carregando o mês</span>
      <div>
        <div className="h-4 w-44 animate-pulse rounded-sm bg-muted" />
        <div className="mt-3 h-10 w-56 animate-pulse rounded-md bg-muted" />
        <div className="mt-5 h-4 w-full animate-pulse rounded-sm bg-muted" />
        <div className="mt-2 h-4 w-3/4 animate-pulse rounded-sm bg-muted" />
      </div>
      <div className="mt-6 h-44 animate-pulse rounded-md bg-muted md:h-[264px] lg:mt-0 lg:h-[284px]" />
    </div>
  );
}
