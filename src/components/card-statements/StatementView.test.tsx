import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StatementView } from "./StatementView";
import type { CardStatementsResponse } from "@/lib/card-statements/types";

const statement: NonNullable<CardStatementsResponse["statement"]> = {
  source: "estimate", status: "open", startDate: "2026-12-05", closingDate: "2027-01-04", dueDate: "2027-01-10",
  paidCents: null, balanceCents: null, paidDate: null, differenceCents: null, totalCents: 123, updatedAt: "2026-12-23",
  items: [{ kind: "purchase", id: "1", description: "Papelaria", date: "2026-12-02", cents: 123, outsideCycle: true, pending: true }],
  excluded: [{ kind: "payment", id: null, description: "Pagamento recebido", date: "2026-12-10", cents: -200 }],
};
const data: CardStatementsResponse = { origin: "Lua", cards: ["Lua"], reason: null, statement, shared: false };
const period = { month: 1, year: 2027 };

it("mostra a divergência de corte e o pagamento excluído da estimativa", () => {
  render(<StatementView data={data} period={period} />);
  expect(screen.getByText("Fechamento a confirmar")).toBeVisible();
  expect(screen.queryByText("Pendente")).toBeNull();

  expect(screen.getByText("Fora da estimativa (1)")).toBeVisible();
  expect(screen.queryByText("A pagar")).toBeNull();
  fireEvent.click(screen.getByText("Papelaria"));
  expect(screen.getByText(/Antes do início previsto/)).toBeVisible();
  expect(screen.getByText("Pendente")).toBeVisible();
});

it("com regra cadastrada para o vencimento, mostra o fechamento sem alerta", () => {
  const { rerender } = render(<StatementView data={{ ...data, ruleRegistered: true }} period={period} />);
  expect(screen.queryByText("Fechamento a confirmar")).toBeNull();
  expect(screen.getByText("4 de janeiro")).toBeVisible();
  // Sem data de fechamento, não há o que mostrar: o alerta continua.
  rerender(<StatementView data={{ ...data, ruleRegistered: true, statement: { ...statement, closingDate: null } }} period={period} />);
  expect(screen.getByText("Fechamento a confirmar")).toBeVisible();
});

it("abre cada grupo com os 8 maiores lançamentos e mostra o resto a pedido", () => {
  const items = Array.from({ length: 11 }, (_, i) => ({
    kind: "purchase" as const, id: String(i), description: "Compra " + i, date: "2026-12-10", cents: 1000 + i,
    segment: "current" as const, outsideCycle: false,
  }));
  render(<StatementView data={{ ...data, statement: { ...statement, items, excluded: [], totalCents: 11055 } }} period={period} />);
  expect(screen.getAllByText(/^Compra \d+$/)).toHaveLength(8);
  expect(screen.queryByText("Compra 0")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Ver todos (11)" }));
  expect(screen.getAllByText(/^Compra \d+$/)).toHaveLength(11);
  fireEvent.click(screen.getByRole("button", { name: "Ver menos" }));
  expect(screen.getAllByText(/^Compra \d+$/)).toHaveLength(8);
});

it("mostra o nome legível na lista e a descrição original no detalhe", () => {
  const items = [{ kind: "purchase" as const, id: "a", description: "PAYPAL *LOJA EXEMPLO SAO PAULO BRA", date: "2026-12-10",
    cents: 500, segment: "current" as const, outsideCycle: false },
  { kind: "purchase" as const, id: "b", description: "COMPRA A VISTA SEM JUROS MASTERCARD", date: "2026-12-11",
    cents: 300, segment: "current" as const, outsideCycle: false, pending: true },
  { kind: "installment" as const, id: "c", description: "Mesa de jantar 2/4", date: "2026-12-12", cents: 200,
    segment: "inheritedInstallments" as const, installment: { current: 2, total: 4 }, outsideCycle: false }];
  render(<StatementView data={{ ...data, statement: { ...statement, items, excluded: [], totalCents: 1000 } }} period={period} />);
  expect(screen.getByText("Mesa de jantar")).toBeVisible();
  fireEvent.click(screen.getByText("Loja Exemplo"));
  expect(screen.getByText("PAYPAL *LOJA EXEMPLO SAO PAULO BRA")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Fechar" }));
  fireEvent.click(screen.getByText("Compra no cartão sem nome"));
  expect(screen.getByText("O banco ainda não informou o nome do estabelecimento.")).toBeVisible();
});
