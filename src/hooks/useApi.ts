import { useCallback, useEffect, useRef, useState } from "react";

/** Respostas já recebidas, por endereço. Vive enquanto a página está aberta. */
export type ApiCache = Map<string, unknown>;

export function useApiCache(): ApiCache {
  const cache = useRef<ApiCache>();
  cache.current ??= new Map();
  return cache.current;
}

export interface ApiState<T> {
  data: T | undefined;
  loading: boolean;
  failed: boolean;
  retry: () => void;
}

/** GET em JSON. Com url nula, não busca. Resposta atrasada de outro endereço é descartada. */
export function useApi<T>(url: string | null, cache: ApiCache): ApiState<T> {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!url || cache.has(url)) return;
    const controller = new AbortController();
    setFailedUrl(null);
    fetch(url, { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`${url} respondeu ${response.status}`);
        return response.json();
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        cache.set(url, data);
        setVersion((current) => current + 1);
      })
      .catch((error) => {
        if (controller.signal.aborted) return;
        console.error("Erro ao buscar dados:", error);
        setFailedUrl(url);
      });
    return () => controller.abort();
  }, [url, cache, version]);

  const retry = useCallback(() => {
    setFailedUrl(null);
    setVersion((current) => current + 1);
  }, []);

  const data = url ? (cache.get(url) as T | undefined) : undefined;
  const failed = url !== null && data === undefined && failedUrl === url;
  return { data, failed, loading: url !== null && data === undefined && !failed, retry };
}
