import prisma from "@/lib/db"
import {
  sendMessage,
  editMessageText,
  getFile,
  downloadFile,
  downloadFileBuffer,
  type TelegramMessage,
  type InlineKeyboardButton,
} from "./client"
import { ALREADY_DONE, cancelPending, PENDING_TTL_MS, type Toast } from "./entry"
import { logError } from "./log"
import { parseCSV, detectBankFromContent } from "@/lib/csv-parser"
import { suggestCategory, detectInstallment } from "@/lib/categorizer"
import { filterDuplicates, deduplicateTransactions } from "@/lib/dedup"
import { importTransactions, type ImportTransaction } from "@/lib/import-service"
import { parseFileForImport, parseFilesForImport } from "@/lib/parse-pipeline"
import { getUsage } from "@/lib/rate-limit/ai-quota"
import { formatCurrency } from "@/lib/utils"

export async function handleStartCommand(
  message: TelegramMessage,
  existingUserId: string | null
) {
  const chatId = message.chat.id
  const text = message.text || ""
  const token = text.replace("/start", "").trim()

  if (!token) {
    if (existingUserId) {
      return sendMessage(
        chatId,
        "Sua conta já está vinculada! Envie /menu para ver as opções."
      )
    }
    return sendMessage(
      chatId,
      "Bem-vindo ao MyPocket Bot!\n\nPara vincular sua conta, acesse Configurações > Telegram no app e clique em \"Vincular Telegram\"."
    )
  }

  // Validate token
  const linkToken = await prisma.telegramLinkToken.findUnique({
    where: { token },
  })

  if (!linkToken) {
    return sendMessage(chatId, "Token inválido. Gere um novo link nas configurações do app.")
  }

  if (linkToken.expiresAt < new Date()) {
    await prisma.telegramLinkToken.delete({ where: { id: linkToken.id } })
    return sendMessage(chatId, "Token expirado. Gere um novo link nas configurações do app.")
  }

  // Check if chatId already linked to another account
  const existingChatLink = await prisma.telegramLink.findUnique({
    where: { chatId: String(chatId) },
  })
  if (existingChatLink) {
    return sendMessage(
      chatId,
      "Este chat já está vinculado a outra conta. Desvincule primeiro com /desvincular."
    )
  }

  // Create link and delete token
  try {
    await prisma.$transaction([
      prisma.telegramLink.create({
        data: {
          userId: linkToken.userId,
          chatId: String(chatId),
        },
      }),
      prisma.telegramLinkToken.delete({ where: { id: linkToken.id } }),
    ])

    return sendMessage(
      chatId,
      "Conta vinculada com sucesso! \n\nEnvie /menu para ver as opções disponíveis."
    )
  } catch (error) {
    // Handle unique constraint violation (user already linked)
    return sendMessage(
      chatId,
      "Erro ao vincular conta. Sua conta pode já estar vinculada a outro chat."
    )
  }
}

export async function handleUnlinkCommand(
  chatId: number,
  userId: string
) {
  await prisma.telegramLink.deleteMany({
    where: { userId },
  })

  return sendMessage(
    chatId,
    "Conta desvinculada. Para vincular novamente, acesse Configurações > Telegram no app."
  )
}

type PendingImport = NonNullable<Awaited<ReturnType<typeof prisma.telegramPendingImport.findUnique>>>

const pendingExpiry = () => new Date(Date.now() + PENDING_TTL_MS)

/**
 * Tira a pendência do banco antes de importar: de dois toques no botão, só um leva.
 * null quando outro toque já levou, quando não existe ou quando é de outra pessoa.
 */
async function claimPending(importId: string, userId: string): Promise<PendingImport | "expired" | null> {
  const pending = await prisma.telegramPendingImport.findUnique({ where: { id: importId } })
  if (!pending || pending.userId !== userId) return null
  const { count } = await prisma.telegramPendingImport.deleteMany({ where: { id: importId, userId } })
  if (count === 0) return null
  return pending.expiresAt < new Date() ? "expired" : pending
}

/** A importação falhou: devolve a pendência para a pessoa tentar de novo pelo mesmo botão. */
async function restorePending({ id, userId, chatId, payload, origin }: PendingImport) {
  await prisma.telegramPendingImport.create({ data: { id, userId, chatId, payload, origin, expiresAt: pendingExpiry() } })
}

const IMPORT_FAILED = "Não consegui importar agora. Tente de novo: o que já entrou não será repetido."

