/** Revisão das despesas sem categoria, uma por vez. */
import prisma from "@/lib/db"
import { endOfBusinessToday } from "@/lib/date-utils"
import { isUnnamedCardPurchase, merchantLabel } from "@/lib/merchant-display"
import { normalizeMerchant } from "@/lib/merchant-normalizer"
import { isCardBillPayment } from "@/lib/pluggy/rules"
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending"
import { formatDate } from "@/lib/utils"
import { loadCategories, personal } from "./data"
import type { NamedCategory } from "./intent"
import { fold } from "./parser"
import { bold, button, esc, inRows, lines, MENU_BUTTON, money, plural, shorten, show, type Target } from "./view"

const SUGGESTIONS = 6
/** Lançamentos já categorizados usados para sugerir. */
const HISTORY_SIZE = 1500

const uncategorizedWhere = (userId: string) => ({
  ...personal(userId),
  deletedAt: null,
  type: "EXPENSE",
  categoryId: null,
  investmentTransaction: null,
})

const SELECT = {
  id: true, description: true, amount: true, date: true, origin: true,
  pluggyLinks: { select: { creditKind: true, disposition: true, sourceStatus: true } },
} as const

interface Item {
  id: string
  description: string
  amount: number
  date: Date
  origin: string
  pluggyLinks: Array<{ creditKind: string | null; disposition: string; sourceStatus: string }>
}

/** Pagamento de fatura não é consumo, e a compra sem nome ainda provisória pode ganhar nome ao ser confirmada. */
const canReview = (item: Item) =>
  !isCardBillPayment(item.description) &&
  !(isUnnamedCardPurchase(item.description) && isPendingCardEntry(item as unknown as SpendingTransaction))

async function loadQueue(userId: string, now: Date): Promise<Item[]> {
  const rows = await prisma.transaction.findMany({
    where: { ...uncategorizedWhere(userId), date: { lte: endOfBusinessToday(now) } },
    select: SELECT,
    orderBy: [{ date: "desc" }, { id: "desc" }],
  })
  return rows.filter(canReview)
}

const isAfter = (item: Pick<Item, "id" | "date">, cursor: Pick<Item, "id" | "date">) =>
  item.date < cursor.date || (item.date.getTime() === cursor.date.getTime() && item.id < cursor.id)

/** Primeiro as categorias já usadas no estabelecimento, depois as mais usadas. */
export function suggestFrom(
  description: string,
  history: Array<{ description: string; categoryId: string | null }>,
  categories: NamedCategory[]
): NamedCategory[] {
  const merchant = normalizeMerchant(description)
  const score = new Map<string, number>()
  for (const { description: other, categoryId } of history) {
    if (!categoryId) continue
    const weight = normalizeMerchant(other) === merchant ? HISTORY_SIZE : 1
    score.set(categoryId, (score.get(categoryId) ?? 0) + weight)
  }
  return [...categories].sort((a, b) => (score.get(b.id) ?? 0) - (score.get(a.id) ?? 0)).slice(0, SUGGESTIONS)
}

async function showItem(target: Target, userId: string, queue: Item[], item: Item | undefined, header: string | null) {
  if (!item) {
    return show(target, {
      text: lines(header, "", queue.length === 0 ? "🎉 Nenhuma despesa sem categoria." : `Fim da lista. ${plural(queue.length, "despesa continua", "despesas continuam")} sem categoria.`),
      keyboard: [...(queue.length > 0 ? [[button("Rever do começo", "unc:0")]] : []), [MENU_BUTTON]],
    })
  }
  const [categories, history] = await Promise.all([
    loadCategories(userId),
    prisma.transaction.findMany({
      where: { ...personal(userId), deletedAt: null, type: "EXPENSE", categoryId: { not: null } },
      select: { description: true, categoryId: true },
      orderBy: { date: "desc" },
      take: HISTORY_SIZE,
    }),
  ])
  const suggestions = suggestFrom(item.description, history, categories)
  const label = merchantLabel(item.description)
  return show(target, {
    text: lines(
      header,
      "",
      `${bold("Sem categoria")} (${queue.indexOf(item) + 1} de ${queue.length})`,
      `📝 ${esc(label)}`,
      fold(label) !== fold(item.description) && `<i>${esc(shorten(item.description, 80))}</i>`,
      `💰 ${money(Math.abs(item.amount))}`,
      `📅 ${formatDate(item.date)} · ${esc(item.origin)}`
    ),
    keyboard: [
      ...inRows(suggestions.map(({ id, name }) => button(shorten(name, 24), `uc:${item.id}:${id}`))),
      [button("Outras categorias", `um:${item.id}`), button("Pular", `us:${item.id}`)],
      [MENU_BUTTON],
    ],
  })
}

