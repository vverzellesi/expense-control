/**
 * Consultas do bot. Os números saem das mesmas funções das telas: gasto e orçamento da Visão
 * do mês, faturas de card-statements e vencimentos de commitments.
 */
import { monthItems, groupByDue, type MonthItem } from "@/components/commitments/month-view"
import { loadCardLines, loadStatements } from "@/lib/card-statements/data"
import type { CardLine, CardStatement } from "@/lib/card-statements/types"
import { loadCommitments } from "@/lib/commitments/data"
import { UNCATEGORIZED_ID, UNCATEGORIZED_NAME } from "@/lib/constants"
import { endOfBusinessToday, getBusinessToday, getMonthBoundaries } from "@/lib/date-utils"
import prisma from "@/lib/db"
import { isUnnamedCardPurchase, merchantLabel } from "@/lib/merchant-display"
import { isCardBillPayment } from "@/lib/pluggy/rules"
import {
  categoryOf,
  countPurchases,
  entriesBetween,
  groupEntries,
  isPendingCardEntry,
  perTransaction,
  segmentsOf,
  totalOf,
  totalsByCategory,
  type SpendingEntry,
} from "@/lib/spending"
import { calendarEntries } from "@/lib/spending-views/calendar"
import { merchantKey, merchantName, merchantNames } from "@/lib/spending-views/merchant-name"
import { searchMatcher } from "@/lib/transaction-search"
import { toLocalDateString } from "@/lib/utils"
import { budgetOverview, categorySituation, type BudgetOverview, type CategorySituation } from "./budget"
import type { InlineKeyboardButton } from "./client"
import {
  currentMonth,
  isSameMonth,
  loadBankUpdate,
  loadBudgets,
  loadCategories,
  loadMonth,
  loadPeriod,
  monthCode,
  personal,
  personalContext,
  shiftMonthRef,
  suggestPersonalCategory,
  type MonthRef,
  type PeriodSpending,
} from "./data"
import type { Subject, UpcomingRange } from "./intent"
import { dayPeriod, MONTH_NAMES, monthLabel, monthPeriod, todayAtNoon, type Period } from "./parser"
import { bar, bold, button, capitalize, dayMonth, esc, inRows, lines, MENU_BUTTON, money, plural, shorten, show, type Target, type View } from "./view"

const LAST_PURCHASES = 5
const LIST_LIMIT = 15
const PAGE_SIZE = 10
const MENU_ALERTS = 2
const MENU_BILLS = 2
/** A fatura é um complemento do menu: se demorar, o menu sai sem ela. */
const BILLS_TIMEOUT_MS = 6_000

const inMonth = ({ year, month }: MonthRef, now: Date) => monthLabel(year, month, now)
const lastDayText = ({ year, month }: MonthRef) => dayMonth(getMonthBoundaries(year, month)[1])
const cardName = (name: string) => name.replace(/^cart[aã]o\s+/i, "")

function within<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout>
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise.catch(() => null), timeout]).finally(() => clearTimeout(timer))
}

/** "R$ 310,00 a menos que em novembro, até o dia 24" */
function comparisonText(current: number, previous: number, reference: string): string {
  const difference = Math.round((current - previous) * 100) / 100
  if (difference === 0) return `O mesmo que ${reference}`
  return `${money(Math.abs(difference))} a ${difference > 0 ? "mais" : "menos"} que ${reference}`
}

function previousMonthText(month: MonthRef, { window }: Pick<PeriodSpending, "window">, now: Date): string {
  const previous = shiftMonthRef(month, -1)
  const until = window.status === "current" ? `, até o dia ${window.previous[1].getDate()}` : ""
  return `em ${monthLabel(previous.year, previous.month, now)}${until}`
}

function purchaseLine({ transaction, amount, isRefund }: Pick<SpendingEntry, "transaction" | "amount" | "isRefund">): string {
  const value = isRefund ? `estorno de ${money(Math.abs(amount))}` : money(amount)
  return `${dayMonth(transaction.date)} ${esc(shorten(merchantLabel(transaction.description)))} ${value}`
}

/** Compras da mais recente para a mais antiga. */
const latestFirst = (entries: SpendingEntry[]) =>
  perTransaction(entries).sort((a, b) => b.transaction.date.getTime() - a.transaction.date.getTime())

// ---------------------------------------------------------------------------
// Menu
// ---------------------------------------------------------------------------

/** Compras do mês sem categoria. A compra sem nome ainda provisória pode ganhar nome ao ser confirmada. */
export function countUncategorized(recorded: SpendingEntry[]): number {
  return countPurchases(
    recorded.filter(
      ({ transaction }) =>
        categoryOf(transaction).categoryId === UNCATEGORIZED_ID &&
        !(isUnnamedCardPurchase(transaction.description) && isPendingCardEntry(transaction))
    )
  )
}

function alertLine({ level, name, available }: CategorySituation): string {
  if (level === "over") return `🔴 ${bold(name)} passou ${money(-available!)}`
  return available === 0 ? `🟡 ${bold(name)} chegou ao limite` : `🟡 ${bold(name)}: restam ${money(available!)}`
}

function billSummary({ name, bill }: CardLine): string {
  const { status, source, totalCents, dueDate } = bill!
  const total = money(totalCents! / 100)
  const due = dueDate ? `, vence ${dayMonth(dueDate)}` : ""
  const amount = status === "open" ? `${total} até agora` : total
  return `💳 ${esc(cardName(name))}: ${amount}${due}${source === "estimate" && status !== "open" ? " (estimativa)" : ""}`
}

const hasOpenBill = ({ inUse, bill }: CardLine) => inUse && !!bill && bill.totalCents !== null && bill.totalCents > 0 && bill.status !== "paid"

const byDueDate = (a: CardLine, b: CardLine) => (a.bill!.dueDate ?? "9").localeCompare(b.bill!.dueDate ?? "9")

