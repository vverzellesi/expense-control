import { cn, formatCurrency } from "@/lib/utils";
import { MONTH_LABELS } from "@/lib/constants";
import { compareMonths, monthName, type MonthValue } from "./month";

export interface MonthlyBarsProps {
  /** Em ordem cronológica. Pensado para doze meses, mas aceita menos. */
  months: readonly (MonthValue & { value: number })[];
  /** Mês em verde. Os outros ficam em cinza. */
  selected: MonthValue;
  /** Torna cada barra um botão. */
  onSelect?: (month: MonthValue) => void;
  /** O que as barras medem, para leitores de tela. */
  label?: string;
  /**
   * Barras finas com o valor sobre cada uma. Até oito meses, o valor aparece também em telas
   * estreitas, sem repetir rótulos iguais seguidos. Acima disso, elas mostram só a inicial do mês.
   */
  showValues?: boolean;
  renderMarker?: (index: number) => React.ReactNode;
  className?: string;
}

/** "8,5 mil", para caber sobre a barra. */
export function compactValue(value: number): string {
  const [scaled, unit] =
    Math.abs(value) >= 999_500 ? [value / 1_000_000, " mi"] : Math.abs(value) >= 1000 ? [value / 1000, " mil"] : [value, ""];
  const digits = unit && Math.abs(scaled) < 9.95 ? 1 : 0;
  const text = scaled.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  return text.replace("-", "−") + unit;
}

/** Acima disto, os valores não cabem lado a lado em telas estreitas. */
const MAX_MONTHS_WITH_NARROW_VALUES = 8;

/** Uma barra por mês, com o valor ao passar o mouse, focar ou tocar. */
export function MonthlyBars({
  months,
  selected,
  onSelect,
  label = "Gasto por mês",
  showValues = false,
  renderMarker,
  className,
}: MonthlyBarsProps) {
  const max = Math.max(0, ...months.map((month) => month.value));
  const fitsNarrow = months.length <= MAX_MONTHS_WITH_NARROW_VALUES;

  return (
    <ul
      aria-label={label}
      className={cn("flex h-40 items-stretch pt-7", !showValues && "gap-1.5 md:gap-3", className)}
    >
      {months.map(({ month, year, value }, index) => {
        const isSelected = compareMonths({ month, year }, selected) === 0;
        const description = `${monthName({ month })} de ${year}: ${formatCurrency(value)}`;
        const height = max > 0 ? Math.max(0, (value / max) * 100) : 0;
        const shortValue = compactValue(value);
        const repeatsPrevious = !isSelected && index > 0 && compactValue(months[index - 1].value) === shortValue;
        const content = (
          <>
            <span
              className={cn(
                "relative mx-auto flex w-full flex-1 items-end",
                showValues ? "justify-center border-b" : "max-w-10"
              )}
            >
              <span
                className={cn(
                  "block min-h-px w-full transition-colors",
                  showValues ? "max-w-3 rounded-[2px] lg:max-w-[22px]" : "rounded-t-[2px]",
                  isSelected
                    ? "bg-chart-current"
                    : "bg-chart-compare group-hover:bg-foreground/70 group-focus-visible:bg-foreground/70"
                )}
                style={{ height: `${height}%` }}
              />
              {showValues && value !== 0 && (
                <span
                  className={cn(
                    "pointer-events-none absolute left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap text-xs leading-none tabular-nums",
                    (!fitsNarrow || repeatsPrevious) && "max-lg:hidden",
                    isSelected ? "font-medium text-foreground" : "text-muted-foreground"
                  )}
                  style={{ bottom: `${height}%` }}
                >
                  {shortValue}
                </span>
              )}
              <span
                className={cn(
                  "pointer-events-none absolute z-10 mb-1.5 whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-xs text-popover-foreground opacity-0 shadow-float group-hover:opacity-100 group-focus-visible:opacity-100",
                  index < months.length / 3
                    ? "left-0"
                    : index >= (months.length * 2) / 3
                      ? "right-0"
                      : "left-1/2 -translate-x-1/2"
                )}
                style={{ bottom: `${height}%` }}
              >
                {formatCurrency(value)}
              </span>
            </span>
            <span
              className={cn(
                "mt-2 block text-center text-xs",
                isSelected ? "font-medium text-foreground" : "text-muted-foreground"
              )}
            >
              {showValues && !fitsNarrow ? (
                <>
                  <span className="lg:hidden">{MONTH_LABELS[month - 1][0]}</span>
                  <span className="hidden lg:inline">{MONTH_LABELS[month - 1].toLowerCase()}</span>
                </>
              ) : (
                MONTH_LABELS[month - 1].toLowerCase()
              )}
            </span>
          </>
        );
        const itemClass = "group flex h-full w-full flex-col";

        return (
          <li key={`${year}-${month}`} className={cn("min-w-0 flex-1", renderMarker && "relative pb-11 md:pb-7")}>
            {onSelect ? (
              <button
                type="button"
                aria-label={description}
                aria-pressed={isSelected}
                onClick={() => onSelect({ month, year })}
                className={cn(
                  itemClass,
                  "rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                )}
              >
                {content}
              </button>
            ) : (
              <div className={itemClass}>
                <span className="sr-only">{description}</span>
                <span className="contents" aria-hidden="true">{content}</span>
              </div>
            )}
            {renderMarker?.(index)}
          </li>
        );
      })}
    </ul>
  );
}
