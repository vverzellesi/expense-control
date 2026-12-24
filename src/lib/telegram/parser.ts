/**
 * Leitura de valores, dias e períodos no texto da mensagem. Sem banco e sem rede.
 *
 * "Hoje" é sempre o dia em São Paulo: o servidor roda em UTC, onde o dia vira às 21h.
 */
import { addMonthsClamped, getBusinessToday, getMonthBoundaries, getYearBoundaries } from "@/lib/date-utils"

export interface ParsedExpense {
  description: string
  amount: number
  date: Date
}

export interface Span {
  start: number
  end: number
}

export interface AmountMatch extends Span {
  value: number
  /** Tem "R$", "reais" ou parecido. */
  hasCurrency: boolean
  hasCents: boolean
}

export interface Period {
  start: Date
  end: Date
  /** Para títulos: "dezembro", "ontem", "últimos 7 dias". */
  label: string
}

const MAX_AMOUNT = 10_000_000

/** Minúsculas e sem acento, com o mesmo comprimento do texto, para as posições valerem nos dois. */
export function fold(text: string): string {
  return text
    .split("")
    .map(char => {
      const plain = char.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      return plain.length === 1 ? plain : char
    })
    .join("")
}

/** Troca os trechos por espaços, sem mudar as posições do resto. */
export function blank(text: string, spans: Span[]): string {
  return spans.reduce(
    (result, { start, end }) => result.slice(0, start) + " ".repeat(end - start) + result.slice(end),
    text
  )
}

export const squeeze = (text: string) => text.replace(/\s+/g, " ").trim()

const AMOUNT =
  /(r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*(?:mil|k)(?![a-z0-9]))?(\s*(?:reais|real|contos?|pilas?|paus?)(?![a-z0-9]))?/g

/** Valores no texto já passado por fold. Ignora números colados em letras, frações e porcentagens. */
export function findAmounts(folded: string): AmountMatch[] {
  const found: AmountMatch[] = []
  const regex = new RegExp(AMOUNT.source, "g")
  let match: RegExpExecArray | null
  while ((match = regex.exec(folded)) !== null) {
    const [whole, currency, digits, thousands, word] = match
    const start = match.index
    const end = start + whole.length
    const before = folded[start - 1] ?? " "
    const after = folded.slice(end, end + 2)
    // Colado em letra, fração, porcentagem ou horário ("24h", "3/10", "14:30").
    // "25 de março" é dia, mesmo quando nome de rua.
    if (new RegExp(`^\\s+de\\s+(?:${MONTH_WORDS})(?![a-z])`).test(folded.slice(end))) continue
    if (/[a-z0-9.,/:]/.test(before) || /^(?:[a-z0-9/%ºª]|[.,:]\d)/.test(after)) continue
    const hasThousandsDot = /\.\d{3}/.test(digits)
    const plain = hasThousandsDot ? digits.replace(/\./g, "").replace(",", ".") : digits.replace(",", ".")
    const value = Math.round(parseFloat(plain) * (thousands ? 1000 : 1) * 100) / 100
    if (!(value > 0) || value > MAX_AMOUNT) continue
    // "17 reais e 90 centavos"
    const spoken = word ? /^\s+e\s+(\d{1,2})\s*centavos?(?![a-z0-9])/.exec(folded.slice(end)) : null
    if (spoken) regex.lastIndex = end + spoken[0].length
    found.push({
      start,
      end: spoken ? end + spoken[0].length : end,
      value: spoken ? Math.round(value * 100 + Number(spoken[1])) / 100 : value,
      hasCurrency: !!currency || !!word,
      hasCents: /[.,]\d{1,2}$/.test(digits),
    })
  }
  return found
}

/** Maior quantidade lida no começo da mensagem: "2 cervejas 30". */
const MAX_LEADING_QUANTITY = 12

