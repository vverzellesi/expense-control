/**
 * Reconhece a recorrente ou o lançamento que é a fatura de um cartão da pessoa. Só vale
 * quando a descrição não diz nada além do cartão. Na dúvida, é uma conta comum.
 */
import { classifyRecurring, normalizeDescription } from "./classification";

const BILL = /\bFATURA\b/;
const CARD = /\bCARTAO\b/;
const FILLER = new Set(["FATURA", "CARTAO", "CREDITO", "MENSAL", "DE", "DO", "DA", "DOS", "DAS"]);

const nameWords = (text: string) =>
  normalizeDescription(text).split(/[^A-Z0-9]+/).filter((word) => word !== "" && !FILLER.has(word));

/** Cartões a que a fatura pode se referir. Vazio quando não é claramente fatura de um deles. */
export function billedCards(description: string, cards: string[]): string[] {
  const text = normalizeDescription(description);
  if (!BILL.test(text)) return [];
  const words = nameWords(description);
  if (CARD.test(text)) {
    if (words.length === 0) return cards.length === 1 ? cards : [];
  } else if (words.length === 0 || ["FIXED_BILL", "NON_SUBSCRIPTION_SERVICE"].includes(classifyRecurring(description).reason)) {
    // "Fatura Vivo" é a conta de telefone, mesmo que exista um cartão com esse nome.
    return [];
  }
  return cards.filter((card) => {
    const cardWords = nameWords(card);
    return words.every((word) => cardWords.includes(word));
  });
}
