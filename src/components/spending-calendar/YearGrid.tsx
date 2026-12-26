import { Money, monthName, type MonthValue } from "@/components/common";
import { titleMonth } from "@/components/spending/explore-data";
import type { DailyDay } from "@/lib/spending-views/daily";
import { cn, formatCurrency } from "@/lib/utils";
import { LEVEL_CLASS } from "./levels";

interface YearGridProps {
  days: DailyDay[];
  onSelectMonth: (month: MonthValue) => void;
}

function monthsOf(days: DailyDay[]) {
  const months = new Map<string, DailyDay[]>();
  for (const day of days) {
    const key = day.date.slice(0, 7);
    months.set(key, [...(months.get(key) ?? []), day]);
  }
  return Array.from(months, ([key, list]) => ({
    key,
    month: { month: Number(key.slice(5)), year: Number(key.slice(0, 4)) },
    days: list,
    // O que está depois de hoje fica fora, como no total da tela.
    total: list.reduce((cents, { status, total }) => cents + (status === "future" ? 0 : Math.round(total * 100)), 0) / 100,
  }));
}

/** Os meses do recorte em miniatura. Os dias só mostram a cor, e o mês inteiro abre o calendário dele. */
export function YearGrid({ days, onSelectMonth }: YearGridProps) {
  return (
    <ul className="grid grid-cols-2 gap-x-5 gap-y-6 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-8">
      {monthsOf(days).map(({ key, month, days: list, total }) => (
        <li key={key} className="min-w-0">
          <button
            type="button"
            aria-label={`Abrir ${monthName(month)} de ${month.year}: ${formatCurrency(total)}`}
            onClick={() => onSelectMonth(month)}
            className="group block w-full rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background"
          >
            <span className="mb-2 flex flex-col justify-between md:flex-row md:items-baseline md:gap-x-2 text-[13px] leading-[18px]">
              <span className="font-medium group-hover:underline">
                {titleMonth(month)} <span className="font-normal text-muted-foreground">{month.year}</span>
              </span>
              <Money value={total} currency={false} className="text-muted-foreground" />
            </span>
            <span className="grid grid-cols-7 gap-[3px]" aria-hidden="true">
              {list.map((day, index) => (
                <span
                  key={day.date}
                  style={index === 0 ? { gridColumnStart: day.weekday + 1 } : undefined}
                  className={cn(
                    "aspect-square rounded-[3px]",
                    day.status === "future" || day.status === "outside" ? "border border-dashed" : LEVEL_CLASS[day.level]
                  )}
                />
              ))}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
