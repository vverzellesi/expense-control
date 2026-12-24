/** Última consulta de gasto ou orçamento, para "e lazer?" e "e mês passado?". */
import prisma from "@/lib/db"
import { logError } from "./log"
import { resolveSubject, type Intent, type NamedCategory } from "./intent"
import { findPeriod } from "./parser"

const KEY = "telegramLastQuery"
const VALID_FOR_MS = 30 * 60 * 1000

interface LastQuery {
  type: "budget" | "spending"
  term: string
  periodText: string
  at: number
}

export async function rememberQuery(userId: string, query: Omit<LastQuery, "at">, now: Date = new Date()): Promise<void> {
  const value = JSON.stringify({ ...query, at: now.getTime() } satisfies LastQuery)
  try {
    await prisma.settings.upsert({
      where: { key_userId: { key: KEY, userId } },
      create: { key: KEY, userId, value },
      update: { value },
    })
  } catch (error) {
    // A resposta já saiu. Só a continuação da conversa deixa de funcionar.
    logError("falha ao guardar a consulta", error)
  }
}

async function lastQuery(userId: string, now: Date): Promise<LastQuery | null> {
  const row = await prisma.settings.findUnique({ where: { key_userId: { key: KEY, userId } }, select: { value: true } })
  if (!row) return null
  try {
    const query = JSON.parse(row.value) as LastQuery
    return now.getTime() - query.at <= VALID_FOR_MS ? query : null
  } catch {
    return null
  }
}

/** Junta o que veio agora com o que faltou da consulta anterior. */
export async function completeFollowUp(
  userId: string,
  followUp: Extract<Intent, { type: "followUp" }>,
  categories: NamedCategory[],
  now: Date = new Date()
): Promise<Extract<Intent, { type: "budget" | "spending" }>> {
  const last = await lastQuery(userId, now)
  const term = followUp.term || last?.term || ""
  const periodText = followUp.periodText || last?.periodText || ""
  const subject = resolveSubject(term, categories)
  const isBudget = !periodText && subject.type !== "merchant" && last?.type !== "spending"
  return isBudget
    ? { type: "budget", subject }
    : { type: "spending", subject, term, periodText, period: findPeriod(periodText, now, true)?.period ?? null }
}
