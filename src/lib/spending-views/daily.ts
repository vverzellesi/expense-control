/**
 * Gasto por dia: calendário, tendências e filtros. Sem acesso a banco.
 *
 * O total segue as mesmas regras de Explorar gastos. No período em andamento ele para em
 * hoje, e o que já está lançado para depois aparece no calendário sem entrar nas contas.
 * Dias antes do primeiro lançamento também ficam de fora: não houve registro, e contá-los
 * como dias sem gasto derrubaria as médias.
 */
import { HABIT_MONTHS } from "@/lib/constants";
import { categoryOf, countPurchases, entriesBetween, groupEntries, totalOf, type SpendingEntry } from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";
import { calendarEntries } from "./calendar";
import { purchaseRows, type ExplorePurchaseRow } from "./explore";
import { merchantKey, merchantName, merchantNames } from "./merchant-name";
import { compareTotals, comparisonWindow, monthsSpanned, type Comparison, type DateRange, type PeriodStatus } from "./period";

/** Com menos dias que isso, cada dia da semana teria menos de quatro amostras. */
const MIN_HABIT_DAYS = 28;
const TOP_DAYS = 5;

export interface DailyFilters {
  /** "uncategorized" para gasto sem categoria. */
  categoryId: string | null;
  /** Nome normalizado, igual à key dos estabelecimentos em explore.ts. */
  merchant: string | null;
  origin: string | null;
  /** Só o gasto corrente: sem fixos (inclusive os sem vínculo, em fixedPayments), parcelas antigas e custo de dívida. */
  everyday: boolean;
}

/** outside: antes do primeiro lançamento. */
export type DayStatus = "past" | "today" | "future" | "outside";
export type DayLevel = 0 | 1 | 2 | 3 | 4;

export interface DailyDay {
  /** AAAA-MM-DD */
  date: string;
  /** 0 é domingo. */
  weekday: number;
  /** Pode ser negativo quando os estornos passam das compras. */
  total: number;
  /** Compras, sem contar estornos. */
  count: number;
  level: DayLevel;
  status: DayStatus;
}

export interface DayAmount {
  date: string;
  total: number;
}

export interface WeekdayAverage {
  weekday: number;
  /** Total do dia da semana dividido por quantas vezes ele ocorreu. null se ainda não ocorreu. */
  average: number | null;
  days: number;
  total: number;
  /** Mesma conta nos meses anteriores. null sem histórico suficiente. */
  habit: number | null;
  peak: DayAmount | null;
}

export interface DailyOption {
  key: string;
  label: string;
  total: number;
}

export interface DailyResult {
  period: {
    startDate: string;
    endDate: string;
    status: PeriodStatus;
    /** Último dia que entra nas contas. */
    throughDate: string;
    dataStartDate: string | null;
  };
  filters: DailyFilters;
  /** Nome de exibição de filters.merchant. */
  merchantName: string | null;
  total: number;
  count: number;
  /** Já lançado para depois de hoje, fora do total. */
  scheduled: number;
  /** Contra o mês anterior até o mesmo dia. null fora do recorte de um mês ou sem histórico completo. */
  comparison: (Comparison & { previousEndDate: string }) | null;
  days: DailyDay[];
  /** Limites superiores dos níveis 1 a 3. Vazio quando não há dia com gasto. */
  scale: number[];
  stats: {
    /** Dias que entram nas contas. */
    elapsedDays: number;
    average: number | null;
    /** Mediana dos dias com gasto: um dia muito alto não a desloca. */
    typical: number | null;
    daysWithoutSpending: number;
    top: DayAmount[];
  };
  weekdays: WeekdayAverage[];
  weekend: { average: number | null; weekdayAverage: number | null; share: number | null };
  options: { categories: DailyOption[]; origins: DailyOption[]; merchants: DailyOption[] };
  /** Compras do período, só no recorte de um mês. */
  purchases: ExplorePurchaseRow[];
}

const round2 = (value: number) => Math.round(value * 100) / 100 || 0;
const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;
const averageOf = (days: DailyDay[]) => (days.length > 0 ? round2(sumOf(days) / days.length) : null);
const sumOf = (days: DailyDay[]) => days.reduce((cents, day) => cents + Math.round(day.total * 100), 0) / 100;
const counts = ({ status }: DailyDay) => status === "past" || status === "today";

