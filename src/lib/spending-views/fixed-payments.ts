/**
 * Pagamentos de contas fixas que ficaram sem vínculo com o cadastro, para o filtro "Só o dia a
 * dia" do calendário. Sem acesso a banco e sem gravar nada.
 *
 * O vínculo automático aceita um pagamento por mês e depende do nome. Ficam soltos o segundo Pix
 * do mês para a mesma pessoa e o boleto que só traz o nome do banco. Um lançamento é pagamento de
 * fixa quando:
 * - tem o mesmo favorecido e a mesma categoria de um pagamento já vinculado a uma fixa;
 * - é um boleto que reconstructRecurringPayments reconhece por conta, categoria e valor;
 * - tem o nome da fixa e valor até 7% do cadastro, em qualquer conta. Com a mesma categoria do
 *   cadastro em pelo menos dois meses, o favorecido passa a valer também com outros valores.
 */
import { near } from "@/lib/commitments/forecast";
import { normalizeDescription } from "@/lib/commitments/classification";
import { monthIndexOf, toCents } from "@/lib/commitments/months";
import { recognizedPayments, reconstructRecurringPayments } from "@/lib/commitments/recurring-payments";
import { matchRecurring } from "@/lib/recurring-matcher";

export interface FixedCandidate {
  id: string;
  date: Date;
  amount: number;
  origin: string;
  categoryId: string | null;
  description: string;
  recurringExpenseId: string | null;
}

export interface FixedExpense {
  id: string;
  description: string;
  origin: string;
  categoryId: string | null;
  defaultAmount: number;
}

const TRUSTED_MONTHS = 2;
const MIN_LETTERS = 4;
/** Cidade e país no fim das compras de cartão, separados por vários espaços. */
const CARD_PLACE = /\s{2,}[^\s*][^*]*\b(?:BRA|USA)\s*$/i;
const PAYMENT_PREFIX = /^(?:PIX ENVIADO (?:PARA|A)|PAGAMENTO (?:DE )?BOLETO)\s+/;
const isBoleto = (description: string) => /\bBOLETO\b/.test(normalizeDescription(description));

/** Quem recebeu, igual entre extrato, Pix e cartão. null quando o texto não identifica ninguém. */
export function payeeOf(description: string): string | null {
  const payee = normalizeDescription(description.replace(CARD_PLACE, "")).replace(PAYMENT_PREFIX, "").replace(/\s*\*\s*/g, "*");
  return payee.replace(/[^A-Z]/g, "").length >= MIN_LETTERS ? payee : null;
}

const keyOf = ({ description, categoryId }: FixedCandidate) => {
  const payee = payeeOf(description);
  return payee && categoryId ? `${categoryId}|${payee}` : null;
};

/** Ids dos lançamentos sem vínculo que são pagamento de fixa. candidates traz também os vinculados. */
export function unlinkedFixedPayments(recurrings: FixedExpense[], candidates: FixedCandidate[]): Set<string> {
  const ids = new Set<string>();
  if (recurrings.length === 0) return ids;
  const known = new Set(recurrings.map(({ id }) => id));
  const free = candidates.filter(({ recurringExpenseId }) => !recurringExpenseId);

  const payees = new Set<string>();
  for (const candidate of candidates) {
    const key = keyOf(candidate);
    if (key && candidate.recurringExpenseId && known.has(candidate.recurringExpenseId)) payees.add(key);
  }

  const monthsByName = new Map<string, Set<number>>();
  for (const candidate of free) {
    const { recurring } = matchRecurring({ description: candidate.description, categoryId: candidate.categoryId }, recurrings, () => false);
    if (!recurring || !near(toCents(Math.abs(candidate.amount)), toCents(Math.abs(recurring.defaultAmount)))) continue;
    ids.add(candidate.id);
    const key = keyOf(candidate);
    if (!key || recurring.categoryId !== candidate.categoryId) continue;
    monthsByName.set(key, (monthsByName.get(key) ?? new Set<number>()).add(monthIndexOf(candidate.date)));
  }
  monthsByName.forEach((months, key) => {
    if (months.size >= TRUSTED_MONTHS) payees.add(key);
  });

  const payments = reconstructRecurringPayments(
    recurrings,
    // Só boletos concorrem: outra compra de valor parecido tomaria a vaga do mês.
    candidates.map((candidate) => ({ ...candidate, isExcluded: !isBoleto(candidate.description), isRefund: false }))
  );
  recognizedPayments(payments).forEach((_payment, id) => ids.add(id));

  for (const candidate of free) {
    const key = keyOf(candidate);
    if (key && payees.has(key)) ids.add(candidate.id);
  }
  return ids;
}
