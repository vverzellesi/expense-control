/**
 * O que a pessoa quer com a mensagem. Regras simples, sem banco e sem IA: a mesma frase dá
 * sempre a mesma resposta e nenhum dado sai do app.
 *
 * PERGUNTA VENCE VALOR. "Posso gastar 200 em lazer?" tem valor e não é despesa. Na dúvida a
 * mensagem vira consulta, que não grava nada.
 */
import { getBusinessToday } from "@/lib/date-utils"
import {
  blank,
  findAmounts,
  findDay,
  findPeriod,
  fold,
  MONTH_SHORT,
  MONTH_WORDS,
  monthPeriod,
  pickAmount,
  readExpense,
  squeeze,
  todayAtNoon,
  type ParsedExpense,
  type Period,
} from "./parser"

export interface NamedCategory {
  id: string
  name: string
}

export interface Vocabulary {
  categories: NamedCategory[]
  /** Nomes dos cartões de crédito, para "fatura do itaú". */
  cards: string[]
}

/** De quem é a pergunta: categoria, estabelecimento, mais de uma categoria possível, ou tudo. */
export type Subject =
  | { type: "all" }
  | { type: "category"; category: NamedCategory }
  | { type: "options"; term: string; categories: NamedCategory[] }
  | { type: "merchant"; term: string }

/** Até quando olhar os vencimentos: quantos dias à frente, ou o fim do mês. */
export type UpcomingRange = number | "month" | "nextMonth"
const UPCOMING_DAYS = 15

export type Intent =
  | { type: "menu" | "help" | "thanks" | "unlink" | "undo" | "uncategorized" | "installments" | "multiple" | "whichDay" | "transfer" | "useButtons" | "unknown" }
  | { type: "income"; period: Period | null }
  | { type: "dailySummary"; enable: boolean | null }
  | { type: "summary"; period: Period | null }
  | { type: "budget"; subject: Subject }
  /** Pediu para mudar o limite, o que só o app faz. */
  | { type: "budgetEdit"; subject: Subject }
  | { type: "afford"; amount: number; subject: Subject }
  | { type: "spending"; subject: Subject; period: Period | null; term: string; periodText: string }
  | { type: "list"; subject: Subject; period: Period | null; amount: number | null; above?: boolean; largest?: boolean }
  | { type: "bill"; card: string | null; period: Period | null; isPayment: boolean }
  | { type: "upcoming"; range: UpcomingRange }
  /** Mais de uma opção quando não dá para saber qual número é o valor. */
  | { type: "entry"; kind: "EXPENSE" | "INCOME"; options: ParsedExpense[] }
  /** "E lazer?", "e mês passado?": completa a consulta anterior. */
  | { type: "followUp"; term: string; periodText: string }

const word = (list: string) => new RegExp(`(?:^|[^a-z0-9])(?:${list})(?![a-z0-9])`)

