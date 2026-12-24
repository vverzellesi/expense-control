/** Lançamento de despesa e receita por mensagem. Nada é gravado sem confirmação. */
import prisma from "@/lib/db"
import { findDuplicate } from "@/lib/dedup"
import { merchantLabel } from "@/lib/merchant-display"
import { formatDate } from "@/lib/utils"
import { categorySituation } from "./budget"
import type { InlineKeyboardButton } from "./client"
import { currentMonth, loadBudgets, loadCategories, loadMonth, personal, suggestPersonalCategory } from "./data"
import { fold, squeeze, type ParsedExpense } from "./parser"
import { bold, button, dayMonth, esc, inRows, lines, money, shorten, show, type Target } from "./view"

export const ENTRY_ORIGIN = "Telegram"
export const PENDING_TTL_MS = 30 * 60 * 1000
/** Depois disso o lançamento só é apagado pelo app. */
const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000
/** O banco costuma datar a compra até alguns dias depois. */
const BANK_MATCH_DAYS = 3

type EntryKind = "EXPENSE" | "INCOME"

interface EntryPayload {
  description: string
  amount: number
  date: string
  categoryId: string | null
  categoryName: string
  /** Ausentes nas pendências gravadas antes destes campos existirem. */
  kind?: EntryKind
  categorySource?: "rule" | "manual" | null
  /** Outros valores possíveis para a mesma mensagem, até a pessoa escolher. */
  options?: Array<{ description: string; amount: number }>
}

/** Aviso curto que aparece sobre a conversa, sem mudar a mensagem. */
export type Toast = string | void

export const ALREADY_DONE = "Este item já foi processado ou expirou."
const EXPIRED = "Este lançamento expirou. Envie de novo."

const signed = ({ kind = "EXPENSE", amount }: Pick<EntryPayload, "kind" | "amount">) =>
  kind === "INCOME" ? Math.abs(amount) : -Math.abs(amount)

const entryLines = ({ description, amount, date, categoryName }: EntryPayload) => [
  `📝 ${esc(description)}`,
  `💰 ${money(amount)}`,
  `📅 ${formatDate(new Date(date))}`,
  `🏷️ ${esc(categoryName)}`,
]

/** Compra que o banco já trouxe com o mesmo valor em data próxima. */
async function findBankMatch(userId: string, payload: EntryPayload) {
  const amount = signed(payload)
  const date = new Date(payload.date).getTime()
  return prisma.transaction.findFirst({
    where: {
      ...personal(userId),
      deletedAt: null,
      pluggyLinks: { some: {} },
      amount: { gte: amount - 0.005, lte: amount + 0.005 },
      date: { gte: new Date(date - BANK_MATCH_DAYS * DAY_MS), lte: new Date(date + BANK_MATCH_DAYS * DAY_MS) },
    },
    select: { description: true, date: true, amount: true },
    orderBy: { date: "desc" },
  })
}

/** "Mercado: restam R$ 312,00 de R$ 1.200,00". null quando não há limite ou não é deste mês. */
async function budgetLine(userId: string, payload: EntryPayload, included: boolean, now: Date): Promise<string | null> {
  const { categoryId, categoryName, kind = "EXPENSE", amount } = payload
  const month = currentMonth(now)
  const date = new Date(payload.date)
  if (!categoryId || kind !== "EXPENSE" || date.getFullYear() !== month.year || date.getMonth() + 1 !== month.month) return null
  const limit = (await loadBudgets(userId)).find(budget => budget.categoryId === categoryId)?.amount
  if (limit === undefined) return null
  const { expenses } = await loadMonth(userId, month, now, [categoryId])
  const { available } = categorySituation(expenses, { categoryId, name: categoryName, limit }, month, now)
  const left = Math.round((available! - (included ? 0 : amount)) * 100) / 100
  const lead = included ? "" : "Com esta despesa, "
  const text = left >= 0 ? `restam ${money(left)} de ${money(limit)}` : `passa ${money(-left)} do limite de ${money(limit)}`
  return `📊 ${lead}${esc(categoryName)} ${text}`
}

