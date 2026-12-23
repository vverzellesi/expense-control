/**
 * Reconhece a recorrente ou o lançamento que é a fatura de um cartão da pessoa. Só vale
 * quando a descrição não diz nada além do cartão. Na dúvida, é uma conta comum. Módulo sem
 * acesso a banco.
 */
import { classifyRecurring, normalizeDescription } from "@/lib/commitments/classification";

const BILL = /\bFAT(?:URA)?\b/;
/** Diz que é cartão ou que é o pagamento de uma fatura. */
const CARD_OR_PAYMENT = /\b(?:CARTAO|PAG(?:AMENTO|TO?)?|PGTO)\b/;
const FILLER = new Set([
  "FATURA", "FAT", "CARTAO", "CREDITO", "MENSAL", "PAGAMENTO", "PAGTO", "PAGT", "PAG", "PGTO", "DE", "DO", "DA", "DOS", "DAS",
]);

const nameWords = (text: string) =>
  normalizeDescription(text).split(/[^A-Z0-9]+/).filter((word) => word !== "" && !FILLER.has(word));

export const mentionsBill = (description: string) => BILL.test(normalizeDescription(description));

/**
 * Cartões a que a fatura pode se referir. Vazio quando não é claramente fatura de um deles.
 * Sem nome na descrição, vale o cartão em que foi lançada ou o único cartão da pessoa.
 */
export function billedCards(description: string, cards: string[], origin?: string): string[] {
  if (!mentionsBill(description)) return [];
  const words = nameWords(description);
  if (CARD_OR_PAYMENT.test(normalizeDescription(description))) {
    if (words.length === 0) {
      if (origin !== undefined && cards.includes(origin)) return [origin];
      return cards.length === 1 ? cards : [];
    }
  } else if (words.length === 0 || ["FIXED_BILL", "NON_SUBSCRIPTION_SERVICE"].includes(classifyRecurring(description).reason)) {
    // "Fatura Vivo" é a conta de telefone, mesmo que exista um cartão com esse nome.
    return [];
  }
  return cards.filter((card) => {
    const cardWords = nameWords(card);
    return words.every((word) => cardWords.includes(word));
  });
}

/** O cartão citado pelo nome. null sem nome na descrição ou com mais de um cartão possível. */
export function namedBillCard(description: string, cards: string[]): string | null {
  const billed = nameWords(description).length > 0 ? billedCards(description, cards) : [];
  return billed.length === 1 ? billed[0] : null;
}
