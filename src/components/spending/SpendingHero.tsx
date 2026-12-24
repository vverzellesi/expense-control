import type { ReactNode } from "react";
import { Money, monthName, MonthlyBars, type MonthValue } from "@/components/common";
import { cn, formatCurrency } from "@/lib/utils";
import { BillNotes } from "./BillNotes";
import { coveredMonths, dataStartMonth, noComparisonReason, periodLabels, type ExploreData } from "./explore-data";

export interface Fact {
  label: string;
  value: ReactNode;
}

/** Os números de apoio que ajudam a decidir. Mais do que isso vira ruído. */
export const MAX_FACTS = 4;

interface SpendingHeroProps {
  data: ExploreData;
  size: "hero" | "detail";
  facts: Fact[];
  /** Completa a frase da comparação. */
  note?: ReactNode;
  barsLabel: string;
  onSelectMonth: (period: MonthValue) => void;
}

/** Nenhuma barra em verde: no recorte de 12 meses ou ano, todas fazem parte dele. */
const NO_MONTH: MonthValue = { month: 0, year: 0 };

function ComparisonSentence({ data }: { data: ExploreData }) {
  const reason = noComparisonReason(data);
  if (reason) return <>{reason}</>;
  const { difference, previous } = data.result.comparison;
  const { comparison } = periodLabels(data);
  if (previous === 0) return <>Nenhum gasto {comparison} para comparar.</>;
  if (difference === 0) return <><strong className="font-medium text-foreground">Mesmo valor</strong> que {comparison}.</>;
  return (
    <>
      <strong className="font-medium text-foreground">
        {formatCurrency(Math.abs(difference))} {difference < 0 ? "a menos" : "a mais"}
      </strong>{" "}
      que {comparison}.
    </>
  );
}

/** O que o total inclui ou deixa de fora, em frases e não em linhas de números. */
function totalNotes({ result, bars, view }: ExploreData): string[] {
  const notes: string[] = [];
  if (result.pendingCount > 0) {
    notes.push(`Inclui ${formatCurrency(result.pending)} em compras provisórias, que o banco ainda vai confirmar.`);
  }
  if (result.period.status === "current" && result.scheduled !== 0) {
    notes.push(`${formatCurrency(result.scheduled)} já lançados para depois de hoje ficam de fora.`);
  }
  const start = dataStartMonth(result);
  const covered = coveredMonths({ result, bars });
  if (view.span !== "month" && start && covered < bars.length) {
    notes.push(
      `Os lançamentos começam em ${monthName(start)} de ${start.year}, então o total cobre ${covered} dos ${bars.length} meses.`
    );
  }
  return notes;
}

/** Total, comparação, números de apoio e as barras por mês. */
export function SpendingHero({ data, size, facts, note, barsLabel, onSelectMonth }: SpendingHeroProps) {
  const { result, bars, view } = data;
  const labels = periodLabels(data);
  const notes = totalNotes(data);

  return (
    <section
      aria-label="Resumo"
      className="flex flex-col border-b pb-6 pt-4 md:pb-9 md:pt-6 xl:grid xl:grid-cols-[336px_minmax(0,1fr)] xl:grid-rows-[auto_1fr] xl:gap-x-14"
    >
      <div>
        <p className="text-muted-foreground">{labels.total}</p>
        <p className={cn("mt-0.5 md:mt-1", size === "hero" ? "mb-1.5 md:mb-2.5" : "mb-1.5 md:mb-2")}>
          <Money value={result.comparison.current} size={size} />
        </p>
        <p className="text-pretty leading-[21px] text-muted-foreground">
          <ComparisonSentence data={data} />
          {note && <> {note}</>}
        </p>
        {notes.length > 0 && (
          <p className="mt-1.5 text-pretty text-[13px] leading-[18px] text-muted-foreground">{notes.join(" ")}</p>
        )}
      </div>
      <div className="mt-4 flex flex-col xl:col-start-2 xl:row-span-2 xl:row-start-1 xl:mt-0">
        <MonthlyBars
          showValues
          months={bars}
          selected={view.span === "month" ? view.period : NO_MONTH}
          onSelect={onSelectMonth}
          label={barsLabel}
          className="h-44 pt-3 md:h-64 md:pt-6 xl:h-auto xl:min-h-[264px] xl:flex-1"
        />
        <BillNotes months={bars} />
      </div>
      <dl className="mt-[18px] tabular-nums xl:mt-[22px]">
        {facts.slice(0, MAX_FACTS).map(({ label, value }) => (
          <div key={label} className="flex justify-between gap-4 border-t py-[9px] last:pb-0 md:py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
