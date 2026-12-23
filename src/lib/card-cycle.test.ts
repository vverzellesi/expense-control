import { describe, expect, it } from "vitest";
import { closingBefore, getBillCycle, parseHistory, projectedCycle } from "./card-cycle";

const base = { billingCycleDay: 16, dueDateDay: 23 };
const next = { billingCycleDay: 7, dueDateDay: 11 };
const card = { ...next, cycleHistory: { base, changes: [{ ...next, from: "2027-01" }] } };

describe("Vigência por vencimento", () => {
  it("preserva cada mês anterior e encurta o ciclo da virada", () => {
    for (let m = 1; m <= 12; m++) {
      const key = "2026-" + String(m).padStart(2, "0");
      expect(projectedCycle(card, key)).toEqual(projectedCycle(base, key));
    }
    expect(projectedCycle(card, "2027-01")).toEqual({
      startDate: "2026-12-17", closingDate: "2027-01-07", dueDate: "2027-01-11",
    });
  });

  it("atribui cada compra uma única vez, inclusive no corte", () => {
    const cycles = ["2026-12", "2027-01", "2027-02"].map(key => projectedCycle(card, key)!);
    for (const [date, due] of [
      ["2026-12-07", "2026-12-23"], ["2026-12-08", "2026-12-23"],
      ["2026-12-16", "2026-12-23"], ["2026-12-17", "2027-01-11"],
      ["2027-01-07", "2027-01-11"], ["2027-01-08", "2027-02-11"],
      ["2027-01-16", "2027-02-11"], ["2027-01-17", "2027-02-11"],
    ]) {
      expect(cycles.filter(c => c.startDate <= date && date <= c.closingDate).map(c => c.dueDate)).toEqual([due]);
    }
  });

  it.each([29, 30, 31])("limita o corte %i a fevereiro bissexto e alonga o ciclo seguinte", billingCycleDay => {
    const changed = { ...base, cycleHistory: { base: { billingCycleDay, dueDateDay: 5 },
      changes: [{ ...base, from: "2028-04" }] } };
    expect(projectedCycle(changed, "2028-03")?.closingDate).toBe("2028-02-29");
    expect(projectedCycle(changed, "2028-04")?.startDate).toBe("2028-03-01");
  });
});

it("usa o vencimento informado pelo emissor para o corte da importação", () => {
  expect(closingBefore("2028-03-01", 31)).toBe("2028-02-29");
  expect(closingBefore("2027-01-16", 16)).toBe("2026-12-16");
  expect(closingBefore("2027-01-23", 16)).toBe("2027-01-16");
});

it("rejeita meses inválidos, duplicados, fora de ordem e dias fora do intervalo", () => {
  const change = card.cycleHistory.changes[0];
  for (const changes of [[], [change, change], [change, { ...change, from: "2026-01" }],
    [{ ...change, from: "2027-00" }], [{ ...change, billingCycleDay: 32 }], [{ ...change, dueDateDay: 1.1 }]]) {
    expect(() => parseHistory(JSON.stringify({ base, changes }))).toThrow();
  }
});

it("não permite que o corte retroceda e duplique compras no ciclo seguinte", () => {
  const changes = [{ from: "2027-01", billingCycleDay: 12, dueDateDay: 5 }];
  expect(() => parseHistory(JSON.stringify({ base, changes }))).toThrow();
});

it("mantém a busca local contínua ao voltar para um ciclo mais longo", () => {
  const history = { base, changes: [...card.cycleHistory.changes, { ...base, from: "2027-02" }] };
  const origin = { ...base, cycleHistory: history };
  expect(getBillCycle(2027, 1, 16, origin)).toEqual([new Date(2026, 11, 17), new Date(2027, 0, 7, 23, 59, 59, 999)]);
  expect(getBillCycle(2027, 2, 16, origin)).toEqual([new Date(2027, 0, 8), new Date(2027, 1, 16, 23, 59, 59, 999)]);
});

it("não repete no ciclo seguinte os dias já contabilizados pelo mês do corte legado", () => {
  const previous = { billingCycleDay: 28, dueDateDay: 5 };
  const next = { billingCycleDay: 25, dueDateDay: 5 };
  const origin = { ...next, cycleHistory: { base: previous, changes: [{ ...next, from: "2027-01" }] } };
  const date = new Date(2026, 11, 27, 12);
  const matches = [12, 13, 14].map(m => getBillCycle(2026, m, 16, origin))
    .filter(([start, end]) => start <= date && date <= end);
  expect(matches).toHaveLength(1);
});
