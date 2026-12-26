import type { MonthValue } from "@/components/common";
import { parseView, spanRange, viewHref, type SpendingView } from "@/components/spending/view";

/** O calendário é outra leitura de Explorar gastos. O endereço guarda período, filtros e dia aberto. */
export interface CalendarView extends Omit<SpendingView, "groupBy"> {
  origin: string | null;
  /** Só o gasto do dia a dia, sem fixos, parcelas antigas e juros. */
  everyday: boolean;
  /** AAAA-MM-DD, só no recorte de um mês e dentro dele. */
  day: string | null;
}

export const DISPLAY = "calendar";
export const isCalendar = (params: Pick<URLSearchParams, "get">) => params.get("display") === DISPLAY;

const pad = (value: number) => String(value).padStart(2, "0");

function parseDay(value: string | null, { month, year }: MonthValue): string | null {
  const day = value?.startsWith(`${year}-${pad(month)}-`) && /^\d{4}-\d{2}-\d{2}$/.test(value) ? Number(value.slice(8)) : 0;
  return day >= 1 && day <= new Date(year, month, 0).getDate() ? value : null;
}

export function parseCalendarView(params: Pick<URLSearchParams, "get">, today: MonthValue): CalendarView {
  const { period, span, categoryId, merchant, transactionId } = parseView(params, today);
  return {
    period,
    span,
    categoryId,
    merchant,
    transactionId,
    origin: params.get("origin") || null,
    everyday: params.get("everyday") === "true",
    day: span === "month" ? parseDay(params.get("day"), period) : null,
  };
}

export function calendarHref({ origin, everyday, day, ...view }: CalendarView): string {
  const [path, query] = viewHref({ ...view, groupBy: "category" }).split("?");
  const params = new URLSearchParams(query);
  params.set("display", DISPLAY);
  if (origin) params.set("origin", origin);
  if (everyday) params.set("everyday", "true");
  if (day && view.span === "month") params.set("day", day);
  return `${path}?${params}`;
}

/** Consulta de /api/spending/calendar. O dia e o lançamento abertos não mudam os dados. */
export function calendarQuery(view: CalendarView, today: MonthValue): string {
  const { period, span, categoryId, merchant, origin, everyday } = view;
  const params = new URLSearchParams(
    span === "month" ? { month: String(period.month), year: String(period.year) } : { ...spanRange(view, today) }
  );
  if (categoryId) params.set("categoryId", categoryId);
  if (merchant) params.set("merchant", merchant);
  if (origin) params.set("origin", origin);
  if (everyday) params.set("everyday", "true");
  return `/api/spending/calendar?${params}`;
}

export const hasFilters = ({ categoryId, merchant, origin, everyday }: CalendarView) =>
  Boolean(categoryId || merchant || origin || everyday);
