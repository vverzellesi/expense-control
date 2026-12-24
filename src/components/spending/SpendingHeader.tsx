import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { compareMonths, PeriodPicker, shiftMonth, type MonthValue } from "@/components/common";
import { rangeName } from "./explore-data";
import type { Span } from "./view";

interface SpendingHeaderProps {
  title: string;
  /** Do nível mais alto ao que fica logo acima do título. */
  trail?: { label: string; href: string }[];
  period: MonthValue;
  /** Mês, os 12 meses que terminam no mês ou o ano do mês. */
  span?: Span;
  onPeriodChange: (period: MonthValue) => void;
  max?: MonthValue;
}

const navButton =
  "flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35 md:h-8 md:w-8";

const earliest = (a: MonthValue, b?: MonthValue) => (b && compareMonths(a, b) > 0 ? b : a);

/** Setas que andam de 12 em 12 meses ou de ano em ano, sem passar de hoje. */
function SpanStepper({ period, span, onPeriodChange, max }: Required<Pick<SpendingHeaderProps, "period" | "onPeriodChange">> & { span: Exclude<Span, "month">; max?: MonthValue }) {
  const yearly = span === "year";
  const previous = yearly ? { month: period.month, year: period.year - 1 } : shiftMonth(period, -12);
  const next = earliest(yearly ? { month: period.month, year: period.year + 1 } : shiftMonth(period, 12), max);
  const atEnd = yearly ? !!max && period.year >= max.year : !!max && compareMonths(period, max) >= 0;
  const label = yearly ? String(period.year) : rangeName(shiftMonth(period, -11), period);

  return (
    <div className="-mr-1.5 flex shrink-0 items-center md:-mr-2 md:gap-1">
      <button
        type="button"
        aria-label={yearly ? "Ano anterior" : "12 meses anteriores"}
        onClick={() => onPeriodChange(previous)}
        className={navButton}
      >
        <ChevronLeft className="h-[18px] w-[18px]" />
      </button>
      <p className="whitespace-nowrap px-1 text-sm font-medium max-md:sr-only" aria-live="polite">
        {label}
      </p>
      <button
        type="button"
        aria-label={yearly ? "Próximo ano" : "12 meses seguintes"}
        disabled={atEnd}
        onClick={() => onPeriodChange(next)}
        className={navButton}
      >
        <ChevronRight className="h-[18px] w-[18px]" />
      </button>
    </div>
  );
}

/** Trilha e período. No celular, a trilha vira um botão de voltar e o topo fica preso. */
export function SpendingHeader({ title, trail = [], period, span = "month", onPeriodChange, max }: SpendingHeaderProps) {
  const parent = trail[trail.length - 1];

  return (
    <header className="sticky top-0 z-20 -mx-5 -mt-4 flex h-14 items-center justify-between gap-4 bg-background px-5 md:static md:mx-0 md:mt-0 md:h-8 md:px-0">
      <div className="flex min-w-0 items-center gap-2">
        {parent && (
          <Link
            href={parent.href}
            aria-label={`Voltar para ${parent.label}`}
            className="-ml-3 -mr-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:hidden"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
        )}
        {parent && (
          <nav aria-label="Trilha" className="hidden min-w-0 shrink-0 md:block">
            <ol className="flex items-center gap-2 text-lg leading-6 tracking-[-0.015em] text-muted-foreground">
              {trail.map(({ label, href }) => (
                <li key={href} className="flex items-center gap-2">
                  <Link
                    href={href}
                    title={label}
                    className="max-w-56 truncate rounded-sm hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {label}
                  </Link>
                  <span aria-hidden="true">/</span>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <h1 className="page-title truncate" title={title}>
          {title}
        </h1>
      </div>
      {span === "month" ? (
        <PeriodPicker
          value={period}
          onChange={onPeriodChange}
          max={max}
          className="-mr-1.5 ml-0 shrink-0 [&_.page-title]:text-sm [&_.page-title]:font-medium [&_.page-title]:tracking-normal max-md:[&>button]:hidden md:-mr-2 md:ml-0"
        />
      ) : (
        <SpanStepper period={period} span={span} onPeriodChange={onPeriodChange} max={max} />
      )}
    </header>
  );
}
