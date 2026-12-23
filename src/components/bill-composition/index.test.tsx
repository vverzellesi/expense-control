import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BillInput } from "@/lib/bill-composition";
import { BillComposition, BillItems } from ".";

const bill: BillInput = {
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
        <BillComposition bill={bill} />
        <BillItems items={bill.items} />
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
    expect(row.getByText("Parcela 3/3")).toBeInTheDocument();
  });

  it("mostra as diferenças só quando há comparação", () => {
    render(
      <BillComposition
        bill={bill}
        previous={{
          amounts: { current: 100, fixed: 0, inheritedInstallments: 0, debtCost: 0 },
          partial: true,
        }}
      />
    );
    expect(screen.getByText(/Variação por tipo.*parcial/)).toBeVisible();
  });
});
