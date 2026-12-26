import { ComparisonBar, Money } from "@/components/common";
import { dayAndMonth } from "@/components/spending/explore-data";
import { HABIT_MONTHS } from "@/lib/constants";
import type { DailyResult, WeekdayAverage } from "@/lib/spending-views/daily";
import { formatCurrency } from "@/lib/utils";
import { WEEKDAYS } from "./levels";

/** Segunda primeiro, para o fim de semana ficar junto. */
const ORDER = [1, 2, 3, 4, 5, 6, 0];
/** Com menos ocorrências, uma compra decide a média. */
const MIN_SAMPLES = 2;

/** O dia da semana mais caro e, quando um único dia explica a maior parte dele, qual foi. */
export function weekdayInsight(weekdays: WeekdayAverage[]): string | null {
  const ranked = weekdays
    .filter(({ average, days }) => average !== null && average > 0 && days >= MIN_SAMPLES)
    .sort((a, b) => b.average! - a.average!);
  if (ranked.length < 2 || ranked[0].average === ranked[1].average) return null;
  const [{ weekday, average, total, peak }] = ranked;
  const text = `${WEEKDAYS[weekday]} tem a maior média, ${formatCurrency(average!)} por dia`;
  return peak && peak.total > total / 2
    ? `${text}, puxada por ${dayAndMonth(peak.date)} (${formatCurrency(peak.total)}).`
    : `${text}.`;
}

export function weekendInsight({ average, weekdayAverage, share }: DailyResult["weekend"]): string | null {
  if (average === null || weekdayAverage === null || share === null || average < 0 || weekdayAverage < 0) return null;
  const text = `No fim de semana você gasta em média ${formatCurrency(average)} por dia, contra ${formatCurrency(weekdayAverage)} nos dias úteis.`;
  return share >= 0 && share <= 100 ? `${text} Sábados e domingos somam ${share}% do total.` : text;
}

export function Trends({ data }: { data: DailyResult }) {
  const { weekdays, weekend, stats } = data;
  if (stats.top.length === 0) return null;
  const rows = ORDER.map((weekday) => weekdays[weekday]);
  const hasHabit = rows.some(({ habit }) => habit !== null);
  const max = Math.max(0, ...rows.flatMap(({ average, habit }) => [average ?? 0, habit ?? 0]));
  const insights = [weekdayInsight(weekdays), weekendInsight(weekend)].filter(Boolean);

  return (
    <section className="mt-8 border-t pt-5 md:mt-10 md:pt-7">
      <h2 className="section-title">Por dia da semana</h2>
      <div className="mt-2 grid gap-x-14 gap-y-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="flex min-h-7 items-center justify-between gap-4 text-xs text-muted-foreground">
            {hasHabit ? (
              <span className="flex items-center gap-[7px]">
                <span className="h-3 w-0.5 rounded-[1px] bg-foreground/55" aria-hidden="true" />
                {HABIT_MONTHS} meses anteriores
              </span>
            ) : (
              <span />
            )}
            <span>Média por dia (R$)</span>
          </div>
          <ul>
            {rows.map(({ weekday, average, habit }) => (
              <li key={weekday} className="grid min-h-11 grid-cols-[72px_minmax(0,1fr)_84px] items-center gap-3 border-t md:min-h-[38px]">
                <span className="font-medium">{WEEKDAYS[weekday]}</span>
                <ComparisonBar value={average ?? 0} max={max} previous={habit} />
                <span className="text-right font-medium">
                  {average === null ? <span className="font-normal text-muted-foreground">ainda não</span> : <Money value={average} currency={false} />}
                  {habit !== null && <span className="sr-only">, {HABIT_MONTHS} meses anteriores: {formatCurrency(habit)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
        {insights.length > 0 && (
          <div className="space-y-3 text-pretty leading-[21px] text-muted-foreground lg:pt-7">
            {insights.map((text) => (
              <p key={text}>{text}</p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