const GREETING = /^(?:oi+e?|ola|opa|e ai|bom dia|boa tarde|boa noite|menu|inicio|comecar)[\s!.?]*$/
/** "Oi, quanto tenho pra mercado?" */
const GREETING_LEAD = /^(?:oi+e?|ola|opa|e ai|bom dia|boa tarde|boa noite)[\s,!.]+(?=\S)/
const THANKS = /^(?:obrigad[oa]|obg|valeu|vlw|ok|blz|beleza|show|perfeito|legal|top)[\s!.]*$/
const ANSWER = /^(?:sim|s|nao|n|confirm[ao]r?|cancel[ao]r?)[\s!.]*$/
const HELP = word("ajuda|help|comandos?|o que (?:voce|vc) (?:faz|sabe)|o ?q (?:voce|vc) faz|oq (?:voce|vc) faz|como funciona")
const UNDO = /^(?:desfaz(?:er)?|apagar? (?:o )?ultimo.*|cancelar? (?:o )?ultimo.*)[\s!.?]*$/
const UNCATEGORIZED = word("sem categoria|categorizar|classificar|revisar")
const BILL = word("faturas?|cartao|cartoes")
const BILL_PAYMENT = word("paguei|pagamento|pago|pagar|pgto")
const CARD_DATES = /(?:^|\s)(?:fecha|vira|vence)(?:\s|$)/
const UPCOMING = word("vence|vencem|vencer|vencimentos?|contas?|boletos?|a pagar|compromissos?|assinaturas?|parcelas?|falta pagar|proximos pagamentos|vou pagar")
const BUDGET = word(
  "orcamentos?|limites?|resta|restam|restou|sobra|ainda tenho|ainda posso|ainda da|tenho (?:pra|para|de|em|no|na)|quanto tenho|disponivel|estourei|estourou|estourad[oa]s?|passei|posso gastar|estourar|(?:da|quanto) (?:pra|para) gastar|gastar por dia"
)
const BUDGET_EDIT = word("mudar?|muda|alterar?|altera|aumentar?|aumenta|diminuir?|diminui|definir?|define|colocar?|coloca|trocar?|troca|ajustar?|ajusta")
const BUDGET_WORD = word("orcamentos?|limites?")
const AFFORD = word("quero gastar|posso|da pra|da para|cabe|estoura|estouro|se eu|consigo")
const LATEST = word("ultim[oa]s +(?:compras|gastos|despesas|lancamentos)")
/** Números que contam itens ou dias, e não dinheiro: "últimas 10 compras", "as 5 maiores". */
const COUNTS = [/(?:^|\s)(?:ultim[oa]s|proxim[oa]s|top|maiores)\s+\d{1,3}(?![\d.,])/, /(?:^|\s)\d{1,3}\s+(?:ultim[oa]s|proxim[oa]s|maiores)(?![a-z])/]
const LARGEST = word("maior(?:es)?|top")
const PURCHASES = /(?:^|\s)(?:compras?|gastos?|despesas?|lancamentos?)(?![a-z])/
const COMPARE = word("comparar?|comparad[oa]|comparacao|x|versus|vs|a mais que|a menos que")
const ABOVE = word("acima de|mais de|maior(?:es)? (?:que|de)|a partir de")
const DID_PAY = word("paguei|gastei|comprei|pagou|foi")
const NOT_PAID = word("nao (?:foi |foram )?(?:paguei|pag[oa]s?)|falta pagar")
const LIST = word(
  "ultim[oa]s|lancamentos?|transac(?:ao|oes)|extrato|compras (?:de|da|do|em|no|na)|(?:o que|oq|que) (?:eu )?(?:comprei|gastei|paguei)|cade|quando (?:foi|paguei|comprei)|ja paguei|lista|listar"
)
const INCOME_QUERY = word("receitas?|rendas?|recebi|entrou|ganhei|caiu|salario")
const SUMMARY = word("resumo|balanco|como (?:estou|to|ta|esta|foi|anda)|visao do mes|saldo|sobrou")
const SPENDING = word("gastei|gastos?|gastando|gastar|gastou|despesas?|foi|quanto|qto|qnto|qnt|quant|total|onde|categorias?")
const NEXT_MONTH = word("mes que vem|proximo mes")

/** Frases que perguntam mesmo quando trazem um valor. */
const QUESTION = [
  /\?/,
  word("quanto|quantos|qto|qnto|qnt|quant|posso|da pra|da para|cabe|estoura|estourei|cade|nao|consigo|se eu|quero gastar"),
  word("ultim[oa]s|proxim[oa]s|gastos|resumo|limites?|orcamentos?|acima de|abaixo de|maiores|maior que|top"),
  /^(?:como|qual|quais|quando|qnd|onde|o que|oq|que|tem|ver|mostrar?|listar?|achar?|procurar?|buscar?)\s/,
]
/** Pedido explícito de lançamento: "quero lançar uber 23". */
const ENTRY_REQUEST = /^(?:quero |queria )?(?:lancar?|registrar?|anotar?)\s/
const INCOME_WORDS = word(
  "recebi|recebid[oa]|caiu|entrou|ganhei|salario|me pagaram|me pagou|vendi|venda d[eoa]|cashback|rendimentos?|comissao|freela|freelance|restituicao|dividendos?|bonus|decimo terceiro"
)
/** Salário que a pessoa paga. */
const PAID_SALARY = word("salario d[aeo] (?:minha |meu )?(?:empregad[oa]|diarista|baba|faxineira|motorista|funcionari[oa]|cuidador[a]?|caseir[oa]|cozinheira|jardineiro|secretaria|estagiari[oa])")
/** Sem dia certo, a data gravada seria inventada. */
const TRANSFER = /^(?:eu )?(?:transferi|transferencia|apliquei|investi|guardei)(?![a-z])/
const VAGUE_DAY = word("semana passada|mes passado|ano passado|semana que vem|mes que vem|proxim[oa] (?:semana|mes)")
const DUE = word("vence|vencem|vencer|vencimentos?")
const PAID_BY_ME = word("paguei|gastei|comprei|pagamento")
const SPENT_BY_ME = word("paguei|gastei")
const REFUND = word("estorno|reembolso|devolucao")
const INSTALLMENTS = /(?:^|\s)\d{1,2}\s?(?:x|vezes|parcelas)(?![a-z0-9])/

