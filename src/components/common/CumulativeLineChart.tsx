"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipProps,
} from "recharts";
import { useMediaQuery } from "@/lib/hooks";
import { cn, formatCurrency } from "@/lib/utils";

export interface CumulativeSeries {
  /** Como "dezembro". Aparece ao lado da linha e na dica. */
  label: string;
  /** Total acumulado em cada dia, com o dia 1 na posição 0. */
  values: readonly number[];
}

export interface CumulativeLineChartProps {
  /** Dias já realizados. Em um mês em andamento, termina em hoje. */
  current: CumulativeSeries;
  /** Período comparado, inteiro. */
  previous?: CumulativeSeries;
  /** Acumulado previsto para os dias seguintes a current. */
  projected?: readonly number[];
  /** Dias no período atual. */
  days: number;
  /** Marca o último dia de current como "hoje". Desligue para mês fechado. */
  inProgress?: boolean;
  /** Frase que resume o gráfico para quem não o vê. O padrão cita os totais. */
  summary?: string;
  className?: string;
}

interface Point {
  day: number;
  current?: number;
  previous?: number;
  projected?: number;
}

const CURRENT = "hsl(var(--chart-current))";
const COMPARE = "hsl(var(--chart-compare))";
const TOP_STEPS = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10];

/** Metade do topo do eixo, em um número redondo. */
export function axisStep(max: number): number {
  if (max <= 0) return 1;
  const half = max / 2;
  const magnitude = 10 ** Math.floor(Math.log10(half));
  return (TOP_STEPS.find((step) => step * magnitude >= half) ?? 10) * magnitude;
}

/** Dias do eixo. "hoje" substitui os dias que ficariam por baixo dele. */
export function axisDays(days: number, today?: number): number[] {
  const base = [1, 8, 15, 22, days].filter((day, index, all) => all.indexOf(day) === index);
  if (!today) return base;
  return [...base.filter((day) => Math.abs(day - today) > 2), today].sort((a, b) => a - b);
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });

