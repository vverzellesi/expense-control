/**
 * Nome de exibição de um estabelecimento, igual em todas as telas de gasto. Só para mostrar:
 * chaves, agrupamento, filtros e links continuam com normalizeMerchant.
 */
import { merchantLabel } from "@/lib/merchant-display";
import { normalizeMerchant, stripInstallmentMarker } from "@/lib/merchant-normalizer";
import type { SpendingEntry } from "@/lib/spending";

// No estabelecimento interessa quem recebeu. No lançamento individual o prefixo fica.
const PAYMENT_PREFIX = /^(?:Pagamento Boleto|Pagamento de boleto|Pix enviado para|Pix enviado a|Pix recebido de)\s+/i;

/** Nome do estabelecimento a partir da descrição original: sem parcela e sem prefixo de pagamento. */
export function merchantName(description: string): string {
  const label = merchantLabel(stripInstallmentMarker(description));
  const name = label.replace(PAYMENT_PREFIX, "").trim();
  return /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(name) ? name : label;
}

/** A mesma chave de agrupamento de explore.ts e month.ts. */
export const merchantKey = ({ transaction, isRefund }: Pick<SpendingEntry, "transaction" | "isRefund">) =>
  normalizeMerchant(transaction.description, { isRefund });

/**
 * Nome de cada chave pela descrição original do lançamento de maior valor. A primeira lista
 * tem precedência: o período atual decide o nome quando o estabelecimento aparece nos dois.
 */
export function merchantNames(...lists: SpendingEntry[][]): Map<string, string> {
  const largest = new Map<string, SpendingEntry>();
  for (const list of lists) {
    const seen = new Map<string, SpendingEntry>();
    for (const entry of list) {
      const key = merchantKey(entry);
      if (largest.has(key)) continue;
      const best = seen.get(key);
      if (!best || Math.abs(entry.amount) > Math.abs(best.amount)) seen.set(key, entry);
    }
    seen.forEach((entry, key) => largest.set(key, entry));
  }
  return new Map(Array.from(largest, ([key, { transaction }]) => [key, merchantName(transaction.description)]));
}

/** Caracteres que cabem na coluna mais estreita de nome das listas de estabelecimento. */
export const VISIBLE_NAME_CHARS = 18;

export interface DisplayName {
  /** O que a linha mostra. */
  shown: string;
  /** Nome inteiro, para o título ao passar o mouse e para leitor de tela. */
  full: string;
  /** Texto que separa dois itens com o mesmo nome, quando houver. */
  original?: string;
}

/**
 * Nomes de uma lista que continuam diferentes depois do corte. Nome igual a outro leva o texto
 * original ao lado. Nomes longos que começam iguais mostram a primeira palavra e o que os
 * diferencia, como "Unimed … Odonto" e "Unimed … Medico".
 */
export function displayNames(items: Array<{ label: string; original: string }>, max = VISIBLE_NAME_CHARS): DisplayName[] {
  const fold = (text: string) => text.toLocaleLowerCase("pt-BR");
  const exact = new Map<string, number>();
  items.forEach(({ label }) => exact.set(fold(label), (exact.get(fold(label)) ?? 0) + 1));
  return items.map(({ label, original }) => {
    if (exact.get(fold(label))! > 1) return { shown: label, full: label, original };
    if (label.length <= max) return { shown: label, full: label };
    const head = fold(label.slice(0, max));
    const others = items.filter((other) => fold(other.label) !== fold(label) && fold(other.label.slice(0, max)) === head);
    if (others.length === 0) return { shown: label, full: label };
    // Palavras iguais no começo de todos os nomes que colidem.
    const words = label.split(" ");
    let same = 0;
    while (same < words.length - 1 && others.every((other) => fold(other.label.split(" ")[same] ?? "") === fold(words[same]))) same++;
    const rest = words.slice(Math.max(same, 1)).join(" ");
    return { shown: same > 0 ? `${words[0]} … ${rest}` : label, full: label };
  });
}
