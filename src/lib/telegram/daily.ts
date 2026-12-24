/**
 * Resumo da manhã, opcional e desligado por padrão. Vai junto com o cron diário, depois da
 * sincronização do banco.
 *
 * Settings guarda "on:AAAA-MM-DD" com o último dia enviado. O dia é marcado antes do envio e a
 * gravação é condicional: uma falha pode perder um dia, mas o cron repetido não manda em dobro.
 */
import { getBusinessToday } from "@/lib/date-utils"
import prisma from "@/lib/db"
import { logError } from "./log"
import { showMenu } from "./queries"
import { button, lines, MENU_BUTTON, bold, show, type Target } from "./view"

const KEY = "telegramDailySummary"
const OFF = "off"
/** O resumo não pode prender a rota do cron. */
const TOTAL_TIMEOUT_MS = 25_000

const dayKey = (now: Date) => {
  const { year, month, day } = getBusinessToday(now)
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export async function setDailySummary(target: Target, userId: string, enable: boolean | null) {
  const where = { key_userId: { key: KEY, userId } }
  if (enable !== null) {
    const value = enable ? "on:" : OFF
    await prisma.settings.upsert({ where, create: { key: KEY, userId, value }, update: { value } })
  }
  const isOn = enable ?? (await prisma.settings.findUnique({ where, select: { value: true } }))?.value.startsWith("on") ?? false
  return show(target, {
    text: lines(
      bold(`Resumo diário ${isOn ? "ligado" : "desligado"}`),
      isOn
        ? "Toda manhã, por volta das 7h, você recebe o mesmo resumo do menu."
        : "Se ligar, toda manhã, por volta das 7h, você recebe o mesmo resumo do menu.",
      "Os valores aparecem na notificação do celular."
    ),
    keyboard: [[isOn ? button("Desligar", "day:off") : button("Ligar", "day:on")], [MENU_BUTTON]],
  })
}

async function sendAll(now: Date): Promise<number> {
  const today = `on:${dayKey(now)}`
  await prisma.telegramPendingImport.deleteMany({ where: { expiresAt: { lt: now } } })
  const rows = await prisma.settings.findMany({
    where: { key: KEY, value: { startsWith: "on", not: today }, userId: { not: null } },
    select: { userId: true },
  })
  let sent = 0
  for (const { userId } of rows) {
    try {
      const link = await prisma.telegramLink.findUnique({ where: { userId: userId! }, select: { chatId: true } })
      if (!link) continue
      const { count } = await prisma.settings.updateMany({
        where: { key: KEY, userId, value: { startsWith: "on", not: today } },
        data: { value: today },
      })
      if (count !== 1) continue
      const response = await showMenu({ chatId: Number(link.chatId) }, userId!, now)
      if (response.ok) sent++
    } catch (error) {
      logError("resumo diário", error)
    }
  }
  return sent
}

/** Nunca lança e nunca passa do tempo limite: a resposta da sincronização não depende disto. */
export async function sendDailySummaries(now: Date = new Date()): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<void>(resolve => {
    timer = setTimeout(resolve, TOTAL_TIMEOUT_MS)
  })
  try {
    await Promise.race([sendAll(now), timeout])
  } catch (error) {
    logError("resumo diário", error)
  } finally {
    clearTimeout(timer)
  }
}
