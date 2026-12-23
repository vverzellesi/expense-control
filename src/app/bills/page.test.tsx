import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import BillsPage from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("month=12&year=2026&origin=Sol%20%26%20Lua"),
  useRouter: () => ({ push }),
}));
const data = { cards: ["Sol & Lua", "Mar"], origin: "Sol & Lua", statement: null, reason: "missing" };
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("distingue ausência de documento de zero e preserva o cartão na virada", async () => {
  const get = vi.fn().mockResolvedValue(Response.json(data));
  vi.stubGlobal("fetch", get);
  render(<BillsPage />);
  expect(await screen.findByText("Sem documento")).toBeVisible();
  expect(screen.queryByText(/R\$/)).toBeNull();
  expect(screen.queryByText(/Pagar fatura/i)).toBeNull();
  expect(get.mock.calls[0][0]).toBe("/api/bills/statements?month=12&year=2026&origin=Sol+%26+Lua");
  fireEvent.click(screen.getByRole("button", { name: "Próximo mês" }));
  expect(push.mock.calls[0][0]).toBe("/bills?month=1&year=2027&origin=Sol+%26+Lua");
});

it("separa conferência e pagamento e aponta para os meses da compra e da liquidação", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ ...data, statement: {
    status: "paid", source: "bank", totalCents: 1250, differenceCents: 50, paidCents: 1250, balanceCents: 0,
    dueDate: "2026-12-10", paidDate: "2026-12-10", updatedAt: "2026-12-23", startDate: null, closingDate: null,
    items: [{ kind: "purchase", description: "Livraria", cents: 1200, date: "2026-11-28" }],
  } })));
  render(<BillsPage />);
  expect(await screen.findByText("Paga")).toBeVisible();
  expect(screen.getByRole("region", { name: "Raio-X da fatura" })).toHaveTextContent("Sem detalhe");
  fireEvent.click(screen.getByText("Livraria"));
  expect(screen.getByRole("link", { name: /novembro/i })).toHaveAttribute("href", "/dashboard?month=11&year=2026");
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  expect(screen.getByRole("link", { name: /caixa/i })).toHaveAttribute("href", "/caixa?month=12&year=2026");
});

it("mostra erro de leitura e permite tentar novamente", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValue(Response.json(data)));
  render(<BillsPage />);
  fireEvent.click(await screen.findByRole("button", { name: /tentar novamente/i }));
  expect(await screen.findByText("Sem documento")).toBeVisible();
});
