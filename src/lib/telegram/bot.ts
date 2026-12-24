import prisma from "@/lib/db"
import {
  answerCallbackQuery,
  sendMessage,
  sendTyping,
  setMyCommands,
  type TelegramCallbackQuery,
  type TelegramUpdate,
} from "./client"
import { completeFollowUp, rememberQuery } from "./conversation"
import { setDailySummary } from "./daily"
import { currentMonth, loadVocabulary, parseMonthCode, personal, suggestPersonalCategory } from "./data"
import * as entries from "./entry"
import { interpretMessage, type Subject } from "./intent"
import { logError } from "./log"
import * as queries from "./queries"
import * as review from "./review"
import { button, lines, MENU_BUTTON, shorten, show } from "./view"

export const BOT_COMMANDS = [
  { command: "menu", description: "Situação do mês e atalhos" },
  { command: "orcamento", description: "Quanto resta em cada categoria" },
  { command: "gastos", description: "Gastos do mês por categoria" },
  { command: "ultimas", description: "Últimos lançamentos" },
  { command: "fatura", description: "Faturas dos cartões" },
  { command: "vencimentos", description: "O que vence nos próximos dias" },
  { command: "resumo", description: "Receitas, despesas e sobra" },
  { command: "semcategoria", description: "Categorizar o que falta" },
  { command: "desfazer", description: "Desfazer o último lançamento feito aqui" },
  { command: "resumodiario", description: "Ligar ou desligar o resumo da manhã" },
  { command: "ajuda", description: "O que você pode perguntar" },
]

let commandsRegistered = false

/** Atualiza a lista de comandos do Telegram uma vez por instância, sem passo manual no deploy. */
async function registerCommands() {
  if (commandsRegistered) return
  commandsRegistered = true
  const { ok } = await setMyCommands(BOT_COMMANDS)
  commandsRegistered = ok
}

const UNSUPPORTED = ["voice", "audio", "video", "video_note", "sticker", "animation", "location", "contact"]

const PRIVATE_ONLY = "Por segurança, só funciono em conversa privada. Me chame no privado para consultar seus dados."

export async function handleUpdate(update: TelegramUpdate) {
  const { message, callback_query: query } = update
  const chat = message?.chat ?? query?.message?.chat
  if (!chat) return

  // O vínculo é do chat: em grupo, qualquer participante consultaria os dados.
  if (chat.type !== "private") {
    if (message?.text?.startsWith("/")) await sendMessage(chat.id, PRIVATE_ONLY)
    return
  }
  if (query && query.from.id !== chat.id) return

  try {
    await route(update, chat.id)
  } catch (error) {
    logError("falha ao responder", error)
    await sendMessage(chat.id, "Não consegui responder agora. Tente de novo em instantes.")
  }
}

async function route({ message, callback_query: query }: TelegramUpdate, chatId: number) {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId: String(chatId) },
  })

  // /start com token vincula a conta, por isso vale também sem vínculo.
  if (message?.text && /^\/start(?:@\S+)?(?:\s|$)/.test(message.text)) {
    const hasToken = message.text.trim().split(/\s+/).length > 1
    if (hasToken || !link) {
      const { handleStartCommand } = await import("./commands")
      return handleStartCommand(message, link?.userId ?? null)
    }
  }

  if (!link) {
    if (query) await answerCallbackQuery(query.id)
    return sendMessage(
      chatId,
      "Conta não vinculada. Acesse as configurações do MyPocket para vincular sua conta."
    )
  }

  const { userId } = link
  if (query) return routeCallback(query, chatId, userId)
  if (message?.text) return routeText(message.text, chatId, userId)
  if (message?.photo) {
    const { handlePhotoMessage } = await import("./commands")
    return handlePhotoMessage(message, userId)
  }
  if (message?.document) {
    const { handleDocumentMessage } = await import("./commands")
    return handleDocumentMessage(message, userId)
  }
  if (message && UNSUPPORTED.some(kind => kind in message)) {
    return sendMessage(chatId, "Por enquanto entendo texto, foto da fatura e arquivo CSV.")
  }
}

