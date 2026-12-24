import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SpendingEntry, SpendingTransaction } from "@/lib/spending";
import { buildExplore, exploreRange, type ExploreLevel } from "@/lib/spending-views/explore";
import { parsePeriod } from "@/lib/spending-views/period";

const nav = vi.hoisted(() => ({ query: "", push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav,
  useSearchParams: () => new URLSearchParams(nav.query),
}));
vi.mock("@/lib/hooks/useSpacePermissions", () => ({ useSpacePermissions: vi.fn() }));

import { useSpacePermissions } from "@/lib/hooks/useSpacePermissions";
import { ExploreSpending } from "./ExploreSpending";

const NOW = new Date(2026, 11, 23, 15);
const CATEGORIES = [
  { id: "mercado", name: "Mercado", color: "#000000", icon: "shopping-cart" },
  { id: "lazer", name: "Lazer", color: "#000000", icon: "gamepad" },
];

let entries: SpendingEntry[];
let failing: (url: string) => number | null;
let requests: { method: string; url: string }[];
/** Sem categoria no mês: quantas o menu conta e quantas ainda esperam o nome do banco. */
let uncategorized: { reviewable: number; awaiting: number };

function spend(id: string, day: [number, number], description: string, amount: number, categoryId: string | null = "mercado"): SpendingEntry {
  const category = CATEGORIES.find((item) => item.id === categoryId) ?? null;
  const transaction: SpendingTransaction = {
    id, description, amount: -amount, date: new Date(2026, day[0] - 1, day[1], 12), type: amount < 0 ? "INCOME" : "EXPENSE",
    origin: "Cartão final 0000", categoryId, category,
  };
  return { transaction, amount, segment: "current", isRefund: amount < 0 };
}

/** Responde com a mesma lógica da API, sem banco. */
function explore(params: URLSearchParams) {
  const { period } = parsePeriod(params, NOW);
  const seriesMonths = Number(params.get("seriesMonths"));
  const [start, end] = exploreRange(period!, seriesMonths, NOW);
  // Como a rota: o primeiro lançamento do espaço diz se o período anterior está completo.
  const dates = entries.map(({ transaction }) => transaction.date.getTime());
  return buildExplore(entries.filter(({ transaction: { date } }) => date >= start && date <= end), {
    period: period!, level: params.get("level") as ExploreLevel, seriesMonths, now: NOW,
    dataStart: dates.length > 0 ? new Date(Math.min(...dates)) : null,
    filters: { categoryId: params.get("categoryId"), merchant: params.get("merchant"), origins: [] },
  });
}

function respond(url: string, method: string) {
  const { pathname, searchParams } = new URL(url, "http://localhost");
  if (pathname === "/api/spending/explore") return explore(searchParams);
  if (pathname === "/api/categories") return CATEGORIES;
  if (pathname === "/api/transactions/count") {
    const { reviewable, awaiting } = uncategorized;
    return { count: searchParams.get("excludePendingUnnamed") === "true" ? reviewable : reviewable + awaiting };
  }
  if (pathname === "/api/rules") return method === "GET" ? [{ id: "1", keyword: "FEIRA", categoryId: "mercado" }] : {};
  const entry = entries.find(({ transaction }) => pathname.endsWith(`/${transaction.id}`));
  return entry && { ...entry.transaction, tags: '["casa"]', isInstallment: false };
}

async function open(query = "") {
  nav.query = query;
  const view = render(<ExploreSpending />);
  await waitFor(() => expect(screen.queryByText("Carregando gastos...")).toBeNull());
  return view;
}

const text = (element: HTMLElement) => element.textContent?.replace(/\s/g, " ") ?? "";

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  vi.mocked(useSpacePermissions).mockReturnValue({ canEditTransactions: true } as ReturnType<typeof useSpacePermissions>);
  [nav.push, nav.replace, nav.back].forEach((mock) => mock.mockReset());
  failing = () => null;
  requests = [];
  uncategorized = { reviewable: 1, awaiting: 0 };
  entries = [
    spend("a", [12, 22], "Mercado Aurora", 180),
    spend("b", [12, 10], "Mercado Aurora", 120),
    spend("c", [12, 5], "Feira Verde", 50),
    spend("d", [12, 4], "Cinema Lume", 40, "lazer"),
    spend("e", [12, 3], "LJ 0482", 30, null),
    spend("f", [11, 10], "Mercado Aurora", 200),
    spend("g", [11, 28], "Mercado Aurora", 90),
    spend("h", [12, 28], "Feira Verde", 25),
  ];
  global.fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
    const method = init.method ?? "GET";
    requests.push({ method, url });
    const status = failing(url);
    return { ok: status === null, status: status ?? 200, json: async () => respond(url, method) };
  }) as unknown as typeof fetch;
});
afterEach(() => {
  vi.useRealTimers();
});

