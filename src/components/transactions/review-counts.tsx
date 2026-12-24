"use client";

import { useEffect, useState, type ReactNode } from "react";
import { UNCATEGORIZED_ID } from "@/lib/constants";

/** Mês do calendário ou intervalo de dias (AAAA-MM-DD). */
export type ReviewScope = { month: number; year: number } | { startDate: string; endDate: string };

export interface ReviewCounts {
  /** Saídas sem categoria que dá para categorizar: o mesmo número do menu e da lista de revisão. */
  reviewable: number;
  /** Compras no cartão sem nome que ainda são provisórias. */
  awaiting: number;
}

/** Consulta de /api/transactions/count com a mesma regra do contador do menu. */
export function reviewCountQuery(scope: ReviewScope, excludePending: boolean): string {
  const params = new URLSearchParams({ categoryId: UNCATEGORIZED_ID, type: "EXPENSE" });
  if ("startDate" in scope) {
    params.set("startDate", scope.startDate);
    params.set("endDate", scope.endDate);
  } else {
    params.set("month", String(scope.month));
    params.set("year", String(scope.year));
  }
  if (excludePending) params.set("excludePendingUnnamed", "true");
  return `/api/transactions/count?${params}`;
}

async function countOf(url: string, signal: AbortSignal): Promise<number> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error("Falha ao contar lançamentos sem categoria");
  const { count } = await response.json();
  if (typeof count !== "number") throw new Error("Contagem inesperada");
  return count;
}

/** Quantos lançamentos sem categoria dá para revisar e quantos esperam o banco. null enquanto carrega ou se falhar. */
export function useReviewCounts(scope: ReviewScope | null, version = 0): ReviewCounts | null {
  const [counts, setCounts] = useState<{ key: string; value: ReviewCounts } | null>(null);
  const key = scope ? reviewCountQuery(scope, false) : "";

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    Promise.all([countOf(reviewCountQuery(scope, false), controller.signal), countOf(reviewCountQuery(scope, true), controller.signal)])
      .then(([all, reviewable]) => setCounts({ key, value: { reviewable, awaiting: Math.max(0, all - reviewable) } }))
      .catch((error) => {
        // Sem a contagem, a linha mostra só "Revisar lançamentos".
        if (!controller.signal.aborted) console.error("Error counting uncategorized transactions:", error);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, version]);

  return counts?.key === key ? counts.value : null;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/**
 * Texto da linha "Sem categoria". "Revisar" só aparece quando há o que categorizar. O que
 * espera o nome do banco fica em cinza, porque não há nada a fazer por enquanto.
 */
export function reviewNote(counts: ReviewCounts | null): { note?: ReactNode; canReview: boolean } {
  if (!counts) return { note: "Revisar lançamentos", canReview: true };
  const { reviewable, awaiting } = counts;
  const waiting = `${awaiting} aguardando o banco`;
  if (reviewable === 0) {
    return { note: awaiting > 0 ? <span className="font-normal text-muted-foreground">{waiting}</span> : undefined, canReview: false };
  }
  return {
    note: (
      <>
        Revisar {plural(reviewable, "lançamento", "lançamentos")}
        {awaiting > 0 && (
          <span className="font-normal text-muted-foreground">
            {" · "}
            <span className="whitespace-nowrap">{waiting}</span>
          </span>
        )}
      </>
    ),
    canReview: true,
  };
}
