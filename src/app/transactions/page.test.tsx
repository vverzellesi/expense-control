import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const query = vi.hoisted(() => ({ current: new URLSearchParams() }));
vi.mock("next/navigation", () => ({ useSearchParams: () => query.current }));
vi.mock("@/lib/hooks", () => ({ useScrollLock: () => {}, useMediaQuery: () => false }));

import TransactionsPage from "./page";

function mockFetch(transactions: unknown[] = []) {
  const fetchMock = vi.fn((url: string) =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve(url.startsWith("/api/transactions?") ? transactions : []),
    })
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
    // Seletor do computador e etiqueta do filtro ativo
    expect((await screen.findAllByText("Sem categoria")).length).toBeGreaterThanOrEqual(2);
  });

  it("chegar com filtro na URL não abre a gaveta por cima da lista", async () => {
    query.current = new URLSearchParams("categoryId=uncategorized");
    const fetchMock = mockFetch();
    render(<TransactionsPage />);
    await waitFor(() => expect(transactionCalls(fetchMock).length).toBeGreaterThan(0));
    expect(screen.queryByRole("button", { name: "Aplicar Filtros" })).toBeNull();
  });

  it("não envia categoria quando não há filtro", async () => {
    const fetchMock = mockFetch();
    render(<TransactionsPage />);
    await waitFor(() => expect(transactionCalls(fetchMock).length).toBeGreaterThan(0));
    expect(transactionCalls(fetchMock).at(-1)).not.toContain("categoryId");
    expect(await screen.findByText("Nenhuma transação encontrada")).toBeInTheDocument();
  });
});

describe("/transactions: lista", () => {
  const base = {
    date: "2026-03-10T12:00:00",
    origin: "Conta de teste",
    category: null,
    categoryId: null,
    tags: null,
    isInstallment: false,
    isFixed: false,
  };

  it("mostra gasto sem sinal, entrada com mais e ações em um menu", async () => {
    query.current = new URLSearchParams("month=3&year=2026");
    mockFetch([
      { ...base, id: "1", description: "Padaria", amount: -12.5, type: "EXPENSE" },
      { ...base, id: "2", description: "Salário", amount: 100, type: "INCOME", tags: "inválido" },
    ]);
    render(<TransactionsPage />);

    const expense = (await screen.findByText("Padaria")).closest("li")!;
    expect(expense).toHaveTextContent(/12,50$/);
    expect(expense).not.toHaveTextContent(/[-−]\s?12,50/);
    expect(expense).toHaveTextContent("Sem categoria, Conta de teste");
    expect(screen.getByText("Salário").closest("li")).toHaveTextContent(/\+\s?100,00/);

    fireEvent.keyDown(screen.getByRole("button", { name: "Ações de Padaria" }), { key: "Enter" });
    expect(await screen.findByRole("menuitem", { name: "Tornar recorrente" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("menuitem", { name: "Excluir" }));
    expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  });
});