export function menuView({
  month, now, spending, budgets, cards, bankUpdate,
}: {
  month: MonthRef
  now: Date
  spending: PeriodSpending
  budgets: BudgetOverview
  cards: CardLine[] | null
  bankUpdate: string | null
}): View {
  const { recorded } = calendarEntries(spending.expenses, spending.period, spending.window)
  const spent = totalOf(recorded)
  const previous = totalOf(entriesBetween(spending.expenses, ...spending.window.previous))
  const uncategorized = countUncategorized(recorded)
  const attention = [...budgets.over, ...budgets.warning]
  const bills = (cards ?? []).filter(hasOpenBill).sort(byDueDate).slice(0, MENU_BILLS)

  const text = lines(
    bold(`${capitalize(inMonth(month, now))} até hoje`),
    ...(recorded.length === 0
      ? ["Nenhum gasto ainda."]
      : [`Gasto: ${bold(money(spent))}`, previous !== 0 && comparisonText(spent, previous, previousMonthText(month, spending, now))]),
    "",
    ...(budgets.items.length === 0
      ? ["Você ainda não definiu limites. Crie em Configurações, no app."]
      : [
          `Livre nos orçamentos: ${bold(money(budgets.free))}`,
          ...attention.slice(0, MENU_ALERTS).map(alertLine),
          attention.length > MENU_ALERTS && `e mais ${plural(attention.length - MENU_ALERTS, "categoria em atenção", "categorias em atenção")}`,
        ]),
    "",
    ...bills.map(billSummary),
    bankUpdate && `<i>${esc(bankUpdate)}</i>`,
    "",
    "Pergunte do seu jeito: “quanto tenho pra mercado?”"
  )
  return {
    text,
    keyboard: [
      [button("📊 Orçamentos", "bud:0"), button("🧾 Últimos gastos", "txns:0")],
      [button("💳 Faturas", "bills:0"), button("📅 A vencer", "due:0")],
      [button("📈 Resumo do mês", "summary:0"), button("🏷️ Categorias", "categories:0")],
      ...(uncategorized > 0 ? [[button(`❓ Sem categoria (${uncategorized} no mês)`, "unc:0")]] : []),
      [button("💬 O que posso perguntar", "help:0")],
    ],
  }
}

export async function showMenu(target: Target, userId: string, now: Date = new Date()) {
  const month = currentMonth(now)
  const [spending, budgets, cards, bankUpdate] = await Promise.all([
    loadMonth(userId, month, now),
    loadBudgets(userId),
    within(loadCardLines(personalContext(userId)), BILLS_TIMEOUT_MS),
    loadBankUpdate(userId, now),
  ])
  const overview = budgetOverview(spending.expenses, budgets, month, now)
  return show(target, menuView({ month, now, spending, budgets: overview, cards, bankUpdate }))
}

export function helpView(): View {
  return {
    text: lines(
      bold("O que você pode mandar"),
      "",
      bold("Perguntas"),
      "• quanto ainda tenho pra mercado?",
      "• posso gastar 200 em lazer?",
      "• quanto gastei com uber em novembro?",
      "• gastos de ontem",
      "• fatura do itaú",
      "• o que vence esta semana?",
      "Depois de uma resposta, dá para continuar: “e lazer?”, “e mês passado?”.",
      "",
      bold("Lançamentos"),
      "• uber 23",
      "• almoço 32,50 ontem",
      "• recebi 500 do freela",
      "• foto da fatura ou arquivo CSV",
      "Nada é gravado sem você tocar em Confirmar.",
      "",
      "/resumodiario liga ou desliga o resumo da manhã."
    ),
    keyboard: [[MENU_BUTTON]],
  }
}

// ---------------------------------------------------------------------------
// Orçamento
// ---------------------------------------------------------------------------

const LEVEL_ICON = { over: "🔴", warning: "🟡", ok: "🟢", none: "⚪" } as const

export function budgetsView(overview: BudgetOverview, month: MonthRef, now: Date): View {
  if (overview.items.length === 0) {
    return {
      text: lines(bold("Orçamentos"), "Você ainda não definiu limites. Crie em Configurações, no app."),
      keyboard: [[button("🏷️ Gastos por categoria", "categories:0")], [MENU_BUTTON]],
    }
  }
  const { items, free, exceeded, over, perDay } = overview
  return {
    text: lines(
      bold(`Orçamentos de ${inMonth(month, now)}`),
      `Livre: ${bold(money(free))}`,
      perDay !== null && `Dá ${money(perDay)} por dia no que não é fixo`,
      over.length > 0 && `Acima do limite: ${bold(money(exceeded))} em ${plural(over.length, "categoria", "categorias")}`,
      "",
      ...items.map(item => {
        const limit = money(item.limit!)
        const status = item.level === "over" ? `passou ${money(-item.available!)} de ${limit}` : `${money(item.available!)} de ${limit}`
        return `${LEVEL_ICON[item.level]} ${bold(item.name)}: ${status}`
      }),
      "",
      `<i>O livre já desconta o que está agendado até ${lastDayText(month)}.</i>`
    ),
    keyboard: [...inRows(items.slice(0, 40).map(({ name, categoryId }) => button(shorten(name, 24), `bud:${categoryId}`))), [MENU_BUTTON]],
  }
}

export async function showBudgets(target: Target, userId: string, now: Date = new Date()) {
  const month = currentMonth(now)
  const budgets = await loadBudgets(userId)
  // Sem limite definido não há o que somar.
  const spending = budgets.length > 0 ? await loadMonth(userId, month, now, budgets.map(({ categoryId }) => categoryId)) : null
  return show(target, budgetsView(budgetOverview(spending?.expenses ?? [], budgets, month, now), month, now))
}