/** Intervalo que buildDaily precisa receber carregado. */
export function dailyRange(period: DateRange): DateRange {
  const [start, end] = period;
  return monthsSpanned(period) === 1 ? [new Date(start.getFullYear(), start.getMonth() - HABIT_MONTHS, 1), end] : period;
}

/** Valor abaixo do qual está a fração pedida da lista, já em ordem crescente. */
function quantile(sorted: number[], fraction: number): number {
  const position = (sorted.length - 1) * fraction;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return round2(sorted[lower] + (sorted[upper] - sorted[lower]) * (position - lower));
}

/**
 * Escala por quartis dos dias com gasto. Numa escala proporcional ao maior dia, um aluguel
 * deixaria todos os outros com a mesma cor.
 */
export function scaleOf(totals: number[]): number[] {
  const sorted = totals.filter((total) => total > 0).sort((a, b) => a - b);
  return sorted.length > 0 ? [0.25, 0.5, 0.75].map((fraction) => quantile(sorted, fraction)) : [];
}

export function levelOf(total: number, scale: number[]): DayLevel {
  if (total <= 0 || scale.length === 0) return 0;
  // Com todos os dias iguais não há o que destacar: ficam no nível mais claro.
  const passed = scale.filter((limit) => total > limit).length;
  return (passed + 1) as DayLevel;
}

function daysOf(entries: SpendingEntry[], [start, end]: DateRange, through: Date, dataStart: Date | null): DailyDay[] {
  const byDay = groupEntries(entries, ({ transaction }) => toLocalDateString(transaction.date));
  const [today, first] = [toLocalDateString(through), dataStart && toLocalDateString(dataStart)];
  const days: DailyDay[] = [];
  for (let day = new Date(start.getFullYear(), start.getMonth(), start.getDate(), 12); day <= end; day.setDate(day.getDate() + 1)) {
    const date = toLocalDateString(day);
    const group = byDay.get(date) ?? [];
    days.push({
      date,
      weekday: day.getDay(),
      total: totalOf(group),
      count: countPurchases(group),
      level: 0,
      status: date > today ? "future" : !first || date < first ? "outside" : "past",
    });
  }
  return days;
}

type Dimension = "categoryId" | "origin" | "merchant";
const KEYS: Record<Dimension, (entry: SpendingEntry) => string> = {
  categoryId: ({ transaction }) => categoryOf(transaction).categoryId,
  origin: ({ transaction }) => transaction.origin,
  merchant: merchantKey,
};
const DIMENSIONS = Object.keys(KEYS) as Dimension[];

function matching(entries: SpendingEntry[], filters: DailyFilters, except?: Dimension): SpendingEntry[] {
  const active = DIMENSIONS.filter((dimension) => dimension !== except && filters[dimension] !== null);
  return entries.filter(
    (entry) =>
      active.every((dimension) => KEYS[dimension](entry) === filters[dimension])
  );
}

function optionsOf(entries: SpendingEntry[], filters: DailyFilters, dimension: Dimension): DailyOption[] {
  // As outras escolhas valem: a lista só oferece o que ainda traz resultado.
  const available = matching(entries, filters, dimension);
  const names = dimension === "merchant" ? merchantNames(available) : null;
  return Array.from(groupEntries(available, KEYS[dimension]), ([key, group]) => ({
    key,
    label: dimension === "categoryId" ? categoryOf(group[0].transaction).categoryName : names?.get(key) ?? key,
    total: totalOf(group),
  })).sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, "pt-BR"));
}

export interface DailyOptions {
  /** Pagamentos de fixa sem vínculo com o cadastro, que saem do dia a dia. */
  fixedPayments?: Set<string>;
  period: DateRange;
  filters: DailyFilters;
  /** Data do primeiro lançamento visível, de qualquer tipo. */
  dataStart: Date | null;
  now?: Date;
}