const retryKeyboard = (confirm: string, cancel: string, importId: string) => ({
  reply_markup: {
    inline_keyboard: [[
      { text: "🔁 Tentar de novo", callback_data: `${confirm}:${importId}` },
      { text: "❌ Cancelar", callback_data: `${cancel}:${importId}` },
    ]],
  },
})

/** Importa a pendência já reservada. null quando falha, com a pendência de volta no banco. */
async function importClaimed(pending: PendingImport, transactions: ImportTransaction[]) {
  try {
    return await importTransactions(
      pending.userId,
      transactions.map(t => ({ ...t, origin: pending.origin })),
      pending.origin
    )
  } catch (error) {
    logError("falha ao importar", error)
    await restorePending(pending)
    return null
  }
}

type PendingPayload = { transactions: Array<Record<string, unknown>>; [key: string]: unknown }

/**
 * Altera a revisão das fotos só se ninguém a mudou desde a leitura. Sem isso, dois toques
 * rápidos em itens diferentes perdem um deles. false quando a pendência expirou ou sumiu.
 */
async function updateReview(importId: string, userId: string, change: (payload: PendingPayload) => void): Promise<boolean> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const pending = await prisma.telegramPendingImport.findUnique({ where: { id: importId } })
    if (!pending || pending.expiresAt < new Date() || pending.userId !== userId) return false
    const payload = JSON.parse(pending.payload) as PendingPayload
    change(payload)
    const { count } = await prisma.telegramPendingImport.updateMany({
      where: { id: importId, userId, payload: pending.payload },
      data: { payload: JSON.stringify(payload), expiresAt: pendingExpiry() },
    })
    if (count > 0) return true
  }
  throw new Error("Pending import changed too many times")
}

/** Botões da importação de CSV e de fotos. O texto devolvido vira aviso sobre a conversa. */
export async function handleImportCallback(
  data: string,
  chatId: number,
  messageId: number,
  userId: string
): Promise<unknown> {
  const [action, importId, second, third] = data.split(":")
  const index = parseInt(second)

  switch (action) {
    case "csv_confirm":
      return handleCsvConfirm(chatId, messageId, userId, importId)
    case "csv_cancel":
      return cancelPending({ chatId, messageId }, userId, importId, "Importação cancelada.")
    case "phcf":
      return handlePhotoConfirm(chatId, messageId, userId, importId)
    case "phcc":
      return handlePhotoCancel(chatId, messageId, userId, importId)
    case "phrv":
      return handlePhotoReview(chatId, messageId, userId, importId, Math.max(0, index || 0))
    case "phtg":
      if (isNaN(index)) return
      return handlePhotoToggle(chatId, messageId, userId, importId, index, third === undefined ? undefined : third === "1")
    case "phct":
      if (isNaN(index)) return
      return handlePhotoCategoryPicker(chatId, messageId, userId, importId, index)
    case "phsc":
      if (isNaN(index)) return
      return handlePhotoSetCategory(chatId, messageId, userId, importId, index, third)
    case "phbk":
      return handlePhotoBackToSummary(chatId, messageId, userId, importId)
  }
}

/** Cada linha é gravada em sequência: acima disso a função pode ser interrompida no meio. */
const MAX_CSV_ROWS = 1000