async function routeText(text: string, chatId: number, userId: string) {
  const [vocabulary] = await Promise.all([loadVocabulary(userId), sendTyping(chatId)])
  const now = new Date()
  const target = { chatId }

  let intent = interpretMessage(text, vocabulary, now)
  if (intent.type === "followUp") intent = await completeFollowUp(userId, intent, vocabulary.categories, now)

  switch (intent.type) {
    case "menu":
      await queries.showMenu(target, userId, now)
      return registerCommands()
    case "budget": {
      const subject = await budgetSubject(intent.subject, userId)
      if (subject.type === "category") await queries.showCategory(target, userId, subject.category.id, currentMonth(now), now)
      else if (subject.type === "all") await queries.showBudgets(target, userId, now)
      else await queries.showSpending(target, userId, subject, null, now)
      return rememberQuery(userId, { type: "budget", term: subjectTerm(subject), periodText: "" }, now)
    }
    case "spending":
      await queries.showSpending(target, userId, intent.subject, intent.period, now)
      return rememberQuery(userId, { type: "spending", term: intent.term, periodText: intent.periodText }, now)
    case "afford":
      return queries.showAfford(target, userId, intent.amount, intent.subject, now)
    case "list":
      return queries.showList(target, userId, intent, now)
    case "summary":
      if (intent.period && !isWholeMonth(intent.period)) {
        return queries.showSpending(target, userId, { type: "all" }, intent.period, now)
      }
      return queries.showSummary(target, userId, monthRef(intent.period?.start) ?? currentMonth(now), now)
    case "income":
      return queries.showIncome(target, userId, intent.period, now)
    case "bill": {
      const month = intent.period && isWholeMonth(intent.period) ? monthRef(intent.period.start) : null
      return intent.card
        ? queries.showBill(target, userId, intent.card, { month, isPayment: intent.isPayment })
        : month
          ? queries.showBillsOfMonth(target, userId, month, intent.isPayment, now)
          : queries.showBills(target, userId, { isPayment: intent.isPayment })
    }
    case "upcoming":
      return queries.showUpcoming(target, userId, intent.range, now)
    case "uncategorized":
      return review.startReview(target, userId, now)
    case "entry":
      return entries.startEntry(target, userId, intent.kind, intent.options, now)
    case "undo":
      return entries.offerUndo(target, userId, now)
    case "dailySummary":
      return setDailySummary(target, userId, intent.enable)
    case "unlink":
      return (await import("./commands")).handleUnlinkCommand(chatId, userId)
    case "installments":
      return sendMessage(
        chatId,
        "Compra parcelada ainda não dá para lançar por mensagem. Mande a foto da fatura ou lance no app, para as próximas parcelas entrarem nos meses certos."
      )
    case "multiple":
      return sendMessage(chatId, "Achei mais de um valor. Mande um lançamento por mensagem, com um valor só. Ex.: “uber 23”.")
    case "transfer":
      return sendMessage(chatId, "Não lancei nada: transferência entre suas contas e investimento não são despesa. Se foi um pagamento, mande quem recebeu e o valor, como “pix maria 50”.")
    case "whichDay":
      return sendMessage(chatId, "Em que dia foi? Mande com a data, como “mercado 50 dia 12” ou “mercado 50 12/11”.")
    case "useButtons":
      return sendMessage(chatId, "Use os botões da mensagem para confirmar ou cancelar.")
    case "budgetEdit":
      return show(target, {
        text: "Para mudar um limite, use Configurações no app. Aqui dá para consultar.",
        keyboard: [[intent.subject.type === "category" ? button(`📊 ${shorten(intent.subject.category.name, 24)}`, `bud:${intent.subject.category.id}`) : button("📊 Orçamentos", "bud:0")], [MENU_BUTTON]],
      })
    case "thanks":
      return sendMessage(chatId, "👍")
    case "help":
      return show(target, queries.helpView())
    default: {
      return show(target, {
        text: lines("Não entendi.", "", "Pergunte algo como “quanto tenho pra mercado?” ou lance uma despesa com “uber 23”."),
        keyboard: [[button("💬 O que posso perguntar", "help:0")], [MENU_BUTTON]],
      })
    }
  }
}

/** "Quanto tenho pra ifood?": a regra de categoria do estabelecimento diz qual é o orçamento. */
async function budgetSubject(subject: Subject, userId: string): Promise<Subject> {
  const category = subject.type === "merchant" ? await suggestPersonalCategory(subject.term, userId) : null
  return category ? { type: "category", category } : subject
}

const subjectTerm = (subject: Subject) =>
  subject.type === "category" ? subject.category.name : subject.type === "all" ? "" : subject.term

const monthRef = (date: Date | undefined) => (date ? { year: date.getFullYear(), month: date.getMonth() + 1 } : null)

const isWholeMonth = ({ start, end }: { start: Date; end: Date }) =>
  start.getDate() === 1 &&
  start.getMonth() === end.getMonth() &&
  start.getFullYear() === end.getFullYear() &&
  new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate() === end.getDate()

