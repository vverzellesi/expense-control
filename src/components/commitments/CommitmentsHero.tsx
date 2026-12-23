import type { ReactNode } from "react";
import { ComparisonBar, compareMonths, Money, MonthlyBars, monthName, shiftMonth, type MonthValue } from "@/components/common";
import type { CommitmentsResponse } from "@/lib/commitments/types";
import { cn } from "@/lib/utils";
import {
  chartMonths,
  findDrop,
  formatAmount,
  incomeShare,
  lastDayOf,
  monthInText,
  monthTotals,
  parseMonth,
  sumAmounts,
  toMonthKey,
} from "./month-view";

interface CommitmentsHeroProps {
  data: CommitmentsResponse;
  month: MonthValue;
  onMonthChange: (month: MonthValue) => void;
}

/** Número principal, frase e barras. */
export function CommitmentsHero({ data, month, onMonthChange }: CommitmentsHeroProps) {
  const key = toMonthKey(month);
  const isCurrent = key === data.currentMonth;
  const totals = monthTotals(data, key);
  const name = monthName(month);
  const review = isCurrent && data.forecast?.reviews.length ? data.forecast : null;
  const share = incomeShare(data, totals.total);
  const current = parseMonth(data.currentMonth);
  const difference = sumAmounts([totals.total, -monthTotals(data, data.currentMonth).total]);

  return (
    <section
      aria-label={`Resumo de ${name}`}
      className="flex flex-col pt-2 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] md:gap-x-10 md:pt-3 xl:grid-cols-[336px_minmax(0,1fr)] xl:gap-x-14"
    >
      <div className="min-w-0">
        <p className="text-muted-foreground">
          {isCurrent ? `Previsto até ${lastDayOf(month)} de ${name}` : `Já comprometido em ${name}`}
        </p>
        <p className="mb-1.5 mt-0.5 md:mb-2.5 md:mt-1">
          <Money value={isCurrent ? sumAmounts([totals.total, -totals.charged]) : totals.total} size="hero" />
        </p>
        {review && (
          <p className="mb-2 text-sm text-warning">
            Com {review.reviews.length === 1 ? "o item" : "os itens"} em revisão, a previsão chega a <Money value={review.maximum} />.
          </p>
        )}
        <p className="text-pretty leading-[21px] text-muted-foreground">
          {share !== null && totals.total > 0 && (
            <>
              <strong className="font-medium text-foreground">{share}% da renda média</strong> vai para compromissos em{" "}
              {name}.{" "}
            </>
          )}
          {dropText(data, key)}
        </p>
      </div>

      <MonthlyBars
        months={chartMonths(data)}
        selected={month}
        onSelect={onMonthChange}
        showValues
        label="Valor já comprometido por mês"
        className="mt-4 h-[200px] md:col-start-2 md:row-span-2 md:row-start-1 md:mt-0 md:h-[276px]"
      />

      <div className="mt-[18px] md:mt-5">
        {isCurrent && (
          <div
            role="img"
            aria-label={`${totals.total > 0 ? Math.round((totals.charged / totals.total) * 100) : 0}% registrado`}
          >
            <ComparisonBar value={totals.charged} max={totals.total} className="mb-3.5" />
          </div>
        )}
        <dl>
          {isCurrent ? (
            <Fact label="Registrado" value={<Money value={totals.charged} currency={false} />} />
          ) : (
            <Fact
              label={`Diferença para ${monthName(current)}`}
              value={<Money value={difference} currency={false} sign="always" />}
            />
          )}
          <Fact strong label={`Total de ${name}`} value={<Money value={totals.total} currency={false} />} />
        </dl>
      </div>
    </section>
  );
}

function Fact({ label, value, strong }: { label: string; value: ReactNode; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4 border-t py-2 last:pb-0">
      <dt className={cn(strong ? "font-medium" : "text-muted-foreground")}>{label}</dt>
      <dd className={strong ? "font-semibold" : "font-medium"}>{value}</dd>
    </div>
  );
}

/** Regra fixa: primeiro mês em que o fim de parcelas faz o total cair. */
export function dropText(data: CommitmentsResponse, after = data.currentMonth): string {
  const drop = findDrop(data, after);
  if (!drop) {
    return data.installments.every(({ endMonth }) => endMonth < after)
      ? "Sem parcelas em aberto, o valor vem só das fixas e assinaturas."
      : "O fim das parcelas atuais ainda não faz o total cair.";
  }
  const isNext = compareMonths(parseMonth(drop.month), shiftMonth(parseMonth(after), 1)) === 0;
  const when = isNext ? "já em" : "a partir de";
  const what =
    drop.purchases.length === 1 ? `o fim de ${drop.purchases[0].description}` : `o fim de ${drop.purchases.length} parcelamentos`;
  return `O valor cai R$\u00a0${formatAmount(drop.amount)} ${when} ${monthInText(drop.month, data.currentMonth)}, com ${what}.`;
}