export async function handleDocumentMessage(
  message: TelegramMessage,
  userId: string
) {
  const chatId = message.chat.id
  const doc = message.document

  if (!doc) return

  // Check file extension
  const fileName = doc.file_name || ""
  if (!fileName.toLowerCase().endsWith(".csv")) {
    return sendMessage(chatId, "Apenas arquivos CSV são suportados.")
  }

  // Check file size (max 5MB to be safe)
  if (doc.file_size && doc.file_size > 5 * 1024 * 1024) {
    return sendMessage(chatId, "Arquivo muito grande. Máximo 5MB.")
  }

  try {
    // Download file
    const filePath = await getFile(doc.file_id)
    if (!filePath) {
      return sendMessage(chatId, "Erro ao acessar o arquivo.")
    }

    const content = await downloadFile(filePath)

    // Detect real bank origin from CSV content (not hardcoded "Telegram")
    const origin = detectBankFromContent(content)

    // Parse CSV
    const parsed = await parseCSV(content, origin)

    if (parsed.length === 0) {
      return sendMessage(chatId, "Nenhuma transação encontrada no arquivo.")
    }
    if (parsed.length > MAX_CSV_ROWS) {
      return sendMessage(chatId, `O arquivo tem ${parsed.length} transações. Aqui o limite é ${MAX_CSV_ROWS}: divida o arquivo ou importe pelo app.`)
    }

    // Re-categorize with userId (parseCSV calls suggestCategory without userId)
    for (const t of parsed) {
      const suggested = await suggestCategory(t.description, userId)
      if (suggested) {
        t.suggestedCategoryId = suggested.id
      }
    }

    // Check for duplicates (batch query instead of N+1)
    const transactionsWithSignedAmount = parsed.map(t => ({
      ...t,
      amount: t.type === "EXPENSE" ? -Math.abs(t.amount) : Math.abs(t.amount),
    }))
    const { unique: uniqueTransactions, duplicateCount } = await filterDuplicates(
      userId,
      transactionsWithSignedAmount
    )

    if (uniqueTransactions.length === 0) {
      return sendMessage(
        chatId,
        `Todas as ${parsed.length} transações já existem no sistema.`
      )
    }

    // Store for confirmation in database
    // Clean expired entries first
    await prisma.telegramPendingImport.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })

    const pendingImport = await prisma.telegramPendingImport.create({
      data: {
        userId,
        chatId: String(chatId),
        payload: JSON.stringify(uniqueTransactions.map(t => ({
          description: t.description,
          amount: t.amount,
          date: t.date,
          categoryId: t.suggestedCategoryId || null,
          isInstallment: t.isInstallment || false,
          currentInstallment: t.currentInstallment || null,
          totalInstallments: t.totalInstallments || null,
          type: t.type || "EXPENSE",
        }))),
        origin,
        expiresAt: pendingExpiry(),
      },
    })

    const summaryLines = [
      `📄 Arquivo: ${fileName}`,
      `📊 ${parsed.length} transações encontradas`,
    ]
    if (duplicateCount > 0) {
      summaryLines.push(`⚠️ ${duplicateCount} duplicatas ignoradas`)
    }
    summaryLines.push(`✅ ${uniqueTransactions.length} prontas para importar`)

    return sendMessage(chatId, summaryLines.join("\n"), {
      reply_markup: {
        inline_keyboard: [
          [
            { text: "✅ Importar", callback_data: `csv_confirm:${pendingImport.id}` },
            { text: "❌ Cancelar", callback_data: `csv_cancel:${pendingImport.id}` },
          ],
        ],
      },
    })
  } catch (error) {
    logError("falha ao ler o CSV", error)
    return sendMessage(
      chatId,
      "Erro ao processar o arquivo. Verifique se é um CSV válido (C6, Itaú ou BTG)."
    )
  }
}