/** allEntries precisa cobrir dailyRange, sem filtros. */
export function buildDaily(
  allEntries: SpendingEntry[],
  { period, filters, dataStart, fixedPayments, now = new Date() }: DailyOptions
): DailyResult {
  const loaded = filters.everyday
    ? allEntries.filter(({ segment, transaction }) => segment === "current" && !fixedPayments?.has(transaction.id))
    : allEntries;
  const window = comparisonWindow(period, now);
  const selected = matching(loaded, filters);
  const { current, future, scheduled } = calendarEntries(selected, period, window);
  // Num período todo no futuro, nenhum dia entra nas contas.
  const isFuture = window.status === "future";
  const through = isFuture ? new Date(period[0].getTime() - 1) : window.current[1];
  const oneMonth = monthsSpanned(period) === 1;

  const days = daysOf([...current, ...(isFuture ? [] : future)], period, through, dataStart);
  const elapsed = days.filter(counts);
  const [habitStart] = dailyRange(period);
  const habitDays = oneMonth
    ? daysOf(entriesBetween(selected, habitStart, period[0]), [habitStart, new Date(period[0].getTime() - 1)], through, dataStart).filter(counts)
    : [];
  const hasHabit = habitDays.length >= MIN_HABIT_DAYS;

  const scale = scaleOf([...habitDays, ...elapsed].map(({ total }) => total));
  const todayKey = toLocalDateString(through);
  for (const day of days) {
    day.level = levelOf(day.total, scale);
    if (window.status === "current" && day.date === todayKey && day.status === "past") day.status = "today";
  }

  const spending = elapsed.map(({ total }) => total).filter((total) => total > 0).sort((a, b) => a - b);
  const ranked = [...elapsed].filter(({ total }) => total > 0).sort((a, b) => b.total - a.total || a.date.localeCompare(b.date));
  const amount = ({ date, total }: DailyDay): DayAmount => ({ date, total });
  const total = isFuture ? 0 : totalOf(current);
  const weekendDays = elapsed.filter(({ weekday }) => isWeekend(weekday));
  const visible = entriesBetween(loaded, ...window.current);
  const [previousStart, previousEnd] = window.previous;
  const comparable =
    oneMonth && !isFuture && dataStart !== null && new Date(dataStart.getFullYear(), dataStart.getMonth(), 1) <= previousStart;

  return {
    period: {
      startDate: toLocalDateString(period[0]),
      endDate: toLocalDateString(period[1]),
      status: window.status,
      throughDate: todayKey,
      dataStartDate: dataStart && toLocalDateString(dataStart),
    },
    filters,
    merchantName: filters.merchant
      ? merchantNames(selected).get(filters.merchant) ?? merchantName(filters.merchant)
      : null,
    total,
    count: isFuture ? 0 : countPurchases(current),
    scheduled,
    comparison: comparable
      ? {
          ...compareTotals(total, totalOf(entriesBetween(selected, previousStart, previousEnd))),
          previousEndDate: toLocalDateString(previousEnd),
        }
      : null,
    days,
    scale,
    stats: {
      elapsedDays: elapsed.length,
      average: averageOf(elapsed),
      typical: spending.length > 0 ? quantile(spending, 0.5) : null,
      daysWithoutSpending: elapsed.filter(({ count }) => count === 0).length,
      top: ranked.slice(0, TOP_DAYS).map(amount),
    },
    weekdays: Array.from({ length: 7 }, (_, weekday) => {
      const own = elapsed.filter((day) => day.weekday === weekday);
      const peak = ranked.find((day) => day.weekday === weekday);
      return {
        weekday,
        average: averageOf(own),
        days: own.length,
        total: sumOf(own),
        habit: hasHabit ? averageOf(habitDays.filter((day) => day.weekday === weekday)) : null,
        peak: peak ? amount(peak) : null,
      };
    }),
    weekend: {
      average: averageOf(weekendDays),
      weekdayAverage: averageOf(elapsed.filter(({ weekday }) => !isWeekend(weekday))),
      share: total > 0 ? Math.round((sumOf(weekendDays) / total) * 100) : null,
    },
    options: {
      categories: optionsOf(visible, filters, "categoryId"),
      origins: optionsOf(visible, filters, "origin"),
      merchants: optionsOf(visible, filters, "merchant"),
    },
    purchases: oneMonth ? purchaseRows([...current, ...(isFuture ? [] : future)]) : [],
  };
}
