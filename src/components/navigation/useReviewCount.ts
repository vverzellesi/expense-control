import { useEffect, useRef, useState } from "react";
import { UNCATEGORIZED_ID } from "@/lib/constants";

const MIN_INTERVAL_MS = 30_000;

/**
 * Gastos do mês atual sem categoria, para o contador de Transações. A compra no cartão sem
 * nome que ainda é provisória fica de fora, porque o banco pode trazer o nome ao confirmar.
 */
export function useReviewCount(pathname: string, enabled = true): number {
  const [count, setCount] = useState(0);
  const lastFetchAt = useRef(0);

  useEffect(() => {
    if (!enabled) return;

    // Sem polling: só busca ao navegar ou voltar para a aba, e no máximo a cada
    // 30s. Assim o banco pode suspender enquanto ninguém usa o app.
    async function refresh() {
      if (document.hidden || Date.now() - lastFetchAt.current < MIN_INTERVAL_MS) return;
      lastFetchAt.current = Date.now();
      const today = new Date();
      const params = new URLSearchParams({
        categoryId: UNCATEGORIZED_ID,
        type: "EXPENSE",
        month: String(today.getMonth() + 1),
        year: String(today.getFullYear()),
        excludePendingUnnamed: "true",
      });
      try {
        const res = await fetch(`/api/transactions/count?${params}`);
        if (!res.ok) return;
        const data = await res.json();
        setCount(data.count ?? 0);
      } catch (error) {
        console.error("Error fetching transactions to review:", error);
      }
    }

    refresh();
    document.addEventListener("visibilitychange", refresh);
    return () => document.removeEventListener("visibilitychange", refresh);
  }, [pathname, enabled]);

  return enabled ? count : 0;
}
