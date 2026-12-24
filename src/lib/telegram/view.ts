/** Montagem e envio das respostas do bot. */
import { formatCurrency } from "@/lib/utils"
import { editMessageText, sendMessage, type InlineKeyboardButton, type TelegramResponse } from "./client"

export interface View {
  /** HTML do Telegram. Todo dado variável passa por esc. */
  text: string
  keyboard?: InlineKeyboardButton[][]
}

/** Onde responder. Com messageId, edita a mensagem do botão. */
export interface Target {
  chatId: number
  messageId?: number
}

export const MENU_BUTTON: InlineKeyboardButton = { text: "🏠 Menu", callback_data: "menu:0" }

/** Limite do Telegram para callback_data. */
const MAX_CALLBACK_BYTES = 64

export function button(text: string, data: string): InlineKeyboardButton {
  if (Buffer.byteLength(data, "utf8") > MAX_CALLBACK_BYTES) throw new Error("callback_data acima de 64 bytes")
  return { text, callback_data: data }
}

export const inRows = (buttons: InlineKeyboardButton[], size = 2): InlineKeyboardButton[][] =>
  Array.from({ length: Math.ceil(buttons.length / size) }, (_, i) => buttons.slice(i * size, (i + 1) * size))

export const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")

export const bold = (text: string) => `<b>${esc(text)}</b>`

export const money = (value: number) => formatCurrency(Math.round(value * 100) / 100 || 0)

export const shorten = (text: string, max = 32) => (text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text)

/** "23/12", de Date ou AAAA-MM-DD. */
export function dayMonth(date: Date | string): string {
  if (typeof date === "string") return `${date.slice(8, 10)}/${date.slice(5, 7)}`
  return `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`
}

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`

export function bar(percent: number): string {
  const filled = Math.max(0, Math.min(10, Math.round(percent / 10)))
  return "█".repeat(filled) + "░".repeat(10 - filled)
}

/** Junta as linhas. null e undefined somem; "" vira linha em branco. */
export const lines = (...items: Array<string | null | undefined | false>) =>
  items.filter((item): item is string => typeof item === "string").join("\n").replace(/\n{3,}/g, "\n\n").trim()

export async function show({ chatId, messageId }: Target, { text, keyboard }: View): Promise<TelegramResponse> {
  const options = { parse_mode: "HTML" as const, ...(keyboard && { reply_markup: { inline_keyboard: keyboard } }) }
  return messageId ? editMessageText(chatId, messageId, text, options) : sendMessage(chatId, text, options)
}
