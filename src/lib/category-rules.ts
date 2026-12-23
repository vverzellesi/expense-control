/**
 * Regra de categoria que vale para a descrição: a de palavra-chave mais longa entre as que
 * aparecem no texto. No empate vale a primeira da lista. Módulo sem acesso a banco.
 */
export function findCategoryRule<T extends { keyword: string }>(description: string, rules: T[]): T | null {
  const text = description.toUpperCase();
  return rules.reduce<T | null>((best, rule) => {
    if (!text.includes(rule.keyword.toUpperCase())) return best;
    return !best || rule.keyword.length > best.keyword.length ? rule : best;
  }, null);
}
