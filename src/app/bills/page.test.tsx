import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import BillsPage from "./page";

const route = vi.hoisted(() => ({ push: vi.fn(), query: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(route.query),
  useRouter: () => ({ push: route.push }),
}));
vi.mock("@/components/CardHealthSection", () => ({ CardHealthSection: () => <p>saúde dos cartões</p> }));
const data = { cards: ["Sol & Lua", "Mar"], origin: "Sol & Lua", statement: null, reason: "missing" };
const rates = { rotativoRateMonth: null, parcelamentoRate: null, cetAnual: null };
const lines = [
  { name: "Sol & Lua", inUse: true, creditLimit: 1000, rates: { ...rates, parcelamentoRate: 4.5 }, bill: {
    period: { month: 1, year: 2027 }, status: "open", source: "estimate", totalCents: 25000,
    closingDate: "2027-01-03", dueDate: "2027-01-10" } },
  { name: "Mar", inUse: true, creditLimit: null, rates, bill: {
    period: { month: 12, year: 2026 }, status: "closed", source: "bank", totalCents: 1000,
    closingDate: null, dueDate: "2026-12-28" } },
  { name: "Antigo", inUse: false, creditLimit: null, rates, bill: null },
];

function serve(statements: () => Response | Promise<Response>) {
  const get = vi.fn((url: string) => url.startsWith("/api/bills/cards")
    ? Promise.resolve(Response.json({ cards: lines })) : Promise.resolve(statements()));
  vi.stubGlobal("fetch", get);
  return get;
}
const statementCalls = (get: ReturnType<typeof serve>) =>
  get.mock.calls.map(([url]) => url).filter(url => url.startsWith("/api/bills/statements"));

beforeEach(() => { route.query = "month=12&year=2026&origin=Sol%20%26%20Lua"; route.push.mockReset(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("distingue ausência de documento de zero e preserva o cartão na virada", async () => {
  const get = serve(() => Response.json(data));
  render(<BillsPage />);
  expect(await screen.findByText("Sem documento")).toBeVisible();
  expect(screen.queryByText(/Pagar fatura/i)).toBeNull();
  expect(statementCalls(get)[0]).toBe("/api/bills/statements?month=12&year=2026&origin=Sol+%26+Lua");
  fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
  expect(route.push.mock.calls[0][0]).toBe("/bills?month=1&year=2027&origin=Sol+%26+Lua");
});

it("sem mês no endereço, pede a fatura aberta e mostra o período escolhido pela API", async () => {
  route.query = "";
  const get = serve(() => Response.json({ ...data, period: { month: 1, year: 2027 } }));
  render(<BillsPage />);
  expect(await screen.findByText("Sem documento")).toBeVisible();
  expect(statementCalls(get)[0]).toBe("/api/bills/statements?");
  expect(screen.getByRole("button", { name: /janeiro/i })).toBeVisible();
});

it("lista os cartões em uso no topo, troca o cartão e recolhe os outros", async () => {
  serve(() => Response.json(data));
  render(<BillsPage />);
  const cards = await screen.findByRole("navigation", { name: "Cartões" });
  const current = within(cards).getByRole("link", { current: true });
  expect(current).toHaveTextContent("Sol & Lua");
  expect(current).toHaveTextContent("fecha 3 jan · vence 10 jan");
  expect(current).toHaveTextContent("25% do limite");
  expect(within(cards).getByRole("link", { name: /Mar/ })).toHaveAttribute("href", "/bills?origin=Mar");
  expect(within(cards).getByText("Outros cartões (1)").closest("details")).not.toHaveAttribute("open");
  expect(screen.queryByRole("combobox", { name: "Cartão" })).toBeNull();
});

it("deixa saúde, taxas e a conferência do PDF recolhidas no fim", async () => {
  serve(() => Response.json(data));
  render(<BillsPage />);
  const more = (await screen.findByText("Mais sobre os cartões")).closest("details")!;
  expect(more).not.toHaveAttribute("open");
  expect(screen.queryByText("saúde dos cartões")).toBeNull();
  more.open = true;
  fireEvent(more, new Event("toggle"));
  expect(await screen.findByText("saúde dos cartões")).toBeInTheDocument();
  expect(screen.getByText("Menor taxa para parcelar")).toBeInTheDocument();
  expect(screen.getByText("4,5%")).toBeInTheDocument();
  expect(screen.getByText("Conferir o resumo de um PDF").closest("details")).not.toHaveAttribute("open");
});

it("separa conferência e pagamento e aponta para os meses da compra e da liquidação", async () => {
  serve(() => Response.json({ ...data, statement: {
    status: "paid", source: "bank", totalCents: 1250, differenceCents: 50, paidCents: 1250, balanceCents: 0,
    dueDate: "2026-12-10", paidDate: "2026-12-10", updatedAt: "2026-12-23", startDate: null, closingDate: null,
    items: [{ kind: "purchase", description: "Livraria", cents: 1200, date: "2026-11-28" }],
  } }));
  render(<BillsPage />);
  expect(await screen.findByText("Paga")).toBeVisible();
  expect(screen.getByRole("region", { name: "Raio-X da fatura" })).toHaveTextContent("Sem detalhe");
  expect(screen.queryByText("Conferir o resumo de um PDF")).toBeNull();
  fireEvent.click(screen.getByText("Livraria"));
  expect(screen.getByRole("link", { name: /novembro/i })).toHaveAttribute("href", "/dashboard?month=11&year=2026");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(screen.getByRole("link", { name: /caixa/i })).toHaveAttribute("href", "/caixa?month=12&year=2026");
});

it("mostra erro de leitura e permite tentar novamente", async () => {
  let calls = 0;
  serve(() => (calls++ === 0 ? new Response(null, { status: 500 }) : Response.json(data)));
  render(<BillsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /tentar novamente/i }));
  expect(await screen.findByText("Sem documento")).toBeVisible();
});
