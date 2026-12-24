function getTelegramApi() {
  return `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}`
}

/** Um Telegram travado não pode segurar a função até o limite da Vercel. */
const REQUEST_TIMEOUT_MS = 10_000
/** Espera máxima aceita quando o Telegram pede uma pausa (429). */
const MAX_RETRY_AFTER_S = 5
/** Limite do Telegram para uma mensagem. */
export const MAX_MESSAGE_LENGTH = 4096

export interface TelegramUpdate {
  update_id: number
  message?: TelegramMessage
  callback_query?: TelegramCallbackQuery
}

export interface TelegramMessage {
  message_id: number
  from?: { id: number; first_name: string }
  chat: { id: number; type: string }
  date: number
  text?: string
  document?: TelegramDocument
  photo?: TelegramPhotoSize[]
  media_group_id?: string
}

export interface TelegramCallbackQuery {
  id: string
  from: { id: number; first_name: string }
  message?: TelegramMessage
  data?: string
}

export interface TelegramPhotoSize {
  file_id: string
  file_unique_id: string
  width: number
  height: number
  file_size?: number
}

export interface TelegramDocument {
  file_id: string
  file_name?: string
  mime_type?: string
  file_size?: number
}

export interface InlineKeyboardButton {
  text: string
  callback_data: string
}

export interface MessageOptions {
  reply_markup?: {
    inline_keyboard: InlineKeyboardButton[][]
  }
  parse_mode?: "HTML" | "Markdown" | "MarkdownV2"
}

export interface TelegramResponse {
  ok: boolean
  description?: string
  error_code?: number
  parameters?: { retry_after?: number }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  result?: any
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

async function post(method: string, body: Record<string, unknown>): Promise<TelegramResponse> {
  try {
    const res = await fetch(`${getTelegramApi()}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    return await res.json()
  } catch {
    // O erro do fetch pode trazer a URL, que contém o token.
    return { ok: false, description: "request_failed" }
  }
}

/** Chama a API do Telegram. Nunca lança: falha volta como ok: false. */
async function callTelegram(method: string, body: Record<string, unknown>): Promise<TelegramResponse> {
  let response = await post(method, body)
  const retryAfter = response.parameters?.retry_after
  if (response.error_code === 429 && retryAfter !== undefined && retryAfter <= MAX_RETRY_AFTER_S) {
    await sleep(retryAfter * 1000)
    response = await post(method, body)
  }
  if (!response.ok && !isNotModified(response)) {
    // Só o método e o código: a descrição do Telegram pode repetir parte do texto enviado.
    console.error(`Telegram ${method} falhou (${response.error_code ?? response.description ?? "sem código"})`)
  }
  return response
}

const isNotModified = ({ description }: TelegramResponse) => !!description?.includes("message is not modified")

/** Corta em fim de linha, para não partir uma marcação HTML nem um valor. */
export function fitMessage(text: string): string {
  if (text.length <= MAX_MESSAGE_LENGTH) return text
  const cut = text.slice(0, MAX_MESSAGE_LENGTH - 2)
  const lastLine = cut.lastIndexOf("\n")
  return (lastLine > 0 ? cut.slice(0, lastLine) : cut) + "\n…"
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  options?: MessageOptions
): Promise<TelegramResponse> {
  return callTelegram("sendMessage", {
    chat_id: chatId,
    text: fitMessage(text),
    ...options,
  })
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string
): Promise<TelegramResponse> {
  return callTelegram("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    text,
  })
}

/** Edita a mensagem. Se ela não puder mais ser editada, envia uma nova. */
export async function editMessageText(
  chatId: number | string,
  messageId: number,
  text: string,
  options?: MessageOptions
): Promise<TelegramResponse> {
  const response = await callTelegram("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text: fitMessage(text),
    ...options,
  })
  if (isNotModified(response)) return { ok: true }
  // Mensagem antiga, apagada ou recusada por outro motivo: a pessoa não pode ficar sem resposta.
  return response.error_code === 400 ? sendMessage(chatId, text, options) : response
}

/** "digitando…" enquanto a consulta roda. */
export async function sendTyping(chatId: number | string): Promise<TelegramResponse> {
  return callTelegram("sendChatAction", { chat_id: chatId, action: "typing" })
}

export async function setMyCommands(
  commands: Array<{ command: string; description: string }>
): Promise<TelegramResponse> {
  return callTelegram("setMyCommands", { commands, scope: { type: "all_private_chats" } })
}

export async function getFile(fileId: string) {
  const data = await callTelegram("getFile", { file_id: fileId })
  return data.result?.file_path as string | undefined
}

async function fetchFile(filePath: string): Promise<Response> {
  const url = `https://api.telegram.org/file/bot${process.env.TELEGRAM_BOT_TOKEN}/${filePath}`
  let res: Response
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS * 3) })
  } catch {
    throw new Error("Failed to download file")
  }
  if (!res.ok) {
    throw new Error(`Failed to download file: ${res.status} ${res.statusText}`)
  }
  return res
}

export async function downloadFile(filePath: string): Promise<string> {
  return (await fetchFile(filePath)).text()
}

export async function downloadFileBuffer(filePath: string): Promise<Buffer> {
  return Buffer.from(await (await fetchFile(filePath)).arrayBuffer())
}

export async function setWebhook(url: string, secretToken: string) {
  return callTelegram("setWebhook", {
    url,
    secret_token: secretToken,
    allowed_updates: ["message", "callback_query"],
  })
}