/** Palavras que não dizem de quê é a pergunta. Só saem das pontas: "Pão de Açúcar" fica inteiro. */
const EDGE_WORDS = new Set(
  (
    "a o as os um uma e eu ja ainda so ate la ai hj no na nos nas em com de do da dos das pra pro para por ao que q " +
    "quanto quantos qto qnto qnt quant qual quais quando qnd onde oq como cade " +
    "tenho tem tinha tive posso poderia da consigo cabe foi fiz fica ficou deu esta estou ta to tou sera vai vou " +
    "gastei gasto gastos gastar gastando gastou gasta paguei pago pagar comprei compro despesa despesas nao " +
    "resta restam restou sobra sobrou sobrando falta disponivel estoura estourei estourou estourado estourada passei limite limites " +
    "orcamento orcamentos total valor saldo categoria categorias dia mais menos meu minha meus minhas " +
    "esse essa este esta nesse nessa neste nesta desse dessa isso agora aqui " +
    "ver mostra mostrar mostre lista listar buscar busca procurar procura achar acha me diz diga fala quero saber " +
    "ultimas ultimos ultima ultimo lancamentos lancamento transacoes transacao extrato fatura faturas cartao cartoes " +
    "fecha vira vence se passado comigo hein por favor pf pfv credito debito conta contas boleto boletos consigo " +
    "mudar muda alterar altera aumentar aumenta diminuir diminui definir define colocar coloca trocar troca ajustar ajusta " +
    "top maiores maior acima abaixo partir hoje minimo parte toda todo inteira atrasada atrasado proxima anterior aberta fechada foram eram sao houve teve vem devo estourar muito mais comparar compara comparado x versus vs"
  ).split(" ")
)

/** Nomes que as pessoas usam no lugar do nome da categoria. */
const SYNONYMS: Record<string, string> = {
  comida: "alimentacao",
  comer: "alimentacao",
  supermercado: "mercado",
  feira: "mercado",
  casa: "moradia",
  estudo: "educacao",
  estudos: "educacao",
  diversao: "lazer",
}

function trimEdges(text: string): string {
  const words = text.replace(/[?!;:"“”']+/g, " ").replace(/(?:^|\s)[.,]+|[.,]+(?=\s|$)/g, " ").split(/\s+/).filter(Boolean)
  while (words.length > 0 && EDGE_WORDS.has(words[0])) words.shift()
  while (words.length > 0 && EDGE_WORDS.has(words[words.length - 1])) words.pop()
  return words.join(" ")
}

function distance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const current = [i]
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    previous = current
  }
  return previous[b.length]
}

/**
 * Categoria que o termo cita: nome inteiro, começo do nome ou nome com erro de digitação.
 * "Mercado Livre" não é a categoria Mercado: com palavra a mais, é estabelecimento.
 */
export function resolveSubject(term: string, categories: NamedCategory[]): Subject {
  const text = squeeze(fold(term))
  if (!text) return { type: "all" }
  const named = categories.map(category => ({ category, name: squeeze(fold(category.name)) }))
  const wanted = SYNONYMS[text] ?? text

  const exact = named.find(({ name }) => name === text) ?? named.find(({ name }) => name === wanted)
  if (exact) return { type: "category", category: exact.category }

  const choose = (matches: typeof named): Subject | null => {
    if (matches.length === 0) return null
    return matches.length === 1
      ? { type: "category", category: matches[0].category }
      : { type: "options", term: text, categories: matches.map(({ category }) => category) }
  }
  if (text.length >= 4) {
    const prefix = choose(named.filter(({ name }) => name.startsWith(text) || name.split(" ").some(part => part.startsWith(text))))
    if (prefix) return prefix
    const tolerance = text.length >= 9 ? 2 : 1
    const scored = named.map(item => ({ item, score: distance(text, item.name) })).filter(({ score }) => score <= tolerance)
    const best = Math.min(...scored.map(({ score }) => score))
    const typo = choose(scored.filter(({ score }) => score === best).map(({ item }) => item))
    if (typo) return typo
  }
  return { type: "merchant", term: text }
}

