/**
 * Vínculo de lançamentos com despesas recorrentes. Usado pela importação, pela prévia da
 * importação e pela sincronização da Pluggy. Módulo sem acesso a banco.
 *
 * Uma recorrente é candidata quando alguma palavra específica da sua descrição aparece no
 * lançamento. Palavras genéricas (ver GENERIC_WORDS) não contam. Entre várias candidatas,
 * vence a que casou com a palavra mais específica: a presente em menos candidatas e, em
 * igualdade, a mais longa. Empate não vincula.
 */
export type RecurringMismatchReason =
  /** Nenhuma palavra específica em comum. */
  | "no_match"
  | "different_origin"
  | "different_category"
  /** Mais de uma recorrente igualmente específica. */
  | "ambiguous"
  /** A recorrente escolhida já tem lançamento no mês. */
  | "already_linked";

export interface RecurringCandidate {
  id: string;
  description: string;
  origin: string;
  categoryId: string | null;
}

export type RecurringMatchResult<T> =
  | { recurring: T; reason: null; candidates: T[] }
  | { recurring: null; reason: RecurringMismatchReason; candidates: T[] };

// Sem acento e em minúsculas, como normalizeText devolve.
const GENERIC_WORDS = new Set(
  [
    // Palavras de ligação
    "para por com sem dos das nos nas pelo pela pelos pelas uma uns umas que via ref referente",
    // Meios de pagamento e termos de extrato
    "pix ted doc tef enviado enviada recebido recebida transferencia transferido transf",
    "pagamento pagamentos pagto pgto pago paga debito deb credito cred automatico automatica autom",
    "compra compras cartao conta contas boleto fatura faturas parcela parcelas parc deposito saque",
    "banco agencia valor lancamento",
    // Termos comuns a qualquer recorrente
    "mensal mensalidade mes anual assinatura recorrente servico servicos",
    "ltda eireli",
  ].flatMap((words) => words.split(" "))
);

function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function specificWords(description: string): string[] {
  return normalizeText(description)
    .split(/\s+/)
    .map((word) => word.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ""))
    .filter((word) => word.length > 2 && !GENERIC_WORDS.has(word));
}

/**
 * Escolhe a recorrente do lançamento ou explica por que não vinculou. Origem vazia em um
 * dos lados não elimina a candidata.
 */
export function matchRecurring<T extends RecurringCandidate>(
  transaction: { description: string; origin?: string | null; categoryId?: string | null },
  recurrings: T[],
  hasTransactionInMonth: (recurring: T) => boolean
): RecurringMatchResult<T> {
  const description = normalizeText(transaction.description);
  const byDescription = recurrings
    .map((recurring) => ({
      recurring,
      words: specificWords(recurring.description).filter((word) => description.includes(word)),
    }))
    .filter(({ words }) => words.length > 0);
  const fail = (reason: RecurringMismatchReason, candidates: typeof byDescription): RecurringMatchResult<T> => ({
    recurring: null,
    reason,
    candidates: candidates.map(({ recurring }) => recurring),
  });
  if (byDescription.length === 0) return fail("no_match", []);

  const byOrigin = byDescription.filter(
    ({ recurring }) => !transaction.origin || !recurring.origin || recurring.origin === transaction.origin
  );
  if (byOrigin.length === 0) return fail("different_origin", byDescription);

  const candidates = byOrigin.filter(
    ({ recurring }) =>
      !transaction.categoryId || !recurring.categoryId || recurring.categoryId === transaction.categoryId
  );
  if (candidates.length === 0) return fail("different_category", byOrigin);

  const frequency = (word: string) => candidates.filter(({ words }) => words.includes(word)).length;
  const ranked = candidates
    .map((candidate) => {
      const [best] = candidate.words
        .map((word) => ({ frequency: frequency(word), length: word.length }))
        .sort((a, b) => a.frequency - b.frequency || b.length - a.length);
      return { ...candidate, best };
    })
    .sort((a, b) => a.best.frequency - b.best.frequency || b.best.length - a.best.length);
  const [winner] = ranked;
  const tied = ranked.filter(
    ({ best }) => best.frequency === winner.best.frequency && best.length === winner.best.length
  );
  if (tied.length > 1) return fail("ambiguous", tied);
  if (hasTransactionInMonth(winner.recurring)) return fail("already_linked", [winner]);
  return { recurring: winner.recurring, reason: null, candidates: [winner.recurring] };
}
