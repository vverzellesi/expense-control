import { describe, it, expect } from "vitest";
import { buildPurchaseTimeline, groupStandaloneParcels, summarizePurchase } from "./installment-schedule";

const day = (year: number, month: number, date: number) => new Date(year, month - 1, date, 12);
const today = new Date(2026, 11, 22, 23, 59, 59, 999);
const purchase = (first: number, stored: number, total: number, start: Date) => ({
  id: "p", description: "Loja Exemplo", totalInstallments: total, installmentAmount: 100,
  parcels: Array.from({ length: stored }, (_, i) => ({
    currentInstallment: first + i, amount: -100, date: new Date(start.getFullYear(), start.getMonth() + i, start.getDate(), 12),
  })),
});

describe("summarizePurchase", () => {
  it("parcela futura já gravada não conta como paga", () => {
    const result = summarizePurchase(purchase(1, 12, 12, day(2026, 6, 10)), today)!;
    expect(result).toMatchObject({ paidInstallments: 7, remainingInstallments: 5, remainingAmount: 500, isActive: true });
    expect(result.endDate).toEqual(day(2027, 5, 10));
  });

  it("parcela com data de hoje já conta como paga", () => {
    expect(summarizePurchase(purchase(1, 2, 2, day(2026, 12, 22)), today)!.paidInstallments).toBe(1);
  });

  it("compra importada na parcela 3 considera as anteriores pagas", () => {
    const result = summarizePurchase(purchase(3, 8, 10, day(2026, 12, 5)), today)!;
    expect(result).toMatchObject({ paidInstallments: 3, remainingInstallments: 7 });
  });

  it("projeta as parcelas que ainda não foram gravadas", () => {
    const result = summarizePurchase(purchase(1, 3, 12, day(2026, 10, 31)), today)!;
    expect(result).toMatchObject({ paidInstallments: 2, remainingInstallments: 10 });
    expect(result.schedule[4].date).toEqual(day(2027, 2, 28));
  });

  it("compra quitada fica inativa e compra cancelada não volta a ficar ativa", () => {
    expect(summarizePurchase(purchase(1, 6, 6, day(2026, 1, 5)), today)!.isActive).toBe(false);
    const cancelled = summarizePurchase(purchase(3, 2, 2, day(2026, 10, 5)), today)!;
    expect(cancelled).toMatchObject({ paidInstallments: 2, remainingInstallments: 0, isActive: false });
  });

  it("grupo sem lançamentos não é compra", () => {
    expect(summarizePurchase(purchase(1, 0, 6, day(2026, 1, 5)), today)).toBeNull();
  });
});

describe("groupStandaloneParcels", () => {
  it("junta parcelas avulsas da mesma compra", () => {
    const parcel = (n: number, month: number) => ({
      id: `s${n}`, description: `Loja Exemplo ${n}/10`, origin: "Cartão", amount: -50, date: day(2026, month, 8), currentInstallment: n, totalInstallments: 10,
    });
    const groups = groupStandaloneParcels([parcel(3, 11), parcel(4, 12), { ...parcel(1, 12), id: "outra" }]);
    expect(groups.map((g) => g.parcels.length).sort()).toEqual([1, 2]);
  });
});

describe("buildPurchaseTimeline", () => {
  it("soma cada parcela no seu mês, na virada do ano", () => {
    const summary = summarizePurchase(purchase(1, 3, 3, day(2026, 11, 10)), today)!;
    expect(buildPurchaseTimeline([summary], 2026, 12, 3)).toEqual([
      { monthLabel: "Dez/26", total: 100 }, { monthLabel: "Jan/27", total: 100 }, { monthLabel: "Fev/27", total: 0 },
    ]);
  });
});