/**
 * Cartão citado, ou undefined quando o texto fala de outra coisa ("fatura da vivo"). Com a
 * palavra fatura basta uma parte do nome: "fatura itaú uniclass". Sem ela, "uber no cartão c6"
 * é uma compra, por isso todas as palavras precisam ser do cartão.
 */
function resolveCard(term: string, cards: string[], partial = false): string | null | undefined {
  if (!term) return null
  const words = term.split(" ")
  const parts = cards.map(card => ({ card, names: fold(card).split(/\s+/).filter(name => !/^cart(?:ao|oes)$/.test(name) && !EDGE_WORDS.has(name)) }))
  const exact = parts.find(({ names }) => words.filter(item => item !== "cartao").every(item => names.includes(item)))
  const loose = partial ? parts.find(({ names }) => words.some(item => names.includes(item))) : undefined
  return (exact ?? loose)?.card
}

/** "/menu@bot argumentos" → comando e argumentos. */
function parseCommand(text: string): { command: string; args: string } | null {
  const match = /^\/([a-z0-9_]+)(?:@\S+)?(?:\s+([\s\S]*))?$/i.exec(text)
  return match && { command: match[1].toLowerCase(), args: (match[2] ?? "").trim() }
}

export function interpretMessage(input: string, vocabulary: Vocabulary, now: Date = new Date()): Intent {
  const typed = input.normalize("NFC").trim()
  const text = typed.slice(GREETING_LEAD.exec(fold(typed))?.[0].length ?? 0)
  const parsed = parseCommand(text)
  if (parsed) return interpretCommand(parsed.command, parsed.args, vocabulary, now)
  // Barra inicial nunca chega ao lançamento de despesa.
  if (!text || text.startsWith("/")) return { type: "unknown" }

  const folded = squeeze(fold(text))
  if (GREETING.test(folded)) return { type: "menu" }
  if (THANKS.test(folded)) return { type: "thanks" }
  if (UNDO.test(folded)) return { type: "undo" }
  if (ANSWER.test(folded)) return { type: "useButtons" }

  const isQuestion = !ENTRY_REQUEST.test(folded) && QUESTION.some(pattern => pattern.test(folded))
  // Valor com moeda ou centavos nunca é ano: "aluguel 2025,00".
  const written = findAmounts(folded).filter(({ hasCurrency, hasCents }) => hasCurrency || hasCents)
  const period = findPeriod(blank(folded, written), now, isQuestion)
  const withoutPeriod = period ? blank(folded, [period]) : folded
  const withoutCount = COUNTS.reduce(
    (current, regex) => current.replace(regex, match => match.replace(/\d/g, " ")),
    withoutPeriod
  )
  const amount = pickAmount(findAmounts(withoutCount), withoutCount)
  const withoutAmount = amount ? blank(withoutCount, [amount]) : withoutCount
  const term = trimEdges(withoutAmount)
  // Sem o período: "nos últimos 7 dias" não é pedido de lista.
  const query = squeeze(withoutCount)

  if (BILL.test(folded)) {
    const card = resolveCard(term, vocabulary.cards, word("faturas?").test(folded))
    // "Fatura" sozinha ou de um cartão nunca é despesa: as compras já contam.
    if (card !== undefined) {
      const { year, month } = getBusinessToday(now)
      return {
        type: "bill",
        card,
        period: NEXT_MONTH.test(folded) ? monthPeriod(year, month + 1, now) : period?.period ?? null,
        isPayment: !!amount && !isQuestion && BILL_PAYMENT.test(folded),
      }
    }
  }

  if (amount && !isQuestion) {
    if (TRANSFER.test(folded)) return { type: "transfer" }
    if (INSTALLMENTS.test(folded)) return { type: "installments" }
    const reading = readExpense(text.replace(/^\+\s*/, ""), now)
    if (reading?.type === "multiple") return { type: "multiple" }
    if (reading && VAGUE_DAY.test(folded) && !findDay(folded, now, true)) return { type: "whichDay" }
    if (reading) {
      const isIncome = text.startsWith("+") || (REFUND.test(folded) && !SPENT_BY_ME.test(folded)) || (INCOME_WORDS.test(folded) && !PAID_BY_ME.test(folded) && !PAID_SALARY.test(folded))
      return { type: "entry", kind: isIncome ? "INCOME" : "EXPENSE", options: reading.type === "one" ? [reading.entry] : reading.options }
    }
    // Só o número: "99" pode ser o estabelecimento.
    return /^\d{1,3}$/.test(folded)
      ? spending({ type: "merchant", term: folded }, null, folded, "")
      : { type: "unknown" }
  }

  if (LARGEST.test(query) && PURCHASES.test(query) && !ABOVE.test(query)) {
    const subject = resolveSubject(trimEdges(withoutAmount.replace(PURCHASES, " ")), vocabulary.categories)
    return { type: "list", subject, period: period?.period ?? null, amount: null, largest: true }
  }
  if (!amount && COMPARE.test(query)) {
    // A visão do mês e a da categoria já comparam com o mês anterior.
    return categoryIntent(term, vocabulary) ?? { type: "summary", period: null }
  }
  if (LATEST.test(query)) {
    // Em "últimas compras", compras não é a categoria.
    const subject = resolveSubject(trimEdges(withoutAmount.replace(/compras/, "")), vocabulary.categories)
    return { type: "list", subject, period: period?.period ?? null, amount: amount?.value ?? null }
  }
  const subject = resolveSubject(term, vocabulary.categories)
  const periodText = period ? folded.slice(period.start, period.end) : ""

  if (BUDGET_WORD.test(query) && BUDGET_EDIT.test(query)) return { type: "budgetEdit", subject }
  if (amount && AFFORD.test(folded)) return { type: "afford", amount: amount.value, subject }
  if (amount) {
    // "Gastei mais de 500 em mercado?" pergunta do total, e não de compras acima de 500.
    if (ABOVE.test(query) && !SPENT_BY_ME.test(folded)) {
      const subject = resolveSubject(trimEdges(withoutAmount.replace(PURCHASES, " ")), vocabulary.categories)
      return { type: "list", subject, period: period?.period ?? null, amount: amount.value, above: true }
    }
    return word("gastei|gasto|gastos").test(folded) && !word("nao").test(folded)
      ? spending(subject, period?.period ?? null, term, periodText)
      : { type: "list", subject, period: period?.period ?? null, amount: amount.value }
  }

  if (/^e\s/.test(folded) && (term || periodText) && !word("ai").test(folded)) return { type: "followUp", term, periodText }
  if (HELP.test(query)) return { type: "help" }
  if (UNCATEGORIZED.test(query)) return { type: "uncategorized" }
  const card = CARD_DATES.test(folded) && term ? resolveCard(term, vocabulary.cards) : null
  if (card) return { type: "bill", card, period: null, isPayment: false }
  // "Já paguei a conta de luz?" pergunta do que passou.
  const isPast = !!period && period.period.end < todayAtNoon(now)
  const asksPaid = (isPast && !DUE.test(query)) || (DID_PAY.test(folded) && !NOT_PAID.test(folded))
  if ((UPCOMING.test(query) && !asksPaid) || NEXT_MONTH.test(folded)) return { type: "upcoming", range: upcomingRange(folded, now) }
  // O orçamento vale para agora: hoje, esta semana ou este mês. Com outro período, a pergunta é de gasto.
  if (BUDGET.test(query) && (!period || includesNow(period.period, now))) return { type: "budget", subject }
  if (LIST.test(query)) return { type: "list", subject, period: period?.period ?? null, amount: null }
  if (INCOME_QUERY.test(query)) return { type: "income", period: period?.period ?? null }
  if (SUMMARY.test(query) && subject.type !== "category") return { type: "summary", period: period?.period ?? null }
  if (SPENDING.test(query) || period) return spending(subject, period?.period ?? null, term, periodText)

  // Só o nome: categoria mostra o orçamento, estabelecimento mostra o gasto.
  if (subject.type === "category" || subject.type === "options") return { type: "budget", subject }
  if (subject.type === "merchant" && term.split(" ").length <= 4) return spending(subject, null, term, periodText)
  return { type: "unknown" }
}