export async function handleCsvConfirm(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string
): Promise<Toast> {
  const pending = await claimPending(importId, userId)
  if (!pending) return ALREADY_DONE
  if (pending === "expired") {
    await editMessageText(chatId, messageId, "Importação expirada. Envie o arquivo novamente.")
    return
  }

  const transactions = JSON.parse(pending.payload) as Array<{
    description: string
    amount: number
    date: string | Date
    categoryId: string | null
    isInstallment: boolean
    currentInstallment: number | null
    totalInstallments: number | null
    type: string
  }>

  // Use shared import service for full pipeline (recurring matching, carryover, dedup)
  const result = await importClaimed(pending, transactions)
  if (!result) {
    await editMessageText(chatId, messageId, IMPORT_FAILED, retryKeyboard("csv_confirm", "csv_cancel", importId))
    return
  }

  const parts = [`✅ ${result.created.length} transações importadas`]
  if (result.skippedCount > 0) {
    parts.push(`${result.skippedCount} duplicatas ignoradas`)
  }
  if (result.linkedCount > 0) {
    parts.push(`${result.linkedCount} vinculadas a recorrentes`)
  }

  await editMessageText(
    chatId,
    messageId,
    parts.join("\n")
  )
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/**
 * Mapeia fallbackReason para mensagem user-facing do Telegram.
 * - "disabled": null — AI não configurada, mensagem genérica é suficiente.
 * - "quota_exhausted": aviso claro da cota mensal.
 * - "quota_error" | "ai_error": aviso de indisponibilidade transitória.
 * - "gate_rejected": IA não reconheceu o documento.
 * - "pdf_encrypted": PDF criptografado (relevante pro fluxo web, raro no Telegram).
 */
function telegramFallbackMessage(
  reason:
    | "disabled"
    | "quota_exhausted"
    | "quota_error"
    | "ai_error"
    | "gate_rejected"
    | "pdf_encrypted"
): string | null {
  switch (reason) {
    case "disabled":
      return null
    case "quota_exhausted":
      return "⚠️ Cota de IA esgotada este mês — usei parser tradicional."
    case "quota_error":
    case "ai_error":
      return "⚠️ IA indisponível no momento — usei parser tradicional."
    case "gate_rejected":
      return "⚠️ IA não reconheceu o documento — usei parser tradicional."
    case "pdf_encrypted":
      return "⚠️ PDF protegido por senha — usei parser tradicional."
  }
}

export async function handlePhotoMessage(
  message: TelegramMessage,
  userId: string
) {
  const chatId = message.chat.id
  const photo = message.photo
  if (!photo || photo.length === 0) return

  // Cleanup stale queue entries (> 5 minutes old)
  await prisma.telegramPhotoQueue.deleteMany({
    where: { createdAt: { lt: new Date(Date.now() - 5 * 60 * 1000) } },
  }).catch(() => {}) // Best-effort cleanup

  const largestPhoto = photo[photo.length - 1]
  const mediaGroupId = message.media_group_id || `single_${message.message_id}`

  // Phase 1: Store file_id in queue
  // `messageId` persiste a ordem original enviada pelo usuário — o Telegram
  // garante message_id monotônico dentro de um chat, então ordenar por ele
  // reconstrói a sequência correta das páginas do álbum (crítico pro caminho
  // multi-part da IA, que trata as imagens como documento contínuo).
  await prisma.telegramPhotoQueue.create({
    data: {
      chatId: String(chatId),
      userId,
      mediaGroupId,
      fileId: largestPhoto.file_id,
      messageId: message.message_id,
    },
  })

  // Wait for all photos in the group to arrive
  await sleep(3000)

  // Phase 2: Try to claim this batch atomically
  // Filter by userId to prevent cross-user data leakage when
  // mediaGroupId collides (e.g. single_<message_id> across chats)
  const claimed = await prisma.telegramPhotoQueue.updateMany({
    where: { mediaGroupId, userId, claimed: false },
    data: { claimed: true },
  })

  if (claimed.count === 0) {
    // Another handler already claimed this batch
    return
  }

  // Phase 3: Process all photos in the batch
  try {
    // Ordem: messageId primeiro (fonte autoritativa do Telegram, int monotônico
    // por chat), createdAt como backup (entries muito antigas sem messageId),
    // id como tiebreak final determinístico. Sem isso, batches multi-part
    // podem receber páginas fora de ordem e o Gemini interpreta um "documento
    // contínuo" embaralhado.
    const queueItems = await prisma.telegramPhotoQueue.findMany({
      where: { mediaGroupId, userId },
      orderBy: [
        { messageId: "asc" },
        { createdAt: "asc" },
        { id: "asc" },
      ],
    })

    const totalPhotos = queueItems.length
    const allTransactions: Array<{
      description: string
      amount: number
      date: Date
      categoryId: string | null
      type: string
      selected: boolean
      isInstallment: boolean
      currentInstallment: number | null
      totalInstallments: number | null
    }> = []
    let lastBank = ""
    let batchUsedAi = false
    // Primeiro fallbackReason observado no batch (prioridade temporal).
    // Usado para compor a mensagem final com o motivo real (ex: "quota_exhausted"
    // vs "disabled" — a mensagem muda e evita dizer "cota esgotada" quando a
    // IA sequer está habilitada).
    let batchFallbackReason:
      | "disabled"
      | "quota_exhausted"
      | "quota_error"
      | "ai_error"
      | "gate_rejected"
      | "pdf_encrypted"
      | undefined = undefined

    // Approach C — Gemini Multi-Part: quando o usuário manda múltiplas fotos
    // E a IA está habilitada, tratamos todas como UM único documento e
    // consumimos 1 quota pro batch. Isso fecha o vazamento de quota em que
    // cada foto consumia 1 uso mesmo sendo páginas de uma mesma fatura.
    const aiEnabledEnv = (process.env.GEMINI_API_KEY ?? null) !== null
    const useUnifiedMultiPart = queueItems.length >= 2 && aiEnabledEnv

    // Send initial progress message
    const progressInitial = useUnifiedMultiPart
      ? `📸 Unificando ${totalPhotos} imagens em documento único...`
      : `📸 Processando imagem 1 de ${totalPhotos}...`
    const progressMsg = await sendMessage(chatId, progressInitial)
    const progressMessageId = progressMsg?.result?.message_id

    if (useUnifiedMultiPart) {
      // Download todos os buffers em paralelo (reduz latência).
      const downloads = await Promise.all(
        queueItems.map(async (item) => {
          try {
            const filePath = await getFile(item.fileId)
            if (!filePath) return null
            const buffer = await downloadFileBuffer(filePath)
            return { buffer, item }
          } catch (err) {
            logError("falha ao baixar foto", err)
            return null
          }
        })
      )
      const ok = downloads.filter((d): d is { buffer: Buffer; item: typeof queueItems[number] } => d !== null)

      if (ok.length === 0) {
        // Todas falharam no download — o bloco abaixo trata como "nada encontrado".
      } else {
        try {
          const parsed = await parseFilesForImport(
            ok.map(({ buffer, item }) => ({
              buffer,
              mimeType: "image/jpeg",
              filename: `telegram-${item.fileId}.jpg`,
              userId,
            }))
          )

          if (parsed.kind === "success") {
            if (parsed.bank) lastBank = parsed.bank
            if (parsed.source === "ai") batchUsedAi = true
            if (parsed.fallbackReason && !batchFallbackReason) {
              batchFallbackReason = parsed.fallbackReason
            }

            for (const t of parsed.transactions) {
              const suggested = await suggestCategory(t.description, userId)
              const installment = detectInstallment(t.description)

              allTransactions.push({
                description: t.description,
                amount: t.type === "EXPENSE" ? -Math.abs(t.amount) : Math.abs(t.amount),
                date: t.date instanceof Date ? t.date : new Date(t.date),
                categoryId: suggested?.id || null,
                type: t.type || "EXPENSE",
                selected: true,
                isInstallment: installment.isInstallment,
                currentInstallment: installment.currentInstallment || null,
                totalInstallments: installment.totalInstallments || null,
              })
            }
          } else {
            console.warn("Telegram: leitura das fotos sem resultado")
          }
        } catch (err) {
          logError("falha ao ler as fotos", err)
        }
      }
    } else {
      // Caminho legado (single image OU AI desabilitada): loop sequencial,
      // cada foto é 1 chamada ao pipeline. Quando AI está desabilitada,
      // nenhum uso de quota — então não há bom motivo pra unificar.
      for (let i = 0; i < queueItems.length; i++) {
        const item = queueItems[i]

        try {
          // Download photo
          const filePath = await getFile(item.fileId)
          if (!filePath) continue
          const buffer = await downloadFileBuffer(filePath)

          // Parse via pipeline unificado (notif → AI → regex)
          const parsed = await parseFileForImport({
            buffer,
            mimeType: "image/jpeg", // Telegram photos come as JPEG
            filename: `telegram-${item.fileId}.jpg`,
            userId,
          })

          if (parsed.kind === "error") {
            // Tracking: se uma foto falhar, pula mas continua o batch.
            console.warn("Telegram: leitura da foto sem resultado")
            continue
          }

          if (parsed.bank) lastBank = parsed.bank
          if (parsed.source === "ai") batchUsedAi = true
          // Captura o primeiro fallbackReason do batch (prioridade temporal).
          if (parsed.fallbackReason && !batchFallbackReason) {
            batchFallbackReason = parsed.fallbackReason
          }

          // Categorize
          for (const t of parsed.transactions) {
            const suggested = await suggestCategory(t.description, userId)
            const installment = detectInstallment(t.description)

            allTransactions.push({
              description: t.description,
              amount: t.type === "EXPENSE" ? -Math.abs(t.amount) : Math.abs(t.amount),
              date: t.date instanceof Date ? t.date : new Date(t.date),
              categoryId: suggested?.id || null,
              type: t.type || "EXPENSE",
              selected: true,
              isInstallment: installment.isInstallment,
              currentInstallment: installment.currentInstallment || null,
              totalInstallments: installment.totalInstallments || null,
            })
          }
        } catch (error) {
          logError("falha ao ler foto", error)
        }

        // Update progress
        if (progressMessageId && i < queueItems.length - 1) {
          try {
            await editMessageText(
              chatId,
              progressMessageId,
              `📸 Processando imagem ${i + 2} de ${totalPhotos}... (${allTransactions.length} transações)`
            )
          } catch {
            // Ignore edit errors (e.g., message not modified)
          }
        }
      }
    }

    // Cleanup queue
    await prisma.telegramPhotoQueue.deleteMany({ where: { mediaGroupId, userId } })

    if (allTransactions.length === 0) {
      const msg = "Nenhuma transação encontrada nas imagens. Certifique-se de que as fotos estão claras e legíveis."
      if (progressMessageId) {
        return editMessageText(chatId, progressMessageId, msg)
      }
      return sendMessage(chatId, msg)
    }

    // Deduplicate within batch (same date + description + amount)
    const uniqueInBatch = deduplicateTransactions(allTransactions)

    // Deduplicate against database
    const { unique, duplicateCount } = await filterDuplicates(userId, uniqueInBatch)

    if (unique.length === 0) {
      const msg = `Todas as ${uniqueInBatch.length} transações já existem no sistema.`
      if (progressMessageId) {
        return editMessageText(chatId, progressMessageId, msg)
      }
      return sendMessage(chatId, msg)
    }

    const total = unique.reduce((sum, t) => sum + Math.abs(t.amount), 0)
    const inBatchDupes = allTransactions.length - uniqueInBatch.length

    // Store pending import
    await prisma.telegramPendingImport.deleteMany({
      where: { expiresAt: { lt: new Date() } },
    })

    const payload = {
      transactions: unique.map(t => ({ ...t, selected: true })),
      bank: lastBank,
      confidence: 0,
    }

    const pendingImport = await prisma.telegramPendingImport.create({
      data: {
        userId,
        chatId: String(chatId),
        payload: JSON.stringify(payload),
        origin: lastBank,
        expiresAt: pendingExpiry(),
      },
    })

    // Build summary
    const totalDupes = duplicateCount + inBatchDupes
    const lines: string[] = []

    // Header com indicador de fonte. A mensagem de fallback AGORA usa
    // `fallbackReason` estruturado ao invés de um boolean colapsado — permite
    // distinguir "quota esgotada" de "AI desabilitada" de "erro transitório".
    if (batchUsedAi && !batchFallbackReason) {
      // Sucesso AI: mostrar contador de quota como feedback positivo.
      // getUsage é best-effort — se o DB cair, não quebramos o resumo.
      let usageLine = `✨ ${lastBank || "Extrato"} — ${allTransactions.length} transações extraídas (IA)`
      try {
        const usage = await getUsage(userId)
        usageLine = `✨ ${lastBank || "Extrato"} — ${allTransactions.length} transações extraídas (IA · ${usage.used}/${usage.limit} usos neste mês)`
      } catch (err) {
        logError("falha ao ler o uso de IA", err)
      }
      lines.push(usageLine)
    } else if (batchFallbackReason) {
      const msg = telegramFallbackMessage(batchFallbackReason)
      if (msg) lines.push(msg)
      lines.push(`📊 ${lastBank || "Extrato"} — ${allTransactions.length} transações encontradas (revise com atenção)`)
    } else {
      // source=notif em todas as fotos, ou caminho sem AI habilitada e sem fallback registrado.
      lines.push(`📊 ${lastBank || "Extrato"} — ${allTransactions.length} transações encontradas`)
    }

    lines.push(`💰 Total: ${formatCurrency(total)}`)

    if (totalDupes > 0) {
      lines.push(`⚠️ ${totalDupes} duplicata(s) removida(s)`)
    }
    lines.push(`✅ ${unique.length} pronta(s) para importar`)

    const summaryText = lines.join("\n")
    const keyboard = {
      reply_markup: {
        inline_keyboard: [[
          { text: "✅ Importar", callback_data: `phcf:${pendingImport.id}` },
          { text: "📋 Revisar", callback_data: `phrv:${pendingImport.id}:0` },
          { text: "❌ Cancelar", callback_data: `phcc:${pendingImport.id}` },
        ]],
      },
    }

    if (progressMessageId) {
      return editMessageText(chatId, progressMessageId, summaryText, keyboard)
    }
    return sendMessage(chatId, summaryText, keyboard)

  } catch (error) {
    logError("falha ao processar as fotos", error)
    // Cleanup on error
    await prisma.telegramPhotoQueue.deleteMany({ where: { mediaGroupId, userId } }).catch(() => {})
    return sendMessage(chatId, "Erro ao processar as imagens. Tente novamente.")
  }
}

export async function handlePhotoConfirm(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string
): Promise<Toast> {
  const pending = await claimPending(importId, userId)
  if (!pending) return ALREADY_DONE
  if (pending === "expired") {
    await editMessageText(chatId, messageId, "Importação expirada. Envie a(s) imagem(ns) novamente.")
    return
  }

  const { transactions: allTransactions } = JSON.parse(pending.payload) as {
    transactions: Array<{
      description: string
      amount: number
      date: string | Date
      categoryId: string | null
      type: string
      selected: boolean
      isInstallment: boolean
      currentInstallment: number | null
      totalInstallments: number | null
    }>
  }

  // Only import selected transactions
  const selectedTransactions = allTransactions.filter(t => t.selected)

  if (selectedTransactions.length === 0) {
    await restorePending(pending)
    return "Nenhuma transação selecionada para importar."
  }

  const result = await importClaimed(pending, selectedTransactions)
  if (!result) {
    await editMessageText(chatId, messageId, IMPORT_FAILED, retryKeyboard("phcf", "phcc", importId))
    return
  }

  const parts = [`✅ ${result.created.length} transações importadas`]
  if (result.skippedCount > 0) parts.push(`⚠️ ${result.skippedCount} duplicatas ignoradas`)
  if (result.linkedCount > 0) parts.push(`🔗 ${result.linkedCount} vinculadas a recorrentes`)

  await editMessageText(chatId, messageId, parts.join("\n"))
}

export async function handlePhotoCancel(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string
): Promise<Toast> {
  return cancelPending({ chatId, messageId }, userId, importId, "Importação cancelada.")
}

// --- Photo review UI ---

const REVIEW_PAGE_SIZE = 5

function buildReviewPage(
  importId: string,
  transactions: Array<{
    description: string
    amount: number
    date: string | Date
    selected: boolean
    categoryId: string | null
  }>,
  categories: Array<{ id: string; name: string }>,
  page: number
): { text: string; keyboard: InlineKeyboardButton[][] } {
  const start = page * REVIEW_PAGE_SIZE
  const end = Math.min(start + REVIEW_PAGE_SIZE, transactions.length)
  const totalPages = Math.ceil(transactions.length / REVIEW_PAGE_SIZE)
  const pageItems = transactions.slice(start, end)

  const lines = [`Página ${page + 1}/${totalPages}\n`]

  for (let i = 0; i < pageItems.length; i++) {
    const t = pageItems[i]
    const globalIndex = start + i
    const status = t.selected ? "✅" : "❌"
    const dateStr = new Date(t.date).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })
    const amountStr = formatCurrency(Math.abs(t.amount))
    const catName = categories.find(c => c.id === t.categoryId)?.name || "Sem categoria"
    lines.push(`${globalIndex + 1}. ${status} ${dateStr} ${t.description}  ${amountStr}`)
    lines.push(`   └ ${catName}`)
  }

  const keyboard: InlineKeyboardButton[][] = []

  // Toggle buttons row
  const toggleRow: InlineKeyboardButton[] = pageItems.map((t, i) => ({
    text: t.selected ? `✗${start + i + 1}` : `✓${start + i + 1}`,
    callback_data: `phtg:${importId}:${start + i}:${t.selected ? 0 : 1}`,
  }))
  keyboard.push(toggleRow)

  // Category buttons row
  const catRow: InlineKeyboardButton[] = pageItems.map((_, i) => ({
    text: `📁${start + i + 1}`,
    callback_data: `phct:${importId}:${start + i}`,
  }))
  keyboard.push(catRow)

  // Pagination row
  const navRow: InlineKeyboardButton[] = []
  if (page > 0) {
    navRow.push({ text: "← Ant", callback_data: `phrv:${importId}:${page - 1}` })
  }
  if (page < totalPages - 1) {
    navRow.push({ text: "Próx →", callback_data: `phrv:${importId}:${page + 1}` })
  }
  if (navRow.length > 0) keyboard.push(navRow)

  // Back to summary
  keyboard.push([{ text: "↩ Voltar ao resumo", callback_data: `phbk:${importId}` }])

  return { text: lines.join("\n"), keyboard }
}