export function categoryView({
  situation, purchases, month, now, bankUpdate, previousText,
}: {
  situation: CategorySituation
  purchases: ReturnType<typeof latestFirst>
  month: MonthRef
  now: Date
  bankUpdate: string | null
  previousText: string
}): View {
  const { name, limit, spent, pending, scheduled, available, percent, perDay, previous, level, categoryId } = situation
  const isCurrent = isSameMonth(month, currentMonth(now))
  const code = monthCode(month)
  const before = shiftMonthRef(month, -1)
  const after = shiftMonthRef(month, 1)

  const headline =
    limit === null
      ? categoryId === UNCATEGORIZED_ID ? null : "Sem limite definido."
      : level === "over"
        ? `Passou ${bold(money(-available!))} do limite de ${money(limit)}`
        : `${isCurrent ? "Restam" : "Ficaram"} ${bold(money(available!))} de ${money(limit)}`

  return {
    text: lines(
      bold(`${name}, ${inMonth(month, now)}`),
      headline,
      limit !== null && `${bar(percent)} ${percent}%`,
      "",
      `${isCurrent ? "Gasto até hoje" : "Gasto no mês"}: ${money(spent)}${pending > 0 ? ` (${money(pending)} a confirmar no cartão)` : ""}`,
      scheduled !== 0 && `Agendado até ${lastDayText(month)}: ${money(scheduled)}`,
      perDay !== null && `Dá ${money(perDay)} por dia até o fim do mês`,
      previous !== 0 && comparisonText(spent, previous, previousText),
      limit !== null && !isCurrent && "<i>O limite mostrado é o atual.</i>",
      "",
      purchases.length > 0 && bold("Últimas compras"),
      ...purchases.slice(0, LAST_PURCHASES).map(purchaseLine),
      "",
      isCurrent && bankUpdate && `<i>${esc(bankUpdate)}</i>`
    ),
    keyboard: [
      ...(purchases.length > LAST_PURCHASES ? [[button(`🧾 Ver as ${purchases.length} compras`, `cl:${categoryId}:${code}:0`)]] : []),
      [
        button(`◀ ${capitalize(MONTH_NAMES[before.month - 1])}`, `cat:${categoryId}:${monthCode(before)}`),
        ...(isCurrent ? [] : [button(`${capitalize(MONTH_NAMES[after.month - 1])} ▶`, `cat:${categoryId}:${monthCode(after)}`)]),
      ],
      [button("📊 Orçamentos", "bud:0"), MENU_BUTTON],
    ],
  }
}

export async function showCategory(target: Target, userId: string, categoryId: string, month: MonthRef, now: Date = new Date()) {
  const isUncategorized = categoryId === UNCATEGORIZED_ID
  const [category, budgets, spending, bankUpdate] = await Promise.all([
    isUncategorized
      ? { name: UNCATEGORIZED_NAME }
      : prisma.category.findFirst({ where: { id: categoryId, ...personal(userId) }, select: { name: true } }),
    loadBudgets(userId),
    // O filtro do banco não alcança "sem categoria".
    loadMonth(userId, month, now, isUncategorized ? undefined : [categoryId]),
    loadBankUpdate(userId, now),
  ])
  if (!category) return show(target, { text: "Categoria não encontrada.", keyboard: [[MENU_BUTTON]] })
  const limit = budgets.find(budget => budget.categoryId === categoryId)?.amount ?? null
  const own = spending.expenses.filter(({ transaction }) => categoryOf(transaction).categoryId === categoryId)
  const { recorded } = calendarEntries(own, spending.period, spending.window)
  return show(target, categoryView({
    situation: categorySituation(own, { categoryId, name: category.name, limit }, month, now),
    purchases: latestFirst(recorded),
    month, now, bankUpdate,
    previousText: previousMonthText(month, spending, now),
  }))
}

/** Mais de uma categoria serve para o que foi escrito. */
export function optionsView(term: string, categories: Array<{ id: string; name: string }>, data: (id: string) => string): View {
  return {
    text: `Qual categoria você quis dizer com “${esc(shorten(term, 60))}”?`,
    keyboard: [...inRows(categories.map(({ id, name }) => button(shorten(name, 24), data(id)))), [MENU_BUTTON]],
  }
}

export function affordView(situation: CategorySituation, amount: number, month: MonthRef, now: Date): View {
  const { name, limit, spent, available, categoryId } = situation
  const keyboard = [[button(`Ver ${shorten(name, 24)}`, `bud:${categoryId}`)], [MENU_BUTTON]]
  if (limit === null || available === null) {
    return {
      text: lines(
        `${bold(name)} não tem limite definido.`,
        `Com ${money(amount)}, o gasto de ${inMonth(month, now)} iria de ${money(spent)} para ${money(spent + amount)}.`
      ),
      keyboard,
    }
  }
  const after = Math.round((available - amount) * 100) / 100
  const daysLeft = getMonthBoundaries(month.year, month.month)[1].getDate() - getBusinessToday(now).day + 1
  return {
    text: lines(
      after >= 0 ? `✅ ${bold(`Cabe em ${name}`)}` : `🔴 ${bold(`Passa do limite de ${name}`)}`,
      available >= 0 ? `Hoje restam ${money(available)} de ${money(limit)}.` : `O limite de ${money(limit)} já passou em ${money(-available)}.`,
      after >= 0
        ? `Depois de ${money(amount)}, sobram ${bold(money(after))} para ${plural(daysLeft, "dia", "dias")}.`
        : `Com ${money(amount)}, ficaria ${bold(money(-after))} acima.`
    ),
    keyboard,
  }
}

