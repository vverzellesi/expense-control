/**
 * Busca de lançamentos por texto. Não diferencia maiúsculas nem acentos e casa com a
 * descrição gravada ou com o nome legível mostrado nas telas. Sem acesso a banco.
 */
import { merchantLabel } from "@/lib/merchant-display";

export function normalizeSearch(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
}

/** Função que diz se uma descrição casa com o termo. Termo vazio casa com tudo. */
export function searchMatcher(term: string): (description: string) => boolean {
  const needle = normalizeSearch(term);
  if (!needle) return () => true;
  return (description) =>
    normalizeSearch(description).includes(needle) || normalizeSearch(merchantLabel(description)).includes(needle);
}
