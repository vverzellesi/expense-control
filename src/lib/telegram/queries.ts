import prisma from "@/lib/db"
import { getBusinessToday, getMonthBoundaries } from "@/lib/date-utils"
import { loadSpending } from "@/lib/spending-data"
import { segmentsOf, totalOf, totalsByCategory } from "@/lib/spending"
import { formatCurrency } from "@/lib/utils"
import { sendMessage, type InlineKeyboardButton } from "./client"

export async function handleSummaryQuery(chatId: number, userId: string) {
  const { year, month } = getBusinessToday()
  const [monthStart, monthEnd] = getMonthBoundaries(year, month)
  const ledger = await loadSpending({ userId, ownerFilter: { userId } }, monthStart, monthEnd)

  const income = totalOf(ledger.incomes)
  const expense = totalOf(ledger.expenses)
  // Partes que não se sobrepõem: somam o total de despesas.
  const parts = segmentsOf(ledger.expenses)
  const balance = income - expense
  const available = income - expense

  // Get total budget
  const budgets = await prisma.budget.findMany({
    where: { userId, isActive: true },
  })
  const totalBudget = budgets.reduce((sum, b) => sum + b.amount, 0)

  const monthName = monthStart.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })

  const lines = [
    `📊 Resumo - ${monthName}`,
    "",
    `Receitas:  ${formatCurrency(income)}`,
    `Despesas:  ${formatCurrency(expense)}`,
    `Saldo:     ${formatCurrency(balance)}`,
  ]

  // Financial health section (only when there's income)
  if (income > 0) {
    const commitmentPct = Math.round((expense / income) * 100)
    const indicator = commitmentPct < 70 ? "🟢" : commitmentPct <= 90 ? "🟡" : "🔴"

    lines.push("")
    lines.push(`${indicator} Comprometimento: ${commitmentPct}%`)
    lines.push(`🔒 Fixas:      ${formatCurrency(parts.fixed)}`)
    lines.push(`📦 Parcelas:   ${formatCurrency(parts.inheritedInstallments)}`)
    if (parts.debtCost !== 0) lines.push(`💳 Juros:      ${formatCurrency(parts.debtCost)}`)
    lines.push(`🛒 Variável:   ${formatCurrency(parts.current)}`)
    lines.push(`💰 Sobra:      ${formatCurrency(available)}`)
  }

  if (totalBudget > 0) {
    const pct = Math.round((expense / totalBudget) * 100)
    const filled = Math.round(pct / 10)
    const bar = "█".repeat(Math.min(filled, 10)) + "░".repeat(Math.max(10 - filled, 0))
    lines.push("")
    lines.push(`Orçamento: ${formatCurrency(totalBudget)}`)
    lines.push(`Usado:     ${pct}% ${bar}`)
  }

  return sendMessage(chatId, lines.join("\n"), {
    reply_markup: {
      inline_keyboard: [[{ text: "🔙 Menu", callback_data: "menu:0" }]],
    },
  })
}

export async function handleCategoryQuery(chatId: number, userId: string) {
  const { year, month } = getBusinessToday()
  const [monthStart, monthEnd] = getMonthBoundaries(year, month)
  const ledger = await loadSpending({ userId, ownerFilter: { userId } }, monthStart, monthEnd)

  const categories = totalsByCategory(ledger.expenses)

  // Fetch budgets
  const budgets = await prisma.budget.findMany({
    where: { userId, isActive: true },
    include: { category: true },
  })
  const budgetMap = new Map(budgets.map(b => [b.categoryId, b.amount]))

  const monthName = monthStart.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })

  const lines = [`🏷️ Gastos por categoria - ${monthName}`, ""]

  for (const { categoryId: catId, categoryName: name, total } of categories) {
    const budget = budgetMap.get(catId)
    if (budget) {
      const pct = Math.round((total / budget) * 100)
      const warning = pct >= 100 ? " ⚠️" : ""
      lines.push(`${name}: ${formatCurrency(total)} / ${formatCurrency(budget)} (${pct}%)${warning}`)
    } else {
      lines.push(`${name}: ${formatCurrency(total)}`)
    }
  }

  if (categories.length === 0) {
    lines.push("Nenhuma despesa neste mês.")
  }

  return sendMessage(chatId, lines.join("\n"), {
    reply_markup: {
      inline_keyboard: [[{ text: "🔙 Menu", callback_data: "menu:0" }]],
    },
  })
}

export async function handleTransactionsQuery(
  chatId: number,
  userId: string,
  offset: number = 0
) {
  const limit = 10
  const transactions = await prisma.transaction.findMany({
    where: {
      userId,
      deletedAt: null,
    },
    include: { category: true },
    orderBy: { date: "desc" },
    skip: offset,
    take: limit + 1, // Fetch one extra to check if there are more
  })

  const hasMore = transactions.length > limit
  const display = transactions.slice(0, limit)

  const lines = [`📋 ${offset === 0 ? "Últimas" : "Mais"} transações`, ""]

  for (const t of display) {
    const date = new Date(t.date).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "2-digit",
    })
    const sign = t.type === "INCOME" ? "+" : "-"
    const amount = formatCurrency(Math.abs(t.amount))
    const cat = t.category?.name || ""
    lines.push(`${date} ${t.description.substring(0, 25)}  ${sign}${amount}  ${cat}`)
  }

  if (display.length === 0) {
    lines.push("Nenhuma transação encontrada.")
  }

  const keyboard: InlineKeyboardButton[][] = []
  const navRow: InlineKeyboardButton[] = []
  if (offset > 0) {
    navRow.push({ text: "⬅️ Anteriores", callback_data: `txns:${Math.max(0, offset - limit)}` })
  }
  if (hasMore) {
    navRow.push({ text: "➡️ Próximas", callback_data: `txns:${offset + limit}` })
  }
  if (navRow.length > 0) keyboard.push(navRow)
  keyboard.push([{ text: "🔙 Menu", callback_data: "menu:0" }])

  return sendMessage(chatId, lines.join("\n"), {
    reply_markup: { inline_keyboard: keyboard },
  })
}