export async function showAfford(target: Target, userId: string, amount: number, subject: Subject, now: Date = new Date()) {
  const cents = Math.round(amount * 100)
  const choose = (id: string) => `aff:${cents}:${id}`
  if (subject.type === "options") return show(target, optionsView(subject.term, subject.categories, choose))

  // "200 de ifood": a regra de categoria do estabelecimento diz de qual orçamento sai.
  const category = subject.type === "category" ? subject.category : subject.type === "merchant" ? await suggestPersonalCategory(subject.term, userId) : null
  if (!category) {
    const [budgets, categories] = await Promise.all([loadBudgets(userId), loadCategories(userId)])
    const limited = budgets.map(({ categoryId, category: { name } }) => ({ id: categoryId, name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))
    return show(target, {
      text: `${money(amount)} em qual categoria?`,
      keyboard: [...inRows((limited.length > 0 ? limited : categories).map(({ id, name }) => button(shorten(name, 24), choose(id)))), [MENU_BUTTON]],
    })
  }
  const month = currentMonth(now)
  const [budgets, spending] = await Promise.all([loadBudgets(userId), loadMonth(userId, month, now, [category.id])])
  const limit = budgets.find(({ categoryId }) => categoryId === category.id)?.amount ?? null
  return show(target, affordView(categorySituation(spending.expenses, { categoryId: category.id, name: category.name, limit }, month, now), amount, month, now))
}

// ---------------------------------------------------------------------------
// Gasto por período, categoria e estabelecimento
// ---------------------------------------------------------------------------

/** "99" não pode casar com "Loja 1999". */
export function termMatcher(term: string): (description: string) => boolean {
  if (!/^\d+$/.test(term)) return searchMatcher(term)
  const digits = new RegExp(`(?:^|\\D)${term}(?:\\D|$)`)
  return description => digits.test(description)
}

const monthOf = ({ start, end }: Pick<Period, "start" | "end">): MonthRef | null => {
  const [first, last] = getMonthBoundaries(start.getFullYear(), start.getMonth() + 1)
  return first.getTime() === start.getTime() && last.getTime() === end.getTime()
    ? { year: start.getFullYear(), month: start.getMonth() + 1 }
    : null
}

function rangeText({ start, end }: Pick<Period, "start" | "end">): string {
  const short = (date: Date) => `${dayMonth(date)}${date.getFullYear() === getBusinessToday().year ? "" : `/${date.getFullYear()}`}`
  return toLocalDateString(start) === toLocalDateString(end) ? `em ${short(start)}` : `de ${short(start)} a ${short(end)}`
}

export function spendingView({
  title, period, spending, entries, breakdown, now, bankUpdate,
}: {
  title: string
  period: Period
  spending: PeriodSpending
  entries: SpendingEntry[]
  breakdown: "category" | "merchant" | "none"
  now: Date
  bankUpdate: string | null
}): View {
  const { recorded, scheduled } = calendarEntries(entries, spending.period, spending.window)
  const total = totalOf(recorded)
  const previous = totalOf(entriesBetween(entries, ...spending.window.previous))
  const [previousStart, previousEnd] = spending.window.previous
  const month = monthOf(period)
  const reference = month ? previousMonthText(month, spending, now) : rangeText({ start: previousStart, end: previousEnd })
  const purchases = latestFirst(recorded)
  const days = Math.round((period.end.getTime() - period.start.getTime()) / 86_400_000)
  const includesToday = period.end >= endOfBusinessToday(now)

  let groups: string[] = []
  if (breakdown === "category") {
    const totals = totalsByCategory(recorded)
    groups = [
      ...totals.slice(0, 6).map(({ categoryName, total: value }) => `${esc(categoryName)}: ${money(value)}`),
      ...(totals.length > 6 ? [`Outras ${totals.length - 6}: ${money(totals.slice(6).reduce((sum, { total: value }) => sum + value, 0))}`] : []),
    ]
  } else if (breakdown === "merchant") {
    const names = merchantNames(recorded)
    const totals = Array.from(groupEntries(recorded, merchantKey).entries())
      .map(([key, group]) => ({ name: names.get(key) ?? key, total: totalOf(group) }))
      .sort((a, b) => b.total - a.total)
    if (totals.length > 1) groups = totals.slice(0, 5).map(({ name, total: value }) => `${esc(shorten(name))}: ${money(value)}`)
  }
  const shown = purchases.slice(0, LIST_LIMIT - Math.min(groups.length, 7))

  return {
    text: lines(
      bold(`${title}, ${period.label}`),
      purchases.length === 0 ? "Nenhum gasto encontrado." : `${bold(money(total))} em ${plural(countPurchases(recorded), "compra", "compras")}`,
      // Menos de uma semana compara dias diferentes, como sábado e domingo com quinta e sexta.
      previous !== 0 && days >= 7 && comparisonText(total, previous, reference),
      scheduled !== 0 && `Agendado: mais ${money(scheduled)}`,
      "",
      ...groups,
      "",
      purchases.length > 0 && bold(groups.length > 0 ? "Mais recentes" : "Compras"),
      ...shown.map(purchaseLine),
      purchases.length > shown.length && `e mais ${purchases.length - shown.length}`,
      "",
      includesToday && bankUpdate && `<i>${esc(bankUpdate)}</i>`
    ),
    keyboard: [[MENU_BUTTON]],
  }
}

export async function showSpending(target: Target, userId: string, subject: Subject, period: Period | null, now: Date = new Date()) {
  const month = currentMonth(now)
  const wanted = period && monthOf(period)
  if (subject.type === "options") {
    const code = monthCode(wanted ?? month)
    return show(target, optionsView(subject.term, subject.categories, id => `cat:${id}:${code}`))
  }
  if (subject.type === "category" && (!period || wanted)) return showCategory(target, userId, subject.category.id, wanted ?? month, now)
  if (subject.type === "all" && (!period || wanted)) return showCategories(target, userId, wanted ?? month, now)

  const current: Period = period ?? { start: getMonthBoundaries(month.year, month.month)[0], end: getMonthBoundaries(month.year, month.month)[1], label: inMonth(month, now) }
  const [spending, bankUpdate] = await Promise.all([
    loadPeriod(userId, [current.start, current.end], now, subject.type === "category" ? [subject.category.id] : undefined),
    loadBankUpdate(userId, now),
  ])
  if (subject.type !== "merchant") {
    const title = subject.type === "category" ? subject.category.name : "Gastos"
    return show(target, spendingView({
      title, period: current, spending, entries: spending.expenses, now, bankUpdate, breakdown: subject.type === "all" ? "category" : "merchant",
    }))
  }

  const matches = termMatcher(subject.term)
  const entries = spending.expenses.filter(({ transaction }) => matches(transaction.description))
  const { recorded } = calendarEntries(entries, spending.period, spending.window)
  if (recorded.length === 0) return show(target, await lastSeenView(userId, subject.term, current, now))
  return show(target, spendingView({ title: `“${shorten(subject.term, 60)}”`, period: current, spending, entries, now, bankUpdate, breakdown: "merchant" }))
}

/** Nada no período: diz quando foi a última vez, em vez de só responder que não achou. */
async function lastSeenView(userId: string, term: string, period: Period, now: Date): Promise<View> {
  const today = todayAtNoon(now)
  const year = dayPeriod(new Date(today.getFullYear() - 1, today.getMonth(), today.getDate()), today, "últimos 12 meses")
  const { expenses } = await loadPeriod(userId, [year.start, year.end], now)
  const matches = termMatcher(term)
  const found = entriesBetween(expenses, year.start, year.end).filter(({ transaction }) => matches(transaction.description))
  const title = `“${esc(shorten(term, 60))}”`
  if (found.length === 0) {
    return {
      text: lines(`Não achei gasto com ${title} nos últimos 12 meses.`, "", "Para lançar uma despesa, mande o nome e o valor: “uber 23”."),
      keyboard: [[button("💬 O que posso perguntar", "help:0")], [MENU_BUTTON]],
    }
  }
  const purchases = latestFirst(found)
  return {
    text: lines(
      `Nenhum gasto com ${title} em: ${esc(period.label)}.`,
      `Nos últimos 12 meses: ${bold(money(totalOf(found)))} em ${plural(countPurchases(found), "compra", "compras")}.`,
      "",
      bold("Mais recentes"),
      ...purchases.slice(0, LAST_PURCHASES).map(purchaseLine)
    ),
    keyboard: [[MENU_BUTTON]],
  }
}

export async function showCategories(target: Target, userId: string, month: MonthRef, now: Date = new Date()) {
  const [spending, budgets, bankUpdate] = await Promise.all([loadMonth(userId, month, now), loadBudgets(userId), loadBankUpdate(userId, now)])
  const { recorded, scheduled } = calendarEntries(spending.expenses, spending.period, spending.window)
  const categories = totalsByCategory(recorded)
  const total = totalOf(recorded)
  const previous = totalOf(entriesBetween(spending.expenses, ...spending.window.previous))
  const isCurrent = isSameMonth(month, currentMonth(now))
  const limits = new Map(budgets.map(({ categoryId, amount }) => [categoryId, amount]))
  const code = monthCode(month)
  const [before, after] = [shiftMonthRef(month, -1), shiftMonthRef(month, 1)]
  return show(target, {
    text: lines(
      bold(`Gastos por categoria, ${inMonth(month, now)}`),
      categories.length === 0 ? "Nenhuma despesa neste mês." : `Total${isCurrent ? " até hoje" : ""}: ${bold(money(total))}`,
      previous !== 0 && categories.length > 0 && comparisonText(total, previous, previousMonthText(month, spending, now)),
      scheduled !== 0 && `Agendado até ${lastDayText(month)}: ${money(scheduled)}`,
      "",
      ...categories.map(({ categoryId, categoryName, total: value }) => {
        const limit = isCurrent ? limits.get(categoryId) : undefined
        const share = total > 0 && value > 0 ? ` (${Math.round((value / total) * 100)}%)` : ""
        return `${limit !== undefined && value > limit ? "🔴 " : ""}${bold(categoryName)}: ${money(value)}${share}`
      }),
      "",
      isCurrent && bankUpdate && `<i>${esc(bankUpdate)}</i>`
    ),
    keyboard: [
      ...inRows(categories.slice(0, 20).map(({ categoryId, categoryName }) => button(shorten(categoryName, 24), `cat:${categoryId}:${code}`))),
      [
        button(`◀ ${capitalize(MONTH_NAMES[before.month - 1])}`, `categories:${monthCode(before)}`),
        ...(isCurrent ? [] : [button(`${capitalize(MONTH_NAMES[after.month - 1])} ▶`, `categories:${monthCode(after)}`)]),
      ],
      [MENU_BUTTON],
    ],
  })
}

function pageButtons(offset: number, hasMore: boolean, data: (offset: number) => string): InlineKeyboardButton[][] {
  const row = [
    ...(offset > 0 ? [button("◀ Mais recentes", data(Math.max(0, offset - PAGE_SIZE)))] : []),
    ...(hasMore ? [button("Mais antigas ▶", data(offset + PAGE_SIZE))] : []),
  ]
  return row.length > 0 ? [row] : []
}

/** Compras de uma categoria no mês, com os valores que contam no total dela. */
export async function showCategoryPurchases(target: Target, userId: string, categoryId: string, month: MonthRef, offset: number, now: Date = new Date()) {
  const spending = await loadMonth(userId, month, now, categoryId === UNCATEGORIZED_ID ? undefined : [categoryId])
  const own = spending.expenses.filter(({ transaction }) => categoryOf(transaction).categoryId === categoryId)
  const purchases = latestFirst(calendarEntries(own, spending.period, spending.window).recorded)
  const code = monthCode(month)
  const name = own[0] ? categoryOf(own[0].transaction).categoryName : "Compras"
  return show(target, {
    text: lines(
      bold(`${name}, ${inMonth(month, now)}`),
      "",
      ...(purchases.length === 0 ? ["Nenhuma compra."] : purchases.slice(offset, offset + PAGE_SIZE).map(purchaseLine))
    ),
    keyboard: [
      ...pageButtons(offset, purchases.length > offset + PAGE_SIZE, next => `cl:${categoryId}:${code}:${next}`),
      [button("↩ Voltar", `cat:${categoryId}:${code}`), MENU_BUTTON],
    ],
  })
}

// ---------------------------------------------------------------------------
// Lançamentos
// ---------------------------------------------------------------------------

const LIST_SELECT = {
  id: true, description: true, amount: true, type: true, date: true, category: { select: { name: true } },
} as const

interface ListedTransaction {
  description: string
  amount: number
  type: string
  date: Date
  category: { name: string } | null
}

function transactionLine({ date, description, amount, type, category }: ListedTransaction): string {
  // Transferência segue o sinal gravado: a recebida entra.
  const sign = type === "INCOME" || (type === "TRANSFER" && amount > 0) ? "+" : ""
  const detail = type === "TRANSFER" ? "Transferência" : category?.name ?? (type === "EXPENSE" ? UNCATEGORIZED_NAME : null)
  return `${dayMonth(date)} ${esc(shorten(merchantLabel(description)))} ${sign}${money(Math.abs(amount))}${detail ? ` · ${esc(detail)}` : ""}`
}

export async function showTransactions(target: Target, userId: string, offset: number, now: Date = new Date()) {
  const rows = await prisma.transaction.findMany({
    // Parcelas e recorrentes já gravadas com data futura não são lançamentos recentes.
    where: { ...personal(userId), deletedAt: null, date: { lte: endOfBusinessToday(now) } },
    select: LIST_SELECT,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }, { id: "desc" }],
    skip: offset,
    take: PAGE_SIZE + 1,
  })
  const bankUpdate = offset === 0 ? await loadBankUpdate(userId, now) : null
  return show(target, {
    text: lines(
      bold(offset === 0 ? "Últimos lançamentos" : "Lançamentos anteriores"),
      "",
      ...(rows.length === 0 ? ["Nenhum lançamento encontrado."] : rows.slice(0, PAGE_SIZE).map(transactionLine)),
      "",
      bankUpdate && `<i>${esc(bankUpdate)}</i>`
    ),
    keyboard: [...pageButtons(offset, rows.length > PAGE_SIZE, next => `txns:${next}`), [MENU_BUTTON]],
  })
}