describe("lista", () => {
  it("em 12 meses, soma as barras e não compara com uma base parcial, dizendo por quê", async () => {
    await open("month=12&year=2026&span=12m");
    const summary = screen.getByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("Gasto de jan. de 2026 até hoje, 23 de dezembro");
    // Novembro (290) mais dezembro até hoje (420): o lançamento do dia 28 fica de fora.
    expect(text(summary)).toContain("R$710,00");
    const bars = within(summary).getAllByRole("button", { name: /de 202[56]:/ });
    expect(bars).toHaveLength(12);
    const sum = bars.reduce((total, bar) => total + Number(bar.getAttribute("aria-label")!.split("R$")[1].replace(/\./g, "").replace(",", ".")), 0);
    expect(sum).toBeCloseTo(710, 2);
    expect(text(summary)).toContain(
      "Sem comparação com os 12 meses anteriores, porque os lançamentos começam em novembro de 2026."
    );
    expect(text(summary)).toContain("Os lançamentos começam em novembro de 2026, então o total cobre 2 dos 12 meses.");
    expect(text(summary)).toContain("Média mensal, 2 meses355,00");
    // Sem base completa, a lista não mostra marca nem diferença.
    expect(screen.queryByText("Contra anterior")).toBeNull();
    expect(screen.getByText("jan. a dez. de 2026")).toBeInTheDocument();
    fireEvent.click(within(summary).getByRole("button", { name: /novembro de 2026/ }));
    expect(nav.push).toHaveBeenCalledWith("/gastos?month=11&year=2026", { scroll: false });
  });

  it("no ano com base completa, compara com o ano anterior até o mesmo dia", async () => {
    entries.push(spend("y1", [1, 10], "Mercado Aurora", 100), spend("y2", [12, 20], "Mercado Aurora", 60));
    entries.at(-2)!.transaction.date.setFullYear(2025);
    entries.at(-1)!.transaction.date.setFullYear(2025);
    await open("month=12&year=2026&span=year");
    const summary = screen.getByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("Gasto em 2026 até hoje, 23 de dezembro");
    expect(text(summary)).toContain("R$ 550,00 a mais que em 2025 até 23 de dezembro.");
    expect(text(summary)).toContain("Média mensal59,17");
    expect(screen.getByText("Contra 2025")).toBeInTheDocument();
  });

  it("troca o recorte pelo controle e anda de 12 em 12 meses", async () => {
    await open();
    fireEvent.click(screen.getByRole("radio", { name: "12 meses" }));
    expect(nav.push).toHaveBeenLastCalledWith("/gastos?month=12&year=2026&span=12m", { scroll: false });
    fireEvent.click(screen.getByRole("radio", { name: "Ano" }));
    expect(nav.push).toHaveBeenLastCalledWith("/gastos?month=12&year=2026&span=year", { scroll: false });
    cleanup();
    await open("month=12&year=2026&span=12m");
    expect(screen.getByRole("button", { name: "12 meses seguintes" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "12 meses anteriores" }));
    expect(nav.push).toHaveBeenLastCalledWith("/gastos?month=12&year=2025&span=12m", { scroll: false });
  });

  it("mostra o gasto até hoje, a comparação justa e o que já está lançado para depois", async () => {
    await open();
    const summary = screen.getByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("Gasto até hoje, 23 de dezembro");
    expect(text(summary)).toContain("R$420,00");
    expect(text(summary)).toContain("R$ 220,00 a mais que em novembro até o dia 23.");
    expect(text(summary)).toContain("R$ 25,00 já lançados para depois de hoje ficam de fora.");
    expect(within(summary).getAllByRole("term").length).toBeLessThanOrEqual(4);
    expect(within(summary).getAllByRole("button")).toHaveLength(12);
  });

  it("mostra o provisório dentro do registrado e separa futuros também no detalhe", async () => {
    entries[0].transaction.pluggyLinks = [{ creditKind: null, sourceStatus: "PENDING", disposition: "created" }];
    await open("month=12&year=2026&categoryId=mercado");
    const summary = screen.getByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("R$350,00");
    expect(text(summary)).toContain("Inclui R$ 180,00 em compras provisórias, que o banco ainda vai confirmar.");
    expect(within(summary).queryByText(/^Confirmado|^Provisório/)).toBeNull();
    expect(summary).toHaveTextContent(/Lançamentos3/);
    expect(screen.getByRole("button", { name: /22 dez.*Provisório/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Lançamentos futuros" })).toBeInTheDocument();
  });

  it("deixa Sem categoria por último e leva à revisão", async () => {
    await open();
    const links = screen.getAllByRole("link").filter((link) => /Mercado|Lazer|Sem categoria/.test(text(link)));
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/gastos?month=12&year=2026&categoryId=mercado",
      "/gastos?month=12&year=2026&categoryId=lazer",
      "/transactions?categoryId=uncategorized&month=12&year=2026",
    ]);
    await waitFor(() => expect(links[2]).toHaveTextContent("Revisar 1 lançamento"));
    expect(requests.map(({ url }) => url)).toContain(
      "/api/transactions/count?categoryId=uncategorized&type=EXPENSE&month=12&year=2026&excludePendingUnnamed=true"
    );
  });

  it("conta como o menu e deixa em cinza o que espera o banco", async () => {
    uncategorized = { reviewable: 6, awaiting: 5 };
    await open();
    const row = () => screen.getAllByRole("link").find((link) => /Sem categoria/.test(text(link)))!;
    await waitFor(() => expect(row()).toHaveTextContent("Revisar 6 lançamentos · 5 aguardando o banco"));
    expect(within(row()).getByText(/5 aguardando o banco/).closest(".text-muted-foreground")).not.toBeNull();
  });

  it("só com compras esperando o banco, não pede revisão", async () => {
    uncategorized = { reviewable: 0, awaiting: 2 };
    await open();
    const row = () => screen.getAllByRole("link").find((link) => /Sem categoria/.test(text(link)))!;
    await waitFor(() => expect(row()).toHaveTextContent("2 aguardando o banco"));
    expect(row()).not.toHaveTextContent("Revisar");
    expect(row()).toHaveAttribute("href", "/gastos?month=12&year=2026&categoryId=uncategorized");
  });

  it("troca o mês ao clicar em uma barra e o agrupamento pelo controle", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: /novembro de 2026/ }));
    expect(nav.push).toHaveBeenCalledWith("/gastos?month=11&year=2026", { scroll: false });
    fireEvent.click(screen.getByRole("radio", { name: "Estabelecimento" }));
    expect(nav.replace).toHaveBeenCalledWith("/gastos?month=12&year=2026&level=merchant", { scroll: false });
    fireEvent.click(screen.getByRole("radio", { name: "Conta" }));
    expect(nav.replace).toHaveBeenLastCalledWith("/gastos?month=12&year=2026&level=origin", { scroll: false });
  });

  it("agrupa por estabelecimento e mostra o resto sob pedido", async () => {
    entries.push(...Array.from({ length: 10 }, (_, i) => spend(`x${i}`, [12, 2], `Loja ${"ABCDEFGHIJ"[i]}`, 5)));
    await open("level=merchant");
    expect(screen.getByRole("link", { name: /Mercado Aurora/ })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&merchant=Mercado+Aurora&level=merchant"
    );
    fireEvent.click(screen.getByRole("button", { name: "Mostrar mais 4" }));
    expect(screen.getByText("Loja J")).toBeInTheDocument();
  });

  it("agrupa por conta e leva aos lançamentos dela", async () => {
    entries[3].transaction.origin = "Conta Norte & Sul";
    await open("level=origin");
    expect(screen.getByRole("radio", { name: "Conta" })).toBeChecked();
    expect(screen.getByRole("link", { name: /Cartão final 0000/ })).toHaveAttribute(
      "href", "/transactions?origin=Cart%C3%A3o+final+0000&type=EXPENSE&month=12&year=2026"
    );
    expect(text(screen.getByRole("link", { name: /Conta Norte & Sul/ }))).toContain("40,00");
    expect(requests.filter(({ url }) => url.includes("/explore"))).toHaveLength(1);
  });

  it("mantém Outros relatórios acessível com o mês escolhido", async () => {
    await open("month=11&year=2026");
    expect(screen.getByRole("link", { name: "Outros relatórios" })).toHaveAttribute("href", "/reports?month=11&year=2026");
    // As barras continuam terminando no mês atual.
    expect(screen.getByRole("button", { name: /dezembro de 2026/, pressed: false })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /novembro de 2026/, pressed: true })).toBeInTheDocument();
  });

  it("explica o mês vazio", async () => {
    await open("month=1&year=2020");
    expect(screen.getByText("Nenhum gasto em janeiro de 2020")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Importar lançamentos" })).toHaveAttribute("href", "/import");
  });

  it("avisa a falha e tenta de novo", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failing = (url) => (url.includes("explore") ? 500 : null);
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Não foi possível carregar os gastos");
    failing = () => null;
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByRole("region", { name: "Resumo" })).toBeInTheDocument();
  });

  it("explica a falta de permissão", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    failing = (url) => (url.includes("explore") ? 403 : null);
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Você não tem permissão");
  });
});

