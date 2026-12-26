import { useRef, type KeyboardEvent } from "react";
import { compactValue } from "@/components/common/MonthlyBars";
import { dayAndMonth } from "@/components/spending/explore-data";
import type { DailyDay } from "@/lib/spending-views/daily";
import { cn } from "@/lib/utils";
import { dayText, LEVEL_CLASS, WEEKDAYS } from "./levels";

interface MonthGridProps {
  days: DailyDay[];
  selected: string | null;
  onSelect: (date: string) => void;
  label: string;
}

const STEPS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
const canOpen = ({ status, count, total }: DailyDay) =>
  status === "past" || status === "today" || (status === "future" && (count > 0 || total !== 0));

/** Um mês com o gasto escrito em cada dia. As setas andam entre os dias que abrem. */
export function MonthGrid({ days, selected, onSelect, label }: MonthGridProps) {
  const table = useRef<HTMLTableElement>(null);
  const offset = days[0].weekday;
  const cells: (DailyDay | null)[] = [...Array<null>(offset).fill(null), ...days];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
  const openable = days.filter(canOpen);
  // Só um dia entra na ordem do Tab: o escolhido, hoje ou o último que abre.
  const entry =
    openable.find(({ date }) => date === selected) ??
    openable.find(({ status }) => status === "today") ??
    openable[openable.length - 1];

  function move(event: KeyboardEvent, index: number) {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    let next = index + step;
    while (days[next] && !canOpen(days[next])) next += step;
    if (days[next]) table.current?.querySelector<HTMLButtonElement>(`[data-date="${days[next].date}"]`)?.focus();
  }

  return (
    <table ref={table} role="grid" aria-label={label} className="-mx-1 w-[calc(100%+8px)] table-fixed border-separate border-spacing-1">
      <thead>
        <tr>
          {WEEKDAYS.map((name) => (
            <th key={name} scope="col" className="pb-1 text-center text-xs font-normal text-muted-foreground">
              <abbr title={name} className="no-underline">
                {name.slice(0, 3)}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week, row) => (
          <tr key={row}>
            {week.map((day, column) => {
              if (!day) return <td key={column} />;
              const number = Number(day.date.slice(8));
              const isFuture = day.status === "future";
              const hasValue = day.total !== 0 || day.count > 0;
              const content = (
                <>
                  <span className={cn("text-xs leading-4", day.status === "today" && "font-semibold underline underline-offset-2")}>{number}</span>
                  <span className="whitespace-nowrap text-[11px] font-medium leading-4 tracking-tight md:text-[13px] md:tracking-normal">
                    {hasValue ? compactValue(day.total) : ""}
                  </span>
                </>
              );
              const box = "flex h-[52px] w-full flex-col items-center justify-center rounded-md md:h-[68px] md:items-start md:justify-between md:px-2.5 md:py-2";
              return (
                <td key={column} className="p-0" aria-selected={day.date === selected}>
                  {canOpen(day) ? (
                    <button
                      type="button"
                      data-date={day.date}
                      tabIndex={day === entry ? 0 : -1}
                      aria-label={`${dayAndMonth(day.date)}, ${WEEKDAYS[day.weekday].toLowerCase()}: ${dayText(day)}`}
                      aria-pressed={day.date === selected}
                      aria-current={day.status === "today" ? "date" : undefined}
                      onClick={() => onSelect(day.date)}
                      onKeyDown={(event) => move(event, number - 1)}
                      className={cn(
                        box,
                        "transition-shadow hover:ring-2 hover:ring-foreground/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                        isFuture ? "border border-dashed text-muted-foreground" : LEVEL_CLASS[day.level],
                        day.date === selected && "ring-2 ring-foreground hover:ring-foreground"
                      )}
                    >
                      {content}
                    </button>
                  ) : (
                    <div className={cn(box, "text-muted-foreground")} title={dayText(day)}>
                      {content}
                    </div>
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