/** Busca por texto, categoria, valor ou período. */
export async function showList(
  target: Target,
  userId: string,
  { subject, period: wanted, amount, above = false, largest = false }: { subject: Subject; period: Period | null; amount: number | null; above?: boolean; largest?: boolean },
  now: Date = new Date()
) {
  // As maiores sem período são as do mês corrente.
  const month = currentMonth(now)
  const period = wanted ?? (largest ? monthPeriod(month.year, month.month, now) : null)
  if (!largest && subject.type === "all" && !period && amount === null) return showTransactions(target, userId, 0, now)
  if (subject.type === "options") return showSpending(target, userId, subject, period, now)
  if (!largest && subject.type === "category" && amount === null && (!period || monthOf(period))) {
    return showCategoryPurchases(target, userId, subject.category.id, (period && monthOf(period)) ?? currentMonth(now), 0, now)
  }
  // "Maiores gastos" e "gastos acima de 100" não incluem salário, transferência nem pagamento de fatura.
  const onlyExpenses = largest || above
  const today = endOfBusinessToday(now)
  const start = period?.start ?? new Date(today.getFullYear() - 1, today.getMonth(), today.getDate())
  const near = (value: number) => ({ gte: value - 0.005, lte: value + 0.005 })
  const rows = await prisma.transaction.findMany({
    where: {
      ...personal(userId),
      deletedAt: null,
      date: { gte: start, lte: period && period.end < today ? period.end : today },
      ...(subject.type === "category" && { categoryId: subject.category.id }),
      ...(onlyExpenses && { type: "EXPENSE", investmentTransaction: null }),
      ...(amount !== null && {
        OR: above ? [{ amount: { gte: amount } }, { amount: { lte: -amount } }] : [{ amount: near(amount) }, { amount: near(-amount) }],
      }),
    },
    select: LIST_SELECT,
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
  })
  const matches = subject.type === "merchant" ? termMatcher(subject.term) : () => true
  const found = rows.filter(({ description }) => matches(description) && !(onlyExpenses && isCardBillPayment(description)))
  if (largest) found.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
  const title = [
    largest && (subject.type === "all" ? "Maiores compras" : "Maiores compras:"),
    subject.type === "merchant" ? `“${shorten(subject.term, 60)}”` : subject.type === "category" ? subject.category.name : !largest && (above ? "Gastos" : "Lançamentos"),
    amount !== null && `${above ? "a partir de" : "de"} ${money(amount)}`,
  ].filter(Boolean).join(" ")
  return show(target, {
    text: lines(
      bold(`${title}, ${period?.label ?? "últimos 12 meses"}`),
      "",
      ...(found.length === 0 ? ["Nada encontrado."] : found.slice(0, LIST_LIMIT).map(transactionLine)),
      found.length > LIST_LIMIT && `e mais ${found.length - LIST_LIMIT}`
    ),
    keyboard: [[MENU_BUTTON]],
  })
}

