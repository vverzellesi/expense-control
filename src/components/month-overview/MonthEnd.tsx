"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Money } from "@/components/common";
import { Button } from "@/components/ui/button";
import { useApi, type ApiCache, type ApiState } from "@/hooks/useApi";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { merchantLabel } from "@/lib/merchant-display";
import type { CalendarOverview } from "@/lib/spending-views/month";
import { formatCurrency } from "@/lib/utils";
import {
  dayMonth,
  dueNotice,
  dueThisMonth,
  isBillStillDue,
  lastDayOf,
  monthEndEstimate,
  monthQuery,
  nextStatementUrl,
  statementLine,
  statementsUrl,
  todayIso,
  type StatementReply,
  type Today,
} from "./view";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Um fato que leva ao detalhe. Lado a lado no computador, empilhado no celular. */
function Fact({ label, value, children, href }: {
  label: string;
  value?: number;
  children: ReactNode;
  href: string;
}) {
  return (
    <Link
      href={href}
      className="group block min-h-11 min-w-0 border-t py-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background lg:py-3"
    >
      <span className="flex items-baseline gap-x-2">
        <span className="min-w-0 flex-1 text-sm text-muted-foreground group-hover:text-foreground">{label}</span>
        {value !== undefined && <Money value={value} className="font-semibold lg:hidden" />}
        <ChevronRight
          className="h-4 w-4 shrink-0 self-center text-muted-foreground group-hover:text-primary"
          aria-hidden="true"
        />
      </span>
      {value !== undefined && <Money value={value} className="mt-0.5 hidden text-xl font-semibold lg:block" />}
      <span className="mt-1 block text-pretty text-[13px] leading-5 text-muted-foreground">{children}</span>
    </Link>
  );
}

function FactLoading({ label }: { label: string }) {
  return (
    <div role="status" className="min-w-0 border-t pb-4 pt-3">
      <span className="sr-only">Carregando {label.toLowerCase()}</span>
      <span aria-hidden="true" className="block text-sm text-muted-foreground">{label}</span>
      <span className="mt-2 block h-5 w-28 animate-pulse rounded-sm bg-muted" />
      <span className="mt-2 block h-3 w-3/4 animate-pulse rounded-sm bg-muted" />
    </div>
  );
}

function FactError({ label, onRetry }: { label: string; onRetry: () => void }) {
  return (
    <div role="alert" className="min-w-0 border-t pb-2 pt-3">
      <h3 className="text-sm text-muted-foreground">{label}</h3>
      <p className="mt-1 text-[13px] text-muted-foreground">Não foi possível carregar.</p>
      <Button type="button" variant="outline" size="sm" className="mt-2 min-h-11 md:min-h-8" onClick={onRetry}>
        Tentar de novo
      </Button>
    </div>
  );
}

/** Fatura do cartão em uso. Passado o vencimento ou paga, vale a do mês seguinte. */
function BillFact({ today, cache }: { today: Today; cache: ApiCache }) {
  const label = "Fatura do cartão";
  const first = useApi<StatementReply>(statementsUrl(today), cache);
  const nextUrl = nextStatementUrl(first.data, today);
  const next = useApi<StatementReply>(nextUrl, cache);
  if (first.failed) return <FactError label={label} onRetry={first.retry} />;
  if (next.failed) return <FactError label={label} onRetry={next.retry} />;
  if (!first.data || (nextUrl && !next.data)) return <FactLoading label={label} />;
  const reply = first.data && isBillStillDue(first.data, today) ? first.data : next.data ?? first.data;
  const { statement, origin } = reply;
  if (!statement || !origin) {
    return (
      <Fact label={label} href="/bills">
        {reply.reason === "no_cards" ? "Nenhum cartão cadastrado." : "Nenhuma fatura em aberto identificada."}
      </Fact>
    );
  }
  const [year, month] = statement.dueDate.split("-").map(Number);
  return (
    <Fact
      label={`Fatura ${origin}`}
      value={statement.totalCents / 100}
      href={`/bills?${monthQuery({ month, year })}&origin=${encodeURIComponent(origin)}`}
    >
      {statementLine(statement)}.
    </Fact>
  );
}

export function MonthEnd({ overview, commitments, today, cache, showBill }: {
  overview: CalendarOverview;
  commitments: ApiState<CommitmentsResponse>;
  today: Today;
  cache: ApiCache;
  showBill: boolean;
}) {
  const end = `${lastDayOf(today)}/${String(today.month).padStart(2, "0")}`;
  const dueLabel = "Ainda vence no mês";
  const estimateLabel = `Mínimo até ${end}`;
  const due = commitments.data && dueThisMonth(commitments.data, today);
  const estimate = due && monthEndEstimate(overview, due);
  const upcoming = due?.items.filter(({ date }) => date >= todayIso(today)) ?? [];
  const [nextDue] = upcoming;
  const notice = nextDue ? dueNotice(nextDue.date, today) : null;
  const others = upcoming.length - (nextDue ? 1 : 0);
  // Laranja só para o que passou da data e não apareceu. O que vai vencer é cobrado sozinho.
  const late = due?.items.filter(({ status }) => status === "missing").length ?? 0;
  const hasFuture = overview.details.futureExpenses.length > 0 || !!overview.details.futureIncomes?.length;

  return (
    <section aria-labelledby="ate-o-fim-do-mes" className="border-b pb-1.5 pt-3.5 lg:pb-5 lg:pt-6">
      <h2 id="ate-o-fim-do-mes" className="section-title mb-2">Até o fim do mês</h2>
      <div className="grid lg:grid-cols-3 lg:gap-x-10">
        {showBill && <BillFact today={today} cache={cache} />}
        {commitments.failed ? (
          <FactError label={dueLabel} onRetry={commitments.retry} />
        ) : !due ? (
          <FactLoading label={dueLabel} />
        ) : (
          <Fact label={dueLabel} value={due.total} href="/compromissos">
            {due.items.length === 0 && `Nenhum compromisso previsto até ${end}.`}
            {nextDue && (
              <>
                {others > 0 && "Próximo: "}
                {merchantLabel(nextDue.title)}, {dayMonth(nextDue.date)}
                {notice && `, ${notice}`}.
              </>
            )}
            {others > 0 && ` Mais ${plural(others, "compromisso", "compromissos")} até ${end}.`}
            {late > 0 && (
              <>
                {" "}
                <span className="font-medium text-warning">
                  {late === 1 ? "1 compromisso passou" : `${late} compromissos passaram`} da data sem lançamento.
                </span>
              </>
            )}
          </Fact>
        )}
        {commitments.failed ? null : !estimate ? (
          <FactLoading label={estimateLabel} />
        ) : (
          <Fact
            label={estimateLabel}
            value={estimate.total}
            href={hasFuture ? "#lancamentos-futuros" : "#conferencia"}
          >
            {formatCurrency(estimate.toDate)} até hoje + {formatCurrency(estimate.scheduled)} já lançados +{" "}
            {formatCurrency(estimate.commitments)} de compromissos. Compras novas não entram.
          </Fact>
        )}
      </div>
    </section>
  );
}
