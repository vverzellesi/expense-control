/**
 * Situação dos orçamentos do mês. Sem banco.
 *
 * DISPONÍVEL = limite − gasto até hoje − agendado até o fim do mês. O gasto até hoje é o
 * número da Visão do mês. Gasto mais agendado é o número de Configurações e de /api/summary.
 * Os estornos já reduzem o gasto e as compras a confirmar no cartão já contam nele.
 */
import { getBusinessToday, getMonthBoundaries } from "@/lib/date-utils"
import { entriesBetween, isPendingCardEntry, segmentsOf, totalOf, categoryOf, type SpendingEntry } from "@/lib/spending"
import { calendarEntries } from "@/lib/spending-views/calendar"
import { comparisonWindow } from "@/lib/spending-views/period"

/** A partir deste percentual do limite a categoria pede atenção, como no contador do app. */
const WARNING_PERCENT = 80

export interface BudgetLimit {
  categoryId: string
  amount: number
  category: { name: string }
}

export interface CategorySituation {
  categoryId: string
  name: string
  /** null quando não há limite definido. */
  limit: number | null
  spent: number
  /** Parte do gasto que o cartão ainda não confirmou. */
  pending: number
  scheduled: number
  /** Pode ser negativo. null sem limite. */
  available: number | null
  /** Gasto mais agendado sobre o limite. */
  percent: number
  level: "over" | "warning" | "ok" | "none"
  /** Disponível por dia até o fim do mês. null em mês fechado, sem saldo ou em gasto quase todo fixo. */
  perDay: number | null
  /** Mês anterior, até o mesmo dia quando o mês está em andamento. */
  previous: number
  previousMonth: number
}

const cents = (value: number) => Math.round(value * 100)

/** entries precisa cobrir o mês e o mês anterior. */
export function categorySituation(
  entries: SpendingEntry[],
  { categoryId, name, limit }: { categoryId: string; name: string; limit: number | null },
  { year, month }: { year: number; month: number },
  now: Date = new Date()
): CategorySituation {
  const own = entries.filter(({ transaction }) => categoryOf(transaction).categoryId === categoryId)
  const period = getMonthBoundaries(year, month)
  const window = comparisonWindow(period, now)
  const { recorded, future } = calendarEntries(own, period, window)
  const spent = totalOf(recorded)
  const scheduled = totalOf(future)
  const available = limit === null ? null : (cents(limit) - cents(spent) - cents(scheduled)) / 100
  const used = spent + scheduled
  const percent = limit === null ? 0 : limit > 0 ? Math.round((used / limit) * 100) : used > 0 ? 100 : 0
  const parts = segmentsOf(recorded)
  const mostlyFixed = parts.total > 0 && parts.fixed + parts.inheritedInstallments > parts.total / 2
  const isCurrent = window.status === "current"
  const daysLeft = period[1].getDate() - getBusinessToday(now).day + 1
  return {
    categoryId,
    name,
    limit,
    spent,
    pending: totalOf(recorded.filter(({ transaction }) => isPendingCardEntry(transaction))),
    scheduled,
    available,
    percent,
    level: available === null ? "none" : available < 0 ? "over" : percent >= WARNING_PERCENT ? "warning" : "ok",
    perDay: isCurrent && available !== null && available > 0 && !mostlyFixed ? Math.floor(cents(available) / daysLeft) / 100 : null,
    previous: totalOf(entriesBetween(own, ...window.previous)),
    previousMonth: totalOf(entriesBetween(own, ...getMonthBoundaries(year, month - 1))),
  }
}

export interface BudgetOverview {
  /** Estouradas primeiro, depois as mais próximas do limite. */
  items: CategorySituation[]
  /** Soma do disponível das categorias com saldo. As estouradas ficam à parte, para não sumirem na conta. */
  free: number
  exceeded: number
  /** Soma do valor por dia das categorias que o têm. null quando nenhuma tem. */
  perDay: number | null
  over: CategorySituation[]
  warning: CategorySituation[]
}

export function budgetOverview(
  entries: SpendingEntry[],
  budgets: BudgetLimit[],
  month: { year: number; month: number },
  now: Date = new Date()
): BudgetOverview {
  const items = budgets
    .map(({ categoryId, amount, category }) => categorySituation(entries, { categoryId, name: category.name, limit: amount }, month, now))
    .sort((a, b) => Math.min(a.available!, 0) - Math.min(b.available!, 0) || b.percent - a.percent || a.name.localeCompare(b.name, "pt-BR"))
  const sum = (values: number[]) => values.reduce((total, value) => total + cents(value), 0) / 100
  const daily = items.flatMap(({ perDay }) => perDay ?? [])
  const over = items.filter(({ level }) => level === "over")
  return {
    items,
    free: sum(items.map(({ available }) => Math.max(available!, 0))),
    exceeded: sum(over.map(({ available }) => -available!)),
    perDay: daily.length > 0 ? sum(daily) : null,
    over,
    warning: items.filter(({ level }) => level === "warning"),
  }
}