// ---------------------------------------------------------------------------
// Resumo e receitas
// ---------------------------------------------------------------------------

export async function showSummary(target: Target, userId: string, month: MonthRef, now: Date = new Date()) {
  const [spending, budgets, bankUpdate] = await Promise.all([loadMonth(userId, month, now), loadBudgets(userId), loadBankUpdate(userId, now)])
  const { recorded, scheduled } = calendarEntries(spending.expenses, spending.period, spending.window)
  const receipts = calendarEntries(spending.incomes ?? [], spending.period, spending.window)
  const income = totalOf(receipts.recorded)
  // Partes que não se sobrepõem: somam o total de despesas.
  const parts = segmentsOf(recorded)
  const expense = parts.total
  const balance = Math.round((income - expense) * 100) / 100
  const previous = totalOf(entriesBetween(spending.expenses, ...spending.window.previous))
  const isCurrent = isSameMonth(month, currentMonth(now))
  const overview = budgetOverview(spending.expenses, budgets, month, now)
  const commitment = income > 0 ? Math.round((expense / income) * 100) : null
  const [before, after] = [shiftMonthRef(month, -1), shiftMonthRef(month, 1)]
  return show(target, {
    text: lines(
      bold(`Resumo de ${inMonth(month, now)}${isCurrent ? " até hoje" : ""}`),
      `Receitas: ${money(income)}`,
      `Despesas: ${money(expense)}`,
      balance < 0 ? `Falta: ${bold(money(-balance))}` : `Sobra: ${bold(money(balance))}`,
      previous !== 0 && `Gasto ${comparisonText(expense, previous, previousMonthText(month, spending, now))}`,
      scheduled !== 0 && `Agendado até ${lastDayText(month)}: ${money(scheduled)}`,
      receipts.scheduled !== 0 && `A receber até ${lastDayText(month)}: ${money(receipts.scheduled)}`,
      "",
      commitment !== null && `${commitment < 70 ? "🟢" : commitment <= 90 ? "🟡" : "🔴"} As despesas usam ${commitment}% das receitas`,
      "",
      expense !== 0 && bold("Do que é feito o gasto"),
      expense !== 0 && `Fixas: ${money(parts.fixed)}`,
      expense !== 0 && `Parcelas de compras anteriores: ${money(parts.inheritedInstallments)}`,
      parts.debtCost !== 0 && `Juros: ${money(parts.debtCost)}`,
      expense !== 0 && `Dia a dia: ${money(parts.current)}`,
      "",
      isCurrent && overview.items.length > 0 && `Livre nos orçamentos: ${bold(money(overview.free))}`,
      isCurrent && overview.over.length > 0 && `Acima do limite: ${overview.over.map(({ name }) => esc(name)).join(", ")}`,
      "",
      isCurrent && bankUpdate && `<i>${esc(bankUpdate)}</i>`
    ),
    keyboard: [
      [button("🏷️ Por categoria", `categories:${monthCode(month)}`), ...(isCurrent ? [button("📊 Orçamentos", "bud:0")] : [])],
      [
        button(`◀ ${capitalize(MONTH_NAMES[before.month - 1])}`, `summary:${monthCode(before)}`),
        ...(isCurrent ? [] : [button(`${capitalize(MONTH_NAMES[after.month - 1])} ▶`, `summary:${monthCode(after)}`)]),
      ],
      [MENU_BUTTON],
    ],
  })
}

