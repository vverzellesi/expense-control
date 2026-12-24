import { useSyncExternalStore } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const permissions = vi.hoisted(() => ({ canEditTransactions: true, canViewIncomes: true, loading: false }));
vi.mock("@/lib/hooks/useSpacePermissions", () => ({ useSpacePermissions: () => permissions }));
vi.mock("@/lib/hooks", () => ({ useScrollLock: () => {}, useMediaQuery: () => false }));
vi.mock("@/lib/merchant-display", () => {
  const isUnnamedCardPurchase = (description: string) => description.startsWith("Compra a Vista");
  return {
    isUnnamedCardPurchase,
    merchantLabel: (description: string) => (isUnnamedCardPurchase(description) ? "Compra no cartão, nome pendente" : description),
  };
});

// Como no Next, useSearchParams acompanha pushState, replaceState e o botão voltar.
const address = vi.hoisted(() => ({ listeners: new Set<() => void>() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => {
    const query = useSyncExternalStore(
      (listener) => {
        address.listeners.add(listener);
        return () => address.listeners.delete(listener);
      },
      () => window.location.search
    );
    return new URLSearchParams(query);
  },
}));
for (const method of ["pushState", "replaceState"] as const) {
  const original = window.history[method].bind(window.history);
  window.history[method] = (...args) => {
    original(...args);
    address.listeners.forEach((listener) => listener());
  };
}

// O jsdom não tem ResizeObserver, usado pelo Switch.
global.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

import { Toaster } from "@/components/ui/toaster";
import TransactionsPage from "./page";

const categories = ["Alimentação", "Mercado", "Transporte"].map((name) => ({
  id: name.toLowerCase(), name, color: "#000000", icon: null,
}));
const base = {
  date: "2026-03-10T15:00:00.000Z",
  createdAt: "2026-03-10T15:00:00.000Z",
  type: "EXPENSE",
  origin: "Conta de teste",
  category: null,
  categoryId: null,
  tags: null,
  isInstallment: false,
  isFixed: false,
};
const bakery = { ...base, id: "1", description: "Padaria", amount: -12.5 };
const taxi = { ...base, id: "2", description: "Táxi", amount: -30 };
const salary = { ...base, id: "3", description: "Salário", amount: 100, type: "INCOME", tags: "inválido" };
const transfer = { ...base, id: "4", description: "Entre contas", amount: -500, type: "TRANSFER" };

type Handler = (url: string, init?: RequestInit) => { status: number; body?: unknown } | undefined;

function mockApi(transactions: unknown[] = [], handler: Handler = () => undefined) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    const body = url.startsWith("/api/transactions?")
      ? transactions
      : url === "/api/categories"
        ? categories
        : [];
    const { status, body: custom } = handler(url, init) ?? { status: 200 };
    return Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(custom ?? body) });
  });
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const open = (query = "month=3&year=2026") => {
  window.history.replaceState(null, "", "/transactions?" + query);
  return render(<><TransactionsPage /><Toaster /></>);
};
const row = (id: string) => document.querySelector<HTMLElement>('[data-transaction="' + id + '"]');
const lastQuery = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls.map(([url]) => url).filter((url) => url.startsWith("/api/transactions?")).at(-1);
const saved = (fetchMock: ReturnType<typeof mockApi>) =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method === "PUT")
    .map(([url, init]) => [url, JSON.parse(String(init?.body)).categoryId]);

beforeEach(() => {
  Object.assign(permissions, { canEditTransactions: true, canViewIncomes: true });
});