export async function handlePhotoReview(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string,
  page: number
) {
  const pending = await prisma.telegramPendingImport.findUnique({
    where: { id: importId },
  })
  if (!pending || pending.expiresAt < new Date() || pending.userId !== userId) {
    return editMessageText(chatId, messageId, "Importação expirada. Envie as imagens novamente.")
  }

  const { transactions } = JSON.parse(pending.payload) as {
    transactions: Array<{
      description: string; amount: number; date: string | Date;
      selected: boolean; categoryId: string | null;
    }>
  }

  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
  })

  const { text, keyboard } = buildReviewPage(importId, transactions, categories, page)

  return editMessageText(chatId, messageId, text, {
    reply_markup: { inline_keyboard: keyboard },
  })
}

/** selected é o estado pedido pelo botão. Os botões antigos não o trazem e invertem o atual. */
export async function handlePhotoToggle(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string,
  transactionIndex: number,
  selected?: boolean
) {
  const updated = await updateReview(importId, userId, ({ transactions }) => {
    const transaction = transactions[transactionIndex]
    if (transaction) transaction.selected = selected ?? !transaction.selected
  })
  if (!updated) return editMessageText(chatId, messageId, "Importação expirada.")
  return handlePhotoReview(chatId, messageId, userId, importId, Math.floor(transactionIndex / REVIEW_PAGE_SIZE))
}

