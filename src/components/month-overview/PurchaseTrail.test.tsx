import { render, screen, fireEvent } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PurchaseTrail } from "./PurchaseTrail";

const purchase = { id: "p", description: "Mercado", origin: "Cartão A", amount: 240,
  date: "2026-11-28", dueDate: "2026-12-10", billTotal: 400, paidDate: "2026-12-09", paidAmount: 400 };
afterEach(() => { vi.unstubAllGlobals(); });
it("liga a compra de novembro à fatura pelo vencimento e ao caixa pelo débito", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [purchase] }));
  render(<PurchaseTrail period={{ month: 11, year: 2026 }} />);
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Acompanhar uma compra"));
  fireEvent.click(await screen.findByText("Mercado"));
  expect(screen.getByText("Ver fatura").closest("a")).toHaveAttribute("href", "/bills?month=12&year=2026&origin=Cart%C3%A3o%20A");
  expect(screen.getByText("Ver fluxo de caixa").closest("a")).toHaveAttribute("href", "/caixa?month=12&year=2026");
  expect(screen.getByText(/09\/12\/2026/)).toBeInTheDocument();
});
it("não presume a data de pagamento", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [{ ...purchase, paidDate: null, paidAmount: null }] }));
  render(<PurchaseTrail period={{ month: 11, year: 2026 }} />);
  fireEvent.click(screen.getByText("Acompanhar uma compra"));
  fireEvent.click(await screen.findByText("Mercado"));
  expect(screen.getByText("Pagamento sem confirmação")).toBeInTheDocument();
  expect(screen.queryByText("Ver fluxo de caixa")).toBeNull();
});
it("mostra o nome limpo na lista e a descrição do banco no detalhe", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => [{ ...purchase, description: "PAYPAL *LOJA X LOS ANGELES USA" }] }));
  render(<PurchaseTrail period={{ month: 11, year: 2026 }} />);
  fireEvent.click(screen.getByText("Acompanhar uma compra"));
  fireEvent.click(await screen.findByText("Loja X"));
  expect(screen.getByText("Loja X")).toBeInTheDocument();
  expect(screen.getByText("No banco: PAYPAL *LOJA X LOS ANGELES USA")).toBeInTheDocument();
});