/** Botões que respondem com um aviso próprio, por isso só confirmam o toque no fim. */
const WITH_TOAST = /^(?:confirm|force|cancel|change_cat|set_cat|kind|amt|undo|rc|rs|cq|csv_confirm|csv_cancel|phcf|phcc):/

async function routeCallback(query: TelegramCallbackQuery, chatId: number, userId: string) {
  const data = query.data ?? ""
  const messageId = query.message?.message_id
  if (!messageId) return answerCallbackQuery(query.id)
  if (!WITH_TOAST.test(data)) {
    await answerCallbackQuery(query.id)
    return runCallback(data, chatId, messageId, userId)
  }
  let toast: unknown
  try {
    toast = await runCallback(data, chatId, messageId, userId)
  } finally {
    await answerCallbackQuery(query.id, typeof toast === "string" ? toast : undefined)
  }
}

async function runCallback(data: string, chatId: number, messageId: number, userId: string): Promise<unknown> {
  const [action, ...args] = data.split(":")
  const target = { chatId, messageId }
  const now = new Date()
  const offset = (value: string | undefined) => Math.max(0, parseInt(value ?? "") || 0)

  switch (action) {
    // Lançamento
    case "confirm":
      return entries.confirmEntry(target, userId, args[0], false, now)
    case "force":
      return entries.confirmEntry(target, userId, args[0], true, now)
    case "cancel":
      return entries.cancelPending(target, userId, args[0])
    case "change_cat":
      return entries.chooseEntryCategory(target, userId, args[0], now)
    case "set_cat":
      return entries.setEntryCategory(target, userId, args[0], args[1], now)
    case "kind":
      return entries.setEntryKind(target, userId, args[0], args[1], now)
    case "amt":
      return entries.setEntryAmount(target, userId, args[0], offset(args[1]), now)
    case "undo":
      return entries.undoEntry(target, userId, args[0], now)
    case "rc":
      return entries.chooseSavedCategory(target, userId, args[0], now)
    case "rs":
      return entries.setSavedCategory(target, userId, args[0], args[1], now)
    case "keep":
      return show(target, { text: "Lançamento mantido." })
    case "cq": {
      await prisma.telegramPendingImport.deleteMany({ where: { id: args[0], userId } })
      await queries.showCategory(target, userId, args[1], currentMonth(now), now)
      return undefined
    }
    // Sem categoria
    case "unc":
      return review.startReview(target, userId, now)
    case "uc":
      return review.applyCategory(target, userId, args[0], args[1], now)
    case "us":
      return review.skipReview(target, userId, args[0], now)
    case "um":
      return review.moreCategories(target, userId, args[0])
    case "ua":
      return review.applyToSimilar(target, userId, args[0], now)
    case "day":
      return setDailySummary(target, userId, args[0] === "on")
  }

  // Importação de CSV e fotos
  if (/^(?:csv_|ph)/.test(action)) return (await import("./commands")).handleImportCallback(data, chatId, messageId, userId)

  switch (action) {
    case "menu":
      return queries.showMenu(args[0] === "new" ? { chatId } : target, userId, now)
    case "help":
      return show(target, queries.helpView())
    case "bud":
      return args[0] && args[0] !== "0"
        ? queries.showCategory(target, userId, args[0], currentMonth(now), now)
        : queries.showBudgets(target, userId, now)
    case "cat":
      return queries.showCategory(target, userId, args[0], parseMonthCode(args[1], now), now)
    case "cl":
      return queries.showCategoryPurchases(target, userId, args[0], parseMonthCode(args[1], now), offset(args[2]), now)
    case "aff": {
      const cents = parseInt(args[0])
      const category = await prisma.category.findFirst({ where: { id: args[1], ...personal(userId) }, select: { id: true, name: true } })
      if (!(cents > 0) || !category) return
      return queries.showAfford(target, userId, cents / 100, { type: "category", category }, now)
    }
    case "categories":
      return queries.showCategories(target, userId, parseMonthCode(args[0], now), now)
    case "summary":
      return queries.showSummary(target, userId, parseMonthCode(args[0], now), now)
    case "txns":
      return queries.showTransactions(target, userId, offset(args[0]), now)
    case "bills":
      return queries.showBills(target, userId)
    case "bill":
      return queries.showBillById(target, userId, args[0])
    case "due":
      return queries.showUpcoming(target, userId, 15, now)
  }
}