describe("categoria", () => {
  it("mostra trilha, parte do total, estabelecimentos e lançamentos", async () => {
    await open("month=12&year=2026&categoryId=mercado");
    expect(await screen.findByRole("heading", { level: 1, name: "Mercado" })).toBeInTheDocument();
    const trail = screen.getByRole("navigation", { name: "Trilha" });
    expect(within(trail).getByRole("link")).toHaveAttribute("href", "/gastos?month=12&year=2026");
    const summary = screen.getByRole("region", { name: "Resumo" });
    expect(text(summary)).toContain("Parte do total83%");
    expect(text(summary)).toContain("Mercado Aurora teve a maior diferença.");
    expect(screen.getByRole("link", { name: /Feira Verde/ })).toHaveAttribute(
      "href", "/gastos?month=12&year=2026&categoryId=mercado&merchant=Feira+Verde"
    );
    expect(screen.getByRole("button", { name: /28 dez.*Depois de hoje/ })).toBeInTheDocument();
  });

  it("abre o lançamento pelo endereço e fecha voltando", async () => {
    const { rerender } = await open("month=12&year=2026&categoryId=mercado");
    fireEvent.click(screen.getByRole("button", { name: /22 dez/ }));
    expect(nav.push).toHaveBeenCalledWith("/gastos?month=12&year=2026&categoryId=mercado&transactionId=a", { scroll: false });
    nav.query = "month=12&year=2026&categoryId=mercado&transactionId=a";
    rerender(<ExploreSpending />);
    const panel = await screen.findByRole("dialog", { name: "Saída" });
    expect(text(panel)).toContain("Terça-feira, 22 de dezembro");
    expect(text(panel)).toContain("Outros em dezembro120,00");
    expect(text(panel)).toContain("Tagscasa");
    fireEvent.click(within(panel).getByRole("button", { name: "Fechar" }));
    expect(nav.back).toHaveBeenCalled();
  });

  it("aberto por um link, fechar tira só o lançamento do endereço", async () => {
    await open("month=12&year=2026&categoryId=mercado&transactionId=a");
    fireEvent.click(within(await screen.findByRole("dialog", { name: "Saída" })).getByRole("button", { name: "Fechar" }));
    expect(nav.back).not.toHaveBeenCalled();
    expect(nav.replace).toHaveBeenCalledWith("/gastos?month=12&year=2026&categoryId=mercado", { scroll: false });
  });
});

