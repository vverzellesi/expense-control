import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { buildCashFlow, cashPeriod } from "@/lib/cash-flow";
import { CashFlow } from "./CashFlow";

const period = cashPeriod(2025, 12);
const data = buildCashFlow({
  period,
  banks: [
    {
      id: "b",
      name: "Conta",
      syncFrom: period.start,
      updated: period.end,
      enabled: true,
      replacesAccountLinkId: null,
      itemId: "i",
    },
  ],
  origins: ["Conta", "Conta PJ"],
  mirrors: [],
  calendar: [{ date: period.start, origin: "Cartão", cents: 500, description: "Mercado", card: true }],
  records: [
    {
      accountLinkId: "b",
      direction: "DEBIT",
      currencyCode: "BRL",
      type: null,
      transactionId: null,
      sourceAmountCents: 301,
      sourceDate: period.start,
      sourceDescription: "Pagamento bancário",
      disposition: "excluded",
      reasonCode: "bill_payment_debit",
      sourceStatus: "POSTED",
      investment: null,
      providerId: null,
      bill: { origin: "A & B", year: 2025, month: 11, confirmed: true },
    },
  ],
  manual: [{ account: "Conta PJ", date: period.start, description: "Boleto", amount: 11, type: "EXPENSE" }],
});

it("abre composição, detalha a diferença e preserva o destino ao navegar", () => {
  render(<CashFlow data={data} filter="all" onFilter={vi.fn()} />);
  fireEvent.click(screen.getByRole("button", { name: /Saídas/ }));
  expect(within(screen.getByRole("dialog")).getByText("Pagamento bancário")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Fechar"));
  fireEvent.click(screen.getByRole("button", { name: /Por que/ }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Mercado");
  expect(screen.getByRole("link", { name: /calendário/ })).toHaveAttribute("href", "/dashboard?month=12&year=2025");
  fireEvent.click(screen.getByLabelText("Fechar"));
  fireEvent.click(screen.getByRole("button", { name: /Pagamento bancário/ }));
  expect(screen.getByRole("link", { name: /novembro/ })).toHaveAttribute(
    "href",
    "/bills?month=11&year=2025&origin=A%20%26%20B"
  );
});

it("exibe a PJ manual sem total fictício e permite trocar a seleção", () => {
  const change = vi.fn();
  render(<CashFlow data={data} filter="pj" onFilter={change} />);
  expect(screen.getByText("Boleto")).toBeInTheDocument();
  expect(screen.getAllByText(/Sem extrato/).length).toBeGreaterThan(0);
  expect(screen.queryByText("Pagamento bancário")).toBeNull();
  expect(screen.queryByText("Variação nas contas")).toBeNull();
  fireEvent.change(screen.getByLabelText("Contas"), { target: { value: "pf" } });
  expect(change).toHaveBeenCalledWith("pf");
});
