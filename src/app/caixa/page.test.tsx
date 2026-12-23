import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { buildCashFlow, cashPeriod } from "@/lib/cash-flow";
import Page from "./page";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("month=12&year=2024&account=pj"),
  useRouter: () => ({ push }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

it("mantém conta e ano ao mudar o mês e permite repetir a consulta", async () => {
  const data = buildCashFlow({
    period: cashPeriod(2024, 12),
    banks: [],
    origins: ["Loja PJ"],
    records: [],
    manual: [],
    mirrors: [],
    calendar: null,
  });
  const get = vi
    .fn()
    .mockResolvedValueOnce({ ok: false, status: 500 })
    .mockResolvedValueOnce({ ok: true, json: async () => data });
  vi.stubGlobal("fetch", get);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    render(<Page />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível");
    fireEvent.click(screen.getByText("Tentar de novo"));
    expect(await screen.findByLabelText("Contas")).toHaveValue("pj");
    expect(get).toHaveBeenCalledWith(
      "/api/cash-flow?month=12&year=2024",
      expect.objectContaining({ signal: expect.anything() })
    );
    fireEvent.click(screen.getByLabelText("Próximo mês"));
    expect(push).toHaveBeenCalledWith("/caixa?month=1&year=2025&account=pj", { scroll: false });
  } finally {
    errors.mockRestore();
  }
});