export async function showIncome(target: Target, userId: string, period: Period | null, now: Date = new Date()) {
  const month = currentMonth(now)
  const [start, end] = getMonthBoundaries(month.year, month.month)
  const current = period ?? { start, end, label: inMonth(month, now) }
  const spending = await loadPeriod(userId, [current.start, current.end], now)
  const { recorded, scheduled } = calendarEntries(spending.incomes ?? [], spending.period, spending.window)
  const rows = [...recorded].sort((a, b) => b.transaction.date.getTime() - a.transaction.date.getTime())
  return show(target, {
    text: lines(
      bold(`Receitas, ${current.label}`),
      rows.length === 0 ? "Nenhuma receita registrada." : bold(money(totalOf(recorded))),
      scheduled !== 0 && `A receber: ${money(scheduled)}`,
      "",
      ...rows.slice(0, LIST_LIMIT).map(({ transaction, amount }) =>
        `${dayMonth(transaction.date)} ${esc(shorten(merchantLabel(transaction.description)))} ${money(amount)}`),
      rows.length > LIST_LIMIT && `e mais ${rows.length - LIST_LIMIT}`
    ),
    keyboard: [[button("📈 Resumo do mês", "summary:0")], [MENU_BUTTON]],
  })
}

// ---------------------------------------------------------------------------
// Faturas e vencimentos
// ---------------------------------------------------------------------------

const BILL_STATUS: Record<CardStatement["status"], string> = {
  open: "em aberto", closed: "fechada", partial: "paga em parte", paid: "paga",
}

const BILL_PAYMENT_NOTE = "Não lancei nada: pagamento de fatura não é despesa nova, porque as compras do cartão já contam."

export async function showBills(target: Target, userId: string, { isPayment = false } = {}) {
  const [cards, origins] = await Promise.all([
    loadCardLines(personalContext(userId)),
    prisma.origin.findMany({ where: { ...personal(userId), type: "CREDIT_CARD" }, select: { id: true, name: true } }),
  ])
  const ids = new Map(origins.map(({ id, name }) => [name, id]))
  const inUse = cards.filter(card => card.inUse && card.bill)
  return show(target, {
    text: lines(
      isPayment && BILL_PAYMENT_NOTE,
      "",
      bold("Faturas"),
      ...(inUse.length === 0 ? ["Nenhum cartão em uso."] : []),
      ...inUse.flatMap(({ name, bill }) => [
        "",
        `💳 ${bold(cardName(name))}${bill!.status ? `, ${BILL_STATUS[bill!.status]}` : ""}`,
        bill!.totalCents === null ? "Ainda sem valor para esta fatura." : `${bold(money(bill!.totalCents / 100))}${bill!.status === "open" ? " até agora" : ""}`,
        [bill!.closingDate && `Fecha ${dayMonth(bill!.closingDate)}`, bill!.dueDate && `${bill!.closingDate ? "vence" : "Vence"} ${dayMonth(bill!.dueDate)}`].filter(Boolean).join(", "),
      ])
    ),
    keyboard: [
      ...inRows(inUse.flatMap(({ name }) => (ids.has(name) ? [button(`💳 ${shorten(cardName(name), 20)}`, `bill:${ids.get(name)}`)] : []))),
      [button("📅 A vencer", "due:0"), MENU_BUTTON],
    ],
  })
}