export async function handlePhotoSetCategory(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string,
  transactionIndex: number,
  categoryId: string
) {
  const category = await prisma.category.findFirst({
    where: { id: categoryId, userId },
  })
  if (!category) return

  const updated = await updateReview(importId, userId, ({ transactions }) => {
    const transaction = transactions[transactionIndex]
    if (transaction) transaction.categoryId = category.id
  })
  if (!updated) return editMessageText(chatId, messageId, "Importação expirada.")
  return handlePhotoReview(chatId, messageId, userId, importId, Math.floor(transactionIndex / REVIEW_PAGE_SIZE))
}

export async function handlePhotoCategoryPicker(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string,
  transactionIndex: number
) {
  const pending = await prisma.telegramPendingImport.findUnique({
    where: { id: importId },
  })
  if (!pending || pending.expiresAt < new Date() || pending.userId !== userId) {
    return editMessageText(chatId, messageId, "Importação expirada.")
  }

  const { transactions } = JSON.parse(pending.payload) as {
    transactions: Array<{ description: string; amount: number }>
  }
  const t = transactions[transactionIndex]
  if (!t) return

  const categories = await prisma.category.findMany({
    where: { userId },
    orderBy: { name: "asc" },
  })

  const keyboard: InlineKeyboardButton[][] = []
  for (let i = 0; i < categories.length; i += 2) {
    const row: InlineKeyboardButton[] = [
      { text: categories[i].name, callback_data: `phsc:${importId}:${transactionIndex}:${categories[i].id}` },
    ]
    if (i + 1 < categories.length) {
      row.push({
        text: categories[i + 1].name,
        callback_data: `phsc:${importId}:${transactionIndex}:${categories[i + 1].id}`,
      })
    }
    keyboard.push(row)
  }

  const page = Math.floor(transactionIndex / REVIEW_PAGE_SIZE)
  keyboard.push([{ text: "↩ Voltar", callback_data: `phrv:${importId}:${page}` }])

  const amountStr = formatCurrency(Math.abs(t.amount))
  return editMessageText(
    chatId,
    messageId,
    `Selecione a categoria:\n\n📝 ${t.description}\n💰 ${amountStr}`,
    { reply_markup: { inline_keyboard: keyboard } }
  )
}