function categoryIntent(term: string, { categories }: Vocabulary): Intent | null {
  const subject = resolveSubject(term, categories)
  return subject.type === "category" ? { type: "budget", subject } : null
}

function spending(subject: Subject, period: Period | null, term: string, periodText: string): Intent {
  return { type: "spending", subject, period, term, periodText }
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Dias até a data. Vencimento olha para a frente: "em janeiro" e "dia 5" são os próximos. */
function daysUntil(folded: string, now: Date): number | null {
  const today = todayAtNoon(now)
  const [year, month] = [today.getFullYear(), today.getMonth()]
  const count = (date: Date) => Math.round((date.getTime() - today.getTime()) / DAY_MS)
  const day = /(?:^|\s)dia\s+(\d{1,2})(?!\d)/.exec(folded)
  const name = new RegExp(`(?:^|\\s)(${MONTH_WORDS})(?![a-z])`).exec(folded)
  if (!day && !name) return null
  const wanted = name ? MONTH_SHORT.split("|").indexOf(name[1].slice(0, 3)) : month
  const lastDay = (y: number, m: number) => new Date(y, m + 1, 0).getDate()
  const at = (y: number, m: number) => new Date(y, m, day ? Math.min(Number(day[1]), lastDay(y, m)) : lastDay(y, m), 12)
  const first = at(year, wanted)
  return count(first >= today ? first : name ? at(year + 1, wanted) : at(year, month + 1))
}

function upcomingRange(folded: string, now: Date): UpcomingRange {
  if (NEXT_MONTH.test(folded)) return "nextMonth"
  if (word("amanha").test(folded)) return 1
  if (word("hoje|hj").test(folded)) return 0
  const until = daysUntil(folded, now)
  if (until !== null) return until
  const days = /proximos\s+(\d{1,2})\s+dias/.exec(folded)
  if (days) return Math.max(1, Math.min(60, Number(days[1])))
  if (word("semana").test(folded)) return 7
  return word("mes").test(folded) ? "month" : UPCOMING_DAYS
}

const MAX_BUDGET_SPAN_MS = 32 * 24 * 60 * 60 * 1000

function includesNow({ start, end }: Period, now: Date): boolean {
  const today = todayAtNoon(now)
  return start <= today && end >= today && end.getTime() - start.getTime() < MAX_BUDGET_SPAN_MS
}

function interpretCommand(command: string, args: string, vocabulary: Vocabulary, now: Date): Intent {
  const folded = squeeze(fold(args))
  const period = findPeriod(folded, now, true)
  const periodText = period ? folded.slice(period.start, period.end) : ""
  const term = trimEdges(period ? blank(folded, [period]) : folded)
  const subject = resolveSubject(term, vocabulary.categories)
  switch (command) {
    case "start":
    case "menu":
      return { type: "menu" }
    case "ajuda":
    case "help":
      return { type: "help" }
    case "desvincular":
      return { type: "unlink" }
    case "desfazer":
      return { type: "undo" }
    case "orcamento":
    case "orcamentos":
      return { type: "budget", subject }
    case "gastos":
      return spending(subject, period?.period ?? null, term, periodText)
    case "resumo":
      return { type: "summary", period: period?.period ?? null }
    case "ultimas":
    case "ultimos":
      return { type: "list", subject, period: period?.period ?? null, amount: null }
    case "fatura":
    case "faturas":
      return { type: "bill", card: resolveCard(term, vocabulary.cards) ?? null, period: period?.period ?? null, isPayment: false }
    case "vencimentos":
      return { type: "upcoming", range: upcomingRange(folded, now) }
    case "semcategoria":
      return { type: "uncategorized" }
    case "resumodiario":
      return { type: "dailySummary", enable: /^(?:sim|ligar?|on|ativar?)$/.test(folded) ? true : /^(?:nao|desligar?|off|desativar?)$/.test(folded) ? false : null }
    default:
      return { type: "unknown" }
  }
}