export async function startReview(target: Target, userId: string, now: Date = new Date()) {
  const queue = await loadQueue(userId, now)
  return showItem(target, userId, queue, queue[0], null)
}

export async function skipReview(target: Target, userId: string, transactionId: string, now: Date = new Date()) {
  const [queue, cursor] = await Promise.all([
    loadQueue(userId, now),
    prisma.transaction.findFirst({ where: { id: transactionId, ...personal(userId) }, select: { id: true, date: true } }),
  ])
  return showItem(target, userId, queue, cursor ? queue.find(item => isAfter(item, cursor)) : queue[0], null)
}

export async function moreCategories(target: Target, userId: string, transactionId: string) {
  const [item, categories] = await Promise.all([
    prisma.transaction.findFirst({ where: { id: transactionId, ...uncategorizedWhere(userId) }, select: SELECT }),
    loadCategories(userId),
  ])
  if (!item) return startReview(target, userId)
  return show(target, {
    text: lines(bold("Qual categoria?"), `📝 ${esc(merchantLabel(item.description))}`, `💰 ${money(Math.abs(item.amount))}`),
    keyboard: [
      ...inRows(categories.map(({ id, name }) => button(shorten(name, 24), `uc:${item.id}:${id}`))),
      [button("Pular", `us:${item.id}`), MENU_BUTTON],
    ],
  })
}

/** Só troca a categoria de quem ainda está sem: uma escolha feita no app não é sobrescrita. */
const categorize = (userId: string, ids: string[], categoryId: string) =>
  prisma.transaction.updateMany({
    where: { id: { in: ids }, ...uncategorizedWhere(userId) },
    data: { categoryId, categorySource: "manual", categoryTagId: null },
  })

const sameMerchant = (queue: Item[], description: string) => {
  const merchant = normalizeMerchant(description)
  return queue.filter(item => normalizeMerchant(item.description) === merchant)
}

export async function applyCategory(target: Target, userId: string, transactionId: string, categoryId: string, now: Date = new Date()) {
  const [item, category] = await Promise.all([
    prisma.transaction.findFirst({ where: { id: transactionId, ...personal(userId), deletedAt: null }, select: SELECT }),
    prisma.category.findFirst({ where: { id: categoryId, ...personal(userId) }, select: { id: true, name: true } }),
  ])
  if (!item || !category) return startReview(target, userId, now)
  const { count } = await categorize(userId, [item.id], category.id)
  const queue = await loadQueue(userId, now)
  const label = shorten(merchantLabel(item.description))
  if (count === 0) return showItem(target, userId, queue, queue.find(other => isAfter(other, item)), `${esc(label)} já tinha categoria.`)

  const header = `✅ ${esc(label)} em ${bold(category.name)}`
  const similar = isUnnamedCardPurchase(item.description) ? [] : sameMerchant(queue, item.description)
  if (similar.length === 0) return showItem(target, userId, queue, queue.find(other => isAfter(other, item)), header)
  const total = similar.reduce((cents, { amount }) => cents + Math.round(Math.abs(amount) * 100), 0) / 100
  return show(target, {
    text: lines(header, "", `Há mais ${plural(similar.length, "despesa", "despesas")} de ${esc(label)} sem categoria, no total de ${money(total)}.`),
    keyboard: [
      [button(`Usar ${shorten(category.name, 20)} em ${similar.length === 1 ? "mais 1" : `mais ${similar.length}`}`, `ua:${item.id}`)],
      [button("Próxima", `us:${item.id}`), MENU_BUTTON],
    ],
  })
}

/** Repete a categoria do lançamento nos iguais que ainda estão sem. */
export async function applyToSimilar(target: Target, userId: string, transactionId: string, now: Date = new Date()) {
  const [item, queue] = await Promise.all([
    prisma.transaction.findFirst({
      where: { id: transactionId, ...personal(userId), deletedAt: null },
      select: { ...SELECT, category: { select: { id: true, name: true } } },
    }),
    loadQueue(userId, now),
  ])
  if (!item?.category) return startReview(target, userId, now)
  const { count } = await categorize(userId, sameMerchant(queue, item.description).map(({ id }) => id), item.category.id)
  const rest = await loadQueue(userId, now)
  const header = `✅ ${plural(count, "despesa", "despesas")} de ${esc(shorten(merchantLabel(item.description)))} em ${bold(item.category.name)}`
  return showItem(target, userId, rest, rest.find(other => isAfter(other, item)), header)
}
