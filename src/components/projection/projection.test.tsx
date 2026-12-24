import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ProjectionPage from "@/app/projection/page";
import type { MonthProjection, ProjectionEstimate, ProjectionResponse } from "@/types";
import { balanceSentence, dayToDayNote, endText, incomeNote, lookalikeRows } from "./view";

const space = (value: string | null | undefined) => value?.replace(/\s/g, " ");

function month(overrides: Partial<MonthProjection> = {}): MonthProjection {
  return {
    month: 1, year: 2027, monthLabel: "jan/27", isCurrentMonth: false, actualExpenses: 0, actualIncome: 0,
    installmentsTotal: 100, installmentsCount: 1,
    installments: [{ description: "Compra Exemplo 7/8", amount: 100, currentInstallment: 7, totalInstallments: 8 }],
    recurringExpenses: 3000, recurringIncome: 5000,
    recurringItems: [{ description: "Aluguel Exemplo", amount: 3000, type: "EXPENSE" }, { description: "Salário Exemplo", amount: 5000, type: "INCOME" }],
    dayToDayEstimate: 2500, totalExpenses: 5600, totalIncome: 5000, projectedBalance: -600, isNegative: true,
    ...overrides,
  };
}

const months = [6, 7, 8, 9, 10, 11].map((m) => ({ year: 2026, month: m, amount: 2500 }));
const estimate = (overrides: Partial<ProjectionEstimate["dayToDay"]> = {}): ProjectionEstimate => ({
  dayToDay: { amount: 2500, months, minimumMonths: 3, excluded: [], ...overrides },
  income: { amount: 5000, source: "recurring", months: [] },
});
const december = { year: 2026, month: 12 };

describe("frases da projeção", () => {
  it("escreve a conta do mês em uma frase", () => {
    expect(space(balanceSentence(month(), estimate()))).toBe(
      "Renda de R$ 5.000,00 menos R$ 3.000,00 em fixas, R$ 100,00 em parcelas e R$ 2.500,00 de dia a dia, que é estimativa."
    );
    expect(space(balanceSentence(month({ installmentsTotal: 0, dayToDayEstimate: 0 }), estimate({ amount: null })))).toBe(
      "Renda de R$ 5.000,00 menos R$ 3.000,00 em fixas. O gasto do dia a dia não entra."
    );
  });

  it("diz do que é feito o dia a dia e por que não há estimativa", () => {
    expect(dayToDayNote(estimate(), december)).toBe(
      "Dia a dia é a mediana do que você gastou fora de fixas e parcelas nos 6 últimos meses fechados, de junho a novembro."
    );
    expect(dayToDayNote(estimate({ amount: null, months: months.slice(4) }), december)).toBe(
      "Sem estimativa do dia a dia. Ela precisa de 3 meses fechados com lançamentos, e há 2. Por isso a sobra sai maior do que deve ser."
    );
  });

  it("explica a renda e quando o parcelamento libera", () => {
    expect(incomeNote(estimate())).toContain("receitas recorrentes cadastradas");
    expect(incomeNote({ ...estimate(), income: { amount: 0, source: "none", months: [] } })).toContain("renda prevista é zero");
    expect(endText({ description: "Compra Exemplo", year: 2027, month: 12, amount: 100 }, december)).toBe(
      "Termina em dezembro de 2027, libera em janeiro de 2028"
    );
  });

  it("diz quantos lançamentos saíram do dia a dia por parecerem uma fixa, com nome e valor", () => {
    const lookalike = (month: number, amount: number, recurringDescription = "ALUGUEL EXEMPLO") => ({
      recurringId: recurringDescription, recurringDescription, description: "PAGAMENTO BOLETO", year: 2026, month, amount,
    });
    expect(lookalikeRows(estimate(), december)).toEqual([]);
    expect(lookalikeRows(estimate({ excluded: [lookalike(6, 2700), lookalike(10, 1950), lookalike(11, 2695), lookalike(11, 450, "Condomínio Exemplo")] }), december)).toEqual([
      { key: "ALUGUEL EXEMPLO", name: "Aluguel Exemplo", months: "jun, out e nov", value: "1.950,00 a 2.700,00" },
      { key: "Condomínio Exemplo", name: "Condomínio Exemplo", months: "nov", value: "450,00" },
    ]);
  });
});

describe("/projection", () => {
  const data: ProjectionResponse = {
    months: [
      month({
        month: 12, year: 2026, monthLabel: "dez/26", isCurrentMonth: true, actualExpenses: 4000, actualIncome: 5000,
        recurringExpenses: 300, recurringIncome: 0, dayToDayEstimate: 0, totalExpenses: 4300, totalIncome: 5000,
        projectedBalance: 700, isNegative: false,
      }),
      month(),
      month({ month: 2, monthLabel: "fev/27", installmentsTotal: 0, installments: [], totalExpenses: 5500, projectedBalance: -500 }),
      month({ month: 3, monthLabel: "mar/27", installmentsTotal: 0, installments: [], dayToDayEstimate: 1500, totalExpenses: 4500, projectedBalance: 500, isNegative: false }),
    ],
    totals: { totalInstallments: 100, totalRecurringExpenses: 9300, totalRecurringIncome: 15000, totalDayToDay: 6500, netProjectedBalance: -600 },
    estimate: estimate(),
    installmentEnds: [{ description: "Compra Exemplo", year: 2027, month: 2, amount: 100 }],
  };

  it("abre na sobra do próximo mês e separa o mês atual", async () => {
    global.fetch = vi.fn(() => Promise.resolve({ ok: true, json: () => Promise.resolve(data) })) as unknown as typeof fetch;
    render(<ProjectionPage />);
    const hero = await screen.findByRole("region", { name: "Sobra estimada em janeiro" });
    expect(space(hero.textContent)).toContain("Sobra estimada em janeiro− R$600,00");
    expect(space(hero.textContent)).toContain("Os gastos previstos passam a renda.");
    expect(space(hero.textContent)?.match(/600,00/g)).toHaveLength(1);
    expect(global.fetch).toHaveBeenCalledWith("/api/projection?months=7");

    const table = screen.getByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("Falta");
    expect(rows[2]).not.toHaveTextContent("Falta");
    expect(within(table).getByRole("columnheader", { name: "Dia a dia" })).toBeInTheDocument();

    expect(screen.getByRole("heading", { name: "Parcelamentos que terminam" }).closest("section")).toHaveTextContent(
      "Termina em fevereiro, libera em março"
    );
    expect(screen.getByRole("heading", { name: "Dezembro, com o que já foi lançado" }).closest("section")).toHaveTextContent(
      "O mês atual não é estimado"
    );
  });
});
