"use client";

import { Money, monthName, MonthlyBars, type MonthValue } from "@/components/common";
import { cn } from "@/lib/utils";
import type { HistorySummary as Summary } from "./ledger";

/** Acima disto as barras ficam finas demais. A lista abaixo continua com tudo. */
export const MAX_HISTORY_BARS = 24;

interface HistorySummaryProps {
  summary: Summary;
  term: string;
  /** Entradas no lugar das saídas, quando a busca só tem entradas ou o filtro pede. */
  showIncome: boolean;
  canViewIncomes: boolean;
  selected: MonthValue;
  onSelectMonth: (month: MonthValue) => void;
  className?: string;
}

const plural = (count: number, one: string, many: string) => count + " " + (count === 1 ? one : many);

/** Total da busca em todo o histórico, quantidade, média por mês e uma barra por mês. */
export function HistorySummary({
  summary,
  term,
  showIncome,
  canViewIncomes,
  selected,
  onSelectMonth,
  className,
}: HistorySummaryProps) {
  const { months, count, averagePerMonth, monthsWithExpense } = summary;
  const first = months[0];
  const bars = months.slice(-MAX_HISTORY_BARS);
  const income = canViewIncomes && summary.income > 0 && !showIncome;

  return (
    <section aria-label="Resultado da busca" className={cn("border-b pb-5 md:pb-7", className)}>
      <p className="text-muted-foreground">
        {showIncome ? "Entradas com" : "Gasto com"} “{term}” em todo o histórico, até hoje
      </p>
      <p className="mb-1.5 mt-0.5 md:mb-2">
        <Money value={showIncome ? summary.income : summary.expense} size="detail" />
      </p>
      <p className="text-pretty leading-[21px] text-muted-foreground">
        <strong className="font-medium text-foreground">{plural(count, "lançamento", "lançamentos")}</strong>
        {!showIncome && averagePerMonth !== null && (
          <>
            {" · média de "}
            <Money value={averagePerMonth} className="font-medium text-foreground" />
            {" por mês com gasto, em " + plural(monthsWithExpense, "mês", "meses")}
          </>
        )}
        {income && (
          <>
            {" · entradas de "}
            <Money value={summary.income} className="font-medium text-foreground" />
          </>
        )}
        {first && " · desde " + monthName(first) + " de " + first.year}
      </p>
      {bars.length > 1 && !showIncome && (
        <>
          <MonthlyBars
            showValues
            months={bars}
            selected={selected}
            onSelect={onSelectMonth}
            label={"Gasto por mês com “" + term + "”"}
            className="mt-4 h-40 pt-3 md:h-48 md:pt-6"
          />
          {months.length > bars.length && (
            <p className="mt-2 text-[13px] text-muted-foreground">
              As barras mostram os últimos {MAX_HISTORY_BARS} meses. A lista abaixo tem todo o histórico.
            </p>
          )}
        </>
      )}
    </section>
  );
}
