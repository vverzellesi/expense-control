import type { ReactNode } from "react";
import { Money, MonthlyBars, type MonthValue } from "@/components/common";
import { cn, formatCurrency } from "@/lib/utils";
import { BillMarker, hasBillMark } from "./BillMarker";
import { previousLabel, totalLabel, type ExploreData } from "./explore-data";

export interface Fact {
  label: string;
  value: ReactNode;
}

interface SpendingHeroProps {
  data: ExploreData;
  size: "hero" | "detail";
  facts: Fact[];
  /** Completa a frase da comparação. */
  note?: ReactNode;
  barsLabel: string;
  onSelectMonth: (period: MonthValue) => void;
}

function ComparisonSentence({ result }: Pick<ExploreData, "result">) {
  const { difference, previous } = result.comparison;
  const label = previousLabel(result.period);
  if (previous === 0) return <>Nenhum gasto em {label} para comparar.</>;
  if (difference === 0) return <><strong className="font-medium text-foreground">Mesmo valor</strong> de {label}.</>;
  return (
    <>
      <strong className="font-medium text-foreground">
        {formatCurrency(Math.abs(difference))} {difference < 0 ? "a menos" : "a mais"}
      </strong>{" "}
      que em {label}.
    </>
  );
}

/** Total, comparação, números de apoio e as doze barras. */
export function SpendingHero({ data, size, facts, note, barsLabel, onSelectMonth }: SpendingHeroProps) {
  const { result, bars, view } = data;
  const allFacts = [...facts];
  if (result.pendingCount > 0) {
    allFacts.unshift(
      { label: "Confirmado", value: <Money value={result.confirmed} currency={false} /> },
      { label: "Provisório · incluído", value: <Money value={result.pending} currency={false} /> },
    );
  }
  if (result.period.status === "current" && result.scheduled !== 0) {
    allFacts.push({ label: "Já lançado para depois de hoje", value: <Money value={result.scheduled} currency={false} /> });
  }

  return (
    <section
      aria-label="Resumo"
      className="flex flex-col border-b pb-6 pt-2 md:pb-9 md:pt-9 xl:grid xl:grid-cols-[336px_minmax(0,1fr)] xl:grid-rows-[auto_1fr] xl:gap-x-14"
    >
      <div>
        <p className="text-muted-foreground">{totalLabel(result.period)}{result.pendingCount > 0 && " · registrado"}</p>
        <p className={cn("mt-0.5 md:mt-1", size === "hero" ? "mb-1.5 md:mb-2.5" : "mb-1.5 md:mb-2")}>
          <Money value={result.comparison.current} size={size} />
        </p>
        <p className="text-pretty leading-[21px] text-muted-foreground">
          <ComparisonSentence result={result} />
          {note && <> {note}</>}
        </p>
      </div>
      <MonthlyBars
        showValues
        months={bars}
        renderMarker={bars.some(hasBillMark) ? (index) => <BillMarker {...bars[index]} /> : undefined}
        selected={view.period}
        onSelect={onSelectMonth}
        label={barsLabel}
        className="mt-4 h-44 pt-3 md:h-64 md:pt-6 xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-0 xl:h-full xl:min-h-[264px]"
      />
      <dl className="mt-[18px] tabular-nums xl:mt-[22px]">
        {allFacts.map(({ label, value }) => (
          <div key={label} className="flex justify-between gap-4 border-t py-[9px] last:pb-0 md:py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