async function entryView(userId: string, pendingId: string, payload: EntryPayload, now: Date) {
  const [budget, match, connected, categories] = await Promise.all([
    budgetLine(userId, payload, false, now),
    findBankMatch(userId, payload),
    prisma.pluggyAccountLink.count({ where: { userId, enabled: true } }),
    loadCategories(userId),
  ])
  // "Mercado 200" pode ser pergunta: o nome é igual ao de uma categoria.
  const asked = categories.find(({ name }) => squeeze(fold(name)) === squeeze(fold(payload.description)))
  return {
    text: lines(
      bold(payload.kind === "INCOME" ? "Nova receita" : "Nova despesa"),
      ...entryLines(payload),
      "",
      budget,
      "",
      match
        ? `⚠️ O banco já trouxe ${bold(shorten(merchantLabel(match.description)))}, ${money(Math.abs(match.amount))}, em ${dayMonth(match.date)}. Se for o mesmo lançamento, cancele.`
        : connected > 0 && "<i>O que passa pela conta ou pelo cartão conectado chega sozinho pelo banco. Lance aqui só o que ele não mostra, como dinheiro.</i>"
    ),
    keyboard: [
      [button("✅ Confirmar", `confirm:${pendingId}`), button("🏷️ Categoria", `change_cat:${pendingId}`)],
      ...(asked ? [[button(`📊 Era uma consulta sobre ${shorten(asked.name, 20)}`, `cq:${pendingId}:${asked.id}`)]] : []),
      [
        button(payload.kind === "INCOME" ? "🔁 É despesa" : "🔁 É receita", `kind:${pendingId}:${payload.kind === "INCOME" ? "EXPENSE" : "INCOME"}`),
        button("❌ Cancelar", `cancel:${pendingId}`),
      ],
    ],
  }
}

async function withSuggestion(userId: string, payload: EntryPayload, { description, amount }: { description: string; amount: number }): Promise<EntryPayload> {
  const suggested = await suggestPersonalCategory(description, userId)
  return {
    ...payload,
    description,
    amount,
    categoryId: suggested?.id ?? null,
    categoryName: suggested?.name ?? "Sem categoria",
    categorySource: suggested ? "rule" : null,
    options: undefined,
  }
}

export async function startEntry(target: Target, userId: string, kind: EntryKind, options: ParsedExpense[], now: Date = new Date()) {
  const [first] = options
  const blankPayload: EntryPayload = {
    description: first.description, amount: first.amount, date: first.date.toISOString(), categoryId: null, categoryName: "Sem categoria", kind,
  }
  const payload: EntryPayload =
    options.length > 1
      ? { ...blankPayload, options: options.map(({ description, amount }) => ({ description, amount })) }
      : await withSuggestion(userId, blankPayload, first)
  const pending = await prisma.telegramPendingImport.create({
    data: {
      userId,
      chatId: String(target.chatId),
      payload: JSON.stringify(payload),
      origin: ENTRY_ORIGIN,
      expiresAt: new Date(now.getTime() + PENDING_TTL_MS),
    },
  })
  if (options.length === 1) return show(target, await entryView(userId, pending.id, payload, now))
  return show(target, {
    text: "Qual é o valor?",
    keyboard: [
      ...options.map(({ description, amount }, i) => [button(`${money(amount)} · ${shorten(description, 30)}`, `amt:${pending.id}:${i}`)]),
      [button("❌ Cancelar", `cancel:${pending.id}`)],
    ],
  })
}

async function loadPending(userId: string, id: string, now: Date): Promise<EntryPayload | "expired" | null> {
  const pending = await prisma.telegramPendingImport.findFirst({ where: { id, userId } })
  if (!pending) return null
  if (pending.expiresAt < now) {
    await prisma.telegramPendingImport.deleteMany({ where: { id, userId } })
    return "expired"
  }
  return JSON.parse(pending.payload) as EntryPayload
}

