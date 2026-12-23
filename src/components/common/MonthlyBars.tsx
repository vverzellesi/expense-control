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
   * Barras finas com o valor abreviado em cima. No celular, o valor é arredondado e
   * meses seguidos com o mesmo rótulo mostram só o primeiro. Use com até oito meses.
   */
  showValues?: boolean;
  className?: string;
}

/** 640, "3,9 mil" ou "124 mil". Compacto: "14 mil" a partir de dez mil. */
function shortAmount(value: number, compact = false): string {
  if (value < 1000) return String(Math.round(value));
  const digits = value < (compact ? 9_950 : 99_950) ? 1 : 0;
  return `${(value / 1000).toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} mil`;
}

/** Uma barra por mês, com o valor ao passar o mouse, focar ou tocar. */
export function MonthlyBars({
  months,
  selected,
  onSelect,
  label = "Gasto por mês",
  showValues = false,
  className,
}: MonthlyBarsProps) {
  const max = Math.max(0, ...months.map((month) => month.value));

  return (
    <ul
      aria-label={label}
      className={cn("flex h-40 items-stretch pt-7", !showValues && "gap-1.5 md:gap-3", className)}
    >
      {months.map(({ month, year, value }, index) => {
        const isSelected = compareMonths({ month, year }, selected) === 0;
        const description = `${monthName({ month })} de ${year}: ${formatCurrency(value)}`;
        const height = max > 0 ? Math.max(0, (value / max) * 100) : 0;
        const compactLabel = shortAmount(value, true);
        const repeatsLabel =
          !isSelected && index > 0 && shortAmount(months[index - 1].value, true) === compactLabel;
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
                  "block min-h-px w-full rounded-t-[2px] transition-colors",
                  showValues && "max-w-3 md:max-w-[22px]",
                  isSelected
                    ? "bg-chart-current"
                    : "bg-chart-compare group-hover:bg-foreground/70 group-focus-visible:bg-foreground/70"
                )}
                style={{ height: `${height}%` }}
              />
              {showValues && (
                <span
                  className={cn(
                    "pointer-events-none absolute left-1/2 mb-2 -translate-x-1/2 whitespace-nowrap text-xs leading-4",
                    isSelected ? "font-medium text-foreground" : "text-muted-foreground"
                  )}
                  style={{ bottom: `${height}%` }}
                >
                  <span className="max-md:hidden">{shortAmount(value)}</span>
                  {!repeatsLabel && <span className="md:hidden">{compactLabel}</span>}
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
              {MONTH_LABELS[month - 1].toLowerCase()}
            </span>
          </>
        );
        const itemClass = "group flex h-full w-full flex-col";

        return (
          <li key={`${year}-${month}`} className="min-w-0 flex-1">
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
          </li>
        );
      })}
    </ul>
  );
}
