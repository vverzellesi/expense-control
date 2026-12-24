import { describe, expect, it } from "vitest";
import { cashPeriod } from "./cash-flow";
import { dayHeading, groupByDay, largestFirst, statementCoverage, withoutStatement } from "./cash-flow-view";

const account = (name: string, extra: Partial<Parameters<typeof statementCoverage>[0][number]> = {}) => ({
  name,
  group: "pf" as const,
  from: "2026-09-01",
  updated: "2026-12-23",
  coverage: "synced" as const,
  reconnected: false,
  ...extra,
});

describe("groupByDay", () => {
  it("mostra o dia mais recente primeiro e, no mesmo dia, o último registrado", () => {
    const rows = [
      { date: "2026-12-01", id: "a" },
      { date: "2026-12-03", id: "b" },
      { date: "2026-12-03", id: "c" },
      { date: "2026-12-02", id: "d" },
    ];
    expect(groupByDay(rows).map((day) => [day.date, day.rows.map((row) => row.id)])).toEqual([
      ["2026-12-03", ["c", "b"]],
      ["2026-12-02", ["d"]],
      ["2026-12-01", ["a"]],
    ]);
  });

  it("devolve lista vazia sem movimentos", () => {
    expect(groupByDay([])).toEqual([]);
  });
});

describe("largestFirst", () => {
  it("ordena pelo tamanho do valor, entrada ou saída, sem mudar a lista original", () => {
    const rows = [
      { date: "2026-12-01", cents: -500 },
      { date: "2026-12-02", cents: 2000 },
      { date: "2026-12-03", cents: -3000 },
      { date: "2026-12-04", cents: 500 },
    ];
    expect(largestFirst(rows).map((row) => row.cents)).toEqual([-3000, 2000, 500, -500]);
    expect(rows[0].cents).toBe(-500);
  });
});

describe("dayHeading", () => {
  it("escreve o dia da semana e o mês por extenso", () => {
    expect(dayHeading("2026-12-23")).toBe("quarta-feira, 23 de dezembro");
    expect(dayHeading("2027-01-01")).toBe("sexta-feira, 1 de janeiro");
  });
});

describe("statementCoverage", () => {
  const period = cashPeriod(2026, 12, new Date("2026-12-23T15:00:00Z"));

  it("diz até quando vai o extrato de cada conta, sem passar de hoje", () => {
    const accounts = [
      account("Conta"),
      account("Conta PJ", { group: "pj", updated: "2026-12-22", coverage: "partial" }),
      account("Futura", { updated: "2026-12-30" }),
    ];
    expect(statementCoverage(accounts, period)).toEqual(["Conta até 23/12", "Conta PJ até 22/12", "Futura até 23/12"]);
  });

  it("mostra o início quando o extrato começa depois do primeiro dia", () => {
    expect(statementCoverage([account("Nova", { from: "2026-12-05", coverage: "partial" })], period)).toEqual([
      "Nova de 05/12 a 23/12",
    ]);
  });

  it("avisa reconexão e falta de data, e deixa de fora contas sem extrato", () => {
    const accounts = [
      account("Reconectada", { reconnected: true, coverage: "partial" }),
      account("Sem data", { updated: null, coverage: "partial" }),
      account("Sem extrato", { coverage: "none", from: null, updated: null }),
    ];
    expect(statementCoverage(accounts, period)).toEqual(["Reconectada até 23/12, conta reconectada", "Sem data sem data de atualização"]);
    expect(withoutStatement(accounts).map((row) => row.name)).toEqual(["Sem extrato"]);
  });
});