/** Os que podem ser o valor. Mais de um é dúvida, e quem escreveu decide. */
export function amountCandidates(all: AmountMatch[], folded: string): AmountMatch[] {
  // "2 cervejas 30": o primeiro número é quantidade quando é pequeno, inteiro e menor que o outro.
  const [first, second] = all
  const isQuantity =
    all.length === 2 && !first.hasCurrency && !first.hasCents && first.value <= MAX_LEADING_QUANTITY && first.value < second.value &&
    /^\s*(?:comprei\s+)?$/.test(folded.slice(0, first.start)) && /^\s+[a-z]/.test(folded.slice(first.end))
  const amounts = isQuantity ? [second] : all
  // "99 18" e "20 na 99": é o aplicativo. "Camiseta por 99" é preço.
  const others = amounts.filter(({ value, start }) => value !== 99 || !/(?:^|\sn[ao])\s*$/.test(folded.slice(0, start)))
  return others.length > 0 ? others : amounts
}

export function pickAmount(amounts: AmountMatch[], folded: string): AmountMatch | null {
  const candidates = amountCandidates(amounts, folded)
  return candidates[candidates.length - 1] ?? null
}

const noon = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12, 0, 0)

function validDay(year: number, month: number, day: number): Date | null {
  const date = noon(year, month, day)
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null
}

export function todayAtNoon(now: Date = new Date()): Date {
  const { year, month, day } = getBusinessToday(now)
  return noon(year, month, day)
}

const addDays = (date: Date, days: number) => noon(date.getFullYear(), date.getMonth() + 1, date.getDate() + days)

export const MONTH_NAMES = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
]
export const MONTH_WORDS = fold(MONTH_NAMES.join("|"))
export const MONTH_SHORT = "jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez"

const WEEKDAYS = ["domingo", "segunda", "terca", "quarta", "quinta", "sexta", "sabado"]

export interface DayMatch extends Span {
  /** null quando a data não existe, como 31/02. */
  date: Date | null
}

/** Data mais próxima de hoje com esse dia e mês. */
function nearestDay(month: number, day: number, today: Date): Date | null {
  const year = today.getFullYear()
  const candidates = [year - 1, year, year + 1].flatMap(y => validDay(y, month, day) ?? [])
  const distance = (date: Date) => Math.abs(date.getTime() - today.getTime())
  return candidates.sort((a, b) => distance(a) - distance(b))[0] ?? null
}

/**
 * Primeiro dia citado: 05/03/2026, 5/3, 20 de novembro, dia 10, hoje, ontem, anteontem, sábado.
 * "Amanhã" só vale para lançamento.
 */
