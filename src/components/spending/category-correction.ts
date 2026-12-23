import { normalizeMerchant } from "@/lib/merchant-normalizer";
import { toLocalDateString } from "@/lib/utils";
import type { Transaction } from "@/types";

export interface SavedRule {
  id: string;
  keyword: string;
  categoryId: string;
  category?: { name: string } | null;
}

/**
 * Palavra-chave da regra para o estabelecimento. As regras procuram o texto dentro da
 * descrição original, então null quando o nome normalizado não aparece nela.
 */
export function ruleKeyword(description: string, isRefund = false): string | null {
  const keyword = normalizeMerchant(description, { isRefund }).toUpperCase();
  return keyword.length >= 3 && description.toUpperCase().includes(keyword) ? keyword : null;
}

export interface RulePlan {
  keyword: string;
  /** false quando as regras atuais já levam à categoria escolhida. */
  create: boolean;
  /** Regras com a mesma palavra-chave e outra categoria, que a nova substitui. */
  replaces: SavedRule[];
  /** Regra mais antiga que casa antes da nova e leva a outra categoria. */
  overriddenBy: SavedRule | null;
}

/** A primeira regra que casa vence, da mais antiga para a mais nova. */
export function planRule(keyword: string, categoryId: string, rules: SavedRule[]): RulePlan {
  const matching = rules
    .filter((rule) => keyword.includes(rule.keyword.toUpperCase()))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const isSameKeyword = (rule: SavedRule) => rule.keyword.toUpperCase() === keyword;
  const replaces = matching.filter((rule) => isSameKeyword(rule) && rule.categoryId !== categoryId);
  const winner = matching.find((rule) => !replaces.includes(rule));
  const alreadySaved = matching.some((rule) => isSameKeyword(rule) && rule.categoryId === categoryId);
  const alreadyApplies = winner?.categoryId === categoryId;
  return {
    keyword,
    create: !alreadySaved && !alreadyApplies,
    replaces,
    overriddenBy: winner && !alreadyApplies ? winner : null,
  };
}

async function request(url: string, method = "GET", body?: unknown) {
  const response = await fetch(url, {
    method,
    ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) throw new Error(`${method} ${url.split("?")[0]} respondeu ${response.status}`);
  return response.json();
}

export const fetchRules = (): Promise<SavedRule[]> => request("/api/rules");

export interface CorrectionEntry {
  id: string;
  /** AAAA-MM-DD, como a API de exploração devolve. Sem ele, vale o dia no fuso do navegador. */
  date?: string;
}

/** O PUT grava o lançamento inteiro, então os outros campos vão como estão. */
async function changeCategory({ id, date }: CorrectionEntry, categoryId: string) {
  const transaction: Transaction = await request(`/api/transactions/${id}`);
  await request(`/api/transactions/${id}`, "PUT", {
    description: transaction.description,
    amount: transaction.amount,
    date: date ?? toLocalDateString(new Date(transaction.date)),
    type: transaction.type,
    origin: transaction.origin,
    categoryId,
    // A API descarta a etiqueta que não pertence à nova categoria.
    categoryTagId: transaction.categoryTagId,
    isFixed: transaction.isFixed,
    tags: transaction.tags,
    isInstallment: transaction.isInstallment,
    currentInstallment: transaction.currentInstallment,
    totalInstallments: transaction.totalInstallments,
    isPrivate: transaction.isPrivate,
  });
}

export interface CorrectionResult {
  updated: number;
  failed: number;
  /** null quando não foi pedida. */
  ruleSaved: boolean | null;
}

export async function applyCorrection(
  entries: CorrectionEntry[],
  categoryId: string,
  plan: RulePlan | null
): Promise<CorrectionResult> {
  let failed = 0;
  for (const entry of entries) {
    try {
      await changeCategory(entry, categoryId);
    } catch (error) {
      console.error("Error changing category:", error);
      failed += 1;
    }
  }

  let ruleSaved: boolean | null = null;
  if (plan) {
    try {
      // Cria antes de excluir: se algo falhar, a pessoa não fica sem regra.
      if (plan.create) await request("/api/rules", "POST", { keyword: plan.keyword, categoryId });
      for (const rule of plan.replaces) await request(`/api/rules?id=${rule.id}`, "DELETE");
      ruleSaved = true;
    } catch (error) {
      console.error("Error saving category rule:", error);
      ruleSaved = false;
    }
  }
  return { updated: entries.length - failed, failed, ruleSaved };
}
