import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { BillInput } from "@/lib/bill-composition";
import { BillComposition } from ".";

const bill: BillInput = {
  cardId: "exemplo",
  dueDate: "2026-12-10",
  bankTotalCents: null,
  items: [
    { id: "1", description: "Livro", category: "Estudo", cents: 2000, kind: "expense", segment: "current" },
    {
      id: "2",
      description: "Curso",
      category: "Estudo",
      cents: 3000,
      kind: "expense",
      segment: "inheritedInstallments",
      installment: { current: 3, total: 3 },
    },
  ],
};

describe("Raio-X da fatura", () => {
  it("preserva o tipo e a parcela ao agrupar por categoria", () => {
    render(<BillComposition bill={bill} />);
    expect(screen.getByText("Total estimado")).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Compras novas/ })).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Por categoria"));
    expect(screen.getByRole("heading", { name: /Estudo/ })).toBeInTheDocument();
    const row = within(screen.getByText("Curso").closest("li")!);
    expect(row.getByText("Parcelas herdadas")).toBeInTheDocument();
    expect(row.getByText("Parcela 3/3")).toBeInTheDocument();
  });

  it("distingue ausência de dados de um total bancário sem itens", () => {
    const empty = { ...bill, items: [] };
    const { rerender } = render(<BillComposition bill={empty} />);
    expect(screen.getByText(/indisponível/)).toBeInTheDocument();
    rerender(<BillComposition bill={{ ...empty, bankTotalCents: 5000 }} />);
    expect(screen.getByText("Sem detalhe")).toBeInTheDocument();
    expect(screen.getByText("Total do banco")).toBeInTheDocument();
    expect(screen.queryByText("Compras novas")).toBeNull();
  });
});
