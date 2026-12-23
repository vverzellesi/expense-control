import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { CardStatement } from "@/lib/card-statements/types";
import { composeBill } from "@/lib/bill-composition";
import { BillComposition, BillItems } from ".";

const bill: CardStatement = {
  source: "bank",
  status: "closed",
  startDate: null,
  closingDate: null,
  updatedAt: null,
  paidCents: null,
  balanceCents: null,
  paidDate: null,
  excluded: [],
  differenceCents: null,
  dueDate: "2026-12-10",
  totalCents: 5000,
  items: [
    {
      date: null,
      id: "1",
      description: "Livro",
      category: "Estudo",
      cents: 2000,
      kind: "purchase",
      segment: "current",
    },
    {
      date: null,
      id: "2",
      description: "Curso",
      category: "Estudo",
      cents: 3000,
      kind: "installment",
      segment: "inheritedInstallments",
      installment: { current: 3, total: 3 },
    },
  ],
};

describe("Raio-X da fatura", () => {
  it("preserva o tipo e a parcela ao agrupar por categoria", () => {
    render(
      <>
        <BillComposition bill={bill} summary={composeBill(bill)} />
        <BillItems bill={bill} groups={composeBill(bill).groups} />
      </>
    );
    expect(screen.queryByText(/Fatura anterior/)).toBeNull();
    expect(within(screen.getByText("Curso").closest("li")!).queryByText("Parcelas herdadas")).toBeNull();
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Compras novas/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Por categoria"));
    expect(screen.getByRole("heading", { name: /Estudo/ })).toBeInTheDocument();
    const row = within(screen.getByText("Curso").closest("li")!);
    expect(row.getByText("Parcelas herdadas")).toBeInTheDocument();
    expect(row.queryByText("Parcela")).toBeNull();
    fireEvent.click(row.getByRole("button"));
    expect(within(screen.getByRole("dialog")).getByText("3/3")).toBeVisible();
  });

  it("mostra o mês anterior e omite variação zero", () => {
    const previous = {
      amounts: { current: 2000, fixed: 0, inheritedInstallments: 0, debtCost: 0 },
      partial: true,
    };
    render(<BillComposition bill={bill} summary={composeBill(bill, previous)} previous={previous} />);
    expect(screen.getByText(/novembro.*parcial/)).toBeVisible();
    expect(screen.getByText("Compras novas").closest("li")).not.toHaveTextContent("R$0,00");
  });
});
