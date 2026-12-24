/**
 * Registra só o tipo do erro. A mensagem do Prisma pode trazer descrição e valor de um
 * lançamento, e a do fetch pode trazer o token do bot.
 */
export function logError(context: string, error: unknown): void {
  const { name, code } = (error ?? {}) as { name?: unknown; code?: unknown }
  const safe = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9_]{1,60}$/.test(value) ? value : null)
  console.error(`Telegram: ${context} (${[safe(name) ?? typeof error, safe(code)].filter(Boolean).join(" ")})`)
}
