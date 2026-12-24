import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { CumulativeLineChart, Money, monthName } from "@/components/common";
import type { CalendarOverview } from "@/lib/spending-views/month";
import { cn, formatCurrency } from "@/lib/utils";
import { chartSeries, companySplit, lastDayOf, monthQuery, monthSentence } from "./view";

const LAYOUT =
  "flex flex-col border-b pb-5 pt-2 lg:grid lg:grid-cols-[336px_minmax(0,1fr)] lg:gap-x-14 lg:pb-7 lg:pt-3";

const linkStyle =
  "rounded-sm hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Nota curta do resumo. No celular o toque cobre 44 px sem afastar as linhas. */
const NOTE = "-my-1.5 block py-3 text-sm md:my-0 md:py-1";

export function MonthSummary({ overview }: { overview: CalendarOverview }) {
  const { period, totals, comparison, details } = overview;
  const inProgress = period.status === "current";
  const sentence = monthSentence(overview);
  const series = chartSeries(overview);
  const split = companySplit(overview);
  const pending = details.expenses.some((item) => item.pending) && totals.expensePending !== 0;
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
        {split && (
          <p className="mt-2 text-sm tabular-nums text-muted-foreground">
            Pessoal <Money value={split.personal} className="text-foreground" /> · Empresa{" "}
            <Money value={split.company} className="text-foreground" />
          </p>
        )}
        {pending && (
          <a href="#gastos-provisorios" className={cn(linkStyle, NOTE, "text-muted-foreground")}>
            Inclui {formatCurrency(totals.expensePending)} ainda não confirmados pelo banco.
          </a>
        )}
        {overview.cycleUncertain?.current && overview.billEvidence && (
          <a
            href="#ajustes-fatura"
            className={cn(
              linkStyle,
              NOTE,
              overview.billEvidence.hasUndetailedBills ? "text-warning" : "text-muted-foreground"
            )}
          >
            Ajuste de fatura: {overview.billEvidence.undetailedTotal > 0
              ? formatCurrency(overview.billEvidence.undetailedTotal) + " sem detalhe incluídos no gasto."
              : "pagamento já coberto pelas compras."}
          </a>
        )}
        {overview.cycleUncertain?.previous && (
          <p className="mt-1 text-xs text-muted-foreground">
            A comparação inclui ajuste de fatura com ciclo incerto em {previous}.
          </p>
        )}
        {totals.income !== null && totals.balance !== null && (
          <div className="mt-3 grid grid-cols-2 gap-x-6 border-t tabular-nums">
            <Stat label="Receitas do período" value={totals.income} href="#receitas-periodo" />
            <Stat
              label={totals.balance < 0 ? (inProgress ? "Faltou até hoje" : "Faltou no mês") : inProgress ? "Sobra até hoje" : "Sobra do mês"}
              value={Math.abs(totals.balance)}
              href="#resultado-periodo"
              strong
            />
          </div>
        )}
        <Link
          href={`/caixa?${monthQuery(period)}`}
          className={cn(
            linkStyle,
            // No celular a aba Fluxo de caixa, logo acima, leva ao mesmo lugar.
            "mt-2 hidden min-h-11 items-center gap-2 text-sm font-medium text-primary md:inline-flex"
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
          className="h-36 lg:h-[284px]"
        />
      </div>
    </section>
  );
}

function Stat({
  label,
  value,
  href,
  strong,
}: {
  label: string;
  value: number;
  href: string;
  strong?: boolean;
}) {
  return (
    <a href={href} className={cn(linkStyle, "block min-h-11 py-2")}>
      <span className="block text-sm text-muted-foreground">{label}</span>
      <Money value={value} className={cn(strong && "font-semibold")} />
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
