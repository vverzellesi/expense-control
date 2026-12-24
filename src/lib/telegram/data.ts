/** Consultas do bot. Sempre o contexto pessoal de quem está vinculado ao chat. */
import type { AuthContext } from "@/lib/auth-utils"
import { getRules } from "@/lib/categorizer"
import { findCategoryRule } from "@/lib/category-rules"
import prisma from "@/lib/db"
import { getBusinessToday, getMonthBoundaries } from "@/lib/date-utils"
import { loadVisibleSpending, type VisibleSpending } from "@/lib/spending-views/access"
import { comparisonWindow, type ComparisonWindow } from "@/lib/spending-views/period"
import type { BudgetLimit } from "./budget"
import type { NamedCategory, Vocabulary } from "./intent"

export interface MonthRef {
  year: number
  month: number
}

/** O bot não tem o seletor de espaço do app: mostra e grava só o que é pessoal. */
export const personalContext = (userId: string): AuthContext => ({
  userId,
  spaceId: null,
  permissions: null,
  ownerFilter: { userId },
})

export const personal = (userId: string) => ({ userId, spaceId: null })

export const currentMonth = (now: Date = new Date()): MonthRef => {
  const { year, month } = getBusinessToday(now)
  return { year, month }
}

export function shiftMonthRef({ year, month }: MonthRef, amount: number): MonthRef {
  const date = new Date(year, month - 1 + amount, 1)
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

export const isSameMonth = (a: MonthRef, b: MonthRef) => a.year === b.year && a.month === b.month

/** "202612", para os botões. */
export const monthCode = ({ year, month }: MonthRef) => `${year}${String(month).padStart(2, "0")}`

export function parseMonthCode(code: string | undefined, now: Date = new Date()): MonthRef {
  const match = /^(\d{4})(\d{2})$/.exec(code ?? "")
  const month = Number(match?.[2])
  return match && month >= 1 && month <= 12 ? { year: Number(match[1]), month } : currentMonth(now)
}

export async function loadCategories(userId: string): Promise<NamedCategory[]> {
  return prisma.category.findMany({ where: personal(userId), select: { id: true, name: true }, orderBy: { name: "asc" } })
}

export async function loadVocabulary(userId: string): Promise<Vocabulary> {
  const [categories, cards] = await Promise.all([
    loadCategories(userId),
    prisma.origin.findMany({ where: { ...personal(userId), type: "CREDIT_CARD" }, select: { name: true }, orderBy: { name: "asc" } }),
  ])
  return { categories, cards: cards.map(({ name }) => name) }
}

/** Categoria pelas regras pessoais. Uma regra criada em espaço aponta para categoria de lá. */
export async function suggestPersonalCategory(description: string, userId: string): Promise<NamedCategory | null> {
  const categories = await loadCategories(userId)
  const ids = new Set(categories.map(({ id }) => id))
  const rules = (await getRules(userId)).filter(({ categoryId }) => ids.has(categoryId))
  const rule = findCategoryRule(description, rules)
  return categories.find(({ id }) => id === rule?.categoryId) ?? null
}

export async function loadBudgets(userId: string): Promise<BudgetLimit[]> {
  return prisma.budget.findMany({
    where: { ...personal(userId), isActive: true },
    select: { categoryId: true, amount: true, category: { select: { name: true } } },
  })
}

export interface PeriodSpending extends VisibleSpending {
  period: [Date, Date]
  window: ComparisonWindow
}

/** Gasto do período e do período anterior equivalente, pelas mesmas regras das telas. */
export async function loadPeriod(
  userId: string,
  period: [Date, Date],
  now: Date = new Date(),
  categoryIds?: string[]
): Promise<PeriodSpending> {
  const window = comparisonWindow(period, now)
  const spending = await loadVisibleSpending(
    personalContext(userId),
    window.previous[0],
    period[1],
    categoryIds && { categoryIds }
  )
  return { ...spending, period, window }
}

export const loadMonth = (userId: string, { year, month }: MonthRef, now: Date = new Date(), categoryIds?: string[]) =>
  loadPeriod(userId, getMonthBoundaries(year, month), now, categoryIds)

const timeFormatter = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", minute: "2-digit" })

/**
 * "Banco atualizado hoje às 7h02". null sem banco conectado. Com mais de uma conta vale a
 * mais atrasada, para não prometer um dado que ainda não chegou.
 */
export async function loadBankUpdate(userId: string, now: Date = new Date()): Promise<string | null> {
  const accounts = await prisma.pluggyAccountLink.findMany({
    where: { userId, enabled: true },
    select: { lastSuccessfulSyncAt: true },
  })
  const dates = accounts.flatMap(({ lastSuccessfulSyncAt }) => lastSuccessfulSyncAt ?? [])
  if (dates.length === 0) return null
  const oldest = new Date(Math.min(...dates.map(date => date.getTime())))
  const [day, today] = [getBusinessToday(oldest), getBusinessToday(now)]
  const days = Math.round((Date.UTC(today.year, today.month - 1, today.day) - Date.UTC(day.year, day.month - 1, day.day)) / 86_400_000)
  const written = `${String(day.day).padStart(2, "0")}/${String(day.month).padStart(2, "0")}`
  const when = days === 0 ? "hoje" : days === 1 ? "ontem" : `em ${written}`
  return `Banco atualizado ${when} às ${timeFormatter.format(oldest).replace(":", "h")}`
}