export function CumulativeLineChart({
  current,
  previous,
  projected = [],
  days,
  inProgress = true,
  summary,
  className,
}: CumulativeLineChartProps) {
  const isMobile = useMediaQuery("(max-width: 767px)");
  const lastDay = current.values.length;
  const lastValue = current.values[lastDay - 1] ?? 0;
  const lastAxisDay = Math.max(days, previous?.values.length ?? 0);

  const data: Point[] = Array.from({ length: lastAxisDay }, (_, index) => {
    const day = index + 1;
    return {
      day,
      current: current.values[index],
      previous: previous?.values[index],
      // Começa no último dia realizado para as duas linhas se encontrarem.
      projected:
        projected.length === 0 ? undefined : day === lastDay ? lastValue : projected[index - lastDay],
    };
  });

  const all = [...current.values, ...(previous?.values ?? []), ...projected];
  const step = axisStep(Math.max(0, ...all));
  const bottom = Math.min(0, ...all);
  const today = inProgress && lastDay > 0 && lastDay < days ? lastDay : undefined;

  const previousAtLastDay = previous?.values[Math.min(lastDay, previous.values.length) - 1];
  const currentIsAbove = previousAtLastDay !== undefined && lastValue > previousAtLastDay;
  // Acima da comparada, o rótulo vai para a esquerda, onde a linha ainda é mais baixa.
  const labelBefore = currentIsAbove || lastDay > days * 0.85;
  const previousLabelDay = previous
    ? Math.max(1, Math.round(previous.values.length * (currentIsAbove && lastDay > days * 0.72 ? 0.6 : 0.86)))
    : 0;

  const text =
    summary ??
    [
      `${current.label} chega a ${formatCurrency(lastValue)} no dia ${lastDay}.`,
      previousAtLastDay !== undefined &&
        `${previous?.label} tinha ${formatCurrency(previousAtLastDay)} até o mesmo dia.`,
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <figure className={cn("h-44 w-full md:h-[264px]", className)}>
      <figcaption className="sr-only">{text}</figcaption>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart
          data={data}
          margin={{ top: 14, right: 6, bottom: 0, left: isMobile ? 4 : 0 }}
          accessibilityLayer
        >
          <CartesianGrid vertical={false} syncWithTicks />
          <XAxis
            dataKey="day"
            type="number"
            domain={[1, lastAxisDay]}
            ticks={axisDays(lastAxisDay, today)}
            interval={0}
            axisLine={false}
            tickLine={false}
            height={26}
            tick={<DayTick today={today} last={lastAxisDay} />}
          />
          <YAxis
            hide={isMobile}
            domain={[bottom, step * 2.08]}
            ticks={bottom < 0 ? [bottom, 0, step, step * 2] : [0, step, step * 2]}
            interval={0}
            axisLine={false}
            tickLine={false}
            width={52}
            tick={{ fontSize: 12 }}
            tickFormatter={(value: number) => compact.format(value)}
          />
          <Tooltip
            isAnimationActive={false}
            content={
              <PeriodTooltip currentLabel={current.label} previousLabel={previous?.label} />
            }
          />
          {previous && (
            <Line
              dataKey="previous"
              stroke={COMPARE}
              strokeWidth={1.5}
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
          {projected.length > 0 && (
            <Line
              dataKey="projected"
              stroke={CURRENT}
              strokeWidth={2.25}
              strokeDasharray="4 4"
              dot={false}
              activeDot={false}
              isAnimationActive={false}
            />
          )}
          <Line
            dataKey="current"
            stroke={CURRENT}
            strokeWidth={2.25}
            strokeLinecap="round"
            dot={false}
            activeDot={{ r: 3.5, fill: CURRENT, strokeWidth: 0 }}
            isAnimationActive={false}
          />
          {previous && (
            <ReferenceDot
              x={previousLabelDay}
              y={previous.values[previousLabelDay - 1]}
              r={0}
              label={
                <SeriesLabel
                  text={previous.label}
                  dx={currentIsAbove ? 8 : -8}
                  dy={currentIsAbove ? 20 : -10}
                  anchor={currentIsAbove ? "start" : "end"}
                />
              }
            />
          )}
          {lastDay > 0 && (
            <ReferenceDot
              x={lastDay}
              y={lastValue}
              r={4.5}
              fill={CURRENT}
              stroke="hsl(var(--background))"
              strokeWidth={2}
              label={
                <SeriesLabel
                  text={current.label}
                  dx={labelBefore ? -10 : 10}
                  dy={currentIsAbove ? -10 : 20}
                  anchor={labelBefore ? "end" : "start"}
                  strong
                />
              }
            />
          )}
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

interface DayTickProps {
  x?: number;
  y?: number;
  payload?: { value: number };
  today?: number;
  last: number;
}

function DayTick({ x = 0, y = 0, payload, today, last }: DayTickProps) {
  const day = payload?.value ?? 0;
  const isToday = day === today;
  return (
    <text
      x={x}
      y={y + 12}
      fontSize={12}
      fontWeight={isToday ? 500 : 400}
      textAnchor={day === 1 ? "start" : day === last ? "end" : "middle"}
      fill={isToday ? "hsl(var(--foreground))" : "hsl(var(--muted-foreground))"}
    >
      {isToday ? "hoje" : day}
    </text>
  );
}

interface SeriesLabelProps {
  viewBox?: { x?: number; y?: number; width?: number; height?: number };
  text: string;
  dx: number;
  dy: number;
  anchor: "start" | "end";
  strong?: boolean;
}

/** Nome ao lado da linha, com contorno na cor do fundo para não se misturar. */
function SeriesLabel({ viewBox, text, dx, dy, anchor, strong }: SeriesLabelProps) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0) / 2;
  const y = (viewBox?.y ?? 0) + (viewBox?.height ?? 0) / 2;
  return (
    <text
      x={x + dx}
      y={y + dy}
      textAnchor={anchor}
      fontSize={12}
      fontWeight={strong ? 500 : 400}
      fill={strong ? "hsl(var(--foreground))" : "hsl(var(--muted-foreground))"}
      stroke="hsl(var(--background))"
      strokeWidth={5}
      strokeLinejoin="round"
      style={{ paintOrder: "stroke" }}
    >
      {text}
    </text>
  );
}

function PeriodTooltip({
  active,
  payload,
  currentLabel,
  previousLabel,
}: TooltipProps<number, string> & { currentLabel: string; previousLabel?: string }) {
  const point = payload?.[0]?.payload as Point | undefined;
  if (!active || !point) return null;
  const value = point.current ?? point.projected;

  return (
    <div className="whitespace-nowrap rounded-md border bg-popover px-2.5 py-2 text-xs leading-[18px] text-popover-foreground shadow-float">
      <p className="text-muted-foreground">Até o dia {point.day}</p>
      {value !== undefined && (
        <p className="font-medium">
          <span className="inline-block first-letter:uppercase">{currentLabel}</span>{" "}
          {formatCurrency(value)}
          {point.current === undefined && " (previsto)"}
        </p>
      )}
      {point.previous !== undefined && previousLabel && (
        <p>
          <span className="inline-block first-letter:uppercase">{previousLabel}</span>{" "}
          {formatCurrency(point.previous)}
        </p>
      )}
    </div>
  );
}