export async function confirmEntry(target: Target, userId: string, pendingId: string, force = false, now: Date = new Date()): Promise<Toast> {
  const payload = await loadPending(userId, pendingId, now)
  if (payload === null) return ALREADY_DONE
  if (payload === "expired") {
    await show(target, { text: EXPIRED })
    return
  }
  if (payload.options) return "Escolha o valor primeiro."
  const { description, kind = "EXPENSE" } = payload
  const date = new Date(payload.date)
  const amount = signed(payload)

  if (!force && (await findDuplicate({ userId, description, amount, date }))) {
    await show(target, {
      text: lines(bold("Já existe um lançamento igual"), ...entryLines(payload), "", "Mesmo nome, valor e dia. Se for outra compra, pode lançar."),
      keyboard: [[button("Lançar mesmo assim", `force:${pendingId}`), button("❌ Cancelar", `cancel:${pendingId}`)]],
    })
    return
  }

  const category = payload.categoryId
    ? await prisma.category.findFirst({ where: { id: payload.categoryId, ...personal(userId) }, select: { id: true, name: true } })
    : null
  // Apagar a pendência e gravar juntos: dois toques gravam uma vez, e uma falha não perde o lançamento.
  const created = await prisma.$transaction(async tx => {
    const { count } = await tx.telegramPendingImport.deleteMany({ where: { id: pendingId, userId } })
    if (count === 0) return null
    return tx.transaction.create({
      data: {
        userId,
        description,
        amount,
        date,
        type: kind,
        origin: ENTRY_ORIGIN,
        categoryId: category?.id ?? null,
        categorySource: category ? payload.categorySource ?? null : null,
        isFixed: false,
        isInstallment: false,
      },
      select: { id: true },
    })
  })
  if (!created) return ALREADY_DONE

  const saved: EntryPayload = { ...payload, categoryId: category?.id ?? null, categoryName: category?.name ?? "Sem categoria" }
  // O lançamento já está gravado: a linha do orçamento não pode transformar o sucesso em erro.
  const budget = await budgetLine(userId, saved, true, now).catch(() => null)
  await show(target, {
    text: lines(bold(kind === "INCOME" ? "✅ Receita registrada" : "✅ Despesa registrada"), ...entryLines(saved), "", budget),
    keyboard: [
      [button("↩ Desfazer", `undo:${created.id}`), button("🏷️ Categoria", `rc:${created.id}`)],
      [button("🏠 Menu", "menu:new")],
    ],
  })
  return "Registrado"
}

export async function cancelPending(target: Target, userId: string, pendingId: string, text = "Cancelado. Nada foi gravado."): Promise<Toast> {
  // Botões antigos mandam "0", sem a pendência.
  if (pendingId && pendingId !== "0") {
    const { count } = await prisma.telegramPendingImport.deleteMany({ where: { id: pendingId, userId } })
    if (count === 0) return ALREADY_DONE
  }
  await show(target, { text })
}

const categoryRows = (categories: Array<{ id: string; name: string }>, data: (id: string) => string): InlineKeyboardButton[][] =>
  inRows(categories.map(({ id, name }) => button(shorten(name, 24), data(id))))

export async function chooseEntryCategory(target: Target, userId: string, pendingId: string, now: Date = new Date()): Promise<Toast> {
  const [payload, categories] = await Promise.all([loadPending(userId, pendingId, now), loadCategories(userId)])
  if (payload === null) return ALREADY_DONE
  await show(target, payload === "expired" ? { text: EXPIRED } : {
    text: lines(bold("Qual categoria?"), `📝 ${esc(payload.description)}`, `💰 ${money(payload.amount)}`),
    keyboard: [...categoryRows(categories, id => `set_cat:${pendingId}:${id}`), [button("❌ Cancelar", `cancel:${pendingId}`)]],
  })
}

/** Muda a pendência e mostra a confirmação de novo. change devolve um aviso quando não dá. */
async function updateEntry(
  target: Target,
  userId: string,
  pendingId: string,
  change: (payload: EntryPayload) => Promise<EntryPayload | string>,
  now: Date
): Promise<Toast> {
  const payload = await loadPending(userId, pendingId, now)
  if (payload === null) return ALREADY_DONE
  if (payload === "expired") {
    await show(target, { text: EXPIRED })
    return
  }
  const next = await change(payload)
  if (typeof next === "string") return next
  const { count } = await prisma.telegramPendingImport.updateMany({
    where: { id: pendingId, userId },
    data: { payload: JSON.stringify(next), expiresAt: new Date(now.getTime() + PENDING_TTL_MS) },
  })
  if (count === 0) return ALREADY_DONE
  await show(target, await entryView(userId, pendingId, next, now))
}

export const setEntryCategory = (target: Target, userId: string, pendingId: string, categoryId: string, now: Date = new Date()) =>
  updateEntry(target, userId, pendingId, async payload => {
    const category = await prisma.category.findFirst({ where: { id: categoryId, ...personal(userId) }, select: { id: true, name: true } })
    return category ? { ...payload, categoryId: category.id, categoryName: category.name, categorySource: "manual" } : "Categoria não encontrada."
  }, now)

export const setEntryKind = (target: Target, userId: string, pendingId: string, kind: string, now: Date = new Date()) =>
  updateEntry(target, userId, pendingId, async payload => ({ ...payload, kind: kind === "INCOME" ? "INCOME" : "EXPENSE" }), now)

