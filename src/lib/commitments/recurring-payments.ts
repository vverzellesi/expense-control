/**
 * Histórico de pagamentos de cada conta fixa: as cobranças vinculadas ao cadastro mais os
 * lançamentos sem vínculo que parecem pagamentos dela, como o boleto do aluguel que só traz o
 * nome do banco emissor. Só leitura: nenhum vínculo é gravado.
 *
 * Usado pelo dia a dia da Projeção (tira esses lançamentos), pelo valor futuro das fixas
 * (recurring-amount.ts) e pelo "parece já pago" do mês corrente, em Compromissos e na Projeção.
 *
 * Um lançamento sem vínculo entra no histórico de uma fixa quando:
 * - cai num mês em que ela não tem cobrança vinculada, e no máximo um por mês;
 * - tem a mesma conta e a mesma categoria do cadastro;
 * - não é estorno, parcela, pagamento de fatura nem lançamento vinculado a outra fixa;
 * - e (a) o valor fica até 7% de algum valor já conhecido da fixa (cadastro, cobranças
 *   vinculadas e lançamentos já reconhecidos), repetindo até não entrar mais nenhum, ou
 *   (b) a mesma descrição normalizada já foi reconhecida por valor em pelo menos 2 meses.
 * As fixas de maior valor escolhem primeiro, e um lançamento serve a uma fixa só.
 */
import { normalizeDescription } from "./classification";
import { near } from "./forecast";
import { fromCents, monthIndexOf, toCents } from "./months";

export interface PaymentCandidate {
  id: string;
  date: Date;
  /** Em reais. O sinal não importa. */
  amount: number;
  origin: string;
  categoryId: string | null;
  description: string;
  recurringExpenseId: string | null;
  /** Parcela ou pagamento de fatura: nunca é pagamento de fixa. */
  isExcluded: boolean;
  isRefund: boolean;
}

export interface PaymentTarget {
  id: string;
  origin: string;
  categoryId: string | null;
  defaultAmount: number;
}

export type PaymentSource = "linked" | "amount" | "description";

export interface RecurringPayment {
  transactionId: string;
  date: Date;
  amount: number;
  description: string;
  source: PaymentSource;
}

/** Meses com o mesmo texto reconhecido por valor a partir dos quais o texto basta. */
const TRUSTED_DESCRIPTION_MONTHS = 2;

const centsOf = (candidate: PaymentCandidate) => toCents(Math.abs(candidate.amount));

export function reconstructRecurringPayments(
  recurrings: PaymentTarget[],
  candidates: PaymentCandidate[]
): Map<string, RecurringPayment[]> {
  const linkedBy = new Map<string, PaymentCandidate[]>();
  for (const candidate of candidates) {
    if (!candidate.recurringExpenseId || candidate.isRefund) continue;
    linkedBy.set(candidate.recurringExpenseId, [...(linkedBy.get(candidate.recurringExpenseId) ?? []), candidate]);
  }
  const free = candidates.filter(
    (candidate) => !candidate.recurringExpenseId && !candidate.isRefund && !candidate.isExcluded && centsOf(candidate) > 0
  );
  const known = (recurring: PaymentTarget) =>
    [toCents(Math.abs(recurring.defaultAmount)), ...(linkedBy.get(recurring.id) ?? []).map(centsOf)].filter((cents) => cents > 0);
  const largest = (recurring: PaymentTarget) => Math.max(0, ...known(recurring));
  const order = [...recurrings].sort((a, b) => largest(b) - largest(a));

  const used = new Set<string>();
  const result = new Map<string, RecurringPayment[]>();
  for (const recurring of order) {
    const linked = linkedBy.get(recurring.id) ?? [];
    const payments: RecurringPayment[] = linked.map((candidate) => toPayment(candidate, "linked"));
    const taken = new Set(linked.map(({ date }) => monthIndexOf(date)));
    const values = known(recurring);
    const own = recurring.categoryId && (recurring.origin ?? "").trim()
      ? free.filter(({ origin, categoryId }) => origin === recurring.origin && categoryId === recurring.categoryId)
      : [];
    const isOpen = (candidate: PaymentCandidate) => !used.has(candidate.id) && !taken.has(monthIndexOf(candidate.date));
    const distance = (candidate: PaymentCandidate) =>
      Math.min(...values.map((value) => Math.abs(centsOf(candidate) - value) / value));
    const accept = (candidate: PaymentCandidate, source: PaymentSource) => {
      used.add(candidate.id);
      taken.add(monthIndexOf(candidate.date));
      payments.push(toPayment(candidate, source));
    };

    // (a) Por valor, até não entrar mais nenhum. Cada mês fica com o lançamento mais próximo.
    for (;;) {
      const best = bestPerMonth(
        own.filter((candidate) => isOpen(candidate) && values.some((value) => near(centsOf(candidate), value))),
        distance
      );
      if (best.length === 0) break;
      for (const candidate of best) {
        accept(candidate, "amount");
        values.push(centsOf(candidate));
      }
    }

    // (b) Por descrição já reconhecida por valor em pelo menos 2 meses.
    const monthsByText = new Map<string, Set<number>>();
    for (const payment of payments) {
      if (payment.source !== "amount") continue;
      const text = normalizeDescription(payment.description);
      monthsByText.set(text, (monthsByText.get(text) ?? new Set()).add(monthIndexOf(payment.date)));
    }
    const trusted = new Set(
      Array.from(monthsByText.entries()).filter(([, months]) => months.size >= TRUSTED_DESCRIPTION_MONTHS).map(([text]) => text)
    );
    if (trusted.size > 0) {
      const matches = own.filter((candidate) => isOpen(candidate) && trusted.has(normalizeDescription(candidate.description)));
      for (const candidate of bestPerMonth(matches, distance)) accept(candidate, "description");
    }

    result.set(recurring.id, payments.sort((a, b) => a.date.getTime() - b.date.getTime()));
  }
  return result;
}

function toPayment(candidate: PaymentCandidate, source: PaymentSource): RecurringPayment {
  return {
    transactionId: candidate.id,
    date: candidate.date,
    amount: fromCents(centsOf(candidate)),
    description: candidate.description,
    source,
  };
}

function bestPerMonth(candidates: PaymentCandidate[], distance: (candidate: PaymentCandidate) => number): PaymentCandidate[] {
  const best = new Map<number, PaymentCandidate>();
  for (const candidate of candidates) {
    const month = monthIndexOf(candidate.date);
    const current = best.get(month);
    if (!current || distance(candidate) < distance(current)) best.set(month, candidate);
  }
  return Array.from(best.values());
}

/** Lançamentos sem vínculo reconhecidos como pagamento de alguma fixa, pelo id do lançamento. */
export function recognizedPayments(payments: Map<string, RecurringPayment[]>): Map<string, { recurringId: string; payment: RecurringPayment }> {
  const recognized = new Map<string, { recurringId: string; payment: RecurringPayment }>();
  payments.forEach((list, recurringId) => {
    for (const payment of list) {
      if (payment.source !== "linked") recognized.set(payment.transactionId, { recurringId, payment });
    }
  });
  return recognized;
}