export function findDay(folded: string, now: Date = new Date(), forEntry = false): DayMatch | null {
  const today = todayAtNoon(now)
  const year = today.getFullYear()

  // Vale a última data completa: a descrição pode trazer outra.
  const full = lastMatch(/(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?![\d/])/g, folded)
  if (full) {
    const fullYear = full[3].length === 2 ? 2000 + Number(full[3]) : Number(full[3])
    return { ...spanOf(full), date: validDay(fullYear, Number(full[2]), Number(full[1])) }
  }

  const relative = (forEntry
    ? /(?:^|[^a-z])(ante\s?-?ontem|antes de ontem|ontem|hoje|hj|amanha)(?![a-z])/
    : /(?:^|[^a-z])(ante\s?-?ontem|antes de ontem|ontem|hoje|hj)(?![a-z])/).exec(folded)
  if (relative) {
    const word = relative[1]
    const start = relative.index + relative[0].length - word.length
    const days = word.startsWith("ante") ? -2 : word === "ontem" ? -1 : word === "amanha" ? 1 : 0
    return { start, end: start + word.length, date: addDays(today, days) }
  }

  const short = lastMatch(/(^|[^\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, folded)
  if (short && !/(?:parc(?:ela)?|prestacao)\.?\s*$/.test(folded.slice(0, short.index + short[1].length))) {
    const [day, month] = [Number(short[2]), Number(short[3])]
    const start = short.index + short[1].length
    return { start, end: short.index + short[0].length, date: nearestDay(month, day, today) }
  }

  // "Na 25 de março" é a rua.
  const written = new RegExp(`(?:^|\\s)((?:(?:no\\s+)?dia\\s+)?(\\d{1,2})\\s+de\\s+(${MONTH_WORDS}|${MONTH_SHORT})(?:\\s+de\\s+(20\\d{2}))?)(?![a-z0-9])`).exec(folded)
  if (written && !/(?:^|\sn)a$/.test(folded.slice(0, written.index))) {
    const month = MONTH_SHORT.split("|").indexOf(written[3].slice(0, 3)) + 1
    const start = written.index + written[0].length - written[1].length
    const date = written[4] ? validDay(Number(written[4]), month, Number(written[2])) : nearestDay(month, Number(written[2]), today)
    return { start, end: start + written[1].length, date }
  }

  const dayLastMonth = /(?:^|\s)(dia\s+(\d{1,2})\s+do\s+mes\s+passado)(?![a-z])/.exec(folded)
  if (dayLastMonth) {
    const start = dayLastMonth.index + dayLastMonth[0].length - dayLastMonth[1].length
    const previous = new Date(year, today.getMonth() - 1, 1)
    return { start, end: start + dayLastMonth[1].length, date: validDay(previous.getFullYear(), previous.getMonth() + 1, Number(dayLastMonth[2])) }
  }

  const dayOnly = /(?:^|\s)(dia\s+(\d{1,2}))(?![\d/]|[.,]\d)/.exec(folded)
  if (dayOnly) {
    const day = Number(dayOnly[2])
    const start = dayOnly.index + dayOnly[0].length - dayOnly[1].length
    const thisMonth = validDay(year, today.getMonth() + 1, day)
    const date = thisMonth && thisMonth <= today ? thisMonth : validDay(year, today.getMonth(), day)
    return { start, end: start + dayOnly[1].length, date }
  }

  const weekday = new RegExp(
    `(?:^|\\s)((?:(?:no|na|neste|nesta|ultimo|ultima)\\s+)?(${WEEKDAYS.join("|")})(?:-feira)?(?:\\s+passad[oa])?)(?![a-z])(?!\\s+(?:parcela|via|mao|vez|cobranca|mensalidade|dose|prestacao))`
  ).exec(folded)
  if (weekday) {
    const start = weekday.index + weekday[0].length - weekday[1].length
    const back = (today.getDay() - WEEKDAYS.indexOf(weekday[2]) + 7) % 7
    return { start, end: start + weekday[1].length, date: addDays(today, -back) }
  }
  return null
}

function lastMatch(regex: RegExp, text: string): RegExpExecArray | null {
  let match: RegExpExecArray | null
  let last: RegExpExecArray | null = null
  while ((match = regex.exec(text)) !== null) last = match
  return last
}

const spanOf = (match: RegExpExecArray): Span => ({ start: match.index, end: match.index + match[0].length })

/** "dezembro", com o ano quando não é o corrente. */
export function monthLabel(year: number, month: number, now: Date = new Date()): string {
  const name = MONTH_NAMES[month - 1]
  return year === getBusinessToday(now).year ? name : `${name} de ${year}`
}

export function monthPeriod(year: number, month: number, now: Date = new Date()): Period {
  const [start, end] = getMonthBoundaries(year, month)
  return { start, end, label: monthLabel(start.getFullYear(), start.getMonth() + 1, now) }
}

export function dayPeriod(from: Date, to: Date, label: string): Period {
  return {
    start: new Date(from.getFullYear(), from.getMonth(), from.getDate()),
    end: new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59, 999),
    label,
  }
}

export interface PeriodMatch extends Span {
  period: Period
}

/**
 * Período citado na pergunta. null quando não há nenhum. looseYear aceita o ano sem "em" ou
 * "de": fora de pergunta, "aluguel 2025" é valor.
 */
export function findPeriod(folded: string, now: Date = new Date(), looseYear = false): PeriodMatch | null {
  const today = todayAtNoon(now)
  const year = today.getFullYear()
  const month = today.getMonth() + 1
  const found = (match: RegExpExecArray, period: Period): PeriodMatch => {
    const lead = /^\s*/.exec(match[0])![0].length
    return { start: match.index + lead, end: match.index + match[0].length, period }
  }
  const range = findRange(folded, today)
  if (range) return range

  // "20 de novembro" é um dia, e não o mês inteiro.
  const written = findDay(folded, now)
  if (written?.date && /\d/.test(folded.slice(written.start, written.end))) return singleDay(written)

  const monday = addDays(today, -((today.getDay() + 6) % 7))

  const saturday = addDays(today, -((today.getDay() + 1) % 7))

  const rules: Array<[RegExp, (match: RegExpExecArray) => Period | null]> = [
    [/(?:^|\s)(?:nos\s+)?ultimos\s+(\d{1,3})\s+dias(?![a-z])/, ([, days]) => {
      const count = Math.max(1, Math.min(365, Number(days)))
      return dayPeriod(addDays(today, 1 - count), today, `últimos ${count} dias`)
    }],
    [/(?:^|\s)(?:nos\s+)?ultimos\s+(\d{1,2})\s+meses(?![a-z])/, ([, months]) => {
      const count = Math.max(1, Math.min(12, Number(months)))
      const start = addDays(addMonthsClamped(today, -count), 1)
      return dayPeriod(start, today, count === 1 ? "último mês" : `últimos ${count} meses`)
    }],
    [/(?:^|\s)(?:nas\s+)?ultimas\s+(\d{1,2})\s+semanas(?![a-z])/, ([, weeks]) => {
      const count = Math.max(1, Math.min(52, Number(weeks)))
      return dayPeriod(addDays(today, 1 - count * 7), today, `últimas ${count} semanas`)
    }],
    [/(?:^|\s)(?:n?o\s+|n?es[ts]e\s+)?(?:fim|final)\s+de\s+semana(?:\s+passado)?(?![a-z])/, () => {
      const sunday = addDays(saturday, 1)
      return dayPeriod(saturday, sunday > today ? today : sunday, "fim de semana")
    }],
    [/(?:^|\s)(?:n?a\s+)?semana\s+passada(?![a-z])/, () => dayPeriod(addDays(monday, -7), addDays(monday, -1), "semana passada")],
    [/(?:^|\s)(?:n?es[ts]a\s+|[dn]a\s+)?semana(?![a-z])/, () => dayPeriod(monday, today, "esta semana")],
    [/(?:^|\s)(?:n?o\s+)?(?:mes\s+passado|ultimo\s+mes)(?![a-z])/, () => monthPeriod(year, month - 1, now)],
    [/(?:^|\s)(?:n?o\s+)?ano\s+passado(?![a-z])/, () => yearPeriod(year - 1)],
    [new RegExp(`(?:^|\\s)(?:(?:em|de)\\s+)?(${MONTH_WORDS})(?:\\s*(?:de|/)\\s*(20\\d{2}|\\d{2})|\\s+(20\\d{2}))?(?![a-z0-9])`), match => namedMonth(match)],
    [new RegExp(`(?:^|\\s)(?:em|de|do\\s+mes\\s+de)\\s+(${MONTH_SHORT})(?:\\s*(?:de|/)\\s*(20\\d{2}|\\d{2})|\\s+(20\\d{2}))?(?![a-z0-9])`), match => namedMonth(match)],
    [/(?:^|\s)(?:n?es[ts]e\s+|[dn]?o\s+)?mes(?![a-z])/, () => monthPeriod(year, month, now)],
    [/(?:^|\s)(?:n?es[ts]e\s+|[dn]o\s+)ano(?![a-z])/, () => yearPeriod(year)],
    [looseYear ? /(?:^|\s)(?:(?:em|de)\s+)?(20\d{2})(?![\d/.,])/ : /(?:^|\s)(?:em|de)\s+(20\d{2})(?![\d/.,])/, ([, value]) =>
      Number(value) >= year - 5 && Number(value) <= year ? yearPeriod(Number(value)) : null],
  ]

  function namedMonth([, name, joinedYear, looseFullYear]: RegExpExecArray): Period {
    const writtenYear = joinedYear ?? looseFullYear
    const target = MONTH_SHORT.split("|").indexOf(name.slice(0, 3)) + 1
    if (writtenYear) return monthPeriod(writtenYear.length === 2 ? 2000 + Number(writtenYear) : Number(writtenYear), target, now)
    // Sem ano, o mais recente que já começou.
    return monthPeriod(target > month ? year - 1 : year, target, now)
  }

  for (const [regex, toPeriod] of rules) {
    const match = regex.exec(folded)
    const period = match && toPeriod(match)
    if (match && period) return found(match, period)
  }

  return written?.date ? singleDay(written) : null

  function singleDay(day: DayMatch): PeriodMatch {
    // Pergunta de gasto olha para trás: 20/01, em dezembro, é o janeiro que já passou.
    const found = day.date!
    const date = found > today ? noon(found.getFullYear() - 1, found.getMonth() + 1, found.getDate()) : found
    const diff = Math.round((today.getTime() - date.getTime()) / 86_400_000)
    const short = `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`
    const label = diff === 0 ? "hoje" : diff === 1 ? "ontem" : `dia ${short}`
    return { start: day.start, end: day.end, period: dayPeriod(date, date, label) }
  }
}

const RANGE = new RegExp(
  `(?:^|\\s)((?:de|do|entre)\\s+(?:dia\\s+)?(\\d{1,2})(?:/(\\d{1,2}))?\\s+(?:a|ao|ate|e)\\s+(?:o\\s+)?(?:dia\\s+)?(\\d{1,2})(?:/(\\d{1,2})|\\s+de\\s+(${MONTH_WORDS}|${MONTH_SHORT}))?)(?![a-z0-9/])`
)

/** "De 1 a 15 de novembro", "de 20/11 a 05/12", "de 1 a 15". O mais recente que já começou. */
function findRange(folded: string, today: Date): PeriodMatch | null {
  const match = RANGE.exec(folded)
  if (!match) return null
  const [, text, fromDay, fromMonth, toDay, toMonth, toName] = match
  const endMonth = toName ? MONTH_SHORT.split("|").indexOf(toName.slice(0, 3)) + 1 : Number(toMonth ?? fromMonth ?? today.getMonth() + 1)
  const startMonth = Number(fromMonth ?? endMonth)
  const hasMonth = !!(toName ?? toMonth ?? fromMonth)
  // Sem mês escrito, "do dia 25 ao dia 30" é deste mês ou do anterior.
  const previous = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  const attempts: Array<[number, number, number]> = hasMonth
    ? [today.getFullYear(), today.getFullYear() - 1].map(year => [year, startMonth, endMonth])
    : [[today.getFullYear(), endMonth, endMonth], [previous.getFullYear(), previous.getMonth() + 1, previous.getMonth() + 1]]
  for (const [year, firstMonth, lastMonth] of attempts) {
    const from = validDay(firstMonth > lastMonth ? year - 1 : year, firstMonth, Number(fromDay))
    const to = validDay(year, lastMonth, Number(toDay))
    if (!from || !to || from > to || from > today) continue
    const written = (date: Date) =>
      `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}${date.getFullYear() === today.getFullYear() ? "" : `/${date.getFullYear()}`}`
    const start = match.index + match[0].length - text.length
    return { start, end: start + text.length, period: dayPeriod(from, to, `${written(from)} a ${written(to)}`) }
  }
  return null
}

function yearPeriod(year: number): Period {
  const [start, end] = getYearBoundaries(year)
  return { start, end, label: String(year) }
}

const ENTRY_VERBS =
  /^(?:eu|ja|quero|gastei|paguei|comprei|lancar?|registrar?|anotar?|despesa|receita|deu|foi|foram|recebi|caiu|entrou|ganhei)(?![a-z0-9])\s*/
const LEADING_WORDS = /^(?:n[oa]s?|em|com|d[eoa]s?|pr[ao]s?|para|por|os?|as?|uma?)(?=\s)\s*/
const TRAILING_WORDS = /\s+(?:n[oa]s?|em|com|d[eoa]s?|pr[ao]s?|para|por|r\$|=|-|:)$/

/** Descrição do lançamento: o que sobra sem valor, data, verbo e preposições soltas. */
function cleanDescription(rest: string, startsWithAmount: boolean): string {
  // "Pix de 80 da Ana" sem o valor vira "Pix da Ana".
  let text = squeeze(rest).replace(/(^|\s)de (d[aeo]s?)(?=\s)/gi, "$1$2").replace(/^[+=:,;.\-\s]+/, "").replace(/[,;:\s]+$/, "")
  let hadVerb = false
  for (let match = ENTRY_VERBS.exec(fold(text)); match && match[0].length > 0; match = ENTRY_VERBS.exec(fold(text))) {
    if (match[0].length >= text.length) return ""
    text = text.slice(match[0].length)
    hadVerb = true
  }
  if (hadVerb || startsWithAmount) {
    for (let match = LEADING_WORDS.exec(fold(text)); match; match = LEADING_WORDS.exec(fold(text))) text = text.slice(match[0].length)
  }
  for (let match = TRAILING_WORDS.exec(fold(text)); match; match = TRAILING_WORDS.exec(fold(text))) text = text.slice(0, match.index)
  return text.trim()
}

/** Maior descrição aceita: a mensagem inteira pode vir colada. */
export const MAX_DESCRIPTION = 200

export type ExpenseReading =
  | { type: "one"; entry: ParsedExpense }
  /** Dois números podem ser o valor: "gastei 80 em 2 pizzas". Quem escreveu decide. */
  | { type: "choice"; options: ParsedExpense[] }
  /** "uber 23, ifood 45": mais de um lançamento na mesma mensagem. */
  | { type: "multiple" }

export function readExpense(input: string, now: Date = new Date()): ExpenseReading | null {
  const text = input.normalize("NFC").trim()
  if (!text) return null
  const folded = fold(text)
  const day = findDay(folded, now, true)
  if (day && !day.date) return null
  const withoutDay = day ? blank(folded, [day]) : folded
  const amounts = findAmounts(withoutDay)
  const candidates = amountCandidates(amounts, withoutDay)
  if (candidates.length === 0) return null

  // Vale entre todos os números: em "uber 23 e mercado 30,00" os dois são lançamentos.
  const separated = amounts.slice(1).some((next, i) => /[,;\n+]|\se\s/.test(folded.slice(amounts[i].end, next.start)))
  if (candidates.length > 2 || separated) return { type: "multiple" }

  const options = candidates.flatMap(amount => {
    const spans = day ? [day, amount] : [amount]
    const startsWithAmount = !/[a-z0-9]/.test(withoutDay.slice(0, amount.start))
    const description = cleanDescription(blank(text, spans), startsWithAmount).slice(0, MAX_DESCRIPTION)
    if (!description) return []
    return [{
      description: description.charAt(0).toUpperCase() + description.slice(1),
      amount: amount.value,
      date: day?.date ?? todayAtNoon(now),
    }]
  })
  if (options.length === 0) return null
  return options.length === 1 ? { type: "one", entry: options[0] } : { type: "choice", options }
}

export function parseExpenseMessage(input: string, now: Date = new Date()): ParsedExpense | null {
  const reading = readExpense(input, now)
  return reading?.type === "one" ? reading.entry : null
}
