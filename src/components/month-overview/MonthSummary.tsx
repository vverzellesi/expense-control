import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CumulativeLineChart, Money, monthName } from "@/components/common";
import type { CalendarOverview } from "@/lib/spending-views/month";
import { cn, formatCurrency } from "@/lib/utils";
import { chartSeries, lastDayOf, monthQuery, monthSentence } from "./view";

const LAYOUT =
  "flex flex-col border-b pb-6 pt-2 lg:grid lg:grid-cols-[336px_minmax(0,1fr)] lg:gap-x-14 lg:pb-9 lg:pt-3";

const linkStyle =
  "rounded-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function MonthSummary({ overview }: { overview: CalendarOverview }) {
  const { period, totals, comparison, details } = overview;
  const inProgress = period.status === "current";
  const sentence = monthSentence(overview);
  const series = chartSeries(overview);
  const previous = monthName(comparison.previousMonth);
  const through = comparison.previousThroughDay;
  const label = inProgress ? "Gasto registrado até hoje" : "Gasto registrado no mês";

  return (
    <section aria-label="Resumo do mês" className={LAYOUT}>
      <div className="min-w-0">
        <a href="#gastos-periodo" className={cn("inline-block", linkStyle)}>
          <span className="block text-muted-foreground">{label}</span>
          <Money
            className="mb-1.5 mt-0.5 block md:mb-2.5 md:mt-1"
            value={totals.expense}
            size={Math.abs(totals.expense) >= 1_000_000 ? "detail" : "hero"}
          />
        </a>
        <p className="text-pretty leading-[21px] text-muted-foreground">
          {sentence.lead && <strong className="font-medium text-foreground">{sentence.lead}</strong>}
          {sentence.rest}
        </p>
        {overview.cycleUncertain?.current && overview.billEvidence && (
          <a
            href="#ajustes-fatura"
            className={cn(
              linkStyle,
              "mt-2 block py-1 text-sm font-medium",
              overview.billEvidence.hasUndetailedBills ? "text-warning" : "text-muted-foreground"
            )}
          >
            Ajuste de fatura · {overview.billEvidence.undetailedTotal > 0
              ? formatCurrency(overview.billEvidence.undetailedTotal) + " sem detalhe incluídos no gasto"
              : "pagamento já coberto pelas compras"}
            <span className="block text-xs font-normal">Conferir cálculo →</span>
          </a>
        )}
        {overview.cycleUncertain?.previous && (
          <p className="mt-1 text-xs text-muted-foreground">
            A comparação inclui ajuste de fatura com ciclo incerto em {previous}.
          </p>
        )}
        <div className="mt-4 tabular-nums">
          {details.expenses.some((item) => item.pending) && (
            <>
              <Line label="Confirmado" value={totals.expenseConfirmed} href="#gastos-confirmados" />
              <Line label="Provisório · incluído" value={totals.expensePending} href="#gastos-provisorios" />
            </>
          )}
          {totals.income !== null && totals.balance !== null && (
            <>
              <Line label="Receitas do período" value={totals.income} href="#receitas-periodo" />
              <Line label="Receitas menos gastos" value={totals.balance} href="#resultado-periodo" strong />
            </>
          )}
        </div>
        <Link
          href={`/caixa?${monthQuery(period)}`}
          className={cn(
            linkStyle,
            "mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary"
          )}
        >
          Ver o que passou pelas contas <ArrowRight className="size-4" aria-hidden />
        </Link>
      </div>

      <div className="mt-4 w-full min-w-0 self-center lg:mt-0">
        <CumulativeLineChart
          current={{ label: monthName(period), values: series.current }}
          previous={series.previous && { label: previous, values: series.previous }}
          days={lastDayOf(period)}
          inProgress={inProgress}
          summary={
            `Gasto acumulado até o dia ${comparison.throughDay} de ${monthName(period)} de ${formatCurrency(totals.expense)}.` +
            (series.previous
              ? ` Até o dia ${through} de ${previous}, ${formatCurrency(comparison.expense.previous)}.`
              : "")
          }
          className="lg:h-[284px]"
        />
      </div>
    </section>
  );
}

function Line({ label, value, href, strong }: { label: string; value: number; href: string; strong?: boolean }) {
  return (
    <a
      href={href}
      className={cn(
        linkStyle,
        "flex min-h-11 flex-wrap items-center justify-between gap-x-3 border-t py-2",
        strong && "font-semibold"
      )}
    >
      <span className={cn(!strong && "text-muted-foreground")}>{label}</span>
      <Money value={value} />
    </a>
  );
}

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