describe("estabelecimento", () => {
  const query = "month=12&year=2026&categoryId=mercado&merchant=Mercado%20Aurora";

  it("mostra compras, média, última compra e os meses anteriores", async () => {
    await open(query);
    const summary = text(screen.getByRole("region", { name: "Resumo" }));
    expect(summary).toContain("Compras2");
    expect(summary).toContain("Valor médio150,00");
    expect(summary).toContain("Última compra22 de dezembro");
    expect(screen.getByRole("link", { name: /Novembro.*290/ })).toHaveAttribute(
      "href", "/gastos?month=11&year=2026&categoryId=mercado&merchant=Mercado+Aurora"
    );
    expect(within(screen.getByRole("navigation", { name: "Trilha" })).getAllByRole("link")).toHaveLength(2);
  });

  it("sem permissão de editar, não oferece a correção", async () => {
    vi.mocked(useSpacePermissions).mockReturnValue({ canEditTransactions: false } as ReturnType<typeof useSpacePermissions>);
    await open(query);
    expect(screen.queryByRole("button", { name: "Corrigir categoria" })).toBeNull();
  });

  it("só grava lançamentos e regra depois da confirmação", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    Element.prototype.hasPointerCapture = vi.fn();
    await open(query);
    fireEvent.click(screen.getByRole("button", { name: "Corrigir categoria" }));
    const dialog = screen.getByRole("dialog");
    fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Enter" });
    fireEvent.click(await screen.findByRole("option", { name: "Lazer" }));
    fireEvent.click(within(dialog).getByRole("checkbox"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Continuar" }));

    expect(await screen.findByText("2 lançamentos de Mercado Aurora em dezembro passam para Lazer.")).toBeInTheDocument();
    expect(screen.getByText(/“MERCADO AURORA” na descrição entram em Lazer/)).toBeInTheDocument();
    const writes = () => requests.filter(({ method }) => method !== "GET").map(({ method, url }) => `${method} ${url}`);
    expect(writes()).toEqual([]);

    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Confirmar" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual(["PUT /api/transactions/a", "PUT /api/transactions/b", "POST /api/rules"]);
    expect(nav.replace).toHaveBeenCalledWith("/gastos?month=12&year=2026&merchant=Mercado+Aurora", { scroll: false });
  });
});
