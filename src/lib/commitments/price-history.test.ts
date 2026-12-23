import { describe, expect, it } from "vitest";
import { findDuplicateSubscriptions, findPriceIncrease, type Charge } from "./price-history";

const charge = (month: number, amount: number, day = 5): Charge => ({ date: new Date(2026, month - 1, day, 12), amount });

describe("findPriceIncrease", () => {
  it("compara o valor atual com o anterior, na data do primeiro valor novo", () => {
    const result = findPriceIncrease([charge(8, 40), charge(9, 40), charge(10, 45.9), charge(11, 45.9), charge(12, 45.9)]);
    expect(result).toEqual({ previousAmount: 40, currentAmount: 45.9, changedAt: charge(10, 0).date, monthlyDifference: 5.9, annualDifference: 70.8, percentage: 14.75 });
  });

  it("usa só a última mudança e não depende da ordem", () => {
    const result = findPriceIncrease([charge(12, 60), charge(8, 40), charge(10, 50)]);
    expect(result).toMatchObject({ previousAmount: 50, currentAmount: 60, changedAt: charge(12, 0).date });
  });

  it("sem histórico, sem mudança ou com queda não há aumento", () => {
    expect(findPriceIncrease([])).toBeNull();
    expect(findPriceIncrease([charge(12, 40)])).toBeNull();
    expect(findPriceIncrease([charge(11, 40), charge(12, 40)])).toBeNull();
    expect(findPriceIncrease([charge(10, 30), charge(11, 50), charge(12, 40)])).toBeNull();
  });
});

describe("findDuplicateSubscriptions", () => {
  const subscription = (id: string, description: string, service: string | null, amount: number, charges: Charge[]) => ({
    id, description, service, monthlyAmount: amount, charges,
  });
  const today = new Date(2026, 11, 22, 23, 59, 59);

  it("mesmo serviço cobrado duas vezes no mesmo mês", () => {
    const result = findDuplicateSubscriptions(
      [
        subscription("a", "Netflix", "Netflix", 40, [charge(12, 40)]),
        subscription("b", "NETFLIX.COM", "Netflix", 55, [charge(12, 55, 9)]),
        subscription("c", "Spotify", "Spotify", 20, [charge(12, 20)]),
      ],
      today
    );
    expect(result).toEqual([expect.objectContaining({ service: "Netflix", month: "2026-12", recurringIds: ["a", "b"], possibleMonthlySaving: 40 })]);
  });

  it("troca de cadastro, sem cobrança no mesmo mês, não é duplicidade", () => {
    expect(findDuplicateSubscriptions(
      [subscription("a", "Netflix", "Netflix", 40, [charge(11, 40)]), subscription("b", "Netflix", "Netflix", 45, [charge(12, 45)])],
      today
    )).toEqual([]);
  });

  it("coincidência antiga não conta", () => {
    expect(findDuplicateSubscriptions(
      [subscription("a", "Netflix", "Netflix", 40, [charge(6, 40)]), subscription("b", "Netflix", "Netflix", 45, [charge(6, 45)])],
      today
    )).toEqual([]);
  });

  it("dois serviços de música diferentes não são duplicidade", () => {
    expect(findDuplicateSubscriptions(
      [subscription("a", "Spotify", "Spotify", 20, [charge(12, 20)]), subscription("b", "Deezer", "Deezer", 20, [charge(12, 20)])],
      today
    )).toEqual([]);
  });

  it("marca com vários produtos só conta com a mesma descrição e o mesmo valor", () => {
    const music = subscription("a", "Apple Music", "Apple", 20, [charge(12, 20)]);
    const tv = subscription("b", "Apple TV", "Apple", 20, [charge(12, 20)]);
    expect(findDuplicateSubscriptions([music, tv], today)).toEqual([]);
    expect(findDuplicateSubscriptions([music, { ...tv, description: "apple music" }], today)).toHaveLength(1);
    expect(findDuplicateSubscriptions([music, { ...tv, description: "apple music", monthlyAmount: 30 }], today)).toEqual([]);
  });
});