describe("/transactions: lista", () => {
  it("mostra saída sem sinal, entrada com mais e transferência fora dos totais", async () => {
    mockApi([bakery, salary, transfer]);
    open();
    await screen.findByText("Padaria");
    expect(row("1")).toHaveTextContent(/12,50$/);
    expect(row("1")).not.toHaveTextContent(/[-−]\s?12,50/);
    expect(row("3")).toHaveTextContent(/\+\s?100,00/);
    expect(row("4")).toHaveTextContent("Transferência");
    expect(screen.getByText(/^Saídas/)).toHaveTextContent("12,50");
    expect(screen.getByText(/^Entradas/)).toHaveTextContent("100,00");
    expect(screen.getByText(/^Diferença/)).toHaveTextContent("87,50");
  });

  it("esconde entradas e diferença de quem não pode ver receitas", async () => {
    permissions.canViewIncomes = false;
    mockApi([bakery]);
    open();
    await screen.findByText("Padaria");
    expect(screen.queryByText(/^Entradas/)).toBeNull();
    expect(screen.queryByText(/^Diferença/)).toBeNull();
  });

  it("não oferece edição a quem só pode ver", async () => {
    permissions.canEditTransactions = false;
    mockApi([bakery]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Padaria/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    for (const name of [/Adicionar/, /^Revisar/, /Escolher categoria/, "Editar", "Excluir"]) {
      expect(screen.queryByRole("button", { name, hidden: true })).toBeNull();
    }
  });

  it("mostra o erro e carrega na nova tentativa", async () => {
    let fail = true;
    mockApi([bakery], (url) => (fail && url.startsWith("/api/transactions?") ? { status: 500 } : undefined));
    vi.spyOn(console, "error").mockImplementation(() => {});
    open();
    await screen.findByText("Não foi possível carregar os lançamentos.");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Padaria")).toBeInTheDocument();
  });

  it("explica o mês vazio e o filtro sem resultado", async () => {
    mockApi();
    const { unmount } = open("month=1&year=2020");
    expect(await screen.findByText("Nenhum lançamento em janeiro de 2020")).toBeInTheDocument();
    unmount();
    open("month=1&year=2020&origin=Conta");
    expect(await screen.findByText("Nenhum lançamento com esses filtros")).toBeInTheDocument();
  });
});

describe("/transactions: filtros", () => {
  it("repassa os filtros do endereço à API e mostra etiquetas removíveis", async () => {
    const fetchMock = mockApi([bakery]);
    open("categoryId=uncategorized&isFixed=true&month=3&year=2026");
    await screen.findByText("Padaria");
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro Fixas" }));
    await waitFor(() =>
      expect(lastQuery(fetchMock)).toBe("/api/transactions?startDate=2026-03-01&endDate=2026-03-31&categoryId=uncategorized")
    );
    expect(window.location.search).toBe("?month=3&year=2026&categoryId=uncategorized");
  });

  it("busca sem diferenciar maiúsculas e acentos e guarda no endereço", async () => {
    mockApi([bakery, taxi]);
    open();
    await screen.findByText("Padaria");
    fireEvent.change(screen.getByLabelText("Buscar lançamento"), { target: { value: "TAXI" } });
    await waitFor(() => expect(row("1")).toBeNull());
    expect(row("2")).not.toBeNull();
    expect(window.location.search).toContain("search=TAXI");
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro “TAXI”" }));
    await waitFor(() => expect(row("1")).not.toBeNull());
    expect(screen.getByLabelText("Buscar lançamento")).toHaveValue("");
  });

  it("aplica tipo, valor e datas de Mais filtros", async () => {
    const fetchMock = mockApi([bakery]);
    open();
    await screen.findByText("Padaria");
    fireEvent.click(screen.getByRole("button", { name: "Mais filtros" }));
    const panel = await screen.findByRole("dialog");
    fireEvent.click(within(panel).getByLabelText("Saídas"));
    fireEvent.change(within(panel).getByLabelText("Mínimo"), { target: { value: "10" } });
    fireEvent.change(within(panel).getByLabelText("De"), { target: { value: "2026-02-10" } });
    fireEvent.click(within(panel).getByLabelText("Parceladas"));
    fireEvent.submit(panel.querySelector("form")!);
    await waitFor(() =>
      expect(lastQuery(fetchMock)).toBe(
        "/api/transactions?startDate=2026-02-10&endDate=2026-03-31&type=EXPENSE&isInstallment=true&minAmount=10"
      )
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("new=true abre o formulário e sai do endereço ao fechar", async () => {
    mockApi();
    open("new=true");
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(window.location.search).toBe("");
  });
});

describe("/transactions: revisão", () => {
  it("filtra pelo atalho e leva o foco à primeira categoria", async () => {
    mockApi([bakery, taxi]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Revisar 2 sem categoria" }));
    await waitFor(() => expect(document.activeElement).toHaveAttribute("data-choice"));
    expect(window.location.search).toContain("categoryId=uncategorized&type=EXPENSE");
    expect(row("1")).toContainElement(document.activeElement as HTMLElement);
  });

  it("um clique categoriza, tira da lista, passa ao próximo e pode ser desfeito", async () => {
    const fetchMock = mockApi([bakery, taxi]);
    open("categoryId=uncategorized&month=3&year=2026");
    await screen.findByText("Padaria");
    fireEvent.click(await within(row("1")!).findByRole("button", { name: "Mercado" }));
    await waitFor(() => expect(row("1")).toBeNull());
    expect(row("2")).toContainElement(document.activeElement as HTMLElement);
    await waitFor(() => expect(saved(fetchMock)).toEqual([["/api/transactions/1", "mercado"]]));

    fireEvent.click(await screen.findByRole("button", { name: "Desfazer" }));
    await waitFor(() => expect(row("1")).not.toBeNull());
    await waitFor(() => expect(saved(fetchMock).at(-1)).toEqual(["/api/transactions/1", null]));
  });

  it("usa números para escolher, setas para andar e mostra o fim", async () => {
    const fetchMock = mockApi([bakery, taxi]);
    open("categoryId=uncategorized&month=3&year=2026");
    await screen.findByText("Padaria");
    const first = (await within(row("1")!).findAllByRole("button", { name: "Alimentação" }))[0];
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowDown" });
    expect(row("2")).toContainElement(document.activeElement as HTMLElement);
    fireEvent.keyDown(document.activeElement!, { key: "3" });
    await waitFor(() => expect(row("2")).toBeNull());
    fireEvent.keyDown(document.activeElement!, { key: "1" });
    expect(await screen.findByText("Tudo revisado")).toBeInTheDocument();
    await waitFor(() =>
      expect(saved(fetchMock)).toEqual([["/api/transactions/2", "transporte"], ["/api/transactions/1", "alimentação"]])
    );
  });

  it("devolve o lançamento à lista se a gravação falhar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockApi([bakery], (_url, init) => (init?.method === "PUT" ? { status: 500 } : undefined));
    open("categoryId=uncategorized&month=3&year=2026");
    await screen.findByText("Padaria");
    fireEvent.click(await within(row("1")!).findByRole("button", { name: "Mercado" }));
    expect(await screen.findByText("A categoria não foi salva")).toBeInTheDocument();
    expect(row("1")).not.toBeNull();
  });

  it("escolhe pela lista completa, com busca", async () => {
    const fetchMock = mockApi([bakery, transfer]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Escolher categoria de Padaria" }));
    const search = await screen.findByRole("combobox", { name: "Buscar categoria" });
    await screen.findByRole("option", { name: "Mercado" });
    fireEvent.change(search, { target: { value: "ALIMENTACAO" } });
    expect(screen.getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(search, { key: "Enter" });
    await waitFor(() => expect(row("1")).toHaveTextContent("Alimentação"));
    expect(saved(fetchMock)).toEqual([["/api/transactions/1", "alimentação"]]);
    // A API perderia o sinal da transferência, então ela não recebe o atalho.
    expect(within(row("4")!).getAllByRole("button")).toHaveLength(1);
  });
});

describe("/transactions: painel", () => {
  it("exclui só depois de confirmar", async () => {
    const fetchMock = mockApi([bakery, taxi]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Padaria/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(false);
    fireEvent.click(within(confirm).getByRole("button", { name: "Excluir" }));
    await waitFor(() => expect(row("1")).toBeNull());
    expect(fetchMock).toHaveBeenCalledWith("/api/transactions/1", { method: "DELETE" });
    expect(row("2")).not.toBeNull();
  });

  it("mantém o lançamento se a exclusão falhar", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockApi([bakery], (_url, init) => (init?.method === "DELETE" ? { status: 403 } : undefined));
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Padaria/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Excluir" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Excluir" }));
    expect(await screen.findByText("O lançamento não foi excluído")).toBeInTheDocument();
    expect(row("1")).not.toBeNull();
  });

  it("torna recorrente com o dia do lançamento e abre a edição", async () => {
    const fetchMock = mockApi([bakery]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Padaria/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Tornar recorrente" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Tornar recorrente" }));
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        "/api/transactions/1/make-recurring",
        expect.objectContaining({ body: JSON.stringify({ dayOfMonth: 10, autoGenerate: true }) })
      )
    );
    fireEvent.click(await screen.findByRole("button", { name: "Editar" }));
    expect(await screen.findByRole("dialog", { name: "Editar lançamento" })).toBeInTheDocument();
  });

  it("não oferece recorrência em parcela nem em lançamento já recorrente", async () => {
    mockApi([{ ...bakery, isInstallment: true, currentInstallment: 1, totalInstallments: 3 }, { ...taxi, recurringExpenseId: "r" }]);
    open();
    for (const name of [/^Padaria/, /^Táxi/]) {
      fireEvent.click(await screen.findByRole("button", { name }));
      await screen.findByRole("button", { name: "Editar" });
      expect(screen.queryByRole("button", { name: "Tornar recorrente" })).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    }
  });
});

