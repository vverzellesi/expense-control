import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const query = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => query.current }));
vi.mock("@/lib/hooks", () => ({ useScrollLock: () => {}, useMediaQuery: () => false }));

import TransactionsPage from "./page";

function mockFetch() {
  const fetchMock = vi.fn((_url: string) =>
    Promise.resolve({ ok: true, json: () => Promise.resolve([]) })
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const transactionCalls = (fetchMock: ReturnType<typeof mockFetch>) =>
  fetchMock.mock.calls
    .map(([url]) => url)
    .filter((url) => url.startsWith("/api/transactions?"));

describe("/transactions: filtro sem categoria", () => {
  beforeEach(() => {
    query.current = new URLSearchParams();
  });

  it("aceita categoryId=uncategorized na URL e repassa o identificador à API", async () => {
    query.current = new URLSearchParams("categoryId=uncategorized&month=3&year=2026");
    const fetchMock = mockFetch();
    render(<TransactionsPage />);

    await waitFor(() => {
      const url = transactionCalls(fetchMock).at(-1)!;
      expect(url).toContain("categoryId=uncategorized");
      expect(url).toContain("startDate=2026-03-01");
    });
    // Seletor do computador, etiqueta do filtro ativo e gaveta do celular
    expect((await screen.findAllByText("Sem categoria")).length).toBeGreaterThanOrEqual(2);
  });

  it("não envia categoria quando não há filtro", async () => {
    const fetchMock = mockFetch();
    render(<TransactionsPage />);
    await waitFor(() => expect(transactionCalls(fetchMock).length).toBeGreaterThan(0));
    expect(transactionCalls(fetchMock).at(-1)).not.toContain("categoryId");
    expect(await screen.findByText("Nenhuma transação encontrada")).toBeInTheDocument();
  });
});