export async function showBill(
  target: Target,
  userId: string,
  card: string,
  { month = null, isPayment = false }: { month?: MonthRef | null; isPayment?: boolean } = {}
) {
  const response = await loadStatements(personalContext(userId), month?.year ?? null, month?.month ?? null, card)
  if (!response) return show(target, { text: "Cartão não encontrado.", keyboard: [[button("💳 Faturas", "bills:0")], [MENU_BUTTON]] })
  const { statement, period } = response
  const title = `Fatura ${cardName(card)}${period ? `, vencimento em ${monthLabel(period.year, period.month)}` : ""}`
  const keyboard = [[button("💳 Todas as faturas", "bills:0"), MENU_BUTTON]]
  const note = isPayment && BILL_PAYMENT_NOTE
  if (!statement) return show(target, { text: lines(note, "", bold(title), "Ainda não há dados desta fatura."), keyboard })

  const groups = new Map<string, number>()
  for (const { category, cents, kind } of statement.items) {
    const name = kind === "interest" || kind === "fee" ? "Juros e tarifas" : category ?? UNCATEGORIZED_NAME
    groups.set(name, (groups.get(name) ?? 0) + cents)
  }
  const top = Array.from(groups.entries()).filter(([, cents]) => cents > 0).sort((a, b) => b[1] - a[1])
  const recent = statement.items
    .filter(({ date, kind }) => date && (kind === "purchase" || kind === "installment"))
    .sort((a, b) => b.date!.localeCompare(a.date!))
    .slice(0, LAST_PURCHASES)
  return show(target, {
    text: lines(
      note,
      "",
      bold(title),
      `${bold(money(statement.totalCents / 100))}${statement.status === "open" ? " até agora" : `, ${BILL_STATUS[statement.status]}`}`,
      [statement.closingDate && `Fecha ${dayMonth(statement.closingDate)}`, `${statement.closingDate ? "vence" : "Vence"} ${dayMonth(statement.dueDate)}`].filter(Boolean).join(", "),
      statement.source === "estimate" && "<i>Estimativa pelas compras registradas.</i>",
      "",
      top.length > 0 && bold("Por categoria"),
      ...top.slice(0, 5).map(([name, cents]) => `${esc(name)}: ${money(cents / 100)}`),
      "",
      recent.length > 0 && bold("Compras mais recentes"),
      ...recent.map(({ date, description, cents, installment }) =>
        `${dayMonth(date!)} ${esc(shorten(merchantLabel(description)))}${installment ? ` ${installment.current}/${installment.total}` : ""} ${money(cents / 100)}`)
    ),
    keyboard,
  })
}

/** "Fatura de novembro", sem dizer o cartão: a de cada um com esse vencimento. */
export async function showBillsOfMonth(target: Target, userId: string, month: MonthRef, isPayment: boolean, now: Date = new Date()) {
  const cards = await prisma.origin.findMany({
    where: { ...personal(userId), type: "CREDIT_CARD" }, select: { id: true, name: true }, orderBy: { name: "asc" },
  })
  const bills = await Promise.all(cards.map(async card => ({
    ...card, statement: (await loadStatements(personalContext(userId), month.year, month.month, card.name))?.statement ?? null,
  })))
  return show(target, {
    text: lines(
      isPayment && BILL_PAYMENT_NOTE,
      "",
      bold(`Faturas com vencimento em ${inMonth(month, now)}`),
      cards.length === 0 && "Nenhum cartão cadastrado.",
      ...bills.flatMap(({ name, statement }) => [
        "",
        `💳 ${bold(cardName(name))}${statement ? `, ${BILL_STATUS[statement.status]}` : ""}`,
        statement ? `${bold(money(statement.totalCents / 100))}, vencimento em ${dayMonth(statement.dueDate)}` : "Não há dados desta fatura.",
      ])
    ),
    keyboard: [[button("💳 Faturas em aberto", "bills:0"), MENU_BUTTON]],
  })
}

/** Botão da lista de faturas. */
export async function showBillById(target: Target, userId: string, originId: string) {
  const origin = await prisma.origin.findFirst({ where: { id: originId, ...personal(userId), type: "CREDIT_CARD" }, select: { name: true } })
  return origin ? showBill(target, userId, origin.name) : showBills(target, userId)
}

function upcomingEnd(range: UpcomingRange, today: Date): Date {
  const [year, month, day] = [today.getFullYear(), today.getMonth(), today.getDate()]
  if (range === "month") return new Date(year, month + 1, 0, 12)
  if (range === "nextMonth") return new Date(year, month + 2, 0, 12)
  return new Date(year, month, day + range, 12)
}

export async function showUpcoming(target: Target, userId: string, range: UpcomingRange, now: Date = new Date()) {
  const data = await loadCommitments(personalContext(userId))
  const today = todayAtNoon(now)
  const from = toLocalDateString(today)
  const until = toLocalDateString(upcomingEnd(range, today))
  const end = upcomingEnd(range, today)
  const months: string[] = []
  for (let month = new Date(today.getFullYear(), today.getMonth(), 1); month <= end; month = new Date(month.getFullYear(), month.getMonth() + 1, 1)) {
    months.push(toLocalDateString(month).slice(0, 7))
  }
  const groups = groupByDue(months.flatMap(month => monthItems(data, month, from)), from)
  const next = [...groups.nextDays, ...groups.later].filter(({ date }) => date <= until).sort((a, b) => a.date.localeCompare(b.date))
  const bills = (data.forecast?.cashBills ?? []).filter(({ date }) => date >= from && date <= until).sort((a, b) => a.date.localeCompare(b.date))
  const line = ({ date, description, amount, parcelNumber, source }: MonthItem) => {
    const parcel = parcelNumber && source.type === "installment" ? ` ${parcelNumber}/${source.item.totalInstallments}` : ""
    return `${dayMonth(date)} ${esc(shorten(merchantName(description)))}${parcel} ${money(amount)}`
  }
  const sum = (items: Array<{ amount: number }>) => items.reduce((cents, { amount }) => cents + Math.round(amount * 100), 0) / 100
  return show(target, {
    text: lines(
      bold(until === from ? "A vencer hoje" : `A vencer até ${dayMonth(until)}`),
      next.length === 0 ? "Nenhuma conta, assinatura ou parcela prevista." : `${bold(money(sum(next)))} em ${plural(next.length, "compromisso", "compromissos")}`,
      "",
      ...next.slice(0, 20).map(line),
      next.length > 20 && `e mais ${next.length - 20}`,
      "",
      bills.length > 0 && bold("Faturas previstas"),
      ...bills.map(({ card, date, amount }) => `${dayMonth(date)} ${esc(cardName(card))} ${money(amount)}`),
      "",
      groups.overdue.length > 0 && bold("Esperado, ainda não apareceu"),
      ...groups.overdue.slice(0, 8).map(line),
      "",
      bills.length > 0 && "<i>Parcelas e assinaturas no cartão também estão na fatura.</i>"
    ),
    keyboard: [[button("💳 Faturas", "bills:0"), MENU_BUTTON]],
  })
}