describe("/transactions: busca no histórico", () => {
  const older = { ...base, id: "5", description: "Taxi Aeroporto", amount: -45, date: "2025-11-20T15:00:00.000Z" };

  it("a partir de qualquer mês, mostra o total histórico sem trocar de mês", async () => {
    const fetchMock = mockApi([taxi, older]);
    open("month=3&year=2026");
    await screen.findByText("Táxi");
    fireEvent.change(screen.getByLabelText("Buscar lançamento"), { target: { value: "taxi" } });
    await waitFor(() => expect(lastQuery(fetchMock)).toMatch(/^\/api\/transactions\?search=taxi&until=\d{4}-\d{2}-\d{2}$/));
    const summary = await screen.findByRole("region", { name: "Resultado da busca" });
    expect(summary).toHaveTextContent("Gasto com “taxi” em todo o histórico, até hoje");
    expect(summary).toHaveTextContent(/R\$\s?75,00/);
    expect(summary).toHaveTextContent(/2 lançamentos · média de R\$\s?37,50 por mês com gasto, em 2 meses · desde novembro de 2025/);
    expect(screen.getByRole("heading", { name: /^Março de 2026/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Novembro de 2025/ })).toBeInTheDocument();
    expect(window.location.search).toBe("?month=3&year=2026&search=taxi");

    fireEvent.click(screen.getByRole("radio", { name: "Só março" }));
    await waitFor(() => expect(lastQuery(fetchMock)).toBe("/api/transactions?startDate=2026-03-01&endDate=2026-03-31"));
    expect(window.location.search).toBe("?month=3&year=2026&search=taxi&scope=period");
    expect(screen.queryByRole("region", { name: "Resultado da busca" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Limpar busca" }));
    await waitFor(() => expect(window.location.search).toBe("?month=3&year=2026"));
    expect(screen.queryByRole("radio", { name: "Todo o histórico" })).toBeNull();
  });

  it("explica quando nada casa no histórico", async () => {
    mockApi([]);
    open("month=3&year=2026&search=xyz");
    expect(await screen.findByText("Nada com “xyz” em todo o histórico")).toBeInTheDocument();
  });
});

describe("/transactions: compras ainda sem nome", () => {
  const unnamed = {
    ...base, id: "6", description: "Compra a Vista sem Juros MasterCard", amount: -42,
    pluggyLinks: [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }],
  };

  it("mostra como pendente do banco e não pede categoria", async () => {
    mockApi([bakery, unnamed]);
    open();
    expect(await screen.findByText("Compra no cartão, nome pendente")).toBeInTheDocument();
    expect(row("6")).toHaveTextContent("Pendente do banco");
    expect(within(row("6")!).queryByRole("button", { name: /Escolher categoria/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Revisar 1 sem categoria" })).toBeInTheDocument();
  });

  it("a revisão trata só do que dá para categorizar e diz o que ficou de fora", async () => {
    mockApi([unnamed]);
    open("categoryId=uncategorized&type=EXPENSE&month=3&year=2026");
    expect(await screen.findByText("Tudo revisado")).toBeInTheDocument();
    expect(screen.getByText(/Uma compra no cartão ainda sem nome fica de fora até o banco confirmar/)).toBeInTheDocument();
  });

  it("no detalhe, mostra a descrição do banco", async () => {
    mockApi([unnamed]);
    open();
    fireEvent.click(await screen.findByRole("button", { name: /^Compra no cartão/ }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Compra a Vista sem Juros MasterCard");
    expect(dialog).toHaveTextContent("Pendente do banco");
  });
});