export async function handlePhotoBackToSummary(
  chatId: number,
  messageId: number,
  userId: string,
  importId: string
) {
  const pending = await prisma.telegramPendingImport.findUnique({
    where: { id: importId },
  })
  if (!pending || pending.expiresAt < new Date() || pending.userId !== userId) {
    return editMessageText(chatId, messageId, "Importação expirada.")
  }

  const { transactions, bank } = JSON.parse(pending.payload) as {
    transactions: Array<{ amount: number; selected: boolean }>
    bank: string
  }

  const selected = transactions.filter(t => t.selected)
  const deselected = transactions.length - selected.length
  const total = selected.reduce((sum, t) => sum + Math.abs(t.amount), 0)

  const lines = [
    `📊 ${bank || "Extrato"} — ${transactions.length} transações`,
    `💰 Total selecionado: ${formatCurrency(total)}`,
  ]
  if (deselected > 0) {
    lines.push(`❌ ${deselected} desmarcada(s)`)
  }
  lines.push(`✅ ${selected.length} pronta(s) para importar`)

  return editMessageText(chatId, messageId, lines.join("\n"), {
    reply_markup: {
      inline_keyboard: [[
        { text: "✅ Importar", callback_data: `phcf:${importId}` },
        { text: "📋 Revisar", callback_data: `phrv:${importId}:0` },
        { text: "❌ Cancelar", callback_data: `phcc:${importId}` },
      ]],
    },
  })
}
