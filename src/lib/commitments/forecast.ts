import { hasEffectiveChange, monthKey, ruleFor } from "@/lib/card-cycle";
import { billedCards } from "@/lib/card-bill";
import { isPendingCardEntry, type SpendingTransaction } from "@/lib/spending";
import { toLocalDateString } from "@/lib/utils";
import { normalizeDescription } from "./classification";
import type { CommitmentRecurring, CommitmentsInput } from "./commitments";
import { dayInMonth, fromCents, monthIndexOf, toCents } from "./months";
import type { CommitmentForecast, ForecastReviewItem } from "./types";

type Row = { transaction: SpendingTransaction; cents: number };

const isBoleto = (text: string) => /\bBOLETO\b/.test(normalizeDescription(text));

// O extrato nem sempre traz um campo de beneficiário. Compare o nome completo
// disponível na descrição, sem aceitar uma palavra isolada de um nome maior.
function identity(description: string) {
  return normalizeDescription(description)
    .replace(/\b(PAGAMENTO|PAGTO|PGTO|PAG|PIX|DEBITO|BOLETO|BANCARIO|DE|DO|DA|LTDA|MENSAL)\b/g, " ")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

// O nome do banco sozinho não identifica o locador. Exija repetição em
// competências distintas, além da mesma conta, categoria e faixa de valor.
const RENT_VARIATION_PERCENT = 7;
const RENT_HISTORY_MONTHS = 3;
/** Valor até 7% longe do de referência. Também usado pela Projeção para achar o boleto de uma fixa. */
export const near = (amount: number, reference: number) =>
  Math.abs(amount - reference) * 100 <= reference * RENT_VARIATION_PERCENT;

function rentHistory(row: Row, recurring: CommitmentRecurring, cents: number, history: Row[]): string | null {
  const tx = row.transaction;
  const description = normalizeDescription(recurring.description);
  if (!/\bALUGUEL\b/.test(description) || /\b(CARRO|VEICULO|EQUIPAMENTO)\b/.test(description)) return null;
  if (!tx.origin.trim() || tx.origin !== recurring.origin || !tx.categoryId || tx.categoryId !== recurring.categoryId ||
      !isBoleto(tx.description) || !near(row.cents, cents)) return null;
  const name = identity(tx.description);
  if (!/[A-Z]{3}/.test(name) || /\b(CONDOMINIO|IPTU|SEGURO|FINANCIAMENTO)\b/.test(name)) return null;
  const months = new Set<number>();
  for (const { transaction: other, cents: value } of history) {
    if (other.origin !== tx.origin || other.categoryId !== tx.categoryId || !near(value, row.cents)) continue;
    if (identity(other.description) === name) months.add(monthIndexOf(other.date));
  }
  if (months.size < 2) return null;
  return `Boletos com a mesma descrição, origem, categoria e valor próximo em ${months.size} meses anteriores. O histórico não confirma o beneficiário.`;
}

function evidence(row: Row, recurring: CommitmentRecurring, previous?: SpendingTransaction): string | null {
  const tx = row.transaction;
  if (!tx.origin.trim() || tx.origin !== recurring.origin) return null;
  if (tx.categoryId && recurring.categoryId && tx.categoryId !== recurring.categoryId) return null;
  const category = tx.categoryId && tx.categoryId === recurring.categoryId;
  const name = identity(tx.description);
  const expected = identity(recurring.description);
  const known = previous && isBoleto(previous.description) ? identity(previous.description) : "";
  const sameParty = known && known !== expected && known === name;
  const rent = (text: string) => /^ALUGUEL( (APARTAMENTO|APTO))?$/.test(text);
  const rentTicket = rent(expected) && category && isBoleto(tx.description) &&
    /\b(IMOBILIARIA|LOCACAO IMOBILIARIA)\b/.test(name) && Math.abs(tx.date.getDate() - recurring.dayOfMonth) <= 3;

  if (!/[A-Z]{3}/.test(name) || /^(CONTA|MENSALIDADE|SERVICO|COMPRA|COBRANCA|FATURA)$/.test(name)) return null;
  if (known && known !== expected && !sameParty) return null;
  if (!sameParty && name !== expected && !(rent(name) && rent(expected)) && !rentTicket) return null;
  const match = sameParty ? "beneficiário de boleto anterior" : rentTicket ? "imobiliária perto do vencimento" : "descrição";
  return `Coincidem origem, mês, ${category ? "categoria, " : ""}valor e ${match}.`;
}

/** Só sugere uma hipótese quando o par é único nos dois sentidos. */
export function forecastReviews(
  rows: Row[],
  pending: CommitmentRecurring[],
  today: Date,
  isExcluded: (tx: SpendingTransaction) => boolean,
): ForecastReviewItem[] {
  const month = monthIndexOf(today);
  const previous = new Map<string, Row>();
  const candidates: Row[] = [];
  const history: Row[] = [];
  for (const row of rows) {
    const tx = row.transaction;
    if (tx.date > today || tx.isInstallment || tx.installmentId || row.cents <= 0) continue;
    if (tx.recurringExpenseId) {
      const last = previous.get(tx.recurringExpenseId);
      if (!last || tx.date > last.transaction.date) previous.set(tx.recurringExpenseId, row);
      continue;
    }
    const ago = month - monthIndexOf(tx.date);
    if (ago > RENT_HISTORY_MONTHS || !(isBoleto(tx.description) || (ago === 0 && tx.isFixed))) continue;
    if (isExcluded(tx)) continue;
    if (ago === 0) candidates.push(row);
    else history.push(row);
  }

  const matches: Array<{ row: Row; review: ForecastReviewItem }> = [];
  const used = new Set<Row>();
  const shared = new Set<Row>();
  for (const recurring of pending) {
    const last = previous.get(recurring.id);
    const cents = last?.cents ?? toCents(Math.abs(recurring.defaultAmount));
    const options = [];
    for (const row of candidates) {
      const exact = row.cents === cents ? evidence(row, recurring, last?.transaction) : null;
      const reason = exact ?? rentHistory(row, recurring, cents, history);
      if (!reason) continue;
      if (used.has(row)) shared.add(row);
      used.add(row);
      options.push({ row, reason });
    }
    if (options.length !== 1) continue;
    const [{ row, reason }] = options;
    matches.push({ row, review: {
      recurringId: recurring.id, recordedDate: toLocalDateString(row.transaction.date),
      method: isBoleto(row.transaction.description) ? "boleto" : "fixed",
      amount: fromCents(cents), recordedAmount: fromCents(row.cents), reason,
    } });
  }
  return matches.filter(({ row }) => !shared.has(row)).map(({ review }) => review);
}

/** Só há estimativa se o cadastro identifica um cartão e não há pagamento registrado. */
export function forecastCashBills(
  { endOfToday, cards: origins, ledger, recurrings }: CommitmentsInput,
  detailedIds: Set<string>,
): CommitmentForecast["cashBills"] {
  const month = monthIndexOf(endOfToday);
  const cards = origins.map(origin => origin.name);
  const key = monthKey(endOfToday.getFullYear(), endOfToday.getMonth() + 1);
  type Bill = CommitmentForecast["cashBills"][number];
  const estimates = new Map<string, Bill>();
  const conflicts = new Set<string>();
  const cardById = new Map<string, string>();
  for (const item of recurrings) {
    if (!detailedIds.has(item.id)) continue;
    const billed = billedCards(item.description, cards, item.origin);
    if (billed.length !== 1) continue;
    const [card] = billed;
    cardById.set(item.id, card);
    const origin = origins.find(o => o.name === card);
    const due = origin && hasEffectiveChange(origin, key) ? ruleFor(origin, key).dueDateDay : null;
    const date = toLocalDateString(dayInMonth(month, due ?? item.dayOfMonth));
    const amount = fromCents(toCents(Math.abs(item.defaultAmount)));
    const existing = estimates.get(card);
    if (existing && (existing.amount !== amount || existing.date !== date)) conflicts.add(card);
    if (amount > 0) estimates.set(card, { card, date, amount });
  }

  // Lançamentos têm precedência sobre estimativas. Não use o saldo ajustado
  // no livro de consumo como valor de caixa.
  const recorded = new Map<string, Bill>();
  const covered = new Set(ledger.billEvents.filter(({ date }) => monthIndexOf(date) === month).map(({ origin }) => origin));
  for (const { transaction: tx, isRefund } of ledger.expenses) {
    if (isRefund || monthIndexOf(tx.date) !== month || isPendingCardEntry(tx)) continue;
    const linked = tx.recurringExpenseId && cardById.get(tx.recurringExpenseId);
    const billed = billedCards(tx.description, cards, tx.origin);
    const card = linked || (billed.length === 1 ? billed[0] : null);
    if (!card || !estimates.has(card)) continue;
    covered.add(card);
    if (tx.date > endOfToday && !cards.includes(tx.origin)) {
      recorded.set(tx.id, {
        card, date: toLocalDateString(tx.date), amount: fromCents(toCents(Math.abs(tx.amount))), confirmed: true,
      });
    }
  }
  const bills = Array.from(estimates.values()).filter(({ card }) => !covered.has(card) && !conflicts.has(card));
  bills.push(...Array.from(recorded.values()));
  return bills.sort((a, b) => a.date.localeCompare(b.date));
}
