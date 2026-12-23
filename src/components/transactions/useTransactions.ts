import { useCallback, useEffect, useRef, useState } from "react";
import type { Category, Transaction } from "@/types";
import { categoryPayload } from "./ledger";

export async function fetchList<T>(url: string, signal?: AbortSignal): Promise<T[]> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error("Falha ao buscar " + url.split("?")[0]);
  const data = await res.json();
  if (!Array.isArray(data)) throw new Error("Resposta inesperada de " + url.split("?")[0]);
  return data;
}

/** Lançamentos da consulta. Ao trocar de filtro, mantém a lista anterior até a nova chegar. */
export function useTransactions(query: string) {
  const [items, setItems] = useState<Transaction[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [version, setVersion] = useState(0);
  const latest = useRef<Transaction[]>([]);
  latest.current = items ?? [];
  const saves = useRef(new Map<string, Promise<unknown>>());

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetchList<Transaction>("/api/transactions?" + query, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setItems(data);
        setFailed(false);
        setLoading(false);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Error fetching transactions:", error);
        setFailed(true);
        setLoading(false);
      });
    return () => controller.abort();
  }, [query, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  const remove = useCallback((id: string) => {
    setItems((current) => current && current.filter((item) => item.id !== id));
  }, []);

  /**
   * Troca a categoria na tela na hora e grava em seguida. Se falhar, volta ao que
   * era e rejeita. Gravações do mesmo lançamento esperam a anterior.
   */
  const saveCategory = useCallback(
    async (transaction: Transaction, category: Category | null, tag: Transaction["categoryTag"] = null) => {
      const { id } = transaction;
      const previous = latest.current.find((item) => item.id === id) ?? transaction;
      const patch = (from: Pick<Transaction, "categoryId" | "category" | "categoryTagId" | "categoryTag">) =>
        setItems((current) => current && current.map((item) => (item.id === id ? { ...item, ...from } : item)));

      patch({ categoryId: category?.id ?? null, category, categoryTagId: tag?.id ?? null, categoryTag: tag });

      const save = (saves.current.get(id) ?? Promise.resolve())
        .catch(() => {})
        .then(async () => {
          const res = await fetch("/api/transactions/" + id, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(categoryPayload(previous, category?.id ?? null, tag?.id ?? null)),
          });
          if (!res.ok) throw new Error("Falha ao salvar a categoria");
        });
      saves.current.set(id, save);
      try {
        await save;
      } catch (error) {
        if (saves.current.get(id) === save) {
          patch({
            categoryId: previous.categoryId,
            category: previous.category,
            categoryTagId: previous.categoryTagId,
            categoryTag: previous.categoryTag,
          });
        }
        throw error;
      } finally {
        if (saves.current.get(id) === save) saves.current.delete(id);
      }
    },
    []
  );

  return { items, loading, failed, reload, remove, saveCategory };
}