export const setEntryAmount = (target: Target, userId: string, pendingId: string, index: number, now: Date = new Date()) =>
  updateEntry(target, userId, pendingId, async payload => {
    const option = payload.options?.[index]
    return option ? withSuggestion(userId, payload, option) : ALREADY_DONE
  }, now)

// ---------------------------------------------------------------------------
// Depois de gravado
// ---------------------------------------------------------------------------

/** Só o que nasceu no bot, é de quem pediu e não foi ligado a um registro do banco. */
const ownEntry = (userId: string, now: Date) => ({
  ...personal(userId),
  origin: ENTRY_ORIGIN,
  deletedAt: null,
  createdAt: { gte: new Date(now.getTime() - UNDO_WINDOW_MS) },
  pluggyLinks: { none: {} },
})

export async function undoEntry(target: Target, userId: string, transactionId: string, now: Date = new Date()): Promise<Toast> {
  const where = { id: transactionId, ...ownEntry(userId, now) }
  const transaction = await prisma.transaction.findFirst({ where, select: { description: true, amount: true } })
  if (!transaction) return "Não dá mais para desfazer por aqui. Use o app."
  const { count } = await prisma.transaction.updateMany({ where, data: { deletedAt: now } })
  if (count === 0) return ALREADY_DONE
  await show(target, {
    text: `↩ Desfeito: ${esc(transaction.description)}, ${money(Math.abs(transaction.amount))}. O lançamento foi para a lixeira do app.`,
    keyboard: [[button("🏠 Menu", "menu:new")]],
  })
  return "Desfeito"
}

export async function offerUndo(target: Target, userId: string, now: Date = new Date()) {
  const last = await prisma.transaction.findFirst({
    where: ownEntry(userId, now),
    select: { id: true, description: true, amount: true, date: true },
    orderBy: { createdAt: "desc" },
  })
  if (!last) return show(target, { text: "Não há lançamento feito por aqui nas últimas 24 horas." })
  return show(target, {
    text: `Desfazer ${bold(last.description)}, ${money(Math.abs(last.amount))}, de ${dayMonth(last.date)}?`,
    keyboard: [[button("↩ Desfazer", `undo:${last.id}`), button("Manter", "keep:0")]],
  })
}

export async function chooseSavedCategory(target: Target, userId: string, transactionId: string, now: Date = new Date()): Promise<Toast> {
  const [transaction, categories] = await Promise.all([
    prisma.transaction.findFirst({ where: { id: transactionId, ...ownEntry(userId, now) }, select: { description: true, amount: true } }),
    loadCategories(userId),
  ])
  if (!transaction) return "Não dá mais para mudar por aqui. Use o app."
  await show(target, {
    text: lines(bold("Qual categoria?"), `📝 ${esc(transaction.description)}`, `💰 ${money(Math.abs(transaction.amount))}`),
    keyboard: categoryRows(categories, id => `rs:${transactionId}:${id}`),
  })
}

export async function setSavedCategory(target: Target, userId: string, transactionId: string, categoryId: string, now: Date = new Date()): Promise<Toast> {
  const where = { id: transactionId, ...ownEntry(userId, now) }
  const [transaction, category] = await Promise.all([
    prisma.transaction.findFirst({ where, select: { description: true, amount: true, date: true, type: true } }),
    prisma.category.findFirst({ where: { id: categoryId, ...personal(userId) }, select: { id: true, name: true } }),
  ])
  if (!transaction || !category) return "Não dá mais para mudar por aqui. Use o app."
  const { count } = await prisma.transaction.updateMany({
    where,
    data: { categoryId: category.id, categorySource: "manual", categoryTagId: null },
  })
  if (count === 0) return ALREADY_DONE
  const payload: EntryPayload = {
    description: transaction.description,
    amount: Math.abs(transaction.amount),
    date: transaction.date.toISOString(),
    categoryId: category.id,
    categoryName: category.name,
    kind: transaction.type === "INCOME" ? "INCOME" : "EXPENSE",
  }
  const budget = await budgetLine(userId, payload, true, now).catch(() => null)
  await show(target, {
    text: lines(bold("✅ Categoria atualizada"), ...entryLines(payload), "", budget),
    keyboard: [[button("↩ Desfazer", `undo:${transactionId}`), button("🏷️ Categoria", `rc:${transactionId}`)], [button("🏠 Menu", "menu:new")]],
  })
}
