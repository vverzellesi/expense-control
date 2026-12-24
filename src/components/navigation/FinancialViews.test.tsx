import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FinancialViews } from "./FinancialViews";

const route = vi.hoisted(() => ({ path: "/dashboard", query: "year=2026&month=11&origin=privado" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.path,
  useSearchParams: () => new URLSearchParams(route.query),
}));

describe("Visões financeiras", () => {
  it("leva apenas o período entre as visões e destaca o destino atual", () => {
    const { rerender } = render(<FinancialViews />);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Mês calendário");
    expect(screen.getByText("Fluxo de caixa").closest("a")).toHaveAttribute("href", "/caixa?month=11&year=2026");
    expect(screen.getByText("Faturas").closest("a")).toHaveAttribute("href", "/bills?month=11&year=2026");
    route.path = "/caixa";
    rerender(<FinancialViews />);
    expect(screen.getByRole("link", { current: "page" })).toHaveTextContent("Fluxo de caixa");
  });

  it("a fatura do mês seguinte pode voltar ao mês atual sem abrir um calendário futuro", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
      route.path = "/bills";
      route.query = "month=1&year=2027";
      render(<FinancialViews />);
      expect(screen.getByText("Mês calendário").closest("a")).toHaveAttribute("href", "/dashboard?month=12&year=2026");
    } finally { vi.useRealTimers(); }
  });

  it("no mês corrente, Faturas abre a fatura aberta em um toque", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-23T12:00:00Z"));
      route.path = "/dashboard";
      for (const query of ["month=12&year=2026", ""]) {
        route.query = query;
        const { unmount } = render(<FinancialViews />);
        expect(screen.getByText("Faturas").closest("a")).toHaveAttribute("href", "/bills");
        unmount();
      }
    } finally { vi.useRealTimers(); }
  });
});
