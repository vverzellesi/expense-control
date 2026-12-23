import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CardHealthSection } from "./CardHealthSection";

const ok = (body: unknown) => Promise.resolve({ ok: true, json: () => Promise.resolve(body) });
afterEach(() => {
  vi.restoreAllMocks();
});

describe("CardHealthSection", () => {
  it("mostra a nota dos cartões e o saldo rolado do mês pedido", async () => {
    const fetchMock = vi.fn((url: string) =>
      url.includes("card-score")
        ? ok({ scores: [{ origin: "Cartão A", score: 58, recommendation: "Evite novas parcelas" }] })
        : ok({ alerts: [{ origin: "Cartão A", severity: "critical", consecutiveMonths: 3, totalCarried: 1500, recommendation: "Pague a fatura inteira" }] })
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<CardHealthSection month={12} year={2026} />);
    expect(await screen.findByText("58")).toBeInTheDocument();
    expect(await screen.findByText("Endividamento no cartão")).toBeInTheDocument();
    expect(screen.getByText("Crítico")).toBeInTheDocument();
    expect(fetchMock.mock.calls.every(([url]) => url.endsWith("month=12&year=2026"))).toBe(true);
  });

  it("oferece nova tentativa quando falha", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    let broken = true;
    global.fetch = vi.fn((url: string) =>
      broken
        ? Promise.resolve({ ok: false, status: 500 })
        : ok(url.includes("card-score") ? { scores: [{ origin: "Cartão A", score: 80, recommendation: "" }] } : { alerts: [] })
    ) as unknown as typeof fetch;
    render(<CardHealthSection month={12} year={2026} />);
    const retry = await screen.findByRole("button", { name: "Tentar de novo" });
    broken = false;
    fireEvent.click(retry);
    expect(await screen.findByText("80")).toBeInTheDocument();
  });
});
