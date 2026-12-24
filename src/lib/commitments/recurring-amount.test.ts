import { describe, expect, it } from "vitest";
import { futureAmountNote, futureRecurringAmount } from "./recurring-amount";

const day = (month: number, date = 10) => new Date(2026, month - 1, date, 12);
const charges = (...amounts: number[]) => amounts.map((amount, i) => ({ date: day(9 + i), amount: -amount }));

describe("futureRecurringAmount", () => {
  it("valor que varia usa a mediana dos 3 últimos meses", () => {
    expect(futureRecurringAmount(charges(100, 100, 200), 50)).toEqual({ amount: 100, method: "median" });
  });

  it("dois últimos meses próximos: vale o último, para o reajuste aparecer logo", () => {
    expect(futureRecurringAmount(charges(100, 120, 120), 50)).toEqual({ amount: 120, method: "last" });
    expect(futureRecurringAmount(charges(100, 100, 105), 50)).toEqual({ amount: 105, method: "last" });
  });

  it("com 2 meses diferentes, vale a média", () => {
    expect(futureRecurringAmount(charges(100, 200), 50)).toEqual({ amount: 150, method: "average" });
  });

  it("com uma cobrança, vale ela, e sem nenhuma, o cadastro", () => {
    expect(futureRecurringAmount(charges(80), 50)).toEqual({ amount: 80, method: "single" });
    expect(futureRecurringAmount([], -50)).toEqual({ amount: 50, method: "default" });
  });

  it("soma as cobranças do mesmo mês e olha só os 3 últimos meses", () => {
    const list = [
      { date: day(7), amount: -900 },
      { date: day(9), amount: -100 },
      { date: day(10), amount: -100 },
      { date: day(11), amount: -100 },
      { date: day(11, 25), amount: -100 },
    ];
    // Setembro 100, outubro 100, novembro 200. Julho (900) não entra.
    expect(futureRecurringAmount(list, 0)).toEqual({ amount: 100, method: "median" });
  });

  it("explica quando o valor varia", () => {
    expect(futureAmountNote("median")).toBe("valor varia, estimativa pela mediana de 3 meses");
    expect(futureAmountNote("last")).toBeNull();
  });
});
