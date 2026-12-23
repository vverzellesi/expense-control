import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("month=3&year=2026") }));
vi.mock("@/components/reports/OverviewTab", () => ({
  OverviewTab: ({ filterMonth, filterYear }: Record<string, string>) => <p>{`resumo ${filterMonth}/${filterYear}`}</p>,
}));

import ReportsPage from "./page";

describe("Outros relatórios", () => {
  it("mantém as abas que Explorar gastos não cobre, a exportação e a volta", () => {
    render(<ReportsPage />);
    expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
      "Visão geral", "Evolução anual", "Origens", "Parcelas", "Categorias", "Economia", "Fixos e variáveis",
      "Calendário", "Investimentos", "Patrimônio", "Recorrentes", "Assinaturas",
    ]);
    expect(screen.getByRole("button", { name: "Exportar CSV" })).toBeInTheDocument();
    expect(screen.getByText("resumo 3/2026")).toBeInTheDocument();
    expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "/gastos?month=3&year=2026");
  });
});
