import { describe, it, expect } from "vitest";
import { buildPurchaseTimeline, groupStandaloneParcels, projectMissingParcels, summarizePurchase } from "./installment-schedule";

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

  /** Parcelas de uma compra que começou em out/2026. */
  const parcels = (id: string, amounts: Record<number, number>, total: number, date = 8) =>
    Object.entries(amounts).map(([n, amount]) => ({
      id: `${id}${n}`, description: `Loja Exemplo ${n}/${total}`, origin: "Cartão", amount: -amount,
      date: day(2026, 9 + Number(n), date), currentInstallment: Number(n), totalInstallments: total,
    }));
  const idsOf = (list: ReturnType<typeof parcels>) =>
    groupStandaloneParcels(list).map((group) => group.parcels.map((p) => (p as (typeof list)[number]).id));
  const remaining = (list: ReturnType<typeof parcels>) =>
    groupStandaloneParcels(list).reduce((sum, group) => sum + summarizePurchase(group, today)!.remainingAmount, 0);

  describe("diferença de arredondamento", () => {
    it("centavo a mais em uma parcela não vira outra compra nem conta as futuras em dobro", () => {
      const list = parcels("a", { 1: 33.34, 2: 33.33 }, 4);
      expect(idsOf(list)).toEqual([["a1", "a2"]]);
      // Faltam as parcelas 3 (08/12 já passou) e 4: só a 4 está em aberto.
      expect(remaining(list)).toBeCloseTo(33.33, 2);
    });

    it("primeira parcela com toda a sobra da divisão é da mesma compra", () => {
      const [group, ...others] = groupStandaloneParcels(parcels("a", { 1: 83.37, 2: 83.33 }, 12));
      expect(others).toEqual([]);
      expect(group.installmentAmount).toBe(83.33);
    });

    it("última parcela com o acerto é da mesma compra", () => {
      expect(idsOf(parcels("a", { 1: 16.67, 2: 16.67, 5: 16.67, 6: 16.65 }, 6))).toEqual([["a1", "a2", "a5", "a6"]]);
    });

    it("o centavo pode cair em parcelas alternadas", () => {
      expect(idsOf(parcels("a", { 1: 10.01, 2: 10, 3: 10.01, 4: 10 }, 4))).toEqual([["a1", "a2", "a3", "a4"]]);
    });
  });

  describe("compras parecidas continuam separadas", () => {
    it("duas compras iguais no mesmo dia", () => {
      const list = [...parcels("a", { 1: 50, 2: 50, 3: 50 }, 10), ...parcels("b", { 1: 50, 2: 50, 3: 50 }, 10)];
      expect(idsOf(list).map((ids) => ids.length)).toEqual([3, 3]);
      expect(remaining(list)).toBe(2 * 7 * 50);
    });

    it("duas compras iguais no mesmo dia, cada uma com o próprio centavo", () => {
      const list = [...parcels("a", { 1: 33.34, 2: 33.33 }, 4), ...parcels("b", { 1: 33.34, 2: 33.33 }, 4)];
      expect(idsOf(list).map((ids) => ids.length)).toEqual([2, 2]);
    });

    it("compras iguais em dias diferentes ficam cada uma com as próprias parcelas", () => {
      const list = [...parcels("a", { 3: 50, 4: 50 }, 10, 5), ...parcels("b", { 1: 50, 2: 50, 3: 50, 4: 50 }, 10, 20)];
      expect(idsOf(list)).toEqual([["a3", "a4"], ["b1", "b2", "b3", "b4"]]);
    });

    it("um centavo de diferença com as mesmas parcelas", () => {
      const list = [...parcels("a", { 1: 50, 2: 50 }, 10), ...parcels("b", { 1: 50.01, 2: 50.01 }, 10)];
      expect(idsOf(list)).toEqual([["a1", "a2"], ["b1", "b2"]]);
    });

    it("diferença maior que a sobra da divisão", () => {
      expect(idsOf(parcels("a", { 1: 50.1, 2: 50 }, 10))).toEqual([["a1"], ["a2"]]);
    });

    it("vários centavos de diferença fora da primeira e da última parcela", () => {
      expect(idsOf(parcels("a", { 2: 50.03, 3: 50 }, 10))).toEqual([["a2"], ["a3"]]);
    });

    it("centavo de diferença com compra em outro dia", () => {
      const list = [...parcels("a", { 1: 50.01 }, 10, 5), ...parcels("b", { 2: 50 }, 10, 20)];
      expect(idsOf(list)).toEqual([["a1"], ["b2"]]);
    });

    it("mais de uma compra possível para a mesma parcela", () => {
      const list = [...parcels("a", { 1: 50.01 }, 10), ...parcels("b", { 2: 50 }, 10), ...parcels("c", { 2: 50.02 }, 10)];
      expect(idsOf(list)).toEqual([["a1"], ["b2"], ["c2"]]);
    });
  });
});

describe("projectMissingParcels", () => {
  const [start, end] = [day(2026, 12, 1), day(2027, 3, 31)];

  it("devolve só as parcelas que faltam, dentro do período", () => {
    const projected = projectMissingParcels([purchase(1, 3, 12, day(2026, 10, 31))], start, end);
    expect(projected.map(({ currentInstallment, date, amount }) => [currentInstallment, date, amount])).toEqual([
      [4, day(2027, 1, 31), 100], [5, day(2027, 2, 28), 100], [6, day(2027, 3, 31), 100],
    ]);
    expect(projected[0]).toMatchObject({ id: "p-projected-4", description: "Loja Exemplo", totalInstallments: 12 });
  });

  it("preenche parcela que falta entre duas gravadas", () => {
    const withGap = purchase(1, 3, 3, day(2026, 11, 10));
    withGap.parcels.splice(1, 1);
    expect(projectMissingParcels([withGap], start, end).map((parcel) => parcel.currentInstallment)).toEqual([2]);
  });

  it("compra toda gravada ou sem lançamentos não projeta nada", () => {
    const purchases = [purchase(1, 4, 4, day(2026, 12, 10)), purchase(1, 0, 4, day(2026, 12, 10))];
    expect(projectMissingParcels(purchases, start, end)).toEqual([]);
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
